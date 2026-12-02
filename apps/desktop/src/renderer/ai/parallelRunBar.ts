/**
 * Run in parallel, inside the composer: start several agents at once from the chat box.
 *
 * Opened from `/parallel`, the composer's + menu, AI: Run in Parallel, or Running now. Instead
 * of a dialog over the chat (the first design, replaced 2 Dec 2026), the composer itself turns
 * into the control: a strip above the box picks how to run it (parallelRunModel.ts), the box
 * takes the tasks, and Send starts them. A list becomes one chat per line, a big task goes to
 * the chat to split, the same task goes to several models. The × on the strip, or Escape in
 * an empty box, turns the composer back into an ordinary one.
 */
import { Check, ChevronDown, ChevronUp, Rows3, X } from "lucide";
import type { AiRunParallelInputView, AiRunParallelResultView, AiStatus } from "../../shared/api.ts";
import { createIcon } from "../workbench/icons.ts";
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
  /** The composer's text box: it holds the tasks while the strip is on. */
  readonly input: HTMLTextAreaElement;
  readonly status: () => Promise<AiStatus>;
  readonly runParallel: (input: AiRunParallelInputView) => Promise<AiRunParallelResultView>;
  /** Send one message to the chat on screen, as the composer would. */
  readonly send: (text: string) => void;
  /** The chat on screen, if it has an id yet. */
  readonly sessionId: () => string | undefined;
  /** Open the main chat the batch reports to, once started. */
  readonly openChat: (id: string) => void;
  /** Unfold Running now, where the batch can be watched. */
  readonly showRunningNow: () => void;
  /** The strip turned on or off: the composer restyles its Send button. */
  readonly onActiveChange: (active: boolean) => void;
  /** The box's text changed from here (cleared after a start): let it resize. */
  readonly onInputChanged: () => void;
}

export interface ParallelRunBar {
  readonly element: HTMLElement;
  open(text?: string): void;
  close(): void;
  isActive(): boolean;
  /** Send, while the strip is on: start the batch from the box. */
  start(): Promise<void>;
}

