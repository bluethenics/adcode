// oxlint-disable effecttsgo/node-builtin-import -- The sender keeps its state in real files.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { modelOutcomeItem } from "@adcode/ads/engagement";

import { createEngagement, type Engagement, type EngagementDeps } from "./engagement.ts";

// When a moment happened; the daily caps count by the day the sender noticed it.
const AT = Date.UTC(2026, 11, 14, 12);

interface Sent {
  readonly path: string;
  readonly body: unknown;
}

describe("ADCode engagement sender", () => {
  let dir: string;
  let sent: Sent[];
  let status: number;
  let started: Engagement[];

  beforeEach(() => {
    dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-engagement-"));
    sent = [];
    status = 200;
    started = [];
  });

  afterEach(() => {
    for (const engagement of started) engagement.stop();
    vi.useRealTimers();
    NodeFS.rmSync(dir, { recursive: true, force: true });
  });

  const serverEventsDir = () => NodePath.join(dir, "retention-events");

  const make = (overrides: Partial<EngagementDeps> = {}) =>
    createEngagement({
      dir,
      call: async (_method, path, body) => {
        sent.push({ path, body });
        return { status, json: {} };
      },
      fetchPublic: async () => null,
      emit: () => undefined,
      appVersion: "3.1.0",
      platform: "win32",
      focused: () => false,
      idleSeconds: () => 0,
      openExternal: async () => undefined,
      serverEventsDir: serverEventsDir(),
      ...overrides,
    });

  const start = (engagement: Engagement) => {
    engagement.start();
    started.push(engagement);
    return engagement;
  };

  const leaveServerBatch = (name: string, items: unknown[]) => {
    NodeFS.mkdirSync(serverEventsDir(), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(serverEventsDir(), name), JSON.stringify(items));
  };

  const events = () =>
    sent
      .filter((one) => one.path === "/milestones")
      .flatMap((one) => (one.body as { events: { name: string; code?: string }[] }).events)
      .map((event) => (event.code === undefined ? event.name : `${event.name}:${event.code}`));

  const sentEvents = () =>
    sent.flatMap((one) =>
      one.path === "/milestones" ? (one.body as { events: unknown[] }).events : [],
    );

  const outcomes = () =>
    sent
      .filter((one) => one.path === "/model-outcomes")
      .map((one) => (one.body as { outcomes: unknown[] }).outcomes.length);

  const count = (list: string[], value: string) => list.filter((one) => one === value).length;

  const activity = () => sent.filter((item) => item.path === "/activity").map((item) => item.body);

  it("counts short focused intervals once, including a UTC day boundary and a clean quit", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 23, 59, 52) });
    let focused = true;
    const app = start(make({ focused: () => focused }));
    await vi.advanceTimersByTimeAsync(5_000);
    focused = false;
    app.windowFocus(false);
    await vi.advanceTimersByTimeAsync(2_000);
    focused = true;
    app.windowFocus(true);
    await vi.advanceTimersByTimeAsync(5_000);
    await app.flush();
    await app.flush();
    expect(activity()).toMatchObject([
      { day: "2026-12-14", activeMs: 6_000, sessions: 1 },
      { day: "2026-12-15", activeMs: 4_000, sessions: 0 },
    ]);
    await vi.advanceTimersByTimeAsync(3_000);
    started.pop()?.stop();
    await start(make()).flush();
    expect(activity().at(-1)).toMatchObject({ day: "2026-12-15", activeMs: 3_000, sessions: 1 });
  });

  it("excludes idle time, sleep gaps and time before sharing was enabled", async () => {
    vi.useFakeTimers({ now: AT });
    let idle = 0;
    const app = start(make({ focused: () => true, idleSeconds: () => idle }));
    await vi.advanceTimersByTimeAsync(5_000);
    app.configure({ helpImprove: false });
    await vi.advanceTimersByTimeAsync(5_000);
    app.configure({ helpImprove: true });
    await vi.advanceTimersByTimeAsync(4_000);
    idle = 302;
    await app.flush();
    idle = 0;
    vi.setSystemTime(AT + 3_600_000);
    await app.flush();
    await vi.advanceTimersByTimeAsync(1_000);
    await app.flush();
    expect(activity()).toMatchObject([{ activeMs: 2_000 }, { activeMs: 1_000 }]);
    expect(count(events(), "day_active")).toBe(1);
  });

  it("keeps warnings available during the first run and delays other cards across a restart", async () => {
    vi.useFakeTimers({ now: AT });
    const deps: Partial<EngagementDeps> = {
      call: async () => ({
        status: 200,
        json: {
          notices: [
            { noticeId: "info", title: "Welcome", body: "Try a project.", severity: "info" },
            {
              noticeId: "warning",
              title: "Outage",
              body: "Please retry later.",
              severity: "warning",
            },
          ],
        },
      }),
      fetchPublic: async () => ({ releases: [{ version: "3.1.0", title: "New", announce: true }] }),
    };
    const fresh = start(make(deps));
    expect(fresh.holdAds()).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fresh.current().notices.map((notice) => notice.noticeId)).toEqual(["warning"]);
    expect(fresh.current().announcement).toBeNull();
    fresh.dismissNotice("warning");
    started.pop()?.stop();
    const resumed = start(make(deps));
    expect(resumed.holdAds()).toBe(true);
    resumed.rendererEvent("ai_turn_ok");
    expect(resumed.holdAds()).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(resumed.current()).toEqual({ notices: [], announcement: null });
    await vi.advanceTimersByTimeAsync(29 * 60_000);
    expect(resumed.current().notices.map((notice) => notice.noticeId)).toEqual(["info"]);
    expect(resumed.current().announcement?.version).toBe("3.1.0");
  });

  it("defers a normal release until a pause in typing, but labels urgent notes immediately", async () => {
    vi.useFakeTimers({ now: AT });
    NodeFS.mkdirSync(NodePath.join(dir, "ads"));
    let idle = 0;
    const deps = {
      focused: () => true,
      idleSeconds: () => idle,
      fetchPublic: async () => ({ releases: [{ version: "3.1.0", title: "New", announce: true }] }),
    };
    const normal = start(make(deps));
    await vi.advanceTimersByTimeAsync(46_000);
    expect(normal.current().announcement).toBeNull();
    idle = 7;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(normal.current().announcement?.version).toBe("3.1.0");
    started.pop()?.stop();
    idle = 0;
    const important = start(
      make({
        ...deps,
        fetchPublic: async () => ({
          releases: [{ version: "3.1.0", title: "Important", announce: true, critical: true }],
        }),
      }),
    );
    await vi.advanceTimersByTimeAsync(46_000);
    expect(important.current().announcement?.critical).toBe(true);
  });

  it("keeps a Store or portable reminder separate from the notes after upgrading", async () => {
    vi.useFakeTimers({ now: AT });
    NodeFS.mkdirSync(NodePath.join(dir, "ads"));
    const fetchPublic = async () => ({
      releases: [
        { version: "3.4.0", publishedAt: null },
        { version: "3.3.0-beta", publishedAt: AT },
        { version: "3.2.0", publishedAt: AT, title: "New", announce: true },
        { version: "3.1.1", publishedAt: AT },
      ],
    });
    const store = start(make({ fetchPublic, externalUpdates: () => "store" }));
    await vi.advanceTimersByTimeAsync(46_000);
    expect(store.current().announcement).toMatchObject({ version: "3.2.0", updateVia: "store" });
    store.dismissAnnouncement("3.2.0");
    started.pop()?.stop();
    const resumed = start(make({ fetchPublic, externalUpdates: () => "store" }));
    await vi.advanceTimersByTimeAsync(46_000);
    expect(resumed.current().announcement).toBeNull();
    started.pop()?.stop();
    const upgraded = start(
      make({ appVersion: "3.2.0", fetchPublic, externalUpdates: () => "store" }),
    );
    await vi.advanceTimersByTimeAsync(46_000);
    expect(upgraded.current().announcement).toEqual({
      version: "3.2.0",
      title: "New",
      highlights: [],
    });
  });

  it("respects a temporary system restriction without replacing the saved preference", async () => {
    const blocked = start(make({ usageAllowed: false }));
    expect(blocked.configure({ helpImprove: true })).toEqual({ helpImprove: false, locked: true });
    blocked.rendererEvent("ai_message");
    blocked.modelOutcome(modelOutcomeItem("tagflow", "free-1", "ok", 900));
    leaveServerBatch("1765000000000-1.json", [{ name: "edit_applied", at: AT, code: "automatic" }]);
    await blocked.flush();
    expect(sent).toEqual([]);
    expect(NodeFS.readdirSync(serverEventsDir())).toEqual([]);
    started.pop()?.stop();
    const normal = start(make());
    expect(normal.settings()).toEqual({ helpImprove: true });
    await normal.flush();
    expect(events()).toEqual(["session_start:3.1.0"]);
    expect(outcomes()).toEqual([]);
  });

  it("does not restore sharing by default after a damaged settings write", async () => {
    NodeFS.mkdirSync(NodePath.join(dir, "engagement"));
    NodeFS.writeFileSync(NodePath.join(dir, "engagement", "state.json"), '{"helpImprove":false,');
    const engagement = start(make());
    engagement.rendererEvent("ai_message");
    await engagement.flush();
    expect(engagement.settings().helpImprove).toBe(false);
    expect(sent).toEqual([]);
  });

  it("sends nothing new once Help improve is off, and drops what was waiting", async () => {
    const engagement = start(make());
    engagement.retention("crash", "main_exception");
    engagement.modelOutcome(modelOutcomeItem("tagflow", "free-1", "ok", 900));
    engagement.configure({ helpImprove: false });

    engagement.retention("update_failed", "check");
    engagement.rendererEvent("ai_message");
    engagement.signedIn("google");
    engagement.modelOutcome(modelOutcomeItem("tagflow", "free-1", "server", 300));
    leaveServerBatch("1765000000000-1.json", [{ name: "edit_applied", at: AT, code: "automatic" }]);
    await engagement.flush();

    expect(sent).toEqual([]);
    expect(NodeFS.readdirSync(serverEventsDir())).toEqual([]);

    leaveServerBatch("1765000000000-2.json", [{ name: "cli_failed", at: AT }]);
    engagement.configure({ helpImprove: true });
    engagement.retention("preview_opened");
    await engagement.flush();
    expect(events()).toEqual(["preview_opened"]);
  });

  it("keeps a saved opt-out when a moment arrives before the state is read", async () => {
    start(make()).configure({ helpImprove: false });
    started.pop()?.stop();

    const next = make();
    next.retention("renderer_gone", "crashed");
    next.signedIn("password");
    start(next);
    await next.flush();

    expect(next.settings()).toEqual({ helpImprove: false });
    expect(sent).toEqual([]);
  });

  it("holds funnel steps to one a day and friction to 20 per name and code", async () => {
    const engagement = start(make());
    for (let i = 0; i < 3; i++) engagement.rendererEvent("ai_message");
    for (let i = 0; i < 25; i++) engagement.retention("update_failed", "check");
    for (let i = 0; i < 2; i++) engagement.retention("update_failed", "download");
    engagement.retention("preview_opened");
    engagement.retention("preview_opened");
    const at = AT;
    leaveServerBatch("1765000000000-1.json", [
      { name: "edit_applied", at, code: "automatic" },
      { name: "edit_applied", at, code: "automatic" },
      { name: "slow_first_answer", at, ms: 31_000.4 },
      { name: "cli_failed", at, code: "claude.failed" },
      { name: "cli_failed", at, code: "made.up" },
      { name: "signed_in", at, code: "google" },
      { name: "crash", at, code: "main_exception" },
    ]);
    leaveServerBatch("1765000000000-2.json", [{ name: "limit_reached", at }]);
    await engagement.flush();

    const list = events();
    expect(count(list, "ai_message")).toBe(1);
    expect(count(list, "update_failed:check")).toBe(20);
    expect(count(list, "update_failed:download")).toBe(2);
    expect(count(list, "preview_opened")).toBe(1);
    expect(count(list, "edit_applied:automatic")).toBe(1);
    expect(count(list, "cli_failed:claude.failed")).toBe(1);
    // An unknown code is dropped rather than letting the service refuse the whole batch.
    expect(count(list, "cli_failed")).toBe(1);
    expect(count(list, "limit_reached")).toBe(1);
    expect(count(list, "signed_in:google")).toBe(0);
    expect(count(list, "crash:main_exception")).toBe(0);
    expect(sentEvents()).toContainEqual({ name: "slow_first_answer", at, ms: 31_000 });
    expect(NodeFS.readdirSync(serverEventsDir())).toEqual([]);
  });

  it("learns an unclean end from a launch that never stopped", async () => {
    const startedAt = AT - 3_600_000;
    NodeFS.mkdirSync(NodePath.join(dir, "engagement"), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(dir, "engagement", "state.json"),
      JSON.stringify({
        helpImprove: true,
        session: { startedAt, beatAt: startedAt + 600_000, ended: false },
      }),
    );
    const engagement = start(make());
    await engagement.flush();

    expect(sentEvents()).toContainEqual({
      name: "session_end",
      at: startedAt + 600_000,
      code: "unclean",
      ms: 600_000,
    });
  });

  it("sends model outcomes 50 at a time and keeps them when the service is away", async () => {
    const engagement = start(make());
    for (let i = 0; i < 120; i++)
      engagement.modelOutcome(modelOutcomeItem("tagflow", "free-1", "ok", i));
    status = 503;
    await engagement.flush();
    expect(outcomes()).toEqual([50]);

    status = 200;
    sent = [];
    await engagement.flush();
    expect(outcomes()).toEqual([50, 50, 20]);
  });
});
