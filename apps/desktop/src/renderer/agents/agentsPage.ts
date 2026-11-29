/**
 * The Agents page: every agent run as a box on a live board, and the agents you have saved.
 *
 * Boxes sit in Working, Needs you and Ready, with today's finished runs folded underneath.
 * Each box has its agent's mascot, whose face follows the run. Starting a task makes a solo
 * run - one agent, its own isolated copy of the project - so several can work at once while
 * you keep chatting; the parallel limit and the budget are enforced in the main process.
 *
 * The board is rendered from `agentBoardModel.ts`, which is where its rules are tested. This
 * file is wiring: data in from IPC, keyed DOM updates out, and the actions behind each button.
 * Boxes are updated in place, so a mascot's animation never restarts on a status tick.
 */
import type { AiStatus, AiTeamView, AiWorkspaceTaskView } from "../../shared/api.ts";
import {
  AGENT_PROFILES_SETTING,
  buildNamedAgentTeam,
  buildSoloRun,
  continuationPrompt,
  parseAgentProfiles,
  removeAgentProfile,
  saveAgentProfile,
  saveAgentProfileWithDuties,
  type AgentProfile,
} from "../ai/agentProfiles.ts";
import { askThemed } from "../dialogs/confirmDialog.ts";
import { isWebSurface } from "../surface.ts";
import { createIcon, ICON } from "../workbench/icons.ts";
import { agentBoxActions, boardSummary, buildBoard, evidenceChips, phaseForStatus, statusBadge, type BoxAction, type BoxColumn, type BoxModel } from "./agentBoardModel.ts";
import { openAgentEditorDialog, openNewTaskDialog, openRaceCompareDialog, openRunDetailDialog } from "./agentDialogs.ts";
import { checksFromTraces, riskFlags, type RiskFlag, type RunCheck } from "../../shared/runEvidence.ts";
import { createAgentMascot, mascotMoodForStatus, type AgentMascot } from "./agentMascot.ts";
import { defaultMascotFor, type MascotLook } from "./mascotStyle.ts";
import { EMPTIED_MARKER, STARTERS_MARKER, shouldSeedStarters, starterAgents } from "./starterAgents.ts";
import { indexForStagger, markFor, measure, motionAllowed, playFlip } from "../motionFlip.ts";

/** A run that was under way... */
const UNDER_WAY: ReadonlySet<string> = new Set(["queued", "running", "merging"]);
/** ...and one that just finished well, which earns the ring. */
const FINISHED_WELL: ReadonlySet<string> = new Set(["ready", "completed", "applied"]);

export interface AgentsPageDeps {
  /** Runs start from an isolated copy of the files on disk, so unsaved edits are saved first. */
  readonly saveAllOpenFiles: () => void | Promise<void>;
  readonly chat: {
    busy(): { readonly busy: boolean; readonly title: string };
    onBusyChange(listener: (busy: boolean) => void): void;
  };
  readonly showChat: () => void;
  /** Put text in the chat's composer (never sends) and show the chat. */
  readonly draftInChat: (text: string) => void;
  /** Open a staged change in the existing review. */
  readonly reviewTask: (task: AiWorkspaceTaskView) => void;
  readonly openConnect: () => void;
  readonly openFolder: () => void;
  readonly askText: (title: string, body: string, value: string) => Promise<string | null>;
  /** The ad ledger's preformatted available balance, or "" when there is none to show. */
  readonly onEarnings?: (listener: (label: string) => void) => void;
}

export interface AgentsPage {
  readonly element: HTMLElement;
  shown(): void;
  hidden(): void;
  refresh(): Promise<void>;
  newTask(agentId?: string | null): void;
  newAgent(): void;
  /** Open a saved agent's editor - from its window in the chat, say. Unknown ids do nothing. */
  editAgent(id: string): void;
  /** New task with Race switched on. */
  newRace(): void;
  /** New task about something picked elsewhere, such as an element in Preview. */
  newTaskAbout(attachment: { readonly label: string; readonly text: string }): void;
}

const ACTION_LABEL: Readonly<Record<BoxAction, string>> = {
  stop: "Stop",
  start: "Start",
  review: "Review",
  apply: "Apply",
  "apply-continue": "Apply & continue",
  discard: "Discard",
  undo: "Undo",
  continue: "Continue",
  resolve: "Resolve",
  retry: "Run again",
  "open-chat": "Open in chat",
  "raise-cap": "Run with a higher cap",
  resume: "Resume",
  connect: "Connect a model",
  rethink: "Try another way",
  compare: "Compare",
};

const COLUMNS: readonly { readonly id: Exclude<BoxColumn, "finished">; readonly label: string; readonly empty: string }[] = [
  { id: "working", label: "Working", empty: "No agent is working. Start a task and it shows up here." },
  { id: "needs-you", label: "Needs you", empty: "Nothing is waiting for you." },
  { id: "ready", label: "Ready", empty: "Finished work that needs a look appears here." },
];

const CHAT_LOOK: MascotLook = { shape: "circle", color: "blue" };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1_000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : fallback;
}

interface BoxEntry {
  readonly li: HTMLLIElement;
  readonly open: HTMLButtonElement;
  readonly mascots: HTMLElement;
  readonly title: HTMLElement;
  readonly who: HTMLElement;
  readonly status: HTMLElement;
  readonly meta: HTMLElement;
  readonly race: HTMLElement;
  readonly badge: HTMLElement;
  readonly time: HTMLElement;
  readonly progress: HTMLElement;
  readonly evidence: HTMLElement;
  readonly warnings: HTMLElement;
  readonly actions: HTMLElement;
  readonly management: HTMLElement;
  mascotList: AgentMascot[];
  lookKey: string;
  actionKey: string;
  evidenceKey: string;
  managementKey: string;
}

