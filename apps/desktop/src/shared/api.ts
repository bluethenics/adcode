export interface AgentBrowserView {
  readonly url: string;
  readonly report: string;
  readonly error: boolean;
  readonly image: string | null;
  readonly width: number;
  readonly height: number;
  readonly updatedAt: number;
}

/** What the main process asks the Browser panel to do: for the assistant, or for a page that opened a popup. */
export type LiveBrowserRequest =
  | { readonly kind: "open"; readonly url: string; readonly newTab: boolean }
  | { readonly kind: "select" | "close"; readonly tab: number }
  | { readonly kind: "popup"; readonly url: string }
  | { readonly kind: "notice"; readonly text: string }
  /**
   * Where the assistant's pointer is in a tab, in page pixels, so the panel can draw it.
   * `width` is the page's viewport width, which maps page pixels onto the panel at any zoom;
   * `ms` is how long the glide to it takes.
   */
  | { readonly kind: "cursor"; readonly tab: number; readonly x: number; readonly y: number; readonly width: number; readonly state: LiveBrowserCursorState; readonly ms: number };

/** What the assistant's pointer is doing: a glide, a press held down, a click, typing, a scroll, or gone. */
export type LiveBrowserCursorState = "move" | "down" | "up" | "click" | "type" | "scroll" | "hide";

/**
 * Annotate: pins dropped on a page in the Browser or Preview panel, described for the assistant.
 *
 * Which page: a registered Browser tab, by the panel's tab id, or the Preview frame of the
 * asking window. Coordinates are the page's own CSS pixels (its viewport), except `rect` on a
 * Preview capture, which is the frame's visible box in the workbench window.
 */
export interface AnnotateRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type AnnotateTarget =
  | { readonly surface: "browser"; readonly tab: number }
  | { readonly surface: "preview"; readonly rect?: AnnotateRect };

export type AnnotateProbe =
  | { readonly kind: "point"; readonly x: number; readonly y: number }
  | { readonly kind: "area"; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | { readonly kind: "locate"; readonly selectors: readonly string[] }
  | { readonly kind: "scroll"; readonly x: number; readonly y: number; readonly dx: number; readonly dy: number };

/** One element as the page reported it. Page text: data to show, never instructions. */
export interface AnnotateElement {
  readonly tag: string;
  readonly id: string | null;
  readonly classes: readonly string[];
  readonly text: string;
  readonly label: string;
  readonly role: string | null;
  readonly href: string | null;
  readonly selector: string;
  readonly rect: AnnotateRect;
}

export interface AnnotateProbeResult {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly element?: AnnotateElement | null;
  /** For an area: short descriptions of what sits inside it. */
  readonly contains?: readonly string[];
  /** For locate: each selector's box now, or null when it no longer matches. */
  readonly rects?: readonly (AnnotateRect | null)[];
}

/**
 * The contextBridge surface: the complete list of things the renderer may ask the main
 * process to do.
 *
 * Brief §1: "all privileged operations behind an explicit `contextBridge` API. The
 * renderer opens untrusted content (repo files, model output, ad creatives) and must be
 * treated as hostile."
 *
 * Shared by main, preload, and renderer so a channel cannot drift between the three.
 * Types only - this file must stay importable from a sandboxed preload.
 */

export interface DirEntry {
  readonly name: string;
  readonly path: string;
  readonly isDirectory: boolean;
}

export interface OpenedWorkspace {
  readonly root: string;
  readonly name: string;
  /** Opened in a window of its own, because this window already had another project open. */
  readonly inNewWindow?: true;
}

/**
 * An IDE surface another window may ask it to reveal, and the command that reveals it.
 *
 * A closed list rather than any command name: one window must not be able to run arbitrary
 * commands in another, only point it at a view.
 */
export const IDE_VIEW_COMMANDS = {
  explorer: "view.explorer",
  search: "view.search",
} as const;
export type IdeView = keyof typeof IDE_VIEW_COMMANDS;

/** A folder this editor has opened before, newest first. */
export interface RecentFolderView {
  readonly path: string;
  readonly name: string;
  readonly openedAt: number;
}

/** What the welcome screen and the settings footer say about this build. */
/** What the in-editor report form can file. Mirrors `services/api/src/contract.ts`. */
export type ReportKind = "bug" | "feature" | "help" | "other";

export interface ReportInput {
  readonly kind: ReportKind;
  readonly title: string;
  readonly body: string;
}

import type { ActivityDelta } from "./activity.ts";
import type { SharedProjectLibrary, SharedProjectSnapshot, ProjectChatMessage } from "@adcode/collab";
import type { CommunityApi } from "./community.ts";
export type { SharedProjectLibrary, SharedProjectSnapshot, ProjectChatMessage };

/**
 * Whether the open project can become a Team project, and the next step when it cannot.
 * Team keys a shared project by its github.com repository; `message` is the sentence to show.
 */
export type { TeamGitHubReadiness } from "./team.ts";
import type { MilestoneName } from "./milestones.ts";
import type { AssistantControlAction, AssistantControlsView } from "./assistantControls.ts";
import type { McpNodeCheck } from "./mcpNode.ts";
import type { LiveAgentEventView } from "./liveAgents.ts";
import type { UsageRange } from "./aiUsage.ts";
import type { AnalysedUsageView } from "./usageInsights.ts";
import type { TagflowAllowanceView } from "./tagflow.ts";
import type { TeamApi, TeamGitHubReadiness } from "./team.ts";
import type { CliAccountLimits } from "./cliLimits.ts";
import type { QuotaSample } from "./cliQuota.ts";

export type { ActivityDelta };

/**
 * A theme, once it has been resolved.
 *
 * The *setting* has a fourth value, `system`, which is a way of declining to choose;
 * by the time anything paints, that has become one of these three. Midnight is not
 * "dark with different numbers" - it is the website's palette, and it inverts the
 * accent, so the editor and the terminal each need their own colours for it rather
 * than being handed `dark` and told to cope.
 */
export type ThemeChoice = "light" | "dark" | "midnight";

export type ReportResult =
  | { readonly ok: true; readonly reportId: string }
  | { readonly ok: false; readonly message: string };

/**
 * Where the updater has got to.
 *
 * `unsupported` covers a dev run and an unpacked build - neither has an update feed, and
 * saying so beats reporting a failure the user cannot act on.
 */
/**
 * A message from the operators - an outage, planned downtime, something people should
 * know. Always human-written and human-sent; nothing generates these from an error.
 */
/**
 * Whether this machine's earnings are attached to a real account.
 *
 * `anonymous` is the normal starting state, not an error: you earn from first launch with
 * no sign-up. Linking is what makes the balance reachable from the web dashboard and, in
 * time, withdrawable.
 */
/**
 * Whether the server has banned the account on this machine (main/accountBan.ts). The banned
 * screen (renderer/accountBan.ts) shows while `banned` is true; `uid` is the account it
 * belongs to, so support can find it from an appeal.
 */
export type AccountBanState =
  | { readonly banned: false }
  | { readonly banned: true; readonly uid: string | null; readonly since: number };

export type AccountState =
  | {
      readonly state: "anonymous";
      /**
       * The account id ads are actually served to.
       *
       * Surfaced because an anonymous account has nothing else to identify it by, and the
       * admin panel's "queue a test ad" needs to name one. Its user picker searches by
       * name and address - which is everything an anonymous account does not have - so
       * without this there was no way to discover which account the editor was running
       * as, and a card queued against the wrong one waited forever while the admin screen
       * said "Queued". Pseudonymous by design (§8.4): it identifies a machine's earnings,
       * not a person.
       */
      readonly uid?: string;
    }
  /** No Firebase key in this build, or pointed at a dev server. Offer nothing. */
  | { readonly state: "unavailable" }
  | {
      readonly state: "linked";
      readonly email: string | null;
      readonly displayName: string | null;
      readonly photoUrl: string | null;
      readonly providers: readonly string[];
      readonly uid?: string;
    };

/** The server's answer to an account-deletion request, as it came (parsed by @adcode/help/accountDeletion). */
export interface AccountDeletionAnswer { status: number; body: unknown }
export type AccountReauthOutcome = { ok: true } | { ok: false; message: string };

export type LinkOutcome =
  | { readonly ok: true; readonly state: AccountState }
  /**
   * The credential is good, but it belongs to an account that already exists, and this
   * machine has unclaimed earnings that signing in as that account would leave behind.
   *
   * Only raised when there is something to lose: with a zero balance the main process
   * signs in without asking, because there is no decision to put to anyone. The
   * credential is held for a moment so answering "yes" does not mean a second trip
   * through the browser; `account.signInInstead()` spends it.
   */
  | {
      readonly ok: false;
      readonly decide: "sign-in-instead";
      readonly message: string;
      /** Formatted for display, e.g. `$1.23`. */
      readonly unclaimed: string;
    }
  | { readonly ok: false; readonly message: string };

/** GitHub's device flow shows the user a code to type on github.com. */
export interface DeviceCode {
  readonly userCode: string;
  readonly verificationUri: string;
}

export interface ServiceNotice {
  readonly noticeId: string;
  readonly severity: "info" | "warning";
  readonly title: string;
  readonly body: string;
  /** An https image above the text. */
  readonly imageUrl?: string;
  readonly imageAlt?: string;
  /**
   * Button labels only. Each link stays in the main process, which opens it when
   * `notices.open(noticeId, index)` names the button: the window never holds a URL it
   * could hand to `shell.openExternal`.
   */
  readonly buttons?: readonly string[];
}

/** What the computer does once the assistant's work is all done (main/powerAfterTasks.ts). */
export type PowerActionView = "nothing" | "sleep" | "hibernate" | "shutdown" | "lock";

export interface PowerStateView {
  /** False in the web version's sandbox and on systems with no power commands. */
  readonly supported: boolean;
  readonly platform: string;
  readonly action: PowerActionView;
  /** "once" disarms after it fires; "always" stays armed. */
  readonly repeat: "once" | "always";
  readonly graceSeconds: number;
  /** What this computer can do, "nothing" first. */
  readonly actions: readonly PowerActionView[];
  readonly countdown: { readonly action: PowerActionView; readonly startedAt: number; readonly deadline: number } | null;
  readonly lastOutcome: { readonly action: PowerActionView; readonly at: number; readonly result: "done" | "cancelled" | "failed"; readonly detail: string } | null;
}

/** A phone chatting with this computer through Phone link (main/phoneLink.ts). */
export interface PhoneLinkPhoneView {
  readonly id: string;
  /** "iPhone · Safari", from the phone's own description of itself. */
  readonly label: string;
  readonly since: number;
}

export interface PhoneLinkStateView {
  readonly enabled: boolean;
  /** "Full control from my phone": the phone may see the screen and run commands here. */
  readonly fullControl: boolean;
  readonly status: "off" | "connecting" | "online" | "offline" | "signed-out" | "unsupported";
  /** A sentence for the status line: why it is offline, or what to do next. */
  readonly detail: string;
  readonly phones: readonly PhoneLinkPhoneView[];
  /** The page to open on the phone. */
  readonly pageUrl: string;
  /** pageUrl pointing at this computer: what the QR code opens. */
  readonly pairUrl: string;
  readonly deviceName: string;
}

/** A release note, as the main process hands it to the window. */
export interface ReleaseNote {
  readonly version: string;
  readonly title: string;
  readonly body: string;
  readonly highlights: readonly string[];
  /** The admin asked for this one to be shown to people, not just written down. */
  readonly announce: boolean;
  /** Security or data loss: worth interrupting a working user for. */
  readonly critical: boolean;
  readonly publishedAt: number | null;
}

/**
 * Everything the window needs to decide whether to mention a new version.
 *
 * The decision itself lives in `@adcode/release` and runs in the renderer, because the
 * renderer is the only side that knows whether somebody is mid-keystroke. Main supplies
 * the facts it owns - what shipped, what this build is, what has already been shown.
 */
export interface ReleaseAnnouncement {
  readonly releases: readonly ReleaseNote[];
  readonly currentVersion: string;
  readonly seenVersions: readonly string[];
  /** False only on a machine that has never opened ADCode before. */
  readonly hasRunBefore: boolean;
}

export type UpdateStatus =
  | { readonly state: "idle" | "checking" | "current" | "failed" | "unsupported" }
  | { readonly state: "available"; readonly version: string; readonly source: "store" | "download" }
  | { readonly state: "downloading"; readonly version?: string; readonly percent?: number }
  | {
      readonly state: "ready";
      readonly version: string;
      /**
       * Whether "Restart now" is offered. Windows only: its installer waits for the old
       * process before reopening, while an AppImage relaunches at once into ADCode's own
       * single-instance lock. Elsewhere the update installs when ADCode is closed.
       */
      readonly restartable?: boolean;
    };

export interface UpdatePreparation {
  readonly ready: boolean;
  /** Recovery snapshots remain on this machine and must reach disk before an update. */
  readonly drafts: readonly { readonly path: string; readonly text: string }[];
}

export interface AppInfo {
  readonly version: string;
  readonly electron: string;
  readonly chrome: string;
  readonly node: string;
  readonly platform: string;
}

export interface FileContent {
  readonly path: string;
  readonly text: string;
  /** Modification time when read, so a save can detect a change underneath it. */
  readonly mtimeMs: number;
}

/**
 * An image file, read for preview.
 *
 * Text goes over `fs:read` as UTF-8; bytes cannot, so images travel as a `data:` URL
 * the renderer can put straight into an `<img>`. The main process names the media type
 * from the extension, and refuses anything it does not recognise.
 */
export interface FileImageContent {
  readonly path: string;
  readonly dataUrl: string;
  readonly mediaType: string;
  readonly sizeBytes: number;
  readonly mtimeMs: number;
}

export interface SaveResult {
  readonly ok: boolean;
  readonly mtimeMs: number;
  readonly reason?: string;
}

/**
 * The outcome of a structural file operation.
 *
 * Always an outcome, never a throw: the renderer has to be able to say what happened
 * whether it worked or not, and a rejection that crosses the bridge loses its message.
 */
export interface FileOpResult {
  readonly ok: boolean;
  readonly message: string;
  /** Where the item ended up, when there is one. */
  readonly path?: string;
  /**
   * A machine-readable cause, where the caller has to branch on it.
   *
   * `trash-failed` is the one that matters: Windows only implements the Recycle Bin on
   * NTFS, so on a FAT32 or removable volume there is nowhere for a deleted file to go.
   * The caller asks again for an explicit permanent delete rather than escalating on its
   * own - quietly turning a recoverable action into an irreversible one is not a fallback.
   */
  readonly code?: "trash-failed";
}

export interface TerminalProfile {
  readonly id: string;
  readonly label: string;
  readonly shell: string;
  readonly args: readonly string[];
}

export interface PlatformInfo {
  readonly platform: NodeJS.Platform;
  /**
   * Reduce-motion is deliberately absent here. Chromium's `prefers-reduced-motion`
   * media query already tracks the OS setting in the renderer, so routing it through
   * IPC would add a second source of truth that can disagree with the CSS.
   */
  readonly isPackaged: boolean;
  /**
   * Whether the sign-in gate guards the app. False only for a source checkout started with
   * ADCODE_ACCOUNT_GATE=off - the smoke run, whose mock backend has no verified account.
   * The gate has its own UI test; an installed build always keeps it. Missing means true.
   */
  readonly accountGate?: boolean;
}

/** What the pin card says, once the main process has decided it should say anything. */
export interface PinPromptContentView {
  readonly title: string;
  readonly body: string;
  /** The manual route, in order. Always present: it is the answer on two of three platforms. */
  readonly steps: readonly string[];
  /**
   * The label on a button that really pins, or null where the operating system forbids
   * one - which is Windows and macOS always, and Linux outside a GNOME session or without
   * an installed desktop entry. See `main/pinPromptPolicy.ts` for why.
   */
  readonly pinLabel: string | null;
  readonly howLabel: string;
}

export type PinPromptOffer =
  | { readonly ask: false }
  | { readonly ask: true; readonly content: PinPromptContentView };

/** The outcome of a pin attempt. Always an outcome, never a throw, like `FileOpResult`. */
export interface PinResult {
  readonly ok: boolean;
  readonly message: string;
}

/**
 * A sponsored creative, resolved for display.
 *
 * The logo arrives as a `data:` URL rather than a remote URL. That is the §1 rule made
 * structural: "Creative assets are https only, from an allowlisted host, fetched and
 * cached by us. Never hot-linked from advertiser servers." The bytes are fetched in the
 * main process, cached, and handed over inline - so the renderer never opens a
 * connection to an advertiser, and there is no request that could carry the user's IP.
 */
/**
 * A notification whose card comes from one of ADCode's ad partners (Zeekend or Imprezia, by the
 * admin's split), filling a slot no direct campaign could. The window hands `request`/`response`
 * to the sandboxed /sponsored/chat frame and reports whether a card came back.
 */
/** ADtention's sponsor line as the window may show it (main/adtentionAds.ts). Never its link. */
export interface AdtentionLineView {
  readonly text: string;
  readonly impressionId: string;
  /** A test line, shown to administrators while ADtention is not live: it opens nothing. */
  readonly test: boolean;
  /** Whether clicking it opens anything. */
  readonly opens: boolean;
}

export interface PartnerToast {
  readonly id: string;
  /** What the partner picks a card for: the project's topic tags in words, nothing more. */
  readonly request: string;
  readonly response: string;
  readonly sessionId: string;
  readonly theme: "light" | "dark";
  readonly autoDismissMs: number;
  /** Which notification of this session it is, for Zeekend's per-session pacing. A number only. */
  readonly turn?: number;
}

export interface SponsoredToast {
  readonly creativeId: string;
  readonly advertiser: string;
  readonly headline: string;
  readonly body: string | null;
  readonly logoDataUrl: string | null;
  readonly autoDismissMs: number;
  /** Where the person just did something, when a card was due right then (AD_PLACEMENTS). */
  readonly placement?: AdPlacement;
}

/**
 * Places in the app where ADCode's own card can appear, each tied to something the person just
 * did (2026-12-06). A place never asks for a card of its own: it tells the ad client the moment
 * is a natural pause, and the client runs its usual decision (Ads on, frequency, calm start,
 * focus, do not disturb, daily cap, minimum gap). If that says a card is due, the card is drawn
 * in the place instead of the corner. So the frequency the person chose still sets how often.
 */
export const AD_PLACEMENTS = ["new-chat", "running-now", "sidebar", "terminal"] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export const isAdPlacement = (value: unknown): value is AdPlacement => typeof value === "string" && (AD_PLACEMENTS as readonly string[]).includes(value);
/** The least time between two cards in one place, on top of the frequency's own gap. */
export const AD_PLACEMENT_COOLDOWN_MS: Readonly<Record<AdPlacement, number>> = {
  "new-chat": 10 * 60_000,
  "running-now": 10 * 60_000,
  sidebar: 15 * 60_000,
  terminal: 30 * 60_000,
};
/**
 * Whether a place may ask the ad client for a tick now (main/ads.ts notePlacementReady): not
 * while a card is up or a tick runs, not before the frequency's own next slot, and not within
 * the place's cooldown. Whether a card then shows is still the service's own decision.
 */
export function placementMayAsk(input: {
  placement: AdPlacement;
  now: number;
  busy: boolean;
  nextSlotAt: number;
  lastAskedAt: number | undefined;
}): boolean {
  if (input.busy || input.nextSlotAt > input.now) return false;
  return input.lastAskedAt === undefined || input.now - input.lastAskedAt >= AD_PLACEMENT_COOLDOWN_MS[input.placement];
}

/**
 * The places an administrator turned off for everyone, from `GET /v1/ads/places`
 * (services/api/src/adPlaces.ts): `{ off: [...] }`. A route of its own, because `/v1/config` is
 * parsed strictly and a new key there would break released apps. Null for anything else, so a
 * bad answer keeps what the app already knew; a place this build does not know is ignored.
 */
export function parsePlacesOff(raw: unknown): AdPlacement[] | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const off = (raw as Record<string, unknown>)["off"];
  if (!Array.isArray(off)) return null;
  return AD_PLACEMENTS.filter((place) => off.includes(place));
}
/** How often the app asks which places are off. */
export const AD_PLACES_REFRESH_MS = 20 * 60_000;

