// oxlint-disable effecttsgo/node-builtin-import -- The sender keeps its state in real files.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { modelOutcomeItem } from "@adcode/ads/engagement";

import { createEngagement, type Engagement } from "./engagement.ts";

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
    NodeFS.rmSync(dir, { recursive: true, force: true });
  });

  const serverEventsDir = () => NodePath.join(dir, "retention-events");

  const make = () =>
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

    expect(events()).toEqual([]);
    expect(outcomes()).toEqual([]);
    expect(NodeFS.readdirSync(serverEventsDir())).toEqual([]);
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
    expect(events()).toEqual([]);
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
      JSON.stringify({ session: { startedAt, beatAt: startedAt + 600_000, ended: false } }),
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
