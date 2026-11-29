/**
 * Pausing a flow agent (29 Nov 2026): the chat hands it no work, routing goes around it, and the
 * entry agent - the chat itself - can never be paused, whatever a saved file says.
 */
import { describe, expect, it } from "vitest";
import { agentActive, defaultFlow, flowContext, flowTaskAgents, parseFlow, pipelineFor, routeTask, setAgentPaused, type AgentFlow } from "../src/agentFlow.ts";

const ok = (edit: { ok: true; flow: AgentFlow } | { ok: false; message: string }): AgentFlow => {
  if (!edit.ok) throw new Error(edit.message);
  return edit.flow;
};

describe("paused flow agents", () => {
  it("routes coding around a paused Coder and keeps it out of the chat's roster", () => {
    const flow = ok(setAgentPaused(defaultFlow(), "coder", true));
    expect(flow.agents.find((agent) => agent.id === "coder")?.paused).toBe(true);
    expect(routeTask(flow, "code").id).not.toBe("coder");
    expect(pipelineFor(flow, "code").map((agent) => agent.id)).not.toContain("coder");
    expect(flowTaskAgents(flow).map((agent) => agent.id)).not.toContain("coder");
    const told = flowContext(flow, "implement the login form");
    expect(told).not.toContain('"coder"');
    expect(told).not.toContain("- coder:");
    expect(flowContext(defaultFlow(), "implement the login form")).toContain("- coder:");
    // Before pausing, the same message goes to the Coder.
    expect(routeTask(defaultFlow(), "code").id).toBe("coder");
  });

  it("resumes to exactly the agent it was, and survives a save", () => {
    const paused = ok(setAgentPaused(defaultFlow(), "tester", true));
    const saved = parseFlow(JSON.parse(JSON.stringify(paused)));
    expect(saved?.agents.find((agent) => agent.id === "tester")?.paused).toBe(true);
    const resumed = ok(setAgentPaused(saved!, "tester", false));
    expect(resumed.agents.find((agent) => agent.id === "tester")).toEqual(defaultFlow().agents.find((agent) => agent.id === "tester"));
  });

  it("never pauses the entry agent", () => {
    const flow = defaultFlow();
    const refused = setAgentPaused(flow, flow.entry, true);
    expect(refused.ok).toBe(false);
    const fromFile = parseFlow({ ...flow, agents: flow.agents.map((agent) => agent.id === flow.entry ? { ...agent, paused: true } : agent) });
    const entry = fromFile!.agents.find((agent) => agent.id === flow.entry)!;
    expect(entry.paused).toBeUndefined();
    expect(agentActive(fromFile!, entry)).toBe(true);
  });

  it("drops a consult link when either end is paused", () => {
    const flow = ok(setAgentPaused(defaultFlow(), "researcher", true));
    expect(flowContext(flow, "what does this function do?")).not.toMatch(/can ask/);
    expect(flowContext(defaultFlow(), "what does this function do?")).toMatch(/can ask/);
  });
});
