/**
 * Turns the replies to hover and completion requests into small, checked shapes.
 *
 * A reply is arbitrary JSON from a subprocess. It is validated here, once, so nothing past this
 * point has to wonder whether `contents` is a string, a list, or a `{ kind, value }` object (all
 * three are legal), or whether a completion carries an edit or only a label.
 */
import type { LspCompletionItem, LspRange } from "./protocol.ts";
import type { EditorTextEdit } from "./protocol.ts";
import { toEditorColumn, toEditorLine, uriKey } from "./protocol.ts";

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
 * A server returns every name in scope and leaves narrowing to the client, so only entries that
 * begin with `prefix` (the word being typed, any case) are kept, before the cap is applied.
 * Null means the server had no answer; an empty list means it answered with nothing to offer.
 */
export function toCompletions(raw: unknown, prefix = ""): EditorCompletion[] | null {
  if (raw === null || raw === undefined) return null;
  const list = Array.isArray(raw) ? raw : (raw as { items?: unknown }).items;
  if (!Array.isArray(list)) return null;

  const items = list.filter(
    (entry): entry is LspCompletionItem =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as { label?: unknown }).label === "string",
  );

  const wanted = prefix.toLowerCase();
  const matching =
    wanted.length === 0
      ? items
      : items.filter((item) => (item.filterText ?? item.label).toLowerCase().startsWith(wanted));

  matching.sort((a, b) => (a.sortText ?? a.label).localeCompare(b.sortText ?? b.label));

  return matching.slice(0, MAX_COMPLETIONS).map((item) => {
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

/** One entry of a file's outline, flattened with its nesting depth. */
export interface EditorSymbol {
  readonly name: string;
  readonly kind: string;
  readonly detail?: string;
  readonly depth: number;
  /** One-based. */
  readonly line: number;
  readonly column: number;
}

/** The most symbols sent for one file. */
export const MAX_SYMBOLS = 500;

const SYMBOL_KIND_NAMES: Readonly<Record<number, string>> = {
  1: "file",
  2: "module",
  3: "namespace",
  4: "package",
  5: "class",
  6: "method",
  7: "property",
  8: "field",
  9: "constructor",
  10: "enum",
  11: "interface",
  12: "function",
  13: "variable",
  14: "constant",
  15: "string",
  16: "number",
  17: "boolean",
  18: "array",
  19: "object",
  20: "key",
  21: "null",
  22: "enum member",
  23: "struct",
  24: "event",
  25: "operator",
  26: "type parameter",
};

function startOf(range: unknown): { line: number; character: number } | null {
  if (!isRange(range)) return null;
  return range.start;
}

/**
 * Validate a document-symbol reply into a flat, ordered outline.
 *
 * A server answers with either a tree (`DocumentSymbol`, children nested) or a flat list
 * (`SymbolInformation`, a location and an optional container); both read the same here.
 * Null means no answer; an empty list means the file has no symbols.
 */
export function toSymbols(raw: unknown): EditorSymbol[] | null {
  if (!Array.isArray(raw)) return null;
  const out: EditorSymbol[] = [];

  const visit = (entry: unknown, depth: number): void => {
    if (out.length >= MAX_SYMBOLS || typeof entry !== "object" || entry === null) return;
    const symbol = entry as {
      name?: unknown;
      kind?: unknown;
      detail?: unknown;
      selectionRange?: unknown;
      range?: unknown;
      location?: { range?: unknown };
      children?: unknown;
    };
    if (typeof symbol.name !== "string") return;
    const at = startOf(symbol.selectionRange ?? symbol.range ?? symbol.location?.range);
    if (at === null) return;
    out.push({
      name: symbol.name,
      kind: SYMBOL_KIND_NAMES[typeof symbol.kind === "number" ? symbol.kind : 0] ?? "symbol",
      ...(typeof symbol.detail === "string" && symbol.detail.length > 0
        ? { detail: symbol.detail }
        : {}),
      depth,
      line: toEditorLine(at.line),
      column: toEditorColumn(at.character),
    });
    if (Array.isArray(symbol.children)) {
      for (const child of symbol.children) visit(child, depth + 1);
    }
  };

  for (const entry of raw) visit(entry, 0);
  if (out.length > 1 && raw.every((entry) => (entry as { location?: unknown }).location)) {
    out.sort((a, b) => a.line - b.line || a.column - b.column);
  }
  return out;
}

/** The identifier characters just before a one-based line and column of `text`. */
export function wordBeforePosition(text: string, line: number, column: number): string {
  const row = text.split("\n")[line - 1] ?? "";
  const before = row.slice(0, Math.max(0, column - 1));
  return /[\w$]*$/.exec(before)?.[0] ?? "";
}

function positionOk(value: unknown): value is { line: number; character: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { line?: unknown }).line === "number" &&
    typeof (value as { character?: unknown }).character === "number"
  );
}

function editsFrom(raw: unknown): EditorTextEdit[] {
  if (!Array.isArray(raw)) return [];
  const out: EditorTextEdit[] = [];
  for (const entry of raw) {
    const { range, newText } = (entry ?? {}) as { range?: unknown; newText?: unknown };
    if (typeof newText !== "string" || typeof range !== "object" || range === null) continue;
    const { start, end } = range as { start?: unknown; end?: unknown };
    if (!positionOk(start) || !positionOk(end)) continue;
    out.push({
      startLine: toEditorLine(start.line),
      startColumn: toEditorColumn(start.character),
      endLine: toEditorLine(end.line),
      endColumn: toEditorColumn(end.character),
      text: newText,
    });
  }
  return out;
}

/**
 * The text edits an "organize imports" code action makes to one document.
 *
 * A code-action reply is a list of commands and actions. The one wanted carries a workspace edit,
 * which a server writes either as `changes` (uri to edits) or `documentChanges` (a list of
 * versioned edits); both are read, and edits to any other file are ignored, because this app
 * applies edits to the open editor only. Null means no action was offered.
 */
export function toOrganizeEdits(raw: unknown, documentUri: string): EditorTextEdit[] | null {
  if (!Array.isArray(raw)) return null;
  const wanted = uriKey(documentUri);
  for (const action of raw) {
    if (typeof action !== "object" || action === null) continue;
    const { kind, edit } = action as { kind?: unknown; edit?: unknown };
    if (typeof kind !== "string" || !kind.startsWith("source.organizeImports")) continue;
    if (typeof edit !== "object" || edit === null) continue;
    const { changes, documentChanges } = edit as { changes?: unknown; documentChanges?: unknown };
    const edits: EditorTextEdit[] = [];
    if (typeof changes === "object" && changes !== null) {
      for (const [uri, list] of Object.entries(changes)) {
        if (uriKey(uri) === wanted) edits.push(...editsFrom(list));
      }
    }
    if (Array.isArray(documentChanges)) {
      for (const change of documentChanges) {
        const { textDocument, edits: list } = (change ?? {}) as {
          textDocument?: { uri?: unknown };
          edits?: unknown;
        };
        if (typeof textDocument?.uri === "string" && uriKey(textDocument.uri) === wanted) {
          edits.push(...editsFrom(list));
        }
      }
    }
    return edits;
  }
  return null;
}
