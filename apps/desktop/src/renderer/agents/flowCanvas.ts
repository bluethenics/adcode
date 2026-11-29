/**
 * The Flow page: a team of agents drawn as a graph.
 *
 * Agents are cards on a dot-grid canvas; drag one to move it, drag from its right-hand port to
 * another agent to connect them, click a card or a link to edit it in the details panel. The
 * chat itself plays the entry agent (the one with the lightning mark): every message reaches it
 * first, and the links say who takes which work over - "whenever a coding task comes, the Coder
 * takes over". Up to fifty agents per flow.
 *
 * Each card reads at a glance (29 Nov 2026): name, role, model, one status word - idle, starting,
 * working, waiting on you, done, failed, paused - the step it is on, its progress and its
 * actions. Give a task runs the agent on its own, as a solo run; Pause keeps the chat from
 * handing it work; Stop ends what it is doing. A card that cannot start says why and offers the
 * fix. The rules for all of that are in `flowAgentModel.ts` (pure, tested).
 *
 * Both side panels and the sections inside them fold away, remembered per project
 * (`flowPanels.ts`), with Collapse all in the toolbar and [ ] \ on the keyboard.
 *
 * A flow runs on every chat or only on chats you pick, and shares as a link. The flow rules live
 * in `@adcode/ai/agentFlow` (pure, tested); this file is the drawing, the gestures and the
 * wiring. Saved to the setting `adcode.ai.agentFlows`, which the main process reads each turn.
 */
import {
  activeFlowFor, addAgent, classifyTask, connect, decodeFlowLink, defaultFlow, disconnect, encodeFlowLink, flowIdFor, moveAgent, pipelineFor,
  readFlows, removeAgent, routeTask, setAgentPaused, updateAgent, FLOW_COLORS, FLOW_LINK_KINDS, FLOW_LINK_LABELS, FLOW_ROLES, FLOW_SHAPES,
  MAX_FLOW_AGENTS, MAX_FLOWS, ROLE_PRESETS, TASK_KINDS, TASK_KIND_LABELS,
  type AgentFlow, type FlowAgent, type FlowEdit, type FlowLink, type FlowLinkKind, type FlowRole, type FlowShape, type TaskKind,
} from "@adcode/ai/agentFlow";
import {
  Bot, Brain, ChevronDown, ChevronsLeft, ChevronsRight, CircleCheck, CircleX, Clock, Code, Copy, ExternalLink, FlaskConical, FoldVertical, Hand,
  Link2, ListChecks, LoaderCircle, Maximize2, MessageSquare, Minus, Palette, Pause, PenLine, Play, Plug, Plus, Search, ShieldCheck, Square, Trash2,
  UnfoldVertical, Zap,
} from "lucide";
import { createIcon } from "../workbench/icons.ts";
import { enhanceSelect } from "../workbench/selectMenu.ts";
import type { AiProviderInfo, AiStatus, AiTeamView, ChatSessionView } from "../../shared/api.ts";
import { chatSessions } from "../ai/sessionList.ts";
import { buildSoloRun, type AgentProfile } from "../ai/agentProfiles.ts";
import {
  ACTION_LABEL, agentReadiness, applyLiveEvent, createChatFlowTracker, flowCard, flowRoleId, liveFromRun, pickLive, ROLE_LABEL, runsByAgent,
  type FlowAgentLive, type FlowAgentPhase, type FlowCardAction, type FlowCardView, type ReadinessInput, type RunProgress,
} from "./flowAgentModel.ts";
import {
  FLOW_PANELS, allCollapsed, isCollapsed, panelKey, panelsKey, readPanels, setCollapsed, toggleAll, togglePanel, writePanels,
  type FlowPanelId, type FlowPanelState,
} from "./flowPanels.ts";

export const FLOWS_SETTING = "adcode.ai.agentFlows";

export interface FlowCanvasDeps {
  readonly prompt: (title: string, body: string, value: string) => Promise<string | null>;
  readonly confirm: (title: string, body: string, confirmLabel: string) => Promise<boolean>;
  readonly showChat: () => void;
  /** Put text in the chat's composer and show the chat; never sends. */
  readonly draftInChat?: (text: string) => void;
  readonly openConnect?: () => void;
  readonly openFolder?: () => void;
  /** Show the Runs tab, where a run's review, apply and details live. */
  readonly openRuns?: () => void;
  /** A task run starts from the files on disk, so unsaved edits are saved first. */
  readonly saveAllOpenFiles?: () => void | Promise<void>;
}

export interface FlowCanvas {
  readonly element: HTMLElement;
  shown(): void;
  hidden(): void;
  /** Fold every panel, or open them all when they are all folded. */
  togglePanels(): void;
}

type Icon = Parameters<typeof createIcon>[0];

const ROLE_ICON: Readonly<Record<FlowRole, Icon>> = {
  thinker: Brain, planner: ListChecks, coder: Code, reviewer: ShieldCheck, tester: FlaskConical,
  researcher: Search, designer: Palette, writer: PenLine, custom: Bot,
};
const SHAPE_LABEL: Readonly<Record<FlowShape, string>> = { circle: "Circle", rounded: "Card", hexagon: "Hexagon", diamond: "Diamond", pill: "Pill" };
const PHASE_ICON: Readonly<Record<FlowAgentPhase, Icon>> = {
  idle: Clock, starting: LoaderCircle, working: LoaderCircle, waiting: Hand, done: CircleCheck, failed: CircleX, paused: Minus,
};
const ACTION_ICON: Readonly<Record<FlowCardAction, Icon>> = {
  assign: Play, "ask-chat": MessageSquare, start: Play, stop: Square, pause: Pause, resume: Play,
  connect: Plug, "open-folder": Plus, "open-run": ExternalLink, "open-chat": MessageSquare,
};

/**
 * Every agent is a card of one size (after React Flow's card nodes): an icon tile in the agent's
 * shape and colour, its name, role and model, a status chip, the step it is on, a progress bar
 * and its actions. The shape lives on the tile, so a hexagon and a pill line up on one grid, and
 * one size keeps the ports - at the card's vertical middle - where the links expect them.
 */
export function nodeSize(_shape: FlowShape): { readonly width: number; readonly height: number } {
  return { width: 236, height: 76 };
}

/** A smooth left-to-right curve between two ports, as n8n and most flow editors draw them. */
export function linkPath(x1: number, y1: number, x2: number, y2: number): string {
  const bend = Math.max(48, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
}

const SVG = "http://www.w3.org/2000/svg";
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
function iconButton(label: string, icon: Icon, className = "flow-button"): HTMLButtonElement {
  const button = el("button", className);
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.append(createIcon(icon));
  return button;
}
function textButton(label: string, icon: Icon | null, className = "flow-button"): HTMLButtonElement {
  const button = el("button", className);
  button.type = "button";
  if (icon !== null) button.append(createIcon(icon));
  button.append(el("span", "", label));
  return button;
}
function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : fallback;
}
const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [contenteditable='true']") !== null);

type Selection = { readonly kind: "agent"; readonly id: string } | { readonly kind: "link"; readonly id: string } | null;

/** A foldable section: a heading button that says whether it is open, and the body it opens. */
interface Section {
  readonly element: HTMLElement;
  readonly toggle: HTMLButtonElement;
  readonly title: HTMLElement;
  readonly body: HTMLElement;
}