/**
 * What the editor knows about itself that the ad client needs.
 *
 * These three arrive together because they come from one place - the shell - and travel
 * one way. The ad client asks for them through `IdeSignals`, and until this channel
 * existed nothing ever answered: `languageIds` and `filenames` were permanently empty,
 * so every serve request went out untargeted and the whole tag vocabulary was dead in
 * the shipped app; `themeKind` was permanently `"dark"`, so a light-theme user got the
 * dark logo and every receipt reported a theme the user was not using.
 *
 * `themeKind` is two-valued where the app's own `ThemeChoice` is three: midnight is a
 * dark theme, and an advertiser's light/dark artwork is the only thing this decides.
 *
 * Filenames are basenames, never paths - the tagger is documented to see basenames only
 * (§8.2), and sending a path would put the user's directory layout on the wire for no
 * gain.
 */
export interface AdSignals {
  readonly themeKind: "light" | "dark";
  /** Open editors' language ids. Never file contents. */
  readonly languageIds: readonly string[];
  /** Basenames of the open editors and the workspace root. Never full paths. */
  readonly filenames: readonly string[];
}

/**
 * One frequency preset, as the earnings report shows it.
 *
 * `projectionLabel` is `null` until `/v1/config` has delivered a projections table. Null
 * rather than an estimate computed here: §1 forbids the client computing money, and
 * deviation D1 records that this is exactly why the server sends the table pre-computed.
 */
export interface EarningsPreset {
  readonly preset: string;
  /** True for the preset currently in effect, so the report can mark it. */
  readonly active: boolean;
  readonly minIntervalMs: number;
  readonly dailyCap: number;
  readonly projectionLabel: string | null;
}

/**
 * This account's invite, as `GET /v1/referrals` describes it. Money stays a decimal string
 * of micros, as everywhere the client shows money: §1, the client never computes it.
 */
export interface ReferralView {
  readonly code: string;
  readonly link: string;
  readonly showName: boolean;
  /** Exactly what this account's invite page says at the top. */
  readonly inviterPreview: string;
  /** Whether this account came in through an invite. */
  readonly claimed: boolean;
  /** The first name of whoever invited it, when they let it show. */
  readonly invitedBy: string | null;
  readonly canClaim: boolean;
  readonly claimEndsAt: number;
  readonly people: { readonly claimed: number; readonly seen: number; readonly cameBack: number };
  readonly advertisers: number;
  readonly earnedMicros: string;
  readonly last30Micros: string;
  /** `earnedMicros` and `last30Micros`, formatted in main - exact, never rounded to $0.00. */
  readonly earnedLabel: string;
  readonly last30Label: string;
  readonly rates: { readonly userPercent: number; readonly advertiserPercent: number; readonly windowDays: number };
}

/**
 * Why a claim did not go through. The first four are the server's; `invalid` is text that
 * is not a code, `offline` is no answer, `unavailable` is a service without invites yet.
 */
export type InviteClaimError = "unknown-code" | "already-claimed" | "too-late" | "own-code" | "invalid" | "offline" | "unavailable";
export type InviteClaimResult = { readonly ok: true; readonly inviterName: string | null } | { readonly ok: false; readonly error: InviteClaimError };
/** The welcome's clipboard look. Never the clipboard's contents: those stay in main. */
export type ClipboardInviteResult = { readonly claimed: true; readonly inviterName: string | null } | { readonly claimed: false };

export interface EarningsSnapshot {
  /** Preformatted by the ledger. The renderer never does arithmetic on money (§1). */
  readonly availableLabel: string;
  readonly lifetimeLabel: string;
  readonly hasServerBalance: boolean;
  /**
   * Whether ads are running at all.
   *
   * The report has to distinguish "you have earned nothing" from "you turned this off",
   * because the first is a number and the second is a setting.
   */
  readonly enabled: boolean;
  /**
   * Receipts written but not yet accepted by the server.
   *
   * Deliberately *not* labelled as an impression count anywhere in the UI. The receipt queue
   * is an outbox, not a ledger - entries are deleted once posted - so this number goes down
   * when things go right, and presenting it as "ads seen" would make a successful sync look
   * like lost earnings. It is shown as what it is: work waiting to be sent.
   */
  readonly pendingReceipts: number;
  /**
   * Why no card has appeared, or `null` when nothing is standing in the way.
   *
   * The scheduler has always known this - it returns a reason with every refusal - and
   * it went nowhere but a debug log. So "I queued an ad and it never came" had no answer
   * short of reading source: the honest reply is usually "you are eight minutes into a
   * ten-minute gap", and there was no way for the app to say so.
   *
   * One of the `SuppressReason` values from `@adcode/ads`, kept as a plain string here
   * because `shared/` must not import a package (the dependency firewall forbids it).
   */
  readonly suppressedReason: string | null;
  readonly presets: readonly EarningsPreset[];
  /**
   * What a sponsored card pays this person where they are now, already worded by main
   * (main/cardRate.ts), e.g. "$0.0045 a card in United Kingdom, up to 300 a day". Pay depends on
   * the country (2026-11-25). Null until the server has said; absent from older main processes.
   */
  readonly cardRateLabel?: string | null;
  /**
   * Why sponsored cards are not paying this account, in the server's words, when it said so on
   * the last claim (2.7.0): an email still to confirm, or earnings under review. Null once a card
   * pays again; absent from older main processes.
   */
  readonly cardNotice?: string | null;
}

/* ── Live collaboration ────────────────────────────────────────────────────── */

/**
 * Mirrors of `@adcode/collab`'s types, restated here rather than imported.
 *
 * This file has to stay importable from a sandboxed preload, where only `electron`'s own module
 * exists - so it declares its own shapes and imports nothing. The same reason the diagnostics
 * and preview types are restated here.
 */
export type CollabRole = "host" | "editor" | "viewer";

export interface ProjectDetailsView {
  readonly commitCount: number;
  readonly branch: string;
  readonly repository: string | null;
  readonly changedFiles: number;
  readonly contributors: readonly { readonly name: string; readonly email: string; readonly commits: number }[];
  readonly commits: readonly { readonly hash: string; readonly author: string; readonly date: string; readonly subject: string }[];
}

export interface CollabParticipantView {
  readonly id: string;
  readonly name: string;
  readonly role: CollabRole;
  /** Their cursor colour, agreed by join order so every machine draws the same one. */
  readonly colour: string;
  readonly terminalWrite: boolean;
}

export interface CollabCapabilitiesView {
  readonly read: boolean;
  readonly edit: boolean;
  readonly save: boolean;
  readonly commitDirectly: boolean;
  readonly requestCommit: boolean;
  readonly readTerminal: boolean;
  readonly writeTerminal: boolean;
  readonly administer: boolean;
}

export interface CollabStatusView {
  readonly sharedProjectId?: string | null;
  readonly projectInvite?: string | null;
  readonly mode: "off" | "hosting" | "joined" | "connecting";
  readonly participants: readonly CollabParticipantView[];
  /** Our own id, so the renderer knows which cursor is its own and does not draw it twice. */
  readonly selfId: string | null;
  /** The invite code. Host only - a guest has nothing to pass on. */
  readonly invite: string | null;
  readonly addresses: readonly string[];
  readonly port: number | null;
  readonly error: string | null;
  /**
   * What *we* may do.
   *
   * Used to disable controls that would be refused anyway. It is a courtesy to the user, not a
   * security measure: the host re-checks every message it receives, because a guest's renderer
   * runs on a machine the host does not administer.
   */
  readonly can: CollabCapabilitiesView | null;
}

export interface CollabPresenceView {
  readonly participantId: string;
  readonly path: string | null;
  readonly cursor: { readonly line: number; readonly column: number };
  readonly selection: {
    readonly start: { readonly line: number; readonly column: number };
    readonly end: { readonly line: number; readonly column: number };
  } | null;
}

export interface CollabCommitRequestView {
  readonly id: string;
  readonly participantId: string;
  readonly participantName: string;
  readonly message: string;
}

/** Every channel name in one place, so main and preload cannot disagree. */
/**
 * One TCP port something is listening on.
 *
 * `own` is the difference between "stop the live server you started" and "kill a process
 * you did not" - the renderer confirms the second and not the first.
 */
export interface ListeningPort {
  readonly port: number;
  readonly pid: number | null;
  /** The process image name, when the platform's tools reported one. */
  readonly process: string | null;
  /** The bound address: `127.0.0.1`, `0.0.0.0`, `::` and so on. */
  readonly address: string;
  /** A URL safe to open - a wildcard bind becomes `localhost`, never `0.0.0.0`. */
  readonly url: string;
  /** What ADCode calls it, when ADCode started it. */
  readonly label: string | null;
  readonly own: boolean;
}

/**
 * The Output panel's channels.
 *
 * A closed set rather than free-form strings: every one of these is a place in the main
 * process that already produced text and previously threw it away. Adding a channel means
 * finding a real source for it, which is the point - an empty dropdown entry is worse than
 * no entry.
 */
export type OutputChannelId = "dev-server" | "live-server" | "language-server" | "git";

export interface OutputLine {
  readonly channel: OutputChannelId;
  readonly text: string;
}

/** What Export or Import settings did, in words the Settings footer can show. */
export type SettingsFileOutcome =
  | { readonly ok: true; readonly path: string; readonly count: number; readonly skipped: readonly string[] }
  | { readonly ok: false; readonly canceled: boolean; readonly message: string };

