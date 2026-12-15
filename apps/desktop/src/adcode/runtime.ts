// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch, effecttsgo/global-timers, effecttsgo/global-date -- ADCode account and ads run as plain Electron main-process code, deliberately outside Effect (see AdcodeHost.ts).
/**
 * ADCode account, earnings, credits and sponsored cards, as plain main-process code.
 * The page never reaches an ad server (an advertiser must not see the user IP); it paints a card
 * and reports what happened. Any failure here may cost an ad and nothing else.
 */
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import { app, BrowserWindow, powerMonitor, shell } from "electron";
import {
  adcodeSiteUrl,
  buildSponsorsView,
  createBanWatch,
  isBanRefusal,
  sameOrigin,
  watchFetch,
  cardRateLabel,
  createAdClient,
  createAdRenderer,
  createAdService,
  createAssetCache,
  createReceiptQueue,
  formatMicros,
  isConversionRequest,
  parseBalanceResponse,
  parseCardRate,
  parseConversionQuote,
  parseConversionResponse,
  type AccountBanState,
  type AdcodeAccountState,
  type AdcodeAdSettings,
  type AdcodeDeletionAnswer,
  type AdcodeReauthOutcome,
  type AdcodeEarnings,
  type AdcodeEvent,
  type AdcodeFrequency,
  type AdcodeLinkOutcome,
  type AdService,
  type Balance,
  type BanWatch,
  type Standing,
  type CreditConversionQuoteResult,
  type CreditConversionResult,
  type FirebaseAuth,
  type FrequencyPreset,
  type Micros,
  type NotificationHandle,
  type NotificationSink,
  type Receipt,
  type SponsoredNotification,
  type ThemeKind,
  type TokenProvider,
} from "@adcode/ads";
import type { RetentionEventName } from "@adcode/ads/engagement";

import {
  inviteLink,
  microsOrZero,
  parseInviteInput,
  readClaimReply,
  shareUrl,
  type InviteClaimResult,
  type ReferralView,
  type ServerReferralView,
  type ShareTarget,
} from "@adcode/ads/referrals";
import { apiBaseUrl, apiOrigin, backendAccount, createBackendTokens } from "./backend.ts";
import { createEngagement } from "./engagement.ts";
import { createGateway } from "./gateway.ts";
import {
  shouldAdoptLegacyAccount,
  type LegacyIdentity,
  type LegacyImport,
} from "./legacyImport.ts";
import { linkWithGitHub, linkWithGoogle, cancelSignIn, openGitHubCompletionPage } from "./oauth.ts";
import { DiskFileStore, FetchHttpTransport, SystemClock, toDataUrl } from "./ports.ts";

const TICK_MS = 60_000;
const MIN_TICK_DELAY_MS = 1_000;
const TOAST_WATCHDOG_GRACE_MS = 300_000;
const BALANCE_TIMEOUT_MS = 4_000;
const PENDING_TTL_MS = 5 * 60_000;
const FREQUENCIES: readonly AdcodeFrequency[] = ["off", "light", "standard", "max"];

const DEBUG = process.env["ADCODE_AD_DEBUG"] === "1";
const debug = (message: string, detail?: unknown): void => {
  if (DEBUG)
    process.stderr.write(
      `[adcode] ${message}${detail === undefined ? "" : ` ${JSON.stringify(detail)}`}\n`,
    );
};

/** How long until the tick should run again: when the next slot opens, never past a regular tick. */
function nextTickDelay(now: number, nextSlotAt: number, tickMs: number): number {
  const opening = nextSlotAt > now ? nextSlotAt : Number.POSITIVE_INFINITY;
  return Math.max(MIN_TICK_DELAY_MS, Math.min(tickMs, Math.min(opening, now + tickMs) - now));
}

type Held =
  | {
      readonly kind: "idp";
      readonly provider: "google.com" | "github.com";
      readonly credential: string;
    }
  | { readonly kind: "password"; readonly email: string; readonly password: string };

export interface AdcodeRuntime {
  start(): Promise<void>;
  stop(): void;
  handle(method: string, args: readonly unknown[]): Promise<unknown>;
  setCardHost(webContentsId: number | null): void;
  windowFocus(focused: boolean): void;
  /** A retention moment the desktop shell saw; dropped while Help improve ADCode is off. */
  retention(name: RetentionEventName, code?: string): void;
}

