import { Screen } from "../tui/screen.ts";
import { startKeyboard, type Key } from "../tui/keyboard.ts";
import { errorPanel, printLines } from "../tui/components.ts";
import { Spinner } from "../tui/motion.ts";
import { TerminalAds } from "../tui/adsChrome.ts";
import { renderMarkdown } from "../chat/markdown.ts";
import { approvalChoices, buildChatFrame, transcriptSnapshot, type ChatDialog, type ChatNotice, type ChatState, type PickerModel } from "../chat/view.ts";
import { describeChatError } from "../ai/chat.ts";
import { AgentSession } from "../agent/session.ts";
import type { AgentPrompts } from "../agent/host.ts";
import type { Approval } from "../agent/policy.ts";
import { TurnRecorder } from "../agent/turn.ts";
import { lineDelta } from "../agent/checkpoints.ts";
import { gitBranch } from "../agent/prompt.ts";
import { BUILTIN_JOBS } from "../agent/builtins.ts";
import { findFeatures } from "../agent/features.ts";
import { fetchIncludedUsage, usageLine, type IncludedUsage } from "../ai/usage.ts";
import { runRun } from "./run.ts";
import { errorLines, findRequestedModel, LiveWriter, modelPayload, resolveSession, restoreModel, writeJson, type ChatOptions } from "./chatCommon.ts";
export { errorLines, findRequestedModel, LiveWriter, modelPayload, resolveSession, restoreModel, writeJson, type ChatOptions } from "./chatCommon.ts";
import type { AiQuestionAnswerView, AiQuestionItemView } from "../../../desktop/src/shared/api.ts";
import { recommendedFor, findModel, type CliModel } from "../ai/catalogue.ts";
import { slashMatches, slashHint } from "../chat/commands.ts";
import { formatMicros as formatAdMicros } from "../../../../packages/ads/src/index.ts";
import {
  createSession,
  exportSession,
  findSession,
  forkSession,
  latestSession,
  listSessions,
  renameSession,
  type ChatSession,
} from "../ai/sessions.ts";
import type { AppContext } from "../context.ts";
import { balanceLabel } from "../ads/runtime.ts";
import { cliPaths } from "../util/paths.ts";
import { formatDuration, formatMicros, plural, relativeTime } from "../util/format.ts";
import { isThemeName, themeNames } from "../tui/theme.ts";
import { combinePrompt, readPipedInput } from "../util/stdin.ts";
import type { Effort } from "../../../../packages/ai/src/types.ts";


function defaultState(ctx: AppContext, session: ChatSession, mode: ChatState["mode"]): ChatState {
  return {
    session,
    model: ctx.selection,
    input: [],
    cursor: 0,
    history: session.messages.filter((message) => message.role === "user").map((message) => message.text),
    historyIndex: null,
    historyDraft: "",
    mode,
    streaming: false,
    thinking: false,
    stopping: false,
    streamStartedAt: 0,
    streamText: "",
    streamModelName: "",
    streamThought: "",
    streamThinkingStartedAt: 0,
    streamThinkingMs: 0,
    tokens: 0,
    thinkingChars: 0,
    scroll: 0,
    scrollMaximum: 0,
    notice: null,
    phase: 0.2,
    caretOn: true,
    pickerModels: [],
    pickerIndex: 0,
    pickerVisual: 0,
    pickerFilter: [],
    helpScroll: 0,
    helpMaximum: 0,
    saved: false,
    turnStartedAt: 0,
    slashOpen: false,
    slashIndex: 0,
    effort: effortFor(ctx),
    cwd: ctx.cwd,
    turn: null,
    agentMode: ctx.flags.agent ?? "build",
    auto: ctx.flags.auto,
    dialog: null,
    plan: null,
    details: true,
    showThinking: true,
    sidebar: null,
  };
}

function pickerList(ctx: AppContext): PickerModel[] {
  const entries: PickerModel[] = [];
  for (const provider of ctx.catalogue.providers) {
    if (!provider.ready && ctx.flags.all !== true && provider.id !== ctx.selection.providerId) continue;
    for (const model of provider.models) {
      entries.push({
        model,
        providerReady: provider.ready,
        providerNote: provider.note,
        current: provider.id === ctx.selection.providerId && model.id === ctx.selection.modelId,
      });
    }
  }
  return entries;
}

function pickerIndexOf(entries: readonly PickerModel[], providerId: string, modelId: string): number {
  const index = entries.findIndex((entry) => entry.model.providerId === providerId && entry.model.id === modelId);
  return index < 0 ? 0 : index;
}

function filterIndices(state: ChatState): number[] {
  const query = state.pickerFilter.join("").toLowerCase();
  const indices: number[] = [];
  for (const [index, entry] of state.pickerModels.entries()) {
    if (query.length === 0 || `${entry.model.providerName} ${entry.model.name} ${entry.model.id}`.toLowerCase().includes(query)) {
      indices.push(index);
    }
  }
  return indices;
}

function findAnyModel(ctx: AppContext, query: string): { providerId: string; model: CliModel } | null {
  const trimmed = query.trim();
  if (trimmed.length === 0) return null;
  const slash = trimmed.indexOf("/");
  const providerFilter = slash > 0 ? trimmed.slice(0, slash).toLowerCase() : null;
  const modelQuery = slash > 0 ? trimmed.slice(slash + 1).toLowerCase() : trimmed.toLowerCase();
  for (const provider of ctx.catalogue.providers) {
    if (providerFilter !== null && provider.id.toLowerCase() !== providerFilter && provider.name.toLowerCase() !== providerFilter) continue;
    const model = provider.models.find(
      (one) => one.id.toLowerCase() === modelQuery || one.name.toLowerCase() === modelQuery,
    );
    if (model !== undefined) return { providerId: provider.id, model };
  }
  return null;
}

export function effortFor(ctx: AppContext): Effort | "auto" {
  const requested = ctx.flags.effort;
  if (requested === "low" || requested === "medium" || requested === "high" || requested === "max") return requested;
  return ctx.desktop.settings.effort;
}