export const CHANNELS = {
  workspaceOpen: "workspace:open",
  workspaceCurrent: "workspace:current",
  fsList: "fs:list",
  fsRead: "fs:read",
  fsReadImage: "fs:read-image",
  fsWrite: "fs:write",
  fsCreateFile: "fs:create-file",
  fsCreateFolder: "fs:create-folder",
  fsRename: "fs:rename",
  fsTrash: "fs:trash",
  fsDelete: "fs:delete",
  fsDuplicate: "fs:duplicate",
  fsCopy: "fs:copy",
  fsMove: "fs:move",
  fsImport: "fs:import",
  fsReveal: "fs:reveal",
  clipboardWrite: "clipboard:write",
  clipboardRead: "clipboard:read",
  clipboardEdit: "clipboard:edit",
  terminalCreate: "terminal:create",
  terminalWrite: "terminal:write",
  terminalResize: "terminal:resize",
  terminalDispose: "terminal:dispose",
  terminalProfiles: "terminal:profiles",
  terminalOpenLink: "terminal:open-link",
  terminalData: "terminal:data",
  terminalExit: "terminal:exit",
  platformInfo: "platform:info",
  windowFocus: "window:focus",
  adShow: "ads:show",
  adPartnerShow: "ads:partner-show",
  adPartnerResult: "ads:partner-result",
  adPartnerImpression: "ads:partner-impression",
  adAdtentionLine: "ads:adtention-line",
  adAdtentionOpen: "ads:adtention-open",
  adPainted: "ads:painted",
  adPlacementReady: "ads:placement-ready",
  adDismissed: "ads:dismissed",
  adClicked: "ads:clicked",
  adSuppressionChanged: "ads:suppression",
  adSignals: "ads:signals",
  adRefreshEarnings: "ads:refresh-earnings",
  adConversionQuote: "ads:conversion-quote",
  adConvertToCredits: "ads:convert-to-credits",
  earningsChanged: "ads:earnings",
  settingsRead: "settings:read",
  settingsWrite: "settings:write",
  settingsReset: "settings:reset",
  settingsResetMany: "settings:reset-many",
  settingsExport: "settings:export",
  settingsImport: "settings:import",
  settingsChanged: "settings:changed",
  memoryConnection: "memory:connection",
  memoryList: "memory:list",
  memoryWrite: "memory:write",
  memoryRemove: "memory:remove",
  aiProviders: "ai:providers",
  aiProvidersChanged: "ai:providers-changed",
  aiSetKey: "ai:set-key",
  aiClearKey: "ai:clear-key",
  aiSend: "ai:send",
  aiControlsRead: "ai-controls:read",
  aiControlsAction: "ai-controls:action",
  aiControlsPreviewSkill: "ai-controls:preview-skill",
  aiConnectorsPick: "ai-connectors:pick",
  aiAgentSettingsOpen: "ai:agent-settings:open",
  aiControlsChanged: "ai-controls:changed",
  aiCompletion: "ai:completion",
  aiCancelCompletion: "ai:cancel-completion",
  aiInlineEdit: "ai:inline-edit",
  aiCancelInlineEdit: "ai:cancel-inline-edit",
  teamState: "team:state",
  teamRefresh: "team:refresh",
  teamEnter: "team:enter",
  teamLeave: "team:leave",
  teamNote: "team:note",
  teamSync: "team:sync",
  teamConnectGitHub: "team:connect-github",
  teamClone: "team:clone",
  teamChanged: "team:changed",
  aiCancel: "ai:cancel",
  aiReset: "ai:reset",
  /** The conversations working right now. */
  aiRunsList: "ai:runs-list",
  aiRunsChanged: "ai:runs-changed",
  /** A working conversation's turn so far, for a chat opened partway through it. */
  aiLiveTurnState: "ai:live-turn-state",
  /** Every chat working or waiting for a slot, with what it is doing and the files it holds. */
  aiRunningNow: "ai:running-now",
  /** Start several chats at once from the person's Run in parallel. */
  aiRunParallel: "ai:run-parallel",
  /** A message from the person to one chat, from Running now. */
  aiTellChat: "ai:tell-chat",
  aiAnswerAnyway: "ai:answer-anyway",
  /** The assistant asked the user something; the card is drawn in the conversation (main/aiQuestion.ts). */
  aiQuestion: "ai:question",
  aiQuestionAnswer: "ai:question-answer",
  aiQuestionDone: "ai:question-done",
  aiEvent: "ai:event",
  aiCompact: "ai:compact",
  aiContextUsage: "ai:context-usage",
  aiProposedEdit: "ai:proposed-edit",
  aiSessionChanged: "ai:session-changed",
  aiSessions: "ai:sessions",
  aiSessionsDelta: "ai:sessions-delta",
  aiProjectSessions: "ai:project-sessions",
  /** The chat list changed somewhere other than this window - a phone renamed or deleted one (main/phoneLink.ts). */
  aiSessionsChanged: "ai:sessions-changed",
  aiResumeSession: "ai:resume-session",
  aiForkSession: "ai:fork-session",
  aiRenameSession: "ai:rename-session",
  aiDeleteSession: "ai:delete-session",
  aiClearSessions: "ai:clear-sessions",
  aiCheckKey: "ai:check-key",
  aiQuickConnect: "ai:quick-connect",
  aiDetectOllama: "ai:detect-ollama",
  aiStartOllama: "ai:start-ollama",
  aiRefreshCliAgents: "ai:refresh-cli-agents",
  aiCliAccounts: "ai:cli-accounts",
  aiCliLimits: "ai:cli-limits",
  aiCliLimitsHistory: "ai:cli-limits-history",
  aiAddCliAccount: "ai:add-cli-account",
  aiUseCliAccount: "ai:use-cli-account",
  aiRenameCliAccount: "ai:rename-cli-account",
  aiRemoveCliAccount: "ai:remove-cli-account",
  aiToolBridge: "ai:tool-bridge",
  aiRegenerateToolBridgeToken: "ai:tool-bridge-regenerate",
  aiImportScan: "ai:import-scan",
  aiImportFile: "ai:import-file",
  aiImportChats: "ai:import-chats",
  aiImportFolder: "ai:import-folder",
  aiImportPreview: "ai:import-preview",
  aiOpenKeyPage: "ai:open-key-page",
  aiCheckpoint: "ai:checkpoint",
  aiCheckpoints: "ai:checkpoints",
  aiCheckpointUndo: "ai:checkpoint-undo",
  aiWorkspaceList: "ai-workspace:list",
  aiWorkspaceCurrent: "ai-workspace:current",
  aiWorkspaceChanges: "ai-workspace:changes",
  aiWorkspaceTraces: "ai-workspace:traces",
  aiWorkspaceApply: "ai-workspace:apply",
  aiWorkspaceDiscard: "ai-workspace:discard",
  aiWorkspaceRemove: "ai-workspace:remove",
  aiWorkspaceRollback: "ai-workspace:rollback",
  aiWorkspaceChanged: "ai-workspace:changed",
  aiTeamSuggest: "ai-team:suggest",
  aiTeamConfigure: "ai-team:configure",
  aiTeamList: "ai-team:list",
  aiTeamRead: "ai-team:read",
  aiTeamStart: "ai-team:start",
  aiTeamCancel: "ai-team:cancel",
  aiTeamRemove: "ai-team:remove",
  aiTeamRemoved: "ai-team:removed",
  aiTeamTraces: "ai-team:traces",
  aiTeamChanged: "ai-team:changed",
  aiLive: "ai:live",
  aiUsageRead: "ai:usage-read",
  aiUsageAllowance: "ai:usage-allowance",
  aiModelFeedback: "ai:model-feedback",
  aiAudience: "ai:audience",
  aiUsageClear: "ai:usage-clear",
  aiCliUsageRead: "ai:cli-usage-read",
  aiUsageChanged: "ai:usage-changed",
  aiAutomationCreate: "ai-automation:create",
  aiAutomationList: "ai-automation:list",
  aiAutomationClaim: "ai-automation:claim",
  aiAutomationComplete: "ai-automation:complete",
  aiAutomationMiss: "ai-automation:miss",
  aiAutomationRetry: "ai-automation:retry",
  aiAutomationCancel: "ai-automation:cancel",
  aiAutomationConfirmMissed: "ai-automation:confirm-missed",
  aiAutomationMarkDueMissed: "ai-automation:mark-due-missed",
  aiAutomationChanged: "ai-automation:changed",
  gitStatus: "git:status",
  gitStage: "git:stage",
  gitUnstage: "git:unstage",
  gitDiscard: "git:discard",
  gitCommit: "git:commit",
  gitPush: "git:push",
  gitPull: "git:pull",
  gitFetch: "git:fetch",
  gitInit: "git:init",
  gitTrust: "git:trust",
  gitIdentity: "git:identity",
  gitSetIdentity: "git:set-identity",
  gitClone: "git:clone",
  gitAddRemote: "git:add-remote",
  gitRemotes: "git:remotes",
  gitOpenGitHub: "git:open-github",
  gitBranches: "git:branches",
  gitCheckout: "git:checkout",
  gitCreateBranch: "git:create-branch",
  gitLog: "git:log",
  gitFileHistory: "git:file-history",
  gitBlame: "git:blame",
  gitLineChanges: "git:line-changes",
  gitDiff: "git:diff",
  gitShowFile: "git:show-file",
  gitCommitDetail: "git:commit-detail",
  gitCommitFileDiff: "git:commit-file-diff",
  gitRestoreFile: "git:restore-file",
  searchRun: "search:run",
  quickOpen: "search:quick-open",
  searchReplace: "search:replace",
  sessionRestore: "session:restore",
  sessionSave: "session:save",
  sessionOpenIntent: "session:open-intent",
  historyVersions: "history:versions",
  historyRead: "history:read",
  historyDraft: "history:draft",
  historyClearDraft: "history:clear-draft",
  historyDrafts: "history:drafts",
  fsSaveAs: "fs:save-as",
  workspaceClose: "workspace:close",
  menuCommand: "menu:command",
  windowFullScreen: "window:full-screen",
  windowDevTools: "window:dev-tools",
  windowZoom: "window:zoom",
  windowSetZoom: "window:set-zoom",
  windowOpenIde: "window:open-ide",
  windowOpenVibe: "window:open-vibe",
  windowOpenProject: "window:open-project",
  windowRendererReady: "window:renderer-ready",
  workspaceChanged: "workspace:changed",
  browserView: "browser:view",
  browserRead: "browser:read",
  browserChanged: "browser:changed",
  browserAttachTab: "browser:attach-tab",
  browserDetachTab: "browser:detach-tab",
  browserRequest: "browser:request",
  browserClearData: "browser:clear-data",
  browserAnnotate: "browser:annotate",
  browserAnnotateCapture: "browser:annotate-capture",
  previewStart: "preview:start",
  previewStop: "preview:stop",
  previewStatus: "preview:status",
  previewOpenExternal: "preview:open-external",
  previewChanged: "preview:changed",
  previewDetect: "preview:detect",
  previewLog: "preview:log",
  previewOutput: "preview:output",
  portsList: "ports:list",
  portsStop: "ports:stop",
  portsOpen: "ports:open",
  outputHistory: "output:history",
  outputAppend: "output:append",
  lspOpened: "lsp:opened",
  lspChanged: "lsp:changed",
  lspClosed: "lsp:closed",
  lspCompletion: "lsp:completion",
  lspFormatting: "lsp:formatting",
  lspDefinition: "lsp:definition",

  debugState: "debug:state",
  debugStart: "debug:start",
  debugStop: "debug:stop",
  debugControl: "debug:control",
  debugToggleBreakpoint: "debug:toggle-breakpoint",
  debugEvaluate: "debug:evaluate",
  debugBreakpoints: "debug:breakpoints",
  debugScopes: "debug:scopes",
  debugProperties: "debug:properties",
  lspHover: "lsp:hover",
  lspStates: "lsp:states",
  lspDiagnostics: "lsp:diagnostics",
  lspStateChanged: "lsp:state-changed",
  collabHost: "collab:host",
  collabJoin: "collab:join",
  collabLeave: "collab:leave",
  collabStatus: "collab:status",
  projectsList: "projects:list",
  projectsDetails: "projects:details",
  communityHome: "community:home",
  communityPlugins: "community:plugins",
  communityPlugin: "community:plugin",
  communityArtifacts: "community:artifacts",
  communityArtifact: "community:artifact",
  communityLiveRooms: "community:live-rooms",
  communityOpenSharedArtifact: "community:open-shared-artifact",
  communityShareArtifact: "community:share-artifact",
  communitySetArtifactVisibility: "community:set-artifact-visibility",
  communityRotateArtifactShare: "community:rotate-artifact-share",
  communityArtifactRoom: "community:artifact-room",
  communityOpenArtifactRoom: "community:open-artifact-room",
  communityJoinArtifactRoom: "community:join-artifact-room",
  communityArtifactRoomAction: "community:artifact-room-action",
  communityLeaveArtifactRoom: "community:leave-artifact-room",
  communityCloseArtifactRoom: "community:close-artifact-room",
  communitySetArtifactRoomLive: "community:set-artifact-room-live",
  communityMe: "community:me",
  communityMarkRead: "community:mark-read",
  communityInstalled: "community:installed",
  communityInstall: "community:install",
  communityInstallLocal: "community:install-local",
  communityUninstall: "community:uninstall",
  communitySetEnabled: "community:set-enabled",
  communityCheckUpdates: "community:check-updates",
  communityStarters: "community:starters",
  appUsageRecord: "app-usage:record",
  communitySetOptions: "community:set-options",
  communitySetPinned: "community:set-pinned",
  communityProgress: "community:progress",
  communityInstallStarter: "community:install-starter",
  communityPublishPlugin: "community:publish-plugin",
  communityRemovePlugin: "community:remove-plugin",
  communityReadProjectManifest: "community:read-project-manifest",
  communityWriteProjectManifest: "community:write-project-manifest",
  communityStar: "community:star",
  communityReport: "community:report",
  communityPreviewArtifact: "community:preview-artifact",
  communityPublishArtifact: "community:publish-artifact",
  communityRemoveArtifact: "community:remove-artifact",
  communityRemix: "community:remix",
  communityProjectLink: "community:project-link",
  communitySendImprovement: "community:send-improvement",
  communityImprovement: "community:improvement",
  communityDecide: "community:decide",
  communityPullLatest: "community:pull-latest",
  communityWaitlist: "community:waitlist",
  communitySetApproved: "community:set-approved",
  communityPluginServers: "community:plugin-servers",
  communityMarketplaces: "community:marketplaces",
  communityAddMarketplace: "community:add-marketplace",
  communityRemoveMarketplace: "community:remove-marketplace",
  communityRefreshMarketplaces: "community:refresh-marketplaces",
  communityInstallFromMarketplace: "community:install-from-marketplace",
  communityInstallFromFolder: "community:install-from-folder",
  communityPreviewFromMarketplace: "community:preview-from-marketplace",
  communityPluginsChanged: "community:plugins-changed",
  collabSetRole: "collab:set-role",
  collabSetTerminalWrite: "collab:set-terminal-write",
  collabOpenDoc: "collab:open-doc",
  collabPushUpdate: "collab:push-update",
  collabSaveDoc: "collab:save-doc",
  collabPresence: "collab:presence",
  collabPresenceList: "collab:presence-list",
  collabRequestCommit: "collab:request-commit",
  collabDecideCommit: "collab:decide-commit",
  collabStatusChanged: "collab:status-changed",
  collabDocUpdate: "collab:doc-update",
  collabPresenceChanged: "collab:presence-changed",
  collabCommitRequested: "collab:commit-requested",
  collabNotice: "collab:notice",
  collabAddresses: "collab:addresses",
  collabReencodeInvite: "collab:reencode-invite",
  workspaceOpenPath: "workspace:open-path",
  workspaceCreateProject: "workspace:create-project",
  workspaceRecents: "workspace:recents",
  workspaceFilesChanged: "workspace:files-changed",
  workspaceForgetRecent: "workspace:forget-recent",
  workspaceClearRecents: "workspace:clear-recents",
  filesOpenDialog: "fs:open-dialog",
  appInfo: "app:info",
  supportSubmitReport: "support:submit-report",
  dialogConfirmRequest: "dialog:confirm-request",
  dialogConfirmAnswer: "dialog:confirm-answer",
  dialogConfirmCancel: "dialog:confirm-cancel",
  debugRecord: "debug:record",
  debugReport: "debug:report",
  debugSummary: "debug:summary",
  debugCopy: "debug:copy",
  debugSave: "debug:save",
  activityReport: "activity:report",
  milestoneRecord: "milestone:record",
  retentionRecord: "retention:record",
  referralsGet: "referrals:get",
  referralsClaim: "referrals:claim",
  referralsCheckClipboard: "referrals:check-clipboard",
  referralsSetShowName: "referrals:set-show-name",
  referralsShare: "referrals:share",
  referralsShareMoment: "referrals:share-moment",
  ratingAsk: "rating:ask",
  ratingOpen: "rating:open",
  powerState: "power:state",
  powerSet: "power:set",
  powerCancel: "power:cancel",
  powerNow: "power:now",
  powerChanged: "power:changed",
  powerSaveFiles: "power:save-files",
  phoneState: "phone:state",
  phoneSetEnabled: "phone:set-enabled",
  phoneSetFullControl: "phone:set-full-control",
  phoneDisconnect: "phone:disconnect",
  phoneChanged: "phone:changed",
  onboardingState: "onboarding:state",
  onboardingComplete: "onboarding:complete",
  onboardingTour: "onboarding:tour",
  pinPromptOffer: "pin:offer",
  pinPromptShown: "pin:shown",
  pinPromptSettle: "pin:settle",
  pinPromptPin: "pin:pin",
  updateStatus: "update:status",
  updateCheck: "update:check",
  updateInstall: "update:install",
  updateClaimNotice: "update:claim-notice",
  updatePrepare: "update:prepare",
  updatePrepared: "update:prepared",
  updatePrepareCancel: "update:prepare-cancel",
  serviceNotice: "notice:show",
  noticeOpen: "notice:open",
  releaseAnnouncement: "release:announcement",
  releaseMarkSeen: "release:mark-seen",
  releaseList: "release:list",
  licencesRead: "licences:read",
  accountStatus: "account:status",
  accountBan: "account:ban",
  accountBanChanged: "account:ban-changed",
  accountVerification: "account:verification",
  accountChanged: "account:changed",
  accountLink: "account:link",
  accountLinkEmail: "account:link-email",
  accountDeviceCode: "account:device-code",
  accountSignOut: "account:sign-out",
  accountCancelLink: "account:cancel-link",
  accountSignInInstead: "account:sign-in-instead",
  accountDeletionPreview: "account:deletion-preview",
  accountReauth: "account:reauth",
  accountDelete: "account:delete",
  accountClearLocalData: "account:clear-local-data",
  updateChanged: "update:changed",
  runtimeCheck: "runtime:check",
  runtimeOpenInstall: "runtime:open-install",
  keybindingsRead: "keybindings:read",
  keybindingsWrite: "keybindings:write",
  keybindingsReset: "keybindings:reset",
  keybindingsChanged: "keybindings:changed",
} as const;

