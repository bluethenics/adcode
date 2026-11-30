import type { UI } from "../tui/ui.ts";
import { wrapPlain } from "../tui/ansi.ts";
import type { PlanStep, ToolPart, TurnPart } from "../agent/turn.ts";
import type { SavedToolPart } from "../agent/turn.ts";
import { formatDuration } from "../util/format.ts";
import { renderMarkdown } from "./markdown.ts";

/**
 * How an agent's work reads in the terminal.
 *
 * One row per tool call, a verb and its target - `→ Read src/app.ts`, `$ npm test` - with the
 * edit's diff under it and a command's output tail when it matters. The glyph says what kind
 * of thing happened at a glance: arrows for files, a star for searches, a dollar for
 * commands. Shared by the full-screen app and `adcode run`, so both read the same.
 */

type ToolLike = Pick<ToolPart, "verb" | "target" | "status" | "summary" | "diff" | "output"> & { ms?: number };

function glyphFor(ui: UI, verb: string): string {
  const unicode = ui.unicode;
  switch (verb) {
    case "Read":
    case "List":
    case "Outline":
    case "Memory":
    case "Skill":
    case "ADCode":
    case "Inspect":
      return unicode ? "→" : "->";
    case "Grep":
    case "Glob":
      return unicode ? "✱" : "*";
    case "Edit":
    case "Write":
    case "Move":
    case "Delete":
      return unicode ? "←" : "<-";
    case "$":
    case "Output":
    case "Stop":
    case "Checks":
      return "$";
    case "Fetch":
      return "%";
    case "Todo":
      return unicode ? "⚙" : "#";
    case "Task":
      return unicode ? "◉" : "o";
    case "MCP":
      return unicode ? "⬡" : "+";
    case "Question":
      return "?";
    default:
      return unicode ? "•" : "-";
  }
}

function toneFor(verb: string): string {
  if (verb === "Edit" || verb === "Write") return "success";
  if (verb === "Delete") return "danger";
  if (verb === "$" || verb === "Output" || verb === "Stop" || verb === "Checks") return "warning";
  if (verb === "Task" || verb === "MCP") return "info";
  return "accent";
}

function spinner(ui: UI): string {
  const frames = ui.glyphs.spinner;
  return frames[Math.floor(Date.now() / 90) % Math.max(1, frames.length)] ?? "-";
}

export interface ToolRenderOptions {
  readonly width: number;
  /** Show diffs and command output. Off with /details for a compact transcript. */
  readonly details: boolean;
  readonly indent?: string;
}

export function toolLines(ui: UI, part: ToolLike, options: ToolRenderOptions): string[] {
  const indent = options.indent ?? "  ";
  const room = Math.max(12, options.width - indent.length - 2);
  const glyph = part.status === "running" ? ui.paint(spinner(ui), "money") : ui.paint(glyphFor(ui, part.verb), toneFor(part.verb), { bold: true });
  const verb = part.verb === "$" ? "" : `${ui.paint(part.verb, "ink", { bold: true })} `;
  const failed = part.status === "error";
  const tail = [
    part.summary.length > 0 ? ui.paint(part.summary, failed ? "danger" : "faint") : "",
    part.ms !== undefined && part.ms >= 1500 && part.status !== "running" ? ui.paint(formatDuration(part.ms), "faint") : "",
    failed && part.summary.length === 0 ? ui.paint("failed", "danger") : "",
  ].filter((piece) => piece.length > 0);
  const targetRoom = Math.max(6, room - ui.visibleWidth(part.verb) - 4 - tail.reduce((sum, piece) => sum + ui.visibleWidth(piece) + 3, 0));
  const target = ui.paint(ui.truncateMiddle(part.target, targetRoom), part.verb === "$" ? "ink" : "muted");
  const lines = [`${indent}${glyph} ${verb}${target}${tail.length > 0 ? `  ${tail.join(ui.paint(` ${ui.glyphs.dot} `, "borderSoft"))}` : ""}`];
  if (!options.details) return lines;
  const bar = ui.paint(ui.glyphs.vertical, "borderSoft");
  for (const line of part.diff ?? []) {
    const tone = line.startsWith("+ ") ? "success" : line.startsWith("- ") ? "danger" : "faint";
    lines.push(`${indent}  ${bar} ${ui.paint(ui.truncate(line.replace(/\t/g, "  "), room - 2), tone)}`);
  }
  if ((part.output ?? "").length > 0) {
    const outputLines = (part.output ?? "").split("\n").filter((line, index, all) => line.trim().length > 0 || index < all.length - 1);
    const shown = outputLines.slice(-8);
    if (outputLines.length > shown.length) lines.push(`${indent}  ${bar} ${ui.paint(`${ui.glyphs.ellipsis} ${outputLines.length - shown.length} earlier lines`, "faint")}`);
    for (const line of shown) lines.push(`${indent}  ${bar} ${ui.paint(ui.truncate(line.replace(/\t/g, "  "), room - 2), failed ? "danger" : "faint")}`);
  }
  return lines;
}

