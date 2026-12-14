import { describe, expect, it } from "vite-plus/test";

import {
  activityBody,
  buildReport,
  dailyCap,
  modelOutcomeItem,
  parseNotices,
  pickAnnouncement,
  releaseVersions,
  retentionEvent,
  sessionStart,
} from "../src/engagement.ts";

// The service refuses a whole request over one unexpected field, so these hold the shapes it
// accepts (website/services/api/src/contract.ts and retention.ts).
describe("engagement payloads", () => {
  it("builds the report the service accepts, and says why a draft would be refused", () => {
    expect(
      buildReport({ kind: "bug", title: " Crash ", body: "It crashed." }, "3.0.0", "win32-x64"),
    ).toEqual({
      kind: "bug",
      title: "Crash",
      body: "It crashed.",
      appVersion: "3.0.0",
      platform: "win32-x64",
    });
    expect(
      buildReport({ kind: "bug", title: "x".repeat(121), body: "b" }, "3.0.0", "linux"),
    ).toHaveProperty("error");
    expect(buildReport({ kind: "praise", title: "t", body: "b" }, "3.0.0", "linux")).toHaveProperty(
      "error",
    );
  });

  it("sends only whole, bounded counts in the activity row", () => {
    expect(activityBody("2026-12-13", { activeMs: 90_000_000.4, sessions: -1 })).toMatchObject({
      activeMs: 86_400_000,
      sessions: 0,
      manualChars: 0,
    });
  });

  it("leaves the version off a session start the service would refuse", () => {
    expect(sessionStart("3.0.0", 1)).toEqual({ name: "session_start", at: 1, code: "3.0.0" });
    expect(sessionStart("dev build", 1)).toEqual({ name: "session_start", at: 1 });
  });

  it("drops a code or time the service would refuse the whole batch over", () => {
    expect(retentionEvent("update_failed", 5, "download", 1.6)).toEqual({
      name: "update_failed",
      at: 5,
      code: "download",
      ms: 2,
    });
    expect(retentionEvent("update_failed", 5, "C:\\Users\\me")).toEqual({
      name: "update_failed",
      at: 5,
    });
    expect(retentionEvent("crash", 5, "main_exception", 1e12)).toMatchObject({ ms: 86_400_000 });
    expect(retentionEvent("crash", 5, undefined, -1)).toEqual({ name: "crash", at: 5 });
    expect(retentionEvent("made_up", 5)).toBeNull();
    expect(retentionEvent("crash", 0)).toBeNull();
  });

  it("keeps a funnel step once a day and a kind of friction twenty times", () => {
    expect(dailyCap("edit_applied")).toBe(1);
    expect(dailyCap("day_active")).toBe(1);
    expect(dailyCap("cli_failed")).toBe(20);
    expect(dailyCap("session_start")).toBe(Number.POSITIVE_INFINITY);
  });

  it("builds only model outcomes the service accepts", () => {
    expect(modelOutcomeItem("tagflow", "free-1", "ok", 4_000_000.2)).toEqual({
      provider: "tagflow",
      model: "free-1",
      outcome: "ok",
      ms: 3_600_000,
    });
    expect(modelOutcomeItem("tagflow", "free-1", "network", -3)).toMatchObject({ ms: 0 });
    expect(modelOutcomeItem("Tag Flow", "free-1", "ok", 1)).toBeNull();
    expect(modelOutcomeItem("tagflow", "", "ok", 1)).toBeNull();
    expect(modelOutcomeItem("tagflow", "a\nb", "ok", 1)).toBeNull();
    expect(modelOutcomeItem("tagflow", undefined, "ok", 1)).toBeNull();
  });

  it("keeps only https buttons and hands the window labels, not links", () => {
    const [valid] = parseNotices([
      {
        noticeId: "n1",
        severity: "warning",
        title: "Outage",
        body: "Free models are down.",
        buttons: [
          { label: "Status", url: "https://adcode.bluethenics.com/status" },
          { label: "Bad", url: "http://example.com" },
        ],
      },
    ]);
    expect(valid?.notice.buttons).toEqual(["Status"]);
    expect(valid?.links).toEqual(["https://adcode.bluethenics.com/status"]);
  });

  it("announces only news this build already has", () => {
    const releases = [
      { version: "2.9.0", title: "Old", announce: true },
      { version: "3.0.0", title: "Three", announce: true },
      { version: "3.1.0", title: "Not installed yet", announce: true },
      { version: "3.0.1", title: "Quiet", announce: false },
    ];
    expect(pickAnnouncement(releases, "3.0.1", new Set(["2.9.0"]))?.version).toBe("3.0.0");
    expect(pickAnnouncement(releases, "3.0.1", new Set(["3.0.0"]))).toBeNull();
  });

  it("still shows an upgrader the note for the version they just installed", () => {
    const releases = [
      { version: "3.0.0", title: "Three", announce: true },
      { version: "3.1.0", title: "Three one", announce: true },
    ];
    const seen = new Set(releaseVersions(releases, "3.1.0"));
    expect(pickAnnouncement(releases, "3.1.0", seen)?.version).toBe("3.1.0");
  });
});
