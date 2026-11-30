import { describe, expect, it } from "vitest";
import { getSetting } from "../src/index.ts";

describe("Open other projects in a new window", () => {
  it("is off by default, so changing project switches this window (30 Nov 2026)", () => {
    const setting = getSetting("adcode.window.projectInNewWindow");
    expect(setting).toMatchObject({ kind: "boolean", default: false, group: "session", available: true });
  });

  it("says what each position does and that New Window always opens one", () => {
    const description = getSetting("adcode.window.projectInNewWindow")?.description ?? "";
    expect(description).toMatch(/^Off: .*switches this window/);
    expect(description).toMatch(/On: .*window of its own/);
    expect(description).toContain("File > New Window always opens a new window");
  });
});
