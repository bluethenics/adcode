// oxlint-disable effecttsgo/node-builtin-import -- Plain Electron main-process code, deliberately outside Effect (see AdcodeHost.ts).
/**
 * A one-time carry-over from ADCode 2.9's separate profile.
 * That folder is only ever read. Nothing this app already has is replaced, except an anonymous
 * account that never earned anything (see `shouldAdoptLegacyAccount`).
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  isReceipt,
  RECEIPT_QUEUE_CAP,
  type AdcodeFrequency,
  type AdcodeLegacyImport,
  type Receipt,
} from "@adcode/ads";

export interface LegacyImportPaths {
  /** ADCode 2.9's userData, usually `<appData>/@adcode/desktop`. */
  readonly legacyDir: string;
  /** This app's `<userData>/adcode`. */
  readonly adcodeDir: string;
  /** The ADCode server's settings file, written before the server starts. */
  readonly serverSettingsPath: string;
}

export interface LegacyIdentity {
  readonly uid: string;
  readonly refreshToken: string;
}

type Account = "carried" | "kept" | "pending" | null;

interface Marker extends Omit<AdcodeLegacyImport, "account"> {
  readonly account: Account;
  readonly attempts: number;
  readonly dismissed: boolean;
}

const MARKER = "import-2.9.json";
// Both apps root their ad store at `.../ads` and key files under `ads/`.
const IDENTITY = ["ads", "ads", "identity.json"];
const RECEIPTS = ["ads", "ads", "receipts.json"];
const MAX_ATTEMPTS = 5;
const FREQUENCIES: readonly AdcodeFrequency[] = ["off", "light", "standard", "max"];
/** 2.9's `SETTINGS_VERSION`; a newer file is ignored, as 2.9 itself does. */
const LEGACY_SETTINGS_VERSION = 3;
// Installed 2.9 kept Electron's default folder for its package name, `@adcode/desktop`: its
// `app.setName("ADCode")` ran after Electron had already chosen userData.
const LEGACY_DIR_NAMES = [["@adcode", "desktop"], ["ADCode"]] as const;