export function createAdcodeRuntime(
  emit: (event: AdcodeEvent) => void,
  host: {
    readonly platform: string;
    readonly agentActionsDir: string;
    readonly legacyImport: LegacyImport;
    readonly usageAllowed: boolean;
    readonly externalUpdates: () => "store" | "portable" | undefined;
    readonly serverEventsDir: string;
  },
): AdcodeRuntime {
  const clock = new SystemClock();
  const dir = NodePath.join(app.getPath("userData"), "adcode");
  const store = new DiskFileStore(NodePath.join(dir, "ads"));
  const http = new FetchHttpTransport([]);
  const assetHost = process.env["ADCODE_ASSET_HOST"] ?? new URL(apiOrigin()).hostname;
  const tokens: TokenProvider = createBackendTokens({ http, clock, store });
  const client = createAdClient({ http, tokens, clock, baseUrl: apiBaseUrl(), assetHost });
  const assets = createAssetCache({ http, store, clock, allowedHost: assetHost });
  const queue = createReceiptQueue({ store });
  const BAN_HEARTBEAT_MS = 5 * 60_000;
  const BAN_FIRST_CHECK_MS = 4_000;
  let ban: BanWatch | null = null;
  let banTimer: ReturnType<typeof setInterval> | null = null;
  let originalFetch: typeof fetch | null = null;
  const gateway = createGateway({
    tokens,
    store: new DiskFileStore(NodePath.join(dir, "gateway")),
    onOutcome: (item) => engagement.modelOutcome(item),
    onSignal: (name, code) => engagement.retention(name, code),
  });
  const auth = (): FirebaseAuth | null => backendAccount({ http, clock, store });
  const engagement = createEngagement({
    dir,
    usageAllowed: host.usageAllowed,
    externalUpdates: host.externalUpdates,
    call: (method, path, body) => referralCall(method, path, body),
    fetchPublic: async (path) => {
      try {
        const response = await fetch(`${apiBaseUrl()}${path}`, {
          signal: AbortSignal.timeout(DELETION_TIMEOUT_MS),
        });
        return response.ok ? await response.json() : null;
      } catch {
        return null;
      }
    },
    emit,
    appVersion: app.getVersion(),
    platform: host.platform,
    focused: () => windowFocused && focusedWindow() !== null,
    idleSeconds: () => powerMonitor.getSystemIdleTime(),
    openExternal: (url) => shell.openExternal(url),
    agentActionsDir: host.agentActionsDir,
    serverEventsDir: host.serverEventsDir,
  });

  let settings: AdcodeAdSettings = { enabled: true, frequency: "standard" };
  const settingsPath = "settings.json";
  const settingsStore = new DiskFileStore(dir);

  async function loadSettings(): Promise<void> {
    try {
      const raw = await settingsStore.read(settingsPath);
      if (raw === null) return;
      const parsed = JSON.parse(new TextDecoder().decode(raw)) as Partial<AdcodeAdSettings>;
      settings = {
        enabled: parsed.enabled !== false,
        frequency: FREQUENCIES.includes(parsed.frequency as AdcodeFrequency)
          ? (parsed.frequency as AdcodeFrequency)
          : "standard",
      };
    } catch {
      // Defaults are fine: a settings file is a convenience, not a dependency.
    }
  }

  async function saveSettings(): Promise<void> {
    try {
      await settingsStore.write(settingsPath, new TextEncoder().encode(JSON.stringify(settings)));
    } catch (error) {
      debug("settings not saved", String(error));
    }
  }

  // ── ads ─────────────────────────────────────────────────────────────────────────────────
  let windowFocused = focusedWindow() !== null;
  let cardHostId: number | null = null;
  const cardHostReady = () => cardHostId !== null && focusedWindow()?.webContents.id === cardHostId;
  let themeKind: ThemeKind = "dark";
  let workspaceFilenames: string[] = [];
  let workspaceKey = "";
  let liveCreativeId: string | null = null;
  let clickUrl: string | null = null;
  let lastBalance: Balance | null = null;
  let cardRate: string | null = null;
  let cardRateAskedAt = Number.NEGATIVE_INFINITY;
  let watchdog: NodeJS.Timeout | null = null;
  let timer: NodeJS.Timeout | null = null;
  let receiptChain: Promise<void> = Promise.resolve();
  let stopped = false;

  const clearWatchdog = (): void => {
    if (watchdog !== null) clearTimeout(watchdog);
    watchdog = null;
  };

  /**
   * A toast that is never answered would stop every later ad for the session, because the
   * renderer is the only place that knows whether it was seen. Generous on purpose: the page
   * pauses its own timer while a card is hovered.
   */
  function armWatchdog(notification: SponsoredNotification): void {
    clearWatchdog();
    watchdog = setTimeout(() => {
      watchdog = null;
      if (liveCreativeId !== notification.creativeId) return;
      service.dismiss();
      void pushEarnings();
    }, notification.autoDismissMs + TOAST_WATCHDOG_GRACE_MS);
    watchdog.unref?.();
  }

  async function deliver(notification: SponsoredNotification): Promise<void> {
    let logoDataUrl: string | null = null;
    try {
      const bytes = await assets.get(notification.logo);
      if (bytes.ok) logoDataUrl = toDataUrl(bytes.value);
    } catch (error) {
      debug("asset fetch threw", String(error));
    }
    if (stopped || liveCreativeId !== notification.creativeId) return;
    emit({
      type: "toast",
      payload: {
        creativeId: notification.creativeId,
        advertiser: notification.advertiser,
        headline: notification.headline,
        body: notification.body ?? "",
        logoDataUrl,
        autoDismissMs: notification.autoDismissMs,
      },
    });
  }

  const sink: NotificationSink = {
    show(notification: SponsoredNotification): NotificationHandle {
      liveCreativeId = notification.creativeId;
      clickUrl = notification.clickUrl;
      armWatchdog(notification);
      void deliver(notification);
      return {
        update: (next) => void deliver(next),
        dismiss: () => {
          clearWatchdog();
          if (liveCreativeId !== null)
            emit({ type: "toastClear", payload: { creativeId: liveCreativeId } });
          liveCreativeId = null;
          clickUrl = null;
        },
      };
    },
  };

  const adRenderer = createAdRenderer({
    sink,
    clock,
    isSuppressed: () => stopped,
    onReceipt: (receipt: Receipt) => {
      // Persist and flush earned receipts immediately instead of waiting up to a minute for
      // the next tick, so verified views and clicks are reported before the user closes the app.
      receiptChain = receiptChain
        .then(async () => {
          await queue.enqueue(receipt);
          await service.flushReceipts();
          if (!stopped) await pushEarnings();
        })
        .catch(() => undefined);
    },
  });

  const preset = (): FrequencyPreset => settings.frequency as FrequencyPreset;

  const SHALLOW_SUBDIRS = ["src", "app", "packages"] as const;
  const MAX_WORKSPACE_FILENAMES = 200;

  async function scanWorkspaceFilenames(rawPaths: unknown): Promise<void> {
    if (!Array.isArray(rawPaths)) return;
    const dirs = Array.from(
      new Set(
        rawPaths
          .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
          .slice(0, 8),
      ),
    ).sort();
    const nextKey = dirs.join("\n");
    if (nextKey === workspaceKey) return;
    workspaceKey = nextKey;

    const names: string[] = [];
    const seen = new Set<string>();
    const pushDir = async (dirPath: string): Promise<void> => {
      if (names.length >= MAX_WORKSPACE_FILENAMES) return;
      try {
        const entries = await NodeFSP.readdir(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          if (names.length >= MAX_WORKSPACE_FILENAMES) break;
          if (!entry.isFile()) continue;
          const base = NodePath.basename(entry.name);
          if (!seen.has(base)) {
            seen.add(base);
            names.push(base);
          }
        }
      } catch {
        // Non-local, removed, or unreadable workspaces simply contribute no tags.
      }
    };

    for (const dirPath of dirs) {
      await pushDir(dirPath);
      for (const sub of SHALLOW_SUBDIRS) {
        if (names.length >= MAX_WORKSPACE_FILENAMES) break;
        await pushDir(NodePath.join(dirPath, sub));
      }
    }
    if (workspaceKey === nextKey) workspaceFilenames = names;
  }

  const service: AdService = createAdService({
    clock,
    fallback: { present: () => false },
    queue,
    renderer: adRenderer,
    client,
    assets,
    tokens,
    settings: {
      get adsEnabled(): boolean {
        return process.env["ADCODE_ADS_DISABLED"] !== "1" && settings.enabled;
      },
      get preset(): FrequencyPreset {
        return preset();
      },
      ...(process.env["ADCODE_SETTLE_MS"] === undefined
        ? {}
        : { settleMs: Number(process.env["ADCODE_SETTLE_MS"]) }),
    },
    ide: {
      windowFocused: () => windowFocused && cardHostReady(),
      debugActive: () => false,
      doNotDisturb: () => false,
      newcomer: engagement.holdAds,
      themeKind: () => themeKind,
      languageIds: () => [],
      filenames: () => workspaceFilenames,
    },
  });

  function schedule(): void {
    if (stopped) return;
    if (timer !== null) clearTimeout(timer);
    const delay = nextTickDelay(clock.now(), service.nextSlotAt(), TICK_MS);
    timer = setTimeout(() => {
      timer = null;
      void service
        .tick()
        .then(() => pushEarnings())
        .catch((error: unknown) => debug("tick failed", String(error)))
        .finally(schedule);
    }, delay);
    timer.unref?.();
  }

  async function refreshCardRate(): Promise<boolean> {
    if (clock.now() - cardRateAskedAt < 10 * 60_000) return false;
    cardRateAskedAt = clock.now();
    try {
      const token = await tokens.getToken();
      if (!token.ok) return false;
      const response = await fetch(`${apiBaseUrl()}/sponsored/rate`, {
        headers: { authorization: `Bearer ${token.value}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return false;
      const rate = parseCardRate(await response.json().catch(() => null));
      const label = rate === null ? cardRate : cardRateLabel(rate);
      if (label === cardRate) return false;
      cardRate = label;
      return true;
    } catch (error) {
      debug("card rate failed", String(error));
      return false;
    }
  }

  async function snapshot(): Promise<AdcodeEarnings> {
    const balance = service.balance() ?? lastBalance;
    lastBalance = balance;
    let pendingReceipts = 0;
    try {
      pendingReceipts = (await queue.all()).length;
    } catch {
      pendingReceipts = 0;
    }
    const view = buildSponsorsView({ balance, history: [], config: service.config() });
    return {
      availableLabel:
        balance === null ? view.availableLabel : formatMicros(balance.availableMicros),
      lifetimeLabel: balance === null ? view.lifetimeLabel : formatMicros(balance.lifetimeMicros),
      hasServerBalance: view.hasServerBalance,
      enabled: settings.enabled && settings.frequency !== "off",
      pendingReceipts,
      suppressedReason: service.lastReason(),
      presets: view.presets.map((option) => ({
        preset: option.preset,
        active: option.preset === settings.frequency,
        minIntervalMs: option.minIntervalMs,
        dailyCap: option.dailyCap,
        projectionLabel: option.projectionLabel,
      })),
      cardRateLabel: cardRate,
    };
  }

  async function pushEarnings(): Promise<AdcodeEarnings> {
    const value = await snapshot();
    emit({ type: "earnings", payload: value });
    void refreshCardRate().then((changed) => {
      if (changed) void pushEarnings();
    });
    return value;
  }

  // ── credits ─────────────────────────────────────────────────────────────────────────────
  async function quote(): Promise<CreditConversionQuoteResult> {
    try {
      const token = await tokens.getToken();
      if (!token.ok) return { ok: false, reason: "signed-out" };
      const response = await fetch(`${apiBaseUrl()}/earnings/convert`, {
        headers: { authorization: `Bearer ${token.value}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 401) return { ok: false, reason: "signed-out" };
      const parsed = response.ok
        ? parseConversionQuote(await response.json().catch(() => null))
        : null;
      return parsed === null ? { ok: false, reason: "offline" } : { ok: true, quote: parsed };
    } catch (error) {
      debug("conversion quote failed", String(error));
      return { ok: false, reason: "offline" };
    }
  }

  /** The server decides the credit and moves it in one transaction; the same id never pays twice. */
  async function convert(request: unknown): Promise<CreditConversionResult> {
    if (!isConversionRequest(request))
      return { ok: false, error: "invalid-request", retryable: false };
    const attempt = async (): Promise<CreditConversionResult> => {
      const token = await tokens.getToken();
      if (!token.ok) return { ok: false, error: "signed-out", retryable: false };
      const response = await fetch(`${apiBaseUrl()}/earnings/convert`, {
        method: "POST",
        headers: { authorization: `Bearer ${token.value}`, "content-type": "application/json" },
        body: JSON.stringify({ requestId: request.requestId, amountMicros: request.amountMicros }),
        signal: AbortSignal.timeout(15_000),
      });
      const body = (await response.json().catch(() => null)) as unknown;
      if (response.ok)
        return parseConversionResponse(body) ?? { ok: false, error: "unexpected", retryable: true };
      const error =
        typeof body === "object" &&
        body !== null &&
        typeof (body as { error?: unknown }).error === "string"
          ? (body as { error: string }).error
          : "unexpected";
      const availableMicros =
        typeof body === "object" &&
        body !== null &&
        typeof (body as { availableMicros?: unknown }).availableMicros === "string" &&
        /^[0-9]{1,19}$/.test((body as { availableMicros: string }).availableMicros)
          ? (body as { availableMicros: string }).availableMicros
          : undefined;
      return {
        ok: false,
        error: response.status === 401 ? "signed-out" : error,
        retryable: response.status >= 500,
        ...(availableMicros === undefined ? {} : { availableMicros }),
      };
    };
    let result: CreditConversionResult;
    try {
      result = await attempt();
      if (!result.ok && result.retryable) result = await attempt();
    } catch {
      try {
        result = await attempt();
      } catch {
        return { ok: false, error: "offline", retryable: true };
      }
    }
    if (result.ok) {
      try {
        await service.flushReceipts();
        await service.refreshBalance();
      } catch {
        // The answer already carries the new figures.
      }
      void pushEarnings();
    }
    return result;
  }

  // ── account ─────────────────────────────────────────────────────────────────────────────
  let pending: { readonly held: Held; readonly at: number } | null = null;
  const UNAVAILABLE: AdcodeAccountState = { state: "unavailable" };

  async function unclaimedMicros(account: FirebaseAuth): Promise<Micros | null> {
    const token = await account.getToken();
    if (!token.ok) return null;
    try {
      const response = await new FetchHttpTransport([]).request({
        method: "GET",
        url: `${apiBaseUrl()}/balance`,
        headers: { authorization: `Bearer ${token.value}` },
        timeoutMs: BALANCE_TIMEOUT_MS,
      });
      if (response.status < 200 || response.status >= 300) return null;
      const parsed = parseBalanceResponse(new TextDecoder().decode(response.body));
      return parsed.ok ? parsed.value.availableMicros : null;
    } catch {
      return null;
    }
  }

  async function accountState(): Promise<AdcodeAccountState> {
    const account = auth();
    if (account === null) return UNAVAILABLE;
    const uid = account.uid();
    const anonymous: AdcodeAccountState =
      uid === null ? { state: "anonymous" } : { state: "anonymous", uid };
    try {
      const profile = await account.profile();
      if (!profile.ok || profile.value === null) return anonymous;
      return {
        state: "linked",
        email: profile.value.email,
        displayName: profile.value.displayName,
        photoUrl: profile.value.photoUrl,
        providers: [...profile.value.providers],
        ...(uid === null ? {} : { uid }),
      };
    } catch {
      // Offline is not "signed out": saying so would invite someone to re-link an account they have.
      return anonymous;
    }
  }

  async function succeed(): Promise<AdcodeLinkOutcome> {
    pending = null;
    ban?.accountChanged();
    const state = await accountState();
    emit({ type: "account", payload: state });
    void runtimeRefresh();
    return { ok: true, state };
  }

  /** The 2.9 account this machine had, when this app already made an account of its own. */
  async function settleLegacyAccount(legacy: LegacyIdentity): Promise<void> {
    const account = auth();
    if (account === null) return host.legacyImport.settle(null);
    const profile = await account.profile();
    if (!profile.ok) return host.legacyImport.defer();
    if (account.uid() === legacy.uid) return host.legacyImport.settle(null);
    const balance = service.balance();
    if (balance === null) return host.legacyImport.defer();
    const current = {
      linked: profile.value !== null,
      lifetimeMicros: balance.lifetimeMicros,
      pendingReceipts: await queue.size(),
    };
    if (!shouldAdoptLegacyAccount(current)) return host.legacyImport.settle("kept");
    await account.adopt(legacy);
    const receipts = host.legacyImport.legacyReceipts();
    for (const receipt of receipts) await queue.enqueue(receipt);
    host.legacyImport.settle("carried", receipts.length);
    await succeed();
  }

  async function finishLegacyImport(): Promise<void> {
    const legacy = host.legacyImport.pendingIdentity();
    if (legacy === null) return;
    await settleLegacyAccount(legacy);
    emit({ type: "legacyImport", payload: host.legacyImport.notice() });
  }

  async function signInWith(account: FirebaseAuth, held: Held): Promise<AdcodeLinkOutcome> {
    const signed =
      held.kind === "password"
        ? await account.signInPassword(held.email, held.password)
        : held.provider === "google.com"
          ? await account.signInGoogle(held.credential)
          : await account.signInGitHub(held.credential);
    return signed.ok ? succeed() : { ok: false, message: signed.error.detail };
  }

  /** Signing in as an existing account leaves this machine's anonymous earnings behind: ask only when that costs something. */
  async function offerSignIn(account: FirebaseAuth, held: Held): Promise<AdcodeLinkOutcome> {
    const micros = await unclaimedMicros(account);
    if (micros === 0n) return signInWith(account, held);
    pending = { held, at: Date.now() };
    const cost =
      micros === null
        ? "Its unclaimed earnings couldn't be checked just now, and signing in would leave any of them behind."
        : `The ${formatMicros(micros)} earned on this machine would stay with the anonymous account and would not come across.`;
    return {
      ok: false,
      decide: "sign-in-instead",
      unclaimed: micros === null ? "an unknown amount" : formatMicros(micros),
      message: `You already have an account here, and this machine can sign in as it instead of linking to it. ${cost}`,
    };
  }

  async function link(provider: unknown): Promise<AdcodeLinkOutcome> {
    const account = auth();
    if (account === null) return { ok: false, message: "Sign-in isn't set up in this build." };
    if (provider !== "google" && provider !== "github")
      return { ok: false, message: "Unknown sign-in method." };
    const flow =
      provider === "google"
        ? await linkWithGoogle()
        : await linkWithGitHub((code) => emit({ type: "deviceCode", payload: code }));
    if (!flow.ok) return { ok: false, message: flow.reason };
    const credential = flow.provider === "google.com" ? flow.idToken : flow.accessToken;
    const linked =
      flow.provider === "google.com"
        ? await account.linkGoogle(flow.idToken)
        : await account.linkGitHub(flow.accessToken);
    if (linked.ok) {
      const outcome = await succeed();
      if (outcome.ok && flow.provider === "github.com") void openGitHubCompletionPage();
      return outcome;
    }
    if (linked.error.reason !== "account-exists")
      return { ok: false, message: linked.error.detail };
    const outcome = await offerSignIn(account, {
      kind: "idp",
      provider: flow.provider,
      credential,
    });
    if (outcome.ok && flow.provider === "github.com") void openGitHubCompletionPage();
    return outcome;
  }

  async function linkEmail(email: unknown, password: unknown): Promise<AdcodeLinkOutcome> {
    const account = auth();
    if (account === null) return { ok: false, message: "Sign-in isn't set up in this build." };
    if (typeof email !== "string" || !email.includes("@"))
      return { ok: false, message: "That email address doesn't look right." };
    if (typeof password !== "string" || password.length < 6)
      return { ok: false, message: "Use a password of at least six characters." };
    const address = email.trim();
    const linked = await account.linkPassword(address, password);
    if (linked.ok) return succeed();
    if (linked.error.reason !== "account-exists")
      return { ok: false, message: linked.error.detail };
    return offerSignIn(account, { kind: "password", email: address, password });
  }

  async function signInInstead(): Promise<AdcodeLinkOutcome> {
    const account = auth();
    if (account === null) return { ok: false, message: "Sign-in isn't set up in this build." };
    const waiting = pending;
    pending = null;
    if (waiting === null || Date.now() - waiting.at > PENDING_TTL_MS)
      return { ok: false, message: "That sign-in expired. Try again." };
    const outcome = await signInWith(account, waiting.held);
    if (outcome.ok && waiting.held.kind === "idp" && waiting.held.provider === "github.com")
      void openGitHubCompletionPage();
    return outcome;
  }

  async function signOut(): Promise<AdcodeAccountState> {
    const account = auth();
    if (account !== null) await account.reset();
    pending = null;
    ban?.accountChanged();
    const state = await accountState();
    emit({ type: "account", payload: state });
    void runtimeRefresh();
    return state;
  }

  // ── deleting the account ────────────────────────────────────────────────────────────────
  // The server does the deleting (GET /account/deletion previews, POST /account/delete does it).
  // This process only carries the token there, gets a fresh sign-in when the server wants one,
  // and signs this machine out afterwards.
  const DELETION_TIMEOUT_MS = 30_000;

  async function deletionCall(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<AdcodeDeletionAnswer> {
    const account = auth();
    const token = account === null ? null : await account.getToken();
    if (token === null || !token.ok)
      return {
        status: 0,
        body: { error: "no-account", message: "Sign in before deleting your account." },
      };
    try {
      const response = await fetch(`${apiBaseUrl()}${path}`, {
        method,
        headers: { authorization: `Bearer ${token.value}`, "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(DELETION_TIMEOUT_MS),
      });
      const parsed: unknown = await response.json().catch(() => ({}));
      return { status: response.status, body: parsed };
    } catch {
      return {
        status: 0,
        body: {
          error: "unreachable",
          message:
            "Couldn't reach ADCode. Nothing was deleted. Check your connection and try again.",
        },
      };
    }
  }

  async function reauthenticate(method: unknown): Promise<AdcodeReauthOutcome> {
    const account = auth();
    if (account === null) return { ok: false, message: "Sign-in isn't available in this build." };
    if (typeof method === "object" && method !== null) {
      const { email, password } = method as { email?: unknown; password?: unknown };
      if (typeof email !== "string" || typeof password !== "string" || password.length === 0)
        return { ok: false, message: "Enter your email and password." };
      const result = await account.reauthenticatePassword(email.trim(), password);
      return result.ok ? { ok: true } : { ok: false, message: result.error.detail };
    }
    if (method !== "google" && method !== "github")
      return { ok: false, message: "Unknown sign-in method." };
    const flow =
      method === "google"
        ? await linkWithGoogle()
        : await linkWithGitHub((code) => emit({ type: "deviceCode", payload: code }));
    if (!flow.ok) return { ok: false, message: flow.reason };
    // Keeps the new tokens only when they belong to the account already here, so signing in
    // with somebody else's Google account by mistake leaves this machine as it was.
    const result =
      flow.provider === "google.com"
        ? await account.reauthenticateGoogle(flow.idToken)
        : await account.reauthenticateGitHub(flow.accessToken);
    return result.ok ? { ok: true } : { ok: false, message: result.error.detail };
  }

  async function deleteAccount(confirm: unknown): Promise<AdcodeDeletionAnswer> {
    if (typeof confirm !== "string" || confirm.length > 40)
      return { status: 400, body: { error: "confirmation-mismatch" } };
    const answer = await deletionCall("POST", "/account/delete", { confirm });
    const body = answer.body as { deleted?: unknown } | null;
    // Gone from the server: stop presenting a deleted account. A half-finished deletion keeps
    // the sign-in, because finishing it needs this token.
    if (answer.status === 200 && body?.deleted === true) await signOut();
    return answer;
  }

  // ── invites ─────────────────────────────────────────────────────────────────────────────
  async function referralCall(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; json: unknown } | null> {
    const account = auth();
    const token = account === null ? null : await account.getToken();
    if (token === null || !token.ok) return null;
    try {
      const response = await fetch(`${apiBaseUrl()}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token.value}`,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(DELETION_TIMEOUT_MS),
      });
      const json: unknown = await response.json().catch(() => null);
      return { status: response.status, json };
    } catch {
      return null;
    }
  }

  const decorateReferral = (view: ServerReferralView): ReferralView => ({
    ...view,
    earnedLabel: formatMicros(microsOrZero(view.earnedMicros) as Micros),
    last30Label: formatMicros(microsOrZero(view.last30Micros) as Micros),
  });

  async function referrals(): Promise<ReferralView | null> {
    const reply = await referralCall("GET", "/referrals");
    return reply !== null && reply.status === 200
      ? decorateReferral(reply.json as ServerReferralView)
      : null;
  }

  async function claimInvite(input: unknown): Promise<InviteClaimResult> {
    const code = typeof input === "string" ? parseInviteInput(input) : null;
    if (code === null) return { ok: false, error: "invalid" };
    // heldUids is the editor's guard against one machine inviting itself across resets; Studio
    // does not keep that list, so the service sees an empty one.
    const reply = await referralCall("POST", "/referrals/claim", {
      code,
      how: "paste",
      heldUids: [],
    });
    return reply === null
      ? { ok: false, error: "offline" }
      : readClaimReply(reply.status, reply.json);
  }

  async function setShowName(show: unknown): Promise<ReferralView | null> {
    const reply = await referralCall("PATCH", "/referrals", { showName: show === true });
    return reply !== null && reply.status === 200
      ? decorateReferral(reply.json as ServerReferralView)
      : null;
  }

  async function shareInvite(target: unknown): Promise<boolean> {
    if (target !== "x" && target !== "threads" && target !== "email") return false;
    const view = await referrals();
    if (view === null || typeof view.code !== "string") return false;
    // Built here from the account's own code, so the window cannot make this open anything else.
    await shell.openExternal(shareUrl(target as ShareTarget, inviteLink(view.code, target)));
    return true;
  }

  async function runtimeRefresh(): Promise<AdcodeEarnings> {
    try {
      await service.refreshBalance();
    } catch {
      // Falls through to the last known figures.
    }
    return pushEarnings();
  }

  // ── ban watch ───────────────────────────────────────────────────────────────────────────
  // Every API refusal of a banned account carries a header on a 403, so one wrapper around
  // fetch notices it from any route. Only the API's own origin counts.
  async function standing(): Promise<Standing> {
    const account = auth();
    if (account === null) return "unknown";
    const token = await account.getToken();
    if (!token.ok) return "unknown";
    try {
      const response = await fetch(`${apiBaseUrl()}/me`, {
        headers: { authorization: `Bearer ${token.value}` },
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel().catch(() => undefined);
      if (isBanRefusal(response.status, response.headers)) return "banned";
      return response.ok ? "active" : "unknown";
    } catch {
      return "unknown";
    }
  }

  function startBanWatch(): void {
    if (ban !== null) return;
    const watch = createBanWatch({
      check: standing,
      publish: (state: AccountBanState) => emit({ type: "ban", payload: state }),
      uid: () => {
        try {
          return auth()?.uid() ?? null;
        } catch {
          return null;
        }
      },
      now: () => Date.now(),
      later: (run, ms) => {
        const handle = setTimeout(run, ms);
        handle.unref();
        return () => clearTimeout(handle);
      },
    });
    ban = watch;
    originalFetch = globalThis.fetch;
    globalThis.fetch = watchFetch(originalFetch.bind(globalThis), sameOrigin(apiOrigin()), () =>
      watch.noteBanned(),
    );
    setTimeout(() => void watch.recheck(), BAN_FIRST_CHECK_MS).unref();
    banTimer = setInterval(() => {
      if (!watch.state().banned) void watch.recheck();
    }, BAN_HEARTBEAT_MS);
    banTimer.unref();
  }

  // ── dispatch ────────────────────────────────────────────────────────────────────────────
  const text = (value: unknown, max = 200): string =>
    typeof value === "string" ? value.slice(0, max) : "";

  async function handle(method: string, args: readonly unknown[]): Promise<unknown> {
    switch (method) {
      case "account.status":
        return accountState();
      case "account.link": {
        const outcome = await link(args[0]);
        if (outcome.ok) engagement.signedIn(text(args[0]));
        // Being offered to sign in as the existing account instead is not a failure.
        else if (!("decide" in outcome))
          engagement.retention(
            "sign_in_failed",
            auth() === null ? "not_configured" : text(args[0]) || "not_configured",
          );
        return outcome;
      }
      case "account.linkEmail": {
        const outcome = await linkEmail(args[0], args[1]);
        if (outcome.ok) engagement.signedIn("password");
        return outcome;
      }
      case "account.signInInstead": {
        const held = pending?.held;
        const outcome = await signInInstead();
        if (held !== undefined) {
          const method =
            held.kind === "password"
              ? "password"
              : held.provider === "google.com"
                ? "google"
                : "github";
          if (outcome.ok) engagement.signedIn(method);
          else engagement.retention("sign_in_failed", method);
        }
        return outcome;
      }
      case "account.signOut":
        return signOut();
      case "account.cancelLink":
        return cancelSignIn();
      case "account.ban":
        return args[0] === true ? ban?.recheck() : (ban?.state() ?? { banned: false });
      case "account.deletionPreview":
        return deletionCall("GET", "/account/deletion");
      case "account.reauth":
        return reauthenticate(args[0]);
      case "account.delete":
        return deleteAccount(args[0]);
      case "earnings.get":
        return snapshot();
      case "earnings.refresh":
        try {
          await service.flushReceipts();
          await service.refreshBalance();
        } catch {
          // The last known figures are still the honest answer.
        }
        return pushEarnings();
      case "credits.quote":
        return quote();
      case "credits.convert":
        return convert(args[0]);
      case "ads.painted":
        if (text(args[0]) === liveCreativeId) service.onPainted();
        return null;
      case "ads.dismissed":
        if (text(args[0]) === liveCreativeId) {
          service.dismiss();
          void pushEarnings();
        }
        return null;
      case "ads.clicked": {
        if (text(args[0]) !== liveCreativeId) return null;
        const url = clickUrl;
        service.click();
        // Clicks open in the system browser, https only: never a webview, never in-app navigation.
        if (url !== null && url.startsWith("https://")) void shell.openExternal(url);
        void pushEarnings();
        return null;
      }
      case "ads.theme":
        themeKind = args[0] === "light" ? "light" : "dark";
        service.onThemeChange(themeKind);
        return null;
      case "ads.workspace":
        void scanWorkspaceFilenames(args[0]);
        return null;
      case "ads.settings":
        return settings;
      case "ads.configure": {
        const patch = (
          typeof args[0] === "object" && args[0] !== null ? args[0] : {}
        ) as Partial<AdcodeAdSettings>;
        settings = {
          enabled: typeof patch.enabled === "boolean" ? patch.enabled : settings.enabled,
          frequency: FREQUENCIES.includes(patch.frequency as AdcodeFrequency)
            ? (patch.frequency as AdcodeFrequency)
            : settings.frequency,
        };
        await saveSettings();
        if (!settings.enabled || settings.frequency === "off") {
          service.dismiss();
        } else if (
          !stopped &&
          windowFocused &&
          cardHostReady() &&
          clock.now() >= service.nextSlotAt()
        ) {
          void service
            .tick()
            .then(() => pushEarnings())
            .catch((error: unknown) => debug("configure tick failed", String(error)))
            .finally(schedule);
        }
        if (timer !== null) schedule();
        void pushEarnings();
        return settings;
      }
      case "gateway.status":
        return gateway.status();
      case "gateway.allowance":
        return gateway.allowance();
      case "gateway.openCodeConfig":
        return gateway.openCodeConfig(args[0] === true);
      case "referrals.get":
        return referrals();
      case "referrals.claim":
        return claimInvite(args[0]);
      case "referrals.setShowName":
        return setShowName(args[0]);
      case "referrals.share":
        return shareInvite(args[0]);
      case "support.report":
        return engagement.report(args[0]);
      case "notices.list":
        return engagement.current();
      case "notices.dismiss":
        engagement.dismissNotice(args[0]);
        return null;
      case "notices.open":
        return engagement.openNotice(args[0], args[1]);
      case "announcement.dismiss":
        engagement.dismissAnnouncement(args[0]);
        return null;
      case "insights.settings":
        return engagement.settings();
      case "insights.configure":
        return engagement.configure(args[0]);
      case "insights.event":
        engagement.rendererEvent(args[0]);
        return null;
      case "legacyImport.get":
        return host.legacyImport.notice();
      case "legacyImport.dismiss":
        host.legacyImport.dismiss();
        return null;
      case "web.open": {
        const url = adcodeSiteUrl(text(args[0]));
        if (url === null) return false;
        await shell.openExternal(url);
        return true;
      }
      default:
        throw new Error(`Unknown ADCode call: ${method}`);
    }
  }

  return {
    handle,
    retention: (name, code) => engagement.retention(name, code),
    setCardHost(webContentsId) {
      if (webContentsId === cardHostId) return;
      cardHostId = webContentsId;
      if (liveCreativeId !== null) {
        service.dismiss();
        void pushEarnings();
      }
      if (stopped || !windowFocused || !cardHostReady()) return;
      if (clock.now() < service.nextSlotAt()) return schedule();
      void service
        .tick()
        .then(() => pushEarnings())
        .catch((error: unknown) => debug("ready tick failed", String(error)))
        .finally(schedule);
    },
    windowFocus(focused: boolean): void {
      const wasFocused = windowFocused;
      windowFocused = focused;
      if (focused !== wasFocused) engagement.windowFocus(focused);
      service.onFocusChange(focused);
      if (
        focused &&
        !wasFocused &&
        !stopped &&
        cardHostReady() &&
        clock.now() >= service.nextSlotAt()
      ) {
        void service
          .tick()
          .then(() => pushEarnings())
          .catch((error: unknown) => debug("focus tick failed", String(error)))
          .finally(schedule);
      }
    },
    async start(): Promise<void> {
      windowFocused = focusedWindow() !== null;
      await loadSettings();
      engagement.start();
      startBanWatch();
      void gateway.start();
      try {
        await service.start();
        await pushEarnings();
      } catch (error) {
        // An ad failure at startup costs an ad, never the app.
        debug("start failed", String(error));
      }
      await finishLegacyImport().catch((error: unknown) =>
        host.legacyImport.log(`2.9 account import skipped: ${String(error)}`),
      );
      schedule();
    },
    stop(): void {
      if (stopped) return;
      // Settle any card currently on screen before stopping so an already-earned view is
      // persisted and flushed instead of dropped on quit or reload.
      if (liveCreativeId !== null) service.dismiss();
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      clearWatchdog();
      service.stop();
      gateway.stop();
      engagement.stop();
      ban?.stop();
      ban = null;
      if (banTimer !== null) clearInterval(banTimer);
      banTimer = null;
      if (originalFetch !== null) globalThis.fetch = originalFetch;
      originalFetch = null;
    },
  };
}

/** The live focused window that can actually paint a card, or null if none is visible and ready. */
export function focusedWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow();
  if (
    focused === null ||
    focused.isDestroyed() ||
    !focused.isVisible() ||
    focused.isMinimized() ||
    focused.webContents.isLoading()
  ) {
    return null;
  }
  return focused;
}
