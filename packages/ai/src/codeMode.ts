/**
 * Code mode (2026-11-30): the agent writes one short script instead of many tool calls.
 *
 * The idea is Anthropic's "code execution with MCP" and Cloudflare's "Code Mode". A model that
 * reads twelve files to count something carries all twelve files through its context, and
 * pays for them again on every later step. Given the tools as typed functions inside a script,
 * it reads them in the sandbox, keeps what matters, and prints a paragraph - only what the script
 * prints comes back. Loops, filters and retries stay in code instead of becoming model turns.
 *
 * This file is the pure half: the `run_code` definition, the typed API the script can read
 * (`api.describe`, `api.list`), the limits, and the clipping of what comes back. The sandbox that
 * runs the script lives with the host (apps/desktop/src/main/codeSandbox.ts), and the agent loop
 * (agent.ts) routes every call a script makes through the same path as a direct call - the same
 * runner, so the same tool rules, hooks, approvals, Full access checks and Undo checkpoint.
 */
import { LOAD_TOOLS_NAME, summary } from "./toolLoading.ts";
import type { ToolDefinition, ToolRunResult } from "./types.ts";

export const RUN_CODE_NAME = "run_code";

/** The setting that turns code mode on or off (Settings > AI). */
export const CODE_MODE_SETTING = "adcode.ai.codeMode";

/** On unless switched off: the benchmark in docs/code-mode-2026-11-30.md decided it. */
export const CODE_MODE_DEFAULT = true;

/** Whether a settings value means code mode is on. */
export function codeModeOn(value: unknown): boolean {
  return typeof value === "boolean" ? value : CODE_MODE_DEFAULT;
}

export interface CodeLimits {
  /** Wall time for the whole script, tool calls included. */
  readonly timeoutMs: number;
  /** Most a script may ask for with timeout_seconds. */
  readonly maxTimeoutMs: number;
  /** The script's heap. Tool results it holds count against it. */
  readonly memoryBytes: number;
  /** Most tool calls one script may make. */
  readonly maxCalls: number;
  /** Most characters of output that come back into the conversation. */
  readonly outputChars: number;
}

export const CODE_LIMITS: CodeLimits = {
  timeoutMs: 30_000,
  maxTimeoutMs: 120_000,
  memoryBytes: 64 * 1024 * 1024,
  maxCalls: 200,
  outputChars: 6_000,
};

/**
 * Tools a script may not call. Itself and the tool loader belong to the loop; the rest wait for
 * the person, draw in the chat, or start other agents - one step each, never bulk work, and each
 * is better seen as its own card than buried in a script.
 */
const NOT_FROM_CODE: ReadonlySet<string> = new Set([
  RUN_CODE_NAME,
  LOAD_TOOLS_NAME,
  "ask_user",
  "update_plan",
  "open_preview",
  "delegate_task",
  "fork_chats",
  "wait_for_chat_forks",
  "send_chat_message",
  "read_chat_messages",
  "list_chat_forks",
  "stop_chat",
  "create_agent",
  "customize_adcode",
  "manage_agent_flow",
]);

/** The tools a script can call: everything the agent has, minus the ones above. */
export function scriptableTools(tools: readonly ToolDefinition[]): ToolDefinition[] {
  return tools.filter((tool) => !NOT_FROM_CODE.has(tool.name));
}

/** A name usable as a property: tool names are snake_case, MCP names may not be. */
const accessor = (name: string): string => (/^[A-Za-z_$][\w$]*$/.test(name) ? `tools.${name}` : `tools[${JSON.stringify(name)}]`);

