import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { AD_PLACEMENTS, AD_PLACEMENT_COOLDOWN_MS, isAdPlacement, parsePlacesOff, placementMayAsk } from "../src/shared/api.ts";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const MINUTE = 60_000;

describe("the places ADCode's own card can appear", () => {
  it("are the four the owner chose, and nothing else passes as one", () => {
    expect([...AD_PLACEMENTS]).toEqual(["new-chat", "running-now", "sidebar", "terminal"]);
    expect(isAdPlacement("terminal")).toBe(true);
    expect(isAdPlacement("editor")).toBe(false);
    expect(isAdPlacement(undefined)).toBe(false);
  });

  it("wait longest in the terminal, the place most in the way", () => {
    expect(AD_PLACEMENT_COOLDOWN_MS.terminal).toBe(30 * MINUTE);
    for (const placement of AD_PLACEMENTS) expect(AD_PLACEMENT_COOLDOWN_MS[placement]).toBeGreaterThanOrEqual(10 * MINUTE);
  });
});

describe("when a place may ask for a tick", () => {
  const base = { placement: "new-chat" as const, now: 100 * MINUTE, busy: false, nextSlotAt: 90 * MINUTE, lastAskedAt: undefined };

  it("asks when the frequency's slot is open and the place has not asked before", () => {
    expect(placementMayAsk(base)).toBe(true);
  });

  it("never sooner than the frequency the person chose", () => {
    expect(placementMayAsk({ ...base, nextSlotAt: base.now + 1 })).toBe(false);
  });

  it("never while a card is up or another tick runs", () => {
    expect(placementMayAsk({ ...base, busy: true })).toBe(false);
  });

  it("at most once per place per cooldown", () => {
    expect(placementMayAsk({ ...base, lastAskedAt: base.now - 9 * MINUTE })).toBe(false);
    expect(placementMayAsk({ ...base, lastAskedAt: base.now - 10 * MINUTE })).toBe(true);
    expect(placementMayAsk({ ...base, placement: "terminal", lastAskedAt: base.now - 29 * MINUTE })).toBe(false);
  });
});

describe("what makes a place ask", () => {
  it("only something the person did: trusted clicks, a command they ran, a long command of theirs", () => {
    expect(read("renderer/ai/chatWidget.ts")).toMatch(/event\.isTrusted\) window\.adcode\.ads\.placementReady\("new-chat"\)/);
    expect(read("renderer/ai/runningNowTray.ts")).toMatch(/open && event\.isTrusted\) window\.adcode\.ads\.placementReady\("running-now"\)/);
    expect(read("renderer/workbench/vibeSidebar.ts")).toMatch(/event\.isTrusted && .*placementReady\("sidebar"\)/);
    const terminal = read("renderer/terminal/terminalHost.ts");
    expect(terminal).toContain("LONG_COMMAND_MS = 20_000");
    expect(terminal).toMatch(/commandStartedAt !== null && lastOutputAt - commandStartedAt >= LONG_COMMAND_MS\) window\.adcode\.ads\.placementReady\("terminal"\)/);
  });

  it("goes through the same decision as every other card", () => {
    const ads = read("main/ads.ts");
    const gate = ads.slice(ads.indexOf("notePlacementReady(placement: AdPlacement): void {"));
    expect(gate).toMatch(/isAccountBanned\(\)/);
    expect(gate).toMatch(/placementMayAsk\(/);
    // The service's own tick decides: Ads on, frequency, calm start, focus, do not disturb, cap.
    expect(gate).toMatch(/service\.tick\(\)/);
  });

  it("draws the card in the place when it is on screen, and in the corner otherwise", () => {
    const notifications = read("renderer/notifications/notifications.ts");
    expect(notifications).toMatch(/\(spot \?\? host\)\.append\(card\)/);
    const css = read("renderer/styles/adPlacements.css");
    for (const host of [".chat-welcome-ad", ".running-tray-ad", ".vibe-rail-ad"]) expect(css).toContain(host);
    expect(read("renderer/main.ts")).toContain('import "./styles/adPlacements.css";');
  });
});

describe("a place an administrator turned off", () => {
  it("is read from a route of its own, and a place this build does not know is ignored", () => {
    expect(parsePlacesOff({ off: ["terminal", "new-chat"] })).toEqual(["new-chat", "terminal"]);
    expect(parsePlacesOff({ off: [] })).toEqual([]);
    expect(parsePlacesOff({ off: ["somewhere-new", "sidebar"] })).toEqual(["sidebar"]);
  });

  it("keeps what the app knew when the answer cannot be read", () => {
    for (const bad of [null, [], "terminal", { off: "terminal" }, {}]) expect(parsePlacesOff(bad)).toBeNull();
  });

  it("never asks for a tick, and a placed card's receipt says where it was drawn", () => {
    const ads = read("main/ads.ts");
    expect(ads).toContain("`${apiBaseUrl()}/ads/places`");
    expect(ads).toMatch(/placesOff\.includes\(placement\)\) return;/);
    expect(ads).toMatch(/placedCards\.get\(receipt\.creativeId\)/);
    // Not on /v1/config: its parser refuses keys it does not know, and released apps would break.
    expect(read("../../../packages/ads/src/validation.ts")).not.toContain("placesOff");
  });
});
