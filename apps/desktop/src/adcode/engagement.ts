// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers, effecttsgo/global-date -- Plain Electron main-process code, deliberately outside Effect (see AdcodeHost.ts).
// Main process only: the renderer cannot reach the service. Failures stay quiet; an
// undelivered row waits on disk for the next flush. Validity rules: `@adcode/ads/engagement`.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import {
  activityBody,
  appUsageReport,
  buildReport,
  dailyCap,
  parseNotices,
  pickAnnouncement,
  releaseVersions,
  retentionEvent,
  sessionStart,
  signedIn,
  utcDay,
  APP_USAGE_LIMITS,
  MODEL_OUTCOME_BATCH,
  RENDERER_EVENTS,
  RETENTION_BATCH,
  SERVER_EVENTS,
  type ActivityDay,
  type AdcodeAnnouncement,
  type AdcodeNotice,
  type ModelOutcomeItem,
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
  /** Seconds since the last keyboard or mouse input anywhere on the machine. */
  readonly idleSeconds: () => number;
  readonly openExternal: (url: string) => Promise<void>;
  /** `<stateDir>/agent-actions`, where the ADCode server counts computer and browser tool calls per day. */
  readonly agentActionsDir?: string;
  /** `<stateDir>/retention-events`, where the ADCode server leaves the retention events it saw. */
  readonly serverEventsDir?: string;
}

interface Session {
  readonly startedAt: number;
  beatAt: number;
  ended: boolean;
}

