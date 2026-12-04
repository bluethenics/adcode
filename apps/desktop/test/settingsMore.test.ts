/**
 * The effects of the 30 Nov settings: each row changes what it says it changes.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultSettings } from "@adcode/settings";
import { autoSaveDelayMs, editorOptionsFor } from "../src/renderer/editor/editorOptions.ts";
import { finishedNoticeOn, KEEP_GOING_LIMIT, keepGoingLimit, MAX_PARALLEL_CHATS, parallelChatsSetting, shouldKeepGoing, stallNudgeLimit } from "../src/main/chatRuns.ts";
import { createSettingsStore } from "../src/main/settingsStore.ts";
import { settingsExportFile, settingsImportFile } from "../src/main/settingsFiles.ts";
import { SETTINGS_LINKS, searchSettingsLinks } from "../src/renderer/settings/settingsLinks.ts";
import { settingsFileMessage } from "../src/renderer/settings/settingsView.ts";

const defaults = defaultSettings();

describe("editor rows", () => {
  it("keep Monaco's behaviour under the defaults", () => {
    const options = editorOptionsFor(defaults);
    expect(options).toMatchObject({ wordWrap: "off", lineNumbers: "on", fontLigatures: true, cursorBlinking: "blink", tabSize: 4, detectIndentation: true });
  });

  it("turn into the matching Monaco options", () => {
    const options = editorOptionsFor({
      ...defaults,
      "adcode.editing.wordWrap": true,
      "adcode.editing.lineNumbers": "relative",
      "adcode.editing.fontLigatures": false,
      "adcode.editing.cursorBlinking": "solid",
      "adcode.editing.tabSize": "2",
    });
    expect(options).toMatchObject({ wordWrap: "on", lineNumbers: "relative", fontLigatures: false, cursorBlinking: "solid", tabSize: 2 });
  });

  it("fall back instead of passing a value off the disk that Monaco does not know", () => {
    const options = editorOptionsFor({ ...defaults, "adcode.editing.lineNumbers": "interval", "adcode.editing.tabSize": "3" });
    expect(options.lineNumbers).toBe("on");
    expect(options.tabSize).toBe(4);
  });

  it("set the auto-save pause, 1.2 s unless chosen", () => {
    expect(autoSaveDelayMs(defaults)).toBe(1200);
    expect(autoSaveDelayMs({ ...defaults, "adcode.session.autoSaveDelay": "10000" })).toBe(10000);
    expect(autoSaveDelayMs({ ...defaults, "adcode.session.autoSaveDelay": "7" })).toBe(1200);
  });
});

describe("AI rows", () => {
  it("Keep going limit caps how many times a chat continues itself", () => {
    expect(keepGoingLimit(defaults)).toBe(KEEP_GOING_LIMIT);
    const limit = keepGoingLimit({ ...defaults, "adcode.ai.keepGoingLimit": "5" });
    expect(limit).toBe(5);
    expect(shouldKeepGoing({ detail: "Reached the step limit", keepGoing: true, continued: 4, limit })).toBe(true);
    expect(shouldKeepGoing({ detail: "Reached the step limit", keepGoing: true, continued: 5, limit })).toBe(false);
  });

  it("Chats working at once sets how many chats run together, four unless chosen", () => {
    expect(defaults["adcode.ai.parallelChats"]).toBe("4");
    expect(parallelChatsSetting(defaults)).toBe(MAX_PARALLEL_CHATS);
    expect(parallelChatsSetting({ ...defaults, "adcode.ai.parallelChats": "8" })).toBe(8);
    expect(parallelChatsSetting({ ...defaults, "adcode.ai.parallelChats": "2" })).toBe(2);
    // Anything else - an old file, a hand edit - falls back rather than running unbounded.
    expect(parallelChatsSetting({ ...defaults, "adcode.ai.parallelChats": "99" })).toBe(MAX_PARALLEL_CHATS);
  });

  it("Carry on when a reply stops mid-promise allows the nudges only while on", () => {
    expect(stallNudgeLimit(defaults, 2)).toBe(2);
    expect(stallNudgeLimit({ ...defaults, "adcode.ai.carryOnStalled": false }, 2)).toBe(0);
  });

  it("the background notification is on unless switched off", () => {
    expect(finishedNoticeOn(defaults)).toBe(true);
    expect(finishedNoticeOn({})).toBe(true);
    expect(finishedNoticeOn({ ...defaults, "adcode.ai.finishedNotice": false })).toBe(false);
  });
});

describe("store: reset a section, apply an import", () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "adcode-settings-more-")); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it("resets only the named rows, in one write that survives a restart", async () => {
    const store = createSettingsStore(dir);
    await store.write("adcode.editing.minimap", true);
    await store.write("adcode.editing.tabSize", "2");
    await store.write("adcode.appearance.theme", "light");
    await store.resetMany(["adcode.editing.minimap", "adcode.editing.tabSize", "adcode.not.real"]);
    const reread = await createSettingsStore(dir).read();
    expect(reread["adcode.editing.minimap"]).toBe(false);
    expect(reread["adcode.editing.tabSize"]).toBe("4");
    expect(reread["adcode.appearance.theme"]).toBe("light");
  });

  it("applies valid values and never turns full access or the phone's full control on", async () => {
    const store = createSettingsStore(dir);
    const next = await store.apply({ "adcode.editing.wordWrap": true, "adcode.editing.tabSize": "9", "adcode.ai.fullAccess": true, "adcode.phone.fullControl": true });
    expect(next["adcode.phone.fullControl"]).not.toBe(true);
    expect(next["adcode.editing.wordWrap"]).toBe(true);
    expect(next["adcode.editing.tabSize"]).toBe("4");
    expect(next["adcode.ai.fullAccess"]).toBe(false);
  });

  it("export then import moves the changed settings to another profile", async () => {
    const first = createSettingsStore(join(dir, "a"));
    await first.write("adcode.editing.lineNumbers", "relative");
    await first.write("adcode.ai.keepGoingLimit", "10");
    const file = join(dir, "adcode-settings.json");
    const exported = await settingsExportFile(file, await first.read());
    expect(exported).toMatchObject({ ok: true, count: 2 });

    const second = createSettingsStore(join(dir, "b"));
    const imported = await settingsImportFile(file, (values) => second.apply(values));
    expect(imported).toMatchObject({ ok: true, count: 2, skipped: [] });
    const values = await second.read();
    expect(values["adcode.editing.lineNumbers"]).toBe("relative");
    expect(values["adcode.ai.keepGoingLimit"]).toBe("10");
  });

  it("says why an import failed, and does nothing when cancelled", async () => {
    const bad = join(dir, "bad.json");
    await writeFile(bad, "{ not json", "utf8");
    const apply = async (): Promise<never> => { throw new Error("must not apply"); };
    expect(await settingsImportFile(bad, apply)).toEqual({ ok: false, canceled: false, message: "That file is not valid JSON." });
    expect(await settingsImportFile(null, apply)).toMatchObject({ ok: false, canceled: true });
    expect(await settingsExportFile(null, defaults)).toMatchObject({ ok: false, canceled: true });
    await expect(readFile(join(dir, "settings.json"), "utf8")).rejects.toThrow();
  });
});

describe("Settings screen wording and doors", () => {
  it("says what Export and Import did", () => {
    expect(settingsFileMessage("export", { ok: true, path: "C:\\Users\\me\\adcode-settings.json", count: 3, skipped: [] })).toBe("Saved the 3 settings you changed to adcode-settings.json.");
    expect(settingsFileMessage("import", { ok: true, path: "/home/me/s.json", count: 1, skipped: ["adcode.ai.fullAccess"] })).toBe("Imported 1 setting from s.json. Skipped 1 this version cannot use or that stay on one computer.");
    expect(settingsFileMessage("import", { ok: false, canceled: true, message: "" })).toBeNull();
  });

  it("finds the shortcut editor and the agent rules files by what people type", () => {
    expect(searchSettingsLinks("keybindings", false).map((link) => link.id)).toEqual(["link.shortcuts"]);
    expect(searchSettingsLinks("hooks", false).map((link) => link.id)).toEqual(["link.agentRules", "link.agentRulesUser"]);
  });

  it("leaves out doors the web version cannot open", () => {
    const web = searchSettingsLinks("", true).map((link) => link.id);
    expect(web).not.toContain("link.shortcuts");
    expect(web).not.toContain("link.agentRules");
  });

  it("opens only registered commands", async () => {
    const main = await readFile(join(import.meta.dirname, "../src/renderer/main.ts"), "utf8");
    for (const link of SETTINGS_LINKS) expect(main, link.command).toContain(`add("${link.command}"`);
  });
});
