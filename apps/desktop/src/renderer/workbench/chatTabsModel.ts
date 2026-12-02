/**
 * Which chats the tab row holds (webShell.ts draws it).
 *
 * Every chat opened from the list used to become a tab of its own, so looking through five chats
 * left five squeezed tabs behind (reported 1 December 2026). The row now works the way VS Code's
 * editor tabs do: a chat you open from the list takes the one "preview" tab, drawn in italics,
 * replacing whichever chat was previewed before; it becomes a tab that stays when you double-click
 * it or send a message in it. Pure: no DOM, no storage.
 */

export interface TabRecord {
  readonly id: string;
  title: string;
  /** Opened from the list and not yet kept: the next chat opened from the list replaces it. */
  readonly preview?: boolean;
}

/** More tabs than this and the oldest one that is not open goes. */
export const MAX_TABS = 8;

/**
 * The tabs with `active` among them. A chat already in the row stays where it is; a new one takes
 * the preview tab's place, or is added at the end as the preview tab.
 */
export function placeActiveTab(tabs: readonly TabRecord[], active: string | null): TabRecord[] {
  const next = [...tabs];
  if (active === null || next.some((tab) => tab.id === active)) return next;
  const record: TabRecord = { id: active, title: "", preview: true };
  const previewAt = next.findIndex((tab) => tab.preview === true);
  if (previewAt >= 0) next.splice(previewAt, 1, record);
  else next.push(record);
  while (next.length > MAX_TABS) {
    const oldest = next.findIndex((tab) => tab.id !== active);
    next.splice(oldest < 0 ? 0 : oldest, 1);
  }
  return next;
}

/** Keep a tab: it is no longer the preview, so opening another chat adds a tab beside it. */
export function keepTab(tabs: readonly TabRecord[], id: string): TabRecord[] {
  return tabs.map((tab) => (tab.id === id && tab.preview === true ? { id: tab.id, title: tab.title } : tab));
}
