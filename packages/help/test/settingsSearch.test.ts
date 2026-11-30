/**
 * Settings search finds rows by what people remember, not only by the row's own label.
 */
import { describe, expect, it } from "vitest";
import { SETTINGS_SCHEMA } from "@adcode/settings";
import { featureFor, searchSettingRows, textMatches } from "@adcode/help";

const ids = (query: string): readonly string[] => searchSettingRows(query).map((setting) => setting.id);

describe("searchSettingRows", () => {
  it("finds every row for an empty query", () => {
    expect(searchSettingRows("  ").length).toBe(SETTINGS_SCHEMA.length);
  });

  it("finds a row by a plural of its label", () => {
    expect(ids("tabs")).toContain("adcode.editing.tabSize");
  });

  it("finds a row by its feature-catalogue keywords", () => {
    // "telemetry" is in neither the label nor the description of Help improve ADCode.
    expect(ids("telemetry")).toContain("adcode.privacy.usageStats");
    expect(ids("vim")).toContain("adcode.editing.lineNumbers");
  });

  it("finds a row by its help entry", () => {
    // The Keep going limit row is explained by the Keep going entry, which says "thousand steps".
    expect(ids("thousand steps")).toContain("adcode.ai.keepGoingLimit");
  });

  it("finds a row by the name of its section", () => {
    expect(ids("privacy")).toContain("adcode.privacy.usageStats");
  });

  it("narrows as words are added", () => {
    const broad = ids("notification");
    const narrow = ids("notification background");
    expect(narrow.length).toBeLessThanOrEqual(broad.length);
    expect(narrow).toContain("adcode.ai.finishedNotice");
    expect(ids("minimap xylophone")).toEqual([]);
  });

  it("matches words regardless of case and filler", () => {
    expect(textMatches("Word wrap long lines", "how do I WRAP lines")).toBe(true);
    expect(textMatches("Word wrap", "tabs")).toBe(false);
  });
});

describe("the new settings are findable from the feature catalogue", () => {
  for (const id of ["adcode.editing.wordWrap", "adcode.editing.tabSize", "adcode.editing.lineNumbers", "adcode.editing.fontLigatures", "adcode.editing.cursorBlinking", "adcode.ai.finishedNotice", "adcode.ai.carryOnStalled", "workbench.settings"]) {
    it(id, () => {
      const feature = featureFor(id);
      expect(feature).toBeDefined();
      expect(feature!.keywords.length).toBeGreaterThan(2);
    });
  }

  it("offers Export and Import as real actions", () => {
    const commands = featureFor("workbench.settings")!.actions.flatMap((action) => (action.kind === "command" ? [action.command] : []));
    expect(commands).toEqual(["settings.export", "settings.import"]);
  });
});