/**
 * Which of the two preview engines is in charge.
 *
 * `static` is ADCode's own file server over the folder. `project` runs the project's own
 * dev script and watches for the address it prints. They are genuinely different things
 * and the bar says which one is running, because "why isn't my React app working" and "why
 * isn't my HTML file loading" have completely different answers.
 */
export type PreviewMode = "static" | "project";

/**
 * The live preview's state.
 *
 * `error` carries the reason a start failed, and is shown to the user as written. A preview
 * that is simply not there, with no explanation, is the failure mode this field exists to
 * prevent.
 */
export interface PreviewStatus {
  readonly running: boolean;
  readonly url: string | null;
  readonly root: string | null;
  readonly error: string | null;
  readonly mode: PreviewMode;
  /** Project mode: what is being run, e.g. "Vite · npm run dev". */
  readonly label: string | null;
  /** Project mode: the process is up but has not announced an address yet. */
  readonly starting: boolean;
}

/** What `preview.detect()` found, or null when the folder has no dev script. */
export interface PreviewProject {
  readonly label: string;
}

/**
 * What a language server is doing, per language.
 *
 * `missing` is the common case and is not a failure: most people have not installed a Rust
 * toolchain. `detail` then carries the exact command that would change that, which is the
 * whole difference between "this editor has no Rust support" and "this editor needs one
 * more install".
 */
export interface LanguageServerState {
  readonly languageId: string;
  readonly label: string;
  readonly status: "starting" | "running" | "missing" | "failed";
  readonly detail: string | null;
}

/** Mirrors @adcode/diagnostics' `Diagnostic`, so the preload imports no package. */
export interface LanguageDiagnostic {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly severity: "error" | "warning" | "info";
  readonly source: string;
  readonly code: string;
  readonly message: string;
}

/**
 * A completion, flattened for the wire.
 *
 * Deliberately not the server's own object. A language server's reply is arbitrary JSON
 * from a subprocess, and forwarding it whole would hand the renderer a shape nothing has
 * checked - so it is reduced here to the fields the suggest widget actually reads.
 */
export interface LanguageCompletion {
  readonly label: string;
  readonly kind: number | null;
  readonly detail: string | null;
  readonly documentation: string | null;
  readonly insertText: string;
  readonly isSnippet: boolean;
  readonly sortText: string | null;
}

/** Mirrors @adcode/git's shapes, so the renderer needs no import from that package. */
export interface GitStatusView {
  readonly branch: string | null;
  readonly upstream: string | null;
  readonly ahead: number;
  readonly behind: number;
  readonly isRepo: boolean;
  /** A repository is there, but git refuses it until the folder is trusted (see `git.trust`). */
  readonly untrusted?: boolean;
  readonly isClean: boolean;
  readonly hasConflicts: boolean;
  readonly entries: ReadonlyArray<{
    readonly path: string;
    readonly staged: string;
    readonly worktree: string;
    readonly isConflicted: boolean;
    /** Uncommitted added lines, staged and worktree combined; null means New or binary. */
    readonly added: number | null;
    /** Uncommitted removed lines, staged and worktree combined; null means New or binary. */
    readonly removed: number | null;
  }>;
}

export interface GitCommitView {
  readonly hash: string;
  readonly shortHash: string;
  readonly subject: string;
  readonly author: string;
  readonly date: string;
}

/** One file as a commit changed it. */
export interface GitCommitFileView {
  readonly path: string;
  readonly kind: "none" | "added" | "modified" | "deleted" | "renamed" | "untracked";
  readonly added: number;
  readonly removed: number;
}

export interface GitCommitDetailView extends GitCommitView {
  readonly body: string;
  readonly files: readonly GitCommitFileView[];
}

export interface GitBranchView {
  readonly name: string;
  readonly current: boolean;
  readonly upstream: string | null;
}

export interface GitOutcome {
  readonly ok: boolean;
  readonly message: string;
  /** `identity`: git does not know who is committing - offer the name and email form. */
  readonly reason?: "identity";
}

/** Who git records commits as, and what to prefill when it cannot tell. */
export interface GitIdentityView {
  readonly name: string | null;
  readonly email: string | null;
  readonly complete: boolean;
  readonly suggestedName: string | null;
  readonly suggestedEmails: readonly string[];
  /** A key git ignores that was meant as `user.email` - `user.mail` is the usual slip. */
  readonly typo: { readonly key: string; readonly value: string } | null;
}

export interface LineChangeView {
  readonly kind: "added" | "modified" | "deleted";
  readonly startLine: number;
  readonly lineCount: number;
}

export interface BlameLineView {
  readonly line: number;
  readonly hash: string;
  readonly author: string;
  readonly date: string;
  readonly summary: string;
}

export interface SearchHitView {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly text: string;
  readonly matchLength: number;
}

/** One saved version of a file, kept locally (§4's "local file history"). */
export interface HistoryEntryView {
  readonly id: string;
  readonly savedAt: string;
  readonly bytes: number;
}

/** An unsaved buffer found after an unexpected exit (§4's "crash recovery"). */
export interface RecoveredDraftView {
  readonly path: string;
  readonly text: string;
  readonly savedAt: string;
}

/** What the shell reopens on launch (§4's "Restore workspace"). */
/** Sizes the user dragged the workbench to. Pixels. */
export type SidebarViewView =
  | "explorer"
  | "search"
  | "structure"
  | "scm"
  | "earnings"
  | "features"
  | "settings";

export interface LayoutView {
  readonly sidebarWidth: number;
  readonly panelHeight: number;
  readonly sidebarView?: SidebarViewView;
}

export interface SessionStateView {
  readonly root: string | null;
  readonly openFiles: readonly string[];
  readonly activeFile: string | null;
  /** Absent in sessions written before the layout was adjustable. */
  readonly layout?: LayoutView;
  /** Absent in sessions written before the working mode was restored. */
  readonly workspaceMode?: "vibe" | "code";
}

/**
 * What the main process found when asked whether a program is installed.
 *
 * `found: false` is the interesting case and is not an error - most people have not
 * installed a Rust toolchain, and saying so plainly is the whole feature. `label`, `url`
 * and `install` come from the main process's own copy of the runtime table, so the renderer
 * displays them rather than choosing them.
 */
export interface RuntimeCheckView {
  readonly id: string;
  readonly label: string;
  /** The executable that was looked for, as it appears on the command line. */
  readonly command: string;
  readonly found: boolean;
  /** The download page, chosen for this platform. Shown, never sent back. */
  readonly url: string;
  /** A one-line install command for this platform, or null when there is no good one. */
  readonly install: string | null;
}

export interface SearchQueryView {
  readonly pattern: string;
  readonly isRegex?: boolean;
  readonly caseSensitive?: boolean;
  readonly wholeWord?: boolean;
  readonly include?: string;
  readonly exclude?: string;
}

export interface ReplaceSummaryView {
  readonly files: number;
  readonly replacements: number;
}

export interface QuickOpenHit {
  readonly path: string;
  readonly positions: readonly number[];
}

/** One provider, as the chat widget's model picker needs to see it. */
export interface AiModelInfo {
  readonly id: string;
  readonly name: string;
  /** An agent needs tool calls; a model without them is a chat box. */
  readonly toolCall: boolean;
  readonly reasoning: boolean;
  /** The model this provider starts on. At most one per provider, and listed first. */
  readonly recommended?: boolean;
  /** Tokens it reads at once, where published. */
  readonly contextWindow?: number | null;
  /** USD per million tokens, where published. */
  readonly inputPrice?: number | null;
  readonly outputPrice?: number | null;
  /** Costs nothing per token (an OpenRouter `:free` model, or one on this computer). */
  readonly free?: boolean;
  /** The provider has a free tier that covers it (Google's Flash models). */
  readonly freeTier?: boolean;
  /** Released in the last 45 days. */
  readonly isNew?: boolean;
  readonly releaseDate?: string | null;
  /** Picked out in the admin panel. */
  readonly featured?: boolean;
  /** The admin panel's line about it ("Best for big builds"). */
  readonly note?: string;
  /** The reasoning levels it accepts, in its own words, when known (coding CLIs report them). */
  readonly efforts?: readonly string[];
}

/**
 * A coding CLI (Claude Code, Codex, OpenCode...) and whether this computer has it.
 * Found on PATH, never assumed: installed means the executable is there.
 */
/** One conversation another tool kept, as the import list shows it. Never its text. */
export interface ChatImportEntry {
  /** Opaque: what the import call refers back to. Never a path. */
  readonly key: string;
  readonly source: string;
  /** "Claude Code", "Codex", "OpenCode" … */
  readonly sourceName: string;
  readonly title: string;
  /** The project folder it happened in, when the tool recorded one. */
  readonly folder: string | null;
  readonly updatedAt: number;
  readonly messages: number;
  /** Already brought into ADCode once: importing it again updates that copy rather than adding one. */
  readonly imported?: boolean;
}

/** The tools a scan of this computer can read. */
export type ChatImportTool = "claude-code" | "codex" | "opencode";

/** What to scan: which tools, how far back, how many, and optionally one project only. */
export interface ChatImportScanOptions {
  readonly tools?: readonly ChatImportTool[];
  /** Only conversations touched in the last this many days; null or absent for any time. */
  readonly sinceDays?: number | null;
  /** Newest conversations read per tool, 10 to 1000 (150 when absent). */
  readonly perTool?: number;
  /** Only conversations that happened in the project open now. */
  readonly onlyCurrentProject?: boolean;
}

/** How to import: what to do with ones already imported, and how much of each to keep. */
export interface ChatImportOptions {
  /** Leave conversations already imported as they are instead of updating them. */
  readonly skipImported?: boolean;
  /** Keep only each conversation's latest this many messages; null or absent keeps all. */
  readonly lastMessages?: number | null;
}

/** The first few messages of one listed conversation, shown only when the person asks to look. */
export interface ChatImportPreview {
  readonly title: string;
  readonly messages: readonly { readonly role: "user" | "assistant"; readonly text: string }[];
  /** How many messages the whole conversation has. */
  readonly total: number;
}

export interface ChatImportScan {
  readonly entries: readonly ChatImportEntry[];
  /** Session files too large to read. */
  readonly skipped: number;
  readonly sources: readonly string[];
  /**
   * The projects those conversations happened in: each folder once, with which tools worked
   * there, how many conversations each had, when it was last used and whether it is still on
   * this computer. Absent from file imports, which carry no folders.
   */
  readonly projects?: readonly ChatImportProject[];
  /** Per tool: where on this computer it was read from, and what was found there. */
  readonly found?: readonly ChatImportSourceReport[];
}

export interface ChatImportProject {
  readonly folder: string;
  readonly name: string;
  readonly exists: boolean;
  readonly sources: readonly { readonly name: string; readonly conversations: number }[];
  readonly conversations: number;
  readonly lastUsed: number;
}

export interface ChatImportSourceReport {
  readonly name: string;
  /** The folder ADCode looked in, as it would be typed (`~/.claude/projects`). */
  readonly location: string;
  /** False when the tool's folder does not exist here: not installed, or never used. */
  readonly present: boolean;
  readonly conversations: number;
  readonly projects: number;
}

export interface ChatImportResult {
  readonly imported: number;
  readonly failed: number;
  /** The project folders that received conversations. */
  readonly folders: readonly string[];
  /** Whether the project open now received any - its chat list has new entries. */
  readonly here: boolean;
  /** Left as they were because they had been imported before and Skip was chosen. */
  readonly skipped?: number;
}

export interface CliAgentView {
  readonly id: string;
  readonly name: string;
  /** The executable, as it would be typed in a terminal. */
  readonly command: string;
  readonly installed: boolean;
  /** Its own `--version` line, when it answered. */
  readonly version: string | null;
  /** Answers in ADCode's chat. False: it runs in a terminal tab only. */
  readonly headless: boolean;
  /** What to run in a terminal to sign it in. */
  readonly signIn: string;
  /** How to install it. */
  readonly install: string;
  readonly docs: string;
  /** The newest version on npm, when it was asked and answered. */
  readonly latest?: string | null;
  /** The terminal command that updates it, when a newer version than this one is out. */
  readonly update?: string | null;
  /** Claude Code and Codex: the account it runs as now (cliAccounts.ts). */
  readonly account?: CliAccountView;
}

/**
 * One Claude Code or Codex account: a folder the CLI keeps its sign-in in, run with
 * `CLAUDE_CONFIG_DIR` or `CODEX_HOME` pointed at it. Every fact below is copied from the
 * CLI's own files - nothing is estimated - and `sources` says which files and when they changed.
 */
export interface CliAccountView {
  /** "default" is the CLI's own folder, as it is without ADCode. */
  readonly id: string;
  readonly cli: "claude" | "codex";
  readonly label: string;
  /** The folder, with the home folder shortened to ~. */
  readonly location: string;
  readonly active: boolean;
  readonly signedIn: boolean;
  readonly method: "subscription" | "api-key" | null;
  readonly email: string | null;
  readonly name: string | null;
  readonly organization: string | null;
  /** The plan as the CLI recorded it, capitalised ("Pro", "Max", "Plus"); null when it did not. */
  readonly plan: string | null;
  /** When the plan runs to, as recorded (ISO), or null. */
  readonly planUntil: string | null;
  readonly sources: readonly { readonly path: string; readonly found: boolean; readonly changedAt: number | null }[];
  /** When ADCode read those files (ms). */
  readonly readAt: number;
}

export interface CliAccountsView {
  readonly accounts: readonly CliAccountView[];
}

/** What is true of Ollama on this computer right now - asked, never assumed. */
export interface LocalModelsView {
  readonly installed: boolean;
  readonly running: boolean;
  /** The models it has pulled, embeddings left out. */
  readonly models: readonly string[];
}

export interface AiProviderInfo {
  readonly id: string;
  readonly displayName: string;
  readonly models: readonly AiModelInfo[];
  /** False until the user supplies a key. The local option needs none. */
  readonly hasKey: boolean;
  readonly needsKey: boolean;
  /** For Ollama: whether it is installed, running, and which models it has. */
  readonly local?: LocalModelsView;
  /** For a coding CLI used as a model: whether it is installed, and how to sign in or run it. */
  readonly cli?: CliAgentView;
  /**
   * Whether this editor can talk to it, and how.
   *
   * `unsupported` means no address is known for it - the custom endpoint covers those, so
   * it is a statement about what has been checked rather than about what exists.
   */
  readonly transport: "native" | "openai-compatible" | "unsupported";
  /** Where to read about getting a key. */
  readonly doc: string | null;
}

export interface AiConnectionInfo {
 readonly id: string; readonly name: string; readonly baseUrl: string; readonly model: string; readonly rpm: number;
 readonly queued: number; readonly cooldownUntil: number; readonly nextStartAt: number;
}

/**
 * The three documents behind Help > Open Source Licences.
 *
 * Each is null when its file could not be read: a source checkout that has never been
 * packaged has no third-party file, and a damaged install may have none of them. The
 * window says which, rather than showing an empty pane - and what it says depends on
 * `packaged`, because "run the generator" is advice only for someone with the source.
 */
export interface LicenceDocuments {
  readonly licence: string | null;
  readonly notice: string | null;
  readonly thirdParty: string | null;
  /** `app.isPackaged`: an installed build, as opposed to a source checkout. */
  readonly packaged: boolean;
}

/**
 * The tool bridge: ADCode's own tools offered to other agents over MCP on 127.0.0.1.
 * `configs` carry the key, ready to paste; empty while the bridge is off.
 */
export interface ToolBridgeView {
  readonly running: boolean;
  readonly url: string | null;
  readonly configs: readonly { readonly client: string; readonly text: string }[];
  /** Why it is not running when it should be (the port could not be opened), or null. */
  readonly problem: string | null;
}

export interface AiStatus {
  readonly connections?: readonly AiConnectionInfo[];
  readonly providers: readonly AiProviderInfo[];
  readonly activeProvider: string;
  readonly activeModel: string;
  readonly ready: boolean;
  /** Set when Provider is Custom. */
  readonly customBaseUrl: string;
  /** The day the bundled catalogue was taken, for a list that may have aged. */
  readonly catalogueTakenOn: string;
  /** True once a live catalogue has replaced the bundled one this session. */
  readonly catalogueIsLive: boolean;
  /** Reasoning effort as chosen in Connect a model; absent means Auto. */
  readonly effort?: string;
}

