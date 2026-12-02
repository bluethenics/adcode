/**
 * A three-way line merge, for the web version's Team Sync (first written 29 Nov 2026 for team chats).
 *
 * On a computer, git merges a teammate's push into a team chat's worktree. The web has no git,
 * so the browser host merges file by file itself: what the chat's copy started from (base), what
 * this chat changed (ours) and what is on GitHub now (theirs). Changes to different lines are
 * both kept; changes to the same lines that differ become git's own conflict markers, which the
 * chat's AI is told to resolve - exactly as it resolves a conflict git left on the desktop.
 *
 * Pure. Lines are compared without their line endings; the result uses the ending ours uses.
 */
import { computeHunks, type Hunk } from "@adcode/ai";

export interface MergeLabels {
  readonly ours: string;
  readonly theirs: string;
}

export interface MergeResult {
  readonly text: string;
  /** How many places both sides changed differently, each marked with <<<<<<< ... >>>>>>>. */
  readonly conflicts: number;
}

interface Tagged { readonly hunk: Hunk; readonly side: "ours" | "theirs" }

const split = (text: string): string[] => text.split(/\r?\n/);
const end = (hunk: Hunk): number => hunk.startLine + hunk.original.length;

/** The base lines `from`..`to` with one side's hunks in that range applied. */
function apply(base: readonly string[], from: number, to: number, hunks: readonly Hunk[]): string[] {
  const out = base.slice(from, to);
  for (const hunk of [...hunks].sort((a, b) => b.startLine - a.startLine)) out.splice(hunk.startLine - from, hunk.original.length, ...hunk.replacement);
  return out;
}

export function merge3(base: string, ours: string, theirs: string, labels: MergeLabels): MergeResult {
  if (ours === theirs || theirs === base) return { text: ours, conflicts: 0 };
  if (ours === base) return { text: theirs, conflicts: 0 };
  const newline = /\r\n/.test(ours) ? "\r\n" : "\n";
  const lines = split(base);
  const changes: Tagged[] = [
    ...computeHunks(base, ours).map((hunk) => ({ hunk, side: "ours" as const })),
    ...computeHunks(base, theirs).map((hunk) => ({ hunk, side: "theirs" as const })),
  ].sort((a, b) => a.hunk.startLine - b.hunk.startLine || end(a.hunk) - end(b.hunk));

  // Changes that touch or overlap form one region; git treats touching changes as a conflict too.
  const regions: { from: number; to: number; changes: Tagged[] }[] = [];
  for (const change of changes) {
    const last = regions.at(-1);
    if (last !== undefined && change.hunk.startLine <= last.to) {
      last.to = Math.max(last.to, end(change.hunk));
      last.changes.push(change);
    } else regions.push({ from: change.hunk.startLine, to: end(change.hunk), changes: [change] });
  }

  const out: string[] = [];
  let conflicts = 0;
  let at = 0;
  for (const region of regions) {
    out.push(...lines.slice(at, region.from));
    const mine = region.changes.filter((change) => change.side === "ours").map((change) => change.hunk);
    const yours = region.changes.filter((change) => change.side === "theirs").map((change) => change.hunk);
    const ourLines = apply(lines, region.from, region.to, mine);
    const theirLines = apply(lines, region.from, region.to, yours);
    if (mine.length === 0) out.push(...theirLines);
    else if (yours.length === 0 || ourLines.join("\n") === theirLines.join("\n")) out.push(...ourLines);
    else {
      conflicts += 1;
      out.push(`<<<<<<< ${labels.ours}`, ...ourLines, "=======", ...theirLines, `>>>>>>> ${labels.theirs}`);
    }
    at = region.to;
  }
  out.push(...lines.slice(at));
  return { text: out.join(newline), conflicts };
}

/** A file one side deleted and the other changed: kept, marked, for the AI to decide. */
export function deletedVersusChanged(kept: string, labels: MergeLabels, deletedBy: "ours" | "theirs"): string {
  const newline = /\r\n/.test(kept) ? "\r\n" : "\n";
  const body = kept.replace(/\r?\n$/, "");
  return deletedBy === "theirs"
    ? [`<<<<<<< ${labels.ours}`, body, "=======", `>>>>>>> ${labels.theirs} (deleted this file)`, ""].join(newline)
    : [`<<<<<<< ${labels.ours} (deleted this file)`, "=======", body, `>>>>>>> ${labels.theirs}`, ""].join(newline);
}
