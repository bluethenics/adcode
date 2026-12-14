// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers, effecttsgo/global-date -- Plain Electron main-process code, deliberately outside Effect (see AdcodeHost.ts).
// Main process only: the renderer cannot reach the service. Failures stay quiet; an
// undelivered row waits on disk for the next flush. Validity rules: `@adcode/ads/engagement`.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { powerMonitor, shell } from "electron";
import {
  activityBody,
  appUsageReport,
  buildReport,
  parseNotices,
  pickAnnouncement,
  releaseVersions,
  sessionStart,
  signedIn,
  utcDay,
  APP_USAGE_LIMITS,
  RENDERER_EVENTS,
  RETENTION_BATCH,
  type ActivityDay,
  type AdcodeAnnouncement,
  type AdcodeNotice,
  type ReportOutcome,
  type RetentionEvent,
  type RetentionEventName,
} from "@adcode/ads/engagement";
import type { AdcodeEvent, AdcodeInsightSettings } from "@adcode/ads/bridge";

type Call = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<{ status: number; json: unknown } | null>;

export interface EngagementDeps {
  /** `<userData>/adcode`; the state file lives in its `engagement` folder. */
  readonly dir: string;
  readonly call: Call;
  readonly fetchPublic: (path: string) => Promise<unknown>;
  readonly emit: (event: AdcodeEvent) => void;
  readonly appVersion: string;
  readonly platform: string;
  /** Whether a window is focused and visible right now. */
  readonly focused: () => boolean;
  /** `<stateDir>/agent-actions`, where the ADCode server counts computer and browser tool calls per day. */
  readonly agentActionsDir?: string;
}

interface State {
  activity: Record<string, ActivityDay>;
  events: RetentionEvent[];
  helpImprove: boolean;
  dismissedNotices: string[];
  /** Null until the first release poll, which writes off everything already published. */
  seenReleases: string[] | null;
  /** Per day, how many of each renderer event were kept, so a busy day cannot flood the queue. */
  eventCounts: Record<string, number>;
  eventCountsDay: string;
}

const SAMPLE_MS = 60_000;
const IDLE_LIMIT_S = 300;
const FIRST_FLUSH_MS = 30_000;
const FLUSH_MS = 5 * 60_000;
const NOTICE_FIRST_MS = 20_000;
const NOTICE_EVERY_MS = 30 * 60_000;
const RELEASE_FIRST_MS = 45_000;
const RELEASE_EVERY_MS = 6 * 60 * 60_000;
const KEEP_DAYS = 7;
const MAX_QUEUED_EVENTS = 500;
const REPORT_GAP_MS = 30_000;
/** The server saves its counts every 30 s, so a quarter hour past midnight UTC a day is final. */
const DAY_SETTLED_MS = 15 * 60_000;
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;
/** Funnel steps count once a day; failures are worth more, but not without bound. */
const DAILY_EVENT_CAP: Partial<Record<RetentionEventName, number>> = {
  turn_failed: 20,
  turn_cancelled: 20,
};

const fresh = (): State => ({
  activity: {},
  events: [],
  helpImprove: true,
  dismissedNotices: [],
  seenReleases: null,
  eventCounts: {},
  eventCountsDay: "",
});

