/**
 * Running now: a small glass box in the chat's top-right corner over every agent at work.
 *
 * Folded, it is one pill - a pulsing dot and "3 running" - and it is only there while
 * something runs. Unfolded, it lists each agent: what it is doing this moment, the files it
 * holds, and Open, Message and Stop; Stop all stops every one after a confirmation. `/running`,
 * the composer's + menu and AI: Show Running Now unfold it, and Run in parallel unfolds it
 * after starting a batch. Asked for with nothing running, it unfolds to say so and leaves
 * when folded again.
 *
 * It reads again when the main process says the runs changed, and every two seconds while
 * anything is shown - what an agent is doing changes faster than a run starts or ends.
 * Replaced the Running now dialog (2 Dec 2026): a modal hid the very chats it was watching.
 */
import { ChevronDown, ChevronUp, Rows3, Settings2, Square } from "lucide";
import type { AdcodeApi } from "../../shared/api.ts";
import { createIcon } from "../workbench/icons.ts";
import { runningSummary, type RunningRow } from "./runningNowModel.ts";

export interface RunningNowDeps {
  readonly ai: Pick<AdcodeApi["ai"], "runningNow" | "tellChat" | "cancel" | "onRunsChanged">;
  readonly board: Pick<AdcodeApi["aiTeam"], "list" | "cancel">;
  readonly openChat: (id: string) => void;
  readonly openBoard: () => void;
  readonly openRunParallel: () => void;
  readonly openSetting: () => void;
  readonly confirm: (title: string, body: string, confirmLabel: string) => Promise<boolean>;
}

export interface RunningNowTray {
  /** The box; the chat places it over its conversation. */
  readonly element: HTMLElement;
  /** Unfold it, even with nothing running. */
  open(): void;
  /** Fold it back to the pill (or away, with nothing running). */
  fold(): void;
  isOpen(): boolean;
}

/** How often a shown Running now reads again. */
const REFRESH_MS = 2_000;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, className: string, title?: string): HTMLButtonElement {
  const node = make("button", className, label);
  node.type = "button";
  if (title !== undefined) node.title = title;
  return node;
}

function iconButton(icon: Parameters<typeof createIcon>[0], label: string, className: string): HTMLButtonElement {
  const node = make("button", className);
  node.type = "button";
  node.title = label;
  node.setAttribute("aria-label", label);
  node.append(createIcon(icon));
  return node;
}