/** A JSON Schema as a TypeScript type, deep enough for tool inputs. */
export function schemaType(schema: unknown, indent = ""): string {
  if (typeof schema !== "object" || schema === null) return "unknown";
  const node = schema as Record<string, unknown>;
  if (Array.isArray(node["enum"])) return node["enum"].map((value) => JSON.stringify(value)).join(" | ");
  const type = node["type"];
  if (Array.isArray(type)) return type.map((one) => schemaType({ ...node, type: one }, indent)).join(" | ");
  switch (type) {
    case "string": return "string";
    case "integer":
    case "number": return "number";
    case "boolean": return "boolean";
    case "null": return "null";
    case "array": {
      const item = schemaType(node["items"], indent);
      return /[|&{]/.test(item) ? `Array<${item}>` : `${item}[]`;
    }
    case "object":
    default: {
      const properties = typeof node["properties"] === "object" && node["properties"] !== null ? node["properties"] as Record<string, unknown> : null;
      if (properties === null || Object.keys(properties).length === 0) return type === "object" ? "Record<string, unknown>" : "unknown";
      const required = new Set(Array.isArray(node["required"]) ? node["required"].filter((key): key is string => typeof key === "string") : []);
      const inner = `${indent}  `;
      const lines = Object.entries(properties).map(([key, value]) => {
        const described = typeof value === "object" && value !== null && typeof (value as Record<string, unknown>)["description"] === "string"
          ? `${inner}/** ${String((value as Record<string, unknown>)["description"]).replace(/\*\//g, "* /")} */\n`
          : "";
        const name = /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
        return `${described}${inner}${name}${required.has(key) ? "" : "?"}: ${schemaType(value, inner)};`;
      });
      return `{\n${lines.join("\n")}\n${indent}}`;
    }
  }
}

/** One tool as the script sees it: a typed async function that resolves to the tool's text. */
export function declarationFor(tool: ToolDefinition): string {
  const input = schemaType(tool.inputSchema);
  const optional = !Array.isArray(tool.inputSchema["required"]) || (tool.inputSchema["required"] as unknown[]).length === 0;
  return [
    `/** ${tool.description.replace(/\*\//g, "* /")} */`,
    `${accessor(tool.name)}(input${optional ? "?" : ""}: ${input}): Promise<string>;`,
  ].join("\n");
}

/** The typed API a script reads on demand, so no tool's schema is sent until it is wanted. */
export interface CodeApi {
  /** Matching tools, one line each: name and what it is for. An empty query lists them all. */
  list(query: string): string;
  /** A tool's full TypeScript signature, or a note naming the closest ones. */
  describe(name: string): string;
}

export function codeApi(tools: readonly ToolDefinition[]): CodeApi {
  const line = (tool: ToolDefinition): string => `${tool.name}: ${summary(tool.description)}`;
  return {
    list(query) {
      const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 0);
      const found = tools.filter((tool) => {
        const text = `${tool.name} ${tool.description}`.toLowerCase();
        return words.every((word) => text.includes(word));
      });
      return found.length === 0 ? `No tool matches ${JSON.stringify(query)}. api.list("") lists every tool.` : found.map(line).join("\n");
    },
    describe(name) {
      const tool = tools.find((one) => one.name === name);
      if (tool !== undefined) return declarationFor(tool);
      const near = tools.filter((one) => one.name.includes(name) || name.includes(one.name)).map((one) => one.name);
      return `No tool named ${JSON.stringify(name)}.${near.length > 0 ? ` Did you mean ${near.join(", ")}?` : ""} api.list("") lists every tool.`;
    },
  };
}

/**
 * The tool's description. Every token here rides on every request of every conversation, so it
 * says only what the model cannot guess: the call shape, that only printed output returns, the
 * limits, and where the rest of the API is. Tool names are not listed - the model already sees
 * the core tools, and `api.list()` names the rest (measured: the list cost 120 tokens a request).
 */
const ENVIRONMENT = [
  "Run a JS/TS script calling your tools: `await tools.read_file({ path })` gives its text or throws.",
  "Only console.log output and the return value come back (6,000 chars). Calls are approved as if direct.",
  "No imports or network; 30 s, 64 MB. api.list(\"word\") and api.describe(\"name\") show tools.",
].join(" ");

/** The `run_code` tool. `tools` is what scripts can call; their names are found with api.list. */
export function runCodeDefinition(_tools: readonly ToolDefinition[], _limits: CodeLimits = CODE_LIMITS): ToolDefinition {
  return {
    name: RUN_CODE_NAME,
    description: ENVIRONMENT,
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string" },
        // Seconds, at most limits.maxTimeoutMs; unadvertised beyond its name to keep the definition small.
        timeout_seconds: { type: "integer" },
      },
      required: ["code"],
    },
    // A script can call tools that change things; each of those is checked on its own.
    mutating: true,
  };
}

