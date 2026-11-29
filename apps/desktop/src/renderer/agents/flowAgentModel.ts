/**
 * An agent on the Flow page as a card: what it is, what it is doing, and what you can do to it.
 *
 * Pure - no DOM, no IPC - so every state a card can reach is tested without a window. Redesigned
 * 29 November 2026: a flow agent used to be a name and a line of what it takes over, with
 * nothing to say whether it was doing anything. Each card now reads at a glance - name, role,
 * model, one status word, the step it is on, its progress and its actions - and says why it
 * cannot start when it cannot (no model, no key, today's limit, no project).
 *
 * A flow agent does work two ways, and the card shows both the same way:
 * - **A task you give it** on the card runs as a solo run (`buildSoloRun`): its own copy of the
 *   project, the same Runs board, the same Stop. Its role id is `flowRoleId(agent.id)`, which is
 *   how a run is matched back to its card - also after a restart.
 * - **Work the chat hands it**, when the flow is On: the chat's `delegate_task` call names the
 *   agent, its helper status lines say what it is doing, and its report says how it ended.
 */
import { agentActive, type AgentFlow, type FlowAgent, type FlowRole, TASK_KIND_LABELS } from "@adcode/ai/agentFlow";
import type { AiStatus, AiTeamView } from "../../shared/api.ts";
import type { LiveEventView } from "../../shared/liveAgents.ts";
import { phaseForStatus, runStatus } from "./agentBoardModel.ts";

/** The five words a card can say, plus the moment it spins up and an agent you paused. */
export type FlowAgentPhase = "idle" | "starting" | "working" | "waiting" | "done" | "failed" | "paused";

export const PHASE_LABEL: Readonly<Record<FlowAgentPhase, string>> = {
  idle: "Idle",
  starting: "Starting",
  working: "Working",
  waiting: "Waiting on you",
  done: "Done",
  failed: "Failed",
  paused: "Paused",
};

export const ROLE_LABEL: Readonly<Record<FlowRole, string>> = {
  thinker: "Thinker", planner: "Planner", coder: "Coder", reviewer: "Reviewer", tester: "Tester",
  researcher: "Researcher", designer: "Designer", writer: "Writer", custom: "Custom",
};

/** What one agent is doing, from a run it was given or from the chat's hand-off. */
export interface FlowAgentLive {
  readonly phase: Exclude<FlowAgentPhase, "paused">;
  /** One line: what it is doing now, or why it stopped. */
  readonly step: string;
  /** Plan steps done and in all; total 0 when it posted no plan. */
  readonly done: number;
  readonly total: number;
  readonly source: "run" | "chat";
  /** The solo run, for Stop and Open run. Null for chat work. */
  readonly runId: string | null;
  /** The chat it is working in, for chat work. */
  readonly sessionId: string | null;
  readonly startedAt: number;
  readonly updatedAt: number;
}

export type FlowCardAction =
  | "assign" | "ask-chat" | "start" | "stop" | "pause" | "resume" | "connect" | "open-folder" | "open-run" | "open-chat";

export const ACTION_LABEL: Readonly<Record<FlowCardAction, string>> = {
  assign: "Give a task",
  "ask-chat": "Ask in chat",
  start: "Start",
  stop: "Stop",
  pause: "Pause",
  resume: "Resume",
  connect: "Connect a model",
  "open-folder": "Open a project",
  "open-run": "Open run",
  "open-chat": "Open chat",
};

/** The role id a solo run started from a flow card carries, so the run finds its card again. */
export function flowRoleId(agentId: string): string {
  return `flow-${agentId}`.slice(0, 48);
}

/* ── Readiness ─────────────────────────────────────────────────────────── */

export interface ReadinessInput {
  /** Null while the first status is still loading. */
  readonly status: Pick<AiStatus, "providers" | "activeProvider" | "activeModel" | "ready"> | null;
  readonly hasFolder: boolean;
  /** The included models' allowance; only `blocked` and `resetsAt` are read. Null: unknown. */
  readonly allowance: { readonly blocked: boolean; readonly resetsAt: number } | null;
}

