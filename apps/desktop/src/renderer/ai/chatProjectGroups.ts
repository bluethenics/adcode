/**
 * The conversation list, grouped under the project folder each chat belongs to.
 *
 * History used to show this project's chats only, in one list; a chat from yesterday's other
 * project was a folder switch away and nothing said it existed. Asked for 29 November 2026:
 * sort sessions the way Claude Code's desktop app does - a header per folder, this window's
 * project first, then the folder used most recently, newest chat first inside each.
 *
 * Pure: no DOM, no storage, no IPC. The chat widget draws what this decides and remembers
 * which groups are folded; main lists the other folders' chats (`aiSessions.ts`).
 */
import { sortChats, type ChatSortMode, type SortableChat } from "./chatSort.ts";

/** Where folded project groups are remembered, per machine. */
export const CHAT_COLLAPSED_PROJECTS_KEY = "adcode.chat.collapsedProjects";
/** A chat picked in another folder's group, waiting for that folder's window to open it. */
export const CHAT_HANDOFF_KEY = "adcode.chat.handoff";
/** A handoff older than this is a click from another day, not the one being answered. */
export const HANDOFF_MAX_AGE_MS = 60_000;
/** The key of the group for chats with no project folder. */
export const NO_FOLDER_KEY = "no-folder";
/** More remembered folds than this is a tampered file, not a person's choice. */
const MAX_COLLAPSED = 200;

/**
 * One spelling per folder: `E:\proj`, `e:/proj/` and `E:\proj` are one project. The same rule
 * the sidebar's project switcher uses, so a group and its "switch project" row agree.
 */
export function projectKey(root: string | null): string {
  if (root === null || root.trim() === "") return NO_FOLDER_KEY;
  return root.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() || "/";
}

/** The folder's own name, or "No folder". */
export function projectLabel(root: string | null): string {
  if (root === null || root.trim() === "") return "No folder";
  return root.split(/[\\/]/).filter(Boolean).pop() ?? root;
}

/** A chat's place in the list: what the group needs to know beyond sorting. */
export interface GroupableChat extends SortableChat {
  /** Set for a fork; a fork sits under its parent, never as a row of its own here. */
  readonly parentId?: string | undefined;
}

/** One folder's chats, as handed in: this project's from the window, others' from main. */
export interface ProjectChatSource<T extends GroupableChat> {
  readonly root: string | null;
  readonly chats: readonly T[];
}

export interface ChatProjectGroup<T extends GroupableChat> {
  readonly key: string;
  readonly root: string | null;
  readonly name: string;
  /** This window's project: the only group whose chats open without switching folder. */
  readonly current: boolean;
  /** Root chats, in the chosen order (forks travel with their parent). */
  readonly chats: readonly T[];
  /** When the group's newest chat last moved; 0 for an empty group. */
  readonly latest: number;
}

export interface GroupOptions {
  readonly mode?: ChatSortMode;
  /** When each chat's branch last moved (a working fork keeps its parent near the top). */
  readonly activity?: ReadonlyMap<string, number>;
  /** Folder roots in the order they were last opened, newest first: the tie-break. */
  readonly recentOrder?: readonly string[];
  /** Ids already drawn elsewhere (the Pinned section): left out of every group. */
  readonly exclude?: ReadonlySet<string>;
  /** The order the person dragged chats into, read when `mode` is "custom". */
  readonly order?: readonly string[];
}

/**
 * The groups, in order: this window's project first (even with no chats, so its "New chat"
 * is always there), then the rest by their newest chat, "No folder" last unless it is the
 * current one. Sources naming the same folder twice are merged; a chat listed twice keeps
 * its latest copy. Empty groups other than the current one are left out.
 */
export function groupChatsByProject<T extends GroupableChat>(
  sources: readonly ProjectChatSource<T>[],
  currentRoot: string | null,
  options: GroupOptions = {},
): ChatProjectGroup<T>[] {
  const mode = options.mode ?? "recent";
  const activity = options.activity ?? new Map<string, number>();
  const exclude = options.exclude ?? new Set<string>();
  const currentKey = projectKey(currentRoot);
  const recentRank = new Map<string, number>();
  (options.recentOrder ?? []).forEach((root, index) => {
    const key = projectKey(root);
    if (!recentRank.has(key)) recentRank.set(key, index);
  });

  const merged = new Map<string, { root: string | null; chats: Map<string, T> }>();
  // The current folder is always a group, spelled the way this window opened it.
  merged.set(currentKey, { root: currentRoot, chats: new Map() });
  for (const source of sources) {
    const key = projectKey(source.root);
    const entry = merged.get(key) ?? { root: source.root, chats: new Map<string, T>() };
    merged.set(key, entry);
    for (const chat of source.chats) {
      if (chat.parentId !== undefined || exclude.has(chat.id)) continue;
      const seen = entry.chats.get(chat.id);
      if (seen === undefined || chat.updatedAt > seen.updatedAt) entry.chats.set(chat.id, chat);
    }
  }

  const moved = (chat: T): number => activity.get(chat.id) ?? chat.updatedAt;
  const groups: ChatProjectGroup<T>[] = [];
  for (const [key, entry] of merged) {
    const current = key === currentKey;
    const chats = sortChats([...entry.chats.values()], mode, activity, options.order);
    if (chats.length === 0 && !current) continue;
    groups.push({
      key,
      root: entry.root,
      name: projectLabel(entry.root),
      current,
      chats,
      latest: chats.reduce((latest, chat) => Math.max(latest, moved(chat)), 0),
    });
  }

  const rank = (group: ChatProjectGroup<T>): number => recentRank.get(group.key) ?? Number.MAX_SAFE_INTEGER;
  return groups.sort((a, b) =>
    Number(b.current) - Number(a.current)
    || Number(a.key === NO_FOLDER_KEY) - Number(b.key === NO_FOLDER_KEY)
    || b.latest - a.latest
    || rank(a) - rank(b)
    || a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true })
    || a.key.localeCompare(b.key));
}