function staticChat(ctx: AppContext, session: ChatSession | null, resumed: boolean): number {
  const ui = ctx.ui;
  const model = modelPayload(ctx);
  if (ctx.flags.json) {
    writeJson(ctx.stdout, {
      generatedAt: new Date().toISOString(),
      command: "chat",
      mode: resumed ? "transcript" : "welcome",
      interactive: ctx.isTTY,
      model,
      session: session === null
        ? null
        : {
            id: session.id,
            title: session.title,
            updatedAt: session.updatedAt,
            resumed,
            messages: session.messages.map((message) => ({ role: message.role, text: message.text, at: message.at })),
          },
      sessions: listSessions().length,
      hint: resumed
        ? `Resume with adcode chat --session ${session?.id ?? ""}, or add a prompt to continue it.`
        : 'Run adcode chat "..." for one answer, or adcode chat in a terminal for the full conversation.',
    });
    return 0;
  }

  if (session !== null && resumed) {
    const state = defaultState(ctx, session, "chat");
    printLines(
      [
        "",
        `  ${ui.gradient(ui.glyphs.mark)}  ${ui.paint("ADCODE CHAT", "ink", { bold: true })}  ${ui.paint(
          `${session.messages.length} ${plural(session.messages.length, "message")} ${ui.glyphs.dot} ${relativeTime(session.updatedAt)}`,
          "faint",
        )}`,
        `  ${ui.paint(session.title, "muted")}`,
        "",
      ],
      ctx.stdout,
    );
    printLines(transcriptSnapshot(ui, state, Math.min(ui.width - 4, 104)), ctx.stdout);
    printLines(
      [
        "",
        `  ${ui.paint(`Resume in a terminal: adcode chat --session ${session.id}`, "faint")}`,
        "",
      ],
      ctx.stdout,
    );
    return 0;
  }

  printLines(
    [
      "",
      `  ${ui.gradient(ui.glyphs.mark)}  ${ui.paint("ADCODE CHAT", "ink", { bold: true })}`,
      "",
      ...ui.wrap(
        `Talk to ${ctx.selection.modelName} through ${ctx.selection.providerName}. In a terminal this opens a full conversation; here it prints a snapshot.`,
        Math.max(20, Math.min(ui.width - 6, 100)),
      ).map((line) => `  ${ui.paint(line, "muted")}`),
      "",
      `  ${ui.paint("MODEL", "faint")}  ${ui.paint(`${ctx.selection.modelName} ${ui.glyphs.dot} ${ctx.selection.providerName}`, "ink")}`,
      `  ${ui.paint("READY", "faint")}  ${ctx.selection.ready ? ui.paint("yes", "money") : ui.paint(ctx.selection.reason ?? "no", "warning")}`,
      "",
      `  ${ui.paint("adcode chat \"explain this repo\"", "accent")}`,
      `  ${ui.paint("adcode chat --continue", "accent")}`,
      "",
    ],
    ctx.stdout,
  );
  return 0;
}

function noticeForResume(session: ChatSession): ChatNotice {
  return {
    tone: "info",
    title: "Session resumed",
    message: session.title,
    hint: `${session.messages.length} ${plural(session.messages.length, "message")} ${uiDot()} ${relativeTime(session.updatedAt)}`,
    expires: Date.now() + 4_500,
  };
}

function uiDot(): string {
  return "·";
}