/** The system prompt's line on when to reach for it, sent only while code mode is on. */
export const CODE_MODE_GUIDANCE =
  "Use run_code to read, search or filter many files, printing only what you need; do single reads and edits directly.";

/* ── What comes back ─────────────────────────────────────────────────────── */

/** Text cut to `max` characters: the start and the end, with a note saying how much went. */
export function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  const note = (cut: number) => `\n... [${cut.toLocaleString("en-US")} characters cut - print less, or filter in the script] ...\n`;
  const room = Math.max(0, max - note(text.length).length);
  const head = Math.ceil(room * 0.7);
  const tail = room - head;
  const cut = text.length - head - tail;
  return `${text.slice(0, head)}${note(cut)}${tail > 0 ? text.slice(text.length - tail) : ""}`;
}

/** One tool call a script made, for the summary line and the trace. */
export interface ScriptCall {
  readonly name: string;
  readonly isError: boolean;
}

export interface CodeRunOutcome {
  /** Everything printed, in order. */
  readonly output: string;
  /** The returned value as JSON (or text), when there was one. */
  readonly value?: string;
  /** Why the script stopped early: it threw, ran out of time or memory, or was stopped. */
  readonly error?: string;
  readonly timedOut?: boolean;
}

/** The tool result the model reads: output, value, error, and one line on the calls made. */
export function formatCodeResult(outcome: CodeRunOutcome, calls: readonly ScriptCall[], limits: CodeLimits = CODE_LIMITS): ToolRunResult {
  const parts: string[] = [];
  if (outcome.output.trim().length > 0) parts.push(outcome.output.replace(/\s+$/, ""));
  if (outcome.value !== undefined) parts.push(`Returned: ${outcome.value}`);
  if (outcome.error !== undefined) parts.push(`Error: ${outcome.error}`);
  if (parts.length === 0) parts.push("The script printed nothing and returned nothing. Print what you need with console.log.");
  const body = clipText(parts.join("\n"), limits.outputChars);
  return { content: `${body}\n${describeCalls(calls)}`, isError: outcome.error !== undefined };
}

/** "Tool calls: read_file x3, search x1 (1 failed)." */
export function describeCalls(calls: readonly ScriptCall[]): string {
  if (calls.length === 0) return "Tool calls: none.";
  const counts = new Map<string, number>();
  for (const call of calls) counts.set(call.name, (counts.get(call.name) ?? 0) + 1);
  const failed = calls.filter((call) => call.isError).length;
  return `Tool calls: ${[...counts].map(([name, count]) => `${name} x${count}`).join(", ")}${failed > 0 ? ` (${failed} failed)` : ""}.`;
}

/* ── The sandbox the host provides ───────────────────────────────────────── */

export interface CodeJob {
  readonly code: string;
  /** The names `tools.<name>` resolves; any other name rejects. */
  readonly tools: readonly string[];
  readonly api: CodeApi;
  /**
   * Run one tool call exactly as a direct call would run. `signal` is the script's own: the
   * sandbox aborts it when the script times out or ends with calls still in flight.
   */
  call(name: string, input: Record<string, unknown>, signal: AbortSignal): Promise<ToolRunResult>;
  readonly timeoutMs: number;
  readonly memoryBytes: number;
  readonly maxCalls: number;
  readonly signal: AbortSignal;
}

/** Runs one script, isolated: no imports, no network, no files, only `job.call`. */
export interface CodeSandbox {
  run(job: CodeJob): Promise<CodeRunOutcome>;
}

/** The timeout a call asked for, inside the limits. */
export function scriptTimeout(input: Record<string, unknown>, limits: CodeLimits = CODE_LIMITS): number {
  const asked = input["timeout_seconds"];
  if (typeof asked !== "number" || !Number.isFinite(asked) || asked <= 0) return limits.timeoutMs;
  return Math.min(limits.maxTimeoutMs, Math.round(asked * 1000));
}