export function createRunningNowTray(deps: RunningNowDeps): RunningNowTray {
  const tray = make("section", "running-tray");
  tray.setAttribute("aria-label", "Running now");
  tray.hidden = true;
  tray.dataset["open"] = "false";

  // Folded: the pill.
  const pill = make("button", "running-tray-pill");
  pill.type = "button";
  pill.setAttribute("aria-expanded", "false");
  const pillDot = make("span", "running-tray-dot");
  pillDot.setAttribute("aria-hidden", "true");
  const pillLabel = make("span", "running-tray-pill-label", "Running now");
  const pillChevron = make("span", "running-tray-chevron");
  pillChevron.setAttribute("aria-hidden", "true");
  pillChevron.append(createIcon(ChevronDown));
  pill.append(pillDot, pillLabel, pillChevron);

  // Unfolded: the panel under the pill.
  const panel = make("div", "running-tray-panel");
  panel.id = `running-tray-panel-${Math.random().toString(36).slice(2, 8)}`;
  pill.setAttribute("aria-controls", panel.id);
  panel.hidden = true;
  const headline = make("p", "running-tray-headline");
  headline.setAttribute("aria-live", "polite");
  const list = make("div", "running-tray-list");
  list.setAttribute("role", "list");
  const empty = make("div", "running-tray-empty");
  empty.append(
    make("p", "", "No agent is working right now."),
    make("p", "running-tray-hint", "Run in parallel starts several at once - one per task, or the same task on several models."),
  );
  const notice = make("p", "running-tray-notice");
  notice.setAttribute("role", "status");
  notice.hidden = true;
  const footer = make("div", "running-tray-footer");
  const limit = iconButton(Settings2, "Chats working at once", "running-tray-tool running-tray-limit");
  const parallel = button("Run in parallel", "running-tray-tool running-tray-parallel");
  parallel.prepend(createIcon(Rows3));
  const stopAll = button("Stop all", "running-tray-tool running-tray-stop-all");
  footer.append(parallel, limit, stopAll);
  // Where a due card is drawn when the person opens this box (notifications.ts placementHost).
  const adSpot = make("div", "running-tray-ad");
  adSpot.dataset["adPlacement"] = "running-now";
  panel.append(headline, list, empty, notice, adSpot, footer);
  tray.append(pill, panel);

  let rows: readonly RunningRow[] = [];
  let open = false;
  /** Unfolded on request with nothing running: stays until folded. */
  let asked = false;
  let timer: number | null = null;
  /** The row whose Message box is open, kept across repaints. */
  let messaging: string | null = null;
  let draft = "";

  function say(text: string): void {
    notice.textContent = text;
    notice.hidden = text.length === 0;
  }

  function setOpen(next: boolean): void {
    open = next;
    tray.dataset["open"] = String(next);
    panel.hidden = !next;
    pill.setAttribute("aria-expanded", String(next));
    pillChevron.replaceChildren(createIcon(next ? ChevronUp : ChevronDown));
    if (!next) { asked = false; messaging = null; draft = ""; say(""); }
    show();
  }

  /** On screen while anything runs, or while unfolded on request; polling only then. */
  function show(): void {
    const visible = rows.length > 0 || (open && asked);
    tray.hidden = !visible;
    if (!visible && open) { open = false; tray.dataset["open"] = "false"; panel.hidden = true; pill.setAttribute("aria-expanded", "false"); }
    if (visible && timer === null) timer = window.setInterval(() => { void refresh(); }, REFRESH_MS);
    if (!visible && timer !== null) { window.clearInterval(timer); timer = null; }
  }

  pill.addEventListener("click", (event) => {
    setOpen(!open);
    // Opening the box to check on agents is a natural pause for a card that is due.
    if (open && event.isTrusted) window.adcode.ads.placementReady("running-now");
  });
  tray.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); pill.focus(); }
  });
  limit.addEventListener("click", () => deps.openSetting());
  parallel.addEventListener("click", () => { setOpen(false); deps.openRunParallel(); });

  function stop(row: RunningRow): void {
    if (row.kind === "chat") deps.ai.cancel(row.id);
    else void deps.board.cancel(row.id);
  }

  stopAll.addEventListener("click", () => {
    const live = rows;
    if (live.length === 0) return;
    void deps.confirm(
      `Stop all ${String(live.length)} agent${live.length === 1 ? "" : "s"}?`,
      "Each stops where it is. Its conversation and the changes it already made stay, and you can carry on in any of them later.",
      "Stop all",
    ).then((yes) => {
      if (!yes) return;
      for (const row of live) stop(row);
      say(`Stopped ${String(live.length)}.`);
      void refresh();
    });
  });

  function messageBox(row: RunningRow): HTMLElement {
    const form = make("form", "running-tray-message");
    const field = make("input", "ad-field running-tray-message-input");
    field.type = "text";
    field.placeholder = row.waiting ? "Added to its task when it starts" : "Tell it something - it reads it next step";
    field.setAttribute("aria-label", `Message ${row.title}`);
    field.value = draft;
    field.addEventListener("input", () => { draft = field.value; });
    const send = button("Send", "running-tray-tool running-tray-send");
    send.type = "submit";
    form.append(field, send);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = field.value.trim();
      if (text.length === 0) return;
      send.disabled = true;
      void deps.ai.tellChat(row.id, text).then((result) => {
        say(result.message);
        if (result.ok) { messaging = null; draft = ""; paint(); }
      }).catch(() => say("That message could not be sent.")).finally(() => { send.disabled = false; });
    });
    queueMicrotask(() => field.focus());
    return form;
  }

  function rowElement(row: RunningRow): HTMLElement {
    const item = make("div", "running-tray-row");
    item.setAttribute("role", "listitem");
    item.dataset["kind"] = row.kind;
    item.dataset["waiting"] = String(row.waiting);
    const top = make("div", "running-tray-row-top");
    const dot = make("span", "running-tray-dot");
    dot.setAttribute("aria-hidden", "true");
    const words = make("button", "running-tray-words");
    words.type = "button";
    words.title = row.kind === "chat" ? "Open this chat" : "Open the Agents board";
    const name = make("span", "running-tray-title", row.title);
    const meta = make("span", "running-tray-meta", [row.state, row.meta].filter((part) => part.length > 0).join(" · "));
    words.append(name, meta);
    words.addEventListener("click", () => {
      if (row.kind === "chat") deps.openChat(row.id); else deps.openBoard();
    });
    const actions = make("div", "running-tray-actions");
    if (row.canMessage) {
      const message = button("Message", "running-tray-tool running-tray-message-toggle");
      message.setAttribute("aria-expanded", String(messaging === row.key));
      message.addEventListener("click", () => {
        messaging = messaging === row.key ? null : row.key;
        draft = "";
        paint();
      });
      actions.append(message);
    }
    const halt = iconButton(Square, `Stop ${row.title}`, "running-tray-tool running-tray-stop");
    halt.addEventListener("click", () => { stop(row); say(`Stopping ${row.title}.`); void refresh(); });
    actions.append(halt);
    top.append(dot, words, actions);
    item.append(top);
    if (row.activity !== null) item.append(make("p", "running-tray-activity", row.activity));
    if (row.files.length > 0) {
      const files = make("div", "running-tray-files");
      files.setAttribute("aria-label", "Files it is editing");
      for (const path of row.files.slice(0, 6)) {
        const chip = make("span", "running-tray-file", path.split(/[\\/]/).pop() ?? path);
        chip.title = `${path} - other chats wait for this file until it is done with it`;
        files.append(chip);
      }
      if (row.files.length > 6) files.append(make("span", "running-tray-file", `+${String(row.files.length - 6)}`));
      item.append(files);
    }
    if (messaging === row.key) item.append(messageBox(row));
    return item;
  }

  function paint(): void {
    const working = rows.filter((row) => !row.waiting).length;
    pillLabel.textContent = rows.length === 0 ? "Running now" : working === rows.length ? `${String(rows.length)} running` : `${String(working)} running · ${String(rows.length - working)} waiting`;
    tray.dataset["busy"] = String(working > 0);
    stopAll.disabled = rows.length === 0;
    empty.hidden = rows.length > 0;
    list.hidden = rows.length === 0;
    // A repaint while typing a message would steal the caret: leave the list as it is then.
    if (messaging !== null && list.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement) return;
    list.replaceChildren(...rows.map(rowElement));
  }

  let reading = false;
  async function refresh(): Promise<void> {
    if (reading) return;
    reading = true;
    try {
      const [chats, board] = await Promise.all([
        Promise.resolve().then(() => deps.ai.runningNow()).catch(() => ({ rows: [], limit: 4 })),
        Promise.resolve().then(() => deps.board.list()).catch(() => []),
      ]);
      // An older main process (or a test double) may answer nothing: read that as nothing running.
      const summary = runningSummary(Array.isArray(chats?.rows) ? chats : { rows: [], limit: 4 }, Array.isArray(board) ? board : [], Date.now());
      rows = summary.rows;
      if (messaging !== null && !rows.some((row) => row.key === messaging)) messaging = null;
      headline.textContent = summary.empty ? "Nothing is working." : summary.headline;
      paint();
      show();
    } finally {
      reading = false;
    }
  }

  deps.ai.onRunsChanged?.(() => { void refresh(); });
  void refresh();

  return {
    element: tray,
    open() {
      asked = true;
      say("");
      setOpen(true);
      // Escape folds it again from here, and a keyboard user lands on what just opened.
      pill.focus({ preventScroll: true });
      void refresh();
    },
    fold() { if (open) setOpen(false); },
    isOpen: () => open,
  };
}