export function createEngagement(deps: EngagementDeps) {
  const folder = NodePath.join(deps.dir, "engagement");
  const file = NodePath.join(folder, "state.json");
  let state = fresh();
  let newInstall = false;
  const timers: ReturnType<typeof setInterval>[] = [];
  const noticeLinks = new Map<string, readonly string[]>();
  let notices: readonly AdcodeNotice[] = [];
  let announcement: AdcodeAnnouncement | null = null;
  let flushing = false;
  let lastReportAt = Number.NEGATIVE_INFINITY;

  function load(): void {
    try {
      const parsed = JSON.parse(NodeFS.readFileSync(file, "utf8")) as Partial<State>;
      state = { ...fresh(), ...parsed };
    } catch {
      // A missing or broken file is a fresh start. The ads folder tells a new install from an
      // existing one, so updating to this build does not count every user as a first launch.
      newInstall = !NodeFS.existsSync(NodePath.join(deps.dir, "ads"));
    }
  }

  function save(): void {
    try {
      NodeFS.mkdirSync(folder, { recursive: true });
      NodeFS.writeFileSync(file, JSON.stringify(state));
    } catch {
      // Lost counts are a smaller problem than a crash.
    }
  }

  function bumpDay(at: number, change: Partial<ActivityDay>): void {
    const day = utcDay(at);
    const current = state.activity[day] ?? { activeMs: 0, sessions: 0 };
    state.activity[day] = {
      activeMs: current.activeMs + (change.activeMs ?? 0),
      sessions: current.sessions + (change.sessions ?? 0),
    };
  }

  function record(event: RetentionEvent): void {
    if (!state.helpImprove) return;
    state.events.push(event);
    if (state.events.length > MAX_QUEUED_EVENTS)
      state.events.splice(0, state.events.length - MAX_QUEUED_EVENTS);
  }

  /** Once per day per name, or up to the name's own cap. */
  function recordCapped(name: RetentionEventName, at: number, code?: string): void {
    const day = utcDay(at);
    if (state.eventCountsDay !== day) {
      state.eventCountsDay = day;
      state.eventCounts = {};
    }
    const kept = state.eventCounts[name] ?? 0;
    if (kept >= (DAILY_EVENT_CAP[name] ?? 1)) return;
    state.eventCounts[name] = kept + 1;
    record(code === undefined ? { name, at } : { name, at, code });
  }

  function sample(): void {
    if (!deps.focused()) return;
    let idle = 0;
    try {
      idle = powerMonitor.getSystemIdleTime();
    } catch {
      // Unknown idle time counts as active; a focused window is the stronger signal.
    }
    if (idle >= IDLE_LIMIT_S) return;
    const now = Date.now();
    bumpDay(now, { activeMs: SAMPLE_MS });
    recordCapped("day_active", now);
    save();
  }

  async function flush(): Promise<void> {
    if (flushing) return;
    flushing = true;
    try {
      const oldest = utcDay(Date.now() - KEEP_DAYS * 86_400_000);
      for (const day of Object.keys(state.activity).sort()) {
        const value = state.activity[day];
        if (value === undefined) continue;
        if (day < oldest || (value.activeMs === 0 && value.sessions === 0)) {
          delete state.activity[day];
          continue;
        }
        const answer = await deps.call("POST", "/activity", activityBody(day, value));
        if (
          answer === null ||
          answer.status >= 500 ||
          answer.status === 429 ||
          answer.status === 401
        )
          break;
        // Delivered, or refused for good: either way this much is settled. Anything counted while
        // the request was out stays for the next flush, because the service adds rows up.
        const now = state.activity[day] ?? value;
        const left = {
          activeMs: Math.max(0, now.activeMs - value.activeMs),
          sessions: Math.max(0, now.sessions - value.sessions),
        };
        if (left.activeMs === 0 && left.sessions === 0) delete state.activity[day];
        else state.activity[day] = left;
      }
      while (state.events.length > 0) {
        const batch = state.events.slice(0, RETENTION_BATCH);
        const answer = await deps.call("POST", "/milestones", { events: batch });
        if (
          answer === null ||
          answer.status >= 500 ||
          answer.status === 429 ||
          answer.status === 401
        )
          break;
        state.events.splice(0, batch.length);
      }
      await sendAgentActions();
    } finally {
      flushing = false;
      save();
    }
  }

  /**
   * Each finished day of agent tool counts goes out once, as app-usage, and its file is removed.
   * The service adds a day up, so a day must never be sent twice.
   */
  async function sendAgentActions(): Promise<void> {
    const dir = deps.agentActionsDir;
    if (dir === undefined) return;
    let files: string[];
    try {
      files = NodeFS.readdirSync(dir);
    } catch {
      return;
    }
    const now = Date.now();
    const settled = utcDay(now - DAY_SETTLED_MS);
    const oldest = utcDay(now - APP_USAGE_LIMITS.daysBack * 86_400_000);
    for (const name of files.sort()) {
      const day = DAY_FILE.exec(name)?.[1];
      if (day === undefined || day >= settled) continue;
      const file = NodePath.join(dir, name);
      let report: ReturnType<typeof appUsageReport> = null;
      if (state.helpImprove && day >= oldest) {
        try {
          report = appUsageReport(day, JSON.parse(NodeFS.readFileSync(file, "utf8")));
        } catch {
          report = null;
        }
      }
      if (report !== null) {
        const answer = await deps.call("POST", "/app-usage", report);
        // Signed out, offline or a service problem: the day waits for the next flush.
        if (answer === null || answer.status >= 500 || answer.status === 401) break;
      }
      // Delivered, refused for good, too old or not to be shared: either way the day is settled.
      try {
        NodeFS.rmSync(file, { force: true });
      } catch {
        // The next flush tries again; a day the service already has comes back as a 429.
      }
    }
  }

  async function pollNotices(): Promise<void> {
    const answer = await deps.call("GET", "/notices");
    if (answer === null || answer.status !== 200) return;
    const valid = parseNotices((answer.json as { notices?: unknown } | null)?.notices);
    const dismissed = new Set(state.dismissedNotices);
    const shown = valid.filter((one) => !dismissed.has(one.notice.noticeId));
    noticeLinks.clear();
    for (const { notice, links } of shown) noticeLinks.set(notice.noticeId, links);
    notices = shown.map((one) => one.notice);
    deps.emit({ type: "notices", payload: notices });
  }

  async function pollReleases(): Promise<void> {
    const json = await deps.fetchPublic("/releases");
    const list = (json as { releases?: unknown } | null)?.releases;
    if (!Array.isArray(list)) return;
    if (state.seenReleases === null) {
      // First run on this machine: what was published before it arrived is not news.
      state.seenReleases = releaseVersions(list);
      save();
      return;
    }
    announcement = pickAnnouncement(list, deps.appVersion, new Set(state.seenReleases));
    deps.emit({ type: "announcement", payload: announcement });
  }

  function every(first: number, period: number, run: () => Promise<void>): void {
    const safe = () => void run().catch(() => undefined);
    const once = setTimeout(safe, first);
    once.unref();
    const repeat = setInterval(safe, period);
    repeat.unref();
    timers.push(once, repeat);
  }

  async function report(draft: unknown): Promise<ReportOutcome> {
    const payload = buildReport(draft, deps.appVersion, deps.platform);
    if ("error" in payload) return { ok: false, message: payload.error };
    if (Date.now() - lastReportAt < REPORT_GAP_MS)
      return {
        ok: false,
        message: "Your last report just went out. Wait a few seconds before sending another.",
      };
    const answer = await deps.call("POST", "/reports", payload);
    if (answer === null)
      return { ok: false, message: "Couldn't reach ADCode. Check your connection and try again." };
    const reportId = (answer.json as { reportId?: unknown } | null)?.reportId;
    if (answer.status === 200 && typeof reportId === "string") {
      lastReportAt = Date.now();
      return { ok: true, reportId };
    }
    if (answer.status === 429)
      return {
        ok: false,
        message:
          "That's a lot of reports today. Try again tomorrow, or email adcode.support@gmail.com.",
      };
    return { ok: false, message: "ADCode couldn't take this report. Try again in a moment." };
  }

  return {
    start(): void {
      load();
      const now = Date.now();
      if (newInstall) record({ name: "first_launch", at: now });
      record(sessionStart(deps.appVersion, now));
      bumpDay(now, { sessions: 1 });
      save();
      const sampler = setInterval(sample, SAMPLE_MS);
      sampler.unref();
      timers.push(sampler);
      every(FIRST_FLUSH_MS, FLUSH_MS, flush);
      every(NOTICE_FIRST_MS, NOTICE_EVERY_MS, pollNotices);
      every(RELEASE_FIRST_MS, RELEASE_EVERY_MS, pollReleases);
    },
    stop(): void {
      // Before `start` there is no loaded state, and saving the defaults would erase it.
      if (timers.length === 0) return;
      for (const timer of timers) clearTimeout(timer);
      timers.length = 0;
      record({ name: "session_end", at: Date.now(), code: "quit" });
      // Written synchronously: the app exits before a request could finish, and the next launch
      // sends what is on disk.
      save();
    },
    report,
    signedIn(method: string): void {
      record(signedIn(method, Date.now()));
      save();
    },
    rendererEvent(name: unknown): void {
      if (typeof name !== "string" || !RENDERER_EVENTS.has(name)) return;
      recordCapped(name as RetentionEventName, Date.now());
      save();
    },
    current: () => ({ notices, announcement }),
    dismissNotice(noticeId: unknown): void {
      if (typeof noticeId !== "string") return;
      state.dismissedNotices = [
        ...state.dismissedNotices.filter((id) => id !== noticeId),
        noticeId,
      ].slice(-200);
      notices = notices.filter((one) => one.noticeId !== noticeId);
      save();
      deps.emit({ type: "notices", payload: notices });
    },
    async openNotice(noticeId: unknown, button: unknown): Promise<boolean> {
      if (typeof noticeId !== "string" || typeof button !== "number") return false;
      const url = noticeLinks.get(noticeId)?.[button];
      if (url === undefined) return false;
      await shell.openExternal(url);
      return true;
    },
    dismissAnnouncement(version: unknown): void {
      if (typeof version !== "string") return;
      state.seenReleases = [...new Set([...(state.seenReleases ?? []), version])].slice(-200);
      if (announcement?.version === version) announcement = null;
      save();
      deps.emit({ type: "announcement", payload: announcement });
    },
    settings: (): AdcodeInsightSettings => ({ helpImprove: state.helpImprove }),
    configure(patch: unknown): AdcodeInsightSettings {
      const value = (patch as { helpImprove?: unknown } | null)?.helpImprove;
      if (typeof value === "boolean") {
        state.helpImprove = value;
        // Off means nothing more leaves, including what was waiting.
        if (!value) state.events = [];
        save();
      }
      return { helpImprove: state.helpImprove };
    },
  };
}

export type Engagement = ReturnType<typeof createEngagement>;
