import { describe, expect, it } from "vite-plus/test";

import {
  activityBody,
  buildReport,
  parseNotices,
  pickAnnouncement,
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
});
