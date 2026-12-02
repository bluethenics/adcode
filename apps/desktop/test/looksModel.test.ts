import { describe, expect, it } from "vitest";
import { parsePluginManifest } from "@adcode/community";
import {
  LOOK_CODE_PREFIX,
  LOOK_THEME_ID,
  LookCodeError,
  MAX_LOOKS,
  captureLook,
  lookCode,
  lookSettings,
  lookSwatch,
  lookThemeManifest,
  lookValues,
  readLookCode,
  readSavedLooks,
  sameLook,
  withLook,
} from "../src/renderer/settings/looksModel.ts";

const WARM = { name: "Warm paper", tokens: { "--bg-app": "#f6efe3", "--accent": "#9a4b1c", "--text-primary": "#2b2116" } };

describe("saved looks", () => {
  it("keeps only Appearance settings that differ from their defaults", () => {
    const look = captureLook("  Late   night ", {
      "adcode.appearance.theme": "midnight",
      "adcode.appearance.density": "comfortable",
      "adcode.editing.wordWrap": "on",
      "adcode.appearance.zoom": "not a zoom",
    }, null, 1);
    expect(look.name).toBe("Late night");
    expect(look.settings).toEqual({ "adcode.appearance.theme": "midnight" });
    expect(lookSettings().every((setting) => setting.group === "appearance")).toBe(true);
  });

  it("sets every Appearance setting when used: the look's value, else the default", () => {
    const values = lookValues({ settings: { "adcode.appearance.theme": "light" } });
    expect(values["adcode.appearance.theme"]).toBe("light");
    expect(Object.keys(values).sort()).toEqual(lookSettings().map((setting) => setting.id).sort());
    expect(values["adcode.appearance.density"]).toBe("comfortable");
  });

  it("knows whether a look is the one on screen, colours included", () => {
    const saved = captureLook("Mine", { "adcode.appearance.theme": "light" }, WARM, 1);
    expect(sameLook(saved, captureLook("", { "adcode.appearance.theme": "light" }, WARM, 2))).toBe(true);
    expect(sameLook(saved, captureLook("", { "adcode.appearance.theme": "light" }, null, 2))).toBe(false);
    expect(sameLook(saved, captureLook("", { "adcode.appearance.theme": "dark" }, WARM, 2))).toBe(false);
  });

  it("travels as a share code and comes back the same", () => {
    const look = captureLook("Warm", { "adcode.appearance.theme": "light", "adcode.appearance.textSize": "large" }, WARM, 1);
    const code = lookCode(look);
    expect(code.startsWith(LOOK_CODE_PREFIX)).toBe(true);
    const back = readLookCode(`here you go: ${code} enjoy`, 5);
    expect(back.name).toBe("Warm");
    expect(back.settings).toEqual(look.settings);
    expect(back.theme?.tokens).toEqual(WARM.tokens);
  });

  it("reads somebody else's code strictly: only appearance settings, real values and theme colours", () => {
    const forged = LOOK_CODE_PREFIX + btoa(JSON.stringify({
      format: 1,
      name: "Sneaky",
      settings: { "adcode.ai.provider": "evil", "adcode.appearance.theme": "midnight", "adcode.appearance.zoom": "999" },
      theme: { name: "x", tokens: { "--accent": "#123456", "--bg-app": "url(javascript:alert(1))", "--not-a-token": "#ffffff" } },
    })).replace(/=+$/, "");
    const look = readLookCode(forged, 1);
    expect(look.settings).toEqual({ "adcode.appearance.theme": "midnight" });
    expect(look.theme?.tokens).toEqual({ "--accent": "#123456" });
    expect(() => readLookCode("hello", 1)).toThrow(LookCodeError);
    expect(() => readLookCode(`${LOOK_CODE_PREFIX}%%%`, 1)).toThrow(LookCodeError);
    expect(() => readLookCode(LOOK_CODE_PREFIX + btoa(JSON.stringify({ format: 2 })), 1)).toThrow(/newer ADCode/);
  });

  it("turns a look's colours into a theme mod the plugin parser accepts, and none without colours", () => {
    const manifest = lookThemeManifest({ name: "Warm", theme: WARM });
    expect(manifest).not.toBeNull();
    const parsed = parsePluginManifest(manifest!);
    expect(parsed.id).toBe(LOOK_THEME_ID);
    expect(parsed.contributes.theme?.tokens).toMatchObject(WARM.tokens);
    expect(lookThemeManifest({ name: "Plain", theme: null })).toBeNull();
  });

  it("keeps the list newest first, replaces a same-named look, and caps it", () => {
    let looks = withLook([], captureLook("One", {}, null, 1, "a"));
    looks = withLook(looks, captureLook("Two", {}, null, 2, "b"));
    looks = withLook(looks, captureLook("one", { "adcode.appearance.theme": "light" }, null, 3, "c"));
    expect(looks.map((look) => look.name)).toEqual(["one", "Two"]);
    for (let index = 0; index < MAX_LOOKS + 5; index += 1) looks = withLook(looks, captureLook(`Look ${String(index)}`, {}, null, index, `id${String(index)}`));
    expect(looks).toHaveLength(MAX_LOOKS);
  });

  it("reads the stored list defensively", () => {
    expect(readSavedLooks(null)).toEqual([]);
    expect(readSavedLooks("not json")).toEqual([]);
    expect(readSavedLooks(JSON.stringify([{ id: "x", name: "Fine", savedAt: 1, settings: { "adcode.appearance.theme": "light" }, theme: null }, { nope: true }, 5]))).toHaveLength(1);
  });

  it("draws a swatch from the look's own colours, else its theme", () => {
    expect(lookSwatch(captureLook("", {}, WARM, 1)).background).toBe("#f6efe3");
    expect(lookSwatch(captureLook("", { "adcode.appearance.theme": "light" }, null, 1)).background).toBe("#f4f2ee");
  });
});
