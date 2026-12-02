/**
 * Run in parallel, as data: what the person typed and picked becomes either a batch of chats
 * that start at once (main/ai.ts `aiRunParallel`) or one message asking the chat to split the
 * work itself with fork chats. Pure - no DOM, no IPC - so each mode is tested on strings.
 *
 * Three ways in, because "several agents at once" means three different things:
 *
 * - **One task per line**: a to-do list, each line its own chat.
 * - **Let the AI split it**: one big task; the chat divides it into independent parts.
 * - **Same task, several models**: one prompt, one chat per model, to compare.
 */
import type { AiParallelTaskView, AiRunParallelInputView, AiStatus } from "../../shared/api.ts";
import { connectedProviders, railLabel } from "./modelPickerModel.ts";

export type ParallelMode = "lines" | "split" | "models";

/** The most tasks one batch may hold, as the fork service allows (packages/ai chatForks.ts). */
export const MAX_PARALLEL_TASKS = 6;

export interface ModelChoice {
  readonly provider: string;
  readonly model: string;
  /** "Model · Provider", for the checkbox. */
  readonly label: string;
}

/** A short title for a task: its first few words. */
export function taskTitle(prompt: string): string {
  const words = prompt.replace(/\s+/g, " ").trim().split(" ").filter((word) => word.length > 0);
  const title = words.slice(0, 7).join(" ");
  return (words.length > 7 ? `${title}…` : title).slice(0, 80);
}

/** One task per non-empty line, with list markers, numbering and checkboxes removed. */
export function tasksFromLines(text: string): AiParallelTaskView[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ xX]?\])\s+/, "").trim())
    .filter((line) => line.length > 0)
    .map((prompt) => ({ title: taskTitle(prompt), prompt }));
}

/**
 * The mode the dialog opens in: a list already in the composer reads as one task per line;
 * anything else as one task for the AI to split.
 */
export function suggestedMode(text: string): ParallelMode {
  return tasksFromLines(text).length >= 2 ? "lines" : "split";
}

/** What "Let the AI split it" sends to the chat: the person's words, then how to run them. */
export function splitRequest(text: string): string {
  return `${text.trim()}\n\nRun this in parallel: split it into independent parts that each own their own files, start them as fork chats with fork_chats (load it first), and give each part everything it needs in its prompt. Collect their reports, check their work, and tell me where it stands.`;
}

/** Every model the person could start a chat on now, the one in use first. */
export function modelChoices(status: AiStatus): ModelChoice[] {
  const choices: ModelChoice[] = [];
  for (const provider of connectedProviders(status)) {
    // A model without tool calls cannot read or edit a file, so it cannot take a task.
    const ids = provider.models.filter((info) => info.toolCall).map((info) => ({ id: info.id, name: info.name || info.id }));
    if (provider.id === status.activeProvider && status.activeModel !== "" && !ids.some((one) => one.id === status.activeModel)) {
      ids.unshift({ id: status.activeModel, name: status.activeModel });
    }
    for (const one of ids) choices.push({ provider: provider.id, model: one.id, label: `${one.name} · ${railLabel(provider.displayName)}` });
  }
  const active = choices.findIndex((choice) => choice.provider === status.activeProvider && choice.model === status.activeModel);
  if (active > 0) choices.unshift(...choices.splice(active, 1));
  return choices;
}

export type ParallelPlan =
  | { readonly kind: "batch"; readonly input: AiRunParallelInputView }
  | { readonly kind: "send"; readonly text: string }
  | { readonly kind: "problem"; readonly message: string };

/** What Start does with the dialog as it stands, or why it cannot start yet. */
export function planParallelRun(input: {
  readonly mode: ParallelMode;
  readonly text: string;
  readonly models: readonly ModelChoice[];
  readonly withConversation: boolean;
  readonly sessionId?: string;
}): ParallelPlan {
  const text = input.text.trim();
  if (text.length === 0) return { kind: "problem", message: input.mode === "lines" ? "Type one task per line." : "Type the task first." };
  const base = { ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }), ...(input.withConversation ? { withConversation: true } : {}) };
  if (input.mode === "split") return { kind: "send", text: splitRequest(text) };
  if (input.mode === "lines") {
    const tasks = tasksFromLines(text);
    if (tasks.length < 2) return { kind: "problem", message: "Put each task on its own line - two or more - or choose Let the AI split it." };
    if (tasks.length > MAX_PARALLEL_TASKS) return { kind: "problem", message: `Up to ${String(MAX_PARALLEL_TASKS)} tasks at once - this has ${String(tasks.length)}. Group some lines, or start the rest after these.` };
    return { kind: "batch", input: { ...base, tasks } };
  }
  if (input.models.length < 2) return { kind: "problem", message: "Pick two or more models to compare." };
  if (input.models.length > MAX_PARALLEL_TASKS) return { kind: "problem", message: `Up to ${String(MAX_PARALLEL_TASKS)} models at once.` };
  return {
    kind: "batch",
    input: {
      ...base,
      tasks: input.models.map((choice) => ({
        title: `${taskTitle(text).slice(0, 50)} (${choice.model})`,
        prompt: text,
        model: { provider: choice.provider, model: choice.model },
      })),
    },
  };
}
