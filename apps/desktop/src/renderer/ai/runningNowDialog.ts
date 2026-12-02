/**
 * Running now: one window over every agent that is working.
 *
 * Opened from `/running`, the composer's Tools menu, AI: Show Running Now, or by itself after
 * Run in parallel starts a batch. Each row says what the agent is doing this moment and which
 * files it holds, with Open, Message and Stop; Stop all stops every one after a confirmation.
 * It reads again every two seconds while open - what an agent is doing changes faster than
 * a run starts or ends - and not at all while closed.
 */
import type { AdcodeApi } from "../../shared/api.ts";
import { bindBackdropDismissal } from "../dialogs/backdropDismissal.ts";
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

export interface RunningNowDialog {
  open(): void;
  isOpen(): boolean;
}

/** How often an open Running now reads again. */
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

export function createRunningNowDialog(host: HTMLElement, deps: RunningNowDeps): RunningNowDialog {
  const dialog = make("dialog", "result-dialog running-now-dialog");
  dialog.setAttribute("aria-labelledby", "running-now-title");
  const card = make("div", "result-card running-now-card");
  const header = make("div", "running-now-header");
  const title = make("h2", "result-title", "Running now");
  title.id = "running-now-title";
  const headline = make("p", "result-summary running-now-headline");
  headline.setAttribute("aria-live", "polite");
  header.append(title, headline);

  const list = make("div", "running-now-list");
  list.setAttribute("role", "list");
  const empty = make("div", "running-now-empty");
  empty.append(
    make("p", "", "No agent is working right now."),
    make("p", "running-now-empty-hint", "Run in parallel starts several at once - one per task, or the same task on several models."),
  );
  const notice = make("p", "running-now-notice");
  notice.setAttribute("role", "status");
  notice.hidden = true;

  const footer = make("div", "confirm-buttons running-now-footer");
  const limit = button("Chats at once…", "confirm-cancel running-now-limit", "Settings: Chats working at once");
  const parallel = button("Run in parallel…", "confirm-cancel");
  const stopAll = button("Stop all", "confirm-cancel danger-button running-now-stop-all");
  const close = button("Close", "result-close");
  footer.append(limit, parallel, stopAll, close);

  card.append(header, list, empty, notice, footer);
  dialog.append(card);
  host.append(dialog);

  let rows: readonly RunningRow[] = [];
  let timer: number | null = null;
  let unsubscribe: (() => void) | null = null;
  /** The row whose Message box is open, kept across repaints. */
  let messaging: string | null = null;
  let draft = "";

  const finish = (): void => { if (dialog.open) dialog.close(); };
  close.addEventListener("click", finish);
  bindBackdropDismissal(dialog, card, finish);
  dialog.addEventListener("close", () => {
    if (timer !== null) window.clearInterval(timer);
    timer = null;
    unsubscribe?.();
    unsubscribe = null;
    messaging = null;
    draft = "";
  });
  limit.addEventListener("click", () => { finish(); deps.openSetting(); });
  parallel.addEventListener("click", () => { finish(); deps.openRunParallel(); });

  function say(text: string): void {
    notice.textContent = text;
    notice.hidden = text.length === 0;
  }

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
    const form = make("form", "running-now-message");
    const field = make("input", "ad-field running-now-message-input");
    field.type = "text";
    field.placeholder = row.waiting ? "Added to its task when it starts" : "Tell it something - it reads it at its next step";
    field.setAttribute("aria-label", `Message ${row.title}`);
    field.value = draft;
    field.addEventListener("input", () => { draft = field.value; });
    const send = button("Send", "result-close");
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
    const item = make("div", "running-now-row");
    item.setAttribute("role", "listitem");
    item.dataset["kind"] = row.kind;
    item.dataset["waiting"] = String(row.waiting);
    const top = make("div", "running-now-row-top");
    const dot = make("span", "running-now-dot");
    dot.setAttribute("aria-hidden", "true");
    const words = make("div", "running-now-words");
    const name = make("span", "running-now-title", row.title);
    const meta = make("span", "running-now-meta", [row.state, row.meta].filter((part) => part.length > 0).join(" · "));
    words.append(name, meta);
    const actions = make("div", "running-now-actions");
    const open = button("Open", "ad-btn running-now-open");
    open.addEventListener("click", () => {
      finish();
      if (row.kind === "chat") deps.openChat(row.id); else deps.openBoard();
    });
    actions.append(open);
    if (row.canMessage) {
      const message = button("Message", "ad-btn running-now-message-toggle");
      message.setAttribute("aria-expanded", String(messaging === row.key));
      message.addEventListener("click", () => {
        messaging = messaging === row.key ? null : row.key;
        draft = "";
        paint();
      });
      actions.append(message);
    }
    const halt = button("Stop", "ad-btn running-now-stop");
    halt.addEventListener("click", () => { stop(row); say(`Stopping ${row.title}.`); void refresh(); });
    actions.append(halt);
    top.append(dot, words, actions);
    item.append(top);
    if (row.activity !== null) item.append(make("p", "running-now-activity", row.activity));
    if (row.files.length > 0) {
      const files = make("div", "running-now-files");
      files.setAttribute("aria-label", "Files it is editing");
      for (const path of row.files.slice(0, 6)) {
        const chip = make("span", "running-now-file", path.split(/[\\/]/).pop() ?? path);
        chip.title = `${path} - other chats wait for this file until it is done with it`;
        files.append(chip);
      }
      if (row.files.length > 6) files.append(make("span", "running-now-file", `+${String(row.files.length - 6)}`));
      item.append(files);
    }
    if (messaging === row.key) item.append(messageBox(row));
    return item;
  }

  function paint(): void {
    // A repaint while typing a message would steal the caret: leave the list as it is then.
    if (messaging !== null && list.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement) {
      return;
    }
    list.replaceChildren(...rows.map(rowElement));
    empty.hidden = rows.length > 0;
    list.hidden = rows.length === 0;
    stopAll.disabled = rows.length === 0;
  }

  async function refresh(): Promise<void> {
    const [chats, board] = await Promise.all([
      deps.ai.runningNow().catch(() => ({ rows: [], limit: 4 })),
      deps.board.list().catch(() => []),
    ]);
    const summary = runningSummary(chats, board, Date.now());
    rows = summary.rows;
    if (messaging !== null && !rows.some((row) => row.key === messaging)) messaging = null;
    headline.textContent = summary.empty ? "Nothing is working." : summary.headline;
    paint();
  }

  return {
    open() {
      say("");
      if (!dialog.open) dialog.showModal();
      void refresh();
      if (timer === null) timer = window.setInterval(() => { void refresh(); }, REFRESH_MS);
      unsubscribe ??= deps.ai.onRunsChanged(() => { void refresh(); });
    },
    isOpen: () => dialog.open,
  };
}
