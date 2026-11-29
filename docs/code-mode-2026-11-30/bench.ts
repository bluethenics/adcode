// Code mode token benchmark (docs/code-mode-2026-11-30.md).
//
// ADCode's real agent loop (createAgent), the chat's real tool list and deferred loading, the
// real file tools (createAiToolRunner) and the real QuickJS sandbox, driven by a scripted model
// that does the same work two ways: with one tool call per step (or every read in one step, the
// best case for direct calls), and with one run_code script. Nothing calls a real model; every
// request the agent sends is counted with the o200k tokenizer, as in the 14 November benchmark.
//
// Run: node build.mjs && TOKENIZER=<path to gpt-tokenizer/esm/encoding/o200k_base.js> node out/bench.mjs <project>
import { pathToFileURL } from "node:url";
import { createAgent } from "../../packages/ai/src/agent.ts";
import { BUILT_IN_TOOLS } from "../../packages/ai/src/tools.ts";
import { AUTO_FORK_GUIDANCE, CHAT_FORK_TOOLS } from "../../packages/ai/src/chatForks.ts";
import { DELEGATE_TASK } from "../../packages/ai/src/subagents.ts";
import { CREATE_AGENT } from "../../packages/ai/src/taskAgents.ts";
import { DEFERRED_TOOL_NAMES } from "../../packages/ai/src/toolLoading.ts";
import type { ContentBlock, Provider, ProviderEvent, ProviderRequest, ToolCallBlock } from "../../packages/ai/src/types.ts";
import { ASSISTANT_EXTENSION_TOOLS } from "../../apps/desktop/src/main/assistantControlsService.ts";
import { BUILTIN_SKILL_TOOL, builtinSkillGuidance } from "../../apps/desktop/src/main/builtinSkills.ts";
import { adcodeAppToolsFor } from "../../apps/desktop/src/main/adcodeAppTools.ts";
import { createAiToolRunner } from "../../apps/desktop/src/main/aiTools.ts";
import { aiWorkspaceContext } from "../../apps/desktop/src/main/aiWorkspaceContext.ts";
import { createCodeSandbox } from "../../apps/desktop/src/main/codeSandbox.ts";

const project = process.argv[2]!;
const { encode } = await import(pathToFileURL(process.env["TOKENIZER"]!).href) as { encode: (text: string) => number[] };
const count = (text: string): number => encode(text).length;

type Call = { readonly name: string; readonly input: Record<string, unknown> };
/** One model reply: tool calls, or (null) the final answer. */
type Step = readonly Call[] | null;

const ENTRIES = ["ads", "ai", "appearance", "community", "editing", "formatting", "git", "index", "language", "navigation", "privacy", "session", "structure", "updates", "workbench"].map((name) => `help/src/entries/${name}.ts`);
const MODULES = ["toolLoading", "codeMode", "compaction", "toolOutputPrune", "requestSize"].map((name) => `ai/src/${name}.ts`);
const read = (path: string): Call => ({ name: "read_file", input: { path, limit: 2000 } });

interface Task {
  readonly id: string;
  readonly ask: string;
  readonly sequential: readonly Step[];
  readonly parallel: readonly Step[];
  readonly code: readonly Step[];
}

const TASKS: readonly Task[] = [
  {
    id: "help-survey",
    ask: "How many help entries does each file in help/src/entries define, and which of them mention Full access?",
    sequential: [[{ name: "glob_files", input: { pattern: "help/src/entries/*.ts" } }], ...ENTRIES.map((path) => [read(path)]), null],
    parallel: [[{ name: "glob_files", input: { pattern: "help/src/entries/*.ts" } }], ENTRIES.map(read), null],
    code: [[{ name: "run_code", input: { code: [
      "const files = (await tools.glob_files({ pattern: \"help/src/entries/*.ts\" })).split(\"\\n\").filter((line) => line.endsWith(\".ts\"));",
      "for (const path of files) {",
      "  const text = await tools.read_file({ path, limit: 2000, line_numbers: false });",
      "  const entries = (text.match(/^\\s*id: \"/gm) ?? []).length;",
      "  const full = (text.match(/Full access/g) ?? []).length;",
      "  console.log(`${path}: ${entries} entries${full > 0 ? `, Full access x${full}` : \"\"}`);",
      "}",
    ].join("\n") } }], null],
  },
  {
    id: "mutating-tools",
    ask: "Which tools defined in ai/src/tools.ts are mutating?",
    sequential: [[read("ai/src/tools.ts")], null],
    parallel: [[read("ai/src/tools.ts")], null],
    code: [[{ name: "run_code", input: { code: [
      "const text = await tools.read_file({ path: \"ai/src/tools.ts\", limit: 2000, line_numbers: false });",
      "const found = [...text.matchAll(/name: \"(\\w+)\"[\\s\\S]*?mutating: (true|false)/g)].filter((match) => match[2] === \"true\").map((match) => match[1]);",
      "console.log(found.join(\", \"));",
    ].join("\n") } }], null],
  },
  {
    id: "exports-survey",
    ask: "List the exported functions of toolLoading.ts, codeMode.ts, compaction.ts, toolOutputPrune.ts and requestSize.ts in ai/src.",
    sequential: [...MODULES.map((path) => [read(path)]), null],
    parallel: [MODULES.map(read), null],
    code: [[{ name: "run_code", input: { code: [
      `for (const path of ${JSON.stringify(MODULES)}) {`,
      "  const text = await tools.read_file({ path, limit: 2000, line_numbers: false });",
      "  console.log(path + \": \" + [...text.matchAll(/^export (?:async )?function (\\w+)/gm)].map((match) => match[1]).join(\", \"));",
      "}",
    ].join("\n") } }], null],
  },
  {
    // Control: one read, where a script buys nothing. Code mode only adds its definition.
    id: "one-read",
    ask: "What does summary() in ai/src/toolLoading.ts do?",
    sequential: [[read("ai/src/toolLoading.ts")], null],
    parallel: [[read("ai/src/toolLoading.ts")], null],
    code: [[read("ai/src/toolLoading.ts")], null],
  },
];

