import type { AgentEvent, ToolCallBlock } from "@adcode/ai";

/**
 * One turn of the agent, as something to draw and to keep.
 *
 * The agent loop speaks in events; the transcript wants parts in the order they happened:
 * a paragraph, then "Read src/app.ts", then an edit with its diff, then more text. This turns
 * the first into the second, and is shared by the full-screen app and `adcode run`, so a
 * turn reads the same in both.
 */

export type ToolStatus = "running" | "done" | "error";

export interface ToolPart {
  readonly kind: "tool";
  readonly id: string;
  readonly name: string;
  /** "Read", "Edit", "$" - the verb, OpenCode-style. */
  readonly verb: string;
  /** The specifics: a path, a pattern, a command. */
  readonly target: string;
  status: ToolStatus;
  /** A short result line: "42 lines", "3 matches", "exit 0". */
  summary: string;
  /** Diff lines for edits ("+ added", "- removed"), at most a screenful. */
  readonly diff: readonly string[];
  /** Command output or an error, trimmed for display. */
  output: string;
  readonly startedAt: number;
  ms: number;
}

export interface TextPart {
  readonly kind: "text";
  text: string;
}

export interface ThinkingPart {
  readonly kind: "thinking";
  text: string;
  readonly startedAt: number;
  ms: number;
}

export interface NoticePart {
  readonly kind: "notice";
  readonly tone: "info" | "warning" | "danger";
  readonly text: string;
}

export type TurnPart = ToolPart | TextPart | ThinkingPart | NoticePart;

export interface PlanStep {
  readonly step: string;
  readonly status: "pending" | "in_progress" | "done";
}

export interface TurnUsage {
  input: number;
  output: number;
  cached: number;
  requests: number;
}

const MAX_DIFF_LINES = 14;
const MAX_OUTPUT_CHARS = 1_600;

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function shorten(value: string, max = 96): string {
  const single = value.replace(/\s+/g, " ").trim();
  return single.length > max ? `${single.slice(0, max - 1)}…` : single;
}