const MODES: readonly { readonly id: ParallelMode; readonly label: string; readonly hint: string; readonly placeholder: string }[] = [
  {
    id: "lines",
    label: "One per line",
    hint: "Each line becomes its own chat, and they all work at once. Shift+Enter starts a new line.",
    placeholder: "One task per line (Shift+Enter for a new line)\nAdd a dark mode toggle\nWrite tests for the cart",
  },
  {
    id: "split",
    label: "AI splits it",
    hint: "One big task: this chat divides it into independent parts and runs them as fork chats.",
    placeholder: "One big task, and the AI splits it - e.g. build the settings page: profile, notifications and billing tabs",
  },
  {
    id: "models",
    label: "Several models",
    hint: "One chat per model you pick, on the same task, so you can compare what each one does.",
    placeholder: "One task for every model you pick - e.g. make the landing page load faster",
  },
];

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createParallelRunBar(deps: ParallelRunDeps): ParallelRunBar {
  const { input } = deps;
  const bar = make("div", "parallel-bar");
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Run in parallel");
  bar.hidden = true;

  const head = make("div", "parallel-bar-head");
  const badge = make("span", "parallel-bar-badge");
  badge.append(createIcon(Rows3), make("span", "", "Run in parallel"));

  const modes = make("div", "parallel-bar-modes");
  modes.setAttribute("role", "radiogroup");
  modes.setAttribute("aria-label", "How to run it");
  const modeButtons = new Map<ParallelMode, HTMLButtonElement>();
  for (const mode of MODES) {
    const option = make("button", "parallel-bar-mode", mode.label);
    option.type = "button";
    option.title = mode.hint;
    option.setAttribute("role", "radio");
    option.dataset["mode"] = mode.id;
    option.addEventListener("click", () => setMode(mode.id));
    modes.append(option);
    modeButtons.set(mode.id, option);
  }

  const modelsToggle = make("button", "parallel-bar-chip parallel-bar-models-toggle");
  modelsToggle.type = "button";
  modelsToggle.setAttribute("aria-expanded", "false");
  const modelsLabel = make("span", "", "Pick models");
  const modelsChevron = make("span", "parallel-bar-chevron");
  modelsChevron.setAttribute("aria-hidden", "true");
  modelsToggle.append(modelsLabel, modelsChevron);

  const context = make("button", "parallel-bar-chip parallel-bar-context");
  context.type = "button";
  context.title = "Give each new chat this conversation so far. Slower and costs more; off, each starts with only its task.";
  context.setAttribute("aria-pressed", "false");
  const contextMark = make("span", "parallel-bar-check");
  contextMark.setAttribute("aria-hidden", "true");
  context.append(contextMark, make("span", "", "Include this chat"));

  const close = make("button", "parallel-bar-close");
  close.type = "button";
  close.title = "Back to an ordinary message (Esc)";
  close.setAttribute("aria-label", "Leave Run in parallel");
  close.append(createIcon(X));

  head.append(badge, modes, modelsToggle, context, close);

  const modelBox = make("div", "parallel-bar-models");
  modelBox.hidden = true;
  const modelFilter = make("input", "ad-search parallel-bar-model-filter");
  modelFilter.type = "search";
  modelFilter.placeholder = "Find a model";
  modelFilter.setAttribute("aria-label", "Find a model");
  const modelList = make("div", "parallel-bar-model-list");
  modelList.setAttribute("role", "group");
  modelList.setAttribute("aria-label", "Models to compare");
  modelBox.append(modelFilter, modelList);

  const foot = make("div", "parallel-bar-foot");
  const count = make("p", "parallel-bar-count");
  count.setAttribute("aria-live", "polite");
  const problem = make("p", "parallel-bar-problem");
  problem.setAttribute("role", "alert");
  problem.hidden = true;
  foot.append(count, problem);

  bar.append(head, modelBox, foot);

  let active = false;
  let mode: ParallelMode = "lines";
  let withConversation = false;
  let starting = false;
  let choices: ModelChoice[] = [];
  let savedPlaceholder = "";
  const picked = new Set<string>();
  const keyOf = (choice: ModelChoice): string => `${choice.provider}\u0000${choice.model}`;

  function setModelsOpen(open: boolean): void {
    modelBox.hidden = !open;
    modelsToggle.setAttribute("aria-expanded", String(open));
    modelsChevron.replaceChildren(createIcon(open ? ChevronUp : ChevronDown));
    if (open) queueMicrotask(() => modelFilter.focus());
  }

  function paintModels(): void {
    const needle = modelFilter.value.trim().toLowerCase();
    modelList.replaceChildren();
    const shown = choices.filter((choice) => needle.length === 0 || choice.label.toLowerCase().includes(needle) || picked.has(keyOf(choice)));
    if (shown.length === 0) {
      modelList.append(make("p", "parallel-bar-empty", choices.length === 0 ? "No connected model can take a task. Connect one in Connect a model." : "No model matches."));
      return;
    }
    for (const choice of shown.slice(0, 60)) {
      const label = make("label", "ad-check parallel-bar-model");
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
    modelsLabel.textContent = picked.size === 0 ? "Pick models" : `${String(picked.size)} model${picked.size === 1 ? "" : "s"}`;
    if (mode === "lines") {
      const tasks = tasksFromLines(input.value).length;
      count.textContent = tasks === 0 ? `One task per line, up to ${String(MAX_PARALLEL_TASKS)}. Send starts them.` : `${String(tasks)} task${tasks === 1 ? "" : "s"} - Send starts ${String(tasks)} chat${tasks === 1 ? "" : "s"} at once.`;
    } else if (mode === "models") {
      count.textContent = picked.size === 0 ? `Pick up to ${String(MAX_PARALLEL_TASKS)} models, then Send.` : `Send starts ${String(picked.size)} chat${picked.size === 1 ? "" : "s"}, one per model.`;
    } else {
      count.textContent = "Send asks this chat to split it into parts and start them.";
    }
  }

  function setMode(next: ParallelMode): void {
    mode = next;
    for (const [id, option] of modeButtons) option.setAttribute("aria-checked", String(id === next));
    bar.dataset["mode"] = next;
    modelsToggle.hidden = next !== "models";
    if (next !== "models") setModelsOpen(false);
    else if (picked.size === 0) setModelsOpen(true);
    // Split runs inside the chat on screen, which already has its conversation.
    context.hidden = next === "split";
    input.placeholder = MODES.find((entry) => entry.id === next)?.placeholder ?? "";
    problem.hidden = true;
    paintCount();
  }

  function setContext(on: boolean): void {
    withConversation = on;
    context.setAttribute("aria-pressed", String(on));
    contextMark.replaceChildren(...(on ? [createIcon(Check)] : []));
  }

  modelsToggle.addEventListener("click", () => setModelsOpen(modelBox.hidden));
  context.addEventListener("click", () => setContext(!withConversation));
  close.addEventListener("click", () => { closeBar(); input.focus(); });
  modelFilter.addEventListener("input", paintModels);
  modelFilter.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setModelsOpen(false); input.focus(); }
  });
  input.addEventListener("input", () => {
    if (!active) return;
    problem.hidden = true;
    paintCount();
  });
  input.addEventListener("keydown", (event) => {
    if (active && event.key === "Escape" && input.value.trim().length === 0) {
      event.preventDefault();
      closeBar();
    }
  });

  function closeBar(): void {
    if (!active) return;
    active = false;
    bar.hidden = true;
    input.placeholder = savedPlaceholder;
    setModelsOpen(false);
    deps.onActiveChange(false);
  }

  async function start(): Promise<void> {
    if (starting) return;
    const sessionId = deps.sessionId();
    const plan = planParallelRun({
      mode,
      text: input.value,
      models: choices.filter((choice) => picked.has(keyOf(choice))),
      withConversation,
      ...(sessionId === undefined ? {} : { sessionId }),
    });
    if (plan.kind === "problem") {
      problem.textContent = plan.message;
      problem.hidden = false;
      if (mode === "models" && picked.size === 0) setModelsOpen(true);
      return;
    }
    if (plan.kind === "send") {
      input.value = "";
      deps.onInputChanged();
      closeBar();
      deps.send(plan.text);
      return;
    }
    starting = true;
    bar.dataset["starting"] = "true";
    count.textContent = "Starting…";
    try {
      const result = await deps.runParallel(plan.input);
      if (!result.ok) {
        problem.textContent = result.message;
        problem.hidden = false;
        paintCount();
        return;
      }
      input.value = "";
      deps.onInputChanged();
      closeBar();
      if (result.parentId !== undefined) deps.openChat(result.parentId);
      deps.showRunningNow();
    } catch (error) {
      problem.textContent = error instanceof Error ? error.message : "The chats could not start.";
      problem.hidden = false;
      paintCount();
    } finally {
      starting = false;
      delete bar.dataset["starting"];
    }
  }

  return {
    element: bar,
    open(initial) {
      const text = (initial ?? input.value).trim();
      if (!active) savedPlaceholder = input.placeholder;
      active = true;
      bar.hidden = false;
      input.value = text;
      deps.onInputChanged();
      setContext(false);
      picked.clear();
      modelFilter.value = "";
      choices = [];
      setMode(suggestedMode(text));
      paintModels();
      void deps.status().then((status) => {
        choices = modelChoices(status);
        paintModels();
      }).catch(() => undefined);
      deps.onActiveChange(true);
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    },
    close: closeBar,
    isActive: () => active,
    start,
  };
}
