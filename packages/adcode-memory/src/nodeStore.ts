// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off -- Plain Node store, deliberately outside Effect: agents and the editor share these files.
/**
 * The Node filesystem behind the memory store.
 *
 * Brief §5.1 puts the store at `<workspace>/.adcode/memory/`, as plain markdown that is
 * git-diffable and human-readable. Nothing here syncs anywhere: this package has no
 * network access at all, by construction.
 */
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import { createMemoryStore, type MemoryStore } from "./store.ts";
import { createSearchIndex, type SearchIndex } from "./searchIndex.ts";
import type { Clock, MemoryFileSystem } from "./types.ts";

export const MEMORY_DIRECTORY = NodePath.join(".adcode", "memory");
export const INDEX_FILENAME = "index.sqlite";

/** Directories never worth walking inside a memory store. */
const SKIP = new Set([".git", "node_modules"]);

export function createNodeMemoryFileSystem(root: string): MemoryFileSystem {
  const resolve = (path: string): string | null => {
    // Paths come from `names.ts`, which already refuses anything that could climb out.
    // This is the second check, at the point of actual disk contact.
    if (path.includes("..") || path.includes("\u0000")) return null;
    return NodePath.join(root, path);
  };

  return {
    async readFile(path: string): Promise<string | null> {
      const full = resolve(path);
      if (full === null) return null;

      try {
        return await NodeFSP.readFile(full, "utf8");
      } catch {
        return null;
      }
    },

    async writeFile(path: string, contents: string): Promise<void> {
      const full = resolve(path);
      if (full === null) return;

      await NodeFSP.mkdir(NodePath.dirname(full), { recursive: true });

      // Write-then-rename. §11 requires concurrent writes from two MCP clients to be
      // safe: with whole-file atomic replacement, a reader sees either the old memory or
      // the new one, never a half-written file.
      const temporary = `${full}.${process.pid}.tmp`;
      await NodeFSP.writeFile(temporary, contents, "utf8");
      await NodeFSP.rename(temporary, full);
    },

    async deleteFile(path: string): Promise<void> {
      const full = resolve(path);
      if (full === null) return;

      try {
        await NodeFSP.unlink(full);
      } catch {
        // Already gone.
      }
    },

    async listFiles(): Promise<string[]> {
      const found: string[] = [];

      async function walk(directory: string): Promise<void> {
        let entries;
        try {
          entries = await NodeFSP.readdir(directory, { withFileTypes: true });
        } catch {
          return;
        }

        for (const entry of entries) {
          if (SKIP.has(entry.name)) continue;

          const full = NodePath.join(directory, entry.name);
          if (entry.isDirectory()) await walk(full);
          else found.push(NodePath.relative(root, full).split(NodePath.sep).join("/"));
        }
      }

      await walk(root);
      return found;
    },

    async ensureDirectory(path: string): Promise<void> {
      const full = resolve(path);
      if (full === null) return;
      await NodeFSP.mkdir(full, { recursive: true });
    },
  };
}

export interface NodeMemory {
  readonly store: MemoryStore;
  readonly index: SearchIndex;
  readonly root: string;
  /** Rebuild the index from the markdown files, which are the source of truth. */
  reindex(): Promise<void>;
  close(): void;
}

const systemClock: Clock = { now: () => new Date() };

/**
 * Open the memory store for a workspace.
 *
 * `workspaceRoot` is the folder the user opened; the store lives under
 * `.adcode/memory` inside it.
 */
export function openNodeMemory(workspaceRoot: string, clock: Clock = systemClock): NodeMemory {
  const root = NodePath.join(workspaceRoot, MEMORY_DIRECTORY);
  const fs = createNodeMemoryFileSystem(root);
  const store = createMemoryStore({ fs, clock });
  const index = createSearchIndex(NodePath.join(root, INDEX_FILENAME));

  return {
    store,
    index,
    root,

    async reindex(): Promise<void> {
      await NodeFSP.mkdir(root, { recursive: true });
      index.rebuild(await store.all());
    },

    close(): void {
      index.close();
    },
  };
}

/**
 * The same store with its search index held in memory. Nothing is created in the project
 * until something is written, so an agent that only reads leaves no trace in the repo.
 */
export function openTransientMemory(workspaceRoot: string, clock: Clock = systemClock): NodeMemory {
  const root = NodePath.join(workspaceRoot, MEMORY_DIRECTORY);
  const store = createMemoryStore({ fs: createNodeMemoryFileSystem(root), clock });
  const index = createSearchIndex(":memory:");

  return {
    store,
    index,
    root,

    async reindex(): Promise<void> {
      index.rebuild(await store.all());
    },

    close(): void {
      index.close();
    },
  };
}
