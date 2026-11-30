/**
 * One edit as the chat shows it (2026-11-30): "Update(src/app.ts) +6 −5", then the changed
 * lines with the file's own line numbers, a few unchanged lines around each change, and a gap
 * marker between changes far apart - the way Claude Code prints an edit.
 *
 * Plain data, built where the edit happens (the main process has the file before and after)
 * and carried to the chat on the tool's result, so the numbers are the file's real line
 * numbers and not a guess from the text the model sent.
 */
import { computeHunks, type Hunk } from "./diff.ts";

export interface FileEditDiffLine {
  readonly kind: "context" | "removed" | "added" | "gap";
  /** The line's number before the edit; null for an added line or a gap. */
  readonly oldLine: number | null;
  /** The line's number after the edit; null for a removed line or a gap. */
  readonly newLine: number | null;
  readonly text: string;
}

export interface FileEditDiff {
  readonly path: string;
  /** Create: the file did not exist (or was empty). Update: it changed. */
  readonly verb: "Create" | "Update";
  readonly added: number;
  readonly removed: number;
  readonly lines: readonly FileEditDiffLine[];
  /** Lines left out to keep a large edit readable in the chat; the file has them all. */
  readonly omitted: number;
}

/** Unchanged lines shown before and after each change. */
export const EDIT_DIFF_CONTEXT = 3;
/** The most lines one edit shows in the chat. */
export const EDIT_DIFF_MAX_LINES = 160;
/** The longest single line shown; the rest of it is in the file. */
const MAX_LINE_CHARS = 400;

function linesOf(text: string): string[] {
  if (text === "") return [];
  return text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
}

const clip = (line: string): string => (line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line);

/** The edit from `original` to `modified` as chat lines. `hunks` may be passed when already computed. */
export function fileEditDiff(path: string, original: string, modified: string, hunks: readonly Hunk[] = computeHunks(original, modified), context = EDIT_DIFF_CONTEXT, maxLines = EDIT_DIFF_MAX_LINES): FileEditDiff {
  const old = linesOf(original);
  const lines: FileEditDiffLine[] = [];
  let added = 0;
  let removed = 0;
  /** Index of the last original line already shown, so context never repeats between changes. */
  let shown = -1;
  /** How far new line numbers have moved from old ones, from the changes so far. */
  let offset = 0;
  const sorted = [...hunks].sort((a, b) => a.startLine - b.startLine);
  sorted.forEach((hunk, index) => {
    const before = Math.max(hunk.startLine - context, shown + 1, 0);
    if (lines.length > 0 && before > shown + 1) lines.push({ kind: "gap", oldLine: null, newLine: null, text: "" });
    for (let at = before; at < hunk.startLine && at < old.length; at += 1) {
      lines.push({ kind: "context", oldLine: at + 1, newLine: at + offset + 1, text: clip(old[at] ?? "") });
    }
    hunk.original.forEach((text, at) => {
      lines.push({ kind: "removed", oldLine: hunk.startLine + at + 1, newLine: null, text: clip(text) });
    });
    hunk.replacement.forEach((text, at) => {
      lines.push({ kind: "added", oldLine: null, newLine: hunk.startLine + offset + at + 1, text: clip(text) });
    });
    removed += hunk.original.length;
    added += hunk.replacement.length;
    offset += hunk.replacement.length - hunk.original.length;
    const after = hunk.startLine + hunk.original.length;
    const nextStart = sorted[index + 1]?.startLine ?? Number.POSITIVE_INFINITY;
    const until = Math.min(after + context, old.length, nextStart);
    for (let at = after; at < until; at += 1) {
      lines.push({ kind: "context", oldLine: at + 1, newLine: at + offset + 1, text: clip(old[at] ?? "") });
    }
    shown = Math.max(shown, until - 1, after - 1);
  });
  const kept = lines.slice(0, maxLines);
  return {
    path,
    verb: old.length === 0 ? "Create" : "Update",
    added,
    removed,
    lines: kept,
    omitted: lines.length - kept.length,
  };
}
