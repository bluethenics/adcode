import { describe, expect, it } from "vitest";
import type { TeamFeedItem, TeamPersonView } from "@adcode/collab";
import { combinePrompt, feedLine, initials, inviteText, personLine, syncLine, type TeamOn } from "../src/renderer/team/teamPageModel.ts";

const NOW = 1_800_000_000_000;
const person = (patch: Partial<TeamPersonView>): TeamPersonView => ({
  id: "ana-1a2b3c4d", name: "Ana", me: false, presence: "here", stale: false, doing: "", branch: "main", files: [], at: NOW - 60_000, last: "", ...patch,
});
const item = (patch: Partial<TeamFeedItem>): TeamFeedItem => ({ at: NOW - 120_000, kind: "done", who: "Ana", whoId: "ana-1a2b3c4d", text: "", files: [], toMe: false, ...patch });
const team = (patch: Partial<TeamOn>): TeamOn => ({
  state: "team", repository: "o/shop", exists: true, joined: true, me: { id: "me-12345678", name: "Me" }, people: [], feed: [], branch: "main",
  live: false, keepInStep: true, syncing: false, lastSync: null, conflict: null, error: null, checkedAt: NOW, ...patch,
});

describe("the Team page's words", () => {
  it("says what each person's AI is doing", () => {
    expect(personLine(person({ presence: "working", doing: "Pricing page", files: ["a.ts", "b.ts", "c.ts", "d.ts"] }), NOW)).toBe("Working on “Pricing page” · changing a.ts, b.ts, c.ts +1");
    expect(personLine(person({ presence: "here", last: "Fixed login" }), NOW)).toBe("Here · last: “Fixed login”");
    expect(personLine(person({ presence: "away", at: NOW - 3 * 3_600_000 }), NOW)).toBe("Away · 3 h ago");
    expect(personLine(person({ presence: "away", stale: true, doing: "Pricing page", at: NOW - 45 * 60_000 }), NOW)).toBe("Was working on “Pricing page” - no word for 45 min");
  });

  it("reads the feed as sentences", () => {
    expect(feedLine(item({ text: "Added the cart", files: ["cart.ts"] }), NOW)).toEqual({ who: "Ana", verb: "finished", text: "Added the cart", files: "cart.ts", ago: "2 min ago" });
    expect(feedLine(item({ kind: "note", text: "Leave Button to me", toMe: true, toName: "Me" }), NOW).verb).toBe("to you");
    expect(feedLine(item({ kind: "note", text: "x", toName: "Bo" }), NOW).verb).toBe("to Bo");
    expect(feedLine(item({ kind: "shared", text: "Pushed 2 commits to main" }), NOW)).toMatchObject({ verb: "pushed", text: "2 commits to main" });
  });

  it("says how this copy stands with GitHub", () => {
    expect(syncLine(team({}), NOW)).toBe("Shares after each AI turn");
    expect(syncLine(team({ keepInStep: false }), NOW)).toBe("Not synced yet");
    expect(syncLine(team({ syncing: true }), NOW)).toBe("Syncing with GitHub…");
    expect(syncLine(team({ lastSync: { at: NOW - 60_000, pulled: 1, pushed: 2, left: [] } }), NOW)).toBe("Shared 2, brought in 1 · 1 min ago");
    expect(syncLine(team({ lastSync: { at: NOW, pulled: 0, pushed: 0, left: [] } }), NOW)).toBe("Up to date · just now");
    expect(syncLine(team({ conflict: { files: ["app.ts"], branch: "main" } }), NOW)).toBe("Waiting to combine: app.ts");
  });

  it("writes an invite a teammate can follow, and a merge request the AI can", () => {
    const invite = inviteText("o/shop");
    expect(invite).toContain("https://github.com/o/shop");
    expect(invite).toContain("Join a teammate's project");
    const prompt = combinePrompt({ files: ["app.ts"], branch: "main" });
    expect(prompt).toContain("app.ts");
    expect(prompt).toContain("Do not force-push");
  });

  it("draws initials", () => {
    expect(initials("Ana María")).toBe("AM");
    expect(initials("bo")).toBe("BO");
    expect(initials("")).toBe("?");
  });
});