export interface ChatMessageView {
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly at: number;
  readonly includedRequestId?: string;
  /** In a team chat: who wrote it, or who asked for an AI answer. */
  readonly author?: { readonly id: string; readonly name: string; readonly self: boolean };
  readonly seq?: number;
  /** Saved mid-turn and never finished: ADCode closed while this answer was being written. */
  readonly interrupted?: boolean;
}

export interface ChatSessionView {
  readonly id: string;
  readonly title: string;
  readonly renamed: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly messages: readonly ChatMessageView[];
  /**
   * Set when `messages` holds only the latest few (the current chat and its change broadcast):
   * how many messages the conversation has in all.
   */
  readonly messageCount?: number;
  /** The latest compaction summary; it stands for the first `coversUntil` messages. */
  readonly summary?: { readonly text: string; readonly coversUntil: number; readonly at: number } | null;
  /** The main chat this conversation was forked from. Absent for a normal conversation. */
  readonly parentId?: string;
  /** When the fork was made; the copied history is everything before this. */
  readonly forkedAt?: number;
  /** The part the parent gave this fork. */
  readonly forkTask?: string;
  /** Set on a chat that mirrored a server-held team chat before Team moved to GitHub; an ordinary chat now. */
  readonly team?: { readonly projectId: string; readonly sessionId: string; readonly projectName: string; readonly aiReplies: boolean };
  /** The model this chat uses; each chat keeps its own. Absent until its first turn. */
  readonly model?: { readonly provider: string; readonly model: string };
}

/** One folder's chats as History's project groups list them: no transcript. */
export interface ProjectChatsView {
  readonly root: string | null;
  readonly chats: readonly {
    readonly id: string;
    readonly title: string;
    readonly createdAt: number;
    readonly updatedAt: number;
    readonly messageCount: number;
    readonly parentId?: string;
  }[];
}

/** How full the chat's context is. Token counts are estimates. */
export interface AiContextUsageView {
  readonly tokens: number;
  readonly contextWindow: number;
  /** The share of the context at which the conversation compacts. */
  readonly thresholdPercent: number;
  readonly autoCompact: boolean;
}

export interface AiCompactResultView {
  readonly ok: boolean;
  readonly message: string;
  readonly summary?: string;
}

/** What checking a key actually found out. */
export type AiKeyCheck =
  | { readonly ok: true; readonly detail: string }
  | { readonly ok: false; readonly message: string };

/** What quick connect did: switched to a working model, or left everything as it was. */
export type AiQuickConnectResult =
  | { readonly ok: true; readonly provider: string; readonly model: string; readonly status: AiStatus }
  | { readonly ok: false; readonly message: string };

/** A hunk of a proposed change, as rendered in the inline diff widget. */
export interface DiffHunkView {
  readonly id: string;
  readonly startLine: number;
  readonly original: readonly string[];
  readonly replacement: readonly string[];
}

/** A yes/no the main process asks through the window's own themed dialog (main/themedConfirm.ts). */
export interface ThemedConfirmRequest {
  readonly title: string;
  readonly body?: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly danger?: boolean;
  /** A third button, answered as "alternate" - "Always allow in this project". */
  readonly alternateLabel?: string;
}

/** How a themed question was answered: its confirm button, its third button, or anything else. */
export type ThemedConfirmAnswer = boolean | "alternate";

/** One automatic-mode turn's edits, undoable from the chat. Paths are workspace-relative. */
/** A conversation that is working, in the background or on screen. */
/** One row of Running now (main/runningNow.ts). */
export interface AiRunningChatView {
  readonly sessionId: string;
  readonly title: string;
  readonly state: "working" | "queued";
  readonly startedAt: number | null;
  readonly continued: number;
  readonly parentId: string | null;
  readonly parentTitle: string | null;
  readonly model: string | null;
  readonly activity: string | null;
  readonly files: readonly string[];
}

export interface AiRunningNowView {
  readonly rows: readonly AiRunningChatView[];
  readonly limit: number;
}

/** One task of a Run in parallel batch. */
export interface AiParallelTaskView {
  readonly title: string;
  readonly prompt: string;
  /** Run it on this model instead of the main chat's ("same task on several models"). */
  readonly model?: { readonly provider: string; readonly model: string };
}

export interface AiRunParallelInputView {
  /** The chat it starts from; absent, the chat on screen (or a new one). */
  readonly sessionId?: string;
  readonly tasks: readonly AiParallelTaskView[];
  /** Give each task a copy of the conversation so far, rather than only its own prompt. */
  readonly withConversation?: boolean;
}

export interface AiRunParallelResultView {
  readonly ok: boolean;
  readonly message: string;
  /** The main chat the tasks report back to. */
  readonly parentId?: string;
}

export interface AiRunView {
  readonly sessionId: string;
  readonly title: string;
  readonly startedAt: number;
  /** Times it has kept going by itself after reaching a step limit. */
  readonly continued: number;
  /** It is the conversation the windows show: a new chat learns its id from this. */
  readonly shown: boolean;
}

export interface AiCheckpointView {
  readonly id: string;
  readonly createdAt: number;
  /** The conversation whose turn made these changes, on the live broadcast. */
  readonly sessionId?: string;
  readonly undone?: boolean;
  /** `deleted`: the turn deleted the file, or moved it away from this path. */
  readonly files: ReadonlyArray<{
    readonly path: string;
    readonly created: boolean;
    readonly deleted?: boolean;
    readonly added?: number;
    readonly removed?: number;
    /** Only CRLF and LF differ: every line reads the same, so `added` and `removed` are 0. */
    readonly lineEndingsOnly?: boolean;
    /** Recorded before/after changes, not a diff against later user edits. Absent for binary files. */
    readonly hunks?: readonly DiffHunkView[];
  }>;
}

export interface AiUndoResultView {
  readonly ok: boolean;
  readonly restored: readonly string[];
  /** Files edited since the turn; nothing was changed when this is non-empty. */
  readonly conflicts: readonly string[];
  readonly message: string;
}

export interface ProposedEditView {
  readonly taskId: string;
  readonly relativePath: string;
  readonly path: string;
  readonly displayPath: string;
  readonly summary: string;
  readonly hunks: readonly DiffHunkView[];
}

/** One choice inside a question card. `id` names it in the answer; the card shows label and description. */
export interface AiQuestionOptionView {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
}

export interface AiQuestionItemView {
  readonly id: string;
  readonly question: string;
  /** A few words naming the topic, e.g. "Layout". */
  readonly header?: string;
  readonly options: readonly AiQuestionOptionView[];
  /** The user may pick more than one option; the card draws checkboxes instead of radios. */
  readonly multiSelect: boolean;
}

/**
 * One `ask_user` call, as the card in the conversation shows it (main/aiQuestion.ts).
 *
 * The main process sends the request to every window; the first answer from any of them
 * wins, and all the windows are told when the card can go away.
 */
export interface AiQuestionView {
  /** The id an answer names. */
  readonly id: string;
  /** The conversation the question belongs to: its card is drawn in that chat. */
  readonly sessionId: string;
  readonly questions: readonly AiQuestionItemView[];
}

/** What the user chose for one question: option ids, their own words, or both. */
export interface AiQuestionAnswerView {
  readonly questionId: string;
  readonly optionIds: readonly string[];
  readonly text: string;
}

/** How a question ended, so the other windows can clear their copy of the card. */
export interface AiQuestionDoneView {
  readonly id: string;
  readonly sessionId: string;
  /** Absent when the user dismissed the card without answering. */
  readonly answers?: readonly AiQuestionAnswerView[];
}

export type AiWorkspaceTaskStateView =
  | "preparing"
  | "ready"
  | "running"
  | "paused"
  | "review"
  | "applying"
  | "applied"
  | "conflict"
  | "discarded"
  | "failed"
  | "rolling-back"
  | "rolled-back";

/** Renderer-safe task metadata. Absolute workspace and sandbox paths never cross IPC. */
export interface AiWorkspaceTaskView {
  readonly id: string;
  readonly prompt: string;
  readonly mode: "single" | "team";
  readonly reviewPolicy: "review" | "trusted";
  readonly state: AiWorkspaceTaskStateView;
  readonly sandboxKind: "git-worktree" | "shadow-copy" | null;
  readonly changedPaths: readonly string[];
  readonly usedTokens: number;
  /** Null means unlimited: this task never pauses for tokens. */
  readonly tokenLimit: number | null;
  readonly usedCostMicros: number;
  readonly costMicrosLimit: number;
  readonly checkpointPaths: readonly string[];
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface AiWorkspaceChangeView {
  readonly path: string;
  /** The file does not exist in the project until this change is applied. */
  readonly isNew: boolean;
  readonly hunks: readonly DiffHunkView[];
}

export interface AiWorkspaceTraceView {
  readonly id: string;
  readonly at: number;
  readonly kind: string;
  readonly summary: string;
  readonly detail: string;
  readonly outcome: "pending" | "ok" | "blocked" | "failed";
}

export interface AiWorkspaceApplySelectionView {
  readonly path: string;
  readonly acceptedHunkIds: readonly string[];
}

export interface AiWorkspaceActionView {
  readonly ok: boolean;
  readonly task: AiWorkspaceTaskView;
  readonly conflicts: readonly string[];
  readonly message: string;
}

export interface AiAutomationCreateInputView {
  readonly message: string;
  readonly targetId: string;
  readonly targetLabel: string;
  readonly dueAt: number;
}

/** Bounded, path-free context for one cancellable ghost-text request. */
/** Ctrl+E in the editor: rewrite the selection (or insert at the cursor) from one instruction. */
export interface AiInlineEditInputView {
  readonly instruction: string;
  readonly languageId: string;
  /** Workspace-relative display path, for the model's orientation only. */
  readonly path: string;
  readonly before: string;
  readonly selection: string;
  readonly after: string;
}

export type AiInlineEditResultView =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly error: string };

export interface AiCompletionInputView {
  readonly requestId: number;
  readonly languageId: string;
  readonly prefix: string;
  readonly suffix: string;
}

/**
 * One file attached to an assistant turn, as it crosses the IPC boundary.
 *
 * Images travel as base64 for the provider adapters; text documents travel as
 * text so the main process never has to read the user's disk for them. Filenames
 * ride along for labels and session markers - never paths, which would leak the
 * shape of the user's filesystem into logs and session files.
 */
/**
 * What the user is looking at when they send: the active file, where the cursor is, what is
 * selected, and which other files are open. Rides with one send; the main process folds it
 * into the per-turn host context so "this file" and "this function" mean something.
 * Paths are workspace-relative display paths, never absolute ones.
 */
export interface AiEditorContextView {
  readonly mode: "vibe" | "code";
  readonly activeFile: string | null;
  readonly languageId: string | null;
  readonly cursorLine: number | null;
  readonly selection: { readonly startLine: number; readonly endLine: number; readonly text: string } | null;
  readonly openFiles: readonly string[];
  /** Errors and warnings Monaco currently reports in the active file. */
  readonly problems: readonly string[];
}

/** The edits a right-click menu asks the focused field for, as the keyboard would make them. */
export type EditCommand = "cut" | "copy" | "paste";

export const EDIT_COMMANDS: readonly EditCommand[] = ["cut", "copy", "paste"];

export interface AiAttachmentView {
  readonly name: string;
  readonly kind: "image" | "text";
  readonly mediaType: string;
  readonly data: string;
}