const FINAL = "Done: here is what I found.";

/** Tokens in one request, counted as analyze.mjs counted the 14 November runs. */
function tokensOf(request: ProviderRequest): { system: number; tools: number; messages: number; total: number } {
  const system = count(request.system ?? "");
  const tools = count(JSON.stringify(request.tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema }))));
  const block = (one: ContentBlock): string => one.type === "text" ? one.text : one.type === "tool-call" ? `${one.name}${JSON.stringify(one.input)}` : one.type === "tool-result" ? one.content : "";
  const messages = request.messages.reduce((sum, message) => sum + count(message.content.map(block).join("\n")), 0);
  return { system, tools, messages, total: system + tools + messages };
}

function scripted(steps: readonly Step[], seen: ProviderRequest[]): Provider {
  let index = 0;
  let id = 0;
  return {
    id: "anthropic",
    displayName: "Bench",
    models: ["bench-model"],
    async *stream(request): AsyncIterable<ProviderEvent> {
      seen.push(request);
      const step = steps[index++] ?? null;
      if (step === null) {
        yield { kind: "text", text: FINAL };
        yield { kind: "stop", reason: "end-turn" };
        return;
      }
      for (const call of step) {
        const block: ToolCallBlock = { type: "tool-call", id: `call_${++id}`, name: call.name, input: call.input };
        yield { kind: "tool-call", call: block };
      }
      yield { kind: "stop", reason: "tool-use" };
    },
  };
}

const tools = [...BUILT_IN_TOOLS, ...ASSISTANT_EXTENSION_TOOLS, ...adcodeAppToolsFor({ browser: true, rooms: true }), BUILTIN_SKILL_TOOL, ...CHAT_FORK_TOOLS, DELEGATE_TASK, CREATE_AGENT];
const runner = createAiToolRunner({
  workspace: async () => ({ taskId: "", sandboxRoot: project, humanRoot: project }),
  directWrites: true,
  memory: () => null,
  writeSandboxFile: async () => { throw new Error("not in the benchmark"); },
  onProposedEdit: () => undefined,
} as never);
const sandbox = createCodeSandbox();
// The host context the 14 November harness sent, so first-request numbers compare with it.
const context = (): string => [aiWorkspaceContext(project, null, null, "direct"), "Live preview: not running. open_preview or view_page starts it.", builtinSkillGuidance(true), AUTO_FORK_GUIDANCE].join("\n");

async function run(task: Task, mode: "sequential" | "parallel" | "code") {
  const seen: ProviderRequest[] = [];
  const agent = createAgent({
    provider: scripted(task[mode], seen), model: "bench-model", tools, runner, context,
    deferredTools: DEFERRED_TOOL_NAMES,
    codeMode: { sandbox, enabled: () => mode === "code" },
  });
  const started = Date.now();
  const results: string[] = [];
  for await (const event of agent.send(task.ask)) {
    if (event.kind === "tool-result") results.push(`${event.name}${event.isError ? " (error)" : ""}: ${event.content.length} chars`);
    if (event.kind === "error") throw new Error(`${task.id}/${mode}: ${event.detail}`);
  }
  const counted = seen.map(tokensOf);
  return {
    requests: seen.length,
    first: counted[0]!,
    total: counted.reduce((sum, one) => sum + one.total, 0),
    perRequest: counted.map((one) => one.total),
    ms: Date.now() - started,
    results,
    codeOutput: mode === "code" ? agent.history().flatMap((message) => message.content).filter((block) => block.type === "tool-result").map((block) => block.type === "tool-result" ? block.content : "") : [],
  };
}

const report: Record<string, unknown> = {};
for (const task of TASKS) {
  const row: Record<string, unknown> = {};
  for (const mode of ["sequential", "parallel", "code"] as const) row[mode] = await run(task, mode);
  report[task.id] = row;
  const s = row["sequential"] as Awaited<ReturnType<typeof run>>;
  const p = row["parallel"] as Awaited<ReturnType<typeof run>>;
  const c = row["code"] as Awaited<ReturnType<typeof run>>;
  console.log(`${task.id.padEnd(15)} sequential ${s.total} (${s.requests} req)  parallel ${p.total} (${p.requests} req)  code ${c.total} (${c.requests} req, ${c.ms} ms)  first ${p.first.total} -> ${c.first.total}`);
}
console.log(JSON.stringify(report, null, 1));