export function createFlowCanvas(deps: FlowCanvasDeps): FlowCanvas {
  const element = el("div", "flow-page");
  element.setAttribute("aria-label", "Agent flow");

  /* ── Panels ────────────────────────────────────────────────────────── */
  let panels: FlowPanelState = {};
  let panelsFor = panelsKey(null);
  const panelLabel = (id: FlowPanelId): string => FLOW_PANELS.find((panel) => panel.id === id)?.label ?? id;
  function section(id: FlowPanelId, title: string): Section {
    const wrap = el("section", "flow-section");
    wrap.dataset["panel"] = id;
    const toggle = el("button", "flow-section-toggle");
    toggle.type = "button";
    toggle.id = `flow-section-${id}`;
    const chevron = createIcon(ChevronDown);
    chevron.classList.add("flow-chevron");
    const label = el("span", "flow-section-title", title);
    toggle.append(chevron, label);
    const body = el("div", "flow-section-body");
    body.id = `flow-section-body-${id}`;
    body.setAttribute("role", "region");
    body.setAttribute("aria-labelledby", toggle.id);
    toggle.setAttribute("aria-controls", body.id);
    toggle.addEventListener("click", () => setPanels(togglePanel(panels, id)));
    wrap.append(toggle, body);
    return { element: wrap, toggle, title: label, body };
  }

  /* ── Toolbar ───────────────────────────────────────────────────────── */
  const toolbar = el("header", "flow-toolbar");
  const flowSelect = el("select", "flow-select");
  flowSelect.setAttribute("aria-label", "Flow");
  const newFlow = iconButton("New flow", Plus);
  const renameFlow = textButton("Rename", null);
  const deleteFlow = iconButton("Delete this flow", Trash2);
  const enabledLabel = el("label", "flow-switch");
  const enabled = el("input");
  enabled.type = "checkbox";
  enabled.setAttribute("role", "switch");
  enabledLabel.append(enabled, el("span", "flow-switch-track"), el("span", "flow-switch-text", "Off"));
  enabledLabel.title = "Run this flow in chat";
  const scope = el("select", "flow-select flow-scope");
  scope.setAttribute("aria-label", "Which chats this flow runs in");
  scope.append(new Option("Every chat", "all"), new Option("Chosen chats", "chats"));
  const chooseChats = textButton("Choose chats", null);
  const counter = el("span", "flow-counter");
  const liveSummary = el("span", "flow-live-summary");
  liveSummary.setAttribute("role", "status");
  liveSummary.setAttribute("aria-live", "polite");
  const foldAll = textButton("Collapse all", FoldVertical, "flow-button flow-fold-all");
  foldAll.title = "Fold every panel away, or open them all again (\\)";
  const importLink = iconButton("Import a flow from a link", Link2);
  const shareLink = textButton("Copy link", Copy, "flow-button flow-button-primary");
  shareLink.title = "Copy a link anyone can open to get this flow";
  const left = el("div", "flow-toolbar-group");
  left.append(flowSelect, newFlow, renameFlow, deleteFlow);
  const middle = el("div", "flow-toolbar-group");
  middle.append(enabledLabel, scope, chooseChats, counter, liveSummary);
  const right = el("div", "flow-toolbar-group");
  right.append(foldAll, importLink, shareLink);
  toolbar.append(left, middle, right);
  enhanceSelect(flowSelect, { searchPlaceholder: "Search flows" });
  enhanceSelect(scope, { search: false });

  /* ── Left panel: Add an agent, Try it ──────────────────────────────── */
  const palette = el("aside", "flow-palette flow-side");
  palette.dataset["panel"] = "palette";
  palette.setAttribute("aria-label", "Add an agent and try the flow");
  const paletteFold = iconButton("Fold this panel ([)", ChevronsLeft, "flow-button flow-side-fold");
  paletteFold.setAttribute("aria-controls", "flow-palette-content");
  paletteFold.addEventListener("click", () => setPanels(togglePanel(panels, "palette")));
  const paletteContent = el("div", "flow-side-content");
  paletteContent.id = "flow-palette-content";
  const paletteHead = el("div", "flow-side-head");
  paletteHead.append(el("h3", "flow-side-title", "Build"), paletteFold);
  const addSection = section("add", "Add an agent");
  addSection.body.append(el("p", "flow-muted", "Drag onto the canvas, or click to add."));
  for (const role of FLOW_ROLES) {
    const item = el("button", "flow-palette-item");
    item.type = "button";
    item.draggable = true;
    item.dataset["role"] = role;
    item.dataset["color"] = ROLE_PRESETS[role].color;
    item.title = ROLE_PRESETS[role].instructions;
    item.append(createIcon(ROLE_ICON[role]), el("span", "", ROLE_LABEL[role]));
    item.addEventListener("click", () => {
      const rect = stage.getBoundingClientRect();
      const centre = toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const size = nodeSize(ROLE_PRESETS[role].shape);
      apply(addAgent(current(), role, centre.x - size.width / 2 + jitter(), centre.y - size.height / 2 + jitter()), true);
    });
    item.addEventListener("dragstart", (event) => {
      event.dataTransfer?.setData("application/x-adcode-flow-role", role);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "copy";
    });
    addSection.body.append(item);
  }
  const trySection = section("try", "Try it");
  const tryBox = el("form", "flow-try");
  const tryInput = el("input", "flow-input");
  tryInput.placeholder = "Try a message, e.g. fix the login bug";
  tryInput.setAttribute("aria-label", "Try a message to see who takes it over");
  const tryRun = iconButton("Show who takes it over", Play, "flow-button flow-button-primary");
  tryRun.type = "submit";
  const tryResult = el("p", "flow-try-result");
  tryResult.setAttribute("role", "status");
  const tryRow = el("div", "flow-try-row");
  tryRow.append(tryInput, tryRun);
  tryBox.append(tryRow, tryResult);
  trySection.body.append(tryBox);
  paletteContent.append(addSection.element, trySection.element);
  const paletteStrip = iconButton("Open Add an agent and Try it ([)", ChevronsRight, "flow-button flow-side-strip");
  paletteStrip.append(el("span", "flow-side-strip-label", "Build"));
  paletteStrip.addEventListener("click", () => setPanels(setCollapsed(panels, "palette", false)));
  palette.append(paletteHead, paletteContent, paletteStrip);

  /* ── Stage ─────────────────────────────────────────────────────────── */
  const stage = el("div", "flow-stage");
  stage.tabIndex = 0;
  stage.setAttribute("role", "application");
  stage.setAttribute("aria-label", "Flow canvas. Tab to an agent; Enter runs its main action; arrow keys move it; Delete removes it.");
  const world = el("div", "flow-world");
  const links = document.createElementNS(SVG, "svg");
  links.classList.add("flow-links");
  links.setAttribute("aria-hidden", "true");
  const defs = document.createElementNS(SVG, "defs");
  const marker = document.createElementNS(SVG, "marker");
  marker.id = "flow-arrow";
  for (const [key, value] of Object.entries({ viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" })) marker.setAttribute(key, value);
  const arrow = document.createElementNS(SVG, "path");
  arrow.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
  marker.append(arrow);
  defs.append(marker);
  links.append(defs);
  const draft = document.createElementNS(SVG, "path");
  draft.classList.add("flow-link-draft");
  const nodes = el("div", "flow-nodes");
  world.append(links, nodes);
  const zoomBar = el("div", "flow-zoom");
  const zoomIn = iconButton("Zoom in", Plus, "flow-button");
  const zoomOut = el("button", "flow-button", "-");
  zoomOut.type = "button";
  zoomOut.title = "Zoom out";
  zoomOut.setAttribute("aria-label", "Zoom out");
  const fit = iconButton("Fit the flow on screen", Maximize2, "flow-button");
  zoomBar.append(zoomIn, zoomOut, fit);
  const notice = el("p", "flow-notice");
  notice.setAttribute("role", "status");
  notice.hidden = true;
  stage.append(world, zoomBar, notice);

  /* ── Right panel: the selected agent or link ───────────────────────── */
  const inspector = el("aside", "flow-inspector flow-side");
  inspector.dataset["panel"] = "inspector";
  inspector.setAttribute("aria-label", "Selected agent or link");
  const inspectorFold = iconButton("Fold this panel (])", ChevronsRight, "flow-button flow-side-fold");
  inspectorFold.setAttribute("aria-controls", "flow-inspector-content");
  inspectorFold.addEventListener("click", () => setPanels(togglePanel(panels, "inspector")));
  const inspectorTitle = el("h3", "flow-side-title", "Details");
  const inspectorHead = el("div", "flow-side-head");
  inspectorHead.append(inspectorTitle, inspectorFold);
  const inspectorContent = el("div", "flow-side-content");
  inspectorContent.id = "flow-inspector-content";
  const taskSection = section("task", "Status and task");
  const settingsSection = section("settings", "Settings");
  inspectorContent.append(taskSection.element, settingsSection.element);
  const inspectorStrip = iconButton("Open Details (])", ChevronsLeft, "flow-button flow-side-strip");
  inspectorStrip.append(el("span", "flow-side-strip-label", "Details"));
  inspectorStrip.addEventListener("click", () => setPanels(setCollapsed(panels, "inspector", false)));
  inspector.append(inspectorHead, inspectorContent, inspectorStrip);

  const body = el("div", "flow-body");
  body.append(palette, stage, inspector);
  element.append(toolbar, body);

  /* ── State ─────────────────────────────────────────────────────────── */
  let flows: AgentFlow[] = [];
  let currentId = "";
  let selection: Selection = null;
  let view = { x: 40, y: 20, zoom: 1 };
  let providers: readonly AiProviderInfo[] = [];
  let status: AiStatus | null = null;
  let hasFolder = true;
  let allowance: ReadinessInput["allowance"] = null;
  let loaded = false;
  let saveTimer: number | undefined;
  let lastSaved = "";
  let noticeTimer: number | undefined;
  /** Agents lit up by Try it, in path order. */
  let lit: string[] = [];
  let litTimers: number[] = [];
  /** Solo runs, by id; plan progress per run from its live events. */
  const teams = new Map<string, AiTeamView>();
  const progress = new Map<string, RunProgress>();
  /** Spin-up and start errors, per agent, until the run's own record takes over. */
  const local = new Map<string, FlowAgentLive>();
  const tracker = createChatFlowTracker(activeFlowFor);
  /** The task typed into the details panel, kept per agent while you look at another. */
  const drafts = new Map<string, string>();
  /** Keeps the task box's Start button in step with its card while you type in it. */
  let composerSync: ((card: FlowCardView) => void) | null = null;

  const current = (): AgentFlow => flows.find((flow) => flow.id === currentId) ?? flows[0] ?? defaultFlow();
  const jitter = (): number => Math.round((Math.random() - 0.5) * 60);

  function say(message: string): void {
    window.clearTimeout(noticeTimer);
    notice.textContent = message;
    notice.hidden = message === "";
    if (message !== "") noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 5_000);
  }

  function replace(next: AgentFlow): void {
    flows = flows.map((flow) => flow.id === next.id ? next : flow);
  }

  function apply(edit: FlowEdit, selectNew = false): void {
    if (!edit.ok) { say(edit.message); return; }
    const before = new Set(current().agents.map((agent) => agent.id));
    replace(edit.flow);
    if (selectNew) {
      const added = edit.flow.agents.find((agent) => !before.has(agent.id));
      if (added !== undefined) selection = { kind: "agent", id: added.id };
    }
    render();
    save();
  }

  function save(): void {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      const value = JSON.stringify(flows);
      if (value === lastSaved) return;
      lastSaved = value;
      void window.adcode.settings.write(FLOWS_SETTING, value).catch(() => say("Could not save the flow. Your changes are still here; try again."));
    }, 350);
  }

  /* ── Panels: fold, remember per project ────────────────────────────── */
  function readStore(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function adoptPanels(root: string | null): void {
    panelsFor = panelsKey(root);
    panels = readPanels(readStore(panelsFor));
    paintPanels(false);
  }
  function setPanels(next: FlowPanelState): void {
    const sideBefore = { palette: isCollapsed(panels, "palette"), inspector: isCollapsed(panels, "inspector") };
    panels = next;
    try { localStorage.setItem(panelsFor, writePanels(panels)); } catch { /* A view choice: at worst it is forgotten. */ }
    paintPanels(true);
    // The canvas changed width: keep what was in the middle of it in the middle.
    if (sideBefore.palette !== isCollapsed(panels, "palette") || sideBefore.inspector !== isCollapsed(panels, "inspector")) requestAnimationFrame(() => paintView());
  }
  function paintPanels(animate: boolean): void {
    element.classList.toggle("is-animating-panels", animate);
    for (const [side, id, fold, strip] of [[palette, "palette", paletteFold, paletteStrip], [inspector, "inspector", inspectorFold, inspectorStrip]] as const) {
      const folded = isCollapsed(panels, id);
      side.classList.toggle("is-collapsed", folded);
      body.classList.toggle(id === "palette" ? "is-left-folded" : "is-right-folded", folded);
      fold.setAttribute("aria-expanded", String(!folded));
      strip.setAttribute("aria-expanded", String(!folded));
      side.querySelector<HTMLElement>(".flow-side-content")!.hidden = folded;
      side.querySelector<HTMLElement>(".flow-side-head")!.hidden = folded;
      strip.hidden = !folded;
    }
    for (const item of [addSection, trySection, taskSection, settingsSection]) {
      const id = item.element.dataset["panel"] as FlowPanelId;
      const folded = isCollapsed(panels, id);
      item.element.classList.toggle("is-collapsed", folded);
      item.toggle.setAttribute("aria-expanded", String(!folded));
      item.toggle.title = `${folded ? "Open" : "Fold"} ${item.title.textContent ?? panelLabel(id)}`;
      item.body.hidden = folded;
    }
    const everything = allCollapsed(panels);
    foldAll.replaceChildren(createIcon(everything ? UnfoldVertical : FoldVertical), el("span", "", everything ? "Expand all" : "Collapse all"));
    foldAll.setAttribute("aria-pressed", String(everything));
  }
  foldAll.addEventListener("click", () => setPanels(toggleAll(panels)));
  element.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
    const which = panelKey(event.key);
    if (which === null) return;
    event.preventDefault();
    setPanels(which === "all" ? toggleAll(panels) : togglePanel(panels, which));
  });

  /* ── Coordinates ───────────────────────────────────────────────────── */
  function toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = stage.getBoundingClientRect();
    return { x: (clientX - rect.left - view.x) / view.zoom, y: (clientY - rect.top - view.y) / view.zoom };
  }
  function paintView(): void {
    world.style.transform = `translate(${String(view.x)}px, ${String(view.y)}px) scale(${String(view.zoom)})`;
    stage.style.setProperty("--grid-size", `${String(20 * view.zoom)}px`);
    stage.style.backgroundPosition = `${String(view.x)}px ${String(view.y)}px`;
  }
  function zoomAt(factor: number, clientX: number, clientY: number): void {
    const before = toWorld(clientX, clientY);
    view.zoom = Math.min(2, Math.max(0.3, view.zoom * factor));
    const rect = stage.getBoundingClientRect();
    view.x = clientX - rect.left - before.x * view.zoom;
    view.y = clientY - rect.top - before.y * view.zoom;
    paintView();
  }
  function fitView(): void {
    const flow = current();
    if (flow.agents.length === 0 || stage.clientWidth === 0) return;
    const xs = flow.agents.flatMap((agent) => [agent.x, agent.x + nodeSize(agent.shape).width]);
    const ys = flow.agents.flatMap((agent) => [agent.y - 28, agent.y + nodeSize(agent.shape).height]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    // A phone is a few hundred pixels wide: the margin shrinks with the stage, and the zoom may go
    // as far out as the wheel does, so the whole flow shows instead of its middle (22 Nov 2026).
    const margin = Math.min(120, Math.round(stage.clientWidth * 0.12));
    const zoom = Math.min(1.1, Math.max(0.35, Math.min((stage.clientWidth - margin) / Math.max(1, maxX - minX), (stage.clientHeight - margin) / Math.max(1, maxY - minY))));
    view = { zoom, x: (stage.clientWidth - (maxX - minX) * zoom) / 2 - minX * zoom, y: (stage.clientHeight - (maxY - minY) * zoom) / 2 - minY * zoom };
    paintView();
  }

  /* ── What each agent is doing ──────────────────────────────────────── */
  const readinessInput = (): ReadinessInput => ({ status, hasFolder, allowance });
  function liveFor(flow: AgentFlow, agent: FlowAgent, runs: ReadonlyMap<string, AiTeamView>): FlowAgentLive | undefined {
    const team = runs.get(agent.id);
    const run = team === undefined ? undefined : (() => {
      const plan = progress.get(team.id);
      const live = liveFromRun(team, plan === undefined ? null : plan);
      // The live events know the step sooner than the record's activity line does.
      return plan?.step && live.phase === "working" ? { ...live, step: plan.step } : live;
    })();
    const pending = local.get(agent.id);
    // A spin-up note stands until a run newer than it reports in.
    const mine = pending !== undefined && (run === undefined || run.updatedAt <= pending.updatedAt) ? pending : run;
    return pickLive(mine, tracker.get(flow.id, agent.id));
  }
  function cardsFor(flow: AgentFlow): Map<string, FlowCardView> {
    const runs = runsByAgent(flow, [...teams.values()], Date.now());
    const input = readinessInput();
    return new Map(flow.agents.map((agent) => [agent.id, flowCard(flow, agent, liveFor(flow, agent, runs), agentReadiness(flow, agent, input), status)] as const));
  }
  function runIdFor(agentId: string): string | null {
    const flow = current();
    const agent = flow.agents.find((one) => one.id === agentId);
    if (agent === undefined) return null;
    return liveFor(flow, agent, runsByAgent(flow, [...teams.values()], Date.now()))?.runId ?? null;
  }

  /* ── Drawing ───────────────────────────────────────────────────────── */
  function port(agent: FlowAgent, side: "in" | "out"): { x: number; y: number } {
    const size = nodeSize(agent.shape);
    return { x: side === "out" ? agent.x + size.width : agent.x, y: agent.y + size.height / 2 };
  }

  function renderLinks(): void {
    const flow = current();
    const byId = new Map(flow.agents.map((agent) => [agent.id, agent] as const));
    for (const old of [...links.querySelectorAll("g.flow-link")]) old.remove();
    for (const link of flow.links) {
      const from = byId.get(link.from), to = byId.get(link.to);
      if (from === undefined || to === undefined) continue;
      const a = port(from, "out"), b = port(to, "in");
      const d = linkPath(a.x, a.y, b.x, b.y);
      const group = document.createElementNS(SVG, "g");
      group.classList.add("flow-link");
      group.dataset["kind"] = link.kind;
      group.dataset["id"] = link.id;
      if (selection?.kind === "link" && selection.id === link.id) group.classList.add("is-selected");
      if (from.paused === true || to.paused === true) group.classList.add("is-paused");
      const litFrom = lit.indexOf(link.from), litTo = lit.indexOf(link.to);
      if (litFrom >= 0 && litTo === litFrom + 1) group.classList.add("is-lit");
      const hit = document.createElementNS(SVG, "path");
      hit.classList.add("flow-link-hit");
      hit.setAttribute("d", d);
      const line = document.createElementNS(SVG, "path");
      line.classList.add("flow-link-line");
      line.setAttribute("d", d);
      line.setAttribute("marker-end", "url(#flow-arrow)");
      const pulse = document.createElementNS(SVG, "path");
      pulse.classList.add("flow-link-pulse");
      pulse.setAttribute("d", d);
      const title = document.createElementNS(SVG, "title");
      title.textContent = `${from.name} ${FLOW_LINK_LABELS[link.kind]} ${to.name}`;
      group.append(title, hit, line, pulse);
      if (link.kind !== "handoff") {
        const label = document.createElementNS(SVG, "text");
        label.classList.add("flow-link-label");
        label.setAttribute("x", String((a.x + b.x) / 2));
        label.setAttribute("y", String((a.y + b.y) / 2 - 6));
        label.setAttribute("text-anchor", "middle");
        label.textContent = link.kind === "review" ? "reviews" : "can ask";
        group.append(label);
      }
      group.addEventListener("pointerdown", (event) => { event.stopPropagation(); select({ kind: "link", id: link.id }); });
      links.append(group);
    }
    links.append(draft);
  }

  /** One action as a card or panel button: the first is filled, the rest are quiet. */
  function actionButton(agent: FlowAgent, action: FlowCardAction, primary: boolean, compact: boolean): HTMLButtonElement {
    const label = ACTION_LABEL[action];
    const button = compact && !primary
      ? iconButton(`${label}: ${agent.name}`, ACTION_ICON[action], "flow-card-act")
      : textButton(label, ACTION_ICON[action], primary ? "flow-card-act is-primary" : "flow-card-act is-labelled");
    button.dataset["action"] = action;
    if (!compact || primary) button.setAttribute("aria-label", `${label}: ${agent.name}`);
    if (action === "stop") button.classList.add("is-danger");
    button.addEventListener("click", (event) => { event.stopPropagation(); void act(agent.id, action, button); });
    return button;
  }

  function progressBar(view: FlowCardView): HTMLElement | null {
    if (view.progress === null) return null;
    const wrap = el("div", "flow-progress");
    const bar = el("span", "flow-progress-bar");
    const fill = el("span", "flow-progress-fill");
    bar.append(fill);
    wrap.append(bar);
    if (view.progress === "indeterminate") {
      wrap.classList.add("is-indeterminate");
      bar.setAttribute("aria-hidden", "true");
    } else {
      const { done, total } = view.progress;
      fill.style.transform = `scaleX(${String(total === 0 ? 0 : done / total)})`;
      bar.setAttribute("role", "progressbar");
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", String(total));
      bar.setAttribute("aria-valuenow", String(done));
      bar.setAttribute("aria-label", "Plan steps done");
      wrap.append(el("span", "flow-progress-count", `${String(done)}/${String(total)}`));
    }
    return wrap;
  }

  function statusChip(view: FlowCardView): HTMLElement {
    // An outlined badge: an icon and a word, so the state never rests on colour alone.
    const chip = el("span", "flow-status");
    chip.dataset["phase"] = view.phase;
    const icon = createIcon(PHASE_ICON[view.phase]);
    icon.classList.add("flow-status-icon");
    chip.append(icon, el("span", "flow-status-label", view.phaseLabel));
    return chip;
  }

  function renderNodes(cards = cardsFor(current())): void {
    const flow = current();
    const focused = document.activeElement instanceof HTMLElement && nodes.contains(document.activeElement) ? document.activeElement : null;
    const focusedId = focused?.closest<HTMLElement>(".flow-node")?.dataset["id"];
    const focusedAction = focused?.dataset["action"];
    const existing = new Map([...nodes.querySelectorAll<HTMLElement>(".flow-node")].map((node) => [node.dataset["id"] ?? "", node] as const));
    for (const [id, node] of existing) if (!flow.agents.some((agent) => agent.id === id)) node.remove();
    for (const agent of flow.agents) {
      let node = existing.get(agent.id);
      if (node === undefined) {
        node = el("div", "flow-node");
        node.dataset["id"] = agent.id;
        node.tabIndex = 0;
        wireNode(node);
        nodes.append(node);
      }
      const card = cards.get(agent.id)!;
      const size = nodeSize(agent.shape);
      node.style.left = `${String(agent.x)}px`;
      node.style.top = `${String(agent.y)}px`;
      node.style.setProperty("--node-w", `${String(size.width)}px`);
      node.style.setProperty("--node-h", `${String(size.height)}px`);
      node.dataset["shape"] = agent.shape;
      node.dataset["color"] = agent.color;
      node.dataset["phase"] = card.phase;
      node.classList.toggle("is-entry", card.entry);
      node.classList.toggle("is-selected", selection?.kind === "agent" && selection.id === agent.id);
      node.classList.toggle("is-lit", lit.includes(agent.id));
      node.classList.toggle("is-blocked", card.blocked !== null);
      node.setAttribute("aria-label", `${agent.name}, ${card.roleLabel}, ${card.modelLabel}. ${card.phaseLabel}: ${card.step}.${card.blocked === null ? "" : ` ${card.blocked}`}${card.primary === null ? "" : ` Enter: ${ACTION_LABEL[card.primary]}.`}`);
      /*
       * The card (29 Nov 2026, after React Flow's workflow nodes, asked for with a reference): a
       * header - icon tile, name, role and model - a hairline, then a footer with the step it is
       * on and an outlined status badge. While it starts or works, a green light runs round its
       * border like a loader. Its actions sit in a small toolbar under it, shown on hover, focus
       * or selection, so the card itself stays as quiet as a node in a workflow editor.
       */
      const active = card.phase === "starting" || card.phase === "working";
      const shell = el("div", "flow-node-body");
      if (active) {
        const ring = el("span", "flow-node-ring");
        ring.setAttribute("aria-hidden", "true");
        shell.append(ring);
      }
      const inner = el("div", "flow-node-card");
      const head = el("div", "flow-node-head");
      const tile = el("span", "flow-node-icon");
      tile.append(createIcon(ROLE_ICON[agent.role]));
      const titles = el("span", "flow-node-text");
      const name = el("strong", "flow-node-name", agent.name);
      name.title = agent.name;
      const sub = el("span", "flow-node-detail", `${card.roleLabel} · ${card.modelLabel}${agent.readOnly ? " · read-only" : ""}`);
      sub.title = sub.textContent ?? "";
      titles.append(name, sub);
      head.append(tile, titles);
      const foot = el("div", "flow-node-foot");
      const stepText = card.blocked ?? card.step;
      const step = el("span", "flow-node-step", stepText);
      step.title = stepText;
      if (card.blocked !== null) step.classList.add("is-blocked");
      if (card.progress !== null && card.progress !== "indeterminate") {
        foot.append(el("span", "flow-progress-count", `${String(card.progress.done)}/${String(card.progress.total)}`));
      }
      foot.append(step, statusChip(card));
      inner.append(head, foot);
      // A plan's steps fill a hairline along the card's foot; without a plan the ring says "working".
      const meter = card.progress !== "indeterminate" ? progressBar(card) : null;
      if (meter !== null) { meter.classList.add("flow-node-meter"); inner.append(meter); }
      shell.append(inner);
      const actions = el("div", "flow-node-actions");
      actions.setAttribute("role", "toolbar");
      actions.setAttribute("aria-label", `${agent.name} actions`);
      if (card.primary !== null) actions.append(actionButton(agent, card.primary, true, true));
      for (const action of card.secondary.slice(0, 2)) actions.append(actionButton(agent, action, false, true));
      const inPort = el("span", "flow-port flow-port-in");
      const outPort = el("span", "flow-port flow-port-out");
      outPort.title = "Drag to another agent to connect";
      outPort.dataset["port"] = "out";
      const children: HTMLElement[] = [shell, inPort, outPort, ...(actions.childElementCount > 0 ? [actions] : [])];
      if (card.entry) {
        const trigger = el("span", "flow-node-trigger");
        trigger.title = "Every message reaches this agent first: the chat plays it";
        trigger.append(createIcon(Zap), el("span", "", "Every message starts here"));
        children.unshift(trigger);
      }
      node.replaceChildren(...children);
    }
    if (focusedId !== undefined) {
      const node = nodes.querySelector<HTMLElement>(`.flow-node[data-id="${CSS.escape(focusedId)}"]`);
      const target = focusedAction === undefined ? node : node?.querySelector<HTMLElement>(`[data-action="${CSS.escape(focusedAction)}"]`) ?? node;
      target?.focus({ preventScroll: true });
    }
  }

  function renderToolbar(cards = cardsFor(current())): void {
    const flow = current();
    flowSelect.replaceChildren(...flows.map((one) => new Option(one.name, one.id, false, one.id === flow.id)));
    enabled.checked = flow.enabled;
    enabledLabel.classList.toggle("is-on", flow.enabled);
    // The switch says what is true now, not what pressing it would do.
    const switchText = enabledLabel.querySelector(".flow-switch-text");
    if (switchText !== null) switchText.textContent = flow.enabled ? (flow.scope.kind === "all" ? "On · every chat" : "On · chosen chats") : "Off";
    scope.value = flow.scope.kind;
    chooseChats.hidden = flow.scope.kind !== "chats";
    chooseChats.querySelector("span")!.textContent = flow.scope.kind === "chats" ? `Choose chats (${String(flow.scope.chatIds.length)})` : "Choose chats";
    counter.textContent = `${String(flow.agents.length)} / ${String(MAX_FLOW_AGENTS)} agents`;
    counter.classList.toggle("is-full", flow.agents.length >= MAX_FLOW_AGENTS);
    deleteFlow.disabled = flows.length <= 1;
    const count = (phases: readonly string[]): number => [...cards.values()].filter((card) => phases.includes(card.phase)).length;
    const working = count(["starting", "working"]), waiting = count(["waiting"]), failed = count(["failed"]);
    const parts = [working > 0 ? `${String(working)} working` : "", waiting > 0 ? `${String(waiting)} waiting on you` : "", failed > 0 ? `${String(failed)} failed` : ""].filter(Boolean);
    liveSummary.textContent = parts.join(" · ");
    liveSummary.hidden = parts.length === 0;
    liveSummary.dataset["tone"] = waiting > 0 || failed > 0 ? "attention" : "busy";
  }

  let modelSelect: HTMLSelectElement | null = null;
  function field(label: string, control: HTMLElement): HTMLElement {
    const wrap = el("label", "flow-field");
    wrap.append(el("span", "flow-field-label", label), control);
    if (control instanceof HTMLSelectElement) enhanceSelect(control, control === modelSelect ? { searchPlaceholder: "Search models", minWidth: 280 } : { search: false });
    return wrap;
  }

  function renderInspector(cards = cardsFor(current())): void {
    const flow = current();
    // Typing in the task box survives a status tick: only rebuild what is not being typed in.
    const composing = document.activeElement instanceof HTMLTextAreaElement && document.activeElement.classList.contains("flow-task-input") && taskSection.body.contains(document.activeElement);
    if (!composing) taskSection.body.replaceChildren();
    settingsSection.body.replaceChildren();
    settingsSection.element.hidden = false;
    if (selection?.kind === "link") {
      const link = flow.links.find((one) => one.id === selection?.id);
      if (link === undefined) { selection = null; renderInspector(cards); return; }
      inspectorTitle.textContent = "Link";
      taskSection.element.hidden = true;
      settingsSection.title.textContent = "Link";
      renderLinkInspector(flow, link);
      return;
    }
    taskSection.element.hidden = false;
    const agent = selection?.kind === "agent" ? flow.agents.find((one) => one.id === selection?.id) : undefined;
    if (agent === undefined) {
      inspectorTitle.textContent = "Details";
      taskSection.title.textContent = "Agents";
      settingsSection.title.textContent = "How it works";
      if (!composing) renderRoster(flow, cards);
      const steps = el("ol", "flow-steps");
      for (const text of [
        "The agent with the lightning mark is the chat itself: every message reaches it first.",
        "Each agent takes over the kinds of work it handles. A coding task goes to the Coder.",
        "Drag from an agent's right edge to another agent to hand work on. Click a link to make it a review or a question instead.",
        "Give a task on a card runs that agent on its own. Pause keeps the chat from handing it work.",
        "Turn the flow On, for every chat or the chats you choose. Copy link shares the whole setup.",
      ]) steps.append(el("li", "", text));
      settingsSection.body.append(steps, el("p", "flow-muted", `Up to ${String(MAX_FLOW_AGENTS)} agents. Each runs on the chat's model unless you give it its own. Fold panels with [ ] and \\.`));
      paintPanels(false);
      return;
    }
    inspectorTitle.textContent = agent.name;
    taskSection.title.textContent = "Status and task";
    settingsSection.title.textContent = "Settings";
    if (!composing) renderAgentStatus(flow, agent, cards.get(agent.id)!);
    else { refreshAgentStatus(cards.get(agent.id)!); composerSync?.(cards.get(agent.id)!); }
    renderAgentSettings(flow, agent);
    paintPanels(false);
  }

  /** Nothing selected: every agent in one list, its status beside it, a click away. */
  function renderRoster(flow: AgentFlow, cards: ReadonlyMap<string, FlowCardView>): void {
    const list = el("ul", "flow-roster");
    list.setAttribute("aria-label", "Agents in this flow");
    for (const agent of flow.agents) {
      const card = cards.get(agent.id)!;
      const item = el("li", "flow-roster-item");
      item.dataset["color"] = agent.color;
      item.dataset["phase"] = card.phase;
      const open = el("button", "flow-roster-open");
      open.type = "button";
      const tile = el("span", "flow-roster-icon");
      tile.append(createIcon(ROLE_ICON[agent.role]));
      const text = el("span", "flow-roster-text");
      text.append(el("strong", "", agent.name), el("span", "", card.blocked ?? card.step));
      open.append(tile, text, statusChip(card));
      open.setAttribute("aria-label", `${agent.name}: ${card.phaseLabel}. ${card.blocked ?? card.step}. Open details`);
      open.addEventListener("click", () => select({ kind: "agent", id: agent.id }));
      item.append(open);
      list.append(item);
    }
    taskSection.body.append(list);
  }

  /** The selected agent's status block, then the box to give it a task. */
  function renderAgentStatus(flow: AgentFlow, agent: FlowAgent, card: FlowCardView): void {
    const block = el("div", "flow-status-block");
    block.dataset["phase"] = card.phase;
    taskSection.body.append(block);
    refreshAgentStatus(card, block);
    const entry = agent.id === flow.entry;
    const busy = card.phase === "starting" || card.phase === "working";
    const composer = el("form", "flow-task");
    composer.dataset["agent"] = agent.id;
    const input = el("textarea", "flow-input flow-textarea flow-task-input");
    input.rows = 3;
    input.maxLength = 20_000;
    input.value = drafts.get(agent.id) ?? "";
    input.placeholder = entry ? "Ask the chat, e.g. plan the checkout page" : `What should ${agent.name} do? e.g. fix the login bug in src/auth`;
    input.setAttribute("aria-label", entry ? "Ask the chat" : `Give ${agent.name} a task`);
    input.addEventListener("input", () => { drafts.set(agent.id, input.value); syncStart(); });
    const start = textButton(entry ? "Put in chat" : `Start ${agent.name}`, entry ? MessageSquare : Play, "flow-button flow-button-primary flow-task-start");
    start.type = "submit";
    const hint = el("p", "flow-muted flow-task-hint");
    hint.textContent = entry
      ? "The chat plays this agent: your words go into the chat's message box for you to send."
      : `Runs on ${card.modelLabel}, in its own copy of the project, so you keep working.${agent.readOnly ? " Read-only: it reports and never edits." : ""} Ctrl+Enter starts it.`;
    // The card can change while you type (it starts, fails, gets blocked): the button follows it.
    let latest = card;
    const syncStart = (): void => {
      const working = latest.phase === "starting" || latest.phase === "working";
      start.disabled = latest.blocked !== null || working || input.value.trim() === "";
      start.title = latest.blocked ?? (working ? `${agent.name} is busy. Stop it first, or wait.` : input.value.trim() === "" ? "Write the task first" : "");
    };
    composerSync = (next) => { latest = next; syncStart(); };
    syncStart();
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); composer.requestSubmit(); }
    });
    composer.addEventListener("submit", (event) => {
      event.preventDefault();
      if (start.disabled) return;
      const text = input.value.trim();
      if (entry) {
        deps.draftInChat?.(text);
        if (deps.draftInChat === undefined) deps.showChat();
        drafts.delete(agent.id);
        input.value = "";
        say("In the chat's message box. Send it when you are ready.");
        return;
      }
      drafts.delete(agent.id);
      input.value = "";
      void startTask(agent.id, text);
    });
    const row = el("div", "flow-task-row");
    row.append(start);
    composer.append(el("span", "flow-field-label", entry ? "Ask the chat" : `Give ${agent.name} a task`), input, row, hint);
    taskSection.body.append(composer);
  }

  function refreshAgentStatus(card: FlowCardView, target?: HTMLElement): void {
    const block = target ?? taskSection.body.querySelector<HTMLElement>(".flow-status-block");
    const agent = selection?.kind === "agent" ? current().agents.find((one) => one.id === selection?.id) : undefined;
    if (block === null || agent === undefined) return;
    block.dataset["phase"] = card.phase;
    const line = el("div", "flow-status-line");
    line.append(statusChip(card), el("span", "flow-status-model", card.modelLabel));
    const step = el("p", "flow-status-step", card.step);
    const children: HTMLElement[] = [line, step];
    const bar = progressBar(card);
    if (bar !== null) children.push(bar);
    if (card.blocked !== null) {
      const why = el("p", "flow-status-blocked", card.blocked);
      why.setAttribute("role", "status");
      children.push(why);
    }
    const actions = el("div", "flow-status-actions");
    // The task box below is how a task is given here, so the panel does not repeat that button.
    const all = [card.primary, ...card.secondary].filter((one): one is FlowCardAction => one !== null && one !== "assign" && one !== "ask-chat");
    all.forEach((action, index) => actions.append(actionButton(agent, action, index === 0 && action === card.primary, false)));
    if (all.length > 0) children.push(actions);
    block.replaceChildren(...children);
  }

  function renderLinkInspector(flow: AgentFlow, link: FlowLink): void {
    const from = flow.agents.find((agent) => agent.id === link.from)?.name ?? link.from;
    const to = flow.agents.find((agent) => agent.id === link.to)?.name ?? link.to;
    const kind = el("select", "flow-select");
    for (const option of FLOW_LINK_KINDS) kind.append(new Option(`${from} ${FLOW_LINK_LABELS[option]} ${to}`, option, false, option === link.kind));
    kind.addEventListener("change", () => {
      replace({ ...flow, links: flow.links.map((one) => one.id === link.id ? { ...one, kind: kind.value as FlowLinkKind } : one) });
      render(); save();
    });
    const remove = textButton("Remove link", Trash2, "flow-button flow-button-danger");
    remove.addEventListener("click", () => { replace(disconnect(flow, link.id)); selection = null; render(); save(); });
    settingsSection.body.append(el("p", "flow-muted", `${from} → ${to}`), field("What it means", kind), remove);
  }

  function renderAgentSettings(flow: AgentFlow, agent: FlowAgent): void {
    const update = (patch: Partial<Omit<FlowAgent, "id">>, redraw = true): void => {
      const edit = updateAgent(current(), agent.id, patch);
      if (!edit.ok) { say(edit.message); return; }
      replace(edit.flow);
      if (redraw) render(); else { renderNodes(); renderLinks(); }
      save();
    };

    const name = el("input", "flow-input");
    name.value = agent.name;
    name.maxLength = 60;
    name.addEventListener("change", () => { if (name.value.trim()) update({ name: name.value.trim() }); });

    const role = el("select", "flow-select");
    for (const option of FLOW_ROLES) role.append(new Option(ROLE_LABEL[option], option, false, option === agent.role));
    role.addEventListener("change", () => {
      const next = role.value as FlowRole;
      // A new role brings its own work and instructions unless the person wrote their own.
      const preset = ROLE_PRESETS[next];
      const ownWords = agent.instructions !== ROLE_PRESETS[agent.role].instructions;
      update({ role: next, handles: [...preset.handles], readOnly: preset.readOnly, ...(ownWords ? {} : { instructions: preset.instructions }) });
    });

    const shapes = el("div", "flow-shapes");
    shapes.setAttribute("role", "radiogroup");
    shapes.setAttribute("aria-label", "Shape");
    for (const shape of FLOW_SHAPES) {
      const option = el("button", "flow-shape-option");
      option.type = "button";
      option.dataset["shape"] = shape;
      option.title = SHAPE_LABEL[shape];
      option.setAttribute("role", "radio");
      option.setAttribute("aria-checked", String(shape === agent.shape));
      option.setAttribute("aria-label", SHAPE_LABEL[shape]);
      option.append(el("span", "flow-shape-swatch"));
      option.addEventListener("click", () => update({ shape }));
      shapes.append(option);
    }

    const colors = el("div", "flow-colors");
    colors.setAttribute("role", "radiogroup");
    colors.setAttribute("aria-label", "Colour");
    for (const color of FLOW_COLORS) {
      const option = el("button", "flow-color-option");
      option.type = "button";
      option.dataset["color"] = color;
      option.title = color;
      option.setAttribute("role", "radio");
      option.setAttribute("aria-checked", String(color === agent.color));
      option.setAttribute("aria-label", color);
      option.addEventListener("click", () => update({ color }));
      colors.append(option);
    }

    const handles = el("div", "flow-handles");
    for (const kind of TASK_KINDS) {
      const wrap = el("label", "flow-chip");
      const box = el("input");
      box.type = "checkbox";
      box.checked = agent.handles.includes(kind);
      box.addEventListener("change", () => {
        const next: TaskKind[] = TASK_KINDS.filter((one) => one === kind ? box.checked : current().agents.find((a) => a.id === agent.id)?.handles.includes(one) ?? false);
        update({ handles: next }, false);
        wrap.classList.toggle("is-on", box.checked);
      });
      wrap.classList.toggle("is-on", box.checked);
      wrap.append(box, el("span", "", TASK_KIND_LABELS[kind]));
      handles.append(wrap);
    }

    const model = el("select", "flow-select");
    modelSelect = model;
    model.append(new Option("The chat's model", ""));
    for (const provider of providers.filter((one) => one.hasKey || !one.needsKey)) {
      const group = document.createElement("optgroup");
      group.label = provider.displayName;
      for (const entry of provider.models.slice(0, 60)) group.append(new Option(entry.name ?? entry.id, `${provider.id}\u0000${entry.id}`));
      model.append(group);
    }
    const chosen = agent.model === null ? "" : `${agent.model.provider}\u0000${agent.model.model}`;
    if (chosen !== "" && ![...model.options].some((option) => option.value === chosen)) model.append(new Option(`${agent.model?.model ?? ""} (not connected)`, chosen));
    model.value = chosen;
    model.addEventListener("change", () => {
      const [provider, id] = model.value.split("\u0000");
      update({ model: provider && id ? { provider, model: id } : null });
    });

    const readOnly = el("label", "flow-check");
    const readBox = el("input");
    readBox.type = "checkbox";
    readBox.checked = agent.readOnly;
    readBox.addEventListener("change", () => update({ readOnly: readBox.checked }));
    readOnly.append(readBox, el("span", "", "Read-only (reads and reports, never edits)"));

    const instructions = el("textarea", "flow-input flow-textarea");
    instructions.value = agent.instructions;
    instructions.maxLength = 2_000;
    instructions.rows = 6;
    instructions.addEventListener("change", () => { if (instructions.value.trim()) update({ instructions: instructions.value.trim() }, false); });

    const actions = el("div", "flow-inspector-actions");
    if (agent.id !== flow.entry) {
      const entry = textButton("Receives every message", Zap);
      entry.title = "Make this the agent the chat plays";
      entry.addEventListener("click", () => { replace({ ...current(), entry: agent.id }); render(); save(); });
      actions.append(entry);
    }
    const remove = textButton("Remove agent", Trash2, "flow-button flow-button-danger");
    remove.addEventListener("click", () => { selection = null; apply(removeAgent(current(), agent.id)); });
    actions.append(remove);

    settingsSection.body.append(
      field("Name", name), field("Role", role), field("Shape", shapes), field("Colour", colors),
      field("Takes over", handles), field("Model", model), readOnly, field("Instructions", instructions), actions,
    );
  }

  function render(): void {
    if (!flows.some((flow) => flow.id === currentId)) currentId = flows[0]?.id ?? "";
    const cards = cardsFor(current());
    renderToolbar(cards);
    renderNodes(cards);
    renderLinks();
    renderInspector(cards);
    paintView();
  }

  /** Status ticks redraw the cards and the panel, coalesced into one frame. */
  let liveQueued = false;
  function scheduleLive(): void {
    if (liveQueued || !loaded) return;
    liveQueued = true;
    queueMicrotask(() => {
      liveQueued = false;
      const cards = cardsFor(current());
      renderToolbar(cards);
      renderNodes(cards);
      renderInspector(cards);
    });
  }

  function select(next: Selection): void {
    selection = next;
    render();
  }

  /* ── Acting on an agent ────────────────────────────────────────────── */
  /** Open the details panel on an agent with its task box ready to type in. */
  function focusTask(agentId: string): void {
    selection = { kind: "agent", id: agentId };
    let next = setCollapsed(panels, "inspector", false);
    next = setCollapsed(next, "task", false);
    if (next !== panels) setPanels(next);
    render();
    taskSection.body.querySelector<HTMLTextAreaElement>(".flow-task-input")?.focus({ preventScroll: true });
  }

  function note(agentId: string, phase: FlowAgentLive["phase"], step: string): void {
    const now = Date.now();
    local.set(agentId, { phase, step, done: 0, total: 0, source: "run", runId: local.get(agentId)?.runId ?? null, sessionId: null, startedAt: now, updatedAt: now });
    scheduleLive();
  }

  /** The flow agent as a saved-agent profile, so a task runs exactly as the board's runs do. */
  function profileFor(agent: FlowAgent): AgentProfile {
    return {
      id: flowRoleId(agent.id),
      name: agent.name,
      instructions: agent.instructions,
      provider: agent.model?.provider ?? status?.activeProvider ?? "",
      model: agent.model?.model ?? status?.activeModel ?? "",
      ...(agent.model === null ? { useCurrentModel: true } : {}),
      ...(agent.readOnly ? { toolAccess: "read-only" as const } : {}),
    };
  }

  async function startTask(agentId: string, prompt: string): Promise<void> {
    const flow = current();
    const agent = flow.agents.find((one) => one.id === agentId);
    if (agent === undefined) return;
    const ready = agentReadiness(flow, agent, readinessInput());
    if (!ready.ok) { say(ready.reason); return; }
    // Visible at once: the card says Starting before anything is saved or set up.
    note(agentId, "starting", "Saving your open files");
    try {
      await deps.saveAllOpenFiles?.();
      note(agentId, "starting", "Setting up its own copy of the project");
      const configured = await window.adcode.aiTeam.configure(buildSoloRun(prompt, profileFor(agent)));
      teams.set(configured.id, configured);
      note(agentId, "starting", "Starting");
      const started = await window.adcode.aiTeam.start(configured.id);
      teams.set(started.id, started);
      local.delete(agentId);
      say(`${agent.name} is on it. Its work shows on the card and on the Runs tab.`);
    } catch (error) {
      const reason = errorText(error, `${agent.name} could not start.`);
      note(agentId, "failed", reason);
      say(reason);
    }
    scheduleLive();
  }

  async function act(agentId: string, action: FlowCardAction, control?: HTMLButtonElement): Promise<void> {
    const flow = current();
    const agent = flow.agents.find((one) => one.id === agentId);
    if (agent === undefined) return;
    if (control) control.disabled = true;
    try {
      switch (action) {
        case "assign":
        case "ask-chat":
          focusTask(agentId);
          return;
        case "pause":
        case "resume": {
          const edit = setAgentPaused(flow, agentId, action === "pause");
          if (!edit.ok) { say(edit.message); return; }
          replace(edit.flow);
          render(); save();
          say(action === "pause" ? `${agent.name} paused: the chat hands it no work until you resume it.` : `${agent.name} is back in the flow.`);
          return;
        }
        case "stop": {
          const runId = runIdFor(agentId);
          if (runId === null) return;
          if (!await deps.confirm(`Stop ${agent.name}?`, "Its unfinished changes are thrown away. Your project is not touched.", "Stop")) return;
          note(agentId, "idle", "Stopping");
          const stopped = await window.adcode.aiTeam.cancel(runId);
          teams.set(stopped.id, stopped);
          local.delete(agentId);
          scheduleLive();
          return;
        }
        case "start": {
          const runId = runIdFor(agentId);
          if (runId === null) return;
          note(agentId, "starting", "Starting");
          await deps.saveAllOpenFiles?.();
          const started = await window.adcode.aiTeam.start(runId);
          teams.set(started.id, started);
          local.delete(agentId);
          scheduleLive();
          return;
        }
        case "connect":
          if (deps.openConnect) deps.openConnect(); else say("Open Connect a model from the command palette.");
          return;
        case "open-folder":
          if (deps.openFolder) deps.openFolder(); else say("Open a project folder first.");
          return;
        case "open-run":
          if (deps.openRuns) deps.openRuns(); else say("Its run is on the Runs tab.");
          return;
        case "open-chat":
          deps.showChat();
          return;
      }
    } catch (error) {
      const reason = errorText(error, "That did not work. Try again.");
      say(reason);
      if (action === "start") note(agentId, "failed", reason);
    } finally {
      if (control?.isConnected) control.disabled = false;
    }
  }

  /* ── Gestures ──────────────────────────────────────────────────────── */
  function wireNode(node: HTMLElement): void {
    node.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      const id = node.dataset["id"] ?? "";
      const target = event.target instanceof Element ? event.target : null;
      // A button on the card is a click, not the start of a drag.
      if (target?.closest("button")) return;
      if (target?.closest("[data-port='out']")) { startConnect(id, event); return; }
      const agent = current().agents.find((one) => one.id === id);
      if (agent === undefined) return;
      if (!(selection?.kind === "agent" && selection.id === id)) select({ kind: "agent", id });
      const start = toWorld(event.clientX, event.clientY);
      const origin = { x: agent.x, y: agent.y };
      let moved = false;
      node.setPointerCapture(event.pointerId);
      node.classList.add("is-dragging");
      const move = (next: PointerEvent): void => {
        const at = toWorld(next.clientX, next.clientY);
        const x = Math.round(origin.x + at.x - start.x), y = Math.round(origin.y + at.y - start.y);
        if (!moved && Math.hypot(at.x - start.x, at.y - start.y) < 3) return;
        moved = true;
        replace(moveAgent(current(), id, x, y));
        node.style.left = `${String(x)}px`;
        node.style.top = `${String(y)}px`;
        renderLinks();
      };
      const up = (): void => {
        node.classList.remove("is-dragging");
        node.removeEventListener("pointermove", move);
        node.removeEventListener("pointerup", up);
        node.removeEventListener("pointercancel", up);
        if (moved) save();
      };
      node.addEventListener("pointermove", move);
      node.addEventListener("pointerup", up);
      node.addEventListener("pointercancel", up);
    });
    node.addEventListener("focus", () => {
      const id = node.dataset["id"] ?? "";
      if (!(selection?.kind === "agent" && selection.id === id)) { selection = { kind: "agent", id }; const cards = cardsFor(current()); renderToolbar(cards); renderNodes(cards); renderLinks(); renderInspector(cards); }
    });
    node.addEventListener("keydown", (event) => {
      if (event.target !== node) return;
      const id = node.dataset["id"] ?? "";
      const agent = current().agents.find((one) => one.id === id);
      if (agent === undefined) return;
      const step = event.shiftKey ? 40 : 10;
      const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const move = delta[event.key];
      if (move !== undefined) {
        event.preventDefault();
        replace(moveAgent(current(), id, agent.x + move[0], agent.y + move[1]));
        renderNodes(); renderLinks(); save();
      } else if (event.key === "Enter") {
        event.preventDefault();
        const primary = cardsFor(current()).get(id)?.primary ?? null;
        if (primary !== null) void act(id, primary);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        selection = null;
        apply(removeAgent(current(), id));
        stage.focus();
      }
    });
  }

  function startConnect(fromId: string, event: PointerEvent): void {
    const from = current().agents.find((agent) => agent.id === fromId);
    if (from === undefined) return;
    const a = port(from, "out");
    stage.classList.add("is-connecting");
    const move = (next: PointerEvent): void => {
      const at = toWorld(next.clientX, next.clientY);
      draft.setAttribute("d", linkPath(a.x, a.y, at.x, at.y));
      for (const node of nodes.querySelectorAll<HTMLElement>(".flow-node")) node.classList.remove("is-target");
      const over = document.elementFromPoint(next.clientX, next.clientY)?.closest<HTMLElement>(".flow-node");
      if (over && over.dataset["id"] !== fromId) over.classList.add("is-target");
    };
    const up = (next: PointerEvent): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      stage.classList.remove("is-connecting");
      draft.setAttribute("d", "");
      for (const node of nodes.querySelectorAll<HTMLElement>(".flow-node")) node.classList.remove("is-target");
      const over = document.elementFromPoint(next.clientX, next.clientY)?.closest<HTMLElement>(".flow-node");
      const toId = over?.dataset["id"];
      if (toId === undefined || toId === fromId) return;
      const edit = connect(current(), fromId, toId, "handoff");
      if (!edit.ok) { say(edit.message); return; }
      replace(edit.flow);
      selection = { kind: "link", id: `${fromId}-${toId}` };
      render(); save();
    };
    move(event);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.button !== 1) return;
    if (event.target instanceof Element && event.target.closest(".flow-zoom, .flow-node, .flow-link")) return;
    if (selection !== null) select(null);
    const start = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y };
    stage.setPointerCapture(event.pointerId);
    stage.classList.add("is-panning");
    const move = (next: PointerEvent): void => { view.x = start.vx + next.clientX - start.x; view.y = start.vy + next.clientY - start.y; paintView(); };
    const up = (): void => { stage.classList.remove("is-panning"); stage.removeEventListener("pointermove", move); stage.removeEventListener("pointerup", up); };
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerup", up);
  });
  stage.addEventListener("wheel", (event) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) >= Math.abs(event.deltaX)) zoomAt(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.clientX, event.clientY);
    else { view.x -= event.deltaX; paintView(); }
  }, { passive: false });
  stage.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types.includes("application/x-adcode-flow-role")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }
  });
  stage.addEventListener("drop", (event) => {
    const role = event.dataTransfer?.getData("application/x-adcode-flow-role") as FlowRole | undefined;
    if (role === undefined || !FLOW_ROLES.includes(role)) return;
    event.preventDefault();
    const at = toWorld(event.clientX, event.clientY);
    const size = nodeSize(ROLE_PRESETS[role].shape);
    apply(addAgent(current(), role, at.x - size.width / 2, at.y - size.height / 2), true);
  });
  stage.addEventListener("keydown", (event) => {
    if (event.target !== stage) return;
    if ((event.key === "Delete" || event.key === "Backspace") && selection?.kind === "link") {
      event.preventDefault();
      replace(disconnect(current(), selection.id));
      selection = null; render(); save();
    } else if (event.key === "Escape") select(null);
  });
  zoomIn.addEventListener("click", () => { const r = stage.getBoundingClientRect(); zoomAt(1.2, r.left + r.width / 2, r.top + r.height / 2); });
  zoomOut.addEventListener("click", () => { const r = stage.getBoundingClientRect(); zoomAt(1 / 1.2, r.left + r.width / 2, r.top + r.height / 2); });
  fit.addEventListener("click", () => fitView());

  /* ── Toolbar actions ───────────────────────────────────────────────── */
  flowSelect.addEventListener("change", () => { currentId = flowSelect.value; selection = null; clearLit(); render(); fitView(); });
  newFlow.addEventListener("click", () => {
    if (flows.length >= MAX_FLOWS) { say(`Up to ${String(MAX_FLOWS)} flows. Delete one to make another.`); return; }
    const id = flowIdFor("flow", flows.map((flow) => flow.id));
    const created: AgentFlow = { ...defaultFlow(id), name: `Flow ${String(flows.length + 1)}`, enabled: false };
    flows = [...flows, created];
    currentId = id; selection = null;
    render(); fitView(); save();
  });
  renameFlow.addEventListener("click", () => {
    void deps.prompt("Rename this flow", "A short name you will recognise in the list.", current().name).then((name) => {
      if (name === null || !name.trim()) return;
      replace({ ...current(), name: name.trim().slice(0, 80) }); render(); save();
    });
  });
  deleteFlow.addEventListener("click", () => {
    if (flows.length <= 1) return;
    const flow = current();
    void deps.confirm(`Delete "${flow.name}"?`, "Its agents and links are removed from this machine. Chats it ran in keep their history.", "Delete flow").then((sure) => {
      if (!sure) return;
      flows = flows.filter((one) => one.id !== flow.id);
      currentId = flows[0]?.id ?? ""; selection = null;
      render(); fitView(); save();
    });
  });
  enabled.addEventListener("change", () => {
    const flow = current();
    // Only one flow runs for every chat: turning another on for all chats turns this one's peer off.
    flows = flows.map((one) => one.id === flow.id ? { ...one, enabled: enabled.checked } : enabled.checked && flow.scope.kind === "all" && one.scope.kind === "all" ? { ...one, enabled: false } : one);
    render(); save();
    say(enabled.checked ? (flow.scope.kind === "all" ? "On for every chat. Your next message goes through this flow." : "On for the chats you chose.") : "Off. Chats work on their own again.");
  });
  scope.addEventListener("change", () => {
    const flow = current();
    replace({ ...flow, scope: scope.value === "chats" ? { kind: "chats", chatIds: flow.scope.kind === "chats" ? flow.scope.chatIds : [] } : { kind: "all" } });
    render(); save();
    if (scope.value === "chats") void pickChats();
  });
  chooseChats.addEventListener("click", () => void pickChats());
  shareLink.addEventListener("click", () => {
    const link = encodeFlowLink(current());
    void window.adcode.clipboard.writeText(link).then(() => say("Link copied. Anyone with ADCode can paste it into Import to get this flow."), () => say("Could not copy the link."));
  });
  importLink.addEventListener("click", () => {
    void deps.prompt("Import a flow", "Paste a flow link someone shared with you.", "").then((text) => {
      if (text === null) return;
      const result = decodeFlowLink(text);
      if (!result.ok) { say(result.message); return; }
      if (flows.length >= MAX_FLOWS) { say(`Up to ${String(MAX_FLOWS)} flows. Delete one to import another.`); return; }
      const id = flowIdFor(result.flow.id, flows.map((flow) => flow.id));
      // An imported flow starts off: nobody's chats change until they turn it on.
      flows = [...flows, { ...result.flow, id, enabled: false }];
      currentId = id; selection = null;
      render(); fitView(); save();
      say(`Imported "${result.flow.name}" with ${String(result.flow.agents.length)} agents. Turn it On to use it.`);
    });
  });

  /** A checklist of saved chats; the flow runs only in the ticked ones. */
  async function pickChats(): Promise<void> {
    const sessions: readonly ChatSessionView[] = await chatSessions().catch(() => []);
    const flow = current();
    const chosen = new Set(flow.scope.kind === "chats" ? flow.scope.chatIds : []);
    const sheet = el("div", "flow-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-label", "Choose chats for this flow");
    const list = el("div", "flow-sheet-list");
    if (sessions.length === 0) list.append(el("p", "flow-muted", "No saved chats in this project yet. Start one, then choose it here."));
    for (const session of [...sessions].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 200)) {
      const row = el("label", "flow-check");
      const box = el("input");
      box.type = "checkbox";
      box.checked = chosen.has(session.id);
      box.addEventListener("change", () => { if (box.checked) chosen.add(session.id); else chosen.delete(session.id); });
      row.append(box, el("span", "", session.title));
      list.append(row);
    }
    const done = textButton("Done", null, "flow-button flow-button-primary");
    const close = (): void => {
      replace({ ...current(), scope: { kind: "chats", chatIds: [...chosen] } });
      sheet.remove(); render(); save();
    };
    done.addEventListener("click", close);
    sheet.addEventListener("keydown", (event) => { if (event.key === "Escape") close(); });
    sheet.append(el("h3", "flow-heading", "Run this flow in"), list, done);
    element.querySelector(".flow-sheet")?.remove();
    element.append(sheet);
    sheet.querySelector<HTMLInputElement>("input")?.focus();
  }

  /* ── Try it ────────────────────────────────────────────────────────── */
  function clearLit(): void {
    for (const timer of litTimers) window.clearTimeout(timer);
    litTimers = [];
    lit = [];
  }
  tryBox.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = tryInput.value.trim();
    if (!text) { tryInput.focus(); return; }
    const flow = current();
    const kind = classifyTask(text);
    const lead = routeTask(flow, kind);
    const path = pipelineFor(flow, kind);
    clearLit();
    // Light the path one agent at a time, so the hand-offs read as a sequence.
    path.forEach((_agent, index) => {
      litTimers.push(window.setTimeout(() => { lit = path.slice(0, index + 1).map((one) => one.id); renderNodes(); renderLinks(); }, index * 420));
    });
    litTimers.push(window.setTimeout(() => { lit = []; renderNodes(); renderLinks(); }, path.length * 420 + 2_600));
    const paused = flow.agents.filter((agent) => agent.paused === true).length;
    tryResult.textContent = `${TASK_KIND_LABELS[kind]} work: ${lead.name} takes over${path.length > 1 ? `, then ${path.slice(1).map((agent) => agent.name).join(", ")}` : ""}.${paused > 0 ? ` ${String(paused)} paused agent${paused === 1 ? " is" : "s are"} skipped.` : ""}${flow.enabled ? "" : " Turn the flow On to use it in chat."}`;
  });

  /* ── Loading and live updates ──────────────────────────────────────── */
  function adopt(raw: unknown): void {
    const next = readFlows(raw);
    // First visit: one flow to start from, off until the person turns it on.
    flows = next.length > 0 ? next : [{ ...defaultFlow(), enabled: false }];
    if (!flows.some((flow) => flow.id === currentId)) currentId = flows[0]!.id;
  }
  async function refreshStatus(): Promise<void> {
    const [aiStatus, folder, budget] = await Promise.all([
      window.adcode.ai.status().catch(() => null),
      window.adcode.workspace?.current?.().catch(() => null) ?? Promise.resolve(null),
      window.adcode.aiUsage?.allowance?.().catch(() => null) ?? Promise.resolve(null),
    ]);
    status = aiStatus;
    providers = aiStatus?.providers ?? [];
    const root = folder !== null && typeof folder === "object" && "root" in folder && typeof (folder as { root?: unknown }).root === "string" ? (folder as { root: string }).root : null;
    hasFolder = root !== null;
    allowance = budget === null ? null : { blocked: budget.blocked, resetsAt: budget.resetsAt };
    if (panelsFor !== panelsKey(root)) adoptPanels(root);
  }
  async function load(): Promise<void> {
    const [values, runs] = await Promise.all([
      window.adcode.settings.read(),
      window.adcode.aiTeam?.list?.().catch(() => [] as readonly AiTeamView[]) ?? Promise.resolve([] as readonly AiTeamView[]),
      refreshStatus(),
    ]);
    for (const team of runs) teams.set(team.id, team);
    lastSaved = typeof values[FLOWS_SETTING] === "string" ? values[FLOWS_SETTING] : "";
    adopt(values[FLOWS_SETTING]);
    loaded = true;
    render();
    requestAnimationFrame(() => fitView());
  }
  let modelKey = "";
  window.adcode.settings.onChanged((values) => {
    if (!loaded) return;
    const value = values[FLOWS_SETTING];
    if (typeof value === "string" && value !== lastSaved) {
      lastSaved = value;
      adopt(value);
      render();
    }
    // A model switched elsewhere: the cards' model line and readiness may have changed.
    const nextModel = JSON.stringify([values["adcode.ai.provider"], values["adcode.ai.model"]]);
    if (nextModel === modelKey) return;
    const first = modelKey === "";
    modelKey = nextModel;
    if (!first) void refreshStatus().then(() => scheduleLive(), () => undefined);
  });
  window.adcode.aiTeam?.onChanged?.((team) => { teams.set(team.id, team); scheduleLive(); });
  window.adcode.aiTeam?.onRemoved?.((id) => { teams.delete(id); progress.delete(id); scheduleLive(); });
  window.adcode.aiLive?.onEvent?.(({ source, event }) => {
    if (!teams.has(source.teamId) && !source.roleId.startsWith("flow-")) return;
    progress.set(source.teamId, applyLiveEvent(progress.get(source.teamId), event));
    scheduleLive();
  });
  window.adcode.ai.onEvent?.((event) => { if (tracker.apply(event, flows, Date.now())) scheduleLive(); });
  window.adcode.ai.onQuestion?.((question) => { if (tracker.question(question.sessionId, true, flows, Date.now())) scheduleLive(); });
  window.adcode.ai.onQuestionDone?.((done) => { if (tracker.question(done.sessionId, false, flows, Date.now())) scheduleLive(); });
  window.adcode.workspace?.onChanged?.(() => { void refreshStatus().then(() => scheduleLive(), () => undefined); });
  adoptPanels(null);

  return {
    element,
    shown() {
      document.body.dataset["flowOpen"] = "true";
      if (!loaded) void load().catch(() => say("Could not load your flows."));
      else { void refreshStatus().then(() => scheduleLive(), () => undefined); requestAnimationFrame(() => paintView()); }
    },
    hidden() {
      delete document.body.dataset["flowOpen"];
      clearLit();
      element.querySelector(".flow-sheet")?.remove();
    },
    togglePanels() {
      setPanels(toggleAll(panels));
    },
  };
}
