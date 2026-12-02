/**
 * How the conversation list is ordered, and which chats are pinned to its top.
 *
 * The list used to have one order - last activity, grouped by day - which is right for "the
 * chat I had this morning" and wrong for every other way people look for one: by its name, the
 * oldest thing still open, the long one with the decisions in it. Asked for 17 November 2026.
 *
 * Pure: no DOM, no storage. The chat widget remembers the choice; this decides the order.
 */

export type ChatSortMode = "custom" | "recent" | "created" | "oldest" | "name" | "longest";

export const CHAT_SORT_MODES: readonly { readonly id: ChatSortMode; readonly label: string }[] = [
  { id: "recent", label: "Recent activity" },
  // Chosen for you the first time you drag a chat (asked for 1 December 2026).
  { id: "custom", label: "Your order" },
  { id: "created", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "name", label: "Name (A-Z)" },
  { id: "longest", label: "Most messages" },
];

/** Where the chosen order is remembered, per machine. */
export const CHAT_SORT_KEY = "adcode.chat.sort";
/** Where pinned conversation ids are remembered, per machine. */
export const CHAT_PINS_KEY = "adcode.chat.pins";
/** Where the order a person dragged the chats into is remembered, per machine. */
export const CHAT_ORDER_KEY = "adcode.chat.order";
/** More remembered places than this is a tampered file; the extra fall off the end. */
export const MAX_ORDER = 600;
/** A pin list longer than this is a bug or a tampered file, not a person's choice. */
export const MAX_PINS = 50;

export function parseChatSort(value: string | null | undefined): ChatSortMode {
  return CHAT_SORT_MODES.some((mode) => mode.id === value) ? (value as ChatSortMode) : "recent";
}

export function parsePins(raw: string | null | undefined): string[] {
  return parseIds(raw, MAX_PINS);
}

/** The remembered drag order, cleaned the same way: strings, no repeats, bounded. */
export function parseChatOrder(raw: string | null | undefined): string[] {
  return parseIds(raw, MAX_ORDER);
}

function parseIds(raw: string | null | undefined, max: number): string[] {
  if (raw === null || raw === undefined || raw === "") return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 200))].slice(0, max);
  } catch {
    return [];
  }
}

/** Pin or unpin `id`; a new pin goes first, so the latest pinned chat is the top one. */
export function togglePin(pins: readonly string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((one) => one !== id) : [id, ...pins].slice(0, MAX_PINS);
}

export interface SortableChat {
  readonly id: string;
  readonly title: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly messageCount: number;
}

/**
 * The chats in the chosen order. `activity` is when each chat's branch last moved (a working
 * fork keeps its parent near the top under Recent); ties fall back to newest activity, then to
 * the title, so the order never shuffles between two renders of the same list.
 */
export function sortChats<T extends SortableChat>(chats: readonly T[], mode: ChatSortMode, activity: ReadonlyMap<string, number> = new Map(), remembered: readonly string[] = []): T[] {
  const moved = (chat: T): number => activity.get(chat.id) ?? chat.updatedAt;
  const tie = (a: T, b: T): number => moved(b) - moved(a) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
  // Your order: a chat you placed keeps its place; one you never moved (a new chat) goes on
  // top, newest first - where somebody looks for the chat they just started.
  const place = new Map(remembered.map((id, index) => [id, index] as const));
  const placed = (chat: T): number => place.get(chat.id) ?? -1;
  const order: Record<ChatSortMode, (a: T, b: T) => number> = {
    custom: (a, b) => placed(a) - placed(b) || tie(a, b),
    recent: (a, b) => moved(b) - moved(a) || tie(a, b),
    created: (a, b) => b.createdAt - a.createdAt || tie(a, b),
    oldest: (a, b) => a.createdAt - b.createdAt || tie(a, b),
    name: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }) || tie(a, b),
    longest: (a, b) => b.messageCount - a.messageCount || tie(a, b),
  };
  return [...chats].sort(order[mode]);
}

/** Pinned chats, in pin order, split from the rest; a pin whose chat is gone is skipped. */
export function splitPinned<T extends { readonly id: string }>(chats: readonly T[], pins: readonly string[]): { readonly pinned: T[]; readonly rest: T[] } {
  const byId = new Map(chats.map((chat) => [chat.id, chat] as const));
  const pinned = pins.map((id) => byId.get(id)).filter((chat): chat is T => chat !== undefined);
  const pinnedIds = new Set(pinned.map((chat) => chat.id));
  return { pinned, rest: chats.filter((chat) => !pinnedIds.has(chat.id)) };
}

/**
 * Drop `moved` just before or after `target`, in a list drawing `visible` (the ids on screen, in
 * the order they are drawn). Returns the order to remember: the visible ids in their new order,
 * then every remembered id that is not on screen (another folder's, a folded group's), so a drag
 * in one group never shuffles another. Dropping a chat on itself, or on a chat that is not in
 * the same list, changes nothing but the record of what is on screen.
 */
export function moveChat(visible: readonly string[], remembered: readonly string[], moved: string, target: string, where: "before" | "after"): string[] {
  let next = [...visible];
  if (moved !== target && visible.includes(moved) && visible.includes(target)) {
    const without = visible.filter((id) => id !== moved);
    const at = without.indexOf(target) + (where === "after" ? 1 : 0);
    next = [...without.slice(0, at), moved, ...without.slice(at)];
  }
  const shown = new Set(next);
  return [...next, ...remembered.filter((id) => !shown.has(id))].slice(0, MAX_ORDER);
}

/** One place up or down, for the keyboard (Alt+Up / Alt+Down); the ends stay put. */
export function nudgeChat(visible: readonly string[], remembered: readonly string[], moved: string, step: -1 | 1): string[] {
  const neighbour = visible[visible.indexOf(moved) + step];
  if (!visible.includes(moved) || neighbour === undefined) return moveChat(visible, remembered, moved, moved, "before");
  return moveChat(visible, remembered, moved, neighbour, step < 0 ? "before" : "after");
}

/** Reorder Pinned the same way: by dragging inside it. */
export function movePin(pins: readonly string[], moved: string, target: string, where: "before" | "after"): string[] {
  return moveChat(pins, [], moved, target, where).slice(0, MAX_PINS);
}

/**
 * The chat Ctrl+Tab lands on: the next (or, with Shift, the previous) of `ids`, wrapping round.
 * With nothing open yet it is the first; with no chats at all, nothing.
 */
export function cycleChat(ids: readonly string[], current: string | null, step: -1 | 1): string | null {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return step > 0 ? ids[0]! : ids[ids.length - 1]!;
  return ids[(at + step + ids.length) % ids.length]!;
}

/** How long ago a chat last moved, as the list's right edge says it: "now", "5m", "3h", "2d", "6w". */
export function chatAge(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${String(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)}h`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${String(days)}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 9) return `${String(weeks)}w`;
  return `${String(Math.floor(days / 30))}mo`;
}