interface State {
  activity: Record<string, ActivityDay>;
  events: RetentionEvent[];
  outcomes: ModelOutcomeItem[];
  helpImprove: boolean;
  dismissedNotices: string[];
  /** Null until the first release poll, which writes off everything already published. */
  seenReleases: string[] | null;
  /** Per day, how many of each name and code were kept, so a busy day cannot flood the queue. */
  eventCounts: Record<string, number>;
  eventCountsDay: string;
  /** This launch, kept on disk: one never marked ended is learnt as unclean at the next launch. */
  session: Session | null;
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
const MAX_QUEUED_OUTCOMES = 200;
const MAX_EARLY = 50;
const MAX_SERVER_FILES = 200;
const HEARTBEAT_MS = 5 * 60_000;
const REPORT_GAP_MS = 30_000;
/** The server saves its counts every 30 s, so a quarter hour past midnight UTC a day is final. */
const DAY_SETTLED_MS = 15 * 60_000;
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;
/** The server's own batch names (RetentionEvents.ts); nothing else in the folder is read. */
const BATCH_FILE = /^\d{13}-\d{1,6}\.json$/;

const fresh = (): State => ({
  activity: {},
  events: [],
  outcomes: [],
  helpImprove: true,
  dismissedNotices: [],
  seenReleases: null,
  eventCounts: {},
  eventCountsDay: "",
  session: null,
});

/** Signed out, offline or a service problem: what was sent waits for the next flush. */
const retryLater = (answer: { status: number } | null): boolean =>
  answer === null || answer.status >= 500 || answer.status === 429 || answer.status === 401;

export function createEngagement(deps: EngagementDeps) {
  const folder = NodePath.join(deps.dir, "engagement");
  const file = NodePath.join(folder, "state.json");
  let state = fresh();
  let newInstall = false;
  // Until the file is read, a save would write the defaults over a saved opt-out.
  let loaded = false;
  const early: Array<() => void> = [];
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

  /** Up to `dailyCap` of each name and code per UTC day, counted on the day it was noticed. */
  function recordCapped(name: unknown, at: number, code?: unknown, ms?: unknown): void {
    const event = retentionEvent(name, at, code, ms);
    if (event === null || !state.helpImprove) return;
    const day = utcDay(Date.now());
    if (state.eventCountsDay !== day) {
      state.eventCountsDay = day;
      state.eventCounts = {};
    }
    const key = `${event.name}:${event.code ?? ""}`;
    const kept = state.eventCounts[key] ?? 0;
    if (kept >= dailyCap(event.name)) return;
    state.eventCounts[key] = kept + 1;
    record(event);
  }

  /** Runs now once the state is loaded, or right after loading; a few early moments at most. */
  function whenLoaded(run: () => void): void {
    if (loaded) run();
    else if (early.length < MAX_EARLY) early.push(run);
  }

  function beat(): void {
    if (state.session === null) return;
    state.session.beatAt = Date.now();
    save();
  }

  function sample(): void {
    if (!deps.focused()) return;
    let idle = 0;
    try {
      idle = deps.idleSeconds();
    } catch {
      // Unknown idle time counts as active; a focused window is the stronger signal.
    }
    if (idle >= IDLE_LIMIT_S) return;
    const now = Date.now();
    bumpDay(now, { activeMs: SAMPLE_MS });
    recordCapped("day_active", now);
    save();
  }

  /**
   * Takes in what the local server left, one whole file at a time: the server never rewrites a
   * file, so reading and deleting cannot race it. Off means the files are deleted unread.
   */
  function drainServerEvents(): void {
    const dir = deps.serverEventsDir;
    if (dir === undefined) return;
    let files: string[];
    try {
      files = NodeFS.readdirSync(dir)
        .filter((name) => BATCH_FILE.test(name))
        .sort()
        .slice(0, MAX_SERVER_FILES);
    } catch {
      return;
    }
    for (const name of files) {
      const file = NodePath.join(dir, name);
      if (state.helpImprove) {
        let raw: unknown = null;
        try {
          raw = JSON.parse(NodeFS.readFileSync(file, "utf8"));
        } catch {
          raw = null;
        }
        for (const item of Array.isArray(raw) ? raw : []) {
          if (typeof item !== "object" || item === null) continue;
          const { name: eventName, at, code, ms } = item as Record<string, unknown>;
          if (typeof eventName !== "string" || !SERVER_EVENTS.has(eventName)) continue;
          if (typeof at !== "number") continue;
          recordCapped(eventName, at, code, ms);
        }
      }
      try {
        NodeFS.rmSync(file, { force: true });
      } catch {
        // Read again next flush; a repeat is held to the same daily caps.
      }
    }
  }

  async function flush(): Promise<void> {
    if (flushing || !loaded) return;
    flushing = true;
    try {
      drainServerEvents();
      const oldest = utcDay(Date.now() - KEEP_DAYS * 86_400_000);
      for (const day of Object.keys(state.activity).sort()) {
        const value = state.activity[day];
        if (value === undefined) continue;
        if (day < oldest || (value.activeMs === 0 && value.sessions === 0)) {
          delete state.activity[day];
          continue;
        }
        const answer = await deps.call("POST", "/activity", activityBody(day, value));
        if (retryLater(answer)) break;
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
        if (retryLater(answer)) break;
        state.events.splice(0, batch.length);
      }
      while (state.outcomes.length > 0) {
        const batch = state.outcomes.slice(0, MODEL_OUTCOME_BATCH);
        const answer = await deps.call("POST", "/model-outcomes", { outcomes: batch });
        if (retryLater(answer)) break;
        state.outcomes.splice(0, batch.length);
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
      // First run: older notes are not news, but the note for the version just installed is.
      state.seenReleases = releaseVersions(list, deps.appVersion);
      save();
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
      loaded = true;
      const now = Date.now();
      const previous = state.session;
      if (previous !== null && !previous.ended) {
        const ms = Math.max(0, previous.beatAt - previous.startedAt);
        const unclean = retentionEvent("session_end", previous.beatAt, "unclean", ms);
        if (unclean !== null) record(unclean);
      }
      state.session = { startedAt: now, beatAt: now, ended: false };
      if (newInstall) record({ name: "first_launch", at: now });
      record(sessionStart(deps.appVersion, now));
      bumpDay(now, { sessions: 1 });
      for (const run of early.splice(0)) run();
      save();
      const sampler = setInterval(sample, SAMPLE_MS);
      sampler.unref();
      const heartbeat = setInterval(beat, HEARTBEAT_MS);
      heartbeat.unref();
      timers.push(sampler, heartbeat);
      every(FIRST_FLUSH_MS, FLUSH_MS, flush);
      every(NOTICE_FIRST_MS, NOTICE_EVERY_MS, pollNotices);
      every(RELEASE_FIRST_MS, RELEASE_EVERY_MS, pollReleases);
    },
    stop(): void {
      // Before `start` there is no loaded state, and saving the defaults would erase it.
      if (timers.length === 0) return;
      for (const timer of timers) clearTimeout(timer);
      timers.length = 0;
      const now = Date.now();
      const ms = state.session === null ? undefined : now - state.session.startedAt;
      const end = retentionEvent("session_end", now, "quit", ms);
      if (end !== null) record(end);
      if (state.session !== null) state.session = { ...state.session, beatAt: now, ended: true };
      // Written synchronously: the app exits before a request could finish, and the next launch
      // sends what is on disk.
      save();
    },
    flush,
    report,
    signedIn(method: string): void {
      whenLoaded(() => {
        record(signedIn(method, Date.now()));
        save();
      });
    },
    rendererEvent(name: unknown): void {
      if (typeof name !== "string" || !RENDERER_EVENTS.has(name)) return;
      whenLoaded(() => {
        recordCapped(name, Date.now());
        save();
      });
    },
    /** A moment the main process saw itself. Saved at once, so a crash right after keeps it. */
    retention(name: RetentionEventName, code?: string, ms?: number): void {
      const at = Date.now();
      whenLoaded(() => {
        recordCapped(name, at, code, ms);
        save();
      });
    },
    /** How one request through the model gateway ended; flushed with everything else. */
    modelOutcome(item: ModelOutcomeItem | null): void {
      if (item === null || !loaded || !state.helpImprove) return;
      state.outcomes.push(item);
      if (state.outcomes.length > MAX_QUEUED_OUTCOMES)
        state.outcomes.splice(0, state.outcomes.length - MAX_QUEUED_OUTCOMES);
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
      await deps.openExternal(url);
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
      if (typeof value === "boolean" && loaded) {
        state.helpImprove = value;
        // Off means nothing more leaves, including what was waiting.
        if (!value) {
          state.events = [];
          state.outcomes = [];
        }
        save();
      }
      return { helpImprove: state.helpImprove };
    },
  };
}

export type Engagement = ReturnType<typeof createEngagement>;