async function interactive(ctx: AppContext, session: ChatSession, resumed: boolean, initialPrompt?: string): Promise<number> {
  const state = defaultState(ctx, session, ctx.selection.ready ? "chat" : "picker");
  state.pickerModels = pickerList(ctx);
  state.pickerIndex = pickerIndexOf(state.pickerModels, ctx.selection.providerId, ctx.selection.modelId);
  state.pickerVisual = state.pickerIndex;
  if (resumed) state.notice = noticeForResume(session);
  else if (!ctx.selection.ready) {
    state.notice = {
      tone: "warning",
      title: "Model needs setup",
      message: `${ctx.selection.providerName} is not ready.`,
      hint: ctx.selection.reason ?? "Pick another model with the list, or run adcode models.",
    };
  }

  const screen = new Screen({ out: ctx.stdout });
  const ads = new TerminalAds(ctx);
  let finished = false;
  let stopKeyboard = (): void => undefined;
  let ambient: NodeJS.Timeout | null = null;
  let resolveDone: (code: number) => void = () => undefined;
  /** Settles the dialog on screen; the fallback answer when it is dismissed or the turn stops. */
  let dialogDone: ((value: unknown) => void) | null = null;
  let dialogFallback: unknown = null;
  /** Output of a `!command` the person ran, attached to their next message. */
  let shellContext: string | null = null;
  let includedUsage: IncludedUsage | null = null;
  /** Answers to the earlier questions of an ask_user card still on screen. */
  let pendingAnswers: AiQuestionAnswerView[] = [];
  const branch = gitBranch(ctx.cwd);

  function openDialog<T>(dialog: ChatDialog, fallback: T, signal?: AbortSignal): Promise<T> {
    if (dialogDone !== null) dialogDone(dialogFallback);
    return new Promise<T>((resolve) => {
      state.dialog = dialog;
      dialogFallback = fallback;
      const settle = (value: unknown): void => {
        if (dialogDone !== settle) return;
        dialogDone = null;
        state.dialog = null;
        signal?.removeEventListener("abort", abort);
        resolve(value as T);
        render();
      };
      const abort = (): void => settle(fallback);
      dialogDone = settle;
      signal?.addEventListener("abort", abort, { once: true });
      state.scroll = 0;
      render();
    });
  }

  const prompts: AgentPrompts = {
    approve: (request, signal) => openDialog<Approval>({ kind: "approval", request, index: 0 }, "deny", signal),
    askUser: (questions: readonly AiQuestionItemView[], signal) =>
      openDialog<readonly AiQuestionAnswerView[] | null>({ kind: "question", questions, current: 0, cursor: 0, picked: questions.map(() => new Set<string>()) }, null, signal),
    confirm: (title, body) => openDialog<boolean>({ kind: "confirm", title, body, index: 1 }, false),
    status: (text) => {
      state.notice = { tone: "info", message: text, expires: Date.now() + 2_500 };
      render();
    },
  };
  const agentSession = new AgentSession({ ctx, session, prompts, mode: ctx.flags.agent ?? "build", auto: ctx.flags.auto });

  function setSession(next: ChatSession): void {
    state.session = next;
    agentSession.session = next;
  }

  function refreshSidebar(): void {
    const usage = agentSession.contextUsage();
    const totals = agentSession.session.usage ?? { input: 0, output: 0, cached: 0, requests: 0 };
    const liveContext = state.turn?.context ?? null;
    state.sidebar = {
      contextTokens: liveContext?.tokens ?? usage?.tokens ?? 0,
      contextWindow: liveContext?.window ?? usage?.contextWindow ?? 0,
      input: totals.input + (state.turn?.usage.input ?? 0),
      output: totals.output + (state.turn?.usage.output ?? 0),
      cached: totals.cached + (state.turn?.usage.cached ?? 0),
      changes: agentSession.checkpoints.sessionChanges().map((change) => ({ path: change.path, ...lineDelta(change.before, change.after) })),
      mcp: (agentSession.mcp?.status ?? []).map((server) => ({ name: server.name, status: server.status })),
      branch,
      version: ctx.version,
      credits: ctx.selection.providerId === "tagflow" ? usageLine(includedUsage) : null,
    };
  }

  async function refreshUsage(): Promise<void> {
    if (ctx.selection.providerId !== "tagflow") return;
    includedUsage = await fetchIncludedUsage(await ctx.account.token().catch(() => null));
    refreshSidebar();
    render();
  }
  let exitCode = 0;
  const done = new Promise<number>((resolve) => {
    resolveDone = resolve;
  });

  function render(): void {
    if (finished) return;
    ctx.resize();
    const width = ctx.ui.width;
    const height = ctx.ui.height;
    const adLines = height >= 16 ? ads.lines(ctx.ui) : [];
    screen.render(buildChatFrame({ ui: ctx.ui, state, ads: adLines, width, height }));
    if (adLines.length > 0) ads.painted();
  }

  function persist(): boolean {
    if (!state.session.messages.some((message) => message.role === "user")) return false;
    agentSession.session = state.session;
    const saved = agentSession.save();
    state.session = agentSession.session;
    if (saved) {
      state.saved = true;
      return true;
    }
    state.notice = {
      tone: "danger",
      title: "Could not save the conversation",
      message: "The session file could not be written.",
      hint: `The chat still works. Check that ${cliPaths.sessions()} is writable.`,
    };
    return false;
  }

  function farewell(): string {
    return state.session.messages.some((message) => message.role === "user")
      ? "conversation saved · adcode --continue"
      : "until next time.";
  }

  function close(code: number, message?: string): void {
    if (finished) return;
    finished = true;
    dialogDone?.(dialogFallback);
    agentSession.stop();
    persist();
    if (ambient !== null) clearInterval(ambient);
    ambient = null;
    try {
      stopKeyboard();
    } catch {
      // Terminal already gone.
    }
    ads.detach(() => undefined);
    screen.exit(true);
    if (message !== undefined && message.length > 0) {
      ctx.stdout.write(`\n  ${ctx.ui.gradient(ctx.ui.glyphs.mark)}  ${ctx.ui.paint(message, "muted")}\n\n`);
    }
    exitCode = code;
    resolveDone(code);
  }

  function setInput(text: string, cursor = text.length): void {
    state.input = [...text];
    state.cursor = Math.max(0, Math.min(cursor, state.input.length));
    state.historyIndex = null;
  }

  function insert(text: string): void {
    const characters = [...text.replace(/[\r\n\t]+/g, " ")];
    if (characters.length === 0) return;
    state.input.splice(state.cursor, 0, ...characters);
    state.cursor += characters.length;
    state.scroll = 0;
    if (state.notice !== null && state.notice.expires !== undefined && Date.now() > state.notice.expires) state.notice = null;
    render();
  }

  /** Insert text as given, line breaks included: a pasted snippet keeps its shape. */
  function insertRaw(text: string): void {
    const characters = [...text];
    if (characters.length === 0) return;
    state.input.splice(state.cursor, 0, ...characters);
    state.cursor += characters.length;
    state.scroll = 0;
    render();
  }

  function moveCursor(delta: number): void {
    state.cursor = Math.max(0, Math.min(state.input.length, state.cursor + delta));
    render();
  }

  function deleteBack(): void {
    if (state.cursor <= 0) return;
    state.input.splice(state.cursor - 1, 1);
    state.cursor -= 1;
    render();
  }

  function deleteForward(): void {
    if (state.cursor >= state.input.length) return;
    state.input.splice(state.cursor, 1);
    render();
  }

  function deleteWord(): void {
    let index = state.cursor;
    while (index > 0 && /\s/.test(state.input[index - 1] ?? "")) index -= 1;
    while (index > 0 && !/\s/.test(state.input[index - 1] ?? "")) index -= 1;
    if (index === state.cursor) return;
    state.input.splice(index, state.cursor - index);
    state.cursor = index;
    render();
  }

  function historyStep(delta: number): void {
    if (state.history.length === 0) return;
    if (delta < 0) {
      if (state.historyIndex === null) {
        state.historyDraft = state.input.join("");
        state.historyIndex = state.history.length - 1;
      } else {
        state.historyIndex = Math.max(0, state.historyIndex - 1);
      }
      setInput(state.history[state.historyIndex] ?? "");
      render();
      return;
    }
    if (state.historyIndex === null) return;
    if (state.historyIndex >= state.history.length - 1) {
      const draft = state.historyDraft;
      state.historyIndex = null;
      setInput(draft);
      render();
      return;
    }
    state.historyIndex += 1;
    setInput(state.history[state.historyIndex] ?? "");
    render();
  }

  function scrollBy(delta: number): void {
    state.scroll = Math.max(0, Math.min(state.scrollMaximum, state.scroll + delta));
    render();
  }

  function refreshPicker(): void {
    state.pickerModels = pickerList(ctx);
    state.pickerIndex = pickerIndexOf(state.pickerModels, ctx.selection.providerId, ctx.selection.modelId);
    state.pickerVisual = state.pickerIndex;
    state.pickerFilter = [];
  }

  function openPicker(): void {
    if (state.streaming) {
      state.notice = {
        tone: "warning",
        title: "One reply at a time",
        message: "Stop the current reply before switching models.",
        hint: "Press ctrl+c to stop.",
        expires: Date.now() + 3_500,
      };
      render();
      return;
    }
    refreshPicker();
    state.mode = "picker";
    state.notice = null;
    render();
  }

  function applyModel(index: number): void {
    const entry = state.pickerModels[index];
    if (entry === undefined) return;
    if (!entry.providerReady) {
      state.notice = {
        tone: "warning",
        title: "That model is not ready",
        message: entry.providerNote ?? `${entry.model.providerName} needs setup.`,
        hint: "Run adcode models for the exact environment variable or setting.",
      };
      render();
      return;
    }
    ctx.chooseModel(entry.model.providerId, entry.model.id);
    state.model = ctx.selection;
    setSession({ ...state.session, provider: ctx.selection.providerId, model: ctx.selection.modelId });
    state.mode = "chat";
    void refreshUsage();
    state.notice = {
      tone: "success",
      title: "Model set",
      message: `${ctx.selection.modelName} will answer next.`,
      hint: ctx.selection.providerName,
      expires: Date.now() + 3_800,
    };
    if (state.session.messages.length > 0) persist();
    render();
  }

  function newSession(): void {
    const had = state.session.messages.some((message) => message.role === "user");
    const saved = had ? persist() : false;
    agentSession.reset(createSession(ctx.selection.providerId, ctx.selection.modelId));
    state.session = agentSession.session;
    state.plan = null;
    state.turn = null;
    refreshSidebar();
    state.history = [];
    state.historyIndex = null;
    state.historyDraft = "";
    state.input = [];
    state.cursor = 0;
    state.streamText = "";
    state.streamThought = "";
    state.streamThinkingStartedAt = 0;
    state.streamThinkingMs = 0;
    state.slashOpen = false;
    state.slashIndex = 0;
    state.streaming = false;
    state.scroll = 0;
    state.saved = false;
    state.notice = {
      tone: "success",
      title: "New conversation",
      message: saved ? "The previous conversation is saved." : "A fresh conversation.",
      expires: Date.now() + 3_500,
    };
    render();
  }

  async function streamReply(text: string, displayText: string): Promise<void> {
    state.streaming = true;
    state.thinking = true;
    state.stopping = false;
    state.streamText = "";
    state.streamModelName = ctx.selection.modelName;
    state.streamStartedAt = Date.now();
    state.tokens = 0;
    state.thinkingChars = 0;
    state.streamThought = "";
    state.streamThinkingStartedAt = 0;
    state.streamThinkingMs = 0;
    state.slashOpen = false;
    state.scroll = 0;
    const recorder = new TurnRecorder();
    state.turn = recorder;
    recorder.onEvent((event) => {
      if (finished) return;
      if (event.kind === "thinking") {
        state.thinking = true;
        state.thinkingChars += event.text.length;
      } else if (event.kind === "text") {
        state.thinking = false;
        state.tokens += event.text.length;
      } else if (event.kind === "tool-call" && recorder.plan !== null) {
        state.plan = recorder.plan;
      } else if (event.kind === "status") {
        state.notice = { tone: "info", message: event.text, expires: Date.now() + 2_500 };
      }
      if (event.kind === "tool-result" || event.kind === "context" || event.kind === "usage") refreshSidebar();
      render();
    });
    const pending = agentSession.send(text, { recorder, displayText });
    state.session = agentSession.session;
    render();
    const outcome = await pending;
    if (finished) return;
    state.session = agentSession.session;
    state.streaming = false;
    state.thinking = false;
    state.stopping = false;
    state.turn = null;
    if (recorder.plan !== null) state.plan = recorder.plan;
    state.saved = outcome.saved || state.saved;
    if (recorder.ended === "cancelled") {
      state.notice = { tone: "warning", title: "Stopped", message: "What the agent finished is saved.", hint: "/undo takes back this turn's file changes." };
    } else if (outcome.error !== null) {
      state.notice = { tone: "danger", title: "Agent stopped", message: outcome.error, hint: "Try again, or switch models with tab." };
    } else if (recorder.ended === "refused") {
      state.notice = { tone: "warning", title: "Declined", message: recorder.error ?? "The provider declined that request." };
    } else if (recorder.text().length === 0 && recorder.tools().length === 0) {
      state.notice = { tone: "danger", title: "No answer", message: "The model returned an empty reply.", hint: "Try again, or switch models with tab." };
    }
    refreshSidebar();
    void refreshUsage();
    render();
  }

  function stopStream(): boolean {
    if (!state.streaming) return false;
    state.stopping = true;
    state.thinking = false;
    dialogDone?.(dialogFallback);
    agentSession.stop();
    render();
    return true;
  }

  function send(): void {
    if (state.streaming) return;
    const text = state.input.join("").trim();
    if (text.length === 0) return;
    state.slashOpen = false;
    state.slashIndex = 0;
    if (text.startsWith("/")) {
      setInput("");
      handleSlash(text);
      return;
    }
    if (!ctx.selection.ready) {
      state.notice = {
        tone: "warning",
        title: "Model needs setup",
        message: `${ctx.selection.providerName} is not ready.`,
        hint: ctx.selection.reason ?? "Press tab to choose a model, or run adcode models.",
      };
      openPicker();
      return;
    }

    setInput("");
    state.history.push(text);
    if (state.history.length > 80) state.history.shift();
    state.historyIndex = null;
    state.historyDraft = "";
    state.notice = null;
    state.scroll = 0;
    if (text.startsWith("!") && text.length > 1) {
      void runShell(text.slice(1).trim());
      return;
    }
    state.turnStartedAt = Date.now();
    const sent = shellContext === null ? text : `${shellContext}\n\n${text}`;
    shellContext = null;
    void streamReply(sent, text);
  }

  /** `!command`: run it now, show the output, and hand it to the next message. */
  async function runShell(command: string): Promise<void> {
    state.notice = { tone: "info", title: "Running", message: `$ ${command}` };
    render();
    const outcome = await agentSession.commands.runForeground(command, ctx.cwd, 120_000);
    const output = outcome.output.trim();
    const clipped = output.length > 6_000 ? `…${output.slice(-6_000)}` : output;
    shellContext = `I ran \`${command}\` myself (exit ${outcome.exitCode ?? "none"}). Its output:\n\`\`\`\n${clipped}\n\`\`\``;
    const tail = clipped.split("\n").slice(-8).join("\n");
    state.notice = {
      tone: outcome.exitCode === 0 ? "success" : "warning",
      title: `$ ${command}`,
      message: tail.length > 0 ? tail : "(no output)",
      hint: `exit ${outcome.exitCode ?? "none"} · attached to your next message`,
    };
    render();
  }

  function toggleAgent(next?: "build" | "plan"): void {
    const mode = next ?? (agentSession.mode === "build" ? "plan" : "build");
    agentSession.mode = mode;
    state.agentMode = mode;
    state.notice = {
      tone: mode === "plan" ? "warning" : "info",
      title: mode === "plan" ? "Plan agent" : "Build agent",
      message: mode === "plan" ? "Reads, searches and plans. It will not change files." : "Makes the changes and runs the checks.",
      expires: Date.now() + 3_000,
    };
    refreshSidebar();
    render();
  }

  function answerDialog(choice?: number): void {
    const dialog = state.dialog;
    if (dialog === null || dialog === undefined || dialogDone === null) return;
    if (dialog.kind === "approval") {
      const choices = approvalChoices(dialog);
      dialogDone(choices[choice ?? dialog.index]?.answer ?? "deny");
      return;
    }
    if (dialog.kind === "confirm") {
      dialogDone((choice ?? dialog.index) === 0);
      return;
    }
    const question = dialog.questions[dialog.current];
    if (question === undefined) return;
    const typed = state.input.join("").trim();
    const picked = dialog.picked[dialog.current] ?? new Set<string>();
    if (typed.length === 0 && picked.size === 0) picked.add(question.options[dialog.cursor]?.id ?? "");
    const answers = pendingAnswers;
    answers.push({ questionId: question.id, optionIds: typed.length > 0 ? [] : [...picked].filter((id) => id.length > 0), text: typed });
    setInput("");
    if (dialog.current + 1 < dialog.questions.length) {
      dialog.current += 1;
      dialog.cursor = 0;
      render();
      return;
    }
    pendingAnswers = [];
    dialogDone(answers);
  }

  function dialogKey(key: Key, character: string, enter: boolean): void {
    const dialog = state.dialog;
    if (dialog === null || dialog === undefined) return;
    if (key.name === "escape") {
      pendingAnswers = [];
      dialogDone?.(dialogFallback);
      return;
    }
    if (dialog.kind === "question") {
      const question = dialog.questions[dialog.current];
      const count = question?.options.length ?? 0;
      if (key.name === "up") dialog.cursor = (dialog.cursor - 1 + count) % Math.max(1, count);
      else if (key.name === "down") dialog.cursor = (dialog.cursor + 1) % Math.max(1, count);
      else if (enter) {
        answerDialog();
        return;
      } else if (character === " " && state.input.length === 0 && question !== undefined) {
        const picked = dialog.picked[dialog.current] ?? new Set<string>();
        const id = question.options[dialog.cursor]?.id ?? "";
        if (!question.multiSelect) picked.clear();
        if (picked.has(id)) picked.delete(id);
        else picked.add(id);
        dialog.picked[dialog.current] = picked;
      } else if (key.name === "backspace") deleteBack();
      else if (/^[1-9]$/.test(character) && state.input.length === 0 && Number(character) <= count) {
        dialog.cursor = Number(character) - 1;
        answerDialog();
        return;
      } else if (!key.ctrl && !key.meta && character.length > 0 && character >= " ") insert(character);
      render();
      return;
    }
    const count = dialog.kind === "approval" ? approvalChoices(dialog).length : 2;
    if (key.name === "left" || key.name === "up" || (key.name === "tab" && key.shift)) dialog.index = (dialog.index - 1 + count) % count;
    else if (key.name === "right" || key.name === "down" || key.name === "tab") dialog.index = (dialog.index + 1) % count;
    else if (enter) {
      answerDialog();
      return;
    } else if (dialog.kind === "approval") {
      const keys: Record<string, Approval> = { y: "once", a: "session", s: "save", n: "deny", d: "deny" };
      const wanted = keys[character.toLowerCase()];
      const index = approvalChoices(dialog).findIndex((option) => option.answer === wanted);
      if (index >= 0) {
        answerDialog(index);
        return;
      }
    } else if (character.toLowerCase() === "y" || character.toLowerCase() === "n") {
      answerDialog(character.toLowerCase() === "y" ? 0 : 1);
      return;
    }
    render();
  }

  async function handleEarn(): Promise<void> {
    state.notice = { tone: "info", message: "Reading the live balance…" };
    render();
    try {
      const result = await ads.runtime.refreshBalance();
      if (!result.ok) {
        state.notice = {
          tone: "warning",
          title: "Ad server unavailable",
          message: result.error.detail,
          hint: "Your chat is unaffected. Try adcode doctor.",
        };
      } else {
        const config = await ads.runtime.config();
        const caps = ads.runtime.effectiveCaps();
        state.notice = {
          tone: "success",
          title: "Earnings",
          message: `${balanceLabel(result.value)} available ${ctx.ui.glyphs.dot} ${formatAdMicros(result.value.lifetimeMicros)} lifetime`,
          hint: `${ctx.config.ads.preset} cadence ${ctx.ui.glyphs.dot} ${Math.round(caps.minIntervalMs / 60_000)} min gap ${ctx.ui.glyphs.dot} ${caps.dailyCap}/day${config.ok && config.value.killSwitch ? " · server paused ads" : ""}`,
          expires: Date.now() + 9_000,
        };
      }
    } catch (error) {
      state.notice = {
        tone: "warning",
        title: "Ad server unavailable",
        message: error instanceof Error ? error.message : String(error),
        hint: "Chat is unaffected.",
      };
    }
    render();
  }

  function statusMessage(): string {
    const uid = ctx.account.uid();
    return [
      `Account     ${ctx.account.source}${uid === null ? "" : ` · ${uid.slice(0, 8)}…`}`,
      `Model       ${ctx.selection.providerName} · ${ctx.selection.modelName}`,
      `Catalogue   ${ctx.catalogue.source} · ${ctx.catalogue.providers.filter((one) => one.ready).length} ready providers`,
      `Ads         ${ctx.config.ads.enabled && !ctx.flags.noAds ? `on · ${ctx.config.ads.preset}` : "off"}`,
      `Sessions    ${cliPaths.sessions()}`,
    ].join("\n");
  }

  function handleSlash(text: string): void {
    const [raw = "", ...rest] = text.trim().split(/\s+/);
    const command = raw.toLowerCase();
    const argument = rest.join(" ").trim();

    if (state.streaming && command !== "/help" && command !== "/status" && command !== "/quit" && command !== "/exit") {
      state.notice = {
        tone: "warning",
        title: "One reply at a time",
        message: "Stop the current reply first.",
        hint: "Press ctrl+c to stop, then run the command again.",
        expires: Date.now() + 3_200,
      };
      render();
      return;
    }

    if (command === "/help") {
      state.mode = "help";
      state.helpScroll = 0;
      render();
      return;
    }
    if (command === "/model" || command === "/models") {
      if (argument.length === 0) {
        openPicker();
        return;
      }
      const found = findAnyModel(ctx, argument);
      if (found === null) {
        state.notice = {
          tone: "danger",
          title: "Unknown model",
          message: `"${argument}" is not in the catalogue.`,
          hint: "Press tab to browse the ready models.",
          expires: Date.now() + 4_000,
        };
        render();
        return;
      }
      const provider = ctx.catalogue.providers.find((one) => one.id === found.providerId);
      if (provider === undefined || !provider.ready) {
        state.notice = {
          tone: "warning",
          title: "That model is not ready",
          message: provider?.note ?? `${found.providerId} needs setup.`,
          hint: "Run adcode models for the exact key or setting.",
        };
        render();
        return;
      }
      ctx.chooseModel(found.providerId, found.model.id);
      state.model = ctx.selection;
      setSession({ ...state.session, provider: ctx.selection.providerId, model: ctx.selection.modelId });
      state.notice = { tone: "success", title: "Model set", message: ctx.selection.modelName, expires: Date.now() + 3_500 };
      if (state.session.messages.length > 0) persist();
      render();
      return;
    }
    if (command === "/new" || command === "/clear") {
      newSession();
      return;
    }
    if (command === "/sessions") {
      state.notice = {
        tone: "info",
        title: "This conversation",
        message: state.session.title,
        hint: `${state.saved ? "saved" : "not saved yet"} · ${state.session.id} · adcode sessions`,
      };
      render();
      return;
    }
    if (command === "/status") {
      state.notice = {
        tone: "info",
        title: "Status",
        message: statusMessage(),
      };
      render();
      return;
    }
    if (command === "/earn") {
      void handleEarn();
      return;
    }
    if (command === "/theme") {
      if (argument.length === 0) {
        state.notice = {
          tone: "info",
          title: "Themes",
          message: themeNames().join(" · "),
          hint: "/theme paper",
        };
      } else if (!isThemeName(argument)) {
        state.notice = { tone: "warning", title: "Unknown theme", message: argument, hint: themeNames().join(" · ") };
      } else {
        ctx.setTheme(argument);
        ads.setTheme(ctx.adThemeKind());
        screen.redraw();
        state.notice = { tone: "success", title: "Theme set", message: argument, expires: Date.now() + 3_000 };
      }
      render();
      return;
    }
    if (command === "/agent" || command === "/agents" || command === "/build" || command === "/plan") {
      const wanted = command === "/build" ? "build" : command === "/plan" ? "plan" : argument === "build" || argument === "plan" ? argument : undefined;
      toggleAgent(wanted);
      return;
    }
    if (command === "/auto") {
      agentSession.auto = argument === "off" ? false : argument === "on" ? true : !agentSession.auto;
      state.auto = agentSession.auto;
      state.notice = agentSession.auto
        ? { tone: "warning", title: "Auto-approve on", message: "Commands, deletions and external tools run without asking. Deny rules still hold.", hint: "/auto again turns it off." }
        : { tone: "success", title: "Auto-approve off", message: "Commands, deletions and external tools ask first again.", expires: Date.now() + 3_500 };
      refreshSidebar();
      render();
      return;
    }
    if (command === "/undo" || command === "/redo") {
      void (async () => {
        const result = command === "/undo" ? await agentSession.undo() : await agentSession.redo();
        if (result === null) {
          state.notice = { tone: "info", message: command === "/undo" ? "Nothing to undo yet: no agent turn has changed files." : "Nothing to redo.", expires: Date.now() + 3_500 };
        } else {
          if (command === "/undo") {
            state.session = agentSession.session;
            setInput(result.turn.prompt);
          }
          const skipped = result.skipped.map((one) => `${one.path}: ${one.reason}`).join("\n");
          state.notice = {
            tone: result.skipped.length > 0 ? "warning" : "success",
            title: command === "/undo" ? "Turn undone" : "Turn redone",
            message: result.restored.length === 0 ? "No files needed changing." : result.restored.join(", "),
            hint: skipped.length > 0 ? skipped : command === "/undo" ? "The prompt is back in the composer; /redo puts the files back." : "The files are back; the conversation stays as it is.",
          };
        }
        refreshSidebar();
        render();
      })();
      return;
    }
    if (command === "/compact" || command === "/summarize") {
      state.notice = { tone: "info", message: "Summarising the older part of the conversation…" };
      render();
      void agentSession.compact(argument.length > 0 ? argument : undefined).then((outcome) => {
        state.notice = outcome.ok
          ? { tone: "success", title: "Compacted", message: outcome.message, expires: Date.now() + 6_000 }
          : { tone: "warning", title: "Not compacted", message: outcome.message };
        refreshSidebar();
        render();
      });
      return;
    }
    if (command === "/details") {
      state.details = state.details === false;
      state.notice = { tone: "info", message: state.details ? "Diffs and command output shown under tool rows." : "Tool rows only; /details shows diffs again.", expires: Date.now() + 3_000 };
      render();
      return;
    }
    if (command === "/thinking") {
      state.showThinking = state.showThinking === false;
      state.notice = { tone: "info", message: state.showThinking ? "Thinking blocks shown." : "Thinking blocks hidden.", expires: Date.now() + 3_000 };
      render();
      return;
    }
    if (command === "/init" || command === "/review" || command === "/commit") {
      const job = BUILTIN_JOBS[command.slice(1)]!;
      if (!ctx.selection.ready) {
        openPicker();
        return;
      }
      state.turnStartedAt = Date.now();
      void streamReply(job.prompt(argument), job.shown);
      return;
    }
    if (command === "/fork") {
      persist();
      const fork = forkSession(state.session);
      setSession(fork);
      persist();
      state.notice = { tone: "success", title: "Forked", message: `Now in ${fork.title}.`, hint: `The original stays saved as ${fork.parentId ?? ""}.` };
      render();
      return;
    }
    if (command === "/rename") {
      if (argument.length === 0) {
        state.notice = { tone: "info", message: "Give it a title: /rename Fix the login form", expires: Date.now() + 3_500 };
      } else {
        setSession({ ...state.session, title: argument.slice(0, 80) });
        persist();
        if (state.saved) renameSession(state.session.id, argument);
        state.notice = { tone: "success", title: "Renamed", message: argument, expires: Date.now() + 3_000 };
      }
      render();
      return;
    }
    if (command === "/export") {
      persist();
      const markdown = exportSession(state.session.id);
      state.notice = markdown === null
        ? { tone: "info", message: "Nothing to export yet." }
        : { tone: "success", title: "Export", message: `adcode session export ${state.session.id} > conversation.md`, hint: "Add --json for the whole session, history included." };
      render();
      return;
    }
    if (command === "/tools") {
      void agentSession.tools().then((tools) => {
        state.notice = { tone: "info", title: `${tools.length} tools`, message: tools.map((tool) => tool.name).join(" · "), hint: "adcode debug tools describes each one." };
        render();
      }).catch((error: unknown) => {
        state.notice = { tone: "warning", message: describeChatError(error, ctx.selection) };
        render();
      });
      return;
    }
    if (command === "/mcp") {
      const servers = agentSession.mcp?.status ?? [];
      state.notice = servers.length === 0
        ? { tone: "info", title: "MCP", message: "No MCP servers yet.", hint: "adcode mcp add <name> <command…> · adcode mcp import" }
        : { tone: "info", title: "MCP", message: servers.map((server) => `${server.name}: ${server.status}${server.error === null ? ` (${server.tools.length} tools)` : ` - ${server.error}`}`).join("\n"), hint: "adcode mcp list" };
      render();
      return;
    }
    if (command === "/skills" || command === "/memory" || command === "/usage" || command === "/changes") {
      void (async () => {
        if (command === "/skills") {
          const { listSkills } = await import("../agent/skills.ts");
          const skills = await listSkills(ctx.cwd);
          state.notice = { tone: "info", title: `${skills.length} skills`, message: skills.map((skill) => skill.name).join(" · ") || "none", hint: "adcode skills show <name>" };
        } else if (command === "/memory") {
          const { openNodeMemory } = await import("@adcode/memory");
          const list = await openNodeMemory(ctx.cwd).store.list().catch(() => []);
          state.notice = { tone: "info", title: `${list.length} memories`, message: list.slice(0, 12).map((one) => `${one.name}: ${one.description}`).join("\n") || "Nothing remembered for this project yet.", hint: "adcode memory" };
        } else if (command === "/usage") {
          const totals = agentSession.session.usage ?? { input: 0, output: 0, cached: 0, requests: 0 };
          await refreshUsage();
          state.notice = { tone: "info", title: "This session", message: `${totals.input.toLocaleString("en-US")} tokens in · ${totals.output.toLocaleString("en-US")} out · ${totals.requests} requests`, hint: usageLine(includedUsage) ?? "adcode usage shows the account." };
        } else {
          const changes = agentSession.checkpoints.sessionChanges();
          state.notice = changes.length === 0
            ? { tone: "info", message: "No files changed in this session yet." }
            : { tone: "info", title: `${changes.length} changed`, message: changes.map((change) => { const delta = lineDelta(change.before, change.after); return `${change.path}  +${delta.added} -${delta.removed}`; }).join("\n"), hint: "/undo takes back the last turn; adcode review checks them." };
        }
        render();
      })();
      return;
    }
    if (command === "/features") {
      const found = findFeatures(argument).slice(0, 8);
      state.notice = { tone: "info", title: argument.length > 0 ? `Features matching "${argument}"` : "Features", message: found.map((record) => `${record.entry.title} - ${record.entry.plain}`).join("\n"), hint: "adcode features <words> for every route; adcode features open <id> opens it in ADCode." };
      render();
      return;
    }
    if (command === "/quit" || command === "/exit") {
      close(
        0,
        state.session.messages.some((message) => message.role === "user")
          ? "conversation saved · adcode --continue"
          : "until next time.",
      );
      return;
    }

    state.notice = {
      tone: "warning",
      title: "Unknown command",
      message: `"${raw}" is not a chat command.`,
      hint: slashHint(),
      expires: Date.now() + 4_000,
    };
    render();
  }

  function openSlash(): void {
    state.mode = "chat";
    state.slashOpen = true;
    state.slashIndex = 0;
    setInput("/");
    render();
  }

  function closeSlash(clear = true): void {
    state.slashOpen = false;
    state.slashIndex = 0;
    if (clear) setInput("");
    render();
  }

  function slashMove(delta: number): void {
    const list = slashMatches(state.input.join(""));
    if (list.length === 0) return;
    state.slashIndex = (state.slashIndex + delta + list.length) % list.length;
    render();
  }

  function runSlashSelection(): void {
    const list = slashMatches(state.input.join(""));
    if (list.length === 0) {
      state.slashOpen = false;
      const raw = state.input.join("").trim();
      if (raw.length > 0) send();
      else render();
      return;
    }
    const selected = list[Math.max(0, Math.min(list.length - 1, state.slashIndex))];
    if (selected === undefined) return;
    state.slashOpen = false;
    state.slashIndex = 0;
    setInput(selected.command);
    send();
  }

  function pickerMove(delta: number): void {
    const indices = filterIndices(state);
    if (indices.length === 0) return;
    const current = Math.max(0, indices.indexOf(state.pickerIndex));
    const next = indices[(current + delta + indices.length) % indices.length];
    if (next === undefined) return;
    state.pickerIndex = next;
    if (Math.abs(next - state.pickerVisual) > 2) state.pickerVisual = next;
    render();
  }

  function onKey(key: Key): void {
    if (finished) return;
    if (ads.handleKey(key)) {
      render();
      return;
    }
    if (key.name === "focus") {
      ads.setFocused(true);
      return;
    }
    if (key.name === "blur") {
      ads.setFocused(false);
      return;
    }
    if (key.ctrl && key.name === "c") {
      if (stopStream()) return;
      close(130, farewell());
      return;
    }
    if (key.ctrl && key.name === "d" && state.input.length === 0) {
      close(0, farewell());
      return;
    }
    if (key.ctrl && key.name === "l") {
      screen.redraw();
      render();
      return;
    }
    if (key.ctrl && key.name === "p" && state.mode === "chat") {
      if (state.slashOpen) closeSlash();
      else openSlash();
      return;
    }

    const character = key.string.length > 0 ? key.string : key.sequence;
    const enter = key.name === "return" || key.name === "enter";

    if (state.dialog !== null && state.dialog !== undefined) {
      dialogKey(key, character, enter);
      return;
    }
    if (key.name === "tab" && key.shift && state.mode === "chat") {
      toggleAgent();
      return;
    }

    if (state.mode === "picker") {
      if (key.name === "escape" || (character === "q" && state.pickerFilter.length === 0)) {
        state.mode = "chat";
        render();
        return;
      }
      if (key.name === "up") {
        pickerMove(-1);
        return;
      }
      if (key.name === "down") {
        pickerMove(1);
        return;
      }
      if (key.name === "pageup") {
        pickerMove(-8);
        return;
      }
      if (key.name === "pagedown") {
        pickerMove(8);
        return;
      }
      if (key.name === "home") {
        const indices = filterIndices(state);
        state.pickerIndex = indices[0] ?? 0;
        render();
        return;
      }
      if (key.name === "end") {
        const indices = filterIndices(state);
        state.pickerIndex = indices.at(-1) ?? 0;
        render();
        return;
      }
      if (enter) {
        applyModel(state.pickerIndex);
        return;
      }
      if (key.ctrl && key.name === "u") {
        state.pickerFilter = [];
        state.pickerIndex = filterIndices(state)[0] ?? 0;
        render();
        return;
      }
      if (key.name === "backspace") {
        if (state.pickerFilter.length > 0) {
          state.pickerFilter.splice(state.pickerFilter.length - 1, 1);
          state.pickerIndex = filterIndices(state)[0] ?? 0;
          render();
        }
        return;
      }
      if (!key.ctrl && !key.meta && character.length > 0 && character >= " ") {
        state.pickerFilter.push(character);
        state.pickerIndex = filterIndices(state)[0] ?? 0;
        render();
      }
      return;
    }

    if (state.mode === "help") {
      if (key.name === "escape" || character === "q" || character === "?") {
        state.mode = "chat";
        render();
        return;
      }
      if (key.name === "up") {
        state.helpScroll = Math.max(0, state.helpScroll - 1);
        render();
        return;
      }
      if (key.name === "down") {
        state.helpScroll = Math.min(state.helpMaximum, state.helpScroll + 1);
        render();
        return;
      }
      if (key.name === "pageup") {
        state.helpScroll = Math.max(0, state.helpScroll - 8);
        render();
        return;
      }
      if (key.name === "pagedown") {
        state.helpScroll = Math.min(state.helpMaximum, state.helpScroll + 8);
        render();
      }
      return;
    }

    if (state.slashOpen) {
      if (key.name === "escape") {
        closeSlash();
        return;
      }
      if (key.name === "up") {
        slashMove(-1);
        return;
      }
      if (key.name === "down") {
        slashMove(1);
        return;
      }
      if (key.name === "pageup") {
        slashMove(-5);
        return;
      }
      if (key.name === "pagedown") {
        slashMove(5);
        return;
      }
      if (key.name === "home") {
        state.slashIndex = 0;
        render();
        return;
      }
      if (key.name === "end") {
        state.slashIndex = Math.max(0, slashMatches(state.input.join("")).length - 1);
        render();
        return;
      }
      if (enter) {
        runSlashSelection();
        return;
      }
      if (key.ctrl && key.name === "u") {
        setInput("/");
        state.slashIndex = 0;
        render();
        return;
      }
      if (key.name === "backspace") {
        if (state.input.length <= 1) {
          closeSlash();
          return;
        }
        deleteBack();
        state.slashIndex = 0;
        return;
      }
      if (key.name === "paste" && key.string.length > 0) {
        insert(key.string.replace(/[\r\n\t]+/g, " "));
        state.slashIndex = 0;
        return;
      }
      if (!key.ctrl && !key.meta && character.length > 0 && character >= " ") {
        if (character === " ") {
          state.slashOpen = false;
          insert(" ");
          return;
        }
        insert(character);
        state.slashIndex = 0;
      }
      return;
    }

    if (key.name === "tab") {
      openPicker();
      return;
    }
    if (key.name === "escape") {
      if (state.streaming) {
        stopStream();
        return;
      }
      if (state.notice !== null) {
        state.notice = null;
        render();
        return;
      }
      if (state.input.length > 0) {
        setInput("");
        render();
      }
      return;
    }
    if (key.name === "up") {
      scrollBy(key.meta ? 0 : 2);
      if (key.meta) historyStep(-1);
      return;
    }
    if (key.name === "down") {
      scrollBy(key.meta ? 0 : -2);
      if (key.meta) historyStep(1);
      return;
    }
    if (key.name === "pageup") {
      scrollBy(Math.max(4, ctx.ui.height - 12));
      return;
    }
    if (key.name === "pagedown") {
      scrollBy(-Math.max(4, ctx.ui.height - 12));
      return;
    }
    if (key.name === "home") {
      if (key.ctrl) {
        state.scroll = state.scrollMaximum;
        render();
      } else {
        state.cursor = 0;
        render();
      }
      return;
    }
    if (key.name === "end") {
      if (key.ctrl) {
        state.scroll = 0;
        render();
      } else {
        state.cursor = state.input.length;
        render();
      }
      return;
    }
    if (key.name === "left") {
      moveCursor(-1);
      return;
    }
    if (key.name === "right") {
      moveCursor(1);
      return;
    }
    if (key.name === "backspace") {
      deleteBack();
      return;
    }
    if (key.name === "delete") {
      deleteForward();
      return;
    }
    if (key.ctrl) {
      if (key.name === "a") {
        state.cursor = 0;
        render();
        return;
      }
      if (key.name === "e") {
        state.cursor = state.input.length;
        render();
        return;
      }
      if (key.name === "u") {
        state.input.splice(0, state.cursor);
        state.cursor = 0;
        render();
        return;
      }
      if (key.name === "k") {
        state.input.splice(state.cursor);
        render();
        return;
      }
      if (key.name === "w") {
        deleteWord();
        return;
      }
      if (key.name === "n") {
        newSession();
        return;
      }
      if (key.name === "j") {
        insertRaw("\n");
        return;
      }
      return;
    }
    if (enter && (key.meta || key.shift)) {
      insertRaw("\n");
      return;
    }
    if (enter) {
      send();
      return;
    }
    if (key.name === "paste" && key.string.length > 0) {
      insertRaw(key.string.replace(/\r\n?/g, "\n").replace(/\t/g, "  "));
      return;
    }
    if (!key.meta && character.length > 0 && character >= " ") {
      if (character === "/" && state.input.length === 0) {
        openSlash();
        return;
      }
      insert(character);
    }
  }

  screen.enter();
  stopKeyboard = startKeyboard({
    stdin: ctx.stdin,
    stdout: ctx.stdout,
    onKey,
    onFocus: (focused) => ads.setFocused(focused),
    onEnd: () => close(0, farewell()),
    onResize: () => {
      screen.redraw();
      render();
    },
  });
  ads.attach(() => render());
  void ads.start();
  refreshSidebar();
  void refreshUsage();
  void agentSession.startConnectors().then(() => {
    refreshSidebar();
    const failed = (agentSession.mcp?.status ?? []).filter((server) => server.status === "failed");
    if (failed.length > 0) {
      state.notice = { tone: "warning", title: "MCP server failed", message: failed.map((server) => `${server.name}: ${server.error ?? "failed"}`).join("\n"), hint: "adcode mcp list" };
    }
    render();
  }).catch(() => undefined);

  const onSignal = (): void => close(130);
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  try {
    render();
    if (initialPrompt !== undefined && initialPrompt.length > 0) {
      setInput(initialPrompt);
      send();
      render();
    }
    ambient = setInterval(() => {
      if (finished) return;
      state.phase = (state.phase + 0.01) % 1;
      state.caretOn = ctx.motion.enabled ? Date.now() % 1120 < 560 : true;
      if (state.notice?.expires !== undefined && Date.now() > state.notice.expires) state.notice = null;
      render();
    }, 80);
    ambient.unref?.();
    return await done;
  } finally {
    if (!finished) close(exitCode);
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    stopKeyboard();
    if (ambient !== null) clearInterval(ambient);
    await agentSession.close();
    await ads.shutdown();
  }
}

