/**
 * Flow agent cards: the status word, the step, the progress, the main action, and why an agent
 * cannot start - from a run it was given and from work the chat handed it.
 */
import { describe, expect, it } from "vitest";
import { activeFlowFor, defaultFlow, setAgentPaused, type AgentFlow, type FlowAgent } from "@adcode/ai/agentFlow";
import type { AiTeamView } from "../src/shared/api.ts";
import {
  agentReadiness, applyLiveEvent, createChatFlowTracker, flowCard, flowRoleId, liveFromRun, pickLive, runsByAgent, type ReadinessInput,
} from "../src/renderer/agents/flowAgentModel.ts";
import { phaseForStatus } from "../src/renderer/agents/agentBoardModel.ts";

const provider = (id: string, extra: Record<string, unknown> = {}) => ({ id, displayName: id === "tagflow" ? "ADCode Free AI" : "Anthropic", models: [{ id: "m" }], hasKey: true, needsKey: id !== "tagflow", transport: "native", ...extra }) as never;
const ready: ReadinessInput = { status: { providers: [provider("tagflow"), provider("anthropic")], activeProvider: "tagflow", activeModel: "fable-5-2", ready: true }, hasFolder: true, allowance: null };
const flow = (): AgentFlow => ({ ...defaultFlow(), enabled: true });
const agent = (f: AgentFlow, id: string): FlowAgent => f.agents.find((one) => one.id === id)!;

function team(state: AiTeamView["state"], extra: Partial<AiTeamView> = {}, agentId = "coder"): AiTeamView {
  const now = Date.now();
  return {
    id: `run-${state}`, kind: "solo", group: null, hold: null, touchedPaths: [], state, prompt: "Fix the bug", acceptanceCriteria: [], concurrency: 1,
    roles: [{ id: flowRoleId(agentId), label: "Coder", objective: "x" }],
    nodes: [{ id: "task", title: "Fix the bug", objective: "Fix", roleId: flowRoleId(agentId), dependsOn: [], acceptanceCriteria: [], fileHints: [], state: state === "running" ? "running" : "pending", failure: null }],
    handoffs: [], routes: {}, budget: { usedTokens: 0, tokenLimit: 1, reservedTokens: 0, usedCostMicros: 0, costMicrosLimit: 1e12, reservedCostMicros: 0 },
    merge: { state: "idle", combinedTaskId: null, conflicts: [] }, baseKind: null, activity: {}, confirmedAt: now, createdAt: now, updatedAt: now,
    ...extra,
  } as AiTeamView;
}

describe("flow agent readiness", () => {
  it("is ready with a model, a project and room in the allowance", () => {
    expect(agentReadiness(flow(), agent(flow(), "coder"), ready)).toEqual({ ok: true });
  });

  it("says why it cannot start, with the fix", () => {
    const f = flow();
    expect(agentReadiness(f, agent(f, "coder"), { ...ready, status: { ...ready.status!, ready: false } })).toMatchObject({ ok: false, fix: "connect" });
    expect(agentReadiness(f, agent(f, "coder"), { ...ready, hasFolder: false })).toMatchObject({ ok: false, fix: "open-folder" });
    expect(agentReadiness(f, agent(f, "coder"), { ...ready, allowance: { blocked: true, resetsAt: 0 } })).toMatchObject({ ok: false, fix: "connect", reason: expect.stringMatching(/used up/) });
    const own = { ...agent(f, "coder"), model: { provider: "anthropic", model: "claude" } };
    const noKey = { ...ready, status: { ...ready.status!, providers: [provider("tagflow"), provider("anthropic", { hasKey: false })] } };
    expect(agentReadiness(f, own, noKey)).toMatchObject({ ok: false, fix: "connect", reason: expect.stringMatching(/No API key for Anthropic/) });
    expect(agentReadiness(f, { ...own, model: { provider: "nowhere", model: "x" } }, ready)).toMatchObject({ ok: false, fix: "connect" });
    const paused = (setAgentPaused(f, "coder", true) as { ok: true; flow: AgentFlow }).flow;
    expect(agentReadiness(paused, agent(paused, "coder"), ready)).toMatchObject({ ok: false, fix: "resume" });
  });

  it("does not ask the chat's own agent for a project", () => {
    const f = flow();
    expect(agentReadiness(f, agent(f, f.entry), { ...ready, hasFolder: false })).toEqual({ ok: true });
  });
});

