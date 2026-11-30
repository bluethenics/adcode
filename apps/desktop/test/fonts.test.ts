import { describe, expect, it } from "vitest";
import { codeFontStack, DEFAULT_CODE_FONT, DEFAULT_UI_FONT, fontFamilies, fontOverride, uiFontStack } from "../src/renderer/appearanceModel.ts";
import { editorOptionsFor } from "../src/renderer/editor/editorOptions.ts";
import { getSetting } from "@adcode/settings";

describe("Appearance > Interface font and Code font", () => {
  it("default to ADCode's own fonts and leave each look's stylesheet alone", () => {
    expect(getSetting("adcode.appearance.uiFont")?.default).toBe("default");
    expect(getSetting("adcode.appearance.codeFont")?.default).toBe("default");
    expect(uiFontStack({})).toBe(DEFAULT_UI_FONT);
    expect(codeFontStack({})).toBe(DEFAULT_CODE_FONT);
    expect(fontOverride("default", "", DEFAULT_UI_FONT)).toBeNull();
  });

  it("put a chosen font first, with ADCode's stack behind it in case it is not installed", () => {
    expect(codeFontStack({ "adcode.appearance.codeFont": "Fira Code" })).toBe(`"Fira Code", ${DEFAULT_CODE_FONT}`);
    expect(uiFontStack({ "adcode.appearance.uiFont": "Inter" })).toBe(`"Inter", ${DEFAULT_UI_FONT}`);
    expect(fontOverride("Inter", "", DEFAULT_UI_FONT)).toBe(`"Inter", ${DEFAULT_UI_FONT}`);
  });

  it("use the typed name for Custom, several in order, and fall back when it is empty", () => {
    expect(codeFontStack({ "adcode.appearance.codeFont": "custom", "adcode.appearance.codeFontCustom": "Iosevka, Monaspace Neon" }))
      .toBe(`"Iosevka", "Monaspace Neon", ${DEFAULT_CODE_FONT}`);
    expect(codeFontStack({ "adcode.appearance.codeFont": "custom", "adcode.appearance.codeFontCustom": "  " })).toBe(DEFAULT_CODE_FONT);
  });

  it("never lets a typed name break out of the font list", () => {
    expect(fontFamilies(`Arial"; background: url(x); --a:"`)).toEqual([`"Arial background urlx --a"`]);
    expect(fontFamilies("a;b{c}")).toEqual([`"abc"`]);
    expect(fontFamilies("One, Two, Three, Four, Five, Six")).toHaveLength(5);
    expect(fontFamilies(42)).toEqual([]);
  });

  it("reach the code editor", () => {
    expect(editorOptionsFor({ "adcode.appearance.codeFont": "JetBrains Mono" }).fontFamily).toBe(`"JetBrains Mono", ${DEFAULT_CODE_FONT}`);
    expect(editorOptionsFor({}).fontFamily).toBe(DEFAULT_CODE_FONT);
  });
});