function diffLines(oldText: string, newText: string): string[] {
  const before = oldText.split("\n");
  const after = newText.split("\n");
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let endBefore = before.length - 1;
  let endAfter = after.length - 1;
  while (endBefore >= start && endAfter >= start && before[endBefore] === after[endAfter]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return [
    ...before.slice(start, endBefore + 1).map((line) => `- ${line}`),
    ...after.slice(start, endAfter + 1).map((line) => `+ ${line}`),
  ];
}

/** The verb, target and diff a tool call is shown with. */
export function describeTool(call: ToolCallBlock): { verb: string; target: string; diff: string[] } {
  const input = call.input;
  const path = text(input["path"]);
  switch (call.name) {
    case "read_file": {
      const offset = typeof input["offset"] === "number" ? input["offset"] : null;
      const limit = typeof input["limit"] === "number" ? input["limit"] : null;
      const range = offset === null ? "" : `:${offset}${limit === null ? "" : `-${offset + limit - 1}`}`;
      return { verb: "Read", target: `${path}${range}`, diff: [] };
    }
    case "list_files":
      return { verb: "List", target: path.length > 0 ? path : ".", diff: [] };
    case "search":
      return { verb: "Grep", target: `"${shorten(text(input["pattern"]), 60)}"${text(input["include"]).length > 0 ? ` in ${text(input["include"])}` : ""}`, diff: [] };
    case "glob_files":
      return { verb: "Glob", target: text(input["pattern"]), diff: [] };
    case "get_outline":
      return { verb: "Outline", target: path, diff: [] };
    case "edit_file": {
      const edits = Array.isArray(input["edits"])
        ? (input["edits"] as unknown[]).map((one) => (typeof one === "object" && one !== null ? (one as Record<string, unknown>) : {}))
        : [input];
      const diff = edits.flatMap((one) => diffLines(text(one["old_string"]), text(one["new_string"])));
      return { verb: "Edit", target: path, diff };
    }
    case "propose_edit": {
      const contents = text(input["contents"]);
      const lines = contents.split("\n");
      return { verb: "Write", target: path, diff: lines.map((line) => `+ ${line}`) };
    }
    case "move_file":
      return { verb: "Move", target: `${text(input["from"])} → ${text(input["to"])}`, diff: [] };
    case "delete_file":
      return { verb: "Delete", target: path, diff: [] };
    case "run_command":
      return { verb: "$", target: shorten(text(input["command"]), 140) + (input["background"] === true ? "  (background)" : ""), diff: [] };
    case "command_output":
      return { verb: "Output", target: text(input["id"]), diff: [] };
    case "stop_command":
      return { verb: "Stop", target: text(input["id"]), diff: [] };
    case "fetch_url":
      return { verb: "Fetch", target: text(input["url"]), diff: [] };
    case "update_plan":
      return { verb: "Todo", target: "", diff: [] };
    case "ask_user":
      return { verb: "Question", target: "", diff: [] };
    case "project_context":
      return { verb: "Memory", target: "project context", diff: [] };
    case "memory_search":
      return { verb: "Memory", target: `search "${shorten(text(input["query"]), 50)}"`, diff: [] };
    case "memory_write":
      return { verb: "Memory", target: `save ${text(input["name"])}`, diff: [] };
    case "delegate_task": {
      const tasks = Array.isArray(input["tasks"]) ? input["tasks"].length : 1;
      return { verb: "Task", target: `${tasks} helper${tasks === 1 ? "" : "s"}`, diff: [] };
    }
    case "load_skill":
      return { verb: "Skill", target: text(input["name"]), diff: [] };
    case "adcode_features":
      return { verb: "ADCode", target: `"${shorten(text(input["query"]), 50)}"`, diff: [] };
    case "inspect_project":
      return { verb: "Inspect", target: "project", diff: [] };
    case "run_project_checks":
      return { verb: "Checks", target: "project", diff: [] };
    default: {
      if (call.name.startsWith("mcp__")) {
        const [, server = "", ...tool] = call.name.split("__");
        return { verb: "MCP", target: `${server} · ${tool.join("__")}`, diff: [] };
      }
      return { verb: call.name, target: shorten(JSON.stringify(input), 80), diff: [] };
    }
  }
}

function summarize(name: string, content: string, isError: boolean): string {
  if (isError) return shorten(content.split("\n")[0] ?? "failed", 90);
  const lines = content.length === 0 ? 0 : content.split("\n").length;
  switch (name) {
    case "read_file":
      return `${lines} line${lines === 1 ? "" : "s"}`;
    case "search": {
      const match = /(\d+) match/.exec(content);
      return match !== null ? `${match[1]} matches` : `${lines} line${lines === 1 ? "" : "s"}`;
    }
    case "glob_files":
    case "list_files":
      return `${lines} entr${lines === 1 ? "y" : "ies"}`;
    case "run_command": {
      const code = /exit(?:ed with)?(?: code)? (-?\d+)/i.exec(content);
      return code !== null ? `exit ${code[1]}` : /background/i.test(content) ? "started" : "done";
    }
    default:
      return "";
  }
}

function outputFor(name: string, content: string, isError: boolean): string {
  if (!isError && name !== "run_command" && name !== "command_output" && name !== "delegate_task") return "";
  const trimmed = content.trim();
  if (trimmed.length <= MAX_OUTPUT_CHARS) return trimmed;
  return `…${trimmed.slice(trimmed.length - MAX_OUTPUT_CHARS)}`;
}

/** `update_plan` input as steps, accepting "completed" for done like the desktop does. */
export function parsePlanSteps(input: Record<string, unknown>): PlanStep[] | null {
  const steps = input["steps"];
  if (!Array.isArray(steps)) return null;
  const parsed: PlanStep[] = [];
  for (const raw of steps) {
    const record = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    const step = text(record["step"]).trim();
    const status = record["status"] === "completed" ? "done" : record["status"];
    if (step.length === 0 || (status !== "pending" && status !== "in_progress" && status !== "done")) continue;
    parsed.push({ step, status });
  }
  return parsed;
}

export class TurnRecorder {
  readonly parts: TurnPart[] = [];
  readonly usage: TurnUsage = { input: 0, output: 0, cached: 0, requests: 0 };
  plan: PlanStep[] | null = null;
  context: { tokens: number; window: number } | null = null;
  /** The provider declined, the loop failed, or the person stopped it. */
  ended: "done" | "error" | "refused" | "cancelled" = "done";
  error: string | null = null;
  thinking = false;
  readonly #tools = new Map<string, ToolPart>();
  readonly #listeners: Array<(event: AgentEvent) => void> = [];

  onEvent(listener: (event: AgentEvent) => void): void {
    this.#listeners.push(listener);
  }

  /** All text the turn produced, joined, for one-shot output and the saved message. */
  text(): string {
    return this.parts.filter((part): part is TextPart => part.kind === "text").map((part) => part.text).join("\n\n").trim();
  }

  tools(): ToolPart[] {
    return this.parts.filter((part): part is ToolPart => part.kind === "tool");
  }

  #last(): TurnPart | undefined {
    return this.parts[this.parts.length - 1];
  }

  push(event: AgentEvent): void {
    switch (event.kind) {
      case "text": {
        this.#closeThinking();
        const last = this.#last();
        if (last?.kind === "text") last.text += event.text;
        else if (event.text.trim().length > 0 || (last !== undefined && last.kind !== "tool")) this.parts.push({ kind: "text", text: event.text.replace(/^\n+/, "") });
        break;
      }
      case "thinking": {
        const last = this.#last();
        this.thinking = true;
        if (last?.kind === "thinking" && last.ms === 0) last.text += event.text;
        else this.parts.push({ kind: "thinking", text: event.text, startedAt: Date.now(), ms: 0 });
        break;
      }
      case "tool-call": {
        this.#closeThinking();
        const shown = describeTool(event.call);
        const part: ToolPart = {
          kind: "tool",
          id: event.call.id,
          name: event.call.name,
          verb: shown.verb,
          target: shown.target,
          status: "running",
          summary: "",
          diff: shown.diff.slice(0, MAX_DIFF_LINES).concat(shown.diff.length > MAX_DIFF_LINES ? [`… ${shown.diff.length - MAX_DIFF_LINES} more lines`] : []),
          output: "",
          startedAt: Date.now(),
          ms: 0,
        };
        if (event.call.name === "update_plan") {
          const steps = parsePlanSteps(event.call.input);
          if (steps !== null) this.plan = steps;
        }
        this.#tools.set(part.id, part);
        this.parts.push(part);
        break;
      }
      case "tool-result": {
        const part = this.#tools.get(event.toolCallId);
        if (part === undefined) break;
        part.status = event.isError ? "error" : "done";
        part.ms = Date.now() - part.startedAt;
        part.summary = summarize(part.name, event.content, event.isError);
        part.output = outputFor(part.name, event.content, event.isError);
        break;
      }
      case "status":
        break;
      case "compacting":
        this.parts.push({ kind: "notice", tone: "info", text: "Compacting the older part of the conversation to make room…" });
        break;
      case "compacted":
        this.parts.push({ kind: "notice", tone: "info", text: `Conversation compacted: about ${Math.round(event.before / 1000)}k → ${Math.round(event.after / 1000)}k tokens.` });
        break;
      case "context":
        this.context = { tokens: event.tokens, window: event.contextWindow };
        break;
      case "usage":
        this.usage.input += event.inputTokens;
        this.usage.output += event.outputTokens;
        this.usage.cached += event.cachedTokens ?? 0;
        this.usage.requests += 1;
        break;
      case "refusal":
        this.ended = "refused";
        this.error = event.detail;
        this.parts.push({ kind: "notice", tone: "warning", text: `The provider declined: ${event.detail}` });
        break;
      case "error":
        this.ended = "error";
        this.error = event.detail;
        this.parts.push({ kind: "notice", tone: "danger", text: event.detail });
        break;
      case "cancelled":
        this.ended = "cancelled";
        for (const part of this.#tools.values()) if (part.status === "running") part.status = "error";
        break;
      case "turn-end":
        this.#closeThinking();
        break;
      default:
        break;
    }
    for (const listener of this.#listeners) listener(event);
  }

  #closeThinking(): void {
    this.thinking = false;
    const last = this.#last();
    if (last?.kind === "thinking" && last.ms === 0) last.ms = Math.max(1, Date.now() - last.startedAt);
  }
}

/** What a saved transcript keeps of a turn's tools: enough to redraw the rows. */
export interface SavedToolPart {
  readonly verb: string;
  readonly target: string;
  readonly status: ToolStatus;
  readonly summary: string;
  readonly diff?: readonly string[];
  readonly output?: string;
}

export function saveParts(parts: readonly TurnPart[]): SavedToolPart[] {
  return parts
    .filter((part): part is ToolPart => part.kind === "tool")
    .map((part) => ({
      verb: part.verb,
      target: part.target,
      status: part.status === "running" ? "error" : part.status,
      summary: part.summary,
      ...(part.diff.length > 0 ? { diff: part.diff } : {}),
      ...(part.output.length > 0 ? { output: part.output.slice(-600) } : {}),
    }));
}
