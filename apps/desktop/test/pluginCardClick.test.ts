import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../src/renderer/community/pluginsPage.ts", import.meta.url), "utf8");

describe("plugin cards", () => {
  it("open their details from anywhere on the card or installed row, not from its own controls", () => {
    expect(page).toMatch(/const card = el\("article", "community-card community-plugin-card"\);\s*opensDetail\(card, entry\.key\);/);
    expect(page).toMatch(/opensDetail\(row, key\);/);
    expect(page).toMatch(/closest\("button, a, input, label, select, textarea, \[role='switch'\]"\) !== null\) return;/);
  });
});
