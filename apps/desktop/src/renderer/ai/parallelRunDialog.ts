/**
 * Run in parallel: start several agents at once from one box.
 *
 * Opened from `/parallel`, the composer's Tools menu, or AI: Run in Parallel. It offers the
 * three things "several agents at once" can mean (parallelRunModel.ts) and does the work in
 * one press: a list becomes one chat per line, a big task goes to the chat to split, the same
 * task goes to several models. Every chat it starts reports back to the chat it came from.
 */
import type { AiRunParallelInputView, AiRunParallelResultView, AiStatus } from "../../shared/api.ts";
import { bindBackdropDismissal } from "../dialogs/backdropDismissal.ts";
import {
  MAX_PARALLEL_TASKS,
  modelChoices,
  planParallelRun,
  suggestedMode,
  tasksFromLines,
  type ModelChoice,
  type ParallelMode,
} from "./parallelRunModel.ts";

export interface ParallelRunDeps {
  readonly status: () => Promise<AiStatus>;
  readonly runParallel: (input: AiRunParallelInputView) => Promise<AiRunParallelResultView>;
  /** Send one message to the chat on screen, as the composer would. */
  readonly send: (text: string) => void;
  /** The chat on screen, if it has an id yet. */
  readonly sessionId: () => string | undefined;
  /** Open the main chat the batch reports to, once started. */
  readonly openChat: (id: string) => void;
  /** Show Running now, where the batch can be watched. */
  readonly showRunningNow: () => void;
}

export interface ParallelRunDialog {
  open(text?: string): void;
  isOpen(): boolean;
}

