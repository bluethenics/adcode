/**
 * Which panels of the Flow page are folded away, remembered per project.
 *
 * Asked for 29 November 2026: every panel inside the Agent flow collapses and expands, each one
 * remembered for the project it was folded in, with one button for all of them and keys for the
 * two side panels. Two side panels (Add an agent on the left, the agent's details on the right)
 * fold to a thin strip so the canvas takes the room; the sections inside them fold to their
 * heading. Pure, so the rules are tested without a window; the page reads and writes it through
 * `localStorage`, which is per machine - folding a panel is a view choice, not a setting.
 */

export type FlowPanelId = "palette" | "add" | "try" | "inspector" | "task" | "settings";

export interface FlowPanelInfo {
  readonly id: FlowPanelId;
  readonly label: string;
  /** A side panel folds sideways to a strip; a section folds to its heading inside one. */
  readonly kind: "side" | "section";
  readonly parent: FlowPanelId | null;
}

export const FLOW_PANELS: readonly FlowPanelInfo[] = [
  { id: "palette", label: "Agents and Try it", kind: "side", parent: null },
  { id: "add", label: "Add an agent", kind: "section", parent: "palette" },
  { id: "try", label: "Try it", kind: "section", parent: "palette" },
  { id: "inspector", label: "Details", kind: "side", parent: null },
  { id: "task", label: "Status and task", kind: "section", parent: "inspector" },
  { id: "settings", label: "Settings", kind: "section", parent: "inspector" },
];

/** Folded panels, by id. Absent means open: a new project starts with everything showing. */
export type FlowPanelState = Readonly<Partial<Record<FlowPanelId, true>>>;

const IDS = new Set<string>(FLOW_PANELS.map((panel) => panel.id));

export const PANELS_KEY_PREFIX = "adcode.flow.panels:";

/** The storage key for a project; one key for "no project open". */
export function panelsKey(root: string | null): string {
  return `${PANELS_KEY_PREFIX}${root === null || root === "" ? "(no project)" : root.replace(/[\\/]+$/, "")}`;
}

/** Leniently: anything unreadable is "everything open". */
export function readPanels(raw: string | null): FlowPanelState {
  if (raw === null) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return {};
    const state: Partial<Record<FlowPanelId, true>> = {};
    for (const id of value) if (typeof id === "string" && IDS.has(id)) state[id as FlowPanelId] = true;
    return state;
  } catch {
    return {};
  }
}

export function writePanels(state: FlowPanelState): string {
  return JSON.stringify(FLOW_PANELS.map((panel) => panel.id).filter((id) => state[id] === true));
}

export function isCollapsed(state: FlowPanelState, id: FlowPanelId): boolean {
  return state[id] === true;
}

export function setCollapsed(state: FlowPanelState, id: FlowPanelId, collapsed: boolean): FlowPanelState {
  const next: Partial<Record<FlowPanelId, true>> = { ...state };
  if (collapsed) next[id] = true;
  else delete next[id];
  // Opening a section inside a folded side panel opens the side panel too: it would not show otherwise.
  const parent = FLOW_PANELS.find((panel) => panel.id === id)?.parent ?? null;
  if (!collapsed && parent !== null) delete next[parent];
  return next;
}

export function togglePanel(state: FlowPanelState, id: FlowPanelId): FlowPanelState {
  return setCollapsed(state, id, !isCollapsed(state, id));
}

/** True when nothing is open, so the one button for all of them offers Expand all. */
export function allCollapsed(state: FlowPanelState): boolean {
  return FLOW_PANELS.every((panel) => state[panel.id] === true);
}

/** Collapse all when anything is open; expand all when everything is folded. */
export function toggleAll(state: FlowPanelState): FlowPanelState {
  if (allCollapsed(state)) return {};
  const next: Partial<Record<FlowPanelId, true>> = {};
  for (const panel of FLOW_PANELS) next[panel.id] = true;
  return next;
}

/**
 * The page's keys, read only when focus is not in a text field: [ folds the left panel, ]
 * the right one, and \ folds or opens everything. Null for any other key.
 */
export function panelKey(key: string): FlowPanelId | "all" | null {
  if (key === "[") return "palette";
  if (key === "]") return "inspector";
  if (key === "\\") return "all";
  return null;
}
