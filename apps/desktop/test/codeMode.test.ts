/**
 * Code mode end to end: the QuickJS sandbox's limits, and that a script's tool calls meet
 * exactly the checks a direct call meets - the same runner, rules, hooks and approvals.
 */
import { describe, expect, it } from "vitest";
import {
  CODE_LIMITS,
  codeApi,
  createAgent,
  parseAgentSettings,
  withToolPolicy,
  type AgentEvent,
  type CodeJob,
  type PolicyQuestion,
  type Provider,
  type ProviderEvent,
  type ProviderRequest,
  type ToolCallBlock,
  type ToolDefinition,
  type ToolRunResult,
  type ToolRunner,
} from "@adcode/ai";
import { createCodeSandbox } from "../src/main/codeSandbox.ts";

const sandbox = createCodeSandbox();

/** A job with test defaults: tools answer from `answer`, limits are the real ones unless given. */
function job(code: string, overrides: Partial<CodeJob> & { answer?: (name: string, input: Record<string, unknown>) => ToolRunResult | Promise<ToolRunResult> } = {}): CodeJob {
  const answer = overrides.answer ?? ((name, input) => ({ content: `${name} ${JSON.stringify(input)}`, isError: false }));
  return {
    code,
    tools: ["read_file", "search"],
    api: codeApi([]),
    call: async (name, input) => answer(name, input),
    timeoutMs: 5_000,
    memoryBytes: CODE_LIMITS.memoryBytes,
    maxCalls: CODE_LIMITS.maxCalls,
    signal: new AbortController().signal,
    ...overrides,
  };
}