const MODES: readonly { readonly id: ParallelMode; readonly label: string; readonly hint: string }[] = [
  { id: "lines", label: "One task per line", hint: "Each line becomes its own chat, and they all work at once." },
  { id: "split", label: "Let the AI split it", hint: "One big task: the chat divides it into independent parts and runs them as fork chats." },
  { id: "models", label: "Same task, several models", hint: "One chat per model you pick, so you can compare what each one does." },
];

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createParallelRunDialog(host: HTMLElement, deps: ParallelRunDeps): ParallelRunDialog {
  const dialog = make("dialog", "result-dialog parallel-run-dialog");
  dialog.setAttribute("aria-labelledby", "parallel-run-title");
  const card = make("div", "result-card parallel-run-card");
  const title = make("h2", "result-title", "Run in parallel");
  title.id = "parallel-run-title";
  const summary = make("p", "result-summary", "Start several agents at once. Each gets its own chat, and all of them report back here when they are done.");

  const modes = make("div", "parallel-run-modes");
  modes.setAttribute("role", "radiogroup");
  modes.setAttribute("aria-label", "How to run it");
  const radios = new Map<ParallelMode, HTMLInputElement>();
  for (const mode of MODES) {
    const label = make("label", "ad-radio parallel-run-mode");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "parallel-run-mode";
    radio.value = mode.id;
    const words = make("span", "parallel-run-mode-words");
    words.append(make("span", "parallel-run-mode-label", mode.label), make("span", "parallel-run-mode-hint", mode.hint));
    label.append(radio, words);
    modes.append(label);
    radios.set(mode.id, radio);
  }

  const text = make("textarea", "ad-textarea parallel-run-text");
  text.rows = 6;
  text.setAttribute("aria-label", "Tasks");
  const count = make("p", "parallel-run-count");
  count.setAttribute("aria-live", "polite");

  const modelBox = make("div", "parallel-run-models");
  const modelFilter = make("input", "ad-search parallel-run-model-filter");
  modelFilter.type = "search";
  modelFilter.placeholder = "Find a model";
  modelFilter.setAttribute("aria-label", "Find a model");
  const modelList = make("div", "parallel-run-model-list");
  modelList.setAttribute("role", "group");
  modelList.setAttribute("aria-label", "Models to compare");
  modelBox.append(modelFilter, modelList);

  const contextLabel = make("label", "ad-check parallel-run-context");
  const contextBox = document.createElement("input");
  contextBox.type = "checkbox";
  contextLabel.append(contextBox, make("span", "", "Give each chat this conversation so far (slower and costs more; off, each starts with only its task)"));

  const problem = make("p", "parallel-run-problem");
  problem.setAttribute("role", "alert");
  problem.hidden = true;

  const buttons = make("div", "confirm-buttons");
  const cancel = make("button", "confirm-cancel", "Cancel");
  cancel.type = "button";
  const start = make("button", "result-close", "Start");
  start.type = "button";
  buttons.append(cancel, start);

  card.append(title, summary, modes, text, count, modelBox, contextLabel, problem, buttons);
  dialog.append(card);
  host.append(dialog);

  let mode: ParallelMode = "lines";
  let choices: ModelChoice[] = [];
  const picked = new Set<string>();
  const keyOf = (choice: ModelChoice): string => `${choice.provider}\u0000${choice.model}`;

  const close = (): void => { if (dialog.open) dialog.close(); };
  cancel.addEventListener("click", close);
  bindBackdropDismissal(dialog, card, close);

  function paintModels(): void {
    const needle = modelFilter.value.trim().toLowerCase();
    modelList.replaceChildren();
    const shown = choices.filter((choice) => needle.length === 0 || choice.label.toLowerCase().includes(needle) || picked.has(keyOf(choice)));
    if (shown.length === 0) {
      modelList.append(make("p", "parallel-run-empty", choices.length === 0 ? "No connected model can take a task. Connect one in Connect a model." : "No model matches."));
      return;
    }
    for (const choice of shown.slice(0, 60)) {
      const label = make("label", "ad-check parallel-run-model");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = picked.has(keyOf(choice));
      box.addEventListener("change", () => {
        if (box.checked) picked.add(keyOf(choice)); else picked.delete(keyOf(choice));
        paintCount();
      });
      label.append(box, make("span", "", choice.label));
      modelList.append(label);
    }
  }

  function paintCount(): void {
    if (mode === "lines") {
      const tasks = tasksFromLines(text.value).length;
      count.textContent = tasks === 0 ? `One task per line, up to ${String(MAX_PARALLEL_TASKS)}.` : `${String(tasks)} task${tasks === 1 ? "" : "s"} - ${String(tasks)} chat${tasks === 1 ? "" : "s"} will start.`;
    } else if (mode === "models") {
      count.textContent = `${String(picked.size)} model${picked.size === 1 ? "" : "s"} picked - one chat each, up to ${String(MAX_PARALLEL_TASKS)}.`;
    } else {
      count.textContent = "The chat decides how many parts and starts them.";
    }
  }

  function setMode(next: ParallelMode): void {
    mode = next;
    for (const [id, radio] of radios) radio.checked = id === next;
    dialog.dataset["mode"] = next;
    modelBox.hidden = next !== "models";
    // Split runs inside the chat on screen, which already has its conversation.
    contextLabel.hidden = next === "split";
    text.placeholder = next === "lines"
      ? "Add a dark mode toggle\nWrite tests for the cart\nFix the header on phones"
      : next === "split" ? "Build the settings page: profile, notifications and billing tabs" : "Make the landing page load faster";
    problem.hidden = true;
    paintCount();
  }

  for (const [id, radio] of radios) radio.addEventListener("change", () => { if (radio.checked) setMode(id); });
  text.addEventListener("input", () => { problem.hidden = true; paintCount(); });
  modelFilter.addEventListener("input", paintModels);

  async function begin(): Promise<void> {
    const sessionId = deps.sessionId();
    const plan = planParallelRun({
      mode,
      text: text.value,
      models: choices.filter((choice) => picked.has(keyOf(choice))),
      withConversation: contextBox.checked,
      ...(sessionId === undefined ? {} : { sessionId }),
    });
    if (plan.kind === "problem") {
      problem.textContent = plan.message;
      problem.hidden = false;
      return;
    }
    if (plan.kind === "send") {
      close();
      deps.send(plan.text);
      return;
    }
    start.disabled = true;
    try {
      const result = await deps.runParallel(plan.input);
      if (!result.ok) {
        problem.textContent = result.message;
        problem.hidden = false;
        return;
      }
      close();
      if (result.parentId !== undefined) deps.openChat(result.parentId);
      deps.showRunningNow();
    } catch (error) {
      problem.textContent = error instanceof Error ? error.message : "The chats could not start.";
      problem.hidden = false;
    } finally {
      start.disabled = false;
    }
  }

  start.addEventListener("click", () => { void begin(); });
  text.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void begin();
    }
  });

  return {
    open(initial = "") {
      text.value = initial.trim();
      contextBox.checked = false;
      picked.clear();
      modelFilter.value = "";
      setMode(suggestedMode(initial));
      choices = [];
      paintModels();
      void deps.status().then((status) => {
        choices = modelChoices(status);
        paintModels();
      }).catch(() => undefined);
      if (!dialog.open) dialog.showModal();
      text.focus();
    },
    isOpen: () => dialog.open,
  };
}