export function createAgentsPage(deps: AgentsPageDeps): AgentsPage {
  const element = el("div", "agents-page");
  element.setAttribute("aria-labelledby", "agents-title");

  /* ── Header ────────────────────────────────────────────────────────────── */
  const header = el("header", "agents-header");
  const headingBlock = el("div", "agents-heading");
  const title = el("h1", "agents-title", "Agents");
  title.id = "agents-title";
  const summary = el("p", "agents-summary", "Nothing running");
  summary.setAttribute("role", "status");
  summary.setAttribute("aria-live", "polite");
  // Spend beside earnings, as the ledger formats them: the renderer does no arithmetic on
  // ad money (§1), so there is deliberately no "ads covered X%".
  const earnings = el("p", "agents-earnings");
  earnings.hidden = true;
  deps.onEarnings?.((label) => {
    earnings.hidden = label === "";
    earnings.textContent = label === "" ? "" : `Your ad earnings: ${label} available`;
  });
  headingBlock.append(title, summary, earnings);
  const newTaskButton = el("button", "agents-primary", "New task");
  newTaskButton.type = "button";
  newTaskButton.prepend(createIcon(ICON.plus));
  newTaskButton.title = "Give an agent a task; it works in its own copy of the project";
  newTaskButton.addEventListener("click", () => newTask(null));
  const headerActions = el("div", "agents-header-actions");
  headerActions.append(newTaskButton);
  header.append(headingBlock, headerActions);

  const connectBanner = el("div", "agents-banner");
  connectBanner.hidden = true;
  const connectText = el("p", "", "Choose a free model or connect your own provider to run agents.");
  const connectButton = el("button", "agents-secondary", "Connect a model");
  connectButton.type = "button";
  connectButton.addEventListener("click", () => deps.openConnect());
  connectBanner.append(connectText, connectButton);

  const folderBanner = el("div", "agents-banner");
  folderBanner.hidden = true;
  const folderButton = el("button", "agents-secondary", "Open a project");
  folderButton.type = "button";
  folderButton.addEventListener("click", () => deps.openFolder());
  folderBanner.append(el("p", "", "Agents work on a project. Open a folder to start one."), folderButton);

  const notice = el("p", "agents-notice");
  notice.setAttribute("role", "alert");
  notice.hidden = true;
  let noticeTimer: number | undefined;
  function say(text: string): void {
    notice.textContent = text;
    notice.hidden = text === "";
    if (noticeTimer !== undefined) window.clearTimeout(noticeTimer);
    if (text !== "") noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 9_000);
  }

  /* ── Board ─────────────────────────────────────────────────────────────── */
  const board = el("section", "agents-board");
  board.setAttribute("aria-label", "Agent runs");
  const columnLists = new Map<BoxColumn, { list: HTMLUListElement; count: HTMLElement; empty: HTMLElement }>();
  for (const column of COLUMNS) {
    const section = el("section", "agents-column");
    section.dataset["column"] = column.id;
    const heading = el("h2", "agents-column-title");
    heading.id = `agents-column-${column.id}`;
    const count = el("span", "agents-count", "0");
    heading.append(document.createTextNode(column.label), count);
    const list = el("ul", "agents-list");
    list.setAttribute("role", "list");
    list.setAttribute("aria-labelledby", heading.id);
    const empty = el("p", "agents-empty", column.empty);
    section.append(heading, list, empty);
    board.append(section);
    columnLists.set(column.id, { list, count, empty });
  }
  const finished = el("details", "agents-finished");
  const finishedSummary = el("summary", "agents-finished-summary", "Finished today (0)");
  const finishedList = el("ul", "agents-list agents-finished-list");
  finishedList.setAttribute("role", "list");
  finishedList.setAttribute("aria-label", "Finished today");
  finished.append(finishedSummary, finishedList);
  finished.hidden = true;
  columnLists.set("finished", { list: finishedList, count: finishedSummary, empty: el("p", "") });

  /* ── Library ───────────────────────────────────────────────────────────── */
  const library = el("section", "agents-library");
  library.setAttribute("aria-labelledby", "agents-library-title");
  const libraryHead = el("div", "agents-library-head");
  const libraryTitle = el("h2", "agents-library-title", "Your agents");
  libraryTitle.id = "agents-library-title";
  const libraryHint = el("p", "agents-library-hint", "Specialists you can hand a task to. Each has its own look, model and tools.");
  const selectButton = el("button", "agents-secondary", "Select for a Team");
  selectButton.type = "button";
  selectButton.setAttribute("aria-pressed", "false");
  selectButton.title = "Pick two to four agents to split one task";
  const libraryText = el("div", "");
  libraryText.append(libraryTitle, libraryHint);
  // Picking agents builds an AI Team, which needs git worktrees on a computer: not on the web.
  libraryHead.append(libraryText, ...(isWebSurface() ? [] : [selectButton]));
  const teamBar = el("div", "agents-team-bar");
  teamBar.hidden = true;
  const teamText = el("p", "", "Pick two to four agents.");
  teamText.setAttribute("role", "status");
  const teamStart = el("button", "agents-primary", "Set up Team");
  teamStart.type = "button";
  const teamCancel = el("button", "agents-secondary", "Cancel");
  teamCancel.type = "button";
  teamBar.append(teamText, teamStart, teamCancel);
  const grid = el("ul", "agents-grid");
  grid.setAttribute("role", "list");
  grid.setAttribute("aria-labelledby", libraryTitle.id);
  library.append(libraryHead, teamBar, grid);

  element.append(header, connectBanner, folderBanner, notice, board, finished, library);

  /* ── State ─────────────────────────────────────────────────────────────── */
  let profiles: AgentProfile[] = [];
  const teams = new Map<string, AiTeamView>();
  const removedRuns = new Set<string>();
  const removingRuns = new Set<string>();
  let tasks: readonly AiWorkspaceTaskView[] = [];
  let status: AiStatus | null = null;
  let hasFolder = true;
  let visible = false;
  let selecting = false;
  const selected = new Set<string>();
  const entries = new Map<string, BoxEntry>();
  /** Proof of work per finished run, fetched once per update of that run. */
  const evidence = new Map<string, { readonly key: number; readonly checks: readonly RunCheck[]; readonly risks: readonly RiskFlag[] }>();
  const evidenceLoading = new Set<string>();
  let lastBoard: ReturnType<typeof buildBoard> | null = null;

  const profileFor = (id: string | undefined): AgentProfile | null => profiles.find((agent) => agent.id === id) ?? null;
  const lookFor = (id: string): MascotLook => profileFor(id)?.mascot ?? defaultMascotFor(id);

  /* ── Rendering ─────────────────────────────────────────────────────────── */
  // Coalesce a burst of change events into one render. A microtask rather than a frame: a
  // board in a hidden or occluded window must still be current when it is next shown.
  let renderQueued = false;
  function scheduleRender(): void {
    if (renderQueued) return;
    renderQueued = true;
    queueMicrotask(() => { renderQueued = false; render(); });
  }

  function render(): void {
    const chat = deps.chat.busy();
    const now = Date.now();
    const next = buildBoard({ teams: [...teams.values()], tasks, chat: { streaming: chat.busy, title: chat.title }, now });
    // Measure before anything moves, so a box that changes column can glide there. Only on
    // screen, and never on the first render - a board that appears should not dance.
    const animate = lastBoard !== null && element.offsetParent !== null && motionAllowed();
    const before = animate ? measure([...entries].map(([id, entry]) => [id, entry.li] as const)) : null;
    lastBoard = next;
    summary.textContent = boardSummary(next);
    connectBanner.hidden = status === null || status.ready;
    folderBanner.hidden = hasFolder;
    const live = new Set<string>();
    for (const [column, target] of columnLists) {
      const boxes = next[column];
      for (const box of boxes) live.add(box.id);
      boxes.forEach((box, index) => {
        const known = entries.get(box.id);
        const entry = known ?? createEntry(box.id);
        if (known === undefined && animate) markFor(entry.li, "enter", "true", 700);
        updateEntry(entry, box, now);
        const at = target.list.children[index];
        if (at !== entry.li) target.list.insertBefore(entry.li, at ?? null);
      });
      if (column === "finished") {
        finished.hidden = boxes.length === 0;
        finishedSummary.textContent = `Finished today (${boxes.length})`;
      } else {
        target.count.textContent = String(boxes.length);
        target.count.dataset["count"] = String(boxes.length);
        target.empty.hidden = boxes.length > 0;
      }
    }
    for (const [id, entry] of entries) {
      if (live.has(id)) continue;
      entry.li.remove();
      entries.delete(id);
    }
    if (before !== null) playFlip(new Map([...entries].map(([id, entry]) => [id, entry.li])), before);
    syncTicker(next.working.length > 0);
  }

  function createEntry(id: string): BoxEntry {
    const li = el("li", "agent-box");
    li.setAttribute("role", "listitem");
    li.dataset["id"] = id;
    const open = el("button", "agent-box-open");
    open.type = "button";
    /*
     * The box, top to bottom (redesigned 17 November 2026 after issue-tracker and deploy-list
     * cards): a status chip and the elapsed time; the mascot, title and who is on it; one line
     * of what it is doing now, with a moving bar while it works; quiet metadata chips. Every
     * state is a word on the chip, never colour alone.
     */
    const head = el("span", "agent-box-head");
    const badge = el("span", "agent-box-badge");
    const time = el("span", "agent-box-time");
    const race = el("span", "agent-box-race");
    race.hidden = true;
    head.append(badge, race, time);
    const mascots = el("span", "agent-box-mascots");
    const text = el("span", "agent-box-text");
    const titleNode = el("strong", "agent-box-title");
    const who = el("span", "agent-box-who");
    text.append(titleNode, who);
    const identity = el("span", "agent-box-identity");
    identity.append(mascots, text);
    const statusNode = el("span", "agent-box-status");
    const progress = el("span", "agent-box-progress");
    progress.setAttribute("aria-hidden", "true");
    const meta = el("span", "agent-box-meta");
    open.append(head, identity, statusNode, progress, meta);
    const evidence = el("div", "agent-box-evidence");
    evidence.setAttribute("aria-label", "Proof of work");
    const warnings = el("ul", "agent-box-warnings");
    const actions = el("div", "agent-box-actions");
    const management = el("div", "agent-box-management");
    li.append(open, evidence, warnings, actions, management);
    open.addEventListener("click", () => {
      const box = findBox(id);
      if (box !== null) openDetail(box);
    });
    const entry: BoxEntry = { li, open, mascots, title: titleNode, who, status: statusNode, meta, race, badge, time, progress, evidence, warnings, actions, management, mascotList: [], lookKey: "", actionKey: "", evidenceKey: "", managementKey: "" };
    entries.set(id, entry);
    return entry;
  }

  function updateEntry(entry: BoxEntry, box: BoxModel, now: number): void {
    const previous = entry.li.dataset["status"];
    entry.li.dataset["status"] = box.status;
    // The five words every agent card shares (idle, working, waiting on you, done, failed), so a run
    // here and an agent on the Flow page read the same.
    entry.li.dataset["phase"] = phaseForStatus(box.status);
    if (previous !== undefined && UNDER_WAY.has(previous) && FINISHED_WELL.has(box.status) && motionAllowed()) {
      markFor(entry.li, "celebrate", "true", 900);
    }
    entry.li.dataset["kind"] = box.kind;
    const looks = box.kind === "chat" ? [CHAT_LOOK] : box.roleIds.slice(0, 3).map(lookFor);
    const lookKey = JSON.stringify(looks);
    const mood = mascotMoodForStatus(box.status);
    if (lookKey !== entry.lookKey) {
      entry.lookKey = lookKey;
      entry.mascotList = looks.map((look, index) => createAgentMascot({ look, mood, size: index === 0 ? 34 : 24 }));
      entry.mascots.replaceChildren(...entry.mascotList.map((mascot) => mascot.element));
      entry.mascots.dataset["count"] = String(looks.length);
    } else {
      for (const mascot of entry.mascotList) mascot.setMood(mood);
    }
    entry.title.textContent = box.title;
    entry.who.textContent = [box.agentLabel, box.modelLabel].filter(Boolean).join(" · ");
    entry.status.textContent = box.statusText;
    entry.title.title = box.title;
    entry.who.title = entry.who.textContent;
    entry.status.title = box.statusText;
    const running = box.column === "working";
    const badge = statusBadge(box.status);
    entry.badge.textContent = badge.label;
    entry.badge.dataset["tone"] = badge.tone;
    entry.li.dataset["tone"] = badge.tone;
    entry.time.textContent = running ? elapsed(now - box.startedAt) : "";
    entry.time.hidden = !running;
    entry.progress.hidden = box.status !== "running" && box.status !== "merging";
    const metaChips = [
      box.files > 0 ? `${box.files} file${box.files === 1 ? "" : "s"}` : "",
      box.usage,
      box.cost ?? "",
    ].filter(Boolean);
    const metaKey = metaChips.join("|");
    if (entry.meta.dataset["key"] !== metaKey) {
      entry.meta.dataset["key"] = metaKey;
      entry.meta.replaceChildren(...metaChips.map((text) => el("span", "agent-box-meta-chip", text)));
    }
    entry.race.hidden = box.raceLabel === null;
    entry.race.textContent = box.raceLabel ?? "";
    const proof = evidence.get(box.id);
    const chips = proof === undefined ? [] : evidenceChips(proof.checks, proof.risks);
    const evidenceKey = JSON.stringify(chips);
    if (evidenceKey !== entry.evidenceKey) {
      entry.evidenceKey = evidenceKey;
      entry.evidence.replaceChildren(...chips.map((chip) => {
        const node = el("span", "agent-chip", chip.text);
        node.dataset["tone"] = chip.tone;
        node.title = chip.title;
        return node;
      }));
    }
    entry.warnings.replaceChildren(...box.warnings.map((warning) => el("li", "", warning)));
    if (box.kind !== "chat" && box.combinedTaskId !== null && box.column !== "working") void loadEvidence(box);
    entry.open.setAttribute("aria-label", `${box.title}. ${box.agentLabel}. ${box.statusText}.${box.warnings.length > 0 ? ` Warning: ${box.warnings.join(". ")}.` : ""} Open details`);
    const actionKey = box.actions.join(",");
    if (actionKey !== entry.actionKey) {
      entry.actionKey = actionKey;
      entry.actions.replaceChildren(...box.actions.map((action, index) => {
        const control = el("button", index === 0 ? "agent-box-action agent-box-action-primary" : "agent-box-action", ACTION_LABEL[action]);
        control.type = "button";
        control.dataset["action"] = action;
        control.addEventListener("click", () => {
          const current = findBox(box.id);
          if (current !== null) void act(action, current, control);
        });
        return control;
      }));
    }
    const managementKey = JSON.stringify([box.kind, box.column, box.roleIds.map((id) => profileFor(id)?.name)]);
    if (managementKey !== entry.managementKey) {
      entry.managementKey = managementKey;
      entry.management.replaceChildren();
      if (box.kind !== "chat") {
        const add = (label: string, action: string, run: (current: BoxModel) => void, danger = false): HTMLButtonElement => {
          const control = el("button", `agent-box-manage${danger ? " agent-box-action-danger" : ""}`, label);
          control.type = "button";
          control.dataset["manage"] = action;
          control.setAttribute("aria-label", `${label}: ${box.title}`);
          control.addEventListener("click", () => {
            const current = findBox(box.id);
            if (current !== null) run(current);
          });
          entry.management.append(control);
          return control;
        };
        if (box.kind === "solo") {
          const edit = add("Edit run", "edit", (current) => void editRun(current));
          edit.disabled = running;
          edit.title = running ? "Stop this run to change its task or model" : "Change the task, model and tools for a new attempt";
        }
        const agent = box.kind === "solo" ? profileFor(box.roleIds[0]) : null;
        if (agent !== null) add("Edit agent", "agent", () => void editAgent(agent));
        const remove = add("Delete run", "delete", (current) => void deleteRun(current), true);
        remove.disabled = running;
        remove.title = running ? "Stop this run before deleting it" : "Remove this run from the board";
      }
    }
  }

  function findBox(id: string): BoxModel | null {
    if (lastBoard === null) return null;
    for (const column of ["working", "needs-you", "ready", "finished"] as const) {
      const box = lastBoard[column].find((candidate) => candidate.id === id);
      if (box !== undefined) return box;
    }
    return null;
  }

  let ticker: number | undefined;
  function syncTicker(needed: boolean): void {
    const want = needed && visible;
    if (want && ticker === undefined) ticker = window.setInterval(() => render(), 1_000);
    if (!want && ticker !== undefined) {
      window.clearInterval(ticker);
      ticker = undefined;
    }
  }

  function renderLibrary(): void {
    grid.replaceChildren();
    for (const agent of profiles) {
      const card = el("li", "agent-card");
      card.setAttribute("role", "listitem");
      card.dataset["selected"] = String(selected.has(agent.id));
      const mascot = createAgentMascot({ look: agent.mascot ?? defaultMascotFor(agent.id), mood: "happy", size: 44 });
      const text = el("div", "agent-card-text");
      const access = agent.toolAccess === undefined || agent.toolAccess === "all"
        ? "All tools"
        : agent.toolAccess === "read-only" ? "Read-only tools" : `${agent.toolAccess.length} tool${agent.toolAccess.length === 1 ? "" : "s"}`;
      const model = el("span", "agent-card-model", agent.useCurrentModel ? "Current model" : agent.model);
      model.title = agent.useCurrentModel ? "Uses your currently selected model" : agent.model;
      // Which of the chat's delegated work lands on this agent's model, so the routing is never invisible.
      const duties = agent.helperFor === undefined ? "" : ` · Chat's ${agent.helperFor.map((duty) => duty === "build" ? "coding" : "research").join(" and ")} helper`;
      const accessLabel = el("span", "agent-card-access", `${access}${duties}`);
      text.append(el("strong", "agent-card-name", agent.name), model, accessLabel, el("p", "agent-card-instructions", agent.instructions));
      const actions = el("div", "agent-card-actions");
      if (selecting) {
        const pick = el("label", "agent-card-pick");
        const box = el("input", "");
        box.type = "checkbox";
        box.checked = selected.has(agent.id);
        box.setAttribute("aria-label", `Add ${agent.name} to the Team`);
        box.addEventListener("change", () => {
          if (box.checked && selected.size >= 4) {
            box.checked = false;
            teamText.textContent = "A Team has at most four agents.";
            return;
          }
          if (box.checked) selected.add(agent.id); else selected.delete(agent.id);
          card.dataset["selected"] = String(box.checked);
          syncTeamBar();
        });
        pick.append(box, document.createTextNode("In the Team"));
        actions.append(pick);
      } else {
        const run = el("button", "agent-box-action agent-box-action-primary", "Run");
        run.type = "button";
        run.setAttribute("aria-label", `Give ${agent.name} a task`);
        run.addEventListener("click", () => newTask(agent.id));
        const edit = el("button", "agent-box-action", "Edit");
        edit.type = "button";
        edit.setAttribute("aria-label", `Edit ${agent.name}`);
        edit.addEventListener("click", () => void editAgent(agent));
        const copy = el("button", "agent-box-action", "Duplicate");
        copy.type = "button";
        copy.setAttribute("aria-label", `Duplicate ${agent.name}`);
        copy.addEventListener("click", () => void duplicateAgent(agent));
        // On the card, not only inside the editor: removing an agent should not take
        // opening it first to find the button.
        const remove = el("button", "agent-box-action agent-box-action-danger agent-card-delete", "Delete");
        remove.type = "button";
        remove.setAttribute("aria-label", `Delete ${agent.name}`);
        remove.addEventListener("click", () => void deleteAgent(agent));
        actions.append(run, edit, copy, remove);
      }
      card.append(mascot.element, text, actions);
      grid.append(card);
    }
    const add = el("li", "agent-card agent-card-new");
    add.setAttribute("role", "listitem");
    const addButton = el("button", "agent-card-add", "New agent");
    addButton.type = "button";
    addButton.prepend(createIcon(ICON.plus));
    addButton.addEventListener("click", () => newAgent());
    add.append(addButton);
    grid.append(add);
    indexForStagger(grid);
    // A repaint of the board may need new looks for agents that were just edited.
    for (const entry of entries.values()) entry.lookKey = "";
    scheduleRender();
  }

  function syncTeamBar(): void {
    teamBar.hidden = !selecting;
    selectButton.setAttribute("aria-pressed", String(selecting));
    selectButton.textContent = selecting ? "Done selecting" : "Select for a Team";
    teamText.textContent = selected.size < 2 ? `Pick ${selected.size === 0 ? "two to four" : "at least one more"} agent${selected.size === 1 ? "" : "s"}.` : `${selected.size} agents selected.`;
    teamStart.disabled = selected.size < 2;
  }
  selectButton.addEventListener("click", () => {
    selecting = !selecting;
    if (!selecting) selected.clear();
    syncTeamBar();
    renderLibrary();
  });
  teamCancel.addEventListener("click", () => {
    selecting = false;
    selected.clear();
    syncTeamBar();
    renderLibrary();
  });
  teamStart.addEventListener("click", () => void setUpTeam());

  /* ── Data ──────────────────────────────────────────────────────────────── */
  function upsert(team: AiTeamView): void {
    if (removedRuns.has(team.id)) return;
    teams.set(team.id, team);
    scheduleRender();
  }

  let refreshInFlight: Promise<void> | null = null;
  function refresh(): Promise<void> {
    if (refreshInFlight !== null) return refreshInFlight;
    refreshInFlight = load().finally(() => { refreshInFlight = null; });
    return refreshInFlight;
  }

  async function load(): Promise<void> {
    try {
      const board = Promise.all([
        window.adcode.aiTeam.list().catch(() => [] as readonly AiTeamView[]),
        window.adcode.aiWorkspace.list().catch(() => [] as readonly AiWorkspaceTaskView[]),
        window.adcode.ai.status().catch(() => null),
        window.adcode.workspace.current().catch(() => null),
      ]);
      const values = await window.adcode.settings.read();
      profiles = parseAgentProfiles(values[AGENT_PROFILES_SETTING]);
      await seedStarters();
      renderLibrary();
      const [list, taskList, aiStatus, current] = await board;
      status = aiStatus;
      hasFolder = current !== null && typeof current === "object" && "root" in current;
      teams.clear();
      for (const team of list) if (!removedRuns.has(team.id)) teams.set(team.id, team);
      tasks = taskList;
      renderLibrary();
      render();
    } catch (error) {
      say(errorText(error, "Could not load agents."));
    }
  }

  const readNote = (key: string): string | null => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  /** Remembers that the person emptied the list, so the starters stay away (shouldSeedStarters). */
  const noteEmptied = (emptied: boolean): void => {
    try {
      if (emptied) localStorage.setItem(EMPTIED_MARKER, "true");
      else localStorage.removeItem(EMPTIED_MARKER);
    } catch { /* Optional storage: at worst the starters come back to an empty list. */ }
  };

  /** Five ready-made agents for an empty list the person did not empty themselves. */
  async function seedStarters(): Promise<void> {
    const seed = shouldSeedStarters({
      agents: profiles.length,
      emptied: readNote(EMPTIED_MARKER) === "true",
      offeredBefore: readNote(STARTERS_MARKER) === "done",
      web: document.documentElement.dataset["surface"] === "web",
    });
    if (!seed) return;
    const starters = starterAgents({ provider: "", model: "", useCurrentModel: true });
    const values = await window.adcode.settings.write(AGENT_PROFILES_SETTING, JSON.stringify(starters));
    profiles = parseAgentProfiles(values[AGENT_PROFILES_SETTING]);
  }

  async function persistProfiles(next: AgentProfile[]): Promise<void> {
    const values = await window.adcode.settings.write(AGENT_PROFILES_SETTING, JSON.stringify(next));
    profiles = parseAgentProfiles(values[AGENT_PROFILES_SETTING]);
    // Written after the list it describes, so a lost save can only bring agents back.
    noteEmptied(profiles.length === 0);
    renderLibrary();
  }

  let taskRefresh: number | undefined;
  function scheduleTaskRefresh(): void {
    if (taskRefresh !== undefined) return;
    taskRefresh = window.setTimeout(() => {
      taskRefresh = undefined;
      void window.adcode.aiWorkspace.list().then((list) => { tasks = list; scheduleRender(); }).catch(() => undefined);
    }, 150);
  }

  window.adcode.aiTeam.onChanged((team) => upsert(team));
  window.adcode.aiTeam.onRemoved((id) => {
    removedRuns.add(id);
    teams.delete(id);
    evidence.delete(id);
    scheduleRender();
  });
  window.adcode.aiWorkspace.onChanged(() => scheduleTaskRefresh());
  window.adcode.settings.onChanged((values) => {
    const next = parseAgentProfiles(values[AGENT_PROFILES_SETTING]);
    if (JSON.stringify(next) === JSON.stringify(profiles)) return;
    // Emptied somewhere else (Settings, the assistant's own tools): the person's choice too.
    if (profiles.length > 0 && next.length === 0) noteEmptied(true);
    else if (next.length > 0) noteEmptied(false);
    profiles = next;
    renderLibrary();
  });
  window.adcode.workspace.onChanged(() => { if (visible) void refresh(); });
  deps.chat.onBusyChange(() => scheduleRender());

  /* ── Starting work ─────────────────────────────────────────────────────── */
  /** What a finished run proved and risked: from its recorded steps and its diff, not its words. */
  async function loadEvidence(box: BoxModel): Promise<void> {
    if (box.combinedTaskId === null || evidenceLoading.has(box.id) || evidence.get(box.id)?.key === box.updatedAt) return;
    evidenceLoading.add(box.id);
    try {
      const [traces, changes] = await Promise.all([window.adcode.aiTeam.traces(box.id), window.adcode.aiWorkspace.changes(box.combinedTaskId)]);
      evidence.set(box.id, { key: box.updatedAt, checks: checksFromTraces(traces), risks: riskFlags(changes) });
      scheduleRender();
    } catch {
      // No proof to show is better than a wrong one; the box stays as it is.
    } finally {
      evidenceLoading.delete(box.id);
    }
  }

  async function startRun(prompt: string, agent: AgentProfile | null, capDollars?: number, group?: string): Promise<void> {
    try {
      await deps.saveAllOpenFiles();
      const cap = capDollars ?? agent?.capDollars;
      const input = buildSoloRun(prompt, agent, { ...(cap === undefined ? {} : { capDollars: cap }), ...(group === undefined ? {} : { group }) });
      const configured = await window.adcode.aiTeam.configure(input);
      upsert(configured);
      try {
        upsert(await window.adcode.aiTeam.start(configured.id));
      } catch (error) {
        // It stays on the board under Needs you with Start, so the reason is fixable in place.
        say(errorText(error, "The agent could not start."));
      }
    } catch (error) {
      say(errorText(error, "Could not start the agent."));
    }
  }

  function newTask(agentId: string | null = null, extra: { readonly race?: boolean; readonly attachment?: { readonly label: string; readonly text: string } } = {}): void {
    void openNewTaskDialog({
      agents: profiles,
      agentId: profileFor(agentId ?? undefined)?.id ?? null,
      defaultModel: status?.activeModel ?? "",
      ...(extra.race === true ? { race: true } : {}),
      ...(extra.attachment === undefined ? {} : { attachment: extra.attachment }),
    }).then((request) => {
      if (request === null) return;
      if (request.raceAgentIds !== undefined) {
        // One lane per agent, same task, one group: compared when every lane is done.
        const group = `race-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
        for (const laneAgent of request.raceAgentIds) void startRun(request.prompt, profileFor(laneAgent ?? undefined), request.capDollars ?? profileFor(laneAgent ?? undefined)?.capDollars, group);
        say(`Race started with ${request.raceAgentIds.length} agents. Compare them when they finish.`);
        return;
      }
      void startRun(request.prompt, profileFor(request.agentId ?? undefined), request.capDollars);
    });
  }

  function followUp(box: BoxModel): void {
    const team = teams.get(box.id);
    if (team === undefined) return;
    const agent = profileFor(box.roleIds[0]);
    void openNewTaskDialog({
      agents: profiles,
      agentId: agent?.id ?? null,
      defaultModel: status?.activeModel ?? "",
      followUp: { title: box.title },
    }).then((request) => {
      if (request === null) return;
      const handoff = team.handoffs[team.handoffs.length - 1];
      const prompt = continuationPrompt(
        { prompt: team.prompt, summary: handoff?.summary ?? box.statusText, changedPaths: handoff?.changedPaths ?? [] },
        request.prompt,
      );
      void startRun(prompt, profileFor(request.agentId ?? undefined), request.capDollars);
    });
  }

  async function setUpTeam(): Promise<void> {
    const chosen = profiles.filter((agent) => selected.has(agent.id));
    if (chosen.length < 2) return;
    const request = await openNewTaskDialog({
      agents: profiles,
      agentId: null,
      defaultModel: status?.activeModel ?? "",
      team: { names: chosen.map((agent) => agent.name) },
    });
    if (request === null) return;
    try {
      await deps.saveAllOpenFiles();
      upsert(await window.adcode.aiTeam.configure(buildNamedAgentTeam(request.prompt, chosen)));
      selecting = false;
      selected.clear();
      syncTeamBar();
      renderLibrary();
      say("Team plan ready - press Start on its box under Needs you.");
    } catch (error) {
      say(errorText(error, "Could not set up the Team."));
    }
  }

  /* ── Box actions ───────────────────────────────────────────────────────── */
  function runAgent(team: AiTeamView): AgentProfile | null {
    const role = team.roles[0];
    if (role === undefined) return null;
    const saved = profileFor(role.id);
    const cap = team.budget.costMicrosLimit / 1_000_000;
    return {
      id: role.id.length <= 48 ? role.id : `agent-${crypto.randomUUID()}`,
      name: role.label.slice(0, 80),
      instructions: role.objective.slice(0, 2_000),
      provider: role.route?.provider ?? status?.activeProvider ?? "",
      model: role.route?.model ?? status?.activeModel ?? "",
      ...(role.route === undefined ? { useCurrentModel: true } : {}),
      ...(role.toolAccess === undefined ? {} : { toolAccess: role.toolAccess }),
      ...(saved?.mascot === undefined ? {} : { mascot: saved.mascot }),
      ...(cap >= 0.05 && cap <= 1_000 ? { capDollars: cap } : {}),
    };
  }

  async function editRun(box: BoxModel): Promise<void> {
    const team = teams.get(box.id);
    if (team === undefined || box.kind !== "solo" || box.column === "working") return;
    const aiStatus = await window.adcode.ai.status().catch(() => status);
    if (aiStatus !== null) status = aiStatus;
    const agent = runAgent(team);
    const result = await openAgentEditorDialog({
      agent,
      run: { prompt: team.prompt },
      providers: aiStatus?.providers ?? [],
      activeProvider: aiStatus?.activeProvider ?? "",
      activeModel: aiStatus?.activeModel ?? "",
      validate,
    });
    if (result?.kind !== "save" || result.prompt === undefined) return;
    await startRun(result.prompt, result.agent, result.agent.capDollars);
  }

  async function deleteRun(box: BoxModel): Promise<void> {
    if (box.kind === "chat" || box.column === "working" || removingRuns.has(box.id)) return;
    removingRuns.add(box.id);
    try {
      const pending = box.status === "ready" || box.status === "conflict" || box.status === "paused" || box.status === "budget";
      if (!await askThemed({ title: "Delete this run?", body: `Remove “${box.title}” from the board.${pending ? " Unapplied work from this run will be discarded." : ""} Applied project changes are kept.`, confirmLabel: "Delete run", danger: true })) return;
      if (!await window.adcode.aiTeam.remove(box.id)) {
        say("This run could not be deleted. Refresh and try again.");
        return;
      }
      removedRuns.add(box.id);
      teams.delete(box.id);
      evidence.delete(box.id);
      scheduleTaskRefresh();
      scheduleRender();
      say("Run deleted.");
    } catch (error) {
      say(errorText(error, "Could not delete the run."));
    } finally {
      removingRuns.delete(box.id);
    }
  }

  function combinedTask(box: BoxModel): AiWorkspaceTaskView | null {
    return box.combinedTaskId === null ? null : (tasks.find((task) => task.id === box.combinedTaskId) ?? null);
  }

  async function applyAll(box: BoxModel): Promise<boolean> {
    if (box.combinedTaskId === null) return false;
    const changes = await window.adcode.aiWorkspace.changes(box.combinedTaskId);
    const result = await window.adcode.aiWorkspace.apply(box.combinedTaskId, changes.map((change) => ({ path: change.path, acceptedHunkIds: change.hunks.map((hunk) => hunk.id) })));
    if (!result.ok) say(result.message);
    scheduleTaskRefresh();
    return result.ok;
  }

  function chatSummary(box: BoxModel): string {
    const team = teams.get(box.id);
    const handoff = team?.handoffs[team.handoffs.length - 1];
    const files = handoff?.changedPaths ?? [];
    return [
      `About the agent run "${box.title}" (${box.agentLabel}, ${box.statusText}):`,
      handoff?.summary ? `It reported: ${handoff.summary}` : "",
      files.length > 0 ? `Files it changed: ${files.slice(0, 20).join(", ")}` : "",
      "",
      "",
    ].filter((line, index, all) => line !== "" || index >= all.length - 2).join("\n");
  }

  async function act(action: BoxAction, box: BoxModel, control?: HTMLButtonElement): Promise<void> {
    if (control) control.disabled = true;
    try {
      const team = teams.get(box.id);
      switch (action) {
        case "connect":
          deps.openConnect();
          return;
        case "open-chat":
          if (box.kind === "chat") deps.showChat();
          else deps.draftInChat(chatSummary(box));
          return;
        case "stop": {
          const running = box.column === "working";
          if (running && !await askThemed({ title: "Stop this agent?", body: "Its unfinished changes are thrown away. Your project is not touched.", confirmLabel: "Stop", danger: true })) return;
          upsert(await window.adcode.aiTeam.cancel(box.id));
          return;
        }
        case "start":
        case "resume":
          await deps.saveAllOpenFiles();
          upsert(await window.adcode.aiTeam.start(box.id));
          return;
        case "review":
        case "resolve": {
          const task = combinedTask(box);
          if (task !== null) deps.reviewTask(task);
          else openDetail(box);
          return;
        }
        case "apply":
          await applyAll(box);
          return;
        case "apply-continue":
          if (await applyAll(box)) followUp(box);
          return;
        case "discard": {
          if (box.combinedTaskId === null) return;
          if (!await askThemed({ title: "Discard this work?", body: "The agent's changes are thrown away. Your project files are not touched.", confirmLabel: "Discard", danger: true })) return;
          await window.adcode.aiWorkspace.discard(box.combinedTaskId);
          scheduleTaskRefresh();
          return;
        }
        case "undo": {
          if (box.combinedTaskId === null) return;
          const result = await window.adcode.aiWorkspace.rollback(box.combinedTaskId);
          if (!result.ok) say(result.message);
          scheduleTaskRefresh();
          return;
        }
        case "continue":
          followUp(box);
          return;
        case "rethink": {
          if (team === undefined) return;
          const reason = team.nodes.find((node) => node.failure !== null)?.failure ?? "it got stuck";
          await startRun(`${team.prompt}\n\nA previous attempt at this task was stopped - ${reason}. Do not repeat that approach: step back, check the assumption that kept failing, and try a different way.`, runAgent(team));
          return;
        }
        case "compare":
          openCompare(box);
          return;
        case "retry":
          if (team !== undefined) await startRun(team.prompt, runAgent(team));
          return;
        case "raise-cap": {
          if (team === undefined) return;
          const spent = team.budget.usedCostMicros / 1_000_000;
          const answer = await deps.askText("Run again with a higher cap", "The stopped run is closed and the task starts again with this cost cap, in US dollars.", String(Math.max(1, Math.ceil(spent * 2))));
          if (answer === null) return;
          const dollars = Number(answer);
          if (!Number.isFinite(dollars) || dollars <= 0) { say("A cost cap is an amount above zero, like 2 or 5.50."); return; }
          if (team.state !== "cancelled") await window.adcode.aiTeam.cancel(team.id).catch(() => undefined);
          await startRun(team.prompt, runAgent(team), dollars);
          return;
        }
      }
    } catch (error) {
      say(errorText(error, "That did not work. Try again."));
    } finally {
      if (control?.isConnected) control.disabled = false;
    }
  }

  /** Every lane of a race side by side; keeping one applies it and discards the rest. */
  function openCompare(box: BoxModel): void {
    if (lastBoard === null || box.group === null) return;
    const lanes = [...lastBoard.working, ...lastBoard["needs-you"], ...lastBoard.ready, ...lastBoard.finished].filter((lane) => lane.group === box.group).sort((a, b) => a.startedAt - b.startedAt);
    openRaceCompareDialog({
      lanes: lanes.map((lane) => {
        const proof = evidence.get(lane.id);
        const team = teams.get(lane.id);
        return {
          box: lane,
          mascot: createAgentMascot({ look: lookFor(lane.roleIds[0] ?? lane.id), mood: mascotMoodForStatus(lane.status), size: 36 }).element,
          summary: team?.handoffs.map((handoff) => handoff.summary).join("\n\n") ?? "",
          chips: proof === undefined ? [] : evidenceChips(proof.checks, proof.risks),
        };
      }),
      onKeep: (laneId) => void keepLane(laneId, lanes),
    });
  }

  async function keepLane(laneId: string, lanes: readonly BoxModel[]): Promise<void> {
    const kept = lanes.find((lane) => lane.id === laneId);
    if (kept === undefined) return;
    try {
      if (!await applyAll(kept)) return;
      for (const lane of lanes) {
        if (lane.id === laneId || lane.status !== "ready" || lane.combinedTaskId === null) continue;
        await window.adcode.aiWorkspace.discard(lane.combinedTaskId).catch(() => null);
      }
      scheduleTaskRefresh();
      say(`Kept ${kept.agentLabel}'s work; the other lanes were discarded.`);
    } catch (error) {
      say(errorText(error, "Could not keep that lane."));
    }
  }

  function openDetail(box: BoxModel): void {
    if (box.kind === "chat") { deps.showChat(); return; }
    const team = teams.get(box.id);
    const handoff = team?.handoffs[team.handoffs.length - 1];
    const task = combinedTask(box);
    const looks = box.roleIds.slice(0, 3).map(lookFor);
    const mascots = el("span", "agent-box-mascots");
    for (const [index, look] of looks.entries()) mascots.append(createAgentMascot({ look, mood: mascotMoodForStatus(box.status), size: index === 0 ? 48 : 32 }).element);
    openRunDetailDialog({
      box,
      summary: team?.handoffs.map((item) => item.summary).join("\n\n") ?? "",
      changedPaths: task?.changedPaths ?? handoff?.changedPaths ?? [],
      loadTraces: () => window.adcode.aiTeam.traces(box.id),
      mascot: mascots,
      evidence: evidence.get(box.id) ?? null,
      management: [
        ...(box.kind === "solo" && box.column !== "working" ? [{ label: "Edit run", run: () => void editRun(box) }] : []),
        ...box.roleIds.flatMap((id) => {
          const agent = profileFor(id);
          return agent === null ? [] : [{ label: `Edit ${agent.name}`, run: () => void editAgent(agent) }];
        }),
        ...(box.column !== "working" ? [{ label: "Delete run", danger: true, run: () => void deleteRun(box) }] : []),
      ],
      actions: [
        ...agentBoxActions(box.status, box.kind === "team" ? "team" : "solo")
          .filter((action) => action !== "open-chat")
          .map((action, index) => ({ label: ACTION_LABEL[action], primary: index === 0, run: () => void act(action, box) })),
        { label: "Open in chat", run: () => void act("open-chat", box) },
      ],
    });
  }

  /* ── Agents ────────────────────────────────────────────────────────────── */
  function validate(agent: AgentProfile): string | null {
    try {
      saveAgentProfile(profiles, agent);
      return null;
    } catch (error) {
      return errorText(error, "Check the agent's name, instructions and model.");
    }
  }

  async function editAgent(agent: AgentProfile | null): Promise<void> {
    const aiStatus = status ?? await window.adcode.ai.status().catch(() => null);
    const result = await openAgentEditorDialog({
      agent,
      providers: aiStatus?.providers ?? [],
      activeProvider: aiStatus?.activeProvider ?? "",
      activeModel: aiStatus?.activeModel ?? "",
      validate,
    });
    if (result === null) return;
    try {
      if (result.kind === "delete") {
        await deleteAgent(result.agent);
        return;
      }
      // An agent that takes the chat's coding or research work takes it over from whichever agent had it.
      await persistProfiles(saveAgentProfileWithDuties(profiles, result.agent));
      say(`${result.agent.name} saved.`);
    } catch (error) {
      say(errorText(error, "Could not save the agent."));
    }
  }

  async function deleteAgent(agent: AgentProfile): Promise<void> {
    if (!await askThemed({ title: `Delete ${agent.name}?`, body: "Runs it already did stay on the board. This cannot be undone.", confirmLabel: "Delete", danger: true })) return;
    try {
      await persistProfiles(removeAgentProfile(profiles, agent.id));
      say(`${agent.name} deleted.`);
    } catch (error) {
      say(errorText(error, "Could not delete the agent."));
    }
  }

  async function duplicateAgent(agent: AgentProfile): Promise<void> {
    // A copy does not also become the chat's default helper: one agent holds each kind of work.
    const { helperFor: _duties, ...original } = agent;
    const copy: AgentProfile = { ...original, id: `agent-${crypto.randomUUID()}`, name: `${agent.name} copy`.slice(0, 80) };
    try {
      await persistProfiles(saveAgentProfile(profiles, copy));
      say(`${copy.name} added.`);
    } catch (error) {
      say(errorText(error, "Could not duplicate the agent."));
    }
  }

  function newAgent(): void {
    void editAgent(null);
  }

  syncTeamBar();
  return {
    element,
    shown(): void {
      visible = true;
      void refresh();
    },
    hidden(): void {
      visible = false;
      syncTicker(false);
    },
    refresh,
    newTask: (agentId) => newTask(agentId ?? null),
    newRace: () => newTask(null, { race: true }),
    newTaskAbout: (attachment) => newTask(null, { attachment }),
    newAgent,
    editAgent(id) {
      // The page may not have read its agents yet when it is opened straight to one.
      const open = (): boolean => {
        const agent = profiles.find((candidate) => candidate.id === id);
        if (agent !== undefined) void editAgent(agent);
        return agent !== undefined;
      };
      if (!open()) void refresh().then(() => open());
    },
  };
}