/**
 * Two folders with one name ("app" under work and under side-projects) would read as one
 * group twice: those get their parent folder beside the name.
 */
export function distinctGroupNames(groups: readonly { readonly key: string; readonly root: string | null; readonly name: string }[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const group of groups) {
    const twins = groups.filter((other) => other.name.toLowerCase() === group.name.toLowerCase()).length > 1;
    const parent = group.root?.split(/[\\/]/).filter(Boolean).slice(-2, -1)[0];
    names.set(group.key, twins && parent !== undefined ? `${group.name} (${parent})` : group.name);
  }
  return names;
}

export function parseCollapsedProjects(raw: string | null | undefined): Set<string> {
  if (raw === null || raw === undefined || raw === "") return new Set();
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return new Set();
    return new Set(value.filter((key): key is string => typeof key === "string" && key.length > 0 && key.length <= 1_000).slice(0, MAX_COLLAPSED));
  } catch {
    return new Set();
  }
}

/** Fold or unfold one group; the result is what to store. */
export function toggleCollapsedProject(collapsed: ReadonlySet<string>, key: string): string[] {
  const next = new Set(collapsed);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return [...next].slice(-MAX_COLLAPSED);
}

/**
 * Whether a group shows its chats. Searching opens every group - a match hidden inside a
 * folded one would read as no match at all.
 */
export function groupExpanded(collapsed: ReadonlySet<string>, key: string, searching: boolean): boolean {
  return searching || !collapsed.has(key);
}

/** A chat row's marker, as the History row draws it. */
export type ChatMark = "working" | "finished" | "attention" | "forked" | "idle";

export interface GroupMarks {
  readonly working: number;
  readonly attention: number;
  readonly finished: number;
  /** The one marker the header shows: working beats needs-you beats finished. */
  readonly top: "working" | "attention" | "finished" | null;
  /** For the header's label: "1 working, 2 need you". Empty when nothing is happening. */
  readonly label: string;
}

/** What a folded group's header says about the chats inside it. */
export function summarizeGroupMarks(marks: readonly ChatMark[]): GroupMarks {
  const working = marks.filter((mark) => mark === "working").length;
  const attention = marks.filter((mark) => mark === "attention").length;
  const finished = marks.filter((mark) => mark === "finished").length;
  const top = working > 0 ? "working" : attention > 0 ? "attention" : finished > 0 ? "finished" : null;
  const parts: string[] = [];
  if (working > 0) parts.push(`${String(working)} working`);
  if (attention > 0) parts.push(`${String(attention)} ${attention === 1 ? "needs" : "need"} you`);
  if (finished > 0) parts.push(`${String(finished)} finished`);
  return { working, attention, finished, top, label: parts.join(", ") };
}

/** "3 chats" for the header's count. */
export function countLabel(count: number): string {
  return `${String(count)} chat${count === 1 ? "" : "s"}`;
}

export interface ChatHandoff {
  readonly key: string;
  /** The chat to open there; null starts a new one. */
  readonly id: string | null;
  readonly at: number;
}

/** What to store so the window for `root` opens chat `id` (or a new one) once it is there. */
export function encodeHandoff(root: string | null, id: string | null, now: number): string {
  return JSON.stringify({ key: projectKey(root), id, at: now } satisfies ChatHandoff);
}

/**
 * The handoff meant for the window showing `root`, or null: another folder's, too old, or not
 * one at all. The caller removes the stored value once it has acted, so it runs once.
 */
export function readHandoff(raw: string | null | undefined, root: string | null, now: number): ChatHandoff | null {
  if (raw === null || raw === undefined || raw === "") return null;
  try {
    const value = JSON.parse(raw) as Partial<ChatHandoff> | null;
    if (value === null || typeof value !== "object") return null;
    if (typeof value.key !== "string" || typeof value.at !== "number") return null;
    if (value.id !== null && (typeof value.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value.id))) return null;
    if (value.key !== projectKey(root)) return null;
    if (now - value.at > HANDOFF_MAX_AGE_MS || value.at - now > HANDOFF_MAX_AGE_MS) return null;
    return { key: value.key, id: value.id ?? null, at: value.at };
  } catch {
    return null;
  }
}
