/**
 * Export, import, and the one-line summary every Settings row shows.
 */
import { describe, expect, it } from "vitest";
import {
  LOCAL_ONLY_SETTINGS,
  SETTINGS_EXPORT_FORMAT,
  SETTINGS_SCHEMA,
  SETTINGS_VERSION,
  SUMMARY_MAX,
  defaultSettings,
  exportSettings,
  getSetting,
  parseSettingsImport,
  settingSummary,
} from "@adcode/settings";

describe("new rows", () => {
  const expected: readonly (readonly [string, string | boolean])[] = [
    ["adcode.editing.wordWrap", false],
    ["adcode.editing.tabSize", "4"],
    ["adcode.editing.lineNumbers", "on"],
    ["adcode.editing.fontLigatures", true],
    ["adcode.editing.cursorBlinking", "blink"],
    ["adcode.session.autoSaveDelay", "1200"],
    ["adcode.ai.keepGoingLimit", "20"],
    ["adcode.ai.carryOnStalled", true],
    ["adcode.ai.finishedNotice", true],
  ];
  for (const [id, value] of expected) {
    it(`${id} exists, works and keeps today's behaviour by default`, () => {
      const setting = getSetting(id);
      expect(setting?.available).toBe(true);
      expect(setting?.default).toBe(value);
      expect(setting?.description.length).toBeGreaterThan(40);
    });
  }

  it("no longer promises five continuations when the code allows twenty", () => {
    expect(getSetting("adcode.ai.keepGoing")?.description).not.toMatch(/five/i);
  });
});

describe("exportSettings", () => {
  it("writes only what differs from the defaults", () => {
    const values = { ...defaultSettings(), "adcode.editing.minimap": true, "adcode.editing.tabSize": "2" };
    const file = exportSettings(values, new Date("2026-11-30T10:00:00Z"));
    expect(file).toEqual({
      format: SETTINGS_EXPORT_FORMAT,
      version: SETTINGS_VERSION,
      exported: "2026-11-30T10:00:00.000Z",
      values: { "adcode.editing.minimap": true, "adcode.editing.tabSize": "2" },
    });
  });

  it("never exports a local-only setting", () => {
    const values = {
      ...defaultSettings(),
      "adcode.ai.fullAccess": true,
      "adcode.ai.connections": '[{"id":"x"}]',
      "adcode.phone.link": true,
      "adcode.power.whenDone": "shutdown",
    };
    expect(exportSettings(values).values).toEqual({});
  });
});

describe("parseSettingsImport", () => {
  it("reads its own export back", () => {
    const values = { ...defaultSettings(), "adcode.appearance.theme": "light", "adcode.editing.wordWrap": true };
    const parsed = parseSettingsImport(JSON.parse(JSON.stringify(exportSettings(values))));
    expect(parsed).toEqual({ ok: true, values: { "adcode.appearance.theme": "light", "adcode.editing.wordWrap": true }, skipped: [] });
  });

  it("reads a copied settings.json and a flat object", () => {
    expect(parseSettingsImport({ version: 3, values: { "adcode.editing.minimap": true } })).toMatchObject({ ok: true, values: { "adcode.editing.minimap": true } });
    expect(parseSettingsImport({ "adcode.editing.minimap": true })).toMatchObject({ ok: true, values: { "adcode.editing.minimap": true } });
  });

  it("skips and names unknown ids, wrong types and local-only settings", () => {
    const parsed = parseSettingsImport({
      values: {
        "adcode.editing.minimap": true,
        "adcode.not.real": true,
        "adcode.editing.tabSize": "3",
        "adcode.ai.fullAccess": true,
        "adcode.power.whenDone": "shutdown",
      },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.values).toEqual({ "adcode.editing.minimap": true });
    expect([...parsed.skipped].sort()).toEqual(["adcode.ai.fullAccess", "adcode.editing.tabSize", "adcode.not.real", "adcode.power.whenDone"]);
  });

  it("refuses a file that is not ADCode settings at all", () => {
    expect(parseSettingsImport([1, 2]).ok).toBe(false);
    expect(parseSettingsImport("hello").ok).toBe(false);
    expect(parseSettingsImport({ name: "my-package", version: "1.0.0" }).ok).toBe(false);
  });

  it("does not let a key pollute the prototype", () => {
    const parsed = parseSettingsImport(JSON.parse('{"__proto__": {"polluted": true}, "adcode.editing.minimap": true}'));
    expect(parsed.ok).toBe(true);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  it("covers the local-only list with real settings", () => {
    for (const id of LOCAL_ONLY_SETTINGS) expect(getSetting(id), id).toBeDefined();
  });
});

describe("settingSummary", () => {
  it("leaves a short description whole", () => {
    expect(settingSummary("Colour matching brackets by depth.")).toEqual({ summary: "Colour matching brackets by depth.", more: null });
  });

  it("gives every row a short line, and keeps every word of the rest behind More", () => {
    for (const setting of SETTINGS_SCHEMA) {
      const { summary, more } = settingSummary(setting.description);
      expect(summary.length, setting.id).toBeGreaterThan(0);
      expect(summary.length, setting.id).toBeLessThanOrEqual(SUMMARY_MAX);
      const joined = `${summary.replace(/…$/, "")} ${more ?? ""}`.replace(/\s+/g, " ").trim();
      expect(joined.replace(/\s/g, ""), setting.id).toBe(setting.description.trim().replace(/\s/g, ""));
    }
  });

  it("cuts the nine-hundred-character Full access description to its first sentence", () => {
    const { summary, more } = settingSummary(getSetting("adcode.ai.fullAccess")!.description);
    expect(summary.length).toBeLessThanOrEqual(SUMMARY_MAX);
    expect(more).not.toBeNull();
  });
});