export async function runChat(ctx: AppContext, args: readonly string[], options: ChatOptions = {}): Promise<number> {
  const typed = args.join(" ").trim();
  const piped = options.initialPrompt === undefined ? await readPipedInput(ctx.stdin) : null;
  const prompt = combinePrompt(typed, piped);
  const shown = piped === null
    ? prompt
    : `${typed.length > 0 ? `${typed}\n` : ""}[${piped.text.split("\n").length.toLocaleString("en-US")} piped ${plural(piped.text.split("\n").length, "line")}${piped.truncated ? ", cut to fit" : ""}]`;
  const selected = resolveSession(ctx, options);
  if (selected.error !== undefined) {
    if (ctx.flags.json) {
      writeJson(ctx.stdout, {
        generatedAt: new Date().toISOString(),
        command: "chat",
        error: selected.error,
      });
      return 2;
    }
    ctx.stderr.write(`${errorLines(ctx, "Not this time", selected.error.message, selected.error.hint).join("\n")}\n`);
    return 2;
  }

  const requested = findRequestedModel(ctx);
  if (requested.error !== undefined) {
    if (ctx.flags.json) {
      writeJson(ctx.stdout, {
        generatedAt: new Date().toISOString(),
        command: "chat",
        error: requested.error,
      });
      return 2;
    }
    ctx.stderr.write(`${errorLines(ctx, "Not this time", requested.error.message, requested.error.hint).join("\n")}\n`);
    return 2;
  }

  if (!ctx.selection.ready || ctx.flags.refresh) {
    await ctx.refreshCatalogue({ live: ctx.flags.refresh });
  }
  restoreModel(ctx, selected.session);

  let session = selected.session;
  if (session === null) {
    session = createSession(ctx.selection.providerId, ctx.selection.modelId);
  } else if (ctx.flags.session === null && options.sessionId === undefined) {
    // `--continue` resumes the latest conversation, including its model.
  } else if (ctx.flags.model !== null || ctx.flags.provider !== null) {
    session = { ...session, provider: ctx.selection.providerId, model: ctx.selection.modelId };
  }

  if (prompt.length > 0) {
    // One message is one agent turn: the same path as adcode run, keeping chat's JSON shape.
    return await runRun(ctx, [], { command: "chat", prompt, shown });
  }
  if (!ctx.isTTY || ctx.flags.json || ctx.flags.snapshot) {
    return staticChat(ctx, session, selected.resumed);
  }
  return await interactive(ctx, session, selected.resumed, options.initialPrompt);
}