export type Readiness =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string; readonly fix: "connect" | "open-folder" | "resume" | null };

function clock(at: number): string {
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/**
 * Whether `agent` can take a task right now, and if not, why in words a person can act on - with
 * the one button that fixes it. Checked before anything starts, so a card never spins up only to
 * fail on something the page already knew.
 */
export function agentReadiness(flow: Pick<AgentFlow, "entry">, agent: FlowAgent, input: ReadinessInput): Readiness {
  const entry = agent.id === flow.entry;
  if (!agentActive(flow, agent)) return { ok: false, reason: "Paused: the chat hands it no work. Resume it to give it a task.", fix: "resume" };
  const status = input.status;
  if (status === null) return { ok: false, reason: "Checking your models…", fix: null };
  let providerId = status.activeProvider;
  if (agent.model === null) {
    if (!status.ready) return { ok: false, reason: "No model is connected. Choose a free model or connect your own to run agents.", fix: "connect" };
  } else {
    providerId = agent.model.provider;
    const provider = status.providers.find((one) => one.id === agent.model?.provider);
    if (provider === undefined) return { ok: false, reason: `Its model, ${agent.model.model}, is from a provider that is not connected. Connect it, or switch the agent to the chat's model.`, fix: "connect" };
    if (provider.transport === "unsupported") return { ok: false, reason: `${provider.displayName} cannot run agents from ADCode yet. Pick another model for this agent.`, fix: "connect" };
    if (provider.needsKey && !provider.hasKey) return { ok: false, reason: `No API key for ${provider.displayName}. Add one in Connect a model, or switch the agent to the chat's model.`, fix: "connect" };
  }
  if (providerId === "tagflow" && input.allowance?.blocked === true) {
    const reset = input.allowance.resetsAt > 0 ? ` It resets at ${clock(input.allowance.resetsAt)}.` : "";
    return { ok: false, reason: `Today's included AI is used up.${reset} Connect your own key to keep going now.`, fix: "connect" };
  }
  // The chat itself needs no project; a task run works on a copy of one.
  if (!entry && !input.hasFolder) return { ok: false, reason: "Open a project first: an agent works on its own copy of it.", fix: "open-folder" };
  return { ok: true };
}

/* ── Live status from runs ────────────────────────────────────────────── */

function firstLine(text: string): string {
  return (text.split(/\r?\n/).find((line) => line.trim().length > 0) ?? "").trim();
}

function startOfDay(now: number): number {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/** A run's card status: the board's own reading of the run, in the card's five words. */
export function liveFromRun(team: AiTeamView, plan: { readonly done: number; readonly total: number } | null = null): FlowAgentLive {
  const status = runStatus(team, null);
  const phase = team.state === "preparing" ? "starting" : phaseForStatus(status);
  const latest = Object.values(team.activity).sort((a, b) => b.at - a.at)[0]?.text;
  const failure = team.nodes.find((node) => node.failure !== null)?.failure ?? null;
  const summary = firstLine(team.handoffs[team.handoffs.length - 1]?.summary ?? "");
  const files = new Set(team.handoffs.flatMap((handoff) => handoff.changedPaths)).size;
  const step = (() => {
    switch (status) {
      case "queued": return "Waiting for a free slot";
      case "running": return team.state === "preparing" ? "Preparing its own copy of the project" : (latest ?? "Starting");
      case "merging": return "Putting the changes together";
      case "configured": return "Set up and not started - press Start";
      case "ready": return files > 0 ? `${String(files)} file${files === 1 ? "" : "s"} changed - ready for your review` : "Ready for your review";
      case "conflict": return "Its changes clash with others - resolve on the Runs board";
      case "budget": return "Stopped at its cost cap";
      case "paused": return "Paused when ADCode closed - Resume on the Runs board";
      case "failed": return /no connection for|no api key/i.test(failure ?? "") ? "Connect a model to run it, then give it the task again" : (failure ?? "Stopped with an error");
      case "applied": return summary || "Applied to your project";
      case "completed": return summary || "Finished with no file changes";
      case "cancelled": return "Stopped";
      case "discarded": return "Its work was discarded";
      case "rolled-back": return "Undone - your project is back as it was";
    }
  })();
  return {
    phase, step, done: plan?.done ?? 0, total: plan?.total ?? 0, source: "run", runId: team.id, sessionId: null,
    startedAt: team.confirmedAt ?? team.createdAt, updatedAt: team.updatedAt,
  };
}

/**
 * The latest run per flow agent, keyed by agent id. Finished runs from before today drop off,
 * as they do on the Runs board; a run that needs you stays until you deal with it.
 */
export function runsByAgent(flow: AgentFlow, teams: readonly AiTeamView[], now: number): Map<string, AiTeamView> {
  const byRole = new Map(flow.agents.map((agent) => [flowRoleId(agent.id), agent.id] as const));
  const today = startOfDay(now);
  const out = new Map<string, AiTeamView>();
  for (const team of teams) {
    if (team.kind !== "solo") continue;
    const agentId = byRole.get(team.roles[0]?.id ?? "");
    if (agentId === undefined) continue;
    const phase = phaseForStatus(runStatus(team, null));
    if ((phase === "done" || phase === "idle") && team.updatedAt < today) continue;
    const known = out.get(agentId);
    if (known === undefined || team.updatedAt > known.updatedAt) out.set(agentId, team);
  }
  return out;
}

/** A run's plan progress and current step, from its live events. */
export interface RunProgress {
  readonly done: number;
  readonly total: number;
  readonly step: string | null;
}

export function applyLiveEvent(progress: RunProgress | undefined, event: LiveEventView): RunProgress {
  const base = progress ?? { done: 0, total: 0, step: null };
  switch (event.kind) {
    case "plan": {
      const total = event.steps.length;
      const done = event.steps.filter((step) => step.status === "done").length;
      const now = event.steps.find((step) => step.status === "in_progress")?.step ?? base.step;
      return { done, total, step: now };
    }
    case "tool-call":
      return { ...base, step: event.command !== null ? `Running ${event.command}` : event.path !== null ? `${/edit|write|create/i.test(event.name) ? "Editing" : "Reading"} ${event.path}` : base.step };
    case "thinking":
      return { ...base, step: base.step ?? "Thinking" };
    default:
      return base;
  }
}

/* ── Live status from the chat ─────────────────────────────────────────── */

interface PendingCall {
  readonly sessionId: string;
  readonly flowId: string;
  /** Per task, in the call's order: the flow agent it reached, or null. */
  readonly agents: readonly (string | null)[];
  readonly titles: readonly string[];
}

/** The id `delegate_task` names a flow agent by (`flowTaskAgents`). */
const delegateId = (agent: FlowAgent): string => agent.id.length >= 3 ? agent.id : `${agent.id}-agent`;

const REPORT_HEADING = /^## (\d+)\. .+ \((?:explore|build)\) - (done|stopped|failed)/;

/**
 * Work the chat hands its flow's agents, as card statuses. Fed the chat's own events (the ones
 * the timeline draws) and its questions; knows which flow runs in which chat from the flows.
 */
export interface ChatFlowTracker {
  /** True when a card's status changed. */
  apply(event: unknown, flows: readonly AgentFlow[], now: number): boolean;
  /** The chat asked the person something, or the question was answered. */
  question(sessionId: string, open: boolean, flows: readonly AgentFlow[], now: number): boolean;
  get(flowId: string, agentId: string): FlowAgentLive | undefined;
}

export function createChatFlowTracker(activeFlowFor: (flows: readonly AgentFlow[], sessionId: string) => AgentFlow | null): ChatFlowTracker {
  const live = new Map<string, FlowAgentLive>();
  const calls = new Map<string, PendingCall>();
  const key = (flowId: string, agentId: string): string => `${flowId}/${agentId}`;
  const set = (flowId: string, agentId: string, next: FlowAgentLive): void => { live.set(key(flowId, agentId), next); };
  const chat = (phase: FlowAgentLive["phase"], step: string, sessionId: string, now: number, startedAt = now): FlowAgentLive =>
    ({ phase, step, done: 0, total: 0, source: "chat", runId: null, sessionId, startedAt, updatedAt: now });

  /** The flow agent a task reaches: the one it names, else the flow's default helper for its mode. */
  function agentFor(flow: AgentFlow, task: Record<string, unknown>): string | null {
    const named = typeof task["agent"] === "string" ? task["agent"].trim() : "";
    const helpers = flow.agents.filter((agent) => agent.id !== flow.entry && agentActive(flow, agent));
    if (named === "self") return null;
    if (named !== "") return helpers.find((agent) => delegateId(agent) === named)?.id ?? null;
    const build = task["mode"] === "build";
    return helpers.find((agent) => build ? agent.handles.includes("code") || agent.handles.includes("debug") : agent.handles.includes("research"))?.id ?? null;
  }

  function endSession(sessionId: string, phase: FlowAgentLive["phase"], step: (agent: FlowAgentLive) => string, now: number): boolean {
    let changed = false;
    for (const [id, agent] of live) {
      if (agent.sessionId !== sessionId || (agent.phase !== "working" && agent.phase !== "waiting" && agent.phase !== "starting")) continue;
      live.set(id, { ...agent, phase, step: step(agent), updatedAt: now });
      changed = true;
    }
    for (const [id, call] of calls) if (call.sessionId === sessionId) calls.delete(id);
    return changed;
  }

  return {
    apply(raw, flows, now) {
      if (typeof raw !== "object" || raw === null) return false;
      const event = raw as Record<string, unknown>;
      const sessionId = typeof event["sessionId"] === "string" ? event["sessionId"] : null;
      if (sessionId === null) return false;
      const flow = activeFlowFor(flows, sessionId);
      const kind = event["kind"];
      if (kind === "turn-end") return endSession(sessionId, "done", (agent) => agent.source === "chat" && agent.step.startsWith("Replying") ? "Answered" : "Finished", now);
      if (kind === "error") return endSession(sessionId, "failed", () => typeof event["message"] === "string" && event["message"] !== "" ? firstLine(event["message"]) : "The chat stopped with an error", now);
      if (kind === "cancelled" || kind === "refusal") return endSession(sessionId, "idle", () => "Stopped", now);
      if (flow === null) return false;
      const entryKey = key(flow.id, flow.entry);
      const entry = live.get(entryKey);
      let changed = false;
      // Any event of a turn in this chat means the chat - the entry agent - is at work.
      if (entry === undefined || entry.sessionId !== sessionId || (entry.phase !== "working" && entry.phase !== "waiting")) {
        set(flow.id, flow.entry, chat("working", "Replying", sessionId, now));
        changed = true;
      }
      if (kind === "tool-call") {
        const call = event["call"] as { id?: unknown; name?: unknown; input?: unknown } | undefined;
        if (call?.name !== "delegate_task" || typeof call.id !== "string") return changed;
        const tasks = typeof call.input === "object" && call.input !== null && Array.isArray((call.input as Record<string, unknown>)["tasks"])
          ? ((call.input as Record<string, unknown>)["tasks"] as unknown[]).filter((task): task is Record<string, unknown> => typeof task === "object" && task !== null)
          : [];
        const agents = tasks.map((task) => agentFor(flow, task));
        const titles = tasks.map((task) => typeof task["title"] === "string" ? task["title"].trim().slice(0, 80) : "");
        calls.set(call.id, { sessionId, flowId: flow.id, agents, titles });
        agents.forEach((agentId, index) => { if (agentId !== null) set(flow.id, agentId, chat("starting", titles[index] || "Starting", sessionId, now)); });
        set(flow.id, flow.entry, chat("working", "Handing work on", sessionId, now, live.get(entryKey)?.startedAt ?? now));
        return true;
      }
      if (kind === "status" && typeof event["text"] === "string") {
        const text = event["text"].trim();
        for (const call of calls.values()) {
          if (call.sessionId !== sessionId) continue;
          for (const [index, title] of call.titles.entries()) {
            const prefix = call.titles.length > 1 ? `Helper ${String(index + 1)} of ${String(call.titles.length)} · ${title}: ` : `Helper · ${title}: `;
            const agentId = call.agents[index];
            if (agentId === null || agentId === undefined || !text.startsWith(prefix)) continue;
            const detail = text.slice(prefix.length).trim();
            const known = live.get(key(call.flowId, agentId));
            const phase = detail === "finished" ? "done" : detail === "failed" ? "failed" : detail === "stopped" ? "idle" : "working";
            const step = phase === "done" ? `Finished: ${title}` : phase === "failed" ? `Failed: ${title}` : phase === "idle" ? "Stopped" : `${title}: ${detail}`;
            set(call.flowId, agentId, chat(phase, step, sessionId, now, known?.startedAt ?? now));
            return true;
          }
        }
        if (!text.startsWith("Helper") && text !== "") {
          set(flow.id, flow.entry, chat("working", text.slice(0, 140), sessionId, now, live.get(entryKey)?.startedAt ?? now));
          return true;
        }
        return changed;
      }
      if (kind === "tool-result" && typeof event["toolCallId"] === "string") {
        const call = calls.get(event["toolCallId"]);
        if (call === undefined) return changed;
        calls.delete(event["toolCallId"]);
        const ended = new Map<number, string>();
        for (const line of String(event["content"] ?? "").split("\n")) {
          const heading = REPORT_HEADING.exec(line);
          if (heading !== null) ended.set(Number(heading[1]) - 1, heading[2]!);
        }
        const failedCall = event["isError"] === true;
        call.agents.forEach((agentId, index) => {
          if (agentId === null) return;
          const how = ended.get(index) ?? (failedCall ? "failed" : "done");
          const title = call.titles[index] ?? "";
          const known = live.get(key(call.flowId, agentId));
          set(call.flowId, agentId, chat(how === "done" ? "done" : how === "failed" ? "failed" : "idle", how === "done" ? `Finished: ${title}` : how === "failed" ? `Failed: ${title}` : "Stopped", sessionId, now, known?.startedAt ?? now));
        });
        return true;
      }
      return changed;
    },
    question(sessionId, open, flows, now) {
      const flow = activeFlowFor(flows, sessionId);
      if (flow === null) return false;
      const known = live.get(key(flow.id, flow.entry));
      if (open) set(flow.id, flow.entry, chat("waiting", "Asking you a question in the chat", sessionId, now, known?.startedAt ?? now));
      else if (known?.phase === "waiting") set(flow.id, flow.entry, { ...known, phase: "working", step: "Replying", updatedAt: now });
      else return false;
      return true;
    },
    get(flowId, agentId) {
      return live.get(key(flowId, agentId));
    },
  };
}

/** Of a run and chat work, the one to show: what is under way first, else the newest. */
export function pickLive(a: FlowAgentLive | undefined, b: FlowAgentLive | undefined): FlowAgentLive | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  const busy = (one: FlowAgentLive): boolean => one.phase === "starting" || one.phase === "working" || one.phase === "waiting";
  if (busy(a) !== busy(b)) return busy(a) ? a : b;
  return a.updatedAt >= b.updatedAt ? a : b;
}

/* ── The card ─────────────────────────────────────────────────────────── */

export interface FlowCardView {
  readonly phase: FlowAgentPhase;
  readonly phaseLabel: string;
  readonly roleLabel: string;
  readonly modelLabel: string;
  /** What it is doing now; when it is doing nothing, what it takes over. */
  readonly step: string;
  /** Plan steps done of all, a moving bar while it works without a plan, or nothing. */
  readonly progress: { readonly done: number; readonly total: number } | "indeterminate" | null;
  /** The one action that matters now, then the rest. */
  readonly primary: FlowCardAction | null;
  readonly secondary: readonly FlowCardAction[];
  /** Why it cannot take a task now, when it cannot. */
  readonly blocked: string | null;
  readonly entry: boolean;
}

/** What an idle agent takes over, in a few words. */
export function takesOver(agent: FlowAgent): string {
  if (agent.handles.length === 0) return `${ROLE_LABEL[agent.role]} - takes what it is given`;
  const names = agent.handles.slice(0, 3).map((kind) => TASK_KIND_LABELS[kind]);
  return `Takes over ${names.join(", ")}${agent.handles.length > 3 ? ` +${String(agent.handles.length - 3)}` : ""}`;
}

export function modelLabel(agent: FlowAgent, status: ReadinessInput["status"]): string {
  if (agent.model !== null) return agent.model.model;
  return status?.activeModel ? `Chat's model · ${status.activeModel}` : "Chat's model";
}

export function flowCard(flow: AgentFlow, agent: FlowAgent, live: FlowAgentLive | undefined, readiness: Readiness, status: ReadinessInput["status"]): FlowCardView {
  const entry = agent.id === flow.entry;
  const pausable = entry ? [] : (["pause"] as const);
  const base = { roleLabel: entry ? `${ROLE_LABEL[agent.role]} · the chat` : ROLE_LABEL[agent.role], modelLabel: modelLabel(agent, status), entry };
  if (!agentActive(flow, agent)) {
    return { ...base, phase: "paused", phaseLabel: PHASE_LABEL.paused, step: "The chat skips it until you resume it", progress: null, primary: "resume", secondary: [], blocked: null };
  }
  const phase: FlowAgentPhase = live?.phase ?? "idle";
  const step = live?.step ?? takesOver(agent);
  const progress = live !== undefined && live.total > 0 && (phase === "working" || phase === "starting")
    ? { done: live.done, total: live.total }
    : phase === "working" || phase === "starting" ? "indeterminate" as const : null;
  const fromRun = live?.source === "run";
  const busy = phase === "starting" || phase === "working";
  if (busy) {
    // A run of its own stops here; work inside a chat turn is the chat's, stopped in the chat.
    const primary: FlowCardAction = fromRun ? "stop" : "open-chat";
    return { ...base, phase, phaseLabel: PHASE_LABEL[phase], step, progress, primary, secondary: fromRun ? ["open-run"] : [], blocked: null };
  }
  if (phase === "waiting") {
    const configured = fromRun && live?.step.startsWith("Set up") === true;
    const primary: FlowCardAction = fromRun ? (configured ? "start" : "open-run") : "open-chat";
    return { ...base, phase, phaseLabel: PHASE_LABEL[phase], step, progress: null, primary, secondary: fromRun ? ["stop", ...pausable] : [...pausable], blocked: null };
  }
  const give: FlowCardAction = entry ? "ask-chat" : "assign";
  const after: FlowCardAction[] = fromRun ? ["open-run"] : [];
  if (!readiness.ok) {
    const primary: FlowCardAction | null = readiness.fix === "connect" ? "connect" : readiness.fix === "open-folder" ? "open-folder" : readiness.fix === "resume" ? "resume" : null;
    return { ...base, phase, phaseLabel: PHASE_LABEL[phase], step, progress: null, primary, secondary: [...after, ...pausable], blocked: readiness.reason };
  }
  return { ...base, phase, phaseLabel: PHASE_LABEL[phase], step, progress: null, primary: give, secondary: [...after, ...pausable], blocked: null };
}