describe("flow agent cards", () => {
  it("offers Give a task when idle, and Ask in chat on the entry agent", () => {
    const f = flow();
    const card = flowCard(f, agent(f, "coder"), undefined, { ok: true }, ready.status);
    expect(card).toMatchObject({ phase: "idle", phaseLabel: "Idle", primary: "assign", secondary: ["pause"], progress: null, roleLabel: "Coder", modelLabel: "Chat's model · fable-5-2" });
    expect(card.step).toMatch(/Takes over/);
    expect(flowCard(f, agent(f, f.entry), undefined, { ok: true }, ready.status)).toMatchObject({ primary: "ask-chat", secondary: [], entry: true });
  });

  it("shows the fix as the main action when it cannot start", () => {
    const f = flow();
    const card = flowCard(f, agent(f, "coder"), undefined, { ok: false, reason: "No model", fix: "connect" }, ready.status);
    expect(card).toMatchObject({ primary: "connect", blocked: "No model" });
  });

  it("reads a working run with plan progress, and offers Stop", () => {
    const f = flow();
    const live = liveFromRun(team("running", { activity: { task: { text: "Editing src/a.ts", at: 1 } } }), { done: 2, total: 5 });
    expect(live).toMatchObject({ phase: "working", step: "Editing src/a.ts", done: 2, total: 5, source: "run" });
    expect(flowCard(f, agent(f, "coder"), live, { ok: true }, ready.status)).toMatchObject({ phaseLabel: "Working", progress: { done: 2, total: 5 }, primary: "stop" });
    expect(flowCard(f, agent(f, "coder"), liveFromRun(team("running")), { ok: true }, ready.status).progress).toBe("indeterminate");
  });

  it("maps every run state to one of the card's words", () => {
    expect(liveFromRun(team("preparing")).phase).toBe("starting");
    expect(liveFromRun(team("review")).phase).toBe("waiting");
    expect(liveFromRun(team("completed")).phase).toBe("done");
    expect(liveFromRun(team("cancelled")).phase).toBe("idle");
    const failed = liveFromRun(team("failed", { nodes: [{ ...team("failed").nodes[0]!, state: "failed", failure: "Tests kept failing" }] }));
    expect(failed).toMatchObject({ phase: "failed", step: "Tests kept failing" });
    expect(phaseForStatus("configured")).toBe("waiting");
    expect(phaseForStatus("queued")).toBe("starting");
  });

  it("puts a paused agent's Resume first, whatever else is known", () => {
    const f = (setAgentPaused(flow(), "tester", true) as { ok: true; flow: AgentFlow }).flow;
    expect(flowCard(f, agent(f, "tester"), undefined, { ok: false, reason: "x", fix: "resume" }, ready.status)).toMatchObject({ phase: "paused", primary: "resume" });
  });

  it("finds each agent's latest run and drops finished ones from before today", () => {
    const f = flow();
    const old = team("completed", { id: "old", updatedAt: Date.now() - 3 * 86_400_000 });
    const newer = team("running", { id: "new" });
    const other = team("running", { id: "other" }, "tester");
    const map = runsByAgent(f, [old, newer, other], Date.now());
    expect(map.get("coder")?.id).toBe("new");
    expect(map.get("tester")?.id).toBe("other");
    expect(runsByAgent(f, [old], Date.now()).has("coder")).toBe(false);
  });

  it("follows plan and tool events for the step", () => {
    let progress = applyLiveEvent(undefined, { kind: "plan", steps: [{ step: "Read", status: "done" }, { step: "Edit", status: "in_progress" }, { step: "Test", status: "pending" }] });
    expect(progress).toEqual({ done: 1, total: 3, step: "Edit" });
    progress = applyLiveEvent(progress, { kind: "tool-call", id: "1", name: "run_command", path: null, command: "npm test", added: 0, removed: 0, preview: "" });
    expect(progress.step).toBe("Running npm test");
  });

  it("prefers work under way over a newer finished record", () => {
    const working = { ...liveFromRun(team("running")), updatedAt: 1 };
    const done = { ...liveFromRun(team("completed")), updatedAt: 2 };
    expect(pickLive(done, working)).toBe(working);
    expect(pickLive(undefined, done)).toBe(done);
  });
});