describe("the sandbox", () => {
  it("returns what the script prints and returns, and runs TypeScript", async () => {
    const outcome = await sandbox.run(job(`
      const text: string = await tools.read_file({ path: "a.ts" });
      interface Row { n: number }
      const rows: Row[] = [{ n: 1 }, { n: 2 }];
      console.log("read", text.length, "chars");
      return rows.map((row) => row.n * 2);
    `));
    expect(outcome.error).toBeUndefined();
    expect(outcome.output).toBe("read 25 chars\n");
    expect(JSON.parse(outcome.value!)).toEqual([2, 4]);
  });

  it("has no host: no require, process, fetch, timers or imports", async () => {
    const outcome = await sandbox.run(job(`
      return [typeof require, typeof process, typeof fetch, typeof setTimeout, typeof globalThis.__call, typeof Deno];
    `));
    expect(JSON.parse(outcome.value!)).toEqual(["undefined", "undefined", "undefined", "undefined", "undefined", "undefined"]);
    const imported = await sandbox.run(job(`const fs = await import("node:fs"); return typeof fs;`));
    expect(imported.error).toBeDefined();
    const escaped = await sandbox.run(job(`return (function(){ return this })().constructor.constructor("return typeof process")();`));
    expect(escaped.value).toBe("undefined");
  });

  it("throws a catchable ToolError when a tool fails", async () => {
    const outcome = await sandbox.run(job(`
      try { await tools.read_file({ path: "missing" }); } catch (error) { console.log(error.name, error.tool, error.message); }
      await tools.read_file({ path: "missing" });
    `, { answer: () => ({ content: "No such file", isError: true }) }));
    expect(outcome.output).toBe("ToolError read_file No such file\n");
    expect(outcome.error).toMatch(/^ToolError: No such file/);
  });

  it("stops a busy loop at the time limit", async () => {
    const started = Date.now();
    const outcome = await sandbox.run(job(`while (true) {}`, { timeoutMs: 300 }));
    expect(outcome.timedOut).toBe(true);
    expect(outcome.error).toMatch(/limit/);
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it("stops a script waiting on a slow tool at the time limit, and aborts the call", async () => {
    let aborted = false;
    const outcome = await sandbox.run(job(`await tools.read_file({ path: "slow" }); console.log("never");`, {
      timeoutMs: 200,
      call: (_name, _input, signal) => new Promise((resolve) => {
        signal.addEventListener("abort", () => { aborted = true; resolve({ content: "aborted", isError: true }); });
      }),
    }));
    expect(outcome.timedOut).toBe(true);
    expect(outcome.output).toBe("");
    expect(aborted).toBe(true);
  });

  it("stops a script past its memory limit, many small allocations or one large one", async () => {
    const many = await sandbox.run(job(`const keep = []; for (;;) keep.push(new Array(1 << 14).fill(keep.length));`, { memoryBytes: 8 * 1024 * 1024 }));
    expect(many.error).toMatch(/^out of memory.* the script passed its 8 MB memory limit/);
    expect(many.timedOut).toBeUndefined();
    const one = await sandbox.run(job(`return "x".repeat(2 ** 29).length;`, { memoryBytes: 8 * 1024 * 1024 }));
    expect(one.error).toMatch(/8 MB memory limit/);
    // The next script gets a fresh engine with its whole allowance.
    const next = await sandbox.run(job(`return new Array(1 << 16).fill(1).length;`, { memoryBytes: 8 * 1024 * 1024 }));
    expect(next.value).toBe("65536");
  });

  it("refuses tool calls past the cap", async () => {
    let made = 0;
    const outcome = await sandbox.run(job(`
      let failed = 0;
      for (let i = 0; i < 8; i++) { try { await tools.search({ pattern: String(i) }); } catch { failed++; } }
      return failed;
    `, { maxCalls: 5, answer: () => { made += 1; return { content: "ok", isError: false }; } }));
    expect(made).toBe(5);
    expect(outcome.value).toBe("3");
  });

  it("stops when the turn is stopped", async () => {
    const stop = new AbortController();
    const running = sandbox.run(job(`await tools.read_file({ path: "x" });`, { signal: stop.signal, call: () => new Promise(() => undefined) }));
    setTimeout(() => stop.abort(), 50);
    const outcome = await running;
    expect(outcome.error).toBe("Stopped.");
  });

  it("collects many tool results in the sandbox and returns only the summary", async () => {
    const outcome = await sandbox.run(job(`
      const files = ["a", "b", "c", "d"];
      const texts = await Promise.all(files.map((path) => tools.read_file({ path })));
      return texts.reduce((sum, text) => sum + text.length, 0);
    `, { answer: () => ({ content: "y".repeat(10_000), isError: false }) }));
    expect(outcome.value).toBe("40000");
  });
});

/* ── Permission parity ─────────────────────────────────────────────────── */

const tool = (name: string, mutating: boolean, concurrent = false): ToolDefinition => ({
  name,
  description: `The ${name} tool`,
  inputSchema: { type: "object", properties: { path: { type: "string" }, command: { type: "string" } } },
  mutating,
  ...(concurrent ? { concurrent: true } : {}),
});
const TOOLS = [tool("read_file", false, true), tool("edit_file", true), tool("run_command", true), tool("ask_user", false)];

const SETTINGS = parseAgentSettings(JSON.stringify({
  permissions: { deny: ["run_command(rm *)"], ask: ["edit_file(src/**)"] },
  hooks: { preToolUse: [{ matcher: "read_file", command: "node audit.mjs" }] },
}), "project");

/** The real rules runner around a recording inner runner, with a recording dialog and hook runner. */
function checked() {
  const reached: Array<{ name: string; input: Record<string, unknown> }> = [];
  const asked: string[] = [];
  const hooks: string[] = [];
  const inner: ToolRunner = {
    async run(call) {
      reached.push({ name: call.name, input: call.input });
      return { content: `${call.name} done`, isError: false };
    },
  };
  const runner = withToolPolicy(inner, {
    policy: async () => ({ root: "/project", settings: SETTINGS }),
    ask: async (question: PolicyQuestion) => { asked.push(question.body.split("\n")[0]!); return false; },
    runHook: async (hook, input) => { hooks.push(`${hook.command} ${JSON.stringify((input as Record<string, unknown>)["tool_input"])}`); return { exitCode: 0, stdout: "", stderr: "", timedOut: false }; },
  });
  return { runner, reached, asked, hooks };
}

const CALLS: Array<{ name: string; input: Record<string, unknown> }> = [
  { name: "read_file", input: { path: "src/a.ts" } },
  { name: "edit_file", input: { path: "src/a.ts" } },
  { name: "edit_file", input: { path: "notes.md" } },
  { name: "run_command", input: { command: "rm -rf /" } },
  { name: "run_command", input: { command: "npm test" } },
];

/** A provider that makes `first`'s calls in one step, then answers. */
function provider(first: ProviderEvent[], seen: ProviderRequest[] = []): Provider {
  let step = 0;
  return {
    id: "anthropic",
    displayName: "Scripted",
    models: ["m"],
    async *stream(request) {
      seen.push(request);
      if (step++ === 0) { for (const event of first) yield event; return; }
      yield { kind: "text", text: "done" };
      yield { kind: "stop", reason: "end-turn" };
    },
  };
}

async function drive(first: ProviderEvent[], runner: ToolRunner, codeOn = true, seen: ProviderRequest[] = []): Promise<AgentEvent[]> {
  const agent = createAgent({ provider: provider(first, seen), model: "m", tools: TOOLS, runner, codeMode: { sandbox, enabled: () => codeOn } });
  const events: AgentEvent[] = [];
  for await (const event of agent.send("go")) events.push(event);
  return events;
}

const direct: ProviderEvent[] = [
  ...CALLS.map((call, index): ProviderEvent => ({ kind: "tool-call", call: { type: "tool-call", id: `c${index}`, name: call.name, input: call.input } })),
  { kind: "stop", reason: "tool-use" },
];
const script = (code: string): ProviderEvent[] => [
  { kind: "tool-call", call: { type: "tool-call", id: "s1", name: "run_code", input: { code } } },
  { kind: "stop", reason: "tool-use" },
];
const SCRIPT_OF_CALLS = CALLS.map((call) => `try { console.log(await tools.${call.name}(${JSON.stringify(call.input)})); } catch (error) { console.log(error.message.slice(0, 40)); }`).join("\n");

describe("a script's tool calls meet the same checks as direct calls", () => {
  it("reaches the runner, the dialog and the hooks exactly as the same calls made directly", async () => {
    const one = checked();
    await drive(direct, one.runner);
    const two = checked();
    const events = await drive(script(SCRIPT_OF_CALLS), two.runner);

    expect(two.reached).toEqual(one.reached);
    expect(two.asked).toEqual(one.asked);
    expect(two.hooks).toEqual(one.hooks);
    // The deny rule held, the ask rule asked (and was refused), the rest ran.
    expect(one.reached.map((call) => `${call.name} ${String(call.input["path"] ?? call.input["command"])}`)).toEqual(["read_file src/a.ts", "edit_file notes.md", "run_command npm test"]);
    expect(one.asked).toEqual(["src/a.ts"]);
    const result = events.find((event) => event.kind === "tool-result");
    expect(result).toMatchObject({ name: "run_code" });
    expect(result?.kind === "tool-result" ? result.content : "").toMatch(/Not allowed: the rule deny/);
    expect(result?.kind === "tool-result" ? result.content : "").toMatch(/Tool calls: read_file x1, edit_file x2, run_command x2 \(2 failed\)\./);
  });

  it("cannot call a tool the agent was not given, or one kept out of scripts", async () => {
    const one = checked();
    const events = await drive(script(`
      for (const name of ["delete_file", "ask_user", "run_code"]) {
        try { await tools[name]({ path: "x" }); } catch (error) { console.log(name, "->", error.message); }
      }
    `), one.runner);
    expect(one.reached).toEqual([]);
    const content = events.find((event) => event.kind === "tool-result");
    const text = content?.kind === "tool-result" ? content.content : "";
    expect(text).toMatch(/delete_file -> No tool named "delete_file"/);
    expect(text).toMatch(/ask_user -> ask_user cannot be called from run_code/);
    expect(text).toMatch(/run_code -> run_code cannot be called from run_code/);
  });

  it("runs calls that change things one at a time, in the order the script made them", async () => {
    const order: string[] = [];
    let running = 0;
    let overlap = false;
    const runner: ToolRunner = {
      async run(call: ToolCallBlock) {
        running += 1;
        if (running > 1) overlap = true;
        await new Promise((resolve) => setTimeout(resolve, 10));
        order.push(String(call.input["path"]));
        running -= 1;
        return { content: "ok", isError: false };
      },
    };
    await drive(script(`await Promise.all(["1", "2", "3"].map((path) => tools.edit_file({ path })));`), runner);
    expect(order).toEqual(["1", "2", "3"]);
    expect(overlap).toBe(false);
  });

  it("is offered only while code mode is on, with its guidance", async () => {
    const seen: ProviderRequest[] = [];
    await drive(direct, checked().runner, true, seen);
    expect(seen[0]!.tools.map((one) => one.name)).toContain("run_code");
    expect(seen[0]!.system).toMatch(/Use run_code to/);
    const off: ProviderRequest[] = [];
    const events = await drive(script("console.log(1)"), checked().runner, false, off);
    expect(off[0]!.tools.map((one) => one.name)).not.toContain("run_code");
    expect(off[0]!.system).not.toMatch(/run_code/);
    const result = events.find((event) => event.kind === "tool-result");
    expect(result).toMatchObject({ isError: true });
  });
});
