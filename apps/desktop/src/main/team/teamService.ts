/**
 * Team on GitHub, for one ADCode: what each open project's team looks like, and the moments
 * in a person's work that the team hears about.
 *
 * The person does nothing to keep the team informed. When their agent starts a turn in a
 * team project, their file on the team branch says it is working and on what; as it writes
 * files, which ones; when it finishes, what it did. With Keep in step on, the turn starts on
 * teammates' latest pushed code and ends by pushing its own. Every agent in the team reads
 * the same files before it works (`brief`), and is stopped once before writing a file a
 * teammate's agent is changing (`beforeWrite`), so two agents work together rather than over
 * each other - at the same time, or a day apart.
 *
 * GitHub holds everything. The ADCode doorbell, when it can be reached, only says "someone
 * saved, look now" and who is connected; without it the team is read when the Team page is
 * open and before each turn.
 *
 * Electron-free: git, the clock, settings and the doorbell are passed in, so the tests run
 * the whole thing against real git.
 */
import { createHash, randomBytes } from "node:crypto";
import type { GitExec } from "@adcode/git";
import {
  newTeamPerson,
  pathKey,
  teamBrief,
  teamDoingFrom,
  teamOverlapWarning,
  teamPersonId,
  teamTurnSummary,
  teamView,
  teammateChanging,
  withTeamActivity,
  withTeamLog,
  type TeamActivity,
  type TeamConfig,
  type TeamPerson,
} from "@adcode/collab";
import type { TeamGitHubReadiness } from "../../shared/api.ts";
import type { TeamSnapshot, TeamSyncView } from "../../shared/team.ts";
import { gitTeamBackend, type TeamBackend } from "./teamBackend.ts";
import type { CodeSync } from "./teamCode.ts";
import type { TeamRepo } from "./teamStore.ts";

/** The doorbell's side of one team: ring it after saving; it calls back when others do. */
export interface TeamBellLink {
  ring(): void;
  close(): void;
}

export interface TeamBellOptions {
  /** sha256 of the team's secret: the room every member's ADCode joins. */
  readonly room: string;
  readonly id: string;
  readonly name: string;
  readonly onRing: () => void;
  readonly onHere: (ids: readonly string[]) => void;
  readonly onLive: (live: boolean) => void;
}

export interface TeamServiceDeps {
  readonly exec: GitExec;
  /** Where the git work happens; the git program through `exec` unless given (the web passes GitHub's API). */
  readonly backend?: TeamBackend;
  readonly now: () => number;
  readonly readiness: (root: string) => Promise<TeamGitHubReadiness>;
  /** Settings > Keep my copy in step with my team. */
  readonly keepInStep: () => boolean;
  /** A project's snapshot changed: tell its windows. */
  readonly changed: (root: string) => void;
  readonly bell?: (options: TeamBellOptions) => TeamBellLink;
  readonly log?: (message: string) => void;
  /** Milliseconds between two status saves while an agent works (15 s). */
  readonly saveGapMs?: number;
}

interface Team {
  readonly root: string;
  repo: TeamRepo | null;
  repository: string | null;
  readiness: TeamGitHubReadiness | null;
  me: { readonly id: string; readonly name: string } | null;
  branch: string;
  exists: boolean;
  config: TeamConfig | null;
  /** Everyone's files as GitHub has them. */
  people: readonly TeamPerson[];
  /** This person's file as this computer last wrote it: fresher than GitHub's copy. */
  mine: TeamPerson | null;
  checkedAt: number | null;
  /** When a turn last looked on this computer for a team branch and found none. */
  localCheckAt: number | null;
  error: string | null;
  refreshing: Promise<void> | null;
  readonly cache: Map<string, TeamPerson | null>;
  /** This person's chats working in this project now. */
  readonly activities: Map<string, TeamActivity>;
  readonly requests: Map<string, string>;
  readonly touched: Map<string, Set<string>>;
  readonly warned: Map<string, Set<string>>;
  saveTimer: ReturnType<typeof setTimeout> | null;
  saveDue: number;
  saving: Promise<void>;
  lastSavedAt: number;
  /** A finished turn changed files while another chat was still working: share when it ends. */
  shareWaiting: string | null;
  syncing: boolean;
  /** The Sync running now; a second one waits for it instead of racing it in git. */
  sharing: Promise<CodeSync> | null;
  lastSync: TeamSyncView | null;
  conflict: { readonly files: readonly string[]; readonly branch: string; readonly marked?: boolean } | null;
  bell: TeamBellLink | null;
  live: boolean;
  online: ReadonlySet<string>;
}

