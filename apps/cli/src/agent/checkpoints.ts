import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative } from "node:path";

/**
 * Undo and redo for the agent's turns.
 *
 * Edits in the terminal land on disk the moment the tool runs - there is no review pane to
 * stage them in - so the safety net is a turn you can take back. Every write, deletion and
 * move the agent makes is recorded against the turn that made it: the file as it was before
 * the turn first touched it, and as the turn left it. `/undo` puts every file back and
 * `/redo` lays the turn's result down again.
 *
 * A file somebody changed after the turn is left alone and named instead, so undoing an
 * agent's work can never throw away the person's own.
 */

export interface FileChange {
  readonly path: string;
  readonly before: string | null;
  readonly after: string | null;
  readonly encoding: "utf8" | "base64";
}

export interface TurnCheckpoint {
  readonly id: number;
  readonly prompt: string;
  readonly startedAt: number;
  /** How many transcript messages existed before the turn's prompt was added. */
  readonly messagesBefore: number;
  /** How long the agent's history was before the turn, so /undo can rewind it too. */
  readonly historyBefore: number;
  readonly changes: Map<string, FileChange>;
}

export interface RestoreResult {
  readonly turn: TurnCheckpoint;
  readonly restored: readonly string[];
  readonly skipped: readonly { readonly path: string; readonly reason: string }[];
}

async function current(path: string, encoding: "utf8" | "base64"): Promise<string | null> {
  try {
    const bytes = await readFile(path);
    return encoding === "base64" ? bytes.toString("base64") : bytes.toString("utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code === "ENOENT") return null;
    throw error;
  }
}

async function put(path: string, contents: string | null, encoding: "utf8" | "base64"): Promise<void> {
  if (contents === null) {
    await rm(path, { force: true });
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, encoding === "base64" ? Buffer.from(contents, "base64") : contents, encoding === "base64" ? undefined : "utf8");
}

export class CheckpointLog {
  readonly root: string;
  #turns: TurnCheckpoint[] = [];
  #undone: TurnCheckpoint[] = [];
  #active: TurnCheckpoint | null = null;
  #next = 1;

  constructor(root: string) {
    this.root = root;
  }

  begin(prompt: string, messagesBefore: number, historyBefore: number): TurnCheckpoint {
    const turn: TurnCheckpoint = { id: this.#next++, prompt, startedAt: Date.now(), messagesBefore, historyBefore, changes: new Map() };
    this.#active = turn;
    return turn;
  }

  /** Close the active turn; a turn that changed nothing is not worth an undo step. */
  end(): TurnCheckpoint | null {
    const turn = this.#active;
    this.#active = null;
    if (turn === null) return null;
    this.#turns.push(turn);
    // New work replaces whatever was undone: redo only walks forward along one line.
    if (turn.changes.size > 0) this.#undone = [];
    return turn;
  }

  /** Record one write against the active turn. Paths are workspace-relative or absolute. */
  record(path: string, before: string | null, after: string | null, encoding: "utf8" | "base64" = "utf8"): void {
    const turn = this.#active;
    if (turn === null) return;
    const key = this.#relative(path);
    const earlier = turn.changes.get(key);
    turn.changes.set(key, { path: key, before: earlier === undefined ? before : earlier.before, after, encoding: earlier?.encoding ?? encoding });
  }

  /** Files the active turn, or the last one, has changed so far. */
  changedFiles(): readonly FileChange[] {
    const turn = this.#active ?? this.#turns.at(-1);
    return turn === undefined || turn === null ? [] : [...turn.changes.values()];
  }

  /** Every file changed in this session, newest change winning, for the sidebar. */
  sessionChanges(): readonly FileChange[] {
    const all = new Map<string, FileChange>();
    for (const turn of [...this.#turns, ...(this.#active === null ? [] : [this.#active])]) {
      for (const change of turn.changes.values()) {
        const first = all.get(change.path);
        all.set(change.path, { ...change, before: first === undefined ? change.before : first.before });
      }
    }
    return [...all.values()];
  }

  canUndo(): boolean {
    return this.#turns.length > 0 && this.#active === null;
  }

  canRedo(): boolean {
    return this.#undone.length > 0 && this.#active === null;
  }

  /** Take the newest turn back: every file as it was before the turn first touched it. */
  async undo(): Promise<RestoreResult | null> {
    const turn = this.#turns.pop();
    if (turn === undefined) return null;
    const restored: string[] = [];
    const skipped: { path: string; reason: string }[] = [];
    for (const change of turn.changes.values()) {
      const absolute = join(this.root, change.path);
      const now = await current(absolute, change.encoding).catch(() => undefined);
      if (now === undefined) {
        skipped.push({ path: change.path, reason: "could not be read" });
        continue;
      }
      if (now !== change.after) {
        skipped.push({ path: change.path, reason: "changed after the turn, so it was left as it is" });
        continue;
      }
      await put(absolute, change.before, change.encoding);
      restored.push(change.path);
    }
    this.#undone.push(turn);
    return { turn, restored, skipped };
  }

  /** Lay the most recently undone turn down again. */
  async redo(): Promise<RestoreResult | null> {
    const turn = this.#undone.pop();
    if (turn === undefined) return null;
    const restored: string[] = [];
    const skipped: { path: string; reason: string }[] = [];
    for (const change of turn.changes.values()) {
      const absolute = join(this.root, change.path);
      const now = await current(absolute, change.encoding).catch(() => undefined);
      if (now !== change.before) {
        skipped.push({ path: change.path, reason: "changed since the undo, so it was left as it is" });
        continue;
      }
      await put(absolute, change.after, change.encoding);
      restored.push(change.path);
    }
    this.#turns.push(turn);
    return { turn, restored, skipped };
  }

  #relative(path: string): string {
    const shown = isAbsolute(path) ? relative(this.root, path) : path;
    return shown.replaceAll("\\", "/");
  }
}

/** Lines added and removed between two versions of a file, for the sidebar's +/- counts. */
export function lineDelta(before: string | null, after: string | null): { added: number; removed: number } {
  const a = before === null ? [] : before.split("\n");
  const b = after === null ? [] : after.split("\n");
  const counts = new Map<string, number>();
  for (const line of a) counts.set(line, (counts.get(line) ?? 0) + 1);
  let kept = 0;
  for (const line of b) {
    const left = counts.get(line) ?? 0;
    if (left > 0) {
      kept += 1;
      counts.set(line, left - 1);
    }
  }
  return { added: b.length - kept, removed: a.length - kept };
}