export function savedToolLines(ui: UI, tools: readonly SavedToolPart[], options: ToolRenderOptions): string[] {
  return tools.flatMap((tool) => toolLines(ui, { ...tool, diff: tool.diff ?? [], output: tool.output ?? "" }, options));
}

export function planLines(ui: UI, steps: readonly PlanStep[], width: number, indent = "  "): string[] {
  return steps.map((step) => {
    const box = step.status === "done" ? (ui.unicode ? "[✓]" : "[x]") : step.status === "in_progress" ? (ui.unicode ? "[•]" : "[>]") : "[ ]";
    const tone = step.status === "done" ? "faint" : step.status === "in_progress" ? "money" : "muted";
    return `${indent}${ui.paint(box, tone, { bold: step.status === "in_progress" })} ${ui.paint(ui.truncate(step.step, Math.max(8, width - indent.length - 5)), tone)}`;
  });
}

function thoughtBlock(ui: UI, text: string, ms: number, active: boolean, width: number, indent: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  const wrapped = wrapPlain(trimmed, Math.max(8, width - indent.length - 4));
  const shown = active ? wrapped.slice(-4) : wrapped.slice(0, 3);
  const label = active ? "Thinking" : `Thought${ms > 0 ? ` for ${formatDuration(ms)}` : ""}`;
  const lines = [`${indent}${ui.paint(ui.glyphs.play, "faint")} ${ui.paint(label, "faint", { italic: true })}`];
  for (const line of shown) lines.push(`${indent}  ${ui.paint(line, "faint", { italic: true })}`);
  if (wrapped.length > shown.length && !active) lines.push(`${indent}  ${ui.paint(`${ui.glyphs.ellipsis} ${wrapped.length - shown.length} more lines`, "faint")}`);
  return lines;
}

export interface PartsRenderOptions extends ToolRenderOptions {
  readonly streaming: boolean;
  readonly caretOn: boolean;
  readonly thinking: boolean;
}

/** A whole live turn: text, thinking, tool rows and notices, in the order they happened. */
export function turnLines(ui: UI, parts: readonly TurnPart[], options: PartsRenderOptions): string[] {
  const indent = options.indent ?? "  ";
  const lines: string[] = [];
  let previous: TurnPart["kind"] | null = null;
  parts.forEach((part, index) => {
    const last = index === parts.length - 1;
    if (previous !== null && (part.kind !== "tool" || previous !== "tool")) lines.push("");
    previous = part.kind;
    switch (part.kind) {
      case "text": {
        const body = renderMarkdown(part.text.trim(), { ui, width: Math.max(8, options.width - indent.length - 2) });
        body.forEach((line, row) => {
          const caret = last && row === body.length - 1 && options.streaming && options.caretOn ? ui.paint(ui.glyphs.caret, "money") : "";
          lines.push(`${indent}${line}${caret}`);
        });
        break;
      }
      case "thinking":
        if (options.thinking || (last && options.streaming)) lines.push(...thoughtBlock(ui, part.text, part.ms, last && options.streaming && part.ms === 0, options.width, indent));
        else lines.pop();
        break;
      case "tool":
        lines.push(...toolLines(ui, part, options));
        break;
      case "notice":
        lines.push(`${indent}${ui.paint(part.tone === "danger" ? ui.glyphs.cross : part.tone === "warning" ? ui.glyphs.warning : ui.glyphs.spark, part.tone, { bold: true })} ${ui.paint(part.text, part.tone === "info" ? "muted" : part.tone)}`);
        break;
    }
  });
  return lines;
}
