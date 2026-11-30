/**
 * An edit in the chat, the way Claude Code prints one (2026-11-30): the file with "+6 −5"
 * beside it, then the changed lines - red for removed, green for added - each with its line
 * number in the file, a few unchanged lines around them, and "…" between changes far apart.
 *
 * The lines come from the main process on the edit tool's result (packages/ai/src/editDiff.ts),
 * so the numbers are the file's own. This side checks the shape - the event crossed IPC - and
 * draws it. Text goes in as text, never as HTML.
 */

export interface EditDiffLineView {
  readonly kind: "context" | "removed" | "added" | "gap";
  readonly oldLine: number | null;
  readonly newLine: number | null;
  readonly text: string;
}

export interface EditDiffView {
  readonly path: string;
  readonly verb: "Create" | "Update";
  readonly added: number;
  readonly removed: number;
  readonly lines: readonly EditDiffLineView[];
  readonly omitted: number;
}

const KINDS = new Set(["context", "removed", "added", "gap"]);
const whole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const lineNumber = (value: unknown): number | null => (whole(value) ? value : null);

/** The diff on a tool-result event, or null when there is none or it is not the expected shape. */
export function parseEditDiff(raw: unknown): EditDiffView | null {
  if (typeof raw !== "object" || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value["path"] !== "string" || !whole(value["added"]) || !whole(value["removed"]) || !Array.isArray(value["lines"])) return null;
  const lines: EditDiffLineView[] = [];
  for (const one of value["lines"].slice(0, 400)) {
    if (typeof one !== "object" || one === null) return null;
    const line = one as Record<string, unknown>;
    if (!KINDS.has(line["kind"] as string) || typeof line["text"] !== "string") return null;
    lines.push({ kind: line["kind"] as EditDiffLineView["kind"], oldLine: lineNumber(line["oldLine"]), newLine: lineNumber(line["newLine"]), text: line["text"] });
  }
  return {
    path: value["path"],
    verb: value["verb"] === "Create" ? "Create" : "Update",
    added: value["added"],
    removed: value["removed"],
    lines,
    omitted: whole(value["omitted"]) ? value["omitted"] : 0,
  };
}

/** "+6 −5", green and red. Zero sides are left out, as Claude Code does. */
export function editCounts(added: number, removed: number): HTMLElement {
  const holder = document.createElement("span");
  holder.className = "chat-edit-counts";
  if (added > 0 || removed === 0) {
    const plus = document.createElement("span");
    plus.className = "chat-edit-added";
    plus.textContent = `+${added}`;
    holder.append(plus);
  }
  if (removed > 0) {
    const minus = document.createElement("span");
    minus.className = "chat-edit-removed";
    minus.textContent = `−${removed}`;
    holder.append(minus);
  }
  holder.setAttribute("aria-label", `${added} line${added === 1 ? "" : "s"} added, ${removed} removed`);
  return holder;
}

/** The number shown beside a line: where a removed line was, where any other line now is. */
export function shownLineNumber(line: EditDiffLineView): number | null {
  return line.kind === "removed" ? line.oldLine : line.newLine;
}

/** The changed lines, numbered, coloured, in the code font. */
export function renderEditDiff(diff: EditDiffView): HTMLElement {
  const block = document.createElement("div");
  block.className = "chat-edit-diff";
  block.setAttribute("role", "group");
  block.setAttribute("aria-label", `${diff.verb === "Create" ? "Created" : "Changes to"} ${diff.path}`);
  // The widest number decides the gutter, so the code column lines up.
  const widest = Math.max(1, ...diff.lines.map((line) => String(shownLineNumber(line) ?? "").length));
  block.style.setProperty("--edit-gutter", `${widest}ch`);
  for (const line of diff.lines) {
    const row = document.createElement("div");
    row.className = "chat-edit-line";
    row.dataset["kind"] = line.kind;
    if (line.kind === "gap") {
      row.textContent = "…";
      block.append(row);
      continue;
    }
    const number = document.createElement("span");
    number.className = "chat-edit-number";
    number.textContent = String(shownLineNumber(line) ?? "");
    const sign = document.createElement("span");
    sign.className = "chat-edit-sign";
    sign.textContent = line.kind === "added" ? "+" : line.kind === "removed" ? "−" : " ";
    const code = document.createElement("span");
    code.className = "chat-edit-code";
    code.textContent = line.text.length === 0 ? " " : line.text;
    row.append(number, sign, code);
    block.append(row);
  }
  if (diff.omitted > 0) {
    const more = document.createElement("div");
    more.className = "chat-edit-line";
    more.dataset["kind"] = "gap";
    more.textContent = `… ${diff.omitted} more line${diff.omitted === 1 ? "" : "s"} - open the file or press Review below to see them all`;
    block.append(more);
  }
  return block;
}