/** The 2.9 folder under `appData` that holds an account or settings, else the installed default. */
export function resolveLegacyDir(appDataDir: string): string {
  const candidates = LEGACY_DIR_NAMES.map((parts) => NodePath.join(appDataDir, ...parts));
  const withData = candidates.find(
    (dir) =>
      NodeFS.existsSync(NodePath.join(dir, ...IDENTITY)) ||
      NodeFS.existsSync(NodePath.join(dir, "settings.json")) ||
      NodeFS.existsSync(NodePath.join(dir, "settings.json.bak")),
  );
  return (
    withData ??
    candidates.find((dir) => NodeFS.existsSync(NodePath.join(dir, "ai-sessions"))) ??
    NodePath.join(appDataDir, "@adcode", "desktop")
  );
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(NodeFS.readFileSync(file, "utf8")) as unknown;
  } catch {
    return undefined;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function writeJson(file: string, value: unknown): void {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  NodeFS.writeFileSync(temporary, JSON.stringify(value));
  NodeFS.renameSync(temporary, file);
}

function readIdentity(file: string): LegacyIdentity | null {
  const parsed = readJson(file);
  if (!isRecord(parsed)) return null;
  const { uid, refreshToken } = parsed;
  return typeof uid === "string" &&
    uid.length > 0 &&
    typeof refreshToken === "string" &&
    refreshToken.length > 0
    ? { uid, refreshToken }
    : null;
}

function readReceipts(file: string): Receipt[] {
  const parsed = readJson(file);
  return Array.isArray(parsed) ? parsed.filter(isReceipt) : [];
}

/** 2.9's `{ version, values }` settings, falling back to its `.bak` copy like 2.9 does. */
function readLegacySettings(legacyDir: string): Record<string, unknown> | null {
  const file = NodePath.join(legacyDir, "settings.json");
  for (const candidate of [file, `${file}.bak`]) {
    const parsed = readJson(candidate);
    if (!isRecord(parsed)) continue;
    if (typeof parsed["version"] === "number" && parsed["version"] > LEGACY_SETTINGS_VERSION)
      return null;
    return isRecord(parsed["values"]) ? parsed["values"] : {};
  }
  return null;
}

export function legacyUpdatePreferences(appDataDirectory: string) {
  const values = readLegacySettings(resolveLegacyDir(appDataDirectory));
  return {
    ...(values?.["adcode.updates.auto"] === false ? { automaticUpdates: false } : {}),
    ...(values?.["adcode.updates.announce"] === false ? { showReleaseNotes: false } : {}),
  };
}

/** Off in 2.9 means off here: the switch in ADCode account settings, and the server's usage counts. */
function turnOffUsageSharing(paths: LegacyImportPaths): void {
  const engagementFile = NodePath.join(paths.adcodeDir, "engagement", "state.json");
  const engagement = readJson(engagementFile);
  if (engagement === undefined || isRecord(engagement))
    writeJson(engagementFile, { ...engagement, helpImprove: false, events: [] });

  // The server stores only what differs from its defaults, so a key already there was chosen here.
  const server = NodeFS.existsSync(paths.serverSettingsPath)
    ? readJson(paths.serverSettingsPath)
    : {};
  if (isRecord(server) && !("shareUsageStats" in server))
    writeJson(paths.serverSettingsPath, { ...server, shareUsageStats: false });
}

/** Sponsored message settings, when this app has none of its own and 2.9's were not the defaults. */
function carryAdSettings(adcodeDir: string, values: Record<string, unknown>): boolean {
  const file = NodePath.join(adcodeDir, "settings.json");
  if (NodeFS.existsSync(file)) return false;
  const enabled = values["adcode.ads.enabled"] !== false;
  const frequency = FREQUENCIES.find((option) => option === values["adcode.ads.frequency"]);
  if (enabled && (frequency === undefined || frequency === "standard")) return false;
  writeJson(file, { enabled, frequency: frequency ?? "standard" });
  return true;
}

/** Insert older receipts first so the queue never evicts a newer view to restore an older one. */
function mergeReceipts(paths: LegacyImportPaths): number {
  const legacy = readReceipts(NodePath.join(paths.legacyDir, ...RECEIPTS));
  if (legacy.length === 0) return 0;
  const file = NodePath.join(paths.adcodeDir, ...RECEIPTS);
  const current = readReceipts(file);
  const room = RECEIPT_QUEUE_CAP - current.length;
  if (room <= 0) return 0;
  const pending = new Map(legacy.map((receipt) => [receipt.receiptId, receipt]));
  for (const receipt of current) pending.delete(receipt.receiptId);
  const restored = [...pending.values()].slice(-room);
  if (restored.length > 0) writeJson(file, [...restored, ...current]);
  return restored.length;
}

/**
 * Decides whether 2.9's account replaces the one this app already has. Only an anonymous account
 * with nothing earned and nothing waiting to sync is replaced; anything else is the person's.
 */
export function shouldAdoptLegacyAccount(current: {
  readonly linked: boolean;
  readonly lifetimeMicros: bigint;
  readonly pendingReceipts: number;
}): boolean {
  return !current.linked && current.lifetimeMicros === 0n && current.pendingReceipts === 0;
}

export function createLegacyImport(paths: LegacyImportPaths, log: (message: string) => void) {
  const markerFile = NodePath.join(paths.adcodeDir, MARKER);
  const legacyIdentityFile = NodePath.join(paths.legacyDir, ...IDENTITY);

  function readMarker(): Marker | null {
    const parsed = readJson(markerFile);
    if (!isRecord(parsed)) return null;
    const account = parsed["account"];
    return {
      account:
        account === "carried" || account === "kept" || account === "pending" ? account : null,
      receipts: typeof parsed["receipts"] === "number" ? parsed["receipts"] : 0,
      adSettings: parsed["adSettings"] === true,
      usageStatsOff: parsed["usageStatsOff"] === true,
      attempts: typeof parsed["attempts"] === "number" ? parsed["attempts"] : 0,
      dismissed: parsed["dismissed"] === true,
    };
  }

  function update(change: Partial<Marker>): void {
    const current = readMarker();
    if (current === null) return;
    try {
      writeJson(markerFile, { ...current, ...change });
    } catch (error) {
      log(`2.9 import marker not saved: ${String(error)}`);
    }
  }

  return {
    log,

    /**
     * The part that needs only the disk, run before the ADCode runtime and the server read their
     * files. An account this app already has is left for `pendingIdentity`, which needs the network.
     */
    importFiles(): void {
      try {
        if (NodeFS.existsSync(markerFile)) return;
        const values = readLegacySettings(paths.legacyDir);
        const identity = readIdentity(legacyIdentityFile);
        if (values === null && identity === null) return;

        const usageStatsOff = values?.["adcode.privacy.usageStats"] === false;
        if (usageStatsOff) turnOffUsageSharing(paths);
        const adSettings = values !== null && carryAdSettings(paths.adcodeDir, values);

        let account: Account = null;
        let receipts = 0;
        if (identity !== null) {
          const currentFile = NodePath.join(paths.adcodeDir, ...IDENTITY);
          if (readIdentity(currentFile)?.uid === identity.uid) {
            // A 3.0 user may have already signed back in. Keep their current refresh token.
            receipts = mergeReceipts(paths);
          } else if (NodeFS.existsSync(currentFile)) {
            account = "pending";
          } else {
            writeJson(currentFile, identity);
            receipts = mergeReceipts(paths);
            account = "carried";
          }
        }
        writeJson(markerFile, {
          account,
          receipts,
          adSettings,
          usageStatsOff,
          attempts: 0,
          dismissed: false,
        } satisfies Marker);
      } catch (error) {
        log(`2.9 import skipped: ${String(error)}`);
      }
    },

    /** 2.9's account, while it still waits for a decision about the account this app has. */
    pendingIdentity(): LegacyIdentity | null {
      if (readMarker()?.account !== "pending") return null;
      const identity = readIdentity(legacyIdentityFile);
      if (identity === null) update({ account: null });
      return identity;
    },

    legacyReceipts(): Receipt[] {
      return readReceipts(NodePath.join(paths.legacyDir, ...RECEIPTS));
    },

    settle(account: "carried" | "kept" | null, receipts = 0): void {
      update({ account, receipts });
    },

    /** The account could not be checked (offline); try again next launch, a few times at most. */
    defer(): void {
      const attempts = (readMarker()?.attempts ?? 0) + 1;
      update(attempts >= MAX_ATTEMPTS ? { account: "kept", attempts } : { attempts });
    },

    notice(): AdcodeLegacyImport | null {
      const marker = readMarker();
      if (marker === null || marker.dismissed || marker.account === "pending") return null;
      const { account, receipts, adSettings, usageStatsOff } = marker;
      if (account === null && receipts === 0 && !adSettings && !usageStatsOff) return null;
      return { account, receipts, adSettings, usageStatsOff };
    },

    dismiss(): void {
      update({ dismissed: true });
    },
  };
}

export type LegacyImport = ReturnType<typeof createLegacyImport>;