describe("work the chat hands its flow", () => {
  const flows = [flow()];
  it("shows the chat working, its helpers starting, their progress and how they ended", () => {
    const tracker = createChatFlowTracker(activeFlowFor);
    expect(tracker.apply({ kind: "status", sessionId: "s1", text: "Reading the code" }, flows, 1)).toBe(true);
    expect(tracker.get(flows[0]!.id, "thinker")).toMatchObject({ phase: "working", step: "Reading the code", source: "chat" });
    tracker.apply({ kind: "tool-call", sessionId: "s1", call: { id: "c1", name: "delegate_task", input: { tasks: [{ title: "Fix login", instructions: "x", mode: "build", agent: "coder" }, { title: "Check it", instructions: "y", agent: "reviewer" }] } } }, flows, 2);
    expect(tracker.get(flows[0]!.id, "coder")).toMatchObject({ phase: "starting", step: "Fix login" });
    tracker.apply({ kind: "status", sessionId: "s1", text: "Helper 1 of 2 · Fix login: editing src/login.ts" }, flows, 3);
    expect(tracker.get(flows[0]!.id, "coder")).toMatchObject({ phase: "working", step: "Fix login: editing src/login.ts" });
    tracker.apply({ kind: "tool-result", sessionId: "s1", toolCallId: "c1", isError: false, content: "## 1. Fix login (build) - done, 4 tool calls\nok\n## 2. Check it (explore) - failed, 1 tool call\nno" }, flows, 4);
    expect(tracker.get(flows[0]!.id, "coder")?.phase).toBe("done");
    expect(tracker.get(flows[0]!.id, "reviewer")?.phase).toBe("failed");
    tracker.apply({ kind: "turn-end", sessionId: "s1" }, flows, 5);
    expect(tracker.get(flows[0]!.id, "thinker")?.phase).toBe("done");
  });

  it("sends a task with no agent to the flow's helper for that kind of work", () => {
    const tracker = createChatFlowTracker(activeFlowFor);
    tracker.apply({ kind: "tool-call", sessionId: "s1", call: { id: "c2", name: "delegate_task", input: { tasks: [{ title: "Look around", instructions: "x" }] } } }, flows, 1);
    expect(tracker.get(flows[0]!.id, "researcher")?.phase).toBe("starting");
  });

  it("says the chat is waiting on you while it asks a question", () => {
    const tracker = createChatFlowTracker(activeFlowFor);
    tracker.question("s1", true, flows, 1);
    expect(tracker.get(flows[0]!.id, "thinker")?.phase).toBe("waiting");
    tracker.question("s1", false, flows, 2);
    expect(tracker.get(flows[0]!.id, "thinker")?.phase).toBe("working");
  });

  it("ignores chats the flow does not run in", () => {
    const tracker = createChatFlowTracker(activeFlowFor);
    expect(tracker.apply({ kind: "status", sessionId: "s1", text: "x" }, [{ ...flow(), enabled: false }], 1)).toBe(false);
  });
});