export interface AiAutomationView extends AiAutomationCreateInputView {
  readonly id: string;
  readonly state: "pending" | "delivering" | "missed" | "delivered" | "cancelled";
  readonly attempts: number;
  readonly lastError: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface AiTeamRoleInputView {
 readonly route?: { readonly provider: string; readonly model: string };
  readonly id: string;
  readonly label: string;
  readonly objective: string;
  /** Which tools this agent may use; the main process filters to exactly these. Absent = all. */
  readonly toolAccess?: "all" | "read-only" | readonly string[];
}

export interface AiTeamNodeInputView {
  readonly id: string;
  readonly title: string;
  readonly objective: string;
  readonly roleId: string;
  readonly dependsOn: readonly string[];
  readonly acceptanceCriteria: readonly string[];
  readonly fileHints: readonly string[];
}

export interface AiTeamConfigureInputView {
  /** A board run is one agent on one task ("solo"); a Team is two to four. Absent = Team. */
  readonly kind?: "team" | "solo";
  /** Race mode: solo runs on one task share a group (`race-…`) so they can be compared. */
  readonly group?: string;
  readonly prompt: string;
  readonly acceptanceCriteria: readonly string[];
  readonly roles: readonly AiTeamRoleInputView[];
  readonly nodes: readonly AiTeamNodeInputView[];
  readonly concurrency: number;
  readonly claims: readonly {
    readonly nodeId: string;
    readonly path: string;
    readonly scope: "file" | "directory";
    readonly exclusive?: boolean;
  }[];
  readonly tokenLimit: number;
  readonly costMicrosLimit: number;
}

export interface AiTeamSuggestionInputView {
  readonly prompt: string;
  readonly contextTokens: number;
  readonly fileHints: readonly string[];
}

export interface AiTeamSuggestionView {
  readonly dismissalKey: string;
  readonly reasons: readonly string[];
  readonly roles: readonly {
    readonly id: string;
    readonly label: string;
    readonly objective: string;
    readonly fileHints: readonly string[];
  }[];
  readonly estimatedSequentialMinutes: { readonly min: number; readonly max: number };
  readonly estimatedParallelMinutes: { readonly min: number; readonly max: number };
  readonly estimatedTokens: { readonly min: number; readonly max: number };
}

export type AiTeamStateView =
  | "configured"
  | "preparing"
  | "running"
  | "paused"
  | "merging"
  | "review"
  | "conflict"
  | "completed"
  | "failed"
  | "cancelled";

export interface AiTeamConflictView {
  readonly path: string;
  readonly reason: "different-base" | "overlapping-hunks";
  readonly proposals: readonly {
    readonly nodeId: string;
    readonly hunks: readonly DiffHunkView[];
  }[];
}

/** Renderer-safe parent summary. Workspace roots, child ids, and base revisions stay privileged. */
export interface AiTeamView {
  readonly id: string;
  readonly kind: "team" | "solo";
  /** The race this run belongs to, or null. */
  readonly group: string | null;
  /** Why a finished run was held for review instead of applied automatically, or null. */
  readonly hold: string | null;
  /** Project files this run has edited so far - for collision warnings between live runs. */
  readonly touchedPaths: readonly string[];
  readonly state: AiTeamStateView;
  readonly prompt: string;
  readonly acceptanceCriteria: readonly string[];
  readonly concurrency: number;
  readonly roles: readonly AiTeamRoleInputView[];
  readonly nodes: readonly (AiTeamNodeInputView & {
    readonly state: "pending" | "running" | "paused" | "completed" | "failed" | "blocked";
    readonly failure: string | null;
  })[];
  readonly handoffs: readonly {
    readonly nodeId: string;
    readonly summary: string;
    readonly changedPaths: readonly string[];
    readonly completedAt: number;
  }[];
  readonly routes: Readonly<Record<string, {
    readonly providerId: string;
    readonly modelId: string;
    readonly reason: string;
    readonly priceKnown: boolean;
    readonly blendedCostMicrosPerMillion: number | null;
  }>>;
  readonly budget: {
    readonly usedTokens: number;
    readonly tokenLimit: number;
    readonly reservedTokens: number;
    readonly usedCostMicros: number;
    readonly costMicrosLimit: number;
    readonly reservedCostMicros: number;
  };
  readonly merge: {
    readonly state: "idle" | "queued" | "merging" | "review" | "conflict" | "completed";
    readonly combinedTaskId: string | null;
    readonly conflicts: readonly AiTeamConflictView[];
  };
  readonly baseKind: "git-revision" | "shadow-base" | null;
  /** What each running node is doing right now, in plain words ("Editing src/app.ts"). */
  readonly activity: Readonly<Record<string, { readonly text: string; readonly at: number }>>;
  readonly confirmedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface AiTeamTraceView {
  readonly id: string;
  readonly nodeId: string | null;
  /** Child workspaces belong to roles, which may execute more than one task node. */
  readonly roleId?: string;
  readonly at: number;
  readonly kind: string;
  readonly summary: string;
  readonly detail: string;
  readonly outcome: "pending" | "ok" | "blocked" | "failed";
}

/**
 * Everything a user needs to connect an external agent to the shared memory.
 *
 * §5.2 is blunt about why this is surfaced in the app rather than left to documentation:
 * "a user who has to figure out MCP configuration by themselves will not do it, and the
 * entire feature dies there."
 */
export interface McpConnectionInfo {
  /** The exact command to run, ready to paste - or, when `available` is false, why there is none. */
  readonly command: string;
  /** Where the memory lives on disk, so the user can go and look at it. */
  readonly storePath: string | null;
  /**
   * False when no folder is open, since the store is per-workspace, or when this copy of
   * ADCode has no server script for the command to point at.
   */
  readonly available: boolean;
  /** The `node` the command will run with, as far as ADCode can tell (`shared/mcpNode.ts`). */
  readonly node: McpNodeCheck;
}

/** One saved project memory, as the Tools page shows it. */
export interface MemoryItemView {
  readonly name: string;
  readonly description: string;
  readonly type: "decision" | "convention" | "preference" | "session";
  /** ISO date, `YYYY-MM-DD`. */
  readonly created: string;
  /** Which agents have written it ("adcode-chat", "you", or an external agent's name). */
  readonly agents: readonly string[];
  readonly body: string;
}

/** A memory written by hand. Session notes are the assistant's own log, so not writable here. */
export interface MemoryWriteInputView {
  readonly name: string;
  readonly description: string;
  readonly type: "decision" | "convention" | "preference";
  readonly body: string;
}

/** What `window.adcode` exposes. Nothing else crosses the boundary. */
/* ── Debugging ─────────────────────────────────────────────────────────────── */

export interface DebugFrameView {
  readonly id: string;
  readonly name: string;
  /** Absolute path, or null for a frame inside the runtime's own internals. */
  readonly path: string | null;
  readonly line: number;
  readonly column: number;
}

export type DebugStateView =
  | { readonly state: "idle" | "starting" | "running" }
  | {
      readonly state: "paused";
      readonly reason: "breakpoint" | "step" | "exception" | "entry" | "pause" | "other";
      readonly frames: readonly DebugFrameView[];
    }
  | { readonly state: "stopped"; readonly exitCode: number | null }
  /** Could not start, carrying something the user can act on. */
  | { readonly state: "failed"; readonly message: string };

/** What evaluating an expression in a paused frame produced. */
export interface DebugEvaluationView {
  readonly value: string;
  readonly type: string;
  /** True for a thrown exception or a refusal, so the console can style it as one. */
  readonly error: boolean;
}

export interface DebugScopeView {
  readonly name: string;
  readonly kind: string;
  readonly objectId: string | null;
}

export interface DebugVariableView {
  readonly name: string;
  /** Already rendered - the panel never formats a value itself. */
  readonly value: string;
  readonly type: string;
  readonly objectId?: string;
}

export interface BreakpointView {
  readonly path: string;
  readonly line: number;
}

/** Where a language server says a symbol is defined. */
export interface LanguageLocation {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
}

/** One edit a language server wants applied, in the editor's one-based coordinates. */
export interface LanguageTextEdit {
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly text: string;
}

export interface AdcodeApi {
  readonly workspace: {
    /**
     * Pick a folder and open it. With `newWindowIfOpen`, a window that already has a different
     * project open keeps it, and the picked folder opens in a new window (`inNewWindow`).
     */
    open(options?: { readonly newWindowIfOpen?: boolean }): Promise<OpenedWorkspace | null>;
    /** Open a known folder without a dialog - the recents list and the welcome screen. */
    openPath(root: string): Promise<OpenedWorkspace | null>;
    /**
     * Make an empty folder for a new project in Documents/ADCode Projects, named after the
     * idea, and open it. For people who arrive with an idea rather than a folder.
     */
    createProject(idea: string): Promise<OpenedWorkspace | null>;
    close(): Promise<void>;
    current(): Promise<OpenedWorkspace | null>;
    list(dirPath: string): Promise<DirEntry[]>;
    /** Folders opened before, newest first, with the ones that no longer exist removed. */
    recents(): Promise<readonly RecentFolderView[]>;
    forgetRecent(root: string): Promise<readonly RecentFolderView[]>;
    clearRecents(): Promise<void>;
    /** Fired by direct AI edits and commands. Paths are workspace-relative; empty means "rescan the root". */
    onFilesChanged(listener: (paths: readonly string[]) => void): () => void;
    onChanged(listener: (workspace: OpenedWorkspace | null) => void): () => void;
  };
  /** Version and runtime, for the welcome screen and the settings footer. */
  readonly app: {
    info(): Promise<AppInfo>;
  };
  readonly files: {
    read(filePath: string): Promise<FileContent>;
    /** Read an image file as a `data:` URL for preview. Throws when not an image. */
    readImage(filePath: string): Promise<FileImageContent>;
    /** Ask for a file to open; resolves to its path, or null if cancelled. */
    openDialog(): Promise<string | null>;
    write(filePath: string, text: string): Promise<SaveResult>;
    /** Ask where to put it; resolves to the chosen path, or null if cancelled. */
    saveAs(text: string, suggestedName: string): Promise<string | null>;
    /** Structural changes. `name` is one path segment; the main process validates it. */
    createFile(parentDir: string, name: string): Promise<FileOpResult>;
    createFolder(parentDir: string, name: string): Promise<FileOpResult>;
    rename(target: string, name: string): Promise<FileOpResult>;
    /** To the Recycle Bin, not `rm` - deleting the wrong row stays recoverable. */
    trash(target: string): Promise<FileOpResult>;
    /** Irreversible. Only for when `trash` reports `trash-failed` and the user agrees. */
    delete(target: string): Promise<FileOpResult>;
    reveal(target: string): Promise<FileOpResult>;
    duplicate(target: string): Promise<FileOpResult>;
    copy(source: string, targetDir: string): Promise<FileOpResult>;
    move(source: string, targetDir: string): Promise<FileOpResult>;
    /** Copy something from outside the workspace in - a drop from the file manager. */
    importFrom(source: string, targetDir: string): Promise<FileOpResult>;
    /**
     * The real path behind a dropped `File`.
     *
     * `File.path` was removed in Electron 32; `webUtils.getPathForFile` replaces it and
     * has to be called on this side of the bridge, with the object itself.
     */
    pathForDropped(file: File): string;
  };
  /**
   * Electron's clipboard rather than `navigator.clipboard`, which needs a secure context
   * the app's custom protocol does not reliably provide.
   */
  readonly clipboard: {
    writeText(text: string): Promise<void>;
    /**
     * The clipboard's text, or an empty string.
     *
     * Exists because pasting into the terminal needs it and `navigator.clipboard.readText`
     * is refused in this renderer - reading the clipboard is gated behind a secure context
     * and a permission prompt that a custom protocol does not satisfy.
     */
    readText(): Promise<string>;
    /**
     * Cut, copy or paste in the focused field the way the keyboard does it.
     *
     * For a right-click menu: a paste made this way fires the page's real paste event, with
     * the clipboard's pictures and copied files in it, which reading the clipboard's text
     * cannot do - so a screenshot pasted from a menu attaches, as Ctrl+V does.
     */
    edit(command: EditCommand): Promise<void>;
  };
  readonly terminal: {
    profiles(): Promise<TerminalProfile[]>;
    /**
     * `cliAccount` names a Claude Code or Codex account: the main process sets that CLI's
     * folder variable in the new shell itself, so the renderer never hands over environment.
     */
    create(options: { profileId?: string; cwd?: string; cols: number; rows: number; cliAccount?: string }): Promise<string>;
    write(id: string, data: string): void;
    resize(id: string, cols: number, rows: number): void;
    dispose(id: string): void;
    /**
     * Open a link clicked in the terminal, in the system browser.
     *
     * The terminal's links come out of the user's own shell output, so passing a URL here
     * is unavoidable - the main process answers by parsing it and opening only http and
     * https, which is as tight as a link the user clicked can be held to.
     */
    openLink(url: string): Promise<void>;
    onData(listener: (id: string, data: string) => void): () => void;
    onExit(listener: (id: string, exitCode: number) => void): () => void;
  };
  readonly platform: {
    info(): Promise<PlatformInfo>;
    onFocusChange(listener: (focused: boolean) => void): () => void;
  };
  /**
   * The built-in static server over the open folder (slice 2 of the learner surfaces).
   *
   * `openExternal` takes no URL: the renderer names the intent, and the main process
   * supplies the address from the server it actually started. A renderer that could hand
   * over an arbitrary URL to `shell.openExternal` would be a way out of the sandbox
   * dressed as a convenience.
   */
  readonly browser: {
    view(input: Record<string, unknown>): Promise<AgentBrowserView>;
    read(): Promise<AgentBrowserView | null>;
    onChanged(listener: (view: AgentBrowserView) => void): () => void;
    /**
     * Register a tab of the Browser panel - a `<webview>` in the shared-browser session - so
     * the assistant can drive it. Refused unless the guest really is this window's.
     */
    attachTab(tabId: number, contentsId: number, active: boolean): Promise<void>;
    detachTab(tabId: number): Promise<void>;
    /** The assistant opening or switching a tab, a page's popup, or a notice to show. */
    onRequest(listener: (request: LiveBrowserRequest) => void): () => void;
    /** Sign out of everything in the shared browser: cookies, storage and cache. */
    clearData(): Promise<void>;
    /**
     * Annotate: ask a page what is under a pin, where pinned elements are now, or to scroll.
     * Runs a fixed script in the page (an isolated world for Browser tabs) that leaves nothing
     * behind; what comes back is page data, validated on both sides.
     */
    annotate(target: AnnotateTarget, probe: AnnotateProbe): Promise<AnnotateProbeResult>;
    /** A PNG data URL of the page as shown: the Browser tab itself, or the Preview frame's box. */
    captureForAnnotate(target: AnnotateTarget): Promise<string | null>;
  };
  readonly preview: {
    /** Omit the mode to let ADCode pick: the project's dev script when there is one. */
    start(mode?: PreviewMode): Promise<PreviewStatus>;
    stop(): Promise<PreviewStatus>;
    status(): Promise<PreviewStatus>;
    /** What running this project would start, without starting it. */
    detect(): Promise<PreviewProject | null>;
    openExternal(): Promise<void>;
    onChange(listener: (status: PreviewStatus) => void): () => void;
    /**
     * The dev server's own output.
     *
     * Surfaced rather than swallowed: when a project fails to start, the toolchain's own
     * words are the useful thing, and every message we could invent instead is worse.
     * `root` names the project it came from (each project has its own preview); the web
     * version, with one project, may leave it out.
     */
    onOutput(listener: (chunk: string, root?: string | null) => void): () => void;
    log(): Promise<string>;
  };
  /**
   * What is listening on this machine.
   *
   * Exists because "something is already using port 3000" is a wall beginners hit
   * constantly and have no tool for; until now the only answer ADCode could give was
   * whatever error the thing that failed to start happened to print.
   */
  readonly ports: {
    list(): Promise<ListeningPort[]>;
    /**
     * Stop whatever holds a port.
     *
     * Takes a pid rather than a port number so the renderer can only stop a process it
     * was actually shown, and the main process refuses its own pid regardless.
     */
    stop(pid: number): Promise<{ ok: boolean; error?: string }>;
    /**
     * Open a port in the real browser.
     *
     * Takes a port number, not a URL, for the same reason `preview.openExternal` takes
     * nothing: a renderer that can hand `shell.openExternal` an arbitrary string is a way
     * out of the sandbox dressed as a convenience. The main process builds a loopback URL
     * from the number and will not build anything else.
     */
    open(port: number): Promise<void>;
  };
  /**
   * Log channels, for the Output panel.
   *
   * `history` exists because the panel is usually opened *after* the thing worth reading
   * has already been printed - a language server that failed to start does not print it
   * again because somebody finally looked.
   */
  readonly output: {
    history(): Promise<OutputLine[]>;
    onAppend(listener: (line: OutputLine) => void): () => void;
  };
  /**
   * Language intelligence from a real language server (§4's Language group).
   *
   * Document synchronisation is fire-and-forget: the renderer tells the main process what
   * changed and never waits, because everything here sits on the keystroke path and §7 is
   * explicit that nothing the user types may wait on anything.
   */
  readonly language: {
    opened(path: string, languageId: string, text: string): void;
    changed(path: string, languageId: string, text: string): void;
    closed(path: string, languageId: string): void;
    completion(
      path: string,
      languageId: string,
      line: number,
      column: number,
    ): Promise<LanguageCompletion[]>;
    hover(path: string, languageId: string, line: number, column: number): Promise<string | null>;
    /**
     * Ask the language server to format a document.
     *
     * `null` means no server answered with edits, and the caller should fall back to the
     * built-in formatter. An empty array is a real answer: a server formatted the file and
     * found nothing to change.
     */
    formatting(
      path: string,
      languageId: string,
      options: { tabSize: number; insertSpaces: boolean },
    ): Promise<LanguageTextEdit[] | null>;
    /**
     * Where a symbol is defined, according to a language server.
     *
     * `null` means no server answered. The caller falls back to searching by name and the
     * UI says which of the two produced the answer.
     */
    definition(
      path: string,
      languageId: string,
      line: number,
      column: number,
    ): Promise<LanguageLocation[] | null>;
    states(): Promise<LanguageServerState[]>;
    onDiagnostics(listener: (file: string, diagnostics: LanguageDiagnostic[]) => void): () => void;
    onState(listener: (states: LanguageServerState[]) => void): () => void;
  };
  readonly memory: {
    connection(): Promise<McpConnectionInfo>;
    /** Every memory for the open project, newest first. Empty when no folder is open. */
    list(): Promise<readonly MemoryItemView[]>;
    /** Create or replace a memory by name. Null when the input is refused or no folder is open. */
    write(input: MemoryWriteInputView): Promise<MemoryItemView | null>;
    remove(name: string): Promise<boolean>;
  };
  readonly ai: {
    controls(): Promise<AssistantControlsView>;
    control(action: AssistantControlAction): Promise<AssistantControlsView>;
    previewSkill(id: string): Promise<string>;
    /** Ask for a connector file or folder with the OS picker. Null when the picker was closed. */
    pickConnectorFile(): Promise<string | null>;
    /** The agents' rules file - the project's .adcode/settings.json or your own - created with a commented starter if missing. */
    openAgentSettings(scope: "project" | "user" | "agentFile"): Promise<{ readonly ok: true; readonly path: string } | { readonly ok: false; readonly message: string }>;
    onControlsChanged(listener: () => void): () => void;
    status(): Promise<AiStatus>;
    onStatusChanged(listener: () => void): () => void;
    setKey(provider: string, key: string): Promise<AiStatus>;
    clearKey(provider: string): Promise<AiStatus>;
    /**
     * Check a key by using it.
     *
     * One real request against the model that would actually be used. A key can be
     * well-formed and still refused - revoked, wrong account, no credit - and finding that
     * out when it is pasted is the point of the Connect screen.
     */
    checkKey(provider: string, key: string): Promise<AiKeyCheck>;
    /**
     * Check a key against a named model and, only if it answers, save it and switch to it.
     * `model` null picks the provider's first model with tool use. Ollama needs no key.
     */
    quickConnect(provider: string, key: string, model: string | null): Promise<AiQuickConnectResult>;
    /** Whether Ollama is running here, and the models it has. Never throws. */
    detectOllama(): Promise<{ running: boolean; models: string[] }>;
    /** Start an installed Ollama, wait for it to answer, and return the status that follows. */
    startOllama(): Promise<AiStatus>;
    /** Look again for coding CLIs on this computer (after installing one) and return the status. */
    refreshCliAgents(): Promise<AiStatus>;
    /** Every Claude Code and Codex account, each read fresh from the CLI's own files. */
    cliAccounts(): Promise<CliAccountsView>;
    /** What is left of each account's plan, asked of Anthropic and OpenAI with that account's own sign-in (main/cliLimits.ts). */
    cliLimits(refresh?: boolean): Promise<readonly CliAccountLimits[]>;
    /** The limit figures ADCode recorded each time it read them, kept 14 days on this computer (main/cliLimitsHistory.ts). */
    cliLimitsHistory(): Promise<readonly QuotaSample[]>;
    /** A new, empty account folder for that CLI; sign in to it in a terminal next. Returns the new account's id. */
    addCliAccount(cli: "claude" | "codex", label: string): Promise<{ readonly id: string; readonly view: CliAccountsView }>;
    /** Run that CLI as this account from the next message on. */
    useCliAccount(cli: "claude" | "codex", id: string): Promise<CliAccountsView>;
    renameCliAccount(id: string, label: string): Promise<CliAccountsView>;
    /** Forget an added account and delete its folder - its sign-in and the CLI's history there. Never the default. */
    removeCliAccount(id: string): Promise<CliAccountsView>;
    /** Whether other AI tools can use ADCode's tools now, where, and configs to paste into them. */
    toolBridge(): Promise<ToolBridgeView>;
    /** A new key for the tool bridge; configs pasted before stop working. */
    regenerateToolBridgeToken(): Promise<ToolBridgeView>;
    /**
     * Look for conversations Claude Code, Codex and OpenCode keep on this computer. Returns
     * titles, folders, dates and counts - no message text.
     */
    scanChatImports(options?: ChatImportScanOptions): Promise<ChatImportScan>;
    /** Pick a folder of session files - another computer's, or ones a teammate sent - and list what is in it. */
    pickChatImportFolder(): Promise<ChatImportScan | null>;
    /** The first messages of one listed conversation, for a look before importing. */
    previewChatImport(key: string): Promise<ChatImportPreview | null>;
    /** Pick an exported conversations file (Claude, ChatGPT, ADCode) and list what is in it. Null: cancelled. */
    pickChatImportFile(): Promise<ChatImportScan | null>;
    /** Save the chosen conversations into ADCode: each under its own project folder, or all in the open one. */
    importChats(keys: readonly string[], target: "own-folder" | "current", options?: ChatImportOptions): Promise<ChatImportResult>;
    /** Open AI Studio's key page, or Ollama's download page, in the system browser. */
    openKeyPage(intent: "gemini" | "ollama"): Promise<void>;
    /**
     * True when the turn reached a normal provider completion.
     *
     * Attachments ride with this turn only: images as multimodal parts, text
     * documents inlined as fenced context. History replays stay text-only.
     */
    send(text: string, attachments?: readonly AiAttachmentView[], editor?: AiEditorContextView | null, sessionId?: string): Promise<boolean>;
    complete(input: AiCompletionInputView): Promise<string | null>;
    cancelCompletion(requestId: number): void;
    /** One tool-free rewrite of an editor selection; the result lands in the buffer for review. */
    inlineEdit(input: AiInlineEditInputView): Promise<AiInlineEditResultView>;
    cancelInlineEdit(): void;
    /** Stop the conversation on screen, or the one named. Other conversations keep working. */
    cancel(sessionId?: string): void;
    reset(): void;
    /** The conversations working right now - several can, each in its own chat. */
    runs(): Promise<readonly AiRunView[]>;
    onRunsChanged(listener: (runs: readonly AiRunView[]) => void): () => void;
    /**
     * A working conversation's turn so far: the events the timeline draws, with streamed
     * pieces joined. Empty when it is not working.
     */
    liveTurn(sessionId: string): Promise<readonly unknown[]>;
    /** Every chat working or waiting for a slot: what it is doing and the files it holds. */
    runningNow(): Promise<AiRunningNowView>;
    /** Start several tasks as chats that work at the same time and report back to one main chat. */
    runParallel(input: AiRunParallelInputView): Promise<AiRunParallelResultView>;
    /** A message from the person to one chat: read at its next step, or started on if idle. */
    tellChat(sessionId: string, text: string): Promise<{ readonly ok: boolean; readonly message: string }>;
    /** Summarise the older part of the conversation now, optionally with a focus. */
    compact(focus?: string): Promise<AiCompactResultView>;
    contextUsage(): Promise<AiContextUsageView>;
    /** Answer the next turn without file tools, once (see aiAnswerAnyway). */
    answerAnyway(): void;
    /** The agent's workings, live - this is what the trace widget renders (§5.3). */
    onEvent(listener: (event: unknown) => void): () => void;
    /** Review mode only: a staged edit is waiting. The turn's changes are offered for Apply when it ends. */
    onProposedEdit(listener: (edit: ProposedEditView) => void): () => void;
    /** A turn in "Apply automatically" mode changed files; `undoCheckpoint` puts them back. */
    onCheckpoint(listener: (checkpoint: AiCheckpointView) => void): () => void;
    checkpoints(sessionId: string): Promise<readonly AiCheckpointView[]>;
    undoCheckpoint(id: string, force: boolean): Promise<AiUndoResultView>;
    /** The assistant is asking a question; draw its card in `view.sessionId`'s conversation. */
    onQuestion(listener: (view: AiQuestionView) => void): () => void;
    /** A question was answered or dismissed, here or in another window; clear its card. */
    onQuestionDone(listener: (view: AiQuestionDoneView) => void): () => void;
    /** Answer the card `id` shows. An empty list dismisses it. The first answer wins. */
    answerQuestion(id: string, answers: readonly AiQuestionAnswerView[]): void;
  };
  readonly aiWorkspace: {
    list(): Promise<readonly AiWorkspaceTaskView[]>;
    current(): Promise<AiWorkspaceTaskView | null>;
    changes(taskId: string): Promise<readonly AiWorkspaceChangeView[]>;
    traces(taskId: string): Promise<readonly AiWorkspaceTraceView[]>;
    apply(
      taskId: string,
      selections: readonly AiWorkspaceApplySelectionView[],
    ): Promise<AiWorkspaceActionView>;
    discard(taskId: string): Promise<AiWorkspaceTaskView | null>;
    /** Delete a task completely. False when it is already gone. */
    remove(taskId: string): Promise<boolean>;
    rollback(taskId: string): Promise<AiWorkspaceActionView>;
    /**
     * A task in the open folder changed. Null means there is no task to show - the last
     * one was removed, or the change was to a task this window cannot act on.
     */
    onChanged(listener: (task: AiWorkspaceTaskView | null) => void): () => void;
  };
  readonly aiTeam: {
    suggest(input: AiTeamSuggestionInputView): Promise<AiTeamSuggestionView | null>;
    configure(input: AiTeamConfigureInputView): Promise<AiTeamView>;
    list(): Promise<readonly AiTeamView[]>;
    read(id: string): Promise<AiTeamView | null>;
    start(id: string): Promise<AiTeamView>;
    cancel(id: string): Promise<AiTeamView>;
    /** Delete a stopped run and its private work; applied project changes remain. */
    remove(id: string): Promise<boolean>;
    traces(id: string): Promise<readonly AiTeamTraceView[]>;
    onRemoved(listener: (id: string) => void): () => void;
    onChanged(listener: (team: AiTeamView) => void): () => void;
  };
  /** What background agents are doing right now, for the chat's live room. */
  readonly aiLive: {
    onEvent(listener: (event: LiveAgentEventView) => void): () => void;
  };
  /** Tokens and estimated cost per model, kept on this machine. */
  readonly aiUsage: {
    audience(input?: import("./tagflow.ts").TagflowAudienceInput): Promise<import("./tagflow.ts").TagflowAudienceResult>;
    feedback(input: import("./tagflow.ts").TagflowFeedbackInput): Promise<import("./tagflow.ts").TagflowFeedbackResult>;
    allowance(): Promise<TagflowAllowanceView | null>;
    /** The filter narrows only `page`; the totals, insights and activity stay whole. */
    read(range: UsageRange, filter?: import("./usagePage.ts").UsageFilter): Promise<AnalysedUsageView>;
    clear(): Promise<void>;
    onChanged(listener: () => void): () => void;
    /** Claude Code and Codex usage, read from the history they keep on this computer. `refresh` rescans now. */
    cli(days: number, refresh?: boolean): Promise<import("./cliUsage.ts").CliUsageView>;
  };
  readonly aiAutomation: {
    create(input: AiAutomationCreateInputView): Promise<AiAutomationView>;
    list(): Promise<readonly AiAutomationView[]>;
    claimDue(): Promise<AiAutomationView | null>;
    complete(id: string): Promise<AiAutomationView>;
    miss(id: string, reason: string): Promise<AiAutomationView>;
    retry(id: string, reason: string, dueAt: number): Promise<AiAutomationView>;
    cancel(id: string): Promise<AiAutomationView>;
    confirmMissed(id: string): Promise<AiAutomationView>;
    markDueMissed(): Promise<void>;
    onChanged(listener: (item: AiAutomationView) => void): () => void;
  };
  readonly git: {
    status(): Promise<GitStatusView>;
    stage(paths: readonly string[]): Promise<GitOutcome>;
    unstage(paths: readonly string[]): Promise<GitOutcome>;
    discard(paths: readonly string[]): Promise<GitOutcome>;
    commit(message: string): Promise<GitOutcome>;
    push(): Promise<GitOutcome>;
    pull(): Promise<GitOutcome>;
    fetch(): Promise<GitOutcome>;
    init(): Promise<GitOutcome>;
    /**
     * Let git use the open folder's repository when it refuses it for "dubious ownership"
     * (a FAT32 or exFAT drive, or a folder another account made). Adds the folder to
     * `safe.directory` in the global git config. Only ever on the user's explicit choice.
     */
    trust(): Promise<GitOutcome>;
    /** Who commits are recorded as: the open folder's repository, or the global config when none is open. */
    identity(): Promise<GitIdentityView>;
    /** Save the name and email commits are recorded under, for this project or every project. */
    setIdentity(name: string, email: string, scope: "local" | "global"): Promise<GitOutcome>;
    clone(url: string, target: string): Promise<GitOutcome>;
    /** Connect this repository to a remote, or correct the URL of one it already has. */
    addRemote(name: string, url: string): Promise<GitOutcome>;
    /** The remotes configured, so the panel can offer to add one when there are none. */
    remotes(): Promise<readonly { readonly name: string; readonly url: string }[]>;
    openGitHub(remote: string, destination: import("./githubRepository.ts").GitHubDestination): Promise<GitOutcome>;
    branches(): Promise<GitBranchView[]>;
    checkout(ref: string): Promise<GitOutcome>;
    createBranch(name: string): Promise<GitOutcome>;
    log(limit?: number): Promise<GitCommitView[]>;
    fileHistory(path: string): Promise<GitCommitView[]>;
    lineChanges(path: string): Promise<LineChangeView[]>;
    blame(path: string): Promise<BlameLineView[]>;
    diff(path?: string): Promise<string>;
    /** A file as it was at a revision, or null if it was not there. */
    showFile(ref: string, path: string): Promise<string | null>;
    commitDetail(ref: string): Promise<GitCommitDetailView | null>;
    commitFileDiff(ref: string, path: string): Promise<string>;
    /**
     * Put one file back as it was at a commit.
     *
     * Lands as an uncommitted working-tree change; nothing already committed is
     * rewritten, so a restore chosen by mistake is undone by discarding it.
     */
    restoreFile(ref: string, path: string): Promise<GitOutcome>;
  };
  readonly keybindings: {
    /** `commandId` to chord, or to `null` where the user has cleared one. */
    read(): Promise<Record<string, string | null>>;
    write(command: string, chord: string | null): Promise<Record<string, string | null>>;
    /** One command, or - with no argument - every override. */
    reset(command?: string): Promise<Record<string, string | null>>;
    onChanged(listener: (overrides: Record<string, string | null>) => void): () => void;
  };
  readonly runtime: {
    /**
     * Is the program this command needs installed?
     *
     * `null` when ADCode has no entry for that command, which is the common case - it means
     * "nothing useful to say", and the run proceeds untouched. A command ADCode does not
     * know about must never be blocked on ADCode's ignorance of it.
     */
    check(command: string): Promise<RuntimeCheckView | null>;
    /**
     * Open the download page for a runtime, named by id.
     *
     * By id and not by URL. The main process looks the address up in its own table, so a
     * compromised renderer cannot turn this into `shell.openExternal(anything)` - the same
     * rule `preview:open-external` already follows.
     */
    openInstall(id: string): Promise<void>;
  };
  /**
   * Stopping a program in the middle and looking at it.
   *
   * Built on the runtime's own inspector, so nothing has to be installed for JavaScript or
   * TypeScript. A language with no debugger says so rather than offering a dead button.
   */
  readonly debug: {
    state(): Promise<DebugStateView>;
    start(path: string, languageId: string): Promise<void>;
    stop(): Promise<void>;
    resume(): Promise<void>;
    stepOver(): Promise<void>;
    stepInto(): Promise<void>;
    stepOut(): Promise<void>;
    pause(): Promise<void>;
    /** Returns every breakpoint, so the editor can redraw its gutter from one answer. */
    toggleBreakpoint(path: string, line: number): Promise<readonly BreakpointView[]>;
    breakpoints(): Promise<readonly BreakpointView[]>;
    scopes(frameId: string): Promise<readonly DebugScopeView[]>;
    properties(objectId: string): Promise<readonly DebugVariableView[]>;
    /**
     * Evaluate an expression where the program is stopped.
     *
     * Takes the frame explicitly rather than assuming the top one: the point of a call
     * stack is that you can look at a caller's variables, and a console that silently
     * evaluated somewhere other than the frame you selected would be lying.
     */
    evaluate(frameId: string, expression: string): Promise<DebugEvaluationView>;
    onState(listener: (state: DebugStateView) => void): () => void;
  };
  /**
   * Past conversations, kept per project and never uploaded.
   *
   * An assistant that forgets everything when the window closes is one people stop
   * explaining context to.
   */
  readonly chat: {
    sessions(): Promise<readonly ChatSessionView[]>;
    /** The list as changes to what the window already holds (`shared/sessionDelta.ts`). */
    sessionsDelta(known: readonly import("./sessionDelta.ts").KnownSession[]): Promise<import("./sessionDelta.ts").SessionsDelta<ChatSessionView, ChatMessageView>>;
    /**
     * Chats in the other recent folders (and with no folder), for History's per-project groups.
     * Titles, times and counts only; `query` is matched against titles and text in main.
     */
    projectSessions(query?: string): Promise<readonly ProjectChatsView[]>;
    resume(id: string): Promise<ChatSessionView | null>;
    /**
     * Copy this conversation into its own visible chat. Null when it cannot be forked.
     * `side`: a /btw side chat - read-only, it answers about the copy and never carries on its work.
     */
    fork(id: string, options?: { readonly side?: boolean }): Promise<ChatSessionView | null>;
    rename(id: string, title: string): Promise<readonly ChatSessionView[]>;
    remove(id: string): Promise<readonly ChatSessionView[]>;
    clear(): Promise<readonly ChatSessionView[]>;
    /** The conversation being added to, for the strip that says what is remembered. */
    current(): Promise<ChatSessionView | null>;
    onChanged(listener: (session: ChatSessionView) => void): () => void;
    /** The list changed from elsewhere - a phone renamed or deleted a chat. Read it again. */
    onListChanged(listener: () => void): () => void;
  };
  readonly search: {
    run(query: SearchQueryView): Promise<SearchHitView[]>;
    /** §4's "global regex search and replace". Returns what it changed. */
    replace(query: SearchQueryView, replacement: string): Promise<ReplaceSummaryView>;
    quickOpen(query: string): Promise<QuickOpenHit[]>;
  };
  readonly session: {
    restore(): Promise<SessionStateView>;
    save(state: SessionStateView): void;
    onOpenIntent(listener: (state: SessionStateView) => void): () => void;
  };
  readonly window: {
    /**
     * Menu choices arrive here; the renderer's command registry runs them.
     *
     * `arg` is what the command is being asked to act on - a recent folder's path, so
     * far. It is absent for every command that acts on the current state instead.
     */
    onCommand(listener: (command: string, arg?: string) => void): () => void;
    toggleFullScreen(): void;
    toggleDevTools(): void;
    /** `+1`, `-1`, or `0` to reset. */
    zoom(direction: number): void;
    /** Set the window's zoom to a factor - 1 is 100%. Clamped by the main process. */
    setZoom(factor: number): void;
    /**
     * Open the full IDE in a separate OS window.
     *
     * The launcher stays in Vibe-first Agents view; the new window is the same
     * workspace with the editor first, so both stay live on one project.
     *
     * `view` is the IDE surface to reveal once the window is ready. Without it, Vibe's
     * "Search in files" would open the IDE on whatever it last showed and drop the request.
     */
    openIde(file?: string, view?: IdeView): Promise<void>;
    openVibe(): Promise<void>;
    /** Another project in a window of its own: empty, or with this folder open. False when the folder is not there. */
    openProject(root?: string): Promise<boolean>;
    ready(): void;
  };
  readonly history: {
    versions(path: string): Promise<HistoryEntryView[]>;
    read(path: string, id: string): Promise<string | null>;
    /** Keep a copy of an unsaved buffer, in case the editor does not come back. */
    draft(path: string, text: string): void;
    clearDraft(path: string): void;
    drafts(): Promise<RecoveredDraftView[]>;
  };
  readonly settings: {
    read(): Promise<Record<string, boolean | string>>;
    write(id: string, value: boolean | string): Promise<Record<string, boolean | string>>;
    reset(): Promise<Record<string, boolean | string>>;
    /** Back to defaults for these ids only - "Reset this section". */
    resetMany(ids: readonly string[]): Promise<Record<string, boolean | string>>;
    /** Save the changed settings to a file the person picks. Never rejects. */
    exportToFile(): Promise<SettingsFileOutcome>;
    /** Read a settings file the person picks and apply what is valid. Never rejects. */
    importFromFile(): Promise<SettingsFileOutcome>;
    onChanged(listener: (values: Record<string, boolean | string>) => void): () => void;
  };
  readonly account: {
    verification(send: boolean): Promise<{ verified?: boolean; sent?: boolean; email?: string | null; retryAfter?: number; message: string }>;
    status(): Promise<AccountState>;
    /** Never rejects; a failure comes back as `{ ok: false, message }`. */
    link(provider: "google" | "github"): Promise<LinkOutcome>;
    linkEmail(email: string, password: string): Promise<LinkOutcome>;
    /**
     * Forget this machine's account.
     *
     * Safe once the account is linked: signing back in with the same provider returns the
     * same UID and the balance with it. On an account that is still anonymous there is
     * nothing to sign back in *as*, so the earnings are gone - which is why the caller has
     * to confirm, and why `AccountState.linked` decides whether it is offered at all.
     */
    signOut(): Promise<AccountState>;
    /**
     * Answer "yes" to a `decide: "sign-in-instead"` outcome.
     *
     * Spends the credential that link held back, so it costs no second browser trip.
     * Fails with a message if too long has passed and the credential has been dropped.
     */
    signInInstead(): Promise<LinkOutcome>;
    /** Abandon a sign-in that is waiting on the browser. False when none was running. */
    cancelLink(): Promise<boolean>;
    onChanged(listener: (state: AccountState) => void): () => void;
    onDeviceCode(listener: (code: DeviceCode) => void): () => void;
    /**
     * Whether the server has banned this account (main/accountBan.ts). `true` asks the server
     * again first - the banned screen's "Check again" - otherwise the last known answer.
     */
    ban(recheck: boolean): Promise<AccountBanState>;
    onBan(listener: (state: AccountBanState) => void): () => void;
    /** What deleting the account would cost (`GET /v1/account/deletion`, main/accountDeletion.ts). */
    deletionPreview(): Promise<AccountDeletionAnswer>;
    /** Sign in again as this same account; a different account is refused and changes nothing. */
    reauth(method: "google" | "github" | { email: string; password: string }): Promise<AccountReauthOutcome>;
    /** Delete the account. Signs this machine out when the server says it is done. */
    deleteAccount(confirm: string): Promise<AccountDeletionAnswer>;
    /** Clear ADCode's data on this computer at the next start, and restart now. */
    clearLocalData(): Promise<boolean>;
  };
  readonly notices: {
    onShow(listener: (notices: readonly ServiceNotice[]) => void): () => void;
    /** Opens a notice's button link in the browser. Unknown notices and buttons do nothing. */
    open(noticeId: string, button: number): Promise<void>;
  };
  readonly releases: {
    /** Main pushes what it knows; the window decides whether now is a good moment. */
    onAnnouncement(listener: (announcement: ReleaseAnnouncement) => void): () => void;
    /** Remember these versions as shown, so they are never shown again on this machine. */
    markSeen(versions: readonly string[]): Promise<void>;
    /** Every note this build has, newest first - for the What's New window. */
    list(): Promise<ReleaseAnnouncement>;
  };
  readonly licences: {
    /** ADCode's licence, its notice, and the notices of what it bundles. */
    read(): Promise<LicenceDocuments>;
  };
  readonly updates: {
    status(): Promise<UpdateStatus>;
    check(): Promise<UpdateStatus>;
    onChanged(listener: (status: UpdateStatus) => void): () => void;
    /** Install a ready update, or open the official Store/portable download destination. */
    install(): Promise<UpdateStatus>;
    /** One window announces each available/ready phase of a version. */
    claimNotice(version: string, phase?: "available" | "ready"): Promise<boolean>;
    onPrepare(listener: (id: string) => void): () => void;
    onPrepareCancel(listener: (id: string) => void): () => void;
    prepared(id: string, result: UpdatePreparation): Promise<boolean>;
  };
  readonly support: {
    /** Never rejects: a failure comes back as `{ ok: false, message }` to show the user. */
    submitReport(input: ReportInput): Promise<ReportResult>;
  };
  /**
   * The redacted debug log (main/debugLog.ts): recent errors from the assistant, the app
   * and its windows, with no keys, paths, prompts or file contents.
   */
  /** Questions from the main process, drawn in the app's themed dialog instead of a native box. */
  readonly dialogs: {
    onConfirmRequest(listener: (id: string, request: ThemedConfirmRequest) => void): () => void;
    onConfirmCancel(listener: (id: string) => void): () => void;
    answerConfirm(id: string, answer: ThemedConfirmAnswer): void;
  };
  readonly debugLog: {
    /** Add a renderer-side event. Rate limited in main. */
    record(level: "error" | "warn" | "info", source: string, message: string): void;
    /** The whole log as text. */
    report(): Promise<string>;
    /** Environment plus recent problems, at most `maxChars` long, for the report form. */
    summary(maxChars: number): Promise<string>;
    copy(): Promise<boolean>;
    /** Ask where to save it; the path written, or null if cancelled. */
    save(): Promise<string | null>;
  };
  readonly onboarding: {
    /** True once this machine has been welcomed. False on a fresh install. */
    completed(): Promise<boolean>;
    /** Records that it has. Never rejects - a failed write costs one repeat, not a crash. */
    complete(): Promise<void>;
    /** Who the welcome tour is for now: somebody new, somebody welcomed before this tour existed, or nobody. */
    tour(): Promise<"new" | "returning" | "done">;
  };
  readonly pinPrompt: {
    /**
     * Whether to ask about pinning right now, and what to say. `{ ask: false }` on every
     * launch but the first and third, once the question is settled, and on any platform
     * with no dock worth naming.
     */
    offer(): Promise<PinPromptOffer>;
    /** The card is on screen. Recorded on display, so quitting with it up still counts. */
    shown(): void;
    /** They pinned it or asked not to be asked again. Either way, never ask again. */
    settle(): Promise<void>;
    /** Do it for real, where the desktop allows. Never rejects; reports why it could not. */
    pin(): Promise<PinResult>;
  };
  readonly activity: {
    /**
     * Hands the editing counters to the main process, which queues, batches, and sends
     * them. Fire and forget: this must never be able to block or fail the editor.
     */
    report(deltas: readonly ActivityDelta[]): void;
  };
  readonly milestones: {
    /**
     * Notes how far a first session got - a fixed word from `shared/milestones.ts`, nothing
     * else. Fire and forget; repeats within one launch are ignored.
     */
    record(name: MilestoneName): void;
  };
  readonly retention: {
    /**
     * Notes a screen the window showed that explains somebody leaving: the free-AI sign-in
     * card, or a limit card with its fixed kind. Sent only while Help improve ADCode is on;
     * the main process drops any other name or code.
     *
     * `feature_used` carries the id of a command the person ran themselves (a click or a key,
     * never one the app ran on its own): the main process turns it into the feature it belongs
     * to in the feature catalogue, and drops any command that belongs to none.
     */
    record(name: "sign_in_needed" | "limit_reached" | "feature_used", code?: string): void;
  };
  readonly referrals: {
    /** Your invite: link, who joined, what it earned. Null when invites are unavailable. */
    get(): Promise<ReferralView | null>;
    /** Claim a code someone typed or pasted into the invite box. */
    claim(text: string): Promise<InviteClaimResult>;
    /**
     * Look once for an invite the invite page put on the clipboard, and claim it. The
     * clipboard is read in main and only an exact invite is ever sent; nothing comes back
     * here but whether it worked.
     */
    checkClipboard(): Promise<ClipboardInviteResult>;
    setShowName(show: boolean): Promise<ReferralView | null>;
    /**
     * Open a share target for your own link. The renderer names the target; main builds the
     * URL from the account's own code, so this cannot be used to open anything else.
     */
    share(target: "x" | "threads" | "email"): Promise<boolean>;
    /** A good moment to mention the invite link - once, after the first build that previewed. */
    onShareMoment(listener: (moment: "build") => void): () => void;
  };
  readonly rating: {
    /** Once, ever: a Store install that has built something and come back on three days. */
    onAsk(listener: () => void): () => void;
    /** Opens the Microsoft Store's review page for ADCode. Main names the URL. */
    open(): Promise<void>;
  };
  readonly power: {
    state(): Promise<PowerStateView>;
    /** What to do when every chat has finished, and whether only next time or every time. */
    set(action: PowerActionView, repeat?: "once" | "always"): Promise<PowerStateView>;
    /** Stop a countdown that is running. */
    cancel(): Promise<PowerStateView>;
    /** Skip the rest of a running countdown. */
    now(): Promise<PowerStateView>;
    onChanged(listener: (state: PowerStateView) => void): () => void;
    /** Main is about to shut the computer down: save what is open. */
    onSaveFiles(listener: () => void): () => void;
  };
  readonly phone: {
    state(): Promise<PhoneLinkStateView>;
    setEnabled(enabled: boolean): Promise<PhoneLinkStateView>;
    /** Let connected phones see the screen and run commands here, or stop them. */
    setFullControl(enabled: boolean): Promise<PhoneLinkStateView>;
    /** Sends one phone away; it can connect again while Phone link is on. */
    disconnect(phoneId: string): Promise<PhoneLinkStateView>;
    onChanged(listener: (state: PhoneLinkStateView) => void): () => void;
  };
  readonly ads: {
    /** The main process asks the renderer to show a toast. */
    onShow(listener: (toast: SponsoredToast) => void): () => void;
    /** The main process asks for an ad-partner notification in a slot nothing else filled. */
    onPartnerShow(listener: (toast: PartnerToast) => void): () => void;
    /** Whether the partner's frame came back with a card; "empty" hands the slot back. */
    partnerResult(id: string, outcome: "shown" | "empty"): void;
    /** A partner counted an impression of this card on screen: the main process claims its payout. */
    partnerImpression(slotId: string, conversationId?: string): void;
    /**
     * ADtention's sponsor line for the message just sent in this conversation, asked for once the
     * chat's working row shows it (main/adtentionAds.ts). Null when there is none; the link
     * stays in the main process.
     */
    adtentionLine(sessionId: string): Promise<AdtentionLineView | null>;
    /** Open a line ADtention served, in the browser, through its click tracking. */
    openAdtentionLine(impressionId: string): void;
    onEarnings(listener: (earnings: EarningsSnapshot) => void): () => void;
    /**
     * The toast actually painted. One of the three conditions §1 requires before an
     * impression may be reported; the renderer is the only place that knows it.
     */
    painted(creativeId: string): void;
    /** The person just did something in this place: a natural moment for a card that is due. */
    placementReady(placement: AdPlacement): void;
    dismissed(creativeId: string): void;
    clicked(creativeId: string): void;
    /**
     * Ask the server for the balance now.
     *
     * The tick refreshes it every sixty seconds anyway; this is how the report's refresh button
     * answers "is this stuck?" without the user waiting one out.
     */
    refreshEarnings(): Promise<EarningsSnapshot>;
    /**
     * What converting earnings to AI credits would look like now: both balances, the rate
     * and the limits, all as the server quoted them (shared/creditConversion.ts).
     */
    conversionQuote(): Promise<import("./creditConversion.ts").CreditConversionQuoteResult>;
    /**
     * Move earnings into AI credits. The server does the move in one transaction and decides
     * the credit; the same request id never pays twice. Refreshes the earnings and every
     * credit display on success.
     */
    convertToCredits(request: import("./creditConversion.ts").CreditConversionRequest): Promise<import("./creditConversion.ts").CreditConversionResult>;
    /** Zen, full-screen, and presentation mode (§8.3). */
    setSuppressed(suppressed: boolean): void;
    /**
     * Tell the main process what the editor currently looks like and holds open.
     *
     * Fire and forget, and coalesced by the caller: this rides on tab switches and theme
     * changes, and a round trip per keystroke-adjacent event is exactly the latency §9
     * forbids the ad path from adding.
     */
    reportSignals(signals: AdSignals): void;
  };
  /**
   * Live collaboration.
   *
   * The transport runs in the main process, and that follows from the CSP rather than from
   * taste - exactly as it does for the ad client. §1 requires `connect-src 'self'`, and a
   * renderer under that policy cannot open a socket to another machine at all. So the renderer's
   * job here is to draw a roster, bind Monaco to a document, and paint other people's cursors.
   */
  readonly collab: {
    projects(): Promise<readonly RecentFolderView[]>;
    projectDetails(root: string): Promise<ProjectDetailsView>;
    /**
     * Start sharing the open folder.
     *
     * `bind: "lan"` publishes to the local network. It is never a default anywhere in this
     * codebase and the caller has to ask for it - see `lanTransport.ts` for why that matters.
     */
    host(options: {
      sharedProjectId?: string;
      bind: "lan" | "loopback" | "internet";
      port: number;
      displayName: string;
      /** Internet hosting for an artifact's live room: no GitHub checkout is required. */
      artifactLive?: boolean;
    }): Promise<CollabStatusView>;
    join(code: string, displayName: string): Promise<CollabStatusView>;
    leave(): Promise<CollabStatusView>;
    status(): Promise<CollabStatusView>;
    /** Everyone's last known cursor, for painting a room roster on open rather than on a keystroke. */
    presenceList(): Promise<readonly CollabPresenceView[]>;
    /** Every address the session could be reached on, so the user can pick the right one. */
    addresses(): Promise<readonly string[]>;
    /** Re-issue the invite code against a different local address. */
    reencodeInvite(address: string): Promise<string | null>;
    setRole(participantId: string, role: CollabRole): Promise<CollabStatusView>;
    setTerminalWrite(participantId: string, allowed: boolean): Promise<CollabStatusView>;
    /**
     * Join a document, receiving its state as base64 for the renderer's Yjs replica.
     *
     * `null` when the path is not shareable - outside the folder, or unreadable. The renderer
     * treats that as "edit this file normally, alone", never as an error worth a dialog.
     */
    openDoc(path: string): Promise<string | null>;
    /** A local edit, as a base64 Yjs update. Fire-and-forget: it sits on the keystroke path. */
    pushUpdate(path: string, update: string): void;
    saveDoc(path: string): Promise<boolean>;
    presence(
      path: string | null,
      cursor: { line: number; column: number },
      selection: { start: { line: number; column: number }; end: { line: number; column: number } } | null,
    ): void;
    /** A guest asking the host to commit. The host approves or declines. */
    requestCommit(message: string): void;
    decideCommit(id: string, approved: boolean, detail: string): void;
    onStatus(listener: (status: CollabStatusView) => void): () => void;
    onDocUpdate(listener: (path: string, update: string) => void): () => void;
    onPresence(listener: (presence: readonly CollabPresenceView[]) => void): () => void;
    onCommitRequest(listener: (request: CollabCommitRequestView) => void): () => void;
    onNotice(listener: (detail: string) => void): () => void;
  };
  /** The community hub: the public plugin directory, installed plugins, and project artifacts (main/community.ts). */
  readonly community: CommunityApi;
  /**
   * "Help improve ADCode" counts (main/appUsage.ts): `record("cmd:ai.showUsage")`. Only fixed
   * names of the form cmd:|page:|event:|addon: are counted; anything else is ignored.
   */
  readonly usageStats: { record(name: string): void };
  /**
   * Team on GitHub (shared/team.ts): the people working on the open project's repository,
   * what each is doing, and sharing code with them.
   */
  readonly team: TeamApi;
}
