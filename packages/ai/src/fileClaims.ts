/**
 * File claims: two chats working at once never write the same file over each other.
 *
 * Several chats can work at the same time - fork chats, a Run in parallel batch, or just two
 * conversations the person started - and all of them write straight into the project. Board
 * runs work in isolated copies and merge at the end; chats do not, so before this two agents
 * could edit `src/app.ts` in the same minute and the second silently undid the first.
 *
 * Now the first chat to write a file claims it. A claim lasts while that chat keeps working on
 * the file: it lapses at the end of the chat's turn, or after `CLAIM_IDLE_MS` without another
 * write to it, so a main chat that hands its work to forks and waits does not hold its files
 * hostage. A second chat that tries to write a claimed file is refused with who holds it and
 * for how long, and told what to do instead: other files first, a message to the holder, or
 * try again later. Nothing is lost - the refused edit was never applied.
 *
 * Helpers started with `delegate_task` share their parent's runner and so its claims: they are
 * one turn's work. Shell commands are not seen here; the tools that write files are.
 *
 * Pure: no I/O, no clock of its own.
 */
import type { ToolCallBlock, ToolRunner, ToolRunResult } from "./types.ts";

/** A claim nobody has written under for this long lapses. */
export const CLAIM_IDLE_MS = 2 * 60_000;

export interface ClaimOwner {
  /** The conversation that writes. */
  readonly id: string;
  /** Its title, for the refusal another chat reads and the Running now list. */
  readonly title: string;
}

export interface ChatFileClaim {
  /** The path as the chat wrote it, project-relative. */
  readonly path: string;
  readonly owner: ClaimOwner;
  readonly since: number;
  /** The last write under this claim; it lapses `CLAIM_IDLE_MS` after this. */
  readonly touched: number;
}

export type ClaimResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly claim: ChatFileClaim };

export interface FileClaims {
  /** Claim every path for `owner`, or name the first one another chat holds (claiming none then). */
  claim(owner: ClaimOwner, paths: readonly string[], now: number): ClaimResult;
  /** Let go of everything `ownerId` holds: its turn ended, or it handed the work on. */
  release(ownerId: string): void;
  /** Live claims, oldest first. */
  list(now: number): readonly ChatFileClaim[];
}

/**
 * The key two spellings of one file share: forward slashes, no `./`, no doubled or trailing
 * slash, and lower case - Windows and macOS treat `App.ts` and `app.ts` as one file, and
 * guarding too much is the safe side here.
 */
export function claimKey(path: string): string {
  return path
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/{2,}/g, "/")
    .replace(/^(\.\/)+/, "")
    .replace(/\/$/, "")
    .toLowerCase();
}

export function createFileClaims(options: { readonly idleMs?: number } = {}): FileClaims {
  const idleMs = options.idleMs ?? CLAIM_IDLE_MS;
  const claims = new Map<string, ChatFileClaim>();

  function live(now: number): void {
    for (const [key, claim] of claims) if (now - claim.touched >= idleMs) claims.delete(key);
  }

  return {
    claim(owner, paths, now) {
      live(now);
      const keys = paths.map((path) => ({ path, key: claimKey(path) })).filter((entry) => entry.key.length > 0);
      for (const { key } of keys) {
        const held = claims.get(key);
        if (held !== undefined && held.owner.id !== owner.id) return { ok: false, claim: held };
      }
      for (const { path, key } of keys) {
        const held = claims.get(key);
        claims.set(key, held === undefined ? { path, owner, since: now, touched: now } : { ...held, owner, touched: now });
      }
      return { ok: true };
    },
    release(ownerId) {
      for (const [key, claim] of claims) if (claim.owner.id === ownerId) claims.delete(key);
    },
    list(now) {
      live(now);
      return [...claims.values()].sort((a, b) => a.since - b.since);
    },
  };
}

/** The files a tool call would write, or null for a call that writes none. */
export function claimedPathsOf(call: Pick<ToolCallBlock, "name" | "input">): readonly string[] | null {
  const text = (key: string): string | null => {
    const value = call.input[key];
    return typeof value === "string" && value.trim().length > 0 ? value : null;
  };
  switch (call.name) {
    case "edit_file":
    case "propose_edit":
    case "delete_file": {
      const path = text("path");
      return path === null ? null : [path];
    }
    case "move_file": {
      const paths = [text("from"), text("to")].filter((path): path is string => path !== null);
      return paths.length === 0 ? null : paths;
    }
    default:
      return null;
  }
}

function seconds(ms: number): string {
  const total = Math.max(1, Math.round(ms / 1000));
  return total < 90 ? `${String(total)} seconds` : `${String(Math.round(total / 60))} minutes`;
}

/** What the refused chat reads: who holds the file, and what to do instead of waiting idle. */
export function claimRefusal(claim: ChatFileClaim, now: number, idleMs: number = CLAIM_IDLE_MS): string {
  const quiet = now - claim.touched;
  return [
    `${claim.path} is being edited by another chat working at the same time: "${claim.owner.title}" (${claim.owner.id}), which last wrote it ${seconds(quiet)} ago. Your edit was not applied, so neither chat's work was overwritten.`,
    `Its claim lapses when that chat finishes its turn, or ${seconds(Math.max(0, idleMs - quiet))} from now if it stops writing the file.`,
    "Work on your other files first and come back to this one, or - if you are in the same fork family - ask that chat with send_chat_message to make the change or to tell you when it is done. Do not get around this with a shell command.",
  ].join(" ");
}

export interface FileClaimRunnerOptions {
  readonly claims: FileClaims;
  /** The chat this runner writes for; null when no conversation is open. */
  readonly owner: () => ClaimOwner | null;
  readonly now?: () => number;
  readonly idleMs?: number;
}

/**
 * A tool runner that claims each file before it is written and refuses a file another chat
 * holds. The claim is taken before the write, so two chats racing for one file cannot both win.
 */
export function withFileClaims(inner: ToolRunner, options: FileClaimRunnerOptions): ToolRunner {
  const now = options.now ?? Date.now;
  return {
    async run(call, signal): Promise<ToolRunResult> {
      const paths = claimedPathsOf(call);
      const owner = paths === null ? null : options.owner();
      if (paths !== null && owner !== null) {
        const at = now();
        const taken = options.claims.claim(owner, paths, at);
        if (!taken.ok) return { content: claimRefusal(taken.claim, at, options.idleMs), isError: true };
      }
      return inner.run(call, signal);
    },
  };
}

/**
 * A runner that lets go of its chat's claims when the chat hands its work on - starting fork
 * chats or waiting for them - so the forks can write the files the main chat was working in.
 */
export function releasingClaimsOn(inner: ToolRunner, options: { readonly claims: FileClaims; readonly ownerId: () => string | null; readonly tools: ReadonlySet<string> }): ToolRunner {
  return {
    run(call, signal) {
      if (options.tools.has(call.name)) {
        const id = options.ownerId();
        if (id !== null) options.claims.release(id);
      }
      return inner.run(call, signal);
    },
  };
}
