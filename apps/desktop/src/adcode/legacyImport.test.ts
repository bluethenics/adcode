// oxlint-disable effecttsgo/node-builtin-import -- These tests build real 2.9 and 3.x folders on disk.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import {
  createLegacyImport,
  legacyUpdatePreferences,
  resolveLegacyDir,
  shouldAdoptLegacyAccount,
  type LegacyImportPaths,
} from "./legacyImport.ts";

const RECEIPT = {
  receiptId: "r-1",
  creativeId: "c-1",
  shownAt: 1_765_000_000_000,
  dwellMs: 6_000,
  themeKind: "dark",
  outcome: "impression",
  placement: "corner",
};

let root: string;
let paths: LegacyImportPaths;
let logged: string[];

const file = (...parts: string[]) => NodePath.join(root, ...parts);
const read = (path: string): unknown => JSON.parse(NodeFS.readFileSync(path, "utf8"));
function write(path: string, value: unknown): void {
  NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
  NodeFS.writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
}

/** ADCode 2.9's userData: settings at the top, the ad store's files under `ads/ads`. */
function legacy29(values: Record<string, unknown>): void {
  write(file("ADCode", "settings.json"), { version: 3, values });
  write(file("ADCode", "ads", "ads", "identity.json"), {
    uid: "uid-29",
    refreshToken: "refresh-29",
  });
  // The second entry is missing fields, as a crash mid-write or a hand edit can leave it.
  write(file("ADCode", "ads", "ads", "receipts.json"), [RECEIPT, { receiptId: "r-2" }]);
}

const run = () => {
  const legacyImport = createLegacyImport(paths, (message) => logged.push(message));
  legacyImport.importFiles();
  return legacyImport;
};

beforeEach(() => {
  root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-legacy-import-"));
  paths = {
    legacyDir: file("ADCode"),
    adcodeDir: file("adcode-studio-v2", "adcode"),
    serverSettingsPath: file(".adcode-studio", "userdata", "settings.json"),
  };
  logged = [];
});

afterEach(() => {
  NodeFS.rmSync(root, { recursive: true, force: true });
});