/** A team read this recently is fresh enough for a turn's brief. */
const FRESH_MS = 20_000;
/** A repository with no team is checked again after this long. */
const NO_TEAM_RECHECK_MS = 2 * 60_000;
/** The doorbell rings on every save, so with it a team is read at least this often anyway. */
const BELL_FRESH_MS = 5 * 60_000;

function withTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([work, new Promise<T>((resolve) => { setTimeout(() => resolve(fallback), ms).unref?.(); })]);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function plural(count: number, one: string): string {
  return `${String(count)} ${one}${count === 1 ? "" : "s"}`;
}

export function createTeamService(deps: TeamServiceDeps) {
  const teams = new Map<string, Team>();
  const saveGap = deps.saveGapMs ?? 15_000;
  const backend = deps.backend ?? gitTeamBackend(deps.exec);

  function team(root: string): Team {
    let found = teams.get(root);
    if (found === undefined) {
      found = {
        root, repo: null, repository: null, readiness: null, me: null, branch: "", exists: false, config: null,
        people: [], mine: null, checkedAt: null, localCheckAt: null, error: null, refreshing: null, cache: new Map(),
        activities: new Map(), requests: new Map(), touched: new Map(), warned: new Map(),
        saveTimer: null, saveDue: 0, saving: Promise.resolve(), lastSavedAt: 0, shareWaiting: null,
        syncing: false, sharing: null, lastSync: null, conflict: null, bell: null, live: false, online: new Set(),
      };
      teams.set(root, found);
    }
    return found;
  }

  const joined = (one: Team): boolean => one.me !== null && (one.mine !== null || one.people.some((person) => person.id === one.me!.id));

  /** This person's file as it stands: what this computer wrote, else GitHub's copy, else a new one. */
  function base(one: Team): TeamPerson {
    const me = one.me!;
    return one.mine ?? one.people.find((person) => person.id === me.id) ?? newTeamPerson(me.id, me.name, one.branch, deps.now());
  }

  /** Everyone, with this person as they are right now - their chats' work included before it is saved. */
  function everyone(one: Team): TeamPerson[] {
    const others = one.people.filter((person) => person.id !== one.me?.id);
    if (!joined(one)) return others;
    return [...others, withTeamActivity(base(one), [...one.activities.values()], one.branch, deps.now())];
  }

  function view(one: Team) {
    return teamView(everyone(one), one.me?.id ?? null, deps.now(), one.online);
  }

  function ensureBell(one: Team): void {
    if (deps.bell === undefined || one.bell !== null || one.config === null || one.me === null || !joined(one)) return;
    const root = one.root;
    one.bell = deps.bell({
      room: createHash("sha256").update(`adcode-team-bell:${one.config.bell}`).digest("hex"),
      id: one.me.id,
      name: one.me.name,
      onRing: () => { void refresh(root); },
      onHere: (ids) => { team(root).online = new Set(ids); deps.changed(root); },
      onLive: (live) => { team(root).live = live; deps.changed(root); },
    });
  }

  function dropBell(one: Team): void {
    one.bell?.close();
    one.bell = null;
    one.live = false;
    one.online = new Set();
  }

  /** Reads the project's team from GitHub. Concurrent calls share one read. */
  function refresh(root: string): Promise<void> {
    const one = team(root);
    if (one.refreshing !== null) return one.refreshing;
    one.refreshing = (async () => {
      try {
        const readiness = await deps.readiness(root);
        one.readiness = readiness;
        if (readiness.state !== "ready") {
          one.repo = null;
          one.repository = null;
          one.exists = false;
          dropBell(one);
          return;
        }
        if (one.repository !== readiness.repository) { one.mine = null; one.people = []; one.config = null; dropBell(one); }
        one.repository = readiness.repository;
        const repo: TeamRepo = { exec: deps.exec, root, remote: readiness.remote };
        one.repo = repo;
        const [identity, branch] = await Promise.all([backend.identity(repo), backend.branch(repo)]);
        one.me = identity === null ? null : { id: teamPersonId(identity.name, identity.email), name: identity.name };
        one.branch = branch;
        if (one.me === null) return;
        const fetched = await backend.fetchTeam(repo);
        if (fetched.kind === "none") {
          one.exists = false;
          one.people = [];
          one.config = null;
          one.mine = null;
          one.error = null;
          dropBell(one);
        } else {
          const head = fetched.head;
          one.error = fetched.kind === "offline" ? `GitHub could not be reached, so this is the team as last seen. (${fetched.message})` : null;
          if (head !== null) {
            const contents = await backend.readTeam(repo, head, one.cache);
            one.exists = true;
            one.people = contents.people;
            one.config = contents.config;
            // A file GitHub has that this computer did not write is newer (another computer of theirs).
            const theirs = contents.people.find((person) => person.id === one.me!.id);
            if (theirs === undefined && one.mine !== null && fetched.kind === "team" && one.lastSavedAt > 0) one.mine = null;
            else if (theirs !== undefined && one.mine !== null && theirs.at > one.mine.at) one.mine = theirs;
          }
        }
        one.checkedAt = deps.now();
        ensureBell(one);
      } catch (error) {
        one.error = message(error);
        deps.log?.(`Team: ${one.error}`);
      } finally {
        one.refreshing = null;
        deps.changed(root);
      }
    })();
    return one.refreshing;
  }

  function fresh(one: Team): boolean {
    if (one.checkedAt === null) return false;
    const age = deps.now() - one.checkedAt;
    if (!one.exists) return age < NO_TEAM_RECHECK_MS;
    return age < (one.live ? BELL_FRESH_MS : FRESH_MS);
  }

  /* ── Saving this person's file ──────────────────────────────────────── */

  function save(one: Team): Promise<void> {
    if (one.saveTimer !== null) { clearTimeout(one.saveTimer); one.saveTimer = null; }
    one.saving = one.saving.then(async () => {
      if (one.repo === null || one.me === null || !joined(one)) return;
      const now = deps.now();
      const person = withTeamActivity(base(one), [...one.activities.values()], one.branch, now);
      try {
        await backend.saveTeam(one.repo, { person, message: `${one.me.name}: ${person.working ? person.doing || "working" : "idle"}` });
        one.mine = person;
        one.lastSavedAt = now;
        one.error = null;
        one.bell?.ring();
      } catch (error) {
        one.error = message(error);
        deps.log?.(`Team: could not save status: ${one.error}`);
      }
      deps.changed(one.root);
    });
    return one.saving;
  }

  /** Saves soon: now for what teammates must hear at once, else at most every `saveGap`. */
  function saveSoon(one: Team, urgent: boolean): void {
    const due = urgent ? deps.now() : Math.max(deps.now(), one.lastSavedAt + saveGap);
    if (one.saveTimer !== null && one.saveDue <= due) return;
    if (one.saveTimer !== null) clearTimeout(one.saveTimer);
    one.saveDue = due;
    one.saveTimer = setTimeout(() => { void save(one); }, Math.max(0, due - deps.now()));
    one.saveTimer.unref?.();
  }

  function log(one: Team, entry: Parameters<typeof withTeamLog>[1]): void {
    one.mine = withTeamLog(base(one), entry, deps.now());
  }

  /* ── Code ───────────────────────────────────────────────────────────── */

  function share(one: Team, summary: string): Promise<CodeSync> {
    if (one.sharing !== null) return one.sharing;
    const repo = one.repo;
    if (repo === null || one.me === null) return Promise.resolve({ kind: "blocked", message: "Open the team's project first." });
    one.syncing = true;
    deps.changed(one.root);
    one.sharing = shareOnce(one, repo, summary).finally(() => {
      one.sharing = null;
      one.syncing = false;
      deps.changed(one.root);
    });
    return one.sharing;
  }

  async function shareOnce(one: Team, repo: TeamRepo, summary: string): Promise<CodeSync> {
    let result: CodeSync;
    try {
      result = await backend.shareCode(repo, summary);
    } catch (error) {
      result = { kind: "blocked", message: message(error) };
    }
    if (result.kind === "done") {
      one.lastSync = { at: deps.now(), pulled: result.pulled, pushed: result.pushed, left: result.left };
      one.conflict = null;
      one.error = null;
      if (result.pushed > 0 && joined(one)) {
        log(one, { kind: "shared", text: `Pushed ${plural(result.pushed, "commit")} to ${result.branch}${summary ? `: ${summary}` : ""}` });
        await save(one);
      }
    } else if (result.kind === "conflict") {
      one.conflict = { files: result.files, branch: result.branch, ...(result.marked === true ? { marked: true } : {}) };
    } else {
      one.error = result.message;
    }
    return result;
  }

  /* ── The snapshot the Team page draws ───────────────────────────────── */

  function snapshot(root: string): TeamSnapshot {
    const one = team(root);
    const readiness = one.readiness;
    if (readiness === null || readiness.state === "no-folder") return { state: "no-folder" };
    if (readiness.state !== "ready") return { state: "not-github", readiness };
    if (one.me === null) return { state: "no-identity", repository: readiness.repository };
    const seen = view(one);
    return {
      state: "team",
      repository: readiness.repository,
      exists: one.exists,
      joined: joined(one),
      me: one.me,
      people: seen.people,
      feed: seen.feed,
      branch: one.branch,
      live: one.live,
      keepInStep: deps.keepInStep(),
      syncing: one.syncing,
      lastSync: one.lastSync,
      conflict: one.conflict,
      error: one.error,
      checkedAt: one.checkedAt,
    };
  }

  return {
    snapshot,
    refresh: async (root: string): Promise<TeamSnapshot> => { await refresh(root); return snapshot(root); },
    /** The snapshot, read from GitHub first unless it was read moments ago. */
    async state(root: string): Promise<TeamSnapshot> {
      if (!fresh(team(root))) await refresh(root);
      return snapshot(root);
    },

    /** Start the team on this repository, or join the one it has. */
    async enter(root: string): Promise<TeamSnapshot> {
      await refresh(root);
      const one = team(root);
      if (one.repo === null || one.me === null) return snapshot(root);
      if (!joined(one)) {
        const now = deps.now();
        const person = newTeamPerson(one.me.id, one.me.name, one.branch, now);
        const config: TeamConfig | undefined = one.exists ? undefined : { format: 1, createdAt: now, createdBy: one.me.name, bell: randomBytes(16).toString("hex") };
        await backend.saveTeam(one.repo, { person, ...(config === undefined ? {} : { config }), message: `${one.me.name} ${one.exists ? "joined" : "started"} the team` });
        one.mine = person;
        one.lastSavedAt = now;
      }
      await refresh(root);
      return snapshot(root);
    },

    async leave(root: string): Promise<TeamSnapshot> {
      const one = team(root);
      if (one.repo !== null && one.me !== null && joined(one)) {
        await one.saving;
        await backend.saveTeam(one.repo, { person: { remove: one.me.id }, message: `${one.me.name} left the team` });
        one.mine = null;
        dropBell(one);
      }
      await refresh(root);
      return snapshot(root);
    },

    async note(root: string, text: string, to: string | null): Promise<TeamSnapshot> {
      const one = team(root);
      if (!joined(one)) throw new Error("Join the team before leaving notes.");
      if (!text.trim()) throw new Error("Write the note first.");
      log(one, { kind: "note", text, ...(to === null ? {} : { to }) });
      await save(one);
      return snapshot(root);
    },

    async sync(root: string): Promise<TeamSnapshot> {
      const one = team(root);
      if (one.repo === null) await refresh(root);
      await share(one, `${one.me?.name ?? "Team"}: changes`);
      return snapshot(root);
    },

    /** Whether this project is a team this person is in - the agent gets the team tool then. */
    joined(root: string | null): boolean {
      if (root === null) return false;
      const one = teams.get(root);
      return one !== undefined && one.exists && joined(one);
    },

    /** What the agent reads about its team before each message; null outside a team. */
    brief(root: string | null): string | null {
      if (root === null) return null;
      const one = teams.get(root);
      if (one === undefined || !one.exists || !joined(one) || one.repository === null) return null;
      return teamBrief(view(one), one.repository, deps.now());
    },

    /** The team tool's status: the brief, fresh from GitHub, plus the ids to send notes to. */
    async status(root: string): Promise<string> {
      await refresh(root);
      const one = team(root);
      if (!one.exists || !joined(one)) return "This project has no ADCode team, or your person has not joined it. They can start or join one from Team.";
      const seen = view(one);
      const brief = teamBrief(seen, one.repository ?? "", deps.now()) ?? "Nobody else is on this team yet.";
      const feed = seen.feed.slice(0, 12).map((item) => `- ${item.who} (${item.kind}${item.toName ? ` to ${item.toName}` : ""}): ${JSON.stringify(item.text)}${item.files.length > 0 ? ` [${item.files.slice(0, 5).join(", ")}]` : ""}`);
      return [brief, ...(feed.length > 0 ? ["Recent activity, newest first:", ...feed] : [])].join("\n");
    },

    /**
     * An agent turn starts. Brings in teammates' pushed work (Keep in step, nothing of the
     * person's in the way, no other chat working here) and says the person is working.
     * Returns a line for the chat when something happened that the person should know.
     */
    async turnStarted(root: string | null, sessionId: string, request: string): Promise<string | null> {
      if (root === null) return null;
      const one = team(root);
      if (!fresh(one)) {
        // Most projects have no team: settle that on this computer, so their turns never wait
        // on GitHub. A copy that has seen a team branch (joined, fetched, cloned) is read for real.
        if (!one.exists) {
          if (one.localCheckAt !== null && deps.now() - one.localCheckAt < NO_TEAM_RECHECK_MS) return null;
          one.localCheckAt = deps.now();
          if (!await backend.seenTeam(root).catch(() => false)) return null;
        }
        await withTimeout(refresh(root), 15_000, undefined);
      }
      if (!one.exists || !joined(one) || one.repo === null) return null;
      let said: string | null = null;
      if (deps.keepInStep() && one.activities.size === 0 && !one.syncing) {
        const caught = await withTimeout(backend.catchUp(one.repo).catch((): CodeSync => ({ kind: "blocked", message: "" })), 30_000, { kind: "blocked", message: "" } as CodeSync);
        if (caught.kind === "done" && caught.pulled > 0) said = `Brought in ${plural(caught.pulled, "change")} your teammates pushed.`;
        if (caught.kind === "conflict") {
          one.conflict = { files: caught.files, branch: caught.branch, ...(caught.marked === true ? { marked: true } : {}) };
          said = caught.marked === true
            ? `A teammate's change and yours touch the same lines in ${caught.files.join(", ")}. Both versions are in those files between <<<<<<< and >>>>>>> - keep what both meant, then Sync.`
            : `Your unshared commits and a teammate's change touch the same lines in ${caught.files.join(", ")}. Press Sync on the Team page to combine them.`;
        }
      }
      one.activities.set(sessionId, { doing: teamDoingFrom(request), files: [], since: deps.now() });
      one.requests.set(sessionId, request);
      one.touched.set(sessionId, new Set());
      one.warned.set(sessionId, new Set());
      saveSoon(one, true);
      return said;
    },

    /**
     * Before an agent writes: the warning to give it instead, once per file and turn, when a
     * teammate's agent is changing that file. The same edit again goes through - the person
     * may have asked for exactly that. An agent reads the brief once per message, so a long
     * turn learns of teammates who started after it here: the team is read again first when
     * it is older than a few seconds' worth of saves (never waiting more than five).
     */
    async beforeWrite(root: string | null, sessionId: string, paths: readonly string[]): Promise<string | null> {
      if (root === null) return null;
      const one = teams.get(root);
      if (one === undefined || !one.exists || !joined(one)) return null;
      if (!fresh(one)) await withTimeout(refresh(root), 5_000, undefined);
      const seen = view(one);
      const warned = one.warned.get(sessionId) ?? new Set<string>();
      one.warned.set(sessionId, warned);
      for (const path of paths) {
        const teammate = teammateChanging(seen, path);
        if (teammate === null || warned.has(pathKey(path))) continue;
        warned.add(pathKey(path));
        return teamOverlapWarning(teammate, path, deps.now());
      }
      return null;
    },

    /** An agent wrote files: teammates see which, within `saveGap`. */
    wrote(root: string | null, sessionId: string, paths: readonly string[]): void {
      if (root === null || paths.length === 0) return;
      const one = teams.get(root);
      if (one === undefined || !one.exists || !joined(one)) return;
      const touched = one.touched.get(sessionId) ?? new Set<string>();
      for (const path of paths) touched.add(path);
      one.touched.set(sessionId, touched);
      const activity = one.activities.get(sessionId);
      if (activity !== undefined) one.activities.set(sessionId, { ...activity, files: [...touched] });
      saveSoon(one, false);
    },

    /** An agent turn ended: what it did goes to the feed, and with Keep in step, its work to GitHub. */
    async turnEnded(root: string | null, sessionId: string, ended: "finished" | "stopped" | "failed", answer: string): Promise<void> {
      if (root === null) return;
      const one = teams.get(root);
      if (one === undefined) return;
      const files = [...(one.touched.get(sessionId) ?? [])];
      const request = one.requests.get(sessionId) ?? "";
      const wasWorking = one.activities.delete(sessionId);
      one.touched.delete(sessionId);
      one.warned.delete(sessionId);
      one.requests.delete(sessionId);
      if (!wasWorking || !one.exists || !joined(one)) return;
      const summary = files.length > 0 ? teamTurnSummary(answer, request) : "";
      if (files.length > 0) log(one, { kind: ended === "finished" ? "done" : "stopped", text: summary, files });
      if (files.length > 0 && ended !== "failed" && deps.keepInStep()) one.shareWaiting = summary;
      // Another chat is still writing here: share when the last one ends, not under its feet.
      if (one.shareWaiting !== null && one.activities.size === 0) {
        const waiting = one.shareWaiting;
        one.shareWaiting = null;
        // Said at once, so a turn starting meanwhile does not pull under the share.
        one.syncing = true;
        await save(one);
        await share(one, waiting);
        return;
      }
      await save(one);
    },

    /** Saves anything waiting now, and resolves once it is on GitHub. */
    settled(root: string): Promise<void> {
      const one = team(root);
      return one.saveTimer === null ? one.saving : save(one);
    },

    /** Closes doorbells and timers: the app is quitting. */
    dispose(): void {
      for (const one of teams.values()) {
        dropBell(one);
        if (one.saveTimer !== null) clearTimeout(one.saveTimer);
      }
    },
  };
}

export type TeamService = ReturnType<typeof createTeamService>;
