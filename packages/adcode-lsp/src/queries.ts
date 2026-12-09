/**
 * Turns the replies to hover and completion requests into small, checked shapes.
 *
 * A reply is arbitrary JSON from a subprocess. It is validated here, once, so nothing past this
 * point has to wonder whether `contents` is a string, a list, or a `{ kind, value }` object (all
 * three are legal), or whether a completion carries an edit or only a label.
 */
import type { LspCompletionItem, LspRange } from "./protocol.ts";
import { toEditorColumn, toEditorLine } from "./protocol.ts";

/** The most completions sent to the editor; a server may answer with thousands. */
export const MAX_COMPLETIONS = 50;

export interface EditorCompletion {
  readonly label: string;
  /** A short name for the kind of thing it is ("function", "variable", ...), or "text". */
  readonly kind: string;
  readonly detail?: string;
  /** What to insert, with snippet syntax already reduced to plain text. */
  readonly insertText: string;
  /** The range to replace, one-based. Absent: replace the word before the caret. */
  readonly replace?: {
    readonly startLine: number;
    readonly startColumn: number;
    readonly endLine: number;
    readonly endColumn: number;
  };
}

function markedString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value !== "object" || value === null) return null;
  const { value: text, language } = value as { value?: unknown; language?: unknown };
  if (typeof text !== "string") return null;
  // `MarkedString` is `{ language, value }`: a code sample, not prose.
  return typeof language === "string" ? "```" + language + "\n" + text + "\n```" : text;
}

/**
 * The text of a hover reply, or null when there is nothing to show.
 *
 * Kept as the markdown the server sent: a type signature arrives as a fenced block, and that is
 * how a person expects to read it.
 */
export function toHoverText(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null) return null;
  const contents = (raw as { contents?: unknown }).contents;
  const parts = (Array.isArray(contents) ? contents : [contents])
    .map(markedString)
    .filter((part): part is string => part !== null && part.trim().length > 0);
  if (parts.length === 0) return null;
  return parts.join("\n\n").trim();
}

const KIND_NAMES: Readonly<Record<number, string>> = {
  1: "text",
  2: "method",
  3: "function",
  4: "constructor",
  5: "field",
  6: "variable",
  7: "class",
  8: "interface",
  9: "module",
  10: "property",
  11: "unit",
  12: "value",
  13: "enum",
  14: "keyword",
  15: "snippet",
  16: "color",
  17: "file",
  18: "reference",
  19: "folder",
  20: "enum member",
  21: "constant",
  22: "struct",
  23: "event",
  24: "operator",
  25: "type parameter",
};

/** `${1:name}` and `$0` become `name` and nothing; a snippet is not literal text. */
export function snippetToPlainText(snippet: string): string {
  return snippet
    .replace(/\$\{\d+:([^}]*)\}/g, "$1")
    .replace(/\$\{\d+\|([^,|}]*)[^}]*\}/g, "$1")
    .replace(/\$\{\d+\}/g, "")
    .replace(/\$\d+/g, "");
}

function documentationText(item: LspCompletionItem): string | undefined {
  const doc = item.documentation;
  if (typeof doc === "string") return doc;
  return doc?.value;
}

function rangeOf(range: LspRange): NonNullable<EditorCompletion["replace"]> {
  return {
    startLine: toEditorLine(range.start.line),
    startColumn: toEditorColumn(range.start.character),
    endLine: toEditorLine(range.end.line),
    endColumn: toEditorColumn(range.end.character),
  };
}

function isRange(value: unknown): value is LspRange {
  if (typeof value !== "object" || value === null) return false;
  const { start, end } = value as { start?: unknown; end?: unknown };
  const isPos = (p: unknown): boolean =>
    typeof p === "object" &&
    p !== null &&
    typeof (p as { line?: unknown }).line === "number" &&
    typeof (p as { character?: unknown }).character === "number";
  return isPos(start) && isPos(end);
}

/**
 * Validate a completion reply: the best {@link MAX_COMPLETIONS}, ordered the way the server asked.
 * Null means the server had no answer; an empty list means it answered with nothing to offer.
 */
export function toCompletions(raw: unknown): EditorCompletion[] | null {
  if (raw === null || raw === undefined) return null;
  const list = Array.isArray(raw) ? raw : (raw as { items?: unknown }).items;
  if (!Array.isArray(list)) return null;

  const items = list.filter(
    (entry): entry is LspCompletionItem =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as { label?: unknown }).label === "string",
  );

  items.sort((a, b) => (a.sortText ?? a.label).localeCompare(b.sortText ?? b.label));

  return items.slice(0, MAX_COMPLETIONS).map((item) => {
    const raw = item.textEdit?.newText ?? item.insertText ?? item.label;
    const detail = item.detail ?? documentationText(item);
    return {
      label: item.label,
      kind: KIND_NAMES[item.kind ?? 1] ?? "text",
      ...(detail === undefined ? {} : { detail }),
      insertText: item.insertTextFormat === 2 ? snippetToPlainText(raw) : raw,
      ...(item.textEdit !== undefined && isRange(item.textEdit.range)
        ? { replace: rangeOf(item.textEdit.range) }
        : {}),
    };
  });
}