describe("ADCode 2.9 import", () => {
  it("brings the account, unsynced receipts and settings into an empty store", () => {
    legacy29({
      "adcode.ads.enabled": true,
      "adcode.ads.frequency": "light",
      "adcode.privacy.usageStats": false,
    });

    const legacyImport = run();

    expect(read(file("adcode-studio-v2", "adcode", "ads", "ads", "identity.json"))).toEqual({
      uid: "uid-29",
      refreshToken: "refresh-29",
    });
    expect(read(file("adcode-studio-v2", "adcode", "ads", "ads", "receipts.json"))).toEqual([
      RECEIPT,
    ]);
    expect(read(file("adcode-studio-v2", "adcode", "settings.json"))).toEqual({
      enabled: true,
      frequency: "light",
    });
    expect(legacyImport.notice()).toEqual({
      account: "carried",
      receipts: 1,
      adSettings: true,
      usageStatsOff: true,
    });
    expect(logged).toEqual([]);
  });

  it("turns both usage switches off when 2.9 had sharing off, keeping the rest of each file", () => {
    legacy29({ "adcode.privacy.usageStats": false });
    write(file("adcode-studio-v2", "adcode", "engagement", "state.json"), {
      helpImprove: true,
      events: [{ name: "app_open" }],
      dismissedNotices: ["n-1"],
    });
    write(paths.serverSettingsPath, { keepAwakeWhileAgentsWork: false });

    run();

    expect(read(file("adcode-studio-v2", "adcode", "engagement", "state.json"))).toEqual({
      helpImprove: false,
      events: [],
      dismissedNotices: ["n-1"],
    });
    expect(read(paths.serverSettingsPath)).toEqual({
      keepAwakeWhileAgentsWork: false,
      shareUsageStats: false,
    });
  });

  it("leaves usage sharing and default ad settings alone when 2.9 did", () => {
    legacy29({ "adcode.ads.frequency": "standard" });

    const legacyImport = run();

    expect(NodeFS.existsSync(paths.serverSettingsPath)).toBe(false);
    expect(NodeFS.existsSync(file("adcode-studio-v2", "adcode", "engagement"))).toBe(false);
    expect(NodeFS.existsSync(file("adcode-studio-v2", "adcode", "settings.json"))).toBe(false);
    expect(legacyImport.notice()).toMatchObject({ adSettings: false, usageStatsOff: false });
  });

  it("restores pending views without replacing the same account's newer sign-in", () => {
    legacy29({});
    const identity = file("adcode-studio-v2", "adcode", "ads", "ads", "identity.json");
    const receipts = file("adcode-studio-v2", "adcode", "ads", "ads", "receipts.json");
    const current = { uid: "uid-29", refreshToken: "refresh-3x" };
    write(identity, current);
    const newer = { ...RECEIPT, receiptId: "r-3" };
    write(receipts, [newer]);

    expect(run().notice()).toMatchObject({ account: null, receipts: 1 });
    expect(read(identity)).toEqual(current);
    expect(read(receipts)).toEqual([RECEIPT, newer]);
    expect(run().pendingIdentity()).toBeNull();
    expect(read(receipts)).toEqual([RECEIPT, newer]);
  });

  it("fills only the remaining queue space and counts only newly restored receipts", () => {
    legacy29({});
    const receipts = file("adcode-studio-v2", "adcode", "ads", "ads", "receipts.json");
    const current = Array.from({ length: 499 }, (_, n) => ({ ...RECEIPT, receiptId: `new-${n}` }));
    write(receipts, current);
    write(file("ADCode", "ads", "ads", "receipts.json"), [
      { ...RECEIPT, receiptId: "older" },
      RECEIPT,
      current[0],
    ]);

    expect(run().notice()).toMatchObject({ receipts: 1 });
    expect(read(receipts)).toEqual([RECEIPT, ...current]);
  });

  it("never replaces an account or settings this app already has", () => {
    legacy29({ "adcode.ads.enabled": false, "adcode.privacy.usageStats": false });
    const identity = file("adcode-studio-v2", "adcode", "ads", "ads", "identity.json");
    write(identity, { uid: "uid-3x", refreshToken: "refresh-3x" });
    write(file("adcode-studio-v2", "adcode", "settings.json"), {
      enabled: true,
      frequency: "max",
    });
    write(paths.serverSettingsPath, { shareUsageStats: true });

    const legacyImport = run();

    expect(read(identity)).toEqual({ uid: "uid-3x", refreshToken: "refresh-3x" });
    expect(
      NodeFS.existsSync(file("adcode-studio-v2", "adcode", "ads", "ads", "receipts.json")),
    ).toBe(false);
    expect(read(file("adcode-studio-v2", "adcode", "settings.json"))).toEqual({
      enabled: true,
      frequency: "max",
    });
    expect(read(paths.serverSettingsPath)).toEqual({ shareUsageStats: true });
    // The account waits for the runtime, which can ask the server whether this one is signed in.
    expect(legacyImport.notice()).toBeNull();
    expect(legacyImport.pendingIdentity()).toEqual({ uid: "uid-29", refreshToken: "refresh-29" });
    expect(legacyImport.legacyReceipts()).toEqual([RECEIPT]);

    const signedIn = { linked: true, lifetimeMicros: 0n, pendingReceipts: 0 };
    expect(shouldAdoptLegacyAccount(signedIn)).toBe(false);
    legacyImport.settle("kept");

    expect(legacyImport.pendingIdentity()).toBeNull();
    expect(legacyImport.notice()).toEqual({
      account: "kept",
      receipts: 0,
      adSettings: false,
      usageStatsOff: true,
    });
  });

  it("replaces only an anonymous account that has nothing earned or waiting", () => {
    expect(
      shouldAdoptLegacyAccount({ linked: false, lifetimeMicros: 0n, pendingReceipts: 0 }),
    ).toBe(true);
    expect(
      shouldAdoptLegacyAccount({ linked: false, lifetimeMicros: 1_500n, pendingReceipts: 0 }),
    ).toBe(false);
    expect(
      shouldAdoptLegacyAccount({ linked: false, lifetimeMicros: 0n, pendingReceipts: 2 }),
    ).toBe(false);
  });

  it("gives up checking the account after a few launches without a connection", () => {
    legacy29({});
    write(file("adcode-studio-v2", "adcode", "ads", "ads", "identity.json"), {
      uid: "uid-3x",
      refreshToken: "refresh-3x",
    });
    const legacyImport = run();

    for (let launch = 0; launch < 4; launch += 1) legacyImport.defer();
    expect(legacyImport.pendingIdentity()).not.toBeNull();
    legacyImport.defer();

    expect(legacyImport.pendingIdentity()).toBeNull();
    expect(legacyImport.notice()).toMatchObject({ account: "kept" });
  });

  it("runs once, and its card stays closed once dismissed", () => {
    legacy29({ "adcode.ads.frequency": "max" });
    const first = run();
    const identity = file("adcode-studio-v2", "adcode", "ads", "ads", "identity.json");
    NodeFS.rmSync(identity);
    write(file("ADCode", "settings.json"), {
      version: 3,
      values: { "adcode.ads.frequency": "off" },
    });

    const second = run();

    expect(NodeFS.existsSync(identity)).toBe(false);
    expect(read(file("adcode-studio-v2", "adcode", "settings.json"))).toEqual({
      enabled: true,
      frequency: "max",
    });
    second.dismiss();
    expect(first.notice()).toBeNull();
  });

  it("does nothing without 2.9, and survives a damaged 2.9 store", () => {
    run();
    expect(NodeFS.existsSync(paths.adcodeDir)).toBe(false);

    write(file("ADCode", "settings.json"), "{ not json");
    write(file("ADCode", "ads", "ads", "identity.json"), { uid: 42 });
    write(file("ADCode", "ads", "ads", "receipts.json"), "[");
    run();
    expect(NodeFS.existsSync(paths.adcodeDir)).toBe(false);

    write(file("ADCode", "ads", "ads", "identity.json"), { uid: "uid-29", refreshToken: "r" });
    write(file("ADCode", "settings.json.bak"), {
      version: 3,
      values: { "adcode.privacy.usageStats": false },
    });
    write(paths.serverSettingsPath, "{ broken");
    const legacyImport = run();
    expect(legacyImport.notice()).toEqual({
      account: "carried",
      receipts: 0,
      adSettings: false,
      usageStatsOff: true,
    });
    expect(NodeFS.readFileSync(paths.serverSettingsPath, "utf8")).toBe("{ broken");
    expect(logged).toEqual([]);
  });

  it("ignores a 2.9 settings file from a newer version, as 2.9 itself does", () => {
    write(file("ADCode", "settings.json"), {
      version: 4,
      values: { "adcode.privacy.usageStats": false, "adcode.ads.enabled": false },
    });

    run();

    expect(NodeFS.existsSync(paths.adcodeDir)).toBe(false);
  });
});

describe("finding the 2.9 folder", () => {
  it("recognizes an opt-out in the backup and prefers an explicit choice in the main file", () => {
    expect(legacyUpdatePreferences(root)).toEqual({});
    write(file("ADCode", "settings.json.bak"), {
      version: 3,
      values: { "adcode.updates.auto": false, "adcode.updates.announce": false },
    });
    expect(legacyUpdatePreferences(root)).toEqual({
      automaticUpdates: false,
      showReleaseNotes: false,
    });
    write(file("ADCode", "settings.json"), {
      version: 3,
      values: { "adcode.updates.auto": true },
    });
    expect(legacyUpdatePreferences(root)).toEqual({});
  });

  it("prefers the installed default, @adcode/desktop, and falls back to ADCode", () => {
    expect(resolveLegacyDir(root)).toBe(file("@adcode", "desktop"));

    write(file("ADCode", "ads", "ads", "identity.json"), { uid: "u", refreshToken: "r" });
    expect(resolveLegacyDir(root)).toBe(file("ADCode"));

    write(file("@adcode", "desktop", "settings.json"), { version: 3, values: {} });
    expect(resolveLegacyDir(root)).toBe(file("@adcode", "desktop"));
  });
});
