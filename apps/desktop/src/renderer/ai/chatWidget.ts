/**
 * The chat, trace, and inline-diff widgets.
 *
 * The same live conversation can sit beside the editor or in an expanded workspace.
 *
 * - Chat: floating, draggable, resizable, summoned by shortcut, remembers its position
 *   per workspace, "dismisses on Escape without losing the conversation."
 * - Trace: "shows the agent's *workings*, live... Collapsed to one line by default,
 *   expandable to full detail. This is what makes the AI legible instead of magical, and
 *   it is what a developer will judge the feature on."
 * - Inline diff: accepted or rejected per hunk. Nothing is written to disk unseen.
 *
 * Only `transform` and `opacity` animate (§1) - the card is positioned with a translate,
 * never with `left`/`top`, so dragging never triggers layout.
 */
import { parseEditDiff } from "./editDiffView.ts";
import { continueHint, streakLine } from "./comeback.ts";
import {
  CHAT_COLLAPSED_PROJECTS_KEY,
  CHAT_HANDOFF_KEY,
  countLabel,
  distinctGroupNames,
  encodeHandoff,
  groupChatsByProject,
  groupExpanded,
  parseCollapsedProjects,
  projectKey,
  projectLabel,
  readHandoff,
  summarizeGroupMarks,
  toggleCollapsedProject,
  type ChatMark,
  type ChatProjectGroup,
} from "./chatProjectGroups.ts";
import { CHAT_ORDER_KEY, CHAT_PINS_KEY, CHAT_SORT_KEY, CHAT_SORT_MODES, chatAge, moveChat, movePin, nudgeChat, parseChatOrder, parseChatSort, parsePins, splitPinned, togglePin, type ChatSortMode } from "./chatSort.ts";
import { CONTINUE_PROMPT, describeAiFailure, OUTPUT_LIMIT_AGAIN, resumeAfterModelSwitch, retryAfterFailure, type AiFailure } from "./aiFailure.ts";
import { createChatQueue, type QueuedMessage } from "./chatQueue.ts";
import { hiddenTextNotice, stripHiddenText } from "./hiddenText.ts";
import { composerEnterAction, stopButtonTitle } from "./composerKeys.ts";
import { sendWhenConversationIdle } from "./conversationSend.ts";
import { createEditSummary } from "./editSummary.ts";
import { chipLabel, rememberModel, switchedFrom, type ModelChoice, type ModelInUse } from "./modelSwitch.ts";
import { jumpToBottom } from "./transcriptScroll.ts";
import { createModelPicker } from "./modelPicker.ts";
import { composerChipLabel } from "./modelPickerModel.ts";
import { askThemed } from "../dialogs/confirmDialog.ts";
import { createChatPreview } from "./chatPreview.ts";
import { createAgentViewCard, createPlanCard, planStepsFrom, type AgentViewCard, type PlanCard } from "./chatAgentCards.ts";
import { createChatLiveRoom } from "../liveAgents/chatLiveRoom.ts";
import { createTaskDetailsDialog } from "./taskDetailsDialog.ts";
import { createTasksPopupDialog } from "./tasksPopupDialog.ts";
import { createParallelRunDialog } from "./parallelRunDialog.ts";
import { createRunningNowTray } from "./runningNowTray.ts";
import { SPONSORED_SETTING, SPONSOR_ROTATE_MS, adFloor, createSponsorAsks, createSponsorStrip, gravityCards, type SponsoredExchange } from "./sponsoredReply.ts";
import { createAdtentionLine } from "./adtentionLine.ts";
import { exportConversationText } from "./chatExport.ts";
import { DONE_SOUND_SETTING, playDoneSound, shouldChime } from "./doneSound.ts";
import { createDotField } from "../onboarding/dotField.ts";
import { createAdcodeMascot } from "../mascot/adcodeMascot.ts";
import { isWebSurface } from "../surface.ts";
import type { PreviewStatus } from "../../shared/api.ts";
import type {
  AiAttachmentView,
  EditCommand,
  AiContextUsageView,
  AiEditorContextView,
  AiAutomationView,
  AiTeamSuggestionView,
  AiTeamView,
  AiCheckpointView,
  AiQuestionDoneView,
  AiQuestionView,
  AiRunView,
  AiWorkspaceChangeView,
  AiWorkspaceTaskView,
  ChatSessionView,
  ProjectChatsView,
  PhoneLinkStateView,
  PowerStateView,
} from "../../shared/api.ts";
import {
  admitFiles,
  classifyFile,
  fileToAttachment,
  formatBytes,
  MAX_ATTACHMENTS,
  MAX_TEXT_CHARS,
  type AttachmentSource,
  type PendingAttachment,
} from "./attachments.ts";
import {
  createComposerMenu,
  matchSlashCommands,
  menuTriggerAt,
  parseSlashCommand,
  rememberPrompt,
  replaceTrigger,
  type MenuTrigger,
  type SlashCommand,
} from "./composerMenu.ts";
import { runChatWidgetIntent } from "./chatWidgetIntents.ts";
import { createIcon, ICON, type IconSource } from "../workbench/icons.ts";
import { WEB_ICON } from "../workbench/webIcons.ts";
import { createContextMenu, attachContextMenuDismissal } from "../workbench/contextMenu.ts";
import { createWorkspaceChips, type WorkspaceChips } from "./workspaceChips.ts";
import { formatMessageTime } from "./messageTime.ts";
import { contextMeterModel, createContextMeter } from "./contextMeter.ts";
import { openModelFeedback } from "./modelFeedback.ts";
import { markFor } from "../motionFlip.ts";
import { button as dialogButton, el as dialogEl, openFormModal } from "../dialogs/formDialog.ts";
import type { CodeReference } from "../editor/codeReferences.ts";
import {
  groupChatForks,
  EMPTY_CHAT_MESSAGE_HTML,
  renderChatBlocksHtml,
  renderChatMessageHtml,
  stableChatBoundary,
} from "./chatMarkdown.ts";
import { createResultImage, summarizeToolInput, toolHeaderLabel } from "./chatActivity.ts";
import { createTurnTimeline, outsideToolFrom, outsideToolRowName, type TurnTimeline } from "./chatTimeline.ts";
import { workingMood, workingTone, workingWord, workingWordSeed, type WorkingPhase } from "./workingWords.ts";
import { createFrameTask } from "../frameTask.ts";
import { attachChatLayout } from "./chatLayout.ts";
import {
  aiWorkspaceActions,
  groupWorkspaceTraces,
  summarizeAiWorkspaceTask,
  TRACE_PREVIEW_LIMIT,
  traceTone,
} from "./aiWorkspaceViewModel.ts";
import { copyText } from "../clipboard.ts";
import {
  aiTeamActions,
  aiTeamStateLabel,
  buildAiTeamConfigureInput,
  extractTeamFileHints,
  formatAiTeamUsage,
  manualTeamSuggestion,
  formatConnectionQueue,
} from "./aiTeamViewModel.ts";
import {
  aiAutomationCanCancel,
  aiAutomationCanRunMissed,
  summarizeAiAutomation,
} from "./aiAutomationViewModel.ts";
import {
  aiAutomationTargets,
  onAiAutomationTargetsChanged,
} from "./automationHost.ts";
import { createQuickConnect, type QuickConnect } from "./quickConnect.ts";
import { createAgentMascot, type AgentMascot } from "../agents/agentMascot.ts";
import { chatAppearanceFrom, watchChatAppearance, type ChatAppearance } from "./chatAppearance.ts";
import { openChatAppearanceDialog } from "./chatAppearanceDialog.ts";
import { createQuestionCard } from "./chatQuestionCard.ts";
import { openUsageDialog } from "./usageDialog.ts";
import { chatSessions, messageCount } from "./sessionList.ts";
import { openFullConversation } from "./fullConversation.ts";
import { createTranscriptWindow, earlierBatch, editSlots, restoreStart } from "./transcriptWindow.ts";
import { createChatUsagePopover } from "./chatUsagePopover.ts";
import { firstBuildPrompt, looksLikeBuildRequest } from "../../shared/firstBuild.ts";
import { BUY_TOKENS_URL } from "../../shared/tagflow.ts";
import { createLimitPauseCard, parseLimitPause } from "./limitPause.ts";
import { createLiveSessionDock } from "../collab/liveSessionDock.ts";
import { Activity, AppWindow, Archive, ArchiveRestore, ArrowDown, ArrowRight, CalendarClock, CircleAlert, Folder, Maximize2, MessagesSquare, Mic, Moon, Rows3, Smartphone, Target, Users, type IconNode } from "lucide";
import {
  addToStash,
  browserStore,
  draftKey,
  forgetSentDraft,
  pasteBecomesAttachment,
  pasteName,
  readDraft,
  readStash,
  stashLabel,
  takeFromStash,
  writeDraft,
  type StashedPrompt,
} from "./composerMemory.ts";
import {
  afterGoalTurn,
  goalContinuePrompt,
  goalStartPrompt,
  goalSummary,
  newGoal,
  parseGoalCommand,
  pauseGoal,
  resumeGoal,
  type GoalState,
} from "./goalMode.ts";
import { openPhoneLinkDialog, phoneMenuHint } from "../phone/phoneLinkDialog.ts";
import { openPowerDialog, powerChipText } from "../power/powerUi.ts";
import { enhanceSelect } from "../workbench/selectMenu.ts";

export interface ChatWidget {
  readonly element: HTMLElement;
  readonly connectButton: HTMLButtonElement;
  /** Inspect any persisted task without replacing or resetting the active conversation. */
  reviewTask(task: AiWorkspaceTaskView): void;
  /** Open the folder's tasks as a centered popup instead of a sidebar. */
  openTasksPopup(): void;
  /** Prepare editable instructions; never sends or interrupts a running turn. */
  draft(question: string): void;
  /** Open one of this project's conversations, as choosing it in the conversation list does. */
  /** Open a saved conversation; resolves once it is drawn. */
  openConversation(id: string): Promise<void>;
  /** Attach files to the next message, through the same checks and resizing as a paste or drop; never sends. */
  addAttachments(files: readonly AttachmentSource[]): void;
  /** Connect a model closed: a turn waiting on a model switch can go now. */
  modelPickerClosed(): void;
  /** Bring chat forward with the model picker open above the composer's model chip. */
  openModelPicker(): void;
  setDocked(docked: boolean, historyHost?: HTMLElement): void;
  shown(focus?: boolean): void;
  hidden(): void;
  toggle(): void;
  open(): void;
  /** Start a fresh conversation - the current one stays in History - and focus the composer. */
  newConversation(): void;
  /** Copy the conversation on screen into a new visible chat and open it. */
  forkConversation(): void;
  /** Put `/goal ` or `/btw ` at the start of the composer, ready for the words after it. */
  startCommand(command: "goal" | "btw"): void;
  /** List the prompts put aside with Stash, or bring back the only one. */
  openStash(): void;
  /** Bring chat forward and open the file picker for attachments. */
  attachFiles(): void;
  /** Bring chat forward and open the existing, confirmed Team setup flow. */
  openTeamSetup(): void;
  /** Bring chat forward and open the existing local schedule composer. */
  openScheduleComposer(): void;
  /** Summarise the older part of the conversation now, optionally paying attention to `focus`. */
  compactConversation(focus?: string): void;
  /** Open the usage box at the top left of the chat for the current conversation. */
  showChatUsage(): void;
  /** Show what the last compaction wrote. */
  viewConversationSummary(): void;
  /** Open or close the live room dock beside the composer: who is online, and the room chat. */
  toggleLiveRoom(): void;
  /** Save the open conversation to a file the person picks: Markdown to read, or JSON to process. */
  exportConversation(format?: "markdown" | "json"): void;
  /** Bring chat forward with its conversations listed: which are working, which finished. */
  showConversations(): void;
  /** Open Run in parallel: several tasks at once, one chat each, with `text` as the tasks. */
  openRunParallel(text?: string): void;
  /** Open Running now: every agent working, with Open, Message and Stop for each. */
  showRunningNow(): void;
  /** A search-and-pick popup over every chat, this project and others (Ctrl+E in the Vibe window). */
  openChatSwitcher(): void;
  /** Bring chat forward and open the folder menu under the message box: recent folders, and the branch. */
  openFolderMenu(): void;
  /** Bring chat forward and search every message of the open conversation (Ctrl+F in the chat). */
  findInConversation(): void;
  close(): void;
  isOpen(): boolean;
  /**
   * Open the card with a question already asked.
   *
   * The Problems panel's "Explain this" is the caller: a diagnostic it has no rewrite for
   * is exactly the case where the assistant earns its place. It sends rather than merely
   * prefilling, because the user already expressed the intent by clicking a button that
   * says what it does - and if no provider is configured, the send fails and the card's
   * own header already reads "No API key", which is the honest answer to why.
   */
  ask(question: string): void;
  /**
   * Put text in the composer as a context chip - a selection from the editor, say - and
   * bring the composer forward. Never sends: the user adds their question first.
   */
  addContext(name: string, text: string): void;
  /** Bring the composer forward with its `/` command menu or `@` file menu open. */
  openComposerMenu(trigger: "/" | "@"): void;
  /**
   * Open the warning card that turns full access on. When it is already on, this is the
   * same as the strip's switch: it turns it off at once, with no second dialog.
   */
  requestFullAccess(): void;
  setWorkspace(root: string | null): void;
  /**
   * Fires whenever the card opens or closes.
   *
   * The title bar's assistant button reflects this in `aria-pressed`, and the card can go
   * away without the button being touched - Escape dismisses it, and so does its own Close
   * - so polling the command that opened it would leave the button claiming otherwise.
   */
  onVisibilityChange(listener: (open: boolean) => void): void;
  /** Whether a turn is running, and the conversation's title: the Agents board's Main chat box. */
  busy(): { readonly busy: boolean; readonly title: string };
  onBusyChange(listener: (busy: boolean) => void): void;
  /**
   * Team setup, schedules and live agent activity. The widget owns its state; the host shows
   * it in a floating panel, because a drawer inside the chat was a sidebar on the right.
   */
  readonly inspector: {
    readonly element: HTMLElement;
    onToggle(listener: (open: boolean) => void): void;
    /** The host closed the panel itself (its own close button or Escape). */
    close(): void;
  };
}

export interface ChatWidgetDeps {
  readonly openPreview?: () => void;
  /** Point the floating preview at a page, when it is open: the assistant opened that page. */
  readonly showPreviewPage?: (url: string) => void;
  readonly openExternalPath: (path: string) => void;
  readonly openCodeReference?: (reference: CodeReference) => void;
  /** Open the Connect screen, which owns providers, keys and models. */
  readonly openConnect: () => void;
  /** Opens the Account panel, where free AI's sign-in happens. */
  readonly openAccount?: () => void;
  /** Whether Connect is open: someone choosing a model there may not have picked the last one yet. */
  readonly modelPickerOpen?: () => boolean;
  /** Save every open editor, so the isolated task can start from current files. */
  readonly saveAllOpenFiles: () => void;
  /** The coordinator owns the workspace shell and all dismissal. */
  readonly requestOpen: () => void;
  readonly requestClose: () => void;
  readonly togglePresentation?: () => void;
  readonly revealHistory?: () => void;
  /** Ask the user for a new name, or null if they changed their mind. */
  readonly askForName: (current: string) => Promise<string | null>;
  /** Generic text prompt (custom token budget, folder names). Null when dismissed. */
  readonly promptText?: (title: string, body: string, value: string) => Promise<string | null>;
  /** Switch the open project folder. Wired to workspace.open in main. */
  readonly switchFolder?: () => void;
  /** Open a known folder, used after downloading an artifact to join its session. */
  readonly openFolderAt?: (root: string) => Promise<void>;
  /** Current open folder root, for the per-folder banner. Updated via setWorkspace. */
  readonly currentFolder?: () => string | null;
  /** What the user is looking at; rides with each send so "this file" means something. */
  readonly editorContext?: () => AiEditorContextView | null;
  /** Workspace files matching an `@` query, as workspace-relative paths. */
  readonly mentionFiles?: (query: string) => Promise<readonly string[]>;
  /** A mentioned file's text: the open buffer when there is one, so unsaved edits count. */
  readonly readMention?: (relativePath: string) => Promise<string | null>;
  /** Uncommitted changes as a unified diff for /review and /commit, "" when clean. */
  readonly uncommittedDiff?: () => Promise<string>;
  /** Open the report form, prefilled, with the debug log ticked. */
  readonly reportProblem?: (prefill: { readonly title: string; readonly body: string }) => void;
  /** Open the Tools page: MCP servers, skills, built-in tools and project memory. */
  readonly openTools?: () => void;
  /** Open Settings at one setting - the meter's "Auto-compact settings". */
  readonly openSettings?: (settingId: string) => void;
  /** Run a workbench command - the live room uses it to open the Agents board or an agent's editor. */
  readonly runCommand?: (command: string, arg?: string) => void;
  /**
   * Make a project folder for an idea and open it. Used when somebody asks for something
   * to be built with no folder open: they have an idea, not a folder, and should not be
   * sent to find one. Resolves true once the new folder is the open one.
   */
  readonly createProjectFor?: (idea: string) => Promise<boolean>;
  /**
   * Open Move in - the popup that brings accounts and conversations from Claude Code, Codex,
   * OpenCode and other tools. The welcome area and an empty history offer it, so somebody
   * arriving from another app does not have to find a command.
   */
  readonly moveIn?: () => void;
}

export function dispatchChatSend(
  text: string,
  deps: {
    readonly showUser: (text: string, attachments?: readonly AiAttachmentView[]) => void;
    readonly aiSend: (text: string, attachments?: readonly AiAttachmentView[]) => Promise<boolean>;
    readonly onFailure: () => void;
  },
  attachments: readonly AiAttachmentView[] = [],
): boolean {
  const message = text.trim();
  if (message.length === 0 && attachments.length === 0) return false;

  deps.showUser(message, attachments);
  // No attachments keeps the exact historical call shape; attachments ride along.
  const sent = attachments.length === 0 ? deps.aiSend(message) : deps.aiSend(message, attachments);
  void sent.then((ok) => { if (!ok) deps.onFailure(); }).catch(deps.onFailure);
  return true;
}

/**
 * A sent `/fix the login bug` shows as a `/fix` chip and the person's own words. The model
 * was given the command's full instruction; the bubble keeps to what was typed, and the
 * chip's tooltip says what the command asked for.
 */
export function markSlashCommand(element: HTMLElement, text: string): void {
  const parsed = parseSlashCommand(text);
  if (parsed === null || parsed.command.kind === "action") return;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let first = walker.nextNode();
  // Skip the attachment row's chip text: the command is the first word of the message.
  while (first !== null && first.parentElement?.closest(".chat-bubble-attachments") !== null) first = walker.nextNode();
  const token = first === null ? null : /^\s*\/[A-Za-z][\w-]*/.exec(first.textContent ?? "");
  if (first === null || token === null || first.parentNode === null) return;
  const badge = document.createElement("span");
  badge.className = "chat-command-badge";
  badge.textContent = `/${parsed.command.id}`;
  badge.title = parsed.command.hint;
  first.textContent = (first.textContent ?? "").slice(token[0].length).replace(/^\s+/, "");
  first.parentNode.insertBefore(badge, first);
}

/** A composer button's word, in its own span so a phone-width composer can show the icon alone. */
function toolLabel(text: string): HTMLSpanElement {
  const label = document.createElement("span");
  label.className = "composer-tool-label";
  label.textContent = text;
  return label;
}

export function createChatWidget(deps: ChatWidgetDeps): ChatWidget {
  let open = false;
  let streamingBubble: HTMLElement | null = null;
  const messageSources = new WeakMap<HTMLElement, string>();
  window.adcode.settings.onChanged(() => { if (open) void refreshModelStatus(); });
  // Sponsored cards under replies follow their setting: read now and whenever settings change.
  let sponsoredReplies = false;
  let doneSound = false;
  const sponsorStrip = createSponsorStrip();
  /*
   * The ad box above the message box (2026-11-13): never stopping, each card from Zeekend or
   * Imprezia by the admin's split (2026-11-25; decided by the sponsored page). It fills as
   * soon as a reply has finished: one card for each exchange a person actually had, asked
   * about once (createSponsorAsks). Until 2.6.5 it re-asked every SPONSOR_ROTATE_MS about the
   * same exchange, or about a sentence ADCode wrote when there was none, and counted each ask
   * as a turn; neither happens now. It keeps going while one of ADCode's own direct cards shows
   * in the corner. The setting, or sponsored messages off, stops it and clears the box.
   */
  let sponsorExchange: { request: string; response: string } | null = null;
  const sponsorAsks = createSponsorAsks();
  let stopSponsorLoop: (() => void) | null = null;
  const launchSponsorSession = `chat-${Date.now().toString(36)}`;
  /** The next card to ask for, or null when the person has sent nothing a partner has not already heard about. */
  const nextSponsorExchange = (sessionId: string = activeSessionId ?? launchSponsorSession): SponsoredExchange | null => {
    const turn = sponsorAsks.claim(sessionId, sponsorExchange);
    if (turn === null || sponsorExchange === null) return null;
    return {
      ...sponsorExchange,
      sessionId,
      theme: document.documentElement.dataset["theme"] === "light" ? "light" : "dark",
      // The conversation's own user turn, as Zeekend's REST documentation defines it.
      turn,
      layout: "banner",
    };
  };
  /** Gravity's card for each conversation's latest message, asked for by main beside the model call. */
  const gravity = gravityCards();
  const sponsorOnScreen = (): boolean => document.visibilityState === "visible" && sponsorStrip.element.parentElement?.offsetParent !== null && sponsorStrip.element.isConnected;
  const readSponsored = (): void => {
    void window.adcode.settings.read().then((values) => {
      const record = values as Record<string, unknown>;
      // On the web too (2026-11-22): web.bluethenics.com may frame the sponsored page (its CSP
      // frame-src and the page's frame-ancestors both name it). Frequency Off stops this box too.
      sponsoredReplies = record[SPONSORED_SETTING] === true
        && record["adcode.ads.enabled"] !== false && record["adcode.ads.frequency"] !== "off";
      doneSound = record[DONE_SOUND_SETTING] === true;
      if (sponsoredReplies && stopSponsorLoop === null) stopSponsorLoop = sponsorStrip.keepFilled(nextSponsorExchange, SPONSOR_ROTATE_MS, sponsorOnScreen);
      // Turning the setting off stops the cards already on screen, not just the next reply.
      if (!sponsoredReplies) {
        stopSponsorLoop?.();
        stopSponsorLoop = null;
        sponsorStrip.clear();
      }
    }, () => { sponsoredReplies = false; });
  };
  readSponsored();
  window.adcode.settings.onChanged(readSponsored);
  const dirtyMessages = new Set<HTMLElement>();
  const streamPaint = createFrameTask(() => {
    for (const element of dirtyMessages) {
      if (transcript.contains(element)) renderMessage(element, messageSources.get(element) ?? "");
    }
    dirtyMessages.clear();
    scrollToEnd();
  });
  function flushStream(): void {
    if (dirtyMessages.size) streamPaint.schedule();
    streamPaint.flush();
  }
  document.addEventListener("visibilitychange", () => {
    if (open && !document.hidden && dirtyMessages.size) streamPaint.schedule();
  });

  function wireMessageButtons(scope: HTMLElement): void {
    // Links and link buttons open in the Browser panel; the web version hands them to a new tab.
    for (const link of scope.querySelectorAll<HTMLButtonElement>("[data-chat-link]")) {
      link.addEventListener("click", () => {
        const url = link.dataset["chatLink"] ?? "";
        if (url !== "") document.dispatchEvent(new CustomEvent("adcode:open-link", { detail: { url } }));
      });
    }
    for (const toggle of scope.querySelectorAll<HTMLButtonElement>(".chat-mockup-toggle")) {
      toggle.addEventListener("click", () => {
        const narrow = toggle.getAttribute("aria-pressed") !== "true";
        toggle.setAttribute("aria-pressed", String(narrow));
        toggle.closest(".chat-mockup")?.toggleAttribute("data-narrow", narrow);
      });
    }
    for (const copy of scope.querySelectorAll<HTMLButtonElement>(".chat-codeblock-copy")) {
      copy.addEventListener("click", () => {
        const code = copy.closest(".chat-codeblock")?.querySelector("code")?.textContent ?? "";
        copy.disabled = true;
        const done = (ok: boolean): void => {
          copy.textContent = ok ? "Copied" : "Copy failed";
          window.setTimeout(() => {
            copy.textContent = "Copy";
            copy.disabled = false;
          }, 1400);
        };
        void copyText(code).then(done, () => done(false));
      });
    }
    if (deps.openCodeReference) {
      const openReference = deps.openCodeReference;
      for (const link of scope.querySelectorAll<HTMLButtonElement>(".chat-code-reference[data-path]")) {
        link.title = `Open ${link.dataset["path"] ?? ""} at line ${link.dataset["line"] ?? "1"}`;
        link.addEventListener("click", () => {
          openReference({
            path: link.dataset["path"] ?? "",
            line: Number(link.dataset["line"] ?? 1),
            column: Number(link.dataset["column"] ?? 1),
          });
        });
      }
    }
  }

  function renderMessage(element: HTMLElement, text: string): void {
    messageSources.set(element, text);
    if (element.classList.contains("is-streaming")) {
      paintStreaming(element, text);
      return;
    }
    streamingParts.delete(element);
    // The pictures and files sent with a message sit above its text; a re-render keeps them.
    const attachments = element.querySelector(":scope > .chat-bubble-attachments");
    // Rich Claude-style HTML (escaped, code blocks, lists, inline code, file
    // links). Buttons are wired after insert so copy and open-file work.
    element.innerHTML = renderChatMessageHtml(text);
    if (attachments !== null) element.prepend(attachments);
    if (element.classList.contains("chat-bubble-user")) markSlashCommand(element, text);
    wireMessageButtons(element);
  }

  /**
   * A streaming answer's finished blocks and its unfinished tail (2026-11-21).
   *
   * Rebuilding the whole answer every frame made a long one slower as it grew, remade its code
   * blocks sixty times a second, and threw away any text being selected. Finished blocks -
   * everything before the last blank line outside an open code fence (stableChatBoundary) - are
   * drawn once and kept; only the tail is redrawn. The parts add up to exactly the whole answer's
   * HTML (test/chatStreamingRender.test.ts), which matters: nothing redraws it when it ends.
   */
  const streamingParts = new WeakMap<HTMLElement, { end: number; settled: string; tail: ChildNode[] }>();

  /** Parse `html`, wire its buttons, append it to `element`, and return what was added. */
  function appendBlocks(element: HTMLElement, html: string): ChildNode[] {
    if (html === "") return [];
    const holder = document.createElement("div");
    holder.innerHTML = html;
    wireMessageButtons(holder);
    const nodes = [...holder.childNodes];
    element.append(...nodes);
    return nodes;
  }

  function paintStreaming(element: HTMLElement, text: string): void {
    const end = stableChatBoundary(text);
    const parts = streamingParts.get(element);
    let added: ChildNode[];
    if (parts === undefined || end < parts.end || !text.startsWith(parts.settled)) {
      // First paint, or the text was replaced rather than added to: lay it out from scratch.
      const attachments = element.querySelector(":scope > .chat-bubble-attachments");
      element.replaceChildren(...(attachments === null ? [] : [attachments]));
      added = appendBlocks(element, renderChatBlocksHtml(text.slice(0, end)));
    } else {
      for (const node of parts.tail) node.remove();
      added = appendBlocks(element, renderChatBlocksHtml(text.slice(parts.end, end)));
    }
    const tail = appendBlocks(element, renderChatBlocksHtml(text.slice(end)) || (end === 0 ? EMPTY_CHAT_MESSAGE_HTML : ""));
    streamingParts.set(element, { end, settled: text.slice(0, end), tail });
    markFreshBlocks(element, [...added, ...tail]);
  }

  /** When each block of a streaming answer first appeared, so it can fade in across re-renders. */
  const blockBirths = new WeakMap<HTMLElement, number[]>();

  /**
   * Fade in the paragraphs, lists and code blocks an answer is still growing.
   *
   * The tail of a streaming answer is redrawn every frame, so its blocks are fresh elements each
   * time; a plain entrance would restart each frame and never finish. Each block position keeps
   * the time it first appeared, and a new copy resumes the fade from there with a negative delay.
   * Only blocks just added are touched: a settled block already running its fade is left alone.
   */
  function markFreshBlocks(element: HTMLElement, blocks: readonly ChildNode[]): void {
    const births = blockBirths.get(element) ?? [];
    const now = performance.now();
    const children = [...element.children];
    blocks.forEach((block) => {
      if (!(block instanceof HTMLElement)) return;
      const index = children.indexOf(block);
      if (index < 0) return;
      births[index] ??= now;
      const age = now - births[index]!;
      if (age < 240) {
        block.dataset["fresh"] = "true";
        block.style.animationDelay = `-${String(Math.round(age))}ms`;
      }
    });
    blockBirths.set(element, births);
  }

  const card = document.createElement("section");
  card.className = "chat-card";
  card.setAttribute("aria-label", "Assistant workspace");

  let historyOpen = false;
  let inspectorOpen = false;
  let docked = false;
  let externalHistory = false;

  /* ── Header ───────────────────────────────────────────────────────────── */

  const header = document.createElement("header");
  header.className = "chat-header";

  const title = document.createElement("span");
  title.className = "chat-title";
  title.textContent = "ADCode Assistant";

  // Claude-style conversation title: the active chat's name, updated on
  // resume / reset / history refresh. A plain label, not a menu - renaming
  // already lives on each history row.
  const conversationTitle = document.createElement("span");
  conversationTitle.className = "chat-conversation-title";
  conversationTitle.textContent = "New conversation";
  conversationTitle.title = "Current conversation";

  // A fork says where it came from, and the chip opens that conversation again.
  const lineage = document.createElement("button");
  lineage.type = "button";
  lineage.className = "chat-lineage";
  lineage.hidden = true;
  lineage.title = "Open the chat this was forked from";
  let lineageParentId: string | null = null;
  lineage.addEventListener("click", () => {
    if (lineageParentId !== null) void resume(lineageParentId);
  });

  const modelLabel = document.createElement("button");
  modelLabel.type = "button";
  modelLabel.className = "chat-model";
  modelLabel.title = "Choose a provider and model (Connect)";
  modelLabel.setAttribute("aria-label", "Choose a provider and model");
  modelLabel.setAttribute("aria-haspopup", "dialog");
  modelLabel.setAttribute("aria-expanded", "false");
  const modelName = document.createElement("span");
  modelName.className = "chat-model-name";
  modelLabel.append(modelName);

  /*
   * The chip opens the model picker (modelPicker.ts): every connected provider in a rail,
   * a searchable list with favourites and Ctrl+1-9, and how hard the model thinks.
   */
  const RECENT_MODELS = "adcode.chat.recentModels";
  const readRecentModels = (): string[] => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_MODELS) ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((one): one is string => typeof one === "string") : [];
    } catch {
      return [];
    }
  };
  const writeRecentModels = (list: readonly string[]): void => {
    try {
      localStorage.setItem(RECENT_MODELS, JSON.stringify(list));
    } catch {
      // Storage off: the menu still offers recommended models.
    }
  };
  /** Mid-switch: the provider is written before the model, and the pair is not a choice yet. */
  let choosingModel = false;
  async function switchModel(choice: ModelChoice): Promise<void> {
    if (choice.current) return;
    const resumeWaitingTask = waitingForIncludedLimit && sendButton.dataset["mode"] === "stop";
    const waitingGeneration = includedWaitGeneration;
    choosingModel = true;
    try {
      await window.adcode.settings.write("adcode.ai.provider", choice.provider);
      await window.adcode.settings.write("adcode.ai.model", choice.model);
    } finally {
      choosingModel = false;
    }
    writeRecentModels(rememberModel(readRecentModels(), choice.provider, choice.model));
    await refreshModelStatus();
    if (resumeWaitingTask && waitingGeneration === includedWaitGeneration) {
      waitingForIncludedLimit = false;
      modeNote(`Now using ${choice.modelName} on ${choice.providerName} - continuing the waiting task.`);
      continueWhenIdle(CONTINUE_PROMPT, 12, () => waitingGeneration === includedWaitGeneration && card.isConnected);
      return;
    }
    if (await resumeIfSwitched()) return;
    modeNote(`Now using ${choice.modelName} on ${choice.providerName}. The conversation carries on.`);
  }
  const modelPicker = createModelPicker({
    anchor: modelLabel,
    status: () => window.adcode.ai.status(),
    readSettings: () => window.adcode.settings.read(),
    writeSetting: (id, value) => window.adcode.settings.write(id, value),
    onSettingsChanged: (listener) => { window.adcode.settings.onChanged(listener); },
    chooseModel: (row) => switchModel({
      provider: row.provider, providerName: row.providerName, model: row.model, modelName: row.modelName,
      current: row.current, recommended: row.info?.recommended === true, free: row.info?.free === true, isNew: row.info?.isNew === true,
    }).catch(() => deps.openConnect()),
    openConnect: () => deps.openConnect(),
    changed: () => void refreshModelStatus(),
    isMac: navigator.userAgent.includes("Mac"),
  });
  modelLabel.addEventListener("click", () => {
    // Not connected yet: the chip is the way to connect, so it opens Connect itself.
    if (modelLabel.dataset["ready"] !== "true" && !modelPicker.isOpen()) {
      deps.openConnect();
      return;
    }
    modelPicker.toggle();
  });
  const queueLabel = document.createElement("span");
  queueLabel.className = "chat-queue-status";
  queueLabel.setAttribute("role", "status");
  queueLabel.hidden = true;
  let statusTimer: number | null = null;
  let statusRefreshInFlight = false;
  let statusRefreshing: Promise<void> | null = null;
  /*
   * The model list arrives a few seconds after the chat (on the web, ~10 s on a cold start).
   * Until a model has been ready once, or this grace has passed, the pill says it is loading:
   * "Connect a model to begin" told people who were already set up that they were not.
   */
  const modelsLoadingUntil = Date.now() + 20_000;
  let modelEverReady = false;
  /**
   * Guard overlapping 2s polls: a slow status read must never stack up and flicker the
   * pill. A caller that arrives mid-read gets that read, not an early return - a send
   * deciding whether a model is ready needs the answer, not the last good guess.
   */
  function refreshModelStatus(): Promise<void> {
    statusRefreshing ??= readModelStatus().finally(() => { statusRefreshing = null; });
    return statusRefreshing;
  }
  async function readModelStatus(): Promise<void> {
    if (statusRefreshInFlight) return;
    statusRefreshInFlight = true;
    try {
      const status = await window.adcode.ai.status();
      const active = status.providers.find((provider) => provider.id === status.activeProvider);
      const saved = status.providers.some((provider) => provider.hasKey && provider.needsKey);
      modelPicker.noteStatus(status);
      if (status.ready) modelEverReady = true;
      const label = status.ready
        ? composerChipLabel(status)
        : !modelEverReady && Date.now() < modelsLoadingUntil ? "Loading models…"
        : saved ? "Select a saved connection" : "Connect a model to begin";
      // No flicker: only touch the DOM when the label actually changed.
      if (modelName.textContent !== label) {
        modelName.textContent = label;
        refreshContextMeter();
      }
      connectButton.textContent = status.ready || saved ? "Models" : "Connect";
      modelLabel.dataset["ready"] = String(status.ready);
      modelLabel.title = status.ready
        ? `${active?.displayName ?? status.activeProvider} / ${status.activeModel} — change the model or how hard it thinks`
        : "Choose a provider and model (Connect)";
      modelLabel.setAttribute("aria-label", status.ready
        ? `Model: ${label}. Change the model or how hard it thinks`
        : "Choose a provider and model");
      setupStatus.dataset["state"] = status.ready ? "ready" : "idle";
      modelReady = status.ready;
      paintSetup();
      // A message that waited for a model goes as soon as one is ready, wherever it was
      // connected from - the card in the chat, the Connect screen, or the welcome.
      if (status.ready && waitingForModel !== null) {
        const waiting = waitingForModel;
        waitingForModel = null;
        if (input.value.trim() === waiting.trim()) queueMicrotask(() => submit());
      }
      const setupLabel = status.ready
        ? `Connected: ${active?.displayName ?? status.activeProvider} — you're set.`
        : "Not connected yet - the free option takes about a minute, no card.";
      if (setupStatus.textContent !== setupLabel) setupStatus.textContent = setupLabel;
      const queued = formatConnectionQueue(status.connections ?? [], Date.now());
      if (queueLabel.textContent !== queued) queueLabel.textContent = queued;
        queueLabel.hidden = !queueLabel.textContent;
        let dismissed = false;
        try {
          dismissed = localStorage.getItem("adcode.chat.connectBannerDismissed") === "1";
        } catch {
          dismissed = false;
        }
        connectBanner.hidden = status.ready || dismissed;
        if (open && inspectorOpen) void refreshAgentActivity();
    } catch {
      if (modelName.textContent !== "Connection status unavailable") {
        modelName.textContent = "Connection status unavailable";
      }
    } finally {
      statusRefreshInFlight = false;
    }
  }

  const historyButton = document.createElement("button");
  historyButton.className = "ghost-button";
  historyButton.dataset["chatAction"] = "history";
  historyButton.textContent = "History";
  historyButton.title = "Past conversations in this project";
  historyButton.setAttribute("aria-expanded", String(historyOpen));
  historyButton.setAttribute("aria-controls", "chat-history-panel");
  historyButton.addEventListener("click", () => toggleHistory());

  const connectButton = document.createElement("button");
  connectButton.className = "ghost-button";
  connectButton.dataset["chatAction"] = "models";
  connectButton.textContent = "Connect";
  connectButton.title = "Choose a provider and model";
  connectButton.addEventListener("click", () => deps.openConnect());

  const inspectorButton = document.createElement("button");
  inspectorButton.className = "ghost-button";
  inspectorButton.dataset["chatAction"] = "inspector";
  inspectorButton.textContent = "Inspector";
  inspectorButton.title = "Show task, Team, and schedule details";
  inspectorButton.setAttribute("aria-expanded", String(inspectorOpen));
  inspectorButton.addEventListener("click", () => toggleInspector());

  const resetButton = document.createElement("button");
  resetButton.className = "ghost-button";
  resetButton.textContent = "+ New";
  resetButton.title = "Start a new conversation - the current one is kept in History";
  resetButton.setAttribute("aria-label", "Start a new conversation");
  resetButton.addEventListener("click", (event) => {
    // A new chat the person asked for is a natural pause for a card that is due (AD_PLACEMENTS).
    if (event.isTrusted) window.adcode.ads.placementReady("new-chat");
    resumeGeneration += 1;
    leaveShownChat();
    window.adcode.ai.reset();
    resetActivity();
    chatPreview.clear();
    previewCalls.clear();
    planCard = null;
    viewCard = null;
    transcript.replaceChildren();
    transcriptWindow.reset();
    authorPending = true;
    streamingBubble = null;
    activeSessionId = null;
    moveDraftTo(null);
    paintGoal();
    // A new chat starts on the model chosen last, whatever the chat before it used.
    void refreshModelStatus();
    conversationTitle.textContent = "New conversation";
    renderLineage(null);
    renderMemory(null);
    currentSummary = null;
    void refreshHistory();
    queueMicrotask(() => refreshContextMeter());
  });

  const forkButton = document.createElement("button");
  forkButton.className = "ghost-button";
  forkButton.dataset["chatAction"] = "fork";
  forkButton.textContent = "Fork";
  forkButton.title = "Copy this conversation into a new chat you can send in a different direction";
  forkButton.setAttribute("aria-label", "Fork this conversation");
  forkButton.addEventListener("click", () => {
    if (lineageParentId !== null) {
      complain("This is already a fork. Open its parent conversation to fork that.");
      return;
    }
    if (activeSessionId === null) {
      complain("Send a message first, then fork the conversation.");
      return;
    }
    void forkChat(activeSessionId);
  });

  const shareButton = document.createElement("button");
  shareButton.className = "ghost-button";
  shareButton.dataset["chatAction"] = "share";
  shareButton.textContent = "Share";
  shareButton.title = "Copy this conversation as markdown";
  shareButton.setAttribute("aria-label", "Copy conversation as markdown");
  shareButton.addEventListener("click", () => {
    const lines: string[] = [`# ${conversationTitle.textContent}`];
    for (const [role, text] of transcriptMessages()) {
      lines.push(role === "user" ? `## You\n${text}` : `## ADCode\n${text}`);
    }
    const markdown = lines.join("\n\n");
    shareButton.disabled = true;
    const done = (ok: boolean): void => {
      shareButton.textContent = ok ? "Copied" : "Copy failed";
      window.setTimeout(() => {
        shareButton.textContent = "Share";
        shareButton.disabled = false;
      }, 1400);
    };
    void copyText(markdown).then(done, () => done(false));
  });

  function transcriptMessages(): readonly (readonly ["user" | "assistant", string])[] {
    const out: (readonly ["user" | "assistant", string])[] = [];
    for (const child of transcript.children) {
      if (!(child instanceof HTMLElement)) continue;
      if (child.classList.contains("chat-bubble-user")) {
        out.push(["user", messageSources.get(child) ?? ""] as const);
      } else if (child.classList.contains("chat-bubble-assistant")) {
        out.push(["assistant", messageSources.get(child) ?? ""] as const);
      }
    }
    return out;
  }

  const closeButton = document.createElement("button");
  closeButton.className = "ghost-button";
  closeButton.textContent = "Close";
  closeButton.setAttribute("aria-label", "Close Assistant");
  closeButton.title = "Close Assistant";
  closeButton.addEventListener("click", () => api.close());

  const identity = document.createElement("div");
  identity.className = "chat-identity";
  identity.append(title, conversationTitle, lineage);
  // This conversation's usage, one click from the top left: context, tokens, cost, cache, speed, models.
  const usagePopover = createChatUsagePopover({
    chatId: () => activeSessionId,
    openUsage: () => void openUsageDialog(),
    importChats: () => deps.runCommand?.("ai.importChats"),
    compact: () => void compactNow(),
  });
  const headerActions = document.createElement("div");
  const controlsButton = document.createElement("button");
  controlsButton.className = "ghost-button";
  controlsButton.dataset["chatAction"] = "controls";
  controlsButton.textContent = "Tools & skills";
  controlsButton.title = "Open Tools: MCP servers, skills, built-in tools and project memory";
  controlsButton.addEventListener("click", () => deps.openTools?.());
  const appearanceButton = document.createElement("button");
  appearanceButton.className = "ghost-button";
  appearanceButton.dataset["chatAction"] = "appearance";
  appearanceButton.textContent = "Customise";
  appearanceButton.title = "Choose how the assistant and agents look in the chat: name, face, and reply style";
  appearanceButton.addEventListener("click", () => void openChatAppearanceDialog());
  const usageButton = document.createElement("button");
  usageButton.className = "ghost-button";
  usageButton.dataset["chatAction"] = "usage";
  usageButton.textContent = "Usage";
  usageButton.title = "Tokens and estimated cost per model";
  usageButton.addEventListener("click", () => void openUsageDialog());
  headerActions.className = "chat-header-actions";
  headerActions.append(
    historyButton,
    connectButton,
    controlsButton,
    inspectorButton,
    appearanceButton,
    usageButton,
    resetButton,
    forkButton,
    shareButton,
    closeButton,
  );
  const presentationButton = document.createElement("button");
  presentationButton.className = "ghost-button chat-presentation";
  presentationButton.textContent = "Expand";
  presentationButton.addEventListener("click", () => deps.togglePresentation?.());
  if (deps.togglePresentation) headerActions.insertBefore(presentationButton, closeButton);
  const moreActions = document.createElement("details");
  moreActions.className = "chat-more-actions";
  moreActions.hidden = true;
  const moreSummary = document.createElement("summary");
  moreSummary.textContent = "•••";
  moreSummary.setAttribute("aria-label", "Assistant actions");
  const moreMenu = document.createElement("div");
  moreMenu.className = "chat-more-menu";
  moreActions.append(moreSummary, moreMenu);
  headerActions.insertBefore(moreActions, closeButton);
  const secondaryActions = [historyButton, connectButton, controlsButton, inspectorButton, appearanceButton, usageButton, forkButton, shareButton];
  for (const action of secondaryActions) action.addEventListener("click", () => { moreActions.open = false; });
  header.append(usagePopover.element, identity, queueLabel, headerActions);

  // Claude-style connect banner: when no model is ready, the transcript top
  // explains the assistant works with the open codebase and offers Connect.
  const connectBanner = document.createElement("div");
  connectBanner.className = "chat-connect-banner";
  connectBanner.hidden = true;
  const connectBannerText = document.createElement("span");
  connectBannerText.textContent = "ADCode works directly with your codebase";
  const connectBannerButton = document.createElement("button");
  connectBannerButton.type = "button";
  connectBannerButton.className = "chat-send";
  connectBannerButton.textContent = "Connect";
  connectBannerButton.addEventListener("click", () => deps.openConnect());
  const connectBannerDismiss = document.createElement("button");
  connectBannerDismiss.type = "button";
  connectBannerDismiss.className = "ghost-button";
  connectBannerDismiss.append(createIcon(ICON.close));
  connectBannerDismiss.setAttribute("aria-label", "Dismiss connect suggestion");
  connectBannerDismiss.addEventListener("click", () => {
    connectBanner.hidden = true;
    try {
      localStorage.setItem("adcode.chat.connectBannerDismissed", "1");
    } catch {
      // Dismissal memory is optional.
    }
  });
  connectBanner.append(connectBannerText, connectBannerButton, connectBannerDismiss);

  /*
   * Per-folder scope: chats and tasks belong to the open folder, never merged. The folder and
   * its branch show under the message box (workspaceChips.ts), where they also switch.
   */
  let currentFolderRoot: string | null = deps.currentFolder?.() ?? null;
  let workspaceChips: WorkspaceChips | null = null;
  function paintFolderBanner(): void {
    workspaceChips?.refresh();
  }

  /* ── Transcript ───────────────────────────────────────────────────────── */

  const transcript = document.createElement("div");
  // Every agent's ongoing work lives in the transcript, beside the turn that started it.
  let liveCard: HTMLElement | null = null;
  const live = createChatLiveRoom({
    onChatResize: () => scrollToEnd(),
    onActivity: (element, newRun) => {
      liveCard = element;
      if (newRun || element.parentElement !== transcript) {
        transcript.append(element);
        scrollToEnd();
      }
    },
    stopChat: () => stopTurn(),
    runCommand: (command, arg) => deps.runCommand?.(command, arg),
  });
  /*
   * While agents are still working, their card follows the conversation. Reported: it stayed
   * mounted where the run began, so a later "continue" and the assistant's whole reply piled
   * up underneath and the working agents sat out of sight above them. Anything the chat now
   * adds below a working card moves the card back to the end - just above the "working"
   * indicator, which `scrollToEnd` keeps last - and a finished run stays where it happened.
   */
  new MutationObserver(() => {
    const card = liveCard;
    if (card === null || card.parentElement !== transcript || live.room.stats().working === 0) return;
    const tail = !working.hidden && working.parentElement === transcript ? working : null;
    const inPlace = tail === null ? transcript.lastElementChild === card : card.nextElementSibling === tail && transcript.lastElementChild === tail;
    if (inPlace) return;
    transcript.insertBefore(card, tail);
    scrollToEnd();
  }).observe(transcript, { childList: true });
  const chatPreview = createChatPreview(transcript);
  const previewCalls = new Set<string>();
  /*
   * One plan card and one "what the assistant saw" card per turn, updated in place: a plan is
   * re-sent after every step and a page may be checked five times, and five cards each would
   * bury the answer.
   */
  let planCard: PlanCard | null = null;
  let viewCard: AgentViewCard | null = null;
  /*
   * The assistant's questions, waiting to be answered. Kept per question and not per card
   * slot: a chat that is not on screen keeps its card until it is opened, and every window
   * is told when an answer lands so the other copies turn into the same record.
   */
  const questionCards = new Map<string, { readonly view: AiQuestionView; readonly card: ReturnType<typeof createQuestionCard> }>();
  const questionWaiting = new Set<string>();
  function openPageInChat(url: string): void {
    void window.adcode.preview.status().then((status) => chatPreview.show(status, url), () => undefined);
    deps.showPreviewPage?.(url);
  }
  transcript.className = "chat-transcript";
  transcript.setAttribute("aria-live", "polite");
  transcript.setAttribute("role", "log");
  transcript.setAttribute("aria-label", "Conversation");

  /*
   * A day-long chat stays fast (`transcriptWindow.ts`): a reopened conversation draws its newest
   * messages first, and a live one sets its oldest finished elements aside once it is long.
   * Nothing is lost: "Show earlier messages" brings them back.
   */
  const transcriptWindow = createTranscriptWindow(transcript, {
    protect: (node) => {
      if (!(node instanceof HTMLElement)) return false;
      if (node === working || node === liveCard || node === streamingBubble) return true;
      if (node.contains(document.activeElement)) return true;
      for (const entry of questionCards.values()) if (entry.card.element === node) return true;
      return false;
    },
    atBottom: () => stickToBottom,
    // History the window no longer holds opens as one document (fullConversation.ts).
    openAll: () => { if (activeSessionId !== null) void readWholeConversation(activeSessionId); },
    bar: (actions) => {
      const element = document.createElement("div");
      element.className = "chat-earlier";
      const more = document.createElement("button");
      more.type = "button";
      more.className = "ghost-button chat-earlier-button";
      more.textContent = "Show earlier messages";
      more.addEventListener("click", () => actions.show());
      const count = document.createElement("span");
      count.className = "chat-earlier-count";
      const all = document.createElement("button");
      all.type = "button";
      all.className = "ghost-button chat-earlier-all";
      all.textContent = "Open the whole conversation";
      all.title = "Every message as one document you can search, copy or save";
      all.addEventListener("click", () => actions.openAll());
      element.append(more, count, all);
      return {
        element,
        paint: (state) => {
          more.hidden = !state.canShowMore;
          count.hidden = !state.canShowMore;
          count.textContent = `${state.more.toLocaleString()} more above`;
          more.setAttribute("aria-label", `Show earlier messages, ${state.more.toLocaleString()} more above`);
          all.hidden = !state.beyond;
        },
      };
    },
  });

  /** Every message of a saved conversation, as one searchable document. */
  async function readWholeConversation(id: string, query?: string): Promise<void> {
    const session = (await chatSessions().catch(() => [])).find((one) => one.id === id);
    if (session === undefined) {
      complain("This conversation could not be read. Send a message first, or open it from History.");
      return;
    }
    openFullConversation({ title: session.title, messages: session.messages, ...(query === undefined ? {} : { query }) });
  }

  /**
   * Ctrl+F in the chat: find in the whole conversation, not just the messages drawn on screen.
   * Selected text becomes the search, as in an editor.
   */
  function findInConversation(): void {
    if (activeSessionId === null) {
      complain("Nothing to find yet: send a message first.");
      return;
    }
    const selection = window.getSelection()?.toString().trim() ?? "";
    void readWholeConversation(activeSessionId, selection.length > 0 && selection.length <= 200 ? selection : undefined);
  }

  // Stick-to-bottom: the transcript follows the tail only while the user is
  // already near the bottom. Scrolling up pins the view and reveals the
  // floating "Jump to latest" button instead of yanking the user back down
  // on every streamed token.
  let stickToBottom = true;
  let pendingUnread = 0;
  let scrollButton: HTMLButtonElement | null = null;
  let scrollButtonLabel: HTMLElement | null = null;
  // Scrolling happens at most once a frame: see scrollToEnd.
  let scrollPlan: { force: boolean; landing: boolean } | null = null;
  let scrollFrame: number | null = null;
  let scrollButtonFrame: number | null = null;

  /** The Jump to latest pill, re-measured once on the next frame however often it is asked. */
  function scheduleScrollButton(): void {
    if (scrollButtonFrame !== null || scrollFrame !== null) return;
    scrollButtonFrame = requestAnimationFrame(() => {
      scrollButtonFrame = null;
      updateScrollButton();
    });
  }

  function isNearBottom(): boolean {
    try {
      const distance = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight;
      return distance < 80;
    } catch {
      return true;
    }
  }

  function updateScrollButton(): void {
    if (scrollButton === null) return;
    const near = isNearBottom();
    stickToBottom = near;
    if (near) pendingUnread = 0;
    const hasContent = transcript.childElementCount > 0;
    scrollButton.hidden = near || !hasContent;
    // A fixed offset put the pill on top of the composer's text whenever the composer was
    // taller than 86px - which, with its toolbar and hint row, it always is. Sit it 12px
    // above whatever height the composer has right now.
    const composerBox = scrollButton.parentElement?.querySelector<HTMLElement>(":scope > .chat-composer");
    if (!scrollButton.hidden && composerBox) {
      const below = Number.parseFloat(getComputedStyle(composerBox).marginBottom) || 0;
      // And above the sponsor strip when it shows a card, so the pill never sits on the ad.
      const strip = sponsorStrip.element.hidden ? 0 : sponsorStrip.element.offsetHeight;
      scrollButton.style.bottom = `${String(Math.round(composerBox.offsetHeight + below + strip + 12))}px`;
    }
    if (scrollButtonLabel !== null) {
      scrollButtonLabel.textContent = pendingUnread > 0 ? `Jump to latest · ${String(pendingUnread)} new` : "Jump to latest";
    }
    scrollButton.setAttribute(
      "aria-label",
      pendingUnread > 0
        ? `Scroll to latest messages, ${String(pendingUnread)} new messages`
        : "Scroll to latest messages",
    );
  }

  /* ── Composer ─────────────────────────────────────────────────────────── */

  /* -- History ---------------------------------------------------------- */

  const history = document.createElement("aside");
  history.className = "chat-history";
  history.id = "chat-history-panel";
  history.setAttribute("aria-label", "Past conversations");

  const historySearch = document.createElement("input");
  historySearch.className = "chat-history-search";
  historySearch.type = "search";
  historySearch.placeholder = "Search chats";
  historySearch.setAttribute("aria-label", "Search conversations");
  // Debounced: every keystroke used to rebuild a row for every saved conversation.
  let historySearchTimer: ReturnType<typeof setTimeout> | undefined;
  historySearch.addEventListener("input", () => {
    clearTimeout(historySearchTimer);
    historySearchTimer = setTimeout(() => { renderHistory(); void refreshOtherProjects(); }, 150);
  });
  // The search is also the quickest way to another chat: type part of its name, Enter opens the
  // first match, Down walks into the list (each row's own button, so Enter opens that one).
  historySearch.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== "ArrowDown") return;
    if (event.key === "Enter") {
      clearTimeout(historySearchTimer);
      renderHistory();
    }
    const first = historyList.querySelector<HTMLButtonElement>(".chat-history-row .chat-history-open");
    if (first === null) return;
    event.preventDefault();
    if (event.key === "Enter") first.click();
    else first.focus();
  });

  const historyList = document.createElement("div");
  historyList.className = "chat-history-list";

  // How the list is ordered, and the chats pinned to its top: both remembered per machine.
  const readStored = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
  const writeStored = (key: string, value: string): void => { try { localStorage.setItem(key, value); } catch { /* private mode: this session only */ } };
  let sortMode: ChatSortMode = parseChatSort(readStored(CHAT_SORT_KEY));
  let pins: string[] = parsePins(readStored(CHAT_PINS_KEY));
  /** The order the person dragged their chats into (chatSort.ts, "Your order"). */
  let chatOrder: string[] = parseChatOrder(readStored(CHAT_ORDER_KEY));
  /** Project groups the person folded in History, by folder key. */
  let collapsedProjects: Set<string> = parseCollapsedProjects(readStored(CHAT_COLLAPSED_PROJECTS_KEY));
  /** The Pinned section folds like a project; no folder path can be this. */
  const PINNED_SECTION_KEY = "\u0000pinned";
  let projectGroupIds = 0;
  /** The other folders' chats, asked for again when the search changes or they are old. */
  let otherProjects: readonly ProjectChatsView[] = [];
  /** The search the list above answers. */
  let otherProjectsQuery = "";
  let otherProjectsFor = "";
  let otherProjectsAt = 0;
  const historySort = document.createElement("select");
  historySort.className = "chat-history-sort";
  historySort.title = "Sort conversations - or drag a chat to put them in your own order";
  historySort.setAttribute("aria-label", "Sort conversations");
  for (const mode of CHAT_SORT_MODES) historySort.append(new Option(mode.label, mode.id, false, mode.id === sortMode));
  historySort.addEventListener("change", () => {
    sortMode = parseChatSort(historySort.value);
    writeStored(CHAT_SORT_KEY, sortMode);
    renderHistory();
  });
  const historyTools = document.createElement("div");
  historyTools.className = "chat-history-tools";
  historyTools.append(historySearch, historySort);
  enhanceSelect(historySort, { search: false, minWidth: 170 });
  function setPinned(id: string): void {
    pins = togglePin(pins, id);
    writeStored(CHAT_PINS_KEY, JSON.stringify(pins));
    renderHistory();
  }

  /*
   * Drag a chat to a new place (asked for 1 December 2026). A chat moves inside the list it is
   * drawn in - Pinned, or its folder's group - and the first move switches the sort to "Your
   * order", so what you see after the drop is what you made. Alt+Up / Alt+Down and the row's
   * menu do the same from the keyboard.
   */
  const movableIn = (scope: Element): HTMLElement[] =>
    [...scope.querySelectorAll<HTMLElement>(":scope > .chat-history-tree > .chat-history-row[data-movable], :scope > .chat-history-row[data-movable]")];
  const scopeOf = (row: Element): HTMLElement | null => row.closest<HTMLElement>(".chat-pinned-body, .chat-project-body");
  function rememberMove(scope: HTMLElement, next: (visible: string[]) => string[]): void {
    const visible = movableIn(scope).map((one) => one.dataset["sessionId"] ?? "");
    if (scope.classList.contains("chat-pinned-body")) {
      pins = next(visible).filter((id) => pins.includes(id));
      writeStored(CHAT_PINS_KEY, JSON.stringify(pins));
      renderHistory();
      return;
    }
    chatOrder = next(visible);
    writeStored(CHAT_ORDER_KEY, JSON.stringify(chatOrder));
    if (sortMode === "custom") { renderHistory(); return; }
    // The select's own change handler stores the choice and redraws the list.
    historySort.value = "custom";
    historySort.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function nudgeRow(row: HTMLElement, step: -1 | 1): void {
    const scope = scopeOf(row);
    const id = row.dataset["sessionId"];
    if (scope === null || id === undefined) return;
    const pinnedScope = scope.classList.contains("chat-pinned-body");
    rememberMove(scope, (visible) => pinnedScope ? nudgeChat(visible, [], id, step) : nudgeChat(visible, chatOrder, id, step));
    historyList.querySelector<HTMLElement>(`.chat-history-row[data-session-id="${CSS.escape(id)}"] .chat-history-open`)?.focus();
  }
  let draggedRow: HTMLElement | null = null;
  const clearDropMarks = (): void => { for (const one of historyList.querySelectorAll<HTMLElement>("[data-drop]")) delete one.dataset["drop"]; };
  const dropTarget = (event: DragEvent): { row: HTMLElement; where: "before" | "after" } | null => {
    if (draggedRow === null || !(event.target instanceof Element)) return null;
    // A fork row stands for its parent: dropping on it drops beside the whole branch.
    const hit = event.target.closest<HTMLElement>(".chat-history-row");
    const row = hit?.dataset["movable"] === "true" ? hit : hit?.closest(".chat-history-tree")?.querySelector<HTMLElement>(":scope > .chat-history-row[data-movable]") ?? null;
    if (row === null || row === draggedRow || scopeOf(row) !== scopeOf(draggedRow)) return null;
    const box = row.getBoundingClientRect();
    return { row, where: event.clientY < box.top + box.height / 2 ? "before" : "after" };
  };
  historyList.addEventListener("dragstart", (event) => {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>(".chat-history-row[data-movable]") : null;
    if (row === null || event.dataTransfer === null) return;
    draggedRow = row;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", row.querySelector(".chat-history-open")?.textContent ?? "");
    document.querySelectorAll(".chat-hover-preview").forEach((preview) => preview.remove());
    requestAnimationFrame(() => { row.dataset["dragging"] = "true"; historyList.dataset["dragging"] = "true"; });
  });
  historyList.addEventListener("dragover", (event) => {
    const target = dropTarget(event);
    clearDropMarks();
    if (target === null) return;
    event.preventDefault();
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "move";
    target.row.dataset["drop"] = target.where;
  });
  historyList.addEventListener("drop", (event) => {
    const target = dropTarget(event);
    const moved = draggedRow?.dataset["sessionId"];
    const onto = target?.row.dataset["sessionId"];
    clearDropMarks();
    if (target === null || moved === undefined || onto === undefined) return;
    event.preventDefault();
    const scope = scopeOf(target.row);
    if (scope === null) return;
    const pinnedScope = scope.classList.contains("chat-pinned-body");
    rememberMove(scope, (visible) => pinnedScope ? movePin(visible, moved, onto, target.where) : moveChat(visible, chatOrder, moved, onto, target.where));
  });
  historyList.addEventListener("dragend", () => {
    clearDropMarks();
    if (draggedRow !== null) delete draggedRow.dataset["dragging"];
    delete historyList.dataset["dragging"];
    draggedRow = null;
  });
  // Up and Down walk the rows; Up from the first goes back to search.
  historyList.addEventListener("keydown", (event) => {
    if ((event.key !== "ArrowDown" && event.key !== "ArrowUp") || event.altKey || !(event.target instanceof HTMLElement) || !event.target.classList.contains("chat-history-open")) return;
    const all = [...historyList.querySelectorAll<HTMLButtonElement>(".chat-history-open")].filter((one) => one.getClientRects().length > 0);
    const at = all.indexOf(event.target as HTMLButtonElement);
    event.preventDefault();
    if (event.key === "ArrowUp" && at <= 0) { historySearch.focus(); return; }
    all[Math.min(all.length - 1, at + (event.key === "ArrowDown" ? 1 : -1))]?.focus();
  });
  historyList.addEventListener("keydown", (event) => {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown") || !(event.target instanceof Element)) return;
    const row = event.target.closest<HTMLElement>(".chat-history-row[data-movable]");
    if (row === null) return;
    event.preventDefault();
    nudgeRow(row, event.key === "ArrowUp" ? -1 : 1);
  });
  // The whole row opens its chat, not only the words: a click on its padding, its age or its
  // status mark used to do nothing, which is a lot of a narrow row.
  historyList.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || event.target.closest("button, a, input")) return;
    event.target.closest(".chat-history-row")?.querySelector<HTMLButtonElement>(".chat-history-open")?.click();
  });

  const clearAll = document.createElement("button");
  clearAll.type = "button";
  clearAll.className = "chat-history-clear";
  clearAll.textContent = "Clear all";
  clearAll.title = "Delete every saved conversation for this project";
  clearAll.addEventListener("click", async () => {
    // The one destructive control here that did not ask first, and it removes every chat at once.
    const count = saved.length;
    const sure = await askThemed({
      title: `Delete all ${count} conversation${count === 1 ? "" : "s"} for this project?`,
      body: "They are removed from this machine. This cannot be undone.",
      confirmLabel: "Delete all",
      danger: true,
    });
    if (!sure) return;
    void window.adcode.chat.clear().then((sessions) => {
      saved = sessions;
      renderHistory();
    });
  });

  const historyHeading = document.createElement("h2");
  historyHeading.className = "chat-section-heading";
  historyHeading.textContent = "Chats and tasks";
  history.append(historyHeading, historyTools, historyList, clearAll);

  let saved: readonly ChatSessionView[] = [];
  let activeSessionId: string | null = null;
  /** Parent chats whose fork list is folded away in History. */
  const collapsedForks = new Set<string>();

  /*
   * Chats working at once. A turn belongs to its conversation, not to this window: it goes on
   * when another chat is opened, and the main process keeps it going (see main/chatRuns.ts).
   * Here is only what the window needs to show for it - which chats are working, which
   * finished while another was on screen, and the follow-ups waiting for each.
   */
  let runningChats = new Map<string, AiRunView>();
  /** Finished while another chat was on screen, and how: marked in History until opened. */
  const finishedUnseen = new Map<string, "finished" | "stopped" | "failed">();
  /** How each run ended, said just before the run list drops it. */
  const runEndings = new Map<string, "finished" | "stopped" | "failed">();
  /** Follow-ups typed in a chat that was then left while it worked: they go when it finishes. */
  const parkedFollowUps = new Map<string, QueuedMessage<PendingAttachment>[]>();
  /** Set while a working chat's turn so far is fetched: its live events are already in it. */
  let replayingFor: string | null = null;
  /** This window sent from a new conversation, and is waiting to learn which one it became. */
  let awaitingNewChat = false;
  /**
   * Chats this window navigated away from. A run list sent just before the main process heard
   * "+ New" can still mark the chat being left as shown; it must not become the new chat.
   */
  const leftChats = new Set<string>();

  /** Whether an agent event is for the chat on screen. A new chat learns its id here. */
  function eventIsShown(eventSession: string | null): boolean {
    if (eventSession === null || eventSession === activeSessionId) return true;
    if (activeSessionId !== null || leftChats.has(eventSession)) return false;
    // A new conversation has no id until its first send: the run the main process shows is
    // this one (whichever window sent it). An event for no running chat is a refused send -
    // this window's own, if it is waiting for one.
    const run = runningChats.get(eventSession);
    if (run === undefined ? !awaitingNewChat : !run.shown) return false;
    activeSessionId = eventSession;
    awaitingNewChat = false;
    return true;
  }

  function applyRuns(list: readonly AiRunView[]): void {
    const next = new Map(list.map((run) => [run.sessionId, run] as const));
    let anyEnded = false;
    for (const id of runningChats.keys()) {
      if (next.has(id)) continue;
      anyEnded = true;
      if (id !== activeSessionId) finishedUnseen.set(id, runEndings.get(id) ?? "finished");
      runEndings.delete(id);
      sendParkedFollowUp(id);
    }
    // A chat that started, or one saved for the first time as it starts: it belongs in History.
    const anyNew = [...next.keys()].some((id) => !saved.some((one) => one.id === id));
    runningChats = next;
    if (activeSessionId === null) {
      const shown = list.find((run) => run.shown && !leftChats.has(run.sessionId));
      if (shown !== undefined) {
        activeSessionId = shown.sessionId;
        awaitingNewChat = false;
      }
    }
    if (anyEnded) noteFinishedWhileHidden();
    if (anyEnded || anyNew) void refreshHistory();
    else paintWorkingStatus();
    // A working chat in another folder that the cached list of other folders' chats has not
    // seen yet (it started after the last look): ask again now, so its row - and spinner - exist.
    const unseenElsewhere = [...next.keys()].some((id) => !saved.some((one) => one.id === id) && !otherProjects.some((project) => project.chats.some((one) => one.id === id)));
    if (unseenElsewhere) void refreshOtherProjects(true);
  }

  /** A chat left while it worked: the follow-ups typed there go with it, not to the next chat. */
  function leaveShownChat(): void {
    holdGoal("you opened another chat");
    if (activeSessionId !== null && runningChats.has(activeSessionId) && followUps.items().length > 0) {
      parkedFollowUps.set(activeSessionId, [...followUps.items()]);
    }
    followUps.clear();
    if (activeSessionId !== null) leftChats.add(activeSessionId);
    awaitingNewChat = false;
    turnActive = false;
    replayingFor = null;
    if (sendButton.dataset["mode"] === "stop") setSendMode("send");
  }

  function sendParkedFollowUp(id: string): void {
    const parked = parkedFollowUps.get(id);
    if (parked === undefined || parked.length === 0) return;
    const [first, ...rest] = parked;
    if (rest.length > 0) parkedFollowUps.set(id, rest);
    else parkedFollowUps.delete(id);
    if (first === undefined) return;
    const payload: AiAttachmentView[] = first.attachments.map((one) => ({ name: one.name, kind: one.kind, mediaType: one.mediaType, data: one.data }));
    void window.adcode.ai.send(first.text.trim(), payload.length === 0 ? undefined : payload, null, id).catch(() => undefined);
  }

  /** A chat finished while this window was hidden: the tab or window title says so until it is seen. */
  let titleBeforeMark: string | null = null;
  function noteFinishedWhileHidden(): void {
    if (!document.hidden || titleBeforeMark !== null) return;
    titleBeforeMark = document.title;
    document.title = `● ${titleBeforeMark}`;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || titleBeforeMark === null) return;
    document.title = titleBeforeMark;
    titleBeforeMark = null;
  });
  const historyMenu = createContextMenu(document.body);
  let historyMenuTrigger: HTMLButtonElement | null = null;
  attachContextMenuDismissal(historyMenu, () => historyMenuTrigger?.focus());

  function renderLineage(session: ChatSessionView | null): void {
    lineageParentId = session?.parentId ?? null;
    if (lineageParentId === null) {
      lineage.hidden = true;
      lineage.textContent = "";
      return;
    }
    const parent = saved.find((one) => one.id === lineageParentId);
    lineage.textContent = `Fork of ${parent?.title ?? "another chat"}`;
    lineage.hidden = false;
  }

  /**
   * Every saved chat is the person's own. (Chats that mirrored a team's server-held chat before
   * Team moved to GitHub on 2 December 2026 are ordinary chats now, kept with their history.)
   */
  function soloChats(list: readonly ChatSessionView[]): ChatSessionView[] {
    return [...list];
  }

  async function refreshHistory(): Promise<void> {
    saved = soloChats(await chatSessions());
    const current = await window.adcode.chat.current().catch(() => null);
    activeSessionId = current?.id ?? null;
    usagePopover.refresh();
    conversationTitle.textContent = current === null || messageCount(current) === 0
      ? "New conversation"
      : current.title;
    renderLineage(current);
    renderHistory();
    paintFolderBanner();
    void refreshOtherProjects();
    takeChatHandoff();
  }

  /** Copy the conversation into a new visible chat and open it, leaving the original here. */
  async function forkChat(id: string): Promise<void> {
    const child = await window.adcode.chat.fork(id).catch(() => null);
    if (child === null) {
      complain("This conversation cannot be forked. A fork cannot start another fork, and a chat keeps up to six.");
      return;
    }
    saved = soloChats(await chatSessions());
    // A new fork should not arrive inside a branch the person had folded away.
    collapsedForks.delete(id);
    renderHistory();
    await resume(child.id);
    complain("Forked into a new conversation. Both stay in History.");
  }

  function toggleHistory(): void {
    if (externalHistory) { deps.revealHistory?.(); historySearch.focus(); return; }
    historyOpen = !historyOpen;
    applyDisclosures();
    if (historyOpen) void refreshHistory();
  }

  interface HistoryRowTree {
    /** How many forks hang under this row; zero means no disclosure control. */
    readonly forkCount?: number;
    readonly forksId?: string;
    readonly forksOpen?: boolean;
    readonly onToggleForks?: (open: boolean) => void;
  }

  function renderHistoryRow(session: ChatSessionView, tree: HistoryRowTree = {}): HTMLElement {
    const row = document.createElement("div");
    row.className = "chat-history-row";
    if (session.id === activeSessionId) row.dataset["active"] = "true";
    row.dataset["sessionId"] = session.id;
    const isFork = session.parentId !== undefined;
    if (isFork) row.dataset["fork"] = "true";
    const pinned = pins.includes(session.id);
    if (pinned) row.dataset["pinned"] = "true";
    // A pinned chat carries Claude Code's </> mark; a fork under it does not.
    if (pinned && !isFork) {
      const mark = document.createElement("span");
      mark.className = "chat-history-kind";
      mark.setAttribute("aria-hidden", "true");
      mark.append(createIcon(ICON.code));
      row.append(mark);
    }

    // Status icon: spinner while this chat works, branch for a fork, dot for idle. A
    // renamed conversation is not a fork - the title belongs to the person, but the
    // conversation still started here.
    const status = document.createElement("span");
    status.className = "chat-history-status";
    status.setAttribute("aria-hidden", "true");
    const isWorking = runningChats.has(session.id) || (session.id === activeSessionId && card.dataset["working"] === "true");
    const ending = isWorking ? undefined : finishedUnseen.get(session.id);
    const kind = isWorking ? "working" : ending === "finished" ? "finished" : ending !== undefined ? "attention" : isFork ? "forked" : "idle";
    status.dataset["status"] = kind;
    status.title = isWorking ? "Working" : ending === "finished" ? "Finished - not opened yet" : ending !== undefined ? "Stopped before finishing - open it to see why" : isFork ? "Fork chat" : "Idle";
    row.append(status);

    const openIt = document.createElement("button");
    openIt.type = "button";
    openIt.className = "chat-history-open";
    openIt.textContent = session.title;
    openIt.title = session.title;
    openIt.setAttribute("aria-current", session.id === activeSessionId ? "true" : "false");
    openIt.addEventListener("click", () => void resume(session.id));

    const options = document.createElement("button");
    options.type = "button";
    options.className = "chat-history-options";
    options.append(createIcon(ICON.more));
    // Named for screen readers only: a native tooltip here stacked on top of the row's own.
    options.setAttribute("aria-label", `Options for ${session.title}`);
    options.setAttribute("aria-haspopup", "menu");
    options.setAttribute("aria-expanded", "false");
    options.addEventListener("click", () => {
      historyMenuTrigger = options;
      options.setAttribute("aria-expanded", "true");
      // Under the button, starting at its left edge - the way a row's menu opens - rather
      // than hanging off its right corner over the conversation.
      const rect = options.getBoundingClientRect();
      historyMenu.open(rect.left, rect.bottom + 4, [
        { label: "Open", run: () => void resume(session.id) },
        { label: pinned ? "Unpin" : "Pin to top", run: () => setPinned(session.id) },
        ...(isFork ? [] : [
          { label: "Move up", accelerator: "Alt+Up", run: () => nudgeRow(row, -1) },
          { label: "Move down", accelerator: "Alt+Down", run: () => nudgeRow(row, 1) },
        ]),
        ...(session.parentId === undefined
          ? [{ label: "Fork this conversation", run: () => void forkChat(session.id) }]
          : [{ label: "Open parent conversation", run: () => void resume(session.parentId as string) }]),
        { label: "Rename conversation…", run: async () => {
          const name = await deps.askForName(session.title);
          if (name === null) return;
          saved = await window.adcode.chat.rename(session.id, name);
          if (session.id === activeSessionId) conversationTitle.textContent = name;
          renderHistory();
        } },
        { label: "Read the whole conversation", run: () => openFullConversation({ title: session.title, messages: session.messages }) },
        { label: "Copy as Markdown", run: async () => {
          const lines = [`# ${session.title}`, ...session.messages.map((message) => `## ${message.role === "user" ? "You" : appearance.name}\n${message.text}`)];
          const ok = await copyText(lines.join("\n\n")).then(() => true, () => false);
          // Said on the row itself, briefly, rather than as a note in the conversation.
          openIt.textContent = ok ? "Copied as Markdown" : "Could not copy";
          window.setTimeout(() => { openIt.textContent = session.title; }, 1400);
        } },
        { kind: "separator" },
        { label: "Delete conversation…", danger: true, run: async () => {
          const sure = await askThemed({
            title: `Delete "${session.title}"?`,
            body: "The conversation is removed from this machine. This cannot be undone.",
            confirmLabel: "Delete",
            danger: true,
          });
          if (!sure) return;
          saved = await window.adcode.chat.remove(session.id);
          if (session.id === activeSessionId) {
            activeSessionId = null;
            conversationTitle.textContent = "New conversation";
            renderLineage(null);
          }
          renderHistory();
        } },
      ], () => options.setAttribute("aria-expanded", "false"));
    });

    let previewTimer: number | undefined, hoverPreview: HTMLElement | null = null;
    const hidePreview = () => { clearTimeout(previewTimer); hoverPreview?.remove(); hoverPreview = null; openIt.removeAttribute("aria-describedby"); };
    const showPreview = (pointer: boolean) => {
      hidePreview();
      const show = () => {
        if (!row.isConnected) return;
        hoverPreview = document.createElement("aside"); hoverPreview.className = "chat-hover-preview";
        hoverPreview.id = `history-preview-${session.id}`; openIt.setAttribute("aria-describedby", hoverPreview.id);
        hoverPreview.dataset["pointer"] = String(pointer); hoverPreview.setAttribute("role", "tooltip");
        const title = document.createElement("strong"); title.textContent = session.title;
        const detail = document.createElement("p"); detail.textContent = new Date(session.updatedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " · " + session.messages.length + " messages";
        hoverPreview.append(title, detail); document.body.append(hoverPreview);
        const rect = row.getBoundingClientRect();
        hoverPreview.style.left = Math.max(12, Math.min(window.innerWidth - hoverPreview.offsetWidth - 12, rect.right + 12)) + "px";
        hoverPreview.style.top = Math.max(12, Math.min(window.innerHeight - hoverPreview.offsetHeight - 12, rect.top)) + "px";
      };
      if (pointer) previewTimer = window.setTimeout(show, 350); else show();
    };
    // The pointer gets the row's own tooltip (its full name) and its age at the right edge; the
    // summary card is for keyboard focus, where nothing else says when the chat last moved. Both
    // at once - a card and a tooltip over it - was what hovering a row used to show.
    row.addEventListener("pointerdown", hidePreview);
    row.addEventListener("pointerleave", hidePreview); row.addEventListener("focusin", () => showPreview(false));
    row.addEventListener("focusout", hidePreview); row.addEventListener("click", hidePreview);
    row.addEventListener("keydown", event => { if (event.key === "Escape") hidePreview(); });
    // How long ago it moved, where the menu appears on hover (the way T3 Code and Codex end a row).
    const age = document.createElement("span");
    age.className = "chat-history-time";
    age.textContent = chatAge(session.updatedAt, Date.now());
    age.setAttribute("aria-hidden", "true");
    row.append(openIt, age, options);
    // A chat (not a fork, which travels with its parent) can be dragged to a new place.
    if (!isFork) {
      row.draggable = true;
      row.dataset["movable"] = "true";
    }

    if ((tree.forkCount ?? 0) > 0) {
      const count = tree.forkCount ?? 0;
      const label = count === 1 ? "1 fork chat" : `${String(count)} fork chats`;
      const open = tree.forksOpen !== false;
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "chat-history-toggle";
      toggle.append(createIcon(ICON.chevronDown));
      toggle.dataset["collapsed"] = open ? "false" : "true";
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", `${open ? "Hide" : "Show"} ${label}`);
      toggle.title = `${open ? "Hide" : "Show"} ${label}`;
      if (tree.forksId !== undefined) toggle.setAttribute("aria-controls", tree.forksId);
      toggle.addEventListener("click", () => {
        const next = toggle.getAttribute("aria-expanded") !== "true";
        tree.onToggleForks?.(next);
        toggle.setAttribute("aria-expanded", next ? "true" : "false");
        toggle.dataset["collapsed"] = next ? "false" : "true";
        const nextLabel = `${next ? "Hide" : "Show"} ${label}`;
        toggle.setAttribute("aria-label", nextLabel);
        toggle.title = nextLabel;
      });
      row.append(toggle);
    }
    return row;
  }

  /** A root chat and its forks, drawn as one branch of the History tree. */
  function renderHistoryTree(root: ChatSessionView, forks: readonly ChatSessionView[]): HTMLElement {
    const tree = document.createElement("div");
    tree.className = "chat-history-tree";
    const open = !collapsedForks.has(root.id);
    let group: HTMLElement | null = null;
    if (forks.length > 0) {
      group = document.createElement("div");
      group.className = "chat-history-forks";
      group.id = `chat-history-forks-${root.id}`;
      group.hidden = !open;
      tree.dataset["forks"] = "true";
    }
    const row = renderHistoryRow(root, {
      forkCount: forks.length,
      ...(group === null ? {} : { forksId: group.id }),
      forksOpen: open,
      onToggleForks: (next) => {
        if (group === null) return;
        group.hidden = !next;
        if (next) collapsedForks.delete(root.id);
        else collapsedForks.add(root.id);
      },
    });
    tree.append(row);
    if (group !== null) {
      for (const fork of forks) group.append(renderHistoryRow(fork));
      tree.append(group);
    }
    return tree;
  }

  function renderHistory(): void {
    document.querySelectorAll(".chat-hover-preview").forEach(preview => preview.remove());
    const needle = historySearch.value.trim().toLowerCase();
    historyList.replaceChildren();

    const shown = saved.filter((session) => {
      if (needle.length === 0) return true;
      if (session.title.toLowerCase().includes(needle)) return true;
      // Searching inside the conversation, because people remember a phrase from the
      // middle of one rather than whatever its first line happened to be.
      return session.messages.some((message) => message.text.toLowerCase().includes(needle));
    });

    // Other folders' chats come from main already searched; while a new search is still on its
    // way, the titles narrow them so a stale list never reads as matches.
    const elsewhereFresh = otherProjectsQuery === needle;
    const elsewhere = otherProjects
      .map((project) => ({ root: project.root, chats: project.chats.filter((one) => elsewhereFresh || needle.length === 0 || one.title.toLowerCase().includes(needle)) }))
      .filter((project) => project.chats.length > 0);

    if (shown.length === 0 && elsewhere.length === 0) {
      const empty = document.createElement("p");
      empty.className = "chat-history-empty";
      empty.textContent =
        saved.length === 0
          ? `No chats yet. Start one below - it stays ${isWebSurface() ? "in this browser" : "on this machine"}, per project.`
          : "Nothing matches that.";
      historyList.append(empty);
      // Somebody who used another AI tool yesterday has conversations there. Offer the
      // door where they are already looking for their history, not only in the palette.
      if (saved.length === 0 && deps.moveIn !== undefined) {
        const bring = document.createElement("button");
        bring.type = "button";
        bring.className = "chat-history-import";
        bring.textContent = "Import from other apps";
        bring.title = "Bring conversations and accounts from Claude Code, Codex, OpenCode and other tools";
        bring.addEventListener("click", () => deps.moveIn?.());
        historyList.append(bring);
      }
      return;
    }

    const { roots, children, activity } = groupChatForks(shown);
    const searching = needle.length > 0;

    // Pinned chats keep their own section at the top, as before; searching shows every match
    // in its folder's group instead, so a pin never hides where a chat lives.
    const sortable: HistoryEntry[] = roots.map((root) => ({ id: root.id, title: root.title, createdAt: root.createdAt, updatedAt: root.updatedAt, messageCount: root.messages.length, view: root }));
    const { pinned, rest } = searching ? { pinned: [] as HistoryEntry[], rest: sortable } : splitPinned(sortable, pins);
    if (pinned.length > 0) {
      // "Pinned ⌄", folding like a project, the way Claude Code's sidebar starts (2026-11-30).
      const section = document.createElement("section");
      section.className = "chat-pinned-group";
      const open = groupExpanded(collapsedProjects, PINNED_SECTION_KEY, false);
      section.dataset["collapsed"] = String(!open);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "chat-history-group chat-pinned-toggle";
      toggle.setAttribute("aria-expanded", String(open));
      const label = document.createElement("span");
      label.textContent = "Pinned";
      const chevron = createIcon(ICON.chevronDown);
      chevron.classList.add("chat-project-chevron");
      toggle.append(label, chevron);
      const body = document.createElement("div");
      body.className = "chat-pinned-body";
      body.hidden = !open;
      toggle.addEventListener("click", () => {
        collapsedProjects = new Set(toggleCollapsedProject(collapsedProjects, PINNED_SECTION_KEY));
        writeStored(CHAT_COLLAPSED_PROJECTS_KEY, JSON.stringify([...collapsedProjects]));
        const next = toggle.getAttribute("aria-expanded") !== "true";
        toggle.setAttribute("aria-expanded", String(next));
        section.dataset["collapsed"] = String(!next);
        body.hidden = !next;
      });
      for (const entry of pinned) body.append(renderHistoryTree(entry.view as ChatSessionView, children.get(entry.id) ?? []));
      section.append(toggle, body);
      historyList.append(section);
    }

    const forksElsewhere = new Map<string, number>();
    for (const project of elsewhere) for (const one of project.chats) if (one.parentId !== undefined) forksElsewhere.set(one.parentId, (forksElsewhere.get(one.parentId) ?? 0) + 1);
    const groups = groupChatsByProject<HistoryEntry>(
      [
        { root: currentFolderRoot, chats: rest },
        ...elsewhere.map((project) => ({ root: project.root, chats: project.chats.map((one): HistoryEntry => ({ ...one, root: project.root })) })),
      ],
      currentFolderRoot,
      { mode: sortMode, activity, order: chatOrder, recentOrder: elsewhere.flatMap((project) => project.root === null ? [] : [project.root]) },
    );
    const names = distinctGroupNames(groups);
    for (const group of groups) {
      if (searching && group.chats.length === 0) continue;
      const count = group.chats.reduce((sum, entry) => sum + 1 + (entry.view !== undefined ? children.get(entry.id)?.length ?? 0 : forksElsewhere.get(entry.id) ?? 0), 0);
      historyList.append(renderProjectGroup(group, names.get(group.key) ?? group.name, count, searching, (body) => {
        for (const entry of group.chats) {
          body.append(entry.view !== undefined ? renderHistoryTree(entry.view, children.get(entry.id) ?? []) : renderElsewhereRow(entry, group.root));
        }
      }));
    }
    paintGroupMarks();
  }

  /* -- History, grouped by project (chatProjectGroups.ts) ------------------ */

  /** A History row's data: this folder's chats carry their view, another folder's only a summary. */
  interface HistoryEntry {
    readonly id: string;
    readonly title: string;
    readonly createdAt: number;
    readonly updatedAt: number;
    readonly messageCount: number;
    readonly parentId?: string | undefined;
    readonly view?: ChatSessionView;
    readonly root?: string | null;
  }

  /** One folder's header - fold, count, what is happening inside, New chat - and its chats. */
  function renderProjectGroup(group: ChatProjectGroup<HistoryEntry>, name: string, count: number, searching: boolean, fill: (body: HTMLElement) => void): HTMLElement {
    const section = document.createElement("section");
    section.className = "chat-project-group";
    section.dataset["projectKey"] = group.key;
    section.dataset["current"] = String(group.current);
    const expanded = groupExpanded(collapsedProjects, group.key, searching);
    section.dataset["collapsed"] = String(!expanded);
    const bodyId = `chat-project-${String(++projectGroupIds)}`;

    const head = document.createElement("div");
    head.className = "chat-project-head";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "chat-project-toggle";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-controls", bodyId);
    // The full path on hover; the folder's name is what the row says.
    toggle.title = group.root ?? "Chats started with no project folder open";
    const chevron = createIcon(ICON.chevronDown);
    chevron.classList.add("chat-project-chevron");
    const label = document.createElement("span");
    label.className = "chat-project-name";
    label.textContent = name;
    const mark = document.createElement("span");
    mark.className = "chat-history-status chat-project-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.hidden = true;
    const tally = document.createElement("span");
    tally.className = "chat-project-count";
    tally.textContent = String(count);
    toggle.setAttribute("aria-label", `${name}${group.current ? ", this project" : ""}, ${countLabel(count)}`);
    toggle.dataset["label"] = toggle.getAttribute("aria-label") ?? name;
    toggle.append(chevron, label, mark, tally);

    const add = document.createElement("button");
    add.type = "button";
    add.className = "chat-project-new";
    add.append(createIcon(ICON.plus));
    const addLabel = group.current
      ? `New chat in ${name}`
      : group.root === null ? "New chat with no folder (opens a new window)" : `New chat in ${name} (opens that project)`;
    add.title = addLabel;
    add.setAttribute("aria-label", addLabel);
    add.addEventListener("click", () => openChatInProject(group.root, null));
    head.append(toggle, add);

    const body = document.createElement("div");
    body.className = "chat-project-body";
    body.id = bodyId;
    body.setAttribute("role", "group");
    body.setAttribute("aria-label", `Chats in ${name}`);
    body.hidden = !expanded;
    fill(body);
    if (group.chats.length === 0) {
      const none = document.createElement("p");
      none.className = "chat-project-empty";
      none.textContent = "No chats in this folder yet.";
      body.append(none);
    }

    toggle.addEventListener("click", () => {
      const next = toggle.getAttribute("aria-expanded") !== "true";
      // Remembered only when the person folds it, not when a search opened it for them.
      if (!searching) {
        collapsedProjects = new Set(toggleCollapsedProject(collapsedProjects, group.key));
        writeStored(CHAT_COLLAPSED_PROJECTS_KEY, JSON.stringify([...collapsedProjects]));
      }
      toggle.setAttribute("aria-expanded", String(next));
      section.dataset["collapsed"] = String(!next);
      body.hidden = !next;
    });
    section.append(head, body);
    return section;
  }

  /** Another folder's chat: opening it opens that folder's window, which opens the chat. */
  function renderElsewhereRow(entry: HistoryEntry, root: string | null): HTMLElement {
    const row = document.createElement("div");
    row.className = "chat-history-row";
    row.dataset["sessionId"] = entry.id;
    row.dataset["elsewhere"] = "true";
    if (pins.includes(entry.id)) row.dataset["pinned"] = "true";
    const status = document.createElement("span");
    status.className = "chat-history-status";
    status.setAttribute("aria-hidden", "true");
    // A chat keeps working after this window moves to another folder (main/chatRuns.ts), and the
    // run list says so for every folder. Drawn idle here, it lost its spinner - in the list, on
    // its tab and on its folder's header - the moment you started a chat in the next project.
    const isWorking = runningChats.has(entry.id);
    const ending = isWorking ? undefined : finishedUnseen.get(entry.id);
    const kind = questionWaiting.has(entry.id) ? "attention" : isWorking ? "working" : ending === "finished" ? "finished" : ending !== undefined ? "attention" : "idle";
    status.dataset["status"] = kind;
    status.title = kind === "working" ? "Working" : kind === "finished" ? "Finished - not opened yet" : kind === "attention" ? "Needs you - open it to see why" : "Idle";
    const openIt = document.createElement("button");
    openIt.type = "button";
    openIt.className = "chat-history-open";
    openIt.textContent = entry.title;
    const where = projectLabel(root);
    openIt.title = `${entry.title} - opens in ${where}`;
    openIt.setAttribute("aria-label", `${entry.title}, in ${where}. Opens that project`);
    openIt.addEventListener("click", () => openChatInProject(root, entry.id));
    const age = document.createElement("span");
    age.className = "chat-history-time";
    age.textContent = chatAge(entry.updatedAt, Date.now());
    age.setAttribute("aria-hidden", "true");
    row.append(status, openIt, age);
    if (entry.parentId === undefined) {
      row.draggable = true;
      row.dataset["movable"] = "true";
    }
    return row;
  }

  /**
   * Open chat `id` (or a new chat) in the folder `root`. Here when it is this window's folder;
   * otherwise the folder opens - its own window on the desktop, this tab on the web - and the
   * chat waits in a handoff that window reads once it shows that folder.
   */
  function openChatInProject(root: string | null, id: string | null): void {
    if (projectKey(root) === projectKey(currentFolderRoot)) {
      if (id === null) api.newConversation();
      else void resume(id);
      return;
    }
    writeStored(CHAT_HANDOFF_KEY, encodeHandoff(root, id, Date.now()));
    if (root === null) deps.runCommand?.("workspace.newWindow");
    else deps.runCommand?.("workspace.openRecentAt", root);
  }

  /*
   * The chat switcher (1 December 2026, OpenCode's "Search sessions"): one box over everything,
   * every chat in this project and the others, newest first, each with its project and age.
   * Type to narrow, Up and Down to move, Enter to open, Esc to close. Opening goes through the
   * list's own row when there is one, so the sidebar's routing (show the chat page, open another
   * project's window) is the one path a chat is opened by.
   */
  let switcherOpen: HTMLDialogElement | null = null;
  function openChatSwitcher(): void {
    if (switcherOpen !== null) { switcherOpen.querySelector("input")?.focus(); return; }
    void refreshOtherProjects();
    const dialog = document.createElement("dialog");
    dialog.className = "chat-switcher";
    dialog.setAttribute("aria-label", "Switch to another chat");
    const input = document.createElement("input");
    input.type = "search";
    input.className = "chat-switcher-input";
    input.placeholder = "Search chats";
    input.setAttribute("aria-label", "Search chats");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-expanded", "true");
    const list = document.createElement("div");
    list.className = "chat-switcher-list";
    list.id = "chat-switcher-list";
    list.setAttribute("role", "listbox");
    input.setAttribute("aria-controls", list.id);
    const hint = document.createElement("p");
    hint.className = "chat-switcher-hint";
    hint.textContent = "Enter opens · ↑↓ move · Esc closes";
    dialog.append(input, list, hint);

    interface Pick { readonly id: string; readonly title: string; readonly where: string; readonly at: number; readonly root: string | null; readonly local: boolean; readonly text: string }
    const picks = (): Pick[] => {
      const here = projectLabel(currentFolderRoot);
      const mine = saved.map((one): Pick => ({ id: one.id, title: one.title, where: here, at: one.updatedAt, root: currentFolderRoot, local: true, text: one.messages.map((message) => message.text).join("\n").toLowerCase() }));
      const others = otherProjects.flatMap((project) => project.chats.map((one): Pick => ({ id: one.id, title: one.title, where: projectLabel(project.root), at: one.updatedAt, root: project.root, local: false, text: "" })));
      return [...mine, ...others].sort((a, b) => b.at - a.at);
    };
    let shown: Pick[] = [];
    let at = 0;
    const paintSelection = (): void => {
      list.querySelectorAll<HTMLElement>(".chat-switcher-row").forEach((row, index) => {
        row.setAttribute("aria-selected", String(index === at));
        if (index === at) { input.setAttribute("aria-activedescendant", row.id); row.scrollIntoView({ block: "nearest" }); }
      });
    };
    const paint = (): void => {
      const needle = input.value.trim().toLowerCase();
      shown = picks().filter((one) => needle === "" || one.title.toLowerCase().includes(needle) || one.where.toLowerCase().includes(needle) || one.text.includes(needle)).slice(0, 60);
      at = Math.min(at, Math.max(0, shown.length - 1));
      list.replaceChildren();
      if (shown.length === 0) {
        const none = document.createElement("p");
        none.className = "chat-switcher-empty";
        none.textContent = saved.length === 0 && otherProjects.length === 0 ? "No chats yet. Start one with New chat." : "No chat matches that. Try a word from inside it.";
        list.append(none);
        return;
      }
      shown.forEach((one, index) => {
        const row = document.createElement("div");
        row.className = "chat-switcher-row";
        row.id = `chat-switcher-${String(index)}`;
        row.setAttribute("role", "option");
        if (one.id === activeSessionId) row.dataset["current"] = "true";
        const mark = document.createElement("span");
        mark.className = "chat-switcher-mark";
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = (one.where.trim()[0] ?? "·").toUpperCase();
        const title = document.createElement("span");
        title.className = "chat-switcher-title";
        title.textContent = one.title;
        const where = document.createElement("span");
        where.className = "chat-switcher-where";
        where.textContent = one.where;
        const age = document.createElement("span");
        age.className = "chat-switcher-age";
        age.textContent = one.id === activeSessionId ? "Open" : chatAge(one.at, Date.now());
        row.append(mark, title, where, age);
        row.addEventListener("pointermove", () => { if (at !== index) { at = index; paintSelection(); } });
        row.addEventListener("click", () => choose(index));
        list.append(row);
      });
      paintSelection();
    };
    const choose = (index: number): void => {
      const one = shown[index];
      if (one === undefined) return;
      dialog.close();
      const button = historyList.querySelector<HTMLButtonElement>(`.chat-history-row[data-session-id="${CSS.escape(one.id)}"] .chat-history-open`);
      if (button !== null) button.click();
      else if (one.local) void resume(one.id);
      else openChatInProject(one.root, one.id);
    };
    input.addEventListener("input", () => { at = 0; paint(); });
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (shown.length === 0) return;
        at = (at + (event.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length;
        paintSelection();
      } else if (event.key === "Enter") {
        event.preventDefault();
        choose(at);
      }
    });
    // A click on the dim backdrop (the dialog box itself, outside its content) closes it.
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => { dialog.remove(); switcherOpen = null; });
    const repaint = (): void => { if (switcherOpen === dialog) paint(); };
    window.setTimeout(repaint, 400);
    document.body.append(dialog);
    switcherOpen = dialog;
    paint();
    dialog.showModal();
    input.focus();
  }
  // Ctrl+E opens it wherever the Vibe window's frame is worn; the IDE keeps Ctrl+E for itself.
  document.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "e" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
    if (document.documentElement.dataset["frame"] !== "web") return;
    if (event.target instanceof Element && event.target.closest(".monaco-editor, .xterm")) return;
    event.preventDefault();
    openChatSwitcher();
  });

  /** Act on a handoff meant for this window's folder, once. */
  function takeChatHandoff(): void {
    const handoff = readHandoff(readStored(CHAT_HANDOFF_KEY), currentFolderRoot, Date.now());
    if (handoff === null) return;
    try { localStorage.removeItem(CHAT_HANDOFF_KEY); } catch { /* private mode: nothing was stored */ }
    if (handoff.id === null) api.newConversation();
    else void resume(handoff.id);
  }
  // A window that already shows the folder hears the handoff; a new one reads it as it loads.
  window.addEventListener("storage", (event) => { if (event.key === CHAT_HANDOFF_KEY) takeChatHandoff(); });

  /** Each header shows the most urgent marker of the chats inside it, folded or not. */
  function paintGroupMarks(): void {
    for (const section of historyList.querySelectorAll<HTMLElement>(".chat-project-group")) {
      const marks = [...section.querySelectorAll<HTMLElement>(".chat-project-body .chat-history-status")].map((icon) => (icon.dataset["status"] ?? "idle") as ChatMark);
      const summary = summarizeGroupMarks(marks);
      const mark = section.querySelector<HTMLElement>(".chat-project-mark");
      const toggle = section.querySelector<HTMLElement>(".chat-project-toggle");
      if (mark !== null) {
        mark.hidden = summary.top === null;
        if (summary.top === null) delete mark.dataset["status"];
        else mark.dataset["status"] = summary.top;
      }
      if (toggle !== null) {
        const base = toggle.dataset["label"] ?? "";
        toggle.setAttribute("aria-label", summary.label === "" ? base : `${base}, ${summary.label}`);
      }
    }
  }

  async function refreshOtherProjects(force = false): Promise<void> {
    const chat = window.adcode.chat;
    // An older host without the channel: this folder's group alone, as before.
    if (typeof chat.projectSessions !== "function") return;
    const query = historySearch.value.trim().toLowerCase();
    const key = `${projectKey(currentFolderRoot)}\n${query}`;
    if (!force && key === otherProjectsFor && Date.now() - otherProjectsAt < 30_000) return;
    otherProjectsFor = key;
    otherProjectsAt = Date.now();
    const list = await chat.projectSessions(query).catch(() => null);
    if (list === null || key !== otherProjectsFor) return;
    otherProjects = list;
    otherProjectsQuery = query;
    renderHistory();
  }

  /** True while a reopened conversation is drawn, which should appear at once. */
  let restoring = false;
  /** The resume still drawing its chat: its scrolls jump rather than glide. */
  let landingFor: number | null = null;
  let includedFeedbackRequest: string | null = null;

  /** Draw a past conversation back into the transcript. */
  let resumeGeneration = 0;
  async function resume(id: string): Promise<void> {
    // Opening a solo chat leaves Team; opening a team chat is how Team shows one.
    if (!id.startsWith("team-")) window.dispatchEvent(new Event("adcode-private-chat"));
    const generation = ++resumeGeneration;
    if (docked) api.open();
    if (id !== activeSessionId) {
      leaveShownChat();
      // What you were writing stays with the chat you wrote it in; this one shows its own draft.
      swapDraftTo(id);
    }
    // A long conversation takes a moment to read. Say so, rather than leave the last chat up -
    // or a lone prompt with no answer under it, which looked as if the work had been lost.
    const loading = window.setTimeout(() => {
      if (generation !== resumeGeneration) return;
      const line = document.createElement("p");
      line.className = "chat-mode-note chat-loading-note";
      line.setAttribute("role", "status");
      line.textContent = "Opening this conversation…";
      transcript.replaceChildren(line);
    }, 250);
    // Both reads at once: the edits of a chat do not wait for its messages to arrive first.
    const checkpointsRead = window.adcode.ai.checkpoints(id).catch(() => []);
    const session = await window.adcode.chat.resume(id);
    if (session === null || generation !== resumeGeneration) {
      window.clearTimeout(loading);
      return;
    }
    const recorded = session.id === id ? await checkpointsRead : await window.adcode.ai.checkpoints(session.id).catch(() => []);
    window.clearTimeout(loading);
    if (generation !== resumeGeneration) return;
    const edits: AiCheckpointView[] = Array.isArray(recorded) ? [...recorded] : [];
    edits.sort((a, b) => a.createdAt - b.createdAt);

    resetActivity();
    chatPreview.clear();
    previewCalls.clear();
    planCard = null;
    viewCard = null;
    transcript.replaceChildren();
    transcriptWindow.reset();
    // Until this chat is drawn, every scroll lands at once: the chat opens at its newest
    // message, as in Claude, instead of gliding down past every message (transcriptScroll.ts).
    landingFor = generation;
    authorPending = true;
    streamingBubble = null;
    live.chatWindow.reset();
    activeSessionId = session.id;
    moveDraftTo(session.id);
    paintGoal();
    // Each chat has its own model: the chip names this one's at once, not after the next poll.
    void refreshModelStatus();
    conversationTitle.textContent = session.title;
    renderLineage(session);

    /*
     * A long conversation draws its newest messages now and the rest on request
     * (`transcriptWindow.ts`), so a chat that ran all day opens as fast as a short one.
     */
    const messages = session.messages;
    const roles = messages.map((message) => message.role);
    const slots = editSlots(edits.map((edit) => edit.createdAt), messages.map((message) => message.at));
    const editsBefore = new Map<number, AiCheckpointView[]>();
    edits.forEach((edit, index) => {
      const slot = slots[index]!;
      editsBefore.set(slot, [...(editsBefore.get(slot) ?? []), edit]);
    });
    const nodeAt = new Map<number, HTMLElement>();
    // Everything above the line is what the summary stands for; the model reads the
    // summary and the messages below it.
    currentSummary = session.summary?.text ?? null;
    const summary = session.summary ?? null;
    const coversUntil = summary !== null && summary.coversUntil > 0 ? summary.coversUntil : null;
    let divider: HTMLElement | null = null;
    /** Draw messages [from, to) and the edits among them at the end; the divider when it moved. */
    const drawRange = (from: number, to: number): HTMLElement | null => {
      for (let index = from; index < to; index += 1) {
        for (const edit of editsBefore.get(index) ?? []) appendEditSummary(edit);
        const message = messages[index]!;
        // "Continue", said by Keep going until done or the Continue button, was never typed: a
        // reopened chat shows it as the note it was, not as twenty messages from the person.
        if (message.role === "user" && message.text.trim() === CONTINUE_PROMPT) {
          const note = document.createElement("p");
          note.className = "chat-mode-note";
          note.textContent = "Continued after the step limit";
          transcript.append(note);
          nodeAt.set(index, note);
          continue;
        }
        const node = bubble(message.role === "user" ? "user" : "assistant", message.text, [], message.at, message.includedRequestId);
        // Saved mid-turn and never finished: say so, and offer to carry on when it is the last word.
        if (message.role === "assistant" && message.interrupted === true) {
          markInterrupted(node, index === messages.length - 1 && !runningChats.has(session.id));
        }
        // A team chat names its people: who wrote each message, and who asked for each answer.
        if (message.author !== undefined) {
          if (message.role === "user") {
            node.dataset["author"] = message.author.self ? "You" : message.author.name;
            if (!message.author.self) node.classList.add("is-teammate");
          } else if (!message.author.self) node.dataset["askedBy"] = message.author.name;
        }
        nodeAt.set(index, node);
      }
      if (to === messages.length) for (const edit of editsBefore.get(messages.length) ?? []) appendEditSummary(edit);
      if (coversUntil === null || coversUntil < from || coversUntil >= to) return null;
      divider ??= compactionDivider();
      transcript.insertBefore(divider, nodeAt.get(coversUntil) ?? null);
      return divider;
    };
    const start = restoreStart(roles);
    restoring = true;
    try {
      drawRange(start, messages.length);
    } finally {
      restoring = false;
    }
    // Summarised history that is not drawn yet: the line still marks where the summary ends.
    if (coversUntil !== null && coversUntil < start) {
      divider = compactionDivider();
      transcript.insertBefore(divider, transcript.firstChild);
    }
    let undrawnEnd = start;
    transcriptWindow.setUndrawn(start, (count) => {
      const { from, to } = earlierBatch(roles, undrawnEnd, count);
      const before = new Set(Array.from(transcript.children));
      // Drawing older messages must not change who replies next or what was asked last.
      const keepAuthor = authorPending;
      const keepPrompt = lastUserPrompt;
      let moved: HTMLElement | null = null;
      restoring = true;
      try {
        moved = drawRange(from, to);
      } finally {
        restoring = false;
        authorPending = keepAuthor;
        lastUserPrompt = keepPrompt;
      }
      undrawnEnd = from;
      return { nodes: Array.from(transcript.children).filter((node) => !before.has(node) || node === moved), drawn: to - from };
    });
    refreshContextMeter();

    finishedUnseen.delete(session.id);
    leftChats.delete(session.id);
    for (const item of parkedFollowUps.get(session.id) ?? []) followUps.add(item.text, item.attachments);
    parkedFollowUps.delete(session.id);
    renderMemory(session);
    renderHistory();
    historyOpen = false;
    applyDisclosures();
    scrollToEnd(true);
    if (runningChats.has(session.id)) await replayRunningTurn(session.id, generation);
    // A question this chat is still waiting on: its card belongs at the end of what has
    // happened so far, and the replay above is everything before it.
    const pendingQuestion = [...questionCards.values()].find((entry) => entry.view.sessionId === session.id);
    if (pendingQuestion !== undefined && activeSessionId === session.id) {
      transcript.append(pendingQuestion.card.element);
      questionWaiting.delete(session.id);
      scrollToEnd(true);
    }
    // Drawn. One more jump on the next frame, for what settled as it painted (fonts, the strip
    // under the transcript); from then a reply being written glides along again.
    requestAnimationFrame(() => {
      if (landingFor !== generation) return;
      scrollToEnd(true);
      landingFor = null;
    });
  }

  /**
   * A chat opened while it works: draw its turn so far through the same handler as live events,
   * so it reads as if it had been watched all along. Live events for it that arrive while the
   * turn is fetched are already in it, and are dropped.
   */
  async function replayRunningTurn(id: string, generation: number): Promise<void> {
    replayingFor = id;
    // The turn started before this chat was opened: its heading counts from then.
    turnActive = false;
    timelineStartsAt = runningChats.get(id)?.startedAt ?? null;
    // Working, at once - before the turn so far arrives. A long turn's replay takes a moment,
    // and a chat that showed only the prompt meanwhile looked as if nothing had happened.
    handleAgentEvent({ kind: "status", text: "", sessionId: id }, true);
    scrollToEnd(true);
    const answer = await window.adcode.ai.liveTurn(id).catch(() => [] as readonly unknown[]);
    const events: readonly unknown[] = Array.isArray(answer) ? answer : [];
    if (generation !== resumeGeneration || activeSessionId !== id) return;
    replayingFor = null;
    for (const event of events) handleAgentEvent(event, true);
    scrollToEnd(true);
  }

  /**
   * An answer saved while its turn worked, that never finished: ADCode was closed (or quit for an
   * update) mid-task. It keeps what was written and the steps taken; this says it stopped, and on
   * the conversation's last answer offers to pick up from there.
   */
  function markInterrupted(node: HTMLElement, offerContinue: boolean): void {
    node.dataset["interrupted"] = "true";
    const note = document.createElement("div");
    note.className = "chat-stopped";
    const words = document.createElement("p");
    words.className = "chat-stopped-text";
    words.textContent = offerContinue
      ? "ADCode closed before this finished. Everything up to here is kept."
      : "Stopped when ADCode closed.";
    note.append(words);
    if (offerContinue) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "chat-send chat-nudge-action";
      action.textContent = "Continue";
      action.title = "Pick up where the assistant stopped";
      action.addEventListener("click", () => {
        if (resend(CONTINUE_PROMPT)) {
          action.disabled = true;
          words.textContent = "Continuing from here.";
        }
      });
      note.append(action);
    }
    node.append(note);
  }

  /* -- What is being remembered ----------------------------------------- */

  /*
   * The strip exists so that clearing a conversation is a button whose effect is visible.
   * An assistant that remembers invisibly is worse than one that forgets.
   */
  const memory = document.createElement("div");
  memory.className = "chat-memory";

  function renderMemory(session: ChatSessionView | null): void {
    // The current chat arrives as a light view: its count, not its whole history.
    const turns = messageCount(session);

    memory.textContent =
      turns === 0
        ? "New conversation - nothing remembered yet."
        : `Carrying ${String(turns)} message${turns === 1 ? "" : "s"} from this conversation.`;
  }

  renderMemory(null);

  /* -- Compaction: the summary that stands for the older conversation ---- */

  /** What the last compaction wrote; null until this conversation has been compacted. */
  let currentSummary: string | null = null;
  let compacting = false;

  function compactionDivider(): HTMLElement {
    const divider = document.createElement("div");
    divider.className = "chat-compaction-divider";
    divider.setAttribute("role", "note");
    const label = document.createElement("span");
    label.className = "chat-compaction-label";
    label.textContent = "Earlier conversation compacted";
    const view = document.createElement("button");
    view.type = "button";
    view.className = "chat-compaction-view";
    view.textContent = "View summary";
    view.addEventListener("click", () => viewSummary());
    divider.append(label, view);
    return divider;
  }

  function viewSummary(): void {
    const text = currentSummary;
    if (text === null) {
      complain("This conversation has not been compacted yet.");
      return;
    }
    const modal = openFormModal("chat-summary-dialog", "Conversation summary", () => input.focus());
    const buttons = dialogEl("div", "confirm-buttons");
    buttons.append(
      dialogButton("Copy", "confirm-cancel", () => void copyText(text)),
      dialogButton("Close", "result-close", () => modal.finish()),
    );
    modal.card.append(
      dialogEl("p", "form-hint", "What the assistant carries forward in place of the earlier messages."),
      dialogEl("pre", "chat-summary-text", text),
      buttons,
    );
    modal.dialog.showModal();
  }

  async function compactNow(focus?: string): Promise<boolean> {
    if (compacting) return false;
    if (turnActive) {
      complain("Wait for the current answer to finish, then compact.");
      return false;
    }
    compacting = true;
    contextMeter.element.dataset["busy"] = "true";
    composerNotice.textContent = "Compacting the conversation…";
    composerNotice.hidden = false;
    try {
      const result = await window.adcode.ai.compact(focus);
      if (result.ok) composerNotice.hidden = true;
      else complain(result.message);
      return result.ok;
    } catch (error) {
      complain(error instanceof Error ? error.message : "Could not compact the conversation.");
      return false;
    } finally {
      compacting = false;
      delete contextMeter.element.dataset["busy"];
      refreshContextMeter();
    }
  }

  /* -- Isolated task status -------------------------------------------- */

  /*
   * Staged AI work - Review mode's turns and a Team's combined result - is reviewed in one
   * place: the card the conversation shows when that work is ready, with Apply all, Discard
   * and each file's diff. There is no strip, pop-up or per-edit notice beside it; what a
   * task action has to say lands in the conversation as a one-line note.
   */
  let activeWorkspaceTask: AiWorkspaceTaskView | null = null;
  let taskRefreshGeneration = 0;
  /** Tasks whose ready changes the conversation has already offered, so each is offered once. */
  const reviewShownFor = new Set<string>();
  /** A turn is under way (seen from its events), and when it started. */
  let turnActive = false;
  let turnStartedAt = 0;
  const taskStatus = (text: string): void => modeNote(text);

  /* Task popup: the task as a box inside the chat, with Cancel and Delete. */
  const detailsDialog = createTaskDetailsDialog(document.body, {
    onCancel: (task) => {
      window.adcode.ai.cancel();
      taskStatus(`Cancelling "${task.prompt}" — the turn stops safely and the task is kept.`);
    },
    onDelete: async (task) => {
      try {
        const removed = await window.adcode.aiWorkspace.remove(task.id);
        if (removed) {
          if (activeWorkspaceTask?.id === task.id) paintWorkspaceTask(null);
          taskStatus(`Deleted "${task.prompt}".`);
          void refreshWorkspaceTask();
          paintFolderBanner();
        } else {
          taskStatus("That task is already gone.");
          void refreshWorkspaceTask();
        }
      } catch (error) {
        taskStatus(error instanceof Error ? error.message : "Could not delete this task.");
      }
    },
    onRollback: async (task) => {
      try {
        const result = await window.adcode.aiWorkspace.rollback(task.id);
        paintWorkspaceTask(result.task);
        taskStatus(result.message);
      } catch {
        taskStatus("Could not roll back this task. Try again.");
      }
    },
    onShowInChat: async (task) => {
      paintWorkspaceTask(task);
      try {
        await renderPersistedReview(task);
        await renderPersistedTrace(task);
      } catch {
        taskStatus("Could not load task details. Try again.");
      }
      scrollToEnd(true);
    },
  });

  /* Tasks popup: the folder's tasks as a centered list instead of a sidebar. */
  const tasksPopup = createTasksPopupDialog(document.body, {
    onOpenTask: (task) => {
      paintWorkspaceTask(task);
      detailsDialog.open(task);
    },
  });
  function openTasksPopup(): void {
    api.open();
    tasksPopup.open();
  }

  /*
   * Several agents at once: start a batch (Run in parallel, a dialog) and watch every one
   * (Running now, a glass box in the conversation's top-right corner).
   */
  const runningNow = createRunningNowTray({
    ai: window.adcode.ai,
    board: window.adcode.aiTeam,
    openChat: (id) => { void api.openConversation(id); },
    openBoard: () => deps.runCommand?.("agents.open"),
    openRunParallel: () => openRunParallel(""),
    openSetting: () => deps.openSettings?.("adcode.ai.parallelChats"),
    confirm: (title, body, confirmLabel) => askThemed({ title, body, confirmLabel, danger: true }),
  });
  const parallelRun = createParallelRunDialog(document.body, {
    status: () => window.adcode.ai.status(),
    runParallel: (request) => window.adcode.ai.runParallel(request),
    send: (text) => api.ask(text),
    sessionId: () => activeSessionId ?? undefined,
    openChat: (id) => { void api.openConversation(id); },
    showRunningNow: () => runningNow.open(),
  });
  function openRunParallel(text: string): void {
    api.open();
    parallelRun.open(text);
  }

  /**
   * Main refuses to apply a task that is not this folder's to apply - a finished Team role,
   * another project's task, or one already removed. That is not "retry": say what it is.
   */
  function isUnavailableTask(error: unknown): boolean {
    return String(error instanceof Error ? error.message : error).includes("not in the open workspace");
  }
  function applyFailureMessage(error: unknown, fallback: string): string {
    return isUnavailableTask(error)
      ? "This task can't be applied here - it belongs to a project that isn't open, or it has already finished. Nothing in your project changed."
      : fallback;
  }

  /* -- Team suggestion and progress ----------------------------------- */

  let activeTeam: AiTeamView | null = null;
  let activeSuggestion: AiTeamSuggestionView | null = null;
  let suggestionPrompt = "";
  let teamRefreshGeneration = 0;
  let suggestionGeneration = 0;
  let suggestionTimer: number | null = null;

  const teamPanel = document.createElement("section");
  teamPanel.className = "ai-team-panel";
  teamPanel.hidden = true;
  teamPanel.setAttribute("aria-label", "AI Team");

  const teamTop = document.createElement("div");
  teamTop.className = "ai-team-top";
  const teamState = document.createElement("span");
  teamState.className = "ai-team-state";
  const teamUsage = document.createElement("span");
  teamUsage.className = "ai-team-usage";
  teamTop.append(teamState, teamUsage);

  const teamRoles = document.createElement("div");
  teamRoles.className = "ai-team-roles";

  const teamReason = document.createElement("p");
  teamReason.className = "ai-team-reason";

  const teamNotice = document.createElement("p");
  teamNotice.className = "ai-team-notice";
  teamNotice.setAttribute("role", "status");

  const teamActions = document.createElement("div");
  teamActions.className = "ai-team-actions";
  const teamSetup = document.createElement("button");
  teamSetup.type = "button";
  teamSetup.className = "chat-send";
  teamSetup.textContent = "Set up Team";
  const teamStart = document.createElement("button");
  teamStart.type = "button";
  teamStart.className = "chat-send";
  teamStart.textContent = "Start Team";
  const teamTrace = document.createElement("button");
  teamTrace.type = "button";
  teamTrace.className = "ghost-button";
  teamTrace.textContent = "Trace";
  const teamReview = document.createElement("button");
  teamReview.type = "button";
  teamReview.className = "ghost-button";
  teamReview.textContent = "Review";
  const teamConflict = document.createElement("button");
  teamConflict.type = "button";
  teamConflict.className = "ghost-button";
  teamConflict.textContent = "Conflicts";
  const teamCancel = document.createElement("button");
  teamCancel.type = "button";
  teamCancel.className = "ghost-button ai-workspace-danger";
  teamCancel.textContent = "Cancel";
  const teamDismiss = document.createElement("button");
  teamDismiss.type = "button";
  teamDismiss.className = "ghost-button";
  teamDismiss.textContent = "Not now";
  teamActions.append(
    teamSetup,
    teamStart,
    teamTrace,
    teamReview,
    teamConflict,
    teamCancel,
    teamDismiss,
  );
  teamPanel.append(teamTop, teamRoles, teamReason, teamNotice, teamActions);

  /* -- Scheduled AI messages ----------------------------------------- */

  const automationPanel = document.createElement("section");
  automationPanel.className = "ai-automation-panel";
  automationPanel.hidden = true;
  automationPanel.setAttribute("aria-label", "Scheduled AI messages");

  const automationTop = document.createElement("div");
  automationTop.className = "ai-automation-top";
  const automationTitle = document.createElement("span");
  automationTitle.className = "ai-automation-title";
  automationTitle.textContent = "Schedule a message";
  const automationClose = document.createElement("button");
  automationClose.type = "button";
  automationClose.className = "ghost-button";
  automationClose.textContent = "Close";
  automationTop.append(automationTitle, automationClose);

  const automationFields = document.createElement("div");
  automationFields.className = "ai-automation-fields";
  const automationTarget = document.createElement("select");
  automationTarget.className = "ai-automation-target";
  automationTarget.setAttribute("aria-label", "AI target");
  const automationDue = document.createElement("input");
  automationDue.className = "ai-automation-due";
  automationDue.type = "datetime-local";
  automationDue.setAttribute("aria-label", "Delivery time");
  const automationCreate = document.createElement("button");
  automationCreate.type = "button";
  automationCreate.className = "chat-send";
  automationCreate.textContent = "Schedule";
  automationFields.append(automationTarget, automationDue, automationCreate);

  const automationNotice = document.createElement("p");
  automationNotice.className = "ai-automation-notice";
  automationNotice.setAttribute("role", "status");
  automationNotice.textContent = "Messages run only while ADCode is open and this project is active.";

  const automationList = document.createElement("div");
  automationList.className = "ai-automation-list";
  automationPanel.append(automationTop, automationFields, automationNotice, automationList);

  const composer = document.createElement("form");
  composer.className = "chat-composer";

  const liveDock = createLiveSessionDock({
    currentFolder: () => deps.currentFolder?.() ?? null,
    ...(deps.openFolderAt === undefined ? {} : { openFolderAt: deps.openFolderAt }),
    ...(deps.switchFolder === undefined ? {} : { switchFolder: deps.switchFolder }),
    ...(deps.runCommand === undefined ? {} : { runCommand: deps.runCommand }),
    ...(deps.openAccount === undefined ? {} : { openAccount: deps.openAccount }),
    ...(deps.editorContext === undefined ? {} : { editorContext: deps.editorContext }),
  });

  const input = document.createElement("textarea");
  input.className = "chat-input";
  input.rows = 2;
  // The two typed menus are the fastest way to everything; an empty composer says so.
  input.placeholder = "Ask anything or describe what to build · / for commands · @ for files";
  // A phone has the width for the first half only, and no keyboard shortcuts to hint at.
  const narrow = window.matchMedia("(max-width: 760px)");
  const fitPlaceholder = (): void => {
    input.placeholder = narrow.matches ? "Ask anything or describe what to build" : "Ask anything or describe what to build · / for commands · @ for files";
  };
  fitPlaceholder();
  narrow.addEventListener("change", fitPlaceholder);
  input.setAttribute("aria-label", "Message the assistant");

  // Auto-growing composer, capped at ~140px per the Agent Chat reference.
  // Height is the only layout read here, on local keystrokes — never in an
  // animation loop — so it cannot regress input latency (§1).
  let composerHeight = -1;
  let composerLength = 0;
  function autogrowComposer(): void {
    const length = input.value.length;
    const shrank = length < composerLength;
    composerLength = length;
    /*
     * Resetting the height to "auto" collapses the box for a moment, and the transcript beside
     * it is laid out again. Measured on a long chat, doing that on every keystroke cost
     * 350-600 ms a key. Text that only grew needs the reset only when it no longer fits, and
     * never at the cap; only a deletion can need the box to shrink.
     */
    if (!shrank && composerHeight !== -1) {
      if (input.scrollHeight <= input.clientHeight) return;
      if (composerHeight >= 140) {
        if (input.style.overflowY !== "auto") input.style.overflowY = "auto";
        return;
      }
    }
    input.style.height = "auto";
    const full = input.scrollHeight;
    const next = Math.min(full, 140);
    input.style.height = `${String(next)}px`;
    input.style.overflowY = full > 140 ? "auto" : "hidden";
    composerHeight = next;
  }
  input.addEventListener("input", autogrowComposer);

  const sendButton = document.createElement("button");
  sendButton.className = "chat-send";
  sendButton.type = "submit";
  sendButton.append(createIcon("M8 12V4M4 8l4-4 4 4"));
  sendButton.title = "Send (Enter)";
  sendButton.setAttribute("aria-label", "Send message");
  sendButton.dataset["mode"] = "send";

  /** AI Team runs each role in its own git worktree, so it needs a computer: not on the web. */
  const aiTeamAvailable = !isWebSurface();
  const manualTeam = document.createElement("button");
  manualTeam.className = "chat-team-button";
  manualTeam.type = "button";
  manualTeam.textContent = "Team";
  manualTeam.title = "Split this task into isolated AI roles";

  const scheduleMessage = document.createElement("button");
  scheduleMessage.className = "chat-team-button";
  scheduleMessage.type = "button";
  scheduleMessage.textContent = "Schedule";
  scheduleMessage.title = "Send this message later while ADCode is open";

  // `@` opens the file picker at the caret, exactly as typing it does. A chosen file rides
  // the next turn as a chip, with the editor's unsaved text when it is open.
  const attachContext = document.createElement("button");
  attachContext.className = "chat-team-button";
  attachContext.type = "button";
  attachContext.append(createIcon("M3.5 2.5h6l3 3v8h-9zM9.5 2.5v3h3"), toolLabel("Files"));
  attachContext.title = "Add a project file to the conversation (or type @)";
  attachContext.setAttribute("aria-label", "Add a project file to the conversation");
  attachContext.addEventListener("click", () => {
    const caret = input.selectionStart ?? input.value.length;
    const needsSpace = caret > 0 && !/\s/.test(input.value[caret - 1] ?? "");
    input.setRangeText(`${needsSpace ? " " : ""}@`, caret, input.selectionEnd ?? caret, "end");
    input.focus();
    refreshComposerMenu();
  });

  /* ── Attachments: picker, drag-drop and paste land on the same strip ── */

  // Files waiting to ride the next turn. Cleared on send, kept on cancel - a
  // stopped turn should not eat the screenshot it was about.
  let pending: PendingAttachment[] = [];

  /* ── Follow-ups typed while the assistant works ───────────────────── */

  // Enter while a turn runs queues the message instead of stopping the work it is about.
  // Each one goes, in order, when the turn before it finishes; Send now and × act on one.
  const followUps = createChatQueue<PendingAttachment>();
  /* Composer drafts and /goal state, declared before anything that can leave a chat uses them. */
  let draftChat = draftKey(null);
  let savedDraft = "";
  let draftTimer: number | null = null;
  const goals = new Map<string, GoalState>();
  const goalStrip = document.createElement("div");
  goalStrip.className = "chat-goal";
  goalStrip.setAttribute("role", "status");
  goalStrip.hidden = true;
  /** A follow-up waiting for the turn it interrupted to finish cancelling. */
  let sendAfterCancel: QueuedMessage<PendingAttachment> | null = null;
  const queueStrip = document.createElement("div");
  queueStrip.className = "chat-queued";
  queueStrip.hidden = true;
  queueStrip.setAttribute("aria-label", "Queued messages");
  followUps.onChange((items) => {
    queueStrip.replaceChildren();
    queueStrip.hidden = items.length === 0;
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "chat-queued-item";
      const label = document.createElement("span");
      label.className = "chat-queued-label";
      label.textContent = "Queued";
      const text = document.createElement("span");
      text.className = "chat-queued-text";
      text.textContent = item.text.trim() || `${String(item.attachments.length)} attachment${item.attachments.length === 1 ? "" : "s"}`;
      text.title = item.text;
      const now = document.createElement("button");
      now.type = "button";
      now.className = "chat-queued-now";
      now.textContent = "Send now";
      now.title = items[0] === item
        ? `Stop the current step and send this now (${modifier}+Shift+Enter)`
        : "Stop the current step and send this now";
      now.addEventListener("click", () => sendFollowUpNow(item.id));
      const drop = document.createElement("button");
      drop.type = "button";
      drop.className = "chat-queued-remove";
      drop.textContent = "×";
      drop.setAttribute("aria-label", "Remove this queued message");
      drop.addEventListener("click", () => followUps.remove(item.id));
      row.append(label, text, now, drop);
      queueStrip.append(row);
    }
  });

  const attachmentStrip = document.createElement("div");
  attachmentStrip.className = "chat-attachments";
  attachmentStrip.hidden = true;
  attachmentStrip.setAttribute("aria-label", "Attached files");

  const composerNotice = document.createElement("p");
  composerNotice.className = "chat-composer-notice";
  composerNotice.setAttribute("role", "status");
  composerNotice.hidden = true;

  function renderAttachments(): void {
    attachmentStrip.replaceChildren();
    attachmentStrip.hidden = pending.length === 0;
    for (const item of pending) {
      const chip = document.createElement("div");
      chip.className = "chat-attachment";
      chip.dataset["attachmentId"] = item.id;

      if (item.kind === "image" && item.previewUrl.length > 0) {
        const thumb = document.createElement("img");
        thumb.className = "chat-attachment-thumb";
        thumb.src = item.previewUrl;
        thumb.alt = "";
        chip.append(thumb);
      } else {
        const glyph = document.createElement("span");
        glyph.className = "chat-attachment-glyph";
        glyph.textContent = "≡";
        glyph.setAttribute("aria-hidden", "true");
        chip.append(glyph);
      }

      const meta = document.createElement("span");
      meta.className = "chat-attachment-meta";
      const name = document.createElement("span");
      name.className = "chat-attachment-name";
      name.textContent = item.name;
      name.title = item.name;
      const size = document.createElement("span");
      size.className = "chat-attachment-size";
      // A document says what it was read as - "PDF · 12 pages" - since its text is what goes.
      size.textContent = item.detail === undefined ? formatBytes(item.size) : `${item.detail} · ${formatBytes(item.size)}`;
      size.title = size.textContent;
      meta.append(name, size);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "chat-attachment-remove";
      remove.append(createIcon(ICON.close));
      remove.title = `Remove ${item.name}`;
      remove.setAttribute("aria-label", `Remove ${item.name}`);
      remove.addEventListener("click", () => {
        pending = pending.filter((other) => other.id !== item.id);
        renderAttachments();
        input.focus();
      });

      chip.append(meta, remove);
      attachmentStrip.append(chip);
    }
  }

  function complain(message: string, showForMs = 5000): void {
    composerNotice.textContent = message;
    composerNotice.hidden = false;
    window.setTimeout(() => {
      if (composerNotice.textContent === message) composerNotice.hidden = true;
    }, showForMs);
  }

  /**
   * Take hidden characters out of `text` and say so. Tag characters, stacked variation
   * selectors, zero-width and direction characters draw nothing but the model reads them:
   * the way an instruction gets smuggled inside text copied from a page.
   */
  function withoutHiddenText(text: string): string {
    const result = stripHiddenText(text);
    const notice = hiddenTextNotice(result);
    // Long enough to read the quoted hidden words.
    if (notice !== null) complain(notice, result.hiddenMessage.length > 0 ? 15_000 : 8_000);
    return result.text;
  }

  function clearAttachments(): void {
    pending = [];
    renderAttachments();
  }

  /** Add text as a context chip. Same limits as a dropped file; a repeat is a no-op. */
  function addTextContext(name: string, text: string): boolean {
    const data = text.length > MAX_TEXT_CHARS
      ? `${text.slice(0, MAX_TEXT_CHARS)}\n[Truncated at ${MAX_TEXT_CHARS.toLocaleString()} characters - read the file for the rest]`
      : text;
    if (pending.some((item) => item.name === name && item.data === data)) return true;
    if (pending.length >= MAX_ATTACHMENTS) {
      complain(`Up to ${MAX_ATTACHMENTS} files per message. Remove one to add ${name}.`);
      return false;
    }
    pending = [...pending, {
      id: `context-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name: name.length > 200 ? `…${name.slice(-199)}` : name,
      kind: "text",
      mediaType: "text/plain",
      size: new Blob([data]).size,
      previewUrl: "",
      data,
    }];
    renderAttachments();
    return true;
  }

  /** Documents still being read. A message waits for them rather than leaving without them. */
  const reading = new Set<string>();
  function showReading(): void {
    if (reading.size > 0) {
      composerNotice.textContent = `Reading ${[...reading].join(", ")}…`;
      composerNotice.hidden = false;
    } else if (composerNotice.textContent?.startsWith("Reading ") === true) {
      composerNotice.hidden = true;
    }
  }

  async function addFiles(sources: readonly AttachmentSource[]): Promise<void> {
    if (sources.length === 0) return;
    const { admitted, rejected } = admitFiles(
      sources.map((file) => ({ name: file.name, type: file.type, size: file.size })),
      pending.length,
    );
    // A PDF or a workbook takes a moment to read; say so, and name what is still coming.
    const slow = admitted.map((index) => sources[index] as AttachmentSource).filter((source) => classifyFile(source.name, source.type) === "document");
    for (const source of slow) reading.add(source.name);
    showReading();
    // After the reading line, so a refusal is the thing on screen.
    for (const message of rejected) complain(message);
    for (const index of admitted) {
      const source = sources[index] as AttachmentSource;
      try {
        pending = [...pending, await fileToAttachment(source)];
        renderAttachments();
      } catch (error) {
        reading.delete(source.name);
        showReading();
        complain(error instanceof Error ? error.message : `${source.name} could not be attached.`);
      } finally {
        if (reading.delete(source.name)) showReading();
      }
    }
    renderAttachments();
  }

  const attachButton = document.createElement("button");
  attachButton.className = "chat-team-button";
  attachButton.type = "button";
  attachButton.append(createIcon(ICON.plus), toolLabel("Attach"));
  attachButton.title = "Attach pictures, PDFs, Word, Excel and PowerPoint files, or code (or drag them in, or paste)";
  attachButton.setAttribute("aria-label", "Attach files");

  const filePicker = document.createElement("input");
  filePicker.type = "file";
  filePicker.multiple = true;
  filePicker.hidden = true;
  // Every file shows in the picker: a .vue or a Dockerfile is text even without a known
  // extension, and anything that cannot be read is refused with what to do instead.
  filePicker.setAttribute("aria-hidden", "true");
  filePicker.addEventListener("change", () => {
    void addFiles([...filePicker.files ?? []]);
    filePicker.value = "";
  });
  attachButton.addEventListener("click", () => filePicker.click());

  const voiceButton = document.createElement("button");
  voiceButton.className = "chat-team-button chat-voice";
  voiceButton.type = "button";
  voiceButton.append(createIcon(ICON.mic));
  voiceButton.title = "Dictate a message";
  voiceButton.setAttribute("aria-label", "Dictate a message");
  voiceButton.hidden = true;
  const speechRecognition =
    (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition ??
    (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition;
  if (typeof speechRecognition === "function") {
    voiceButton.hidden = false;
    voiceButton.addEventListener("click", () => {
      try {
        const recognition = new (speechRecognition as new () => {
          lang: string;
          interimResults: boolean;
          onresult: ((event: { results: { transcript: string }[][] }) => void) | null;
          onerror: (() => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        })();
        recognition.lang = navigator.language || "en-US";
        recognition.interimResults = false;
        voiceButton.disabled = true;
        voiceButton.dataset["recording"] = "true";
        recognition.onresult = (event) => {
          const heard = event.results
            .map((result) => result[0]?.transcript ?? "")
            .join(" ")
            .trim();
          if (heard.length > 0) input.value = `${input.value}${input.value.endsWith(" ") || input.value.length === 0 ? "" : " "}${heard}`;
          input.focus();
        };
        recognition.onerror = () => {
          voiceButton.disabled = false;
          delete voiceButton.dataset["recording"];
        };
        recognition.onend = () => {
          voiceButton.disabled = false;
          delete voiceButton.dataset["recording"];
        };
        recognition.start();
      } catch {
        voiceButton.hidden = true;
      }
    });
  }

  /*
   * The approval control: how the assistant's edits reach the project, and how much it
   * may do on its own. It used to be a decorative "Agent" pill; "Review every change"
   * existed only as a Settings row nobody would think to open mid-conversation. Here it
   * is where the conversation is - Review or Auto - with the automation switches beside.
   */
  const modePill = document.createElement("button");
  modePill.type = "button";
  modePill.className = "chat-mode-pill chat-approval";
  modePill.setAttribute("aria-haspopup", "menu");
  modePill.setAttribute("aria-expanded", "false");
  // The defaults, until the saved settings arrive: edits land, and it keeps going.
  let editPolicy: "review" | "trusted" = "trusted";
  let keepGoing = true;
  let fullAccess = false;
  /*
   * The shield that keeps full access visible for as long as it is on. A mode that removes
   * every question must not itself be invisible, but a full-width strip above the message
   * box took a line of the conversation for as long as it stayed on. The shield sits in the
   * composer's bottom row instead, turns red in this mode, and one click turns it off with
   * no dialog - a permission mode must be easier to leave than to enter.
   */
  const fullAccessShield = document.createElement("button");
  fullAccessShield.type = "button";
  fullAccessShield.className = "chat-full-access-shield";
  fullAccessShield.hidden = true;
  fullAccessShield.append(createIcon(ICON.shield));
  fullAccessShield.addEventListener("click", () => setFullAccess(false));
  const paintApproval = (): void => {
    const auto = editPolicy === "trusted";
    if (fullAccess) {
      modePill.textContent = "Full access";
      modePill.dataset["mode"] = "full";
      modePill.title = "The assistant can do anything in any chat without asking. Click to take back control.";
    } else {
      modePill.textContent = auto ? "Auto" : "Review";
      modePill.dataset["mode"] = auto ? "auto" : "review";
      modePill.title = auto
        ? "Edits apply as the assistant works; undo any turn from the chat. Click to change."
        : "Each turn's edits wait for you to apply them. Click to change.";
    }
    modePill.setAttribute("aria-label", `AI permissions: ${fullAccess ? "full access" : auto ? "Apply automatically" : "Review every change"}${keepGoing ? ", keep going until done" : ""}. Change`);
    fullAccessShield.hidden = !fullAccess;
    fullAccessShield.title = fullAccess
      ? "Full access is on. Click the shield to take back control; the assistant asks again before it does anything guarded."
      : "";
    fullAccessShield.setAttribute("aria-label", fullAccess ? "Full access is on. Take back control." : "AI permissions");
  };
  const adoptApproval = (values: Record<string, unknown>): void => {
    editPolicy = values["adcode.ai.editPolicy"] === "review" ? "review" : "trusted";
    keepGoing = values["adcode.ai.keepGoing"] !== false;
    fullAccess = values["adcode.ai.fullAccess"] === true;
    paintApproval();
  };
  void window.adcode.settings.read().then(adoptApproval, () => paintApproval());
  window.adcode.settings.onChanged((values) => adoptApproval(values));
  const approvalMenu = createContextMenu(document.body);
  attachContextMenuDismissal(approvalMenu, () => modePill.focus(), false);
  function setEditPolicy(next: "review" | "trusted", announce = true): void {
    if (next === editPolicy) return;
    // The pill follows the setting as saved, never the click, so a failed write shows the truth.
    void window.adcode.settings.write("adcode.ai.editPolicy", next).then((values) => {
      adoptApproval(values);
      if (!announce || editPolicy !== next) return;
      modeNote(next === "trusted"
        ? "Edits now apply as the assistant works. Each turn that changes files gets an Undo button here."
        : "Edits now wait for you: when a turn ends, its changes appear here with Apply all. Nothing reaches your files until then.");
    }, () => undefined);
  }
  let approvalWasOpen = false;
  modePill.addEventListener("pointerdown", () => { approvalWasOpen = approvalMenu.isOpen(); });
  modePill.addEventListener("click", () => {
    if (approvalWasOpen) { approvalWasOpen = false; return; }
    const rect = modePill.getBoundingClientRect();
    modePill.setAttribute("aria-expanded", "true");
    approvalMenu.open(rect.left, rect.top - 4, [
      { kind: "heading", label: "Permissions" },
      {
        label: fullAccess ? "Full access is on · take back control" : "Full access · do anything without asking",
        accelerator: fullAccess ? "✓" : "",
        danger: true,
        run: () => requestFullAccess(),
      },
      { kind: "heading", label: "When the assistant edits files" },
      { label: "Apply automatically · undo any turn", accelerator: editPolicy === "trusted" ? "✓" : "", run: () => setEditPolicy("trusted") },
      { label: "Review every change", accelerator: editPolicy === "review" ? "✓" : "", run: () => setEditPolicy("review") },
      ...(fullAccess ? [{ label: "Full access applies edits even in Review", disabled: true, run: () => undefined }] : []),
      { kind: "heading", label: "Automation" },
      {
        label: "Keep going until done",
        accelerator: keepGoing ? "✓" : "",
        run: () => {
          keepGoing = !keepGoing;
          paintApproval();
          void window.adcode.settings.write("adcode.ai.keepGoing", keepGoing);
          modeNote(keepGoing
            ? "The assistant will carry on by itself at its step limit, up to five times in a row."
            : "The assistant will stop at its step limit and wait for you.");
        },
      },
      { label: "Schedule a message…", run: () => api.openScheduleComposer() },
      ...(aiTeamAvailable ? [{ label: "Split the job across an AI team…", run: () => api.openTeamSetup() }] : []),
    ], () => modePill.setAttribute("aria-expanded", "false"), { prefer: "above" });
  });
  /** A one-line note in the conversation: what just changed about how the assistant works. */
  function modeNote(text: string): void {
    const note = document.createElement("p");
    note.className = "chat-mode-note";
    note.setAttribute("role", "status");
    note.textContent = text;
    transcript.append(note);
    scrollToEnd(true);
  }

  /*
   * Full access, from the chat.
   *
   * Turning it on never happens on the click alone: the card lists exactly which questions
   * stop being asked, and its button is the one that writes the setting. Turning it off is
   * immediate, from either the menu or the strip - a permission mode must be easier to leave
   * than to enter.
   */
  function requestFullAccess(): void {
    if (fullAccess) { setFullAccess(false); return; }
    showFullAccessCard();
  }

  function setFullAccess(next: boolean): void {
    if (next) { showFullAccessCard(); return; }
    void window.adcode.settings.write("adcode.ai.fullAccess", false).then((values) => {
      adoptApproval(values);
      modeNote("Full access is off. The assistant asks again before it does anything guarded.");
    }, () => undefined);
  }

  function showFullAccessCard(): void {
    transcript.querySelector(".chat-full-access-card")?.remove();
    const card = document.createElement("section");
    card.className = "chat-full-access-card";
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-label", "Turn on full access?");
    const title = document.createElement("h3");
    title.className = "chat-full-access-title";
    title.textContent = "Turn on full access?";
    const lead = document.createElement("p");
    lead.className = "chat-full-access-text";
    lead.textContent = "Until you turn it off, the assistant stops asking before guarded actions. For example, it:";
    const list = document.createElement("ul");
    list.className = "chat-full-access-list";
    for (const line of [
      "starts a connector's program, enables its tools, or removes the connector",
      "changes guarded settings such as where edits land, how the app updates, or which model answers",
      "runs this project's approval-gated hooks",
      "creates or updates an agent plan",
      "applies edits even when AI edit approval is set to Review",
      "runs a connected coding CLI used as the model (Claude Code or Codex) with its own permission questions off, so that turn has the CLI's full machine access",
    ]) {
      const item = document.createElement("li");
      item.textContent = line;
      list.append(item);
    }
    const fine = document.createElement("p");
    fine.className = "chat-full-access-fine";
    fine.textContent = "It still refuses passwords and card numbers in ADCode's Browser, does not override capabilities you turned off by itself, keeps ADCode's own shell list of machine-destroying commands blocked, and cannot turn this setting on or off itself. A red shield at the bottom of the message box stays visible while it is on.";
    const actions = document.createElement("div");
    actions.className = "chat-full-access-actions";
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "chat-full-access-confirm";
    confirm.textContent = "Turn on full access";
    confirm.addEventListener("click", () => {
      void window.adcode.settings.write("adcode.ai.fullAccess", true).then((values) => {
        adoptApproval(values);
        card.remove();
        modeNote("Full access is on. The assistant will not ask before guarded actions in any chat. Click the red shield at the bottom of the message box to take back control at any time.");
      }, () => undefined);
    });
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "chat-full-access-cancel";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => card.remove());
    actions.append(confirm, cancel);
    card.append(title, lead, list, fine, actions);
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      // Escape while the card is focused closes the card, not the running turn.
      event.stopPropagation();
      card.remove();
    });
    transcript.append(card);
    scrollToEnd(true);
    confirm.focus();
  }
  paintApproval();

  const toolbar = document.createElement("div");
  toolbar.className = "chat-toolbar";
  const utilities = document.createElement("div");
  utilities.className = "chat-composer-utilities";
  const routing = document.createElement("div");
  routing.className = "chat-composer-routing";
  modelLabel.classList.add("chat-model-pill");
  const composerTools = document.createElement("details");
  composerTools.className = "composer-tools";
  const toolsLabel = document.createElement("summary");
  toolsLabel.append(createIcon("M3 4h10M3 8h10M3 12h10M6 2.5v3M10 6.5v3M6 10.5v3"), toolLabel("Tools"));
  toolsLabel.setAttribute("aria-label", "Tools");
  const toolsMenu = document.createElement("div");
  toolsMenu.className = "composer-tools-menu";
  const livePreviewButton = document.createElement("button");
  livePreviewButton.type = "button";
  livePreviewButton.className = "chat-team-button";
  livePreviewButton.textContent = "Live preview";
  livePreviewButton.addEventListener("click", () => { void chatPreview.start(); });
  /*
   * Each tool as a menu row: icon, name, and what it does. Reported 2026-10-27: the rows
   * sat at different indents and the voice button was a lone microphone with no name.
   */
  const toolRow = (button: HTMLButtonElement, icon: IconNode, label: string, hint: string): HTMLButtonElement => {
    button.className = button.className.replace("chat-team-button", "composer-tools-item");
    button.setAttribute("role", "menuitem");
    const text = document.createElement("span");
    text.className = "composer-tools-text";
    const name = document.createElement("span");
    name.className = "composer-tools-name";
    name.textContent = label;
    const detail = document.createElement("span");
    detail.className = "composer-tools-hint";
    detail.textContent = hint;
    text.append(name, detail);
    button.replaceChildren(createIcon(icon), text);
    return button;
  };
  toolsMenu.setAttribute("role", "menu");
  toolsMenu.append(
    // On the web, a static site previews from the tab's own files (browserHost/liveServer.ts).
    toolRow(livePreviewButton, AppWindow, "Live preview", isWebSurface() ? "See the page as you build it" : "Run the project and watch it update"),
    ...(aiTeamAvailable ? [toolRow(manualTeam, Users, "Team", "Split this task across AI roles")] : []),
    toolRow(scheduleMessage, CalendarClock, "Schedule", "Send this message later"),
    toolRow(voiceButton, Mic, "Dictate", "Speak instead of typing"),
  );
  /*
   * Sleep or shut down once every chat has finished (main/powerAfterTasks.ts). It lives here,
   * next to the other things you set up before handing over a job, and its hint says what
   * is armed so the menu doubles as the status. Hidden where there is no computer to sleep.
   */
  const powerButton = document.createElement("button");
  powerButton.type = "button";
  powerButton.className = "chat-team-button";
  powerButton.title = "Sleep, lock or shut down the computer when the assistant finishes";
  powerButton.addEventListener("click", () => { void openPowerDialog(); });
  const paintPower = (state: PowerStateView): void => {
    // The browser host reports Linux, so the main process may think sleep is possible: not on the web.
    powerButton.hidden = !state.supported || isWebSurface();
    toolRow(powerButton, Moon, "When done", powerChipText(state) ?? "Sleep or shut down after the task");
    powerButton.classList.toggle("composer-tools-item-armed", state.action !== "nothing");
  };
  toolsMenu.append(powerButton);
  /* Phone link (main/phoneLink.ts): chat with this computer from a phone. The hint is its status. */
  const phoneButton = document.createElement("button");
  phoneButton.type = "button";
  phoneButton.className = "chat-team-button";
  phoneButton.title = "Chat with this computer from your phone";
  phoneButton.addEventListener("click", () => { void openPhoneLinkDialog(); });
  const paintPhone = (state: PhoneLinkStateView | null | undefined): void => {
    if (!state) return;
    phoneButton.hidden = state.status === "unsupported";
    toolRow(phoneButton, Smartphone, "Phone link", phoneMenuHint(state));
    phoneButton.classList.toggle("composer-tools-item-armed", state.enabled);
  };
  toolsMenu.append(phoneButton);
  paintPhone({ fullControl: false, enabled: false, status: isWebSurface() ? "unsupported" : "off", detail: "", phones: [], pageUrl: "", pairUrl: "", deviceName: "" });
  void window.adcode.phone?.state().then(paintPhone, () => undefined);
  window.adcode.phone?.onChanged(paintPhone);
  paintPower({ supported: !isWebSurface(), platform: "", action: "nothing", repeat: "once", graceSeconds: 60, actions: [], countdown: null, lastOutcome: null });
  const paintIfState = (state: PowerStateView | null | undefined): void => { if (state) paintPower(state); };
  void window.adcode.power?.state().then(paintIfState, () => undefined);
  window.adcode.power?.onChanged(paintIfState);
  composerTools.append(toolsLabel, toolsMenu);
  /*
   * Fit the menu in what can actually show it. It opens upward at its full height, so with the
   * box near the top - a short window, or the composer high in a new chat - the first rows went
   * under the title bar, clipped by the chat card (reported 2026-12-04). The visible area is
   * the window cut down by every ancestor that clips (the card, the scrolling transcript area).
   * Open toward the side with more of it; when one column is still too tall, lay the rows out
   * in two or three columns - wider, not scrolling, so every tool stays in sight (the owner's
   * call, 2026-12-04). Only a window too small even for that scrolls, as a last resort.
   */
  const visibleBox = (from: Element): { top: number; bottom: number; left: number; right: number } => {
    let top = 0;
    let bottom = window.innerHeight;
    let left = 0;
    let right = window.innerWidth;
    for (let node = from.parentElement; node !== null; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.overflowY === "visible" && style.overflowX === "visible") continue;
      const rect = node.getBoundingClientRect();
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
      left = Math.max(left, rect.left);
      right = Math.min(right, rect.right);
    }
    return { top, bottom, left, right };
  };
  const fitToolsMenu = (): void => {
    toolsMenu.classList.remove("composer-tools-menu-below");
    toolsMenu.style.maxHeight = "";
    toolsMenu.style.removeProperty("--tools-columns");
    toolsMenu.style.removeProperty("--tools-rows");
    toolsMenu.dataset["columns"] = "1";
    const bounds = visibleBox(composerTools);
    const anchor = toolsLabel.getBoundingClientRect();
    const gap = 8;
    const above = anchor.top - bounds.top - gap;
    const below = bounds.bottom - anchor.bottom - gap;
    const oneColumnWidth = toolsMenu.getBoundingClientRect().width;
    const across = bounds.right - toolsMenu.getBoundingClientRect().left - gap;
    let columns = 1;
    // More columns while the tallest side is still too short and the next width still fits.
    while (toolsMenu.scrollHeight > Math.max(above, below) && columns < 3 && oneColumnWidth * (columns + 1) <= across) {
      columns += 1;
      toolsMenu.dataset["columns"] = String(columns);
      toolsMenu.style.setProperty("--tools-columns", String(columns));
      // Down each column first, so the order reads as it did in one column.
      const shown = [...toolsMenu.children].filter((item) => !(item as HTMLElement).hidden).length;
      toolsMenu.style.setProperty("--tools-rows", String(Math.ceil(shown / columns)));
    }
    const wanted = toolsMenu.scrollHeight;
    const openBelow = wanted > above && below > above;
    toolsMenu.classList.toggle("composer-tools-menu-below", openBelow);
    const room = Math.floor(openBelow ? below : above);
    if (wanted > room) toolsMenu.style.maxHeight = `${Math.max(room, 120).toString()}px`;
  };
  composerTools.addEventListener("toggle", () => { if (composerTools.open) fitToolsMenu(); });
  toolsMenu.addEventListener("click", () => { composerTools.open = false; });
  document.addEventListener("pointerdown", event => {
    if (event.target instanceof Node && !composerTools.contains(event.target)) composerTools.open = false;
  });
  composerTools.addEventListener("keydown", event => {
    if (event.key === "Escape" && composerTools.open) { event.stopPropagation(); composerTools.open = false; toolsLabel.focus(); }
  });
  const liveButton = document.createElement("button");
  liveButton.type = "button";
  liveButton.className = "chat-team-button chat-live-button";
  liveButton.append(createIcon(Users), toolLabel("Live"));
  liveButton.title = "Start or join a live project session";
  liveButton.setAttribute("aria-label", "Live project session");
  liveButton.setAttribute("aria-expanded", "false");
  const liveBadge = document.createElement("span");
  liveBadge.className = "chat-live-badge";
  liveBadge.hidden = true;
  liveButton.append(liveBadge);
  liveButton.addEventListener("click", () => {
    liveDock.toggle();
    liveButton.setAttribute("aria-expanded", String(!liveDock.element.hidden));
  });
  liveDock.onChange((state) => {
    liveButton.dataset["live"] = String(state.live);
    liveButton.setAttribute("aria-expanded", String(state.open));
    // Unread room messages win the badge: who is online can wait, someone talking to you cannot.
    const unread = state.unread > 0 && !state.open;
    liveBadge.dataset["unread"] = String(unread);
    liveBadge.hidden = !unread && (!state.live || state.online === 0);
    liveBadge.textContent = unread ? String(Math.min(state.unread, 99)) : String(state.online);
    liveButton.title = state.live
      ? `Live project · ${String(state.online)} online · ${String(state.working)} working${unread ? ` · ${String(state.unread)} unread` : ""}`
      : "Start or join a live project session";
  });
  /* ── What the composer remembers (composerMemory.ts), side chats and /goal (goalMode.ts) ── */

  // Stash: put this prompt aside for later and clear the composer; bring one back any time.
  const stashMenu = createContextMenu(document.body);
  attachContextMenuDismissal(stashMenu, () => input.focus());
  function stashPrompt(text = input.value): void {
    if (text.trim().length === 0 && pending.length === 0) {
      openStash();
      return;
    }
    const { droppedAttachments } = addToStash(browserStore, {
      text,
      attachments: pending.map(({ name, kind, mediaType, data }) => ({ name, kind, mediaType, data })),
    });
    input.value = "";
    autogrowComposer();
    clearAttachments();
    saveDraftNow();
    complain(droppedAttachments
      ? "Stashed the text; its attachments were too large to keep. Tools > Stashed prompts brings it back."
      : "Stashed. Tools > Stashed prompts, or /stash, brings it back.");
  }
  function restoreStash(item: StashedPrompt): void {
    const taken = takeFromStash(browserStore, item.id);
    if (taken === null) return;
    // Whatever is already in the composer stays, above the restored prompt.
    input.value = input.value.trim().length === 0 ? taken.text : `${input.value}\n\n${taken.text}`;
    autogrowComposer();
    for (const attachment of taken.attachments) {
      if (attachment.kind === "text") {
        addTextContext(attachment.name, attachment.data);
        continue;
      }
      pending = [...pending, {
        id: `stash-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        name: attachment.name,
        kind: attachment.kind as PendingAttachment["kind"],
        mediaType: attachment.mediaType,
        size: Math.round(attachment.data.length * 0.75),
        previewUrl: attachment.kind === "image" ? `data:${attachment.mediaType};base64,${attachment.data}` : "",
        data: attachment.data,
      }];
    }
    renderAttachments();
    input.focus();
  }
  function openStash(anchor: HTMLElement = input): void {
    const stash = readStash(browserStore);
    if (stash.length === 0) {
      complain("Nothing stashed yet. Tools > Stash prompt puts what you are writing aside for later.");
      return;
    }
    if (stash.length === 1 && input.value.trim().length === 0 && pending.length === 0) {
      restoreStash(stash[0]!);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    stashMenu.open(rect.left, rect.top - 4, [
      { kind: "heading", label: "Stashed prompts" },
      ...stash.map((item) => ({ label: stashLabel(item), run: () => restoreStash(item) })),
    ], () => undefined, { prefer: "above" });
  }

  /*
   * Drafts, per conversation: a reload, a crash or a switch to another chat keeps what you were
   * writing, and coming back with an empty composer puts it back.
   */
  function saveDraftNow(): void {
    if (draftTimer !== null) {
      window.clearTimeout(draftTimer);
      draftTimer = null;
    }
    if (input.value === savedDraft) return;
    savedDraft = input.value;
    writeDraft(browserStore, draftChat, input.value);
  }
  /** The composer now belongs to another conversation: keep this one's draft, offer that one's. */
  function moveDraftTo(sessionId: string | null): void {
    saveDraftNow();
    draftChat = draftKey(sessionId);
    if (input.value.trim().length === 0) {
      const text = readDraft(browserStore, draftChat);
      if (text !== null) {
        input.value = text;
        autogrowComposer();
      }
    }
    savedDraft = input.value;
  }
  /**
   * Opening another saved chat (1 December 2026): the box's words are saved as the draft of the
   * chat they were typed in, and the box shows the opened chat's draft, or nothing. Before this
   * the words followed you into whichever chat you opened next.
   */
  function swapDraftTo(sessionId: string): void {
    saveDraftNow();
    draftChat = draftKey(sessionId);
    input.value = readDraft(browserStore, draftChat) ?? "";
    autogrowComposer();
    savedDraft = input.value;
  }
  input.addEventListener("input", () => {
    if (draftTimer !== null) window.clearTimeout(draftTimer);
    draftTimer = window.setTimeout(saveDraftNow, 400);
  });
  // Sending, queueing and stashing empty the box without an input event, and a new chat gets
  // its id after the first send: a light tick keeps the draft in step with both.
  window.setInterval(() => {
    const key = draftKey(activeSessionId);
    if (key === draftChat) { saveDraftNow(); return; }
    if (input.value.trim().length > 0) {
      // The words in the box go with the conversation that is now shown.
      writeDraft(browserStore, draftChat, "");
      draftChat = key;
      savedDraft = "";
      saveDraftNow();
    } else moveDraftTo(activeSessionId);
  }, 2_000);
  window.addEventListener("beforeunload", saveDraftNow);
  window.setTimeout(() => moveDraftTo(activeSessionId), 0);

  // Big pastes become an attachment; Ctrl+Shift+V (Cmd+Shift+V) keeps one in the text.
  let pasteInline = false;
  let pasteCount = 0;
  input.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "v") {
      pasteInline = true;
      window.setTimeout(() => { pasteInline = false; }, 1_000);
    }
  }, true);
  /** True when the paste was taken as an attachment. */
  function takeBigPaste(text: string): boolean {
    const inline = pasteInline;
    pasteInline = false;
    if (!pasteBecomesAttachment(text, inline)) return false;
    pasteCount += 1;
    const name = pasteName(text, pasteCount);
    if (!addTextContext(name, text)) return true;
    const size = `${Math.round(new Blob([text]).size / 1024).toLocaleString()} KB`;
    complain(text.length > MAX_TEXT_CHARS
      ? `Pasted ${size} as ${name}; the first ${MAX_TEXT_CHARS.toLocaleString()} characters go to the model. Ctrl+Shift+V pastes into the box instead.`
      : `Pasted ${size} as ${name} so the box stays quick. Ctrl+Shift+V pastes into the box instead.`);
    return true;
  }

  /*
   * Side chats (/btw): ask about this conversation without adding to it. A copy of the chat
   * answers in its own tab while this one keeps working, and History keeps both.
   */
  async function sideChat(question: string): Promise<void> {
    const words = question.trim();
    if (words.length === 0) {
      complain("Type your question after /btw, for example: /btw why did it choose SQLite?");
      return;
    }
    if (activeSessionId === null) {
      complain("Send a message first: a side chat starts from what this conversation already knows.");
      return;
    }
    if (lineageParentId !== null) {
      complain("Side chats start from a main conversation. Open its parent to ask on the side.");
      return;
    }
    if (reading.size > 0) {
      complain(`Still reading ${[...reading].join(", ")} - ask again in a moment.`);
      return;
    }
    const parentId = activeSessionId;
    // What was attached with the question goes with it. Taken now: opening the side chat
    // swaps the composer over, and the pictures went nowhere.
    const attachments = pending;
    const child = await window.adcode.chat.fork(parentId, { side: true }).catch(() => null);
    if (child === null) {
      complain("No side chat: a conversation keeps up to six forks and side chats. Remove one from History first.");
      return;
    }
    if (pending === attachments) clearAttachments();
    const flat = words.replace(/\s+/g, " ");
    await window.adcode.chat.rename(child.id, `Side: ${flat.length > 60 ? `${flat.slice(0, 59)}…` : flat}`).catch(() => undefined);
    saved = soloChats(await chatSessions());
    collapsedForks.delete(parentId);
    renderHistory();
    await resume(child.id);
    if (activeSessionId !== child.id) return;
    sendQueued({ id: -1, text: words, attachments: [...attachments] });
    complain("Side chat: it answers without touching the main chat's work, which keeps going. Its link is at the top of this chat.");
  }

  /* /goal: keep working, turn after turn, until the goal is met (goalMode.ts). */
  function currentGoal(): GoalState | null {
    return goals.get(draftKey(activeSessionId)) ?? null;
  }
  function setGoal(state: GoalState | null): void {
    const key = draftKey(activeSessionId);
    if (state === null) goals.delete(key);
    else goals.set(key, state);
    paintGoal();
  }
  function goalButton(label: string, run: () => void): HTMLButtonElement {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "ghost-button chat-goal-action";
    node.textContent = label;
    node.addEventListener("click", run);
    return node;
  }
  function paintGoal(): void {
    const goal = currentGoal();
    goalStrip.hidden = goal === null;
    goalStrip.replaceChildren();
    if (goal === null) return;
    goalStrip.dataset["status"] = goal.status;
    const text = document.createElement("span");
    text.className = "chat-goal-text";
    text.textContent = `Goal: ${goal.goal}`;
    text.title = goal.goal;
    const state = document.createElement("span");
    state.className = "chat-goal-state";
    state.textContent = goalSummary(goal);
    goalStrip.append(createIcon(Target), text, state);
    if (goal.status === "working") goalStrip.append(goalButton("Pause", () => setGoal(pauseGoal(goal, "paused by you"))));
    else if (goal.status !== "met") goalStrip.append(goalButton("Resume", () => runGoalCommand("resume")));
    goalStrip.append(goalButton(goal.status === "met" ? "Dismiss" : "Clear", () => setGoal(null)));
  }
  /** Send a goal turn without touching the composer: what the person is typing stays theirs. */
  function sendGoalTurn(text: string): void {
    if (sendButton.dataset["mode"] === "stop") {
      followUps.add(text, []);
      complain("The goal starts when the current turn finishes.");
      return;
    }
    sendQueued({ id: -1, text, attachments: [] });
  }
  function runGoalCommand(rest: string): void {
    const command = parseGoalCommand(rest);
    const goal = currentGoal();
    switch (command.kind) {
      case "show":
        complain(goal === null ? "No goal set. Type /goal and what done means, for example: /goal all tests in src/api pass." : `Goal: ${goal.goal} - ${goalSummary(goal)}`);
        return;
      case "clear":
        setGoal(null);
        complain(goal === null ? "There was no goal to clear." : "Goal cleared.");
        return;
      case "pause":
        if (goal === null) complain("There is no goal to pause.");
        else setGoal(pauseGoal(goal, "paused by you"));
        return;
      case "resume": {
        if (goal === null) { complain("There is no goal to resume. Set one with /goal and what done means."); return; }
        if (goal.status === "met") { complain("That goal is already met. Set a new one with /goal."); return; }
        const resumed = resumeGoal(goal);
        setGoal(resumed);
        sendGoalTurn(goalContinuePrompt(resumed));
        return;
      }
      case "set":
        setGoal(newGoal(command.goal, activeSessionId));
        sendGoalTurn(goalStartPrompt(command.goal));
        return;
    }
  }
  /** A turn ended: judge the reply against the goal, and send the next turn when it made progress. */
  function continueGoal(reply: string): void {
    const key = draftKey(activeSessionId);
    let goal = goals.get(key);
    if (goal === undefined && activeSessionId !== null) {
      // Set in a chat that had no id yet: it belongs to the conversation that answered.
      const unnamed = goals.get(draftKey(null));
      if (unnamed !== undefined && unnamed.sessionId === null) {
        goals.delete(draftKey(null));
        goal = unnamed;
      }
    }
    if (goal === undefined) return;
    const next = afterGoalTurn(goal, reply, { queued: followUps.items().length > 0, sessionId: activeSessionId });
    goals.set(key, next.state);
    paintGoal();
    if (next.state.status === "met" && goal.status !== "met") complain("Goal met.");
    if (next.send === null) return;
    const text = next.send;
    window.setTimeout(() => {
      if (draftKey(activeSessionId) === key && sendButton.dataset["mode"] !== "stop" && goals.get(key)?.status === "working") sendQueued({ id: -1, text, attachments: [] });
    }, 600);
  }
  /** The person stepped in, or the turn failed: a working goal waits for /goal resume. */
  function holdGoal(reason: string): void {
    const goal = currentGoal();
    if (goal !== null && goal.status === "working") setGoal(pauseGoal(goal, reason));
  }

  function toolShortcut(label: string, icon: IconNode, hint: string, run: () => void): HTMLButtonElement {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "chat-team-button";
    node.addEventListener("click", run);
    return toolRow(node, icon, label, hint);
  }
  const typeCommand = (command: string): void => {
    input.value = `/${command} ${input.value.trim()}`.trimEnd() + " ";
    autogrowComposer();
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  };
  toolsMenu.append(
    toolShortcut("Goal", Target, "Keep going until it is done: /goal", () => typeCommand("goal")),
    toolShortcut("Side chat", MessagesSquare, "Ask without adding to it: /btw", () => typeCommand("btw")),
    toolShortcut("Run in parallel", Rows3, "Several agents at once: /parallel", () => openRunParallel(input.value)),
    toolShortcut("Running now", Activity, "Every agent at work: /running", () => runningNow.open()),
    toolShortcut("Stash prompt", Archive, "Put this prompt aside for later", () => stashPrompt()),
    toolShortcut("Stashed prompts", ArchiveRestore, "Bring back a prompt you put aside", () => openStash(toolsLabel)),
  );

  // A live session is shared with other people over this computer's connection: a desktop
  // feature, like Team, so the web composer has no Live button.
  utilities.append(attachButton, attachContext, ...(isWebSurface() ? [] : [liveButton]), composerTools);
  routing.append(modePill, modelLabel, sendButton);
  toolbar.append(utilities, routing);
  const composerFooter = document.createElement("div");
  composerFooter.className = "chat-composer-footer";
  const disclaimer = document.createElement("span");
  disclaimer.className = "chat-disclaimer";
  disclaimer.textContent = "Enter to send · Shift+Enter for a new line";
  const composerHelp = document.createElement("button");
  composerHelp.type = "button";
  composerHelp.className = "composer-help";
  composerHelp.textContent = "?";
  composerHelp.title = "Keyboard shortcuts · / commands · @ files";
  composerHelp.setAttribute("aria-label", "Composer keyboard shortcuts");
  composerHelp.setAttribute("aria-haspopup", "menu");
  composerHelp.setAttribute("aria-expanded", "false");
  const helpMenu = createContextMenu(document.body);
  attachContextMenuDismissal(helpMenu, () => composerHelp.focus());
  composerHelp.addEventListener("click", () => {
    const rect = composerHelp.getBoundingClientRect();
    composerHelp.setAttribute("aria-expanded", "true");
    helpMenu.open(rect.left, rect.top - 4, [
      { kind: "heading", label: "Enter · send message" },
      { kind: "heading", label: "Shift+Enter · new line" },
      { kind: "heading", label: "↑ · reuse your last prompt" },
      { kind: "heading", label: "Ctrl+Shift+V · paste a big text into the box" },
      { kind: "heading", label: "/goal · keep going until it is done" },
      { kind: "heading", label: "/btw · ask on the side" },
      { kind: "heading", label: "/stash · put this prompt aside" },
      { kind: "separator" },
      { label: "Browse commands", accelerator: "/", run: () => api.openComposerMenu("/") },
      { label: "Add a project file", accelerator: "@", run: () => api.openComposerMenu("@") },
    ], () => composerHelp.setAttribute("aria-expanded", "false"), { prefer: "above" });
  });
  const composerHints = document.createElement("div");
  composerHints.className = "composer-hints";
  workspaceChips = createWorkspaceChips({
    currentFolder: () => currentFolderRoot,
    openFolderAt: async (root) => { await deps.openFolderAt?.(root); },
    pickFolder: () => deps.switchFolder?.(),
    openTasks: () => openTasksPopup(),
    // Any working chat, not just this one: a background chat may be editing this folder, and a
    // run does not say which folder it is in. The phone's folder switch has the same rule.
    busy: () => card.dataset["working"] === "true" || runningChats.size > 0,
    ...(deps.promptText === undefined ? {} : { promptText: deps.promptText }),
    notify: (message) => complain(message, 4000),
  });
  composerHints.append(workspaceChips.element, fullAccessShield, composerHelp, disclaimer);
  // How full the model's context is, and the way to make room on purpose.
  const meterMenu = createContextMenu(document.body);
  attachContextMenuDismissal(meterMenu, () => contextMeter.element.focus());
  let lastUsage: AiContextUsageView | null = null;
  let contextRequest = 0;
  const contextMeter = createContextMeter((trigger) => {
    trigger.setAttribute("aria-expanded", "true");
    const rect = trigger.getBoundingClientRect();
    meterMenu.open(rect.left, rect.top - 4, [
      ...(lastUsage === null ? [] : [{ kind: "heading" as const, label: contextMeterModel(lastUsage).amount }]),
      { label: "Compact now", run: () => void compactNow() },
      { label: "View summary", disabled: currentSummary === null, run: () => viewSummary() },
      { kind: "separator" as const },
      { label: "Usage by model…", run: () => void openUsageDialog() },
      { label: "Auto-compact settings", run: () => deps.openSettings?.("adcode.ai.autoCompact") },
    ], () => trigger.setAttribute("aria-expanded", "false"), { prefer: "above" });
  });
  function refreshContextMeter(): void {
    const mine = ++contextRequest;
    void window.adcode.ai.contextUsage().then((usage) => {
      if (mine !== contextRequest) return;
      lastUsage = usage;
      contextMeter.update(usage);
    }, () => undefined);
  }
  const meters = document.createElement("div");
  meters.className = "composer-meters";
  meters.setAttribute("role", "group");
  meters.setAttribute("aria-label", "Context and AI usage");
  meters.append(contextMeter.element);
  composerFooter.append(composerHints, meters);
  refreshContextMeter();
  window.adcode.chat.onChanged((session) => {
    // Whichever conversation is current now - possibly a new one started in the other window.
    currentSummary = session?.summary?.text ?? null;
    refreshContextMeter();
    usagePopover.refresh();
  });
  // A phone renamed or deleted a chat through Phone link: History shows it at once.
  window.adcode.chat.onListChanged?.(() => { void refreshHistory(); });
  void window.adcode.chat.current().then((session) => {
    currentSummary = session?.summary?.text ?? null;
  }, () => undefined);
  const composerMain = document.createElement("div");
  composerMain.className = "chat-composer-main";
  composerMain.append(goalStrip, queueStrip, input, attachmentStrip, composerNotice, toolbar, composerFooter);
  composer.append(composerMain, liveDock.element, filePicker);

  /* ── Typed menus: `/` runs a command, `@` adds a file ─────────────────── */

  const composerMenu = createComposerMenu();
  composer.append(composerMenu.element);
  input.setAttribute("aria-controls", composerMenu.element.id);
  let menuTrigger: MenuTrigger | null = null;
  let mentionGeneration = 0;

  /** Swap the typed `/query` or `@query` for `insert`, leaving the caret after it. */
  function applyTrigger(insert: string): void {
    if (menuTrigger === null) return;
    const caret = input.selectionStart ?? input.value.length;
    const next = replaceTrigger(input.value, caret, menuTrigger, insert);
    input.value = next.text;
    input.setSelectionRange(next.caret, next.caret);
    menuTrigger = null;
    composerMenu.hide();
    autogrowComposer();
    input.focus();
  }

  /**
   * An action command, picked or typed. `rest` is whatever followed it: `/team add a cart`
   * sets up a Team for that task, `/new fix the header` starts over and sends it.
   */
  function runSlashAction(id: string, rest = ""): void {
    switch (id) {
      case "new":
        resetButton.click();
        if (rest.length > 0) api.ask(rest);
        return;
      case "history": historyButton.click(); return;
      case "model": deps.openConnect(); return;
      case "preview": void chatPreview.start(); return;
      case "team": api.openTeamSetup(); return;
      case "schedule": api.openScheduleComposer(); return;
      case "compact": void compactNow(rest.length > 0 ? rest : undefined); return;
      case "sleep": void openPowerDialog(); return;
      case "phone": void openPhoneLinkDialog(); return;
      case "goal": runGoalCommand(rest); return;
      case "btw": void sideChat(rest); return;
      case "stash": if (rest.length > 0) stashPrompt(rest); else openStash(); return;
      case "usage": void openUsageDialog(); return;
      case "parallel": openRunParallel(rest.length > 0 ? rest : input.value); return;
      case "running": runningNow.open(); return;
    }
  }

  const DIFF_CHIP = "uncommitted-changes.diff";

  /** Put `git diff HEAD` in the conversation as a chip, once; false when there is nothing to show. */
  async function attachUncommittedDiff(): Promise<boolean> {
    if (pending.some((item) => item.name === DIFF_CHIP)) return true;
    const diff = await (deps.uncommittedDiff?.() ?? Promise.resolve("")).catch(() => "");
    if (diff.trim().length === 0) {
      complain("No uncommitted changes to look at: git diff HEAD is empty.");
      input.focus();
      return false;
    }
    return addTextContext(DIFF_CHIP, diff);
  }

  async function runSlashCommand(command: SlashCommand, autoSend = false): Promise<void> {
    applyTrigger("");
    // Picked from the menu, an action never sends a draft: what else is in the composer stays.
    if (command.kind === "action") {
      // These need words after them: put the command in the composer to finish.
      if (command.id === "goal" || command.id === "btw") {
        input.value = `/${command.id} ${input.value.trim()}`.trimEnd() + " ";
        autogrowComposer();
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
        return;
      }
      if (command.id === "stash") { stashPrompt(); return; }
      runSlashAction(command.id);
      return;
    }
    if (command.kind === "diff" && !(await attachUncommittedDiff())) return;
    // The composer keeps the short `/fix`: the message reads as typed in the conversation and
    // its title, and the model is given the command's full instruction when it is sent.
    const rest = input.value.trim();
    input.value = `/${command.id} ${rest}`;
    const end = input.value.length;
    input.setSelectionRange(end, end);
    autogrowComposer();
    input.focus();
    // /review and /commit are complete with the diff alone: picked with nothing else typed,
    // they go at once. (Typed out, `/review focus on auth` still says what to look at.)
    if (autoSend || (command.kind === "diff" && rest.length === 0)) submit();
  }

  async function chooseMention(path: string): Promise<void> {
    applyTrigger(`@${path} `);
    const text = await (deps.readMention?.(path) ?? Promise.resolve(null)).catch(() => null);
    if (text === null) {
      complain(`${path} could not be read here; the assistant can still open it with its tools.`);
      return;
    }
    addTextContext(path, text);
  }

  function refreshComposerMenu(): void {
    const caret = input.selectionStart ?? input.value.length;
    const trigger = input.selectionStart === input.selectionEnd ? menuTriggerAt(input.value, caret) : null;
    menuTrigger = trigger;
    if (trigger === null) {
      composerMenu.hide();
      return;
    }
    if (trigger.kind === "slash") {
      composerMenu.show("Commands", matchSlashCommands(trigger.query).map((command) => ({
        label: `/${command.id}`,
        detail: command.hint,
        run: () => void runSlashCommand(command),
      })));
      return;
    }
    const mentionFiles = deps.mentionFiles;
    if (mentionFiles === undefined) {
      composerMenu.hide();
      return;
    }
    const generation = ++mentionGeneration;
    void mentionFiles(trigger.query).then((files) => {
      if (generation !== mentionGeneration || menuTrigger?.kind !== "mention") return;
      composerMenu.show("Add a file to the conversation", files.slice(0, 8).map((path) => ({
        label: path.split(/[\\/]/).pop() || path,
        detail: path,
        run: () => void chooseMention(path),
      })));
    }, () => composerMenu.hide());
  }

  input.addEventListener("input", refreshComposerMenu);
  input.addEventListener("click", refreshComposerMenu);
  input.addEventListener("keyup", (event) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) refreshComposerMenu();
  });
  input.addEventListener("blur", () => window.setTimeout(() => {
    if (document.activeElement !== input) composerMenu.hide();
  }, 150));

  /* Prompt history: ↑ in an empty composer brings back what you sent before. */

  const PROMPT_HISTORY_KEY = "adcode.chat.promptHistory";
  let promptHistory: string[] = [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PROMPT_HISTORY_KEY) ?? "[]");
    if (Array.isArray(stored)) promptHistory = stored.filter((entry): entry is string => typeof entry === "string").slice(-50);
  } catch {
    // Recall is a convenience; an unreadable store starts it empty.
  }
  let historyIndex: number | null = null;
  let draftBeforeRecall = "";
  input.addEventListener("input", () => { historyIndex = null; });

  function recallPrompt(direction: -1 | 1): boolean {
    if (promptHistory.length === 0) return false;
    if (historyIndex === null) {
      if (direction === 1) return false;
      draftBeforeRecall = input.value;
      historyIndex = promptHistory.length;
    }
    const next = historyIndex + direction;
    if (next < 0) return true;
    if (next >= promptHistory.length) {
      historyIndex = null;
      input.value = draftBeforeRecall;
    } else {
      historyIndex = next;
      input.value = promptHistory[next] ?? "";
    }
    autogrowComposer();
    const end = input.value.length;
    input.setSelectionRange(end, end);
    return true;
  }

  function rememberSent(text: string): void {
    promptHistory = rememberPrompt(promptHistory, text);
    historyIndex = null;
    try {
      localStorage.setItem(PROMPT_HISTORY_KEY, JSON.stringify(promptHistory));
    } catch {
      // Optional storage.
    }
  }

  function currentEditorContext(): AiEditorContextView | null {
    try {
      return deps.editorContext?.() ?? null;
    } catch {
      return null;
    }
  }

  const conversation = document.createElement("main");
  conversation.className = "chat-conversation";
  const welcome = document.createElement("section");
  welcome.className = "chat-welcome";
  const welcomeTitle = document.createElement("h2");
  const welcomeMark = createIcon("M8 1.5 9.4 6.6 14.5 8 9.4 9.4 8 14.5 6.6 9.4 1.5 8 6.6 6.6z");
  welcomeMark.classList.add("chat-welcome-mark");
  const welcomeGreeting = document.createElement("span");
  // Re-read on every empty conversation: the window may have been open since morning.
  const paintGreeting = (): void => {
    const hour = new Date().getHours();
    welcomeGreeting.textContent = hour < 5
      ? "Working late"
      : hour < 12
        ? "Good morning"
        : hour < 18
          ? "Good afternoon"
          : "Good evening";
  };
  paintGreeting();
  welcomeTitle.append(welcomeMark, welcomeGreeting);
  // Buck says hello when a conversation is empty, then settles; click him for a reaction.
  const welcomeBuck = createAdcodeMascot({ mood: "greeting", size: 96, interactive: true, label: "Buck, the ADCode mascot. Activate for a reaction." });
  welcomeBuck.element.classList.add("chat-welcome-buck");
  window.setTimeout(() => welcomeBuck.setMood("idle"), 2600);
  const welcomeText = document.createElement("p");
  welcomeText.textContent = "What can I help you build or change in this project?";
  // A run of days, said once in the greeting: a streak only brings you back if you know of it.
  const welcomeStreak = document.createElement("p");
  welcomeStreak.className = "chat-welcome-streak";
  welcomeStreak.hidden = true;
  const paintStreak = (): void => {
    void window.adcode.aiUsage.read("7d").then((usage) => {
      // An older main process, or a host without usage history, answers without activity.
      const activity = (usage as Partial<typeof usage> | null | undefined)?.activity;
      if (activity === undefined) { welcomeStreak.hidden = true; return; }
      const today = activity.days.at(-1);
      const line = streakLine(activity.currentStreak, (today?.requests ?? 0) > 0);
      welcomeStreak.hidden = line === null;
      welcomeStreak.textContent = line ?? "";
    }).catch(() => { welcomeStreak.hidden = true; });
  };
  paintStreak();

  /*
   * Guided setup, not a feature list: every step is a button that does the
   * thing. The status line mirrors the live connection pill, and the whole
   * block lives inside the welcome section so it leaves with it once the
   * first exchange lands.
   */
  const setupSteps = document.createElement("ol");
  setupSteps.className = "chat-setup-steps";

  const setupConnectItem = document.createElement("li");
  setupConnectItem.className = "chat-setup-step";
  setupConnectItem.style.setProperty("--i", "1");
  const setupConnect = document.createElement("button");
  setupConnect.type = "button";
  setupConnect.className = "chat-send chat-setup-action";
  setupConnect.textContent = "1 · Connect a model";
  setupConnect.addEventListener("click", () => deps.openConnect());
  const setupStatus = document.createElement("span");
  setupStatus.className = "chat-setup-status";
  setupStatus.setAttribute("role", "status");
  setupStatus.textContent = "Checking connection…";
  setupConnectItem.append(setupConnect, setupStatus);

  const setupAskItem = document.createElement("li");
  setupAskItem.className = "chat-setup-step";
  setupAskItem.style.setProperty("--i", "2");
  const setupAsk = document.createElement("button");
  setupAsk.type = "button";
  setupAsk.className = "ghost-button chat-setup-action";
  setupAsk.textContent = "2 · Describe what to build";
  setupAsk.addEventListener("click", () => {
    input.focus();
    autogrowComposer();
  });
  const setupHint = document.createElement("span");
  setupHint.className = "chat-setup-status";
  setupHint.textContent = "Write below, Enter sends";
  setupAskItem.append(setupAsk, setupHint);

  /*
   * Opening a folder is a side door, not step one.
   *
   * It used to lead the list - "1 · Open a project folder" - which asked people who arrived
   * with an idea to go and find a folder first. With no folder open, a request to build
   * something now makes its own project; this is for people who already have one.
   */
  const setupFolderItem = document.createElement("li");
  setupFolderItem.className = "chat-setup-step chat-setup-folder";
  const setupFolder = document.createElement("button");
  setupFolder.type = "button";
  setupFolder.className = "ghost-button chat-setup-action";
  setupFolder.textContent = isWebSurface() ? "Open from GitHub" : "Open an existing folder";
  setupFolder.addEventListener("click", () => deps.switchFolder?.());
  const setupFolderHint = document.createElement("span");
  setupFolderHint.className = "chat-setup-status";
  setupFolderHint.textContent = isWebSurface()
    ? "Optional - work on one of your repositories, or let ADCode make a new project."
    : "Optional - with none open, ADCode makes a project for what you describe.";
  setupFolderItem.append(setupFolder, setupFolderHint);

  setupSteps.append(setupConnectItem, setupAskItem, setupFolderItem);
  /*
   * The other front door for somebody who already uses an AI tool: their chats and accounts
   * are over there. It opens Move in, the same popup the palette and welcome tour use, and
   * it stays visible beside the setup steps because it is a choice, not a missing step.
   */
  const welcomeImport = document.createElement("button");
  welcomeImport.type = "button";
  welcomeImport.className = "chat-welcome-import";
  welcomeImport.hidden = deps.moveIn === undefined;
  const welcomeImportLabel = document.createElement("strong");
  welcomeImportLabel.textContent = "Import from other apps";
  const welcomeImportHint = document.createElement("span");
  welcomeImportHint.textContent = "Bring chats and accounts from Claude Code, Codex, OpenCode and more";
  welcomeImport.append(welcomeImportLabel, welcomeImportHint);
  welcomeImport.setAttribute("aria-label", "Import conversations and accounts from other AI apps");
  welcomeImport.addEventListener("click", () => deps.moveIn?.());
  /*
   * Which steps are still to do. Vibe shows the list only while something is missing -
   * a returning user with a folder and a model should see the prompt, not a checklist.
   * Connecting comes first because it is the one thing that blocks everything else.
   */
  let modelReady: boolean | null = null;
  function paintSetup(): void {
    const hasFolder = currentFolderRoot !== null;
    setupFolderItem.hidden = hasFolder;
    setupConnectItem.hidden = modelReady === true && !hasFolder;
    setupConnectItem.dataset["done"] = String(modelReady === true);
    setupSteps.dataset["needed"] = String(!hasFolder || modelReady === false);
    setupConnect.textContent = modelReady === true ? "1 · AI connected" : "1 · Connect your AI - free";
    setupConnect.className = `${modelReady === true ? "ghost-button" : "chat-send"} chat-setup-action`;
    // Numbered only while there is a step 1 above it.
    setupAsk.textContent = `${setupConnectItem.hidden ? "" : "2 · "}${hasFolder ? "Ask for a change" : "Describe what to build"}`;
    setupAsk.className = `${modelReady === true ? "chat-send" : "ghost-button"} chat-setup-action`;
    welcomeText.textContent = hasFolder
      ? "What can I help you build or change in this project?"
      : isWebSurface()
        ? "What do you want to build? Describe it below - ADCode makes the project and writes the code, right here in your browser."
        : "What do you want to build? Describe it below - ADCode makes the project, writes the code and shows it running.";
    paintStarters(hasFolder);
  }
  const quickActions = document.createElement("div");
  quickActions.className = "chat-quick-actions";
  // A starter that ends in ": " waits for the user's words; a complete one sends at once.
  // Each one heads for a result - none of them is a review step.
  type Starter = { label: string; hint: string; icon: IconSource; prompt?: string; run?: () => void };
  const projectStarters: readonly Starter[] = [
    { label: "Explain this project", hint: "A tour of the codebase", icon: WEB_ICON.book, prompt: "Give me a short tour of this project: what it does, how the code is organised, how to run it, and where a newcomer should start reading." },
    { label: "Build something", hint: "Describe it - ADCode builds it", icon: WEB_ICON.build, prompt: "Build this in my project, then run it and check that it works: " },
    { label: "Fix an error", hint: "Paste it or name the file", icon: WEB_ICON.bug, prompt: "Find the root cause of this error and fix it, then verify the fix: " },
    { label: "Plan new idea", hint: "Scope it before building", icon: WEB_ICON.idea, prompt: "Plan this idea for my project. Identify the files, risks, and a way to verify the result: " },
    ...(aiTeamAvailable ? [{ label: "Multitask", hint: "Set up an AI team", icon: WEB_ICON.share, run: () => api.openTeamSetup() }] : []),
  ];
  // With no folder open, the starters are things to build: each one makes its own project.
  const ideaStarters: readonly Starter[] = [
    { label: "Landing page", hint: "For a business or an idea", icon: WEB_ICON.preview, prompt: "Build a landing page for my small business, with a hero section, services, testimonials and a contact form." },
    { label: "Snake game", hint: "Plays in the browser", icon: WEB_ICON.game, prompt: "Build a snake game in the browser with a score, a high score and a restart button." },
    { label: "To-do app", hint: "Saved in the browser", icon: WEB_ICON.todo, prompt: "Build a to-do app where I can add, tick off and delete tasks, saved in the browser." },
    { label: "Portfolio", hint: "About, projects, contact", icon: WEB_ICON.person, prompt: "Build a personal portfolio site with an about section, my projects and a way to contact me." },
    { label: "Something else", hint: "Describe it - ADCode builds it", icon: WEB_ICON.spark, prompt: "Build this, then open it in the preview: " },
  ];
  /*
   * "Continue" - the conversation this project was left on, first among the starters.
   *
   * Five of the first 419 installs ever came back, and the ones that did reopened to a
   * greeting and four generic starters, with the work they had been doing one click away
   * in a sidebar list. Picking up where you left off is the reason to come back, so it is
   * the first thing offered.
   */
  const continueAction = document.createElement("button");
  continueAction.type = "button";
  continueAction.className = "chat-quick-action chat-quick-continue";
  continueAction.hidden = true;
  let continueId: string | null = null;
  continueAction.addEventListener("click", () => {
    if (continueId !== null) void resume(continueId);
  });
  async function paintContinue(): Promise<void> {
    if (currentFolderRoot === null) {
      continueAction.hidden = true;
      return;
    }
    try {
      const sessions = await chatSessions();
      const latest = sessions.find((one) => one.messages.length > 0 && one.id !== activeSessionId) ?? null;
      continueId = latest?.id ?? null;
      continueAction.hidden = latest === null;
      if (latest !== null) {
        const title = latest.title.length > 42 ? `${latest.title.slice(0, 41)}…` : latest.title;
        const hint = document.createElement("small");
        hint.textContent = continueHint(latest.messages, latest.updatedAt, Date.now());
        const label = document.createElement("span");
        label.className = "chat-quick-label";
        label.textContent = `Continue “${title}”`;
        continueAction.replaceChildren(createIcon(WEB_ICON.resume), label, hint);
      }
    } catch {
      continueAction.hidden = true;
    }
  }

  let startersFor: boolean | null = null;
  function paintStarters(hasFolder: boolean): void {
    void paintContinue();
    if (startersFor === hasFolder) return;
    startersFor = hasFolder;
    quickActions.replaceChildren(continueAction);
    for (const [index, starter] of (hasFolder ? projectStarters : ideaStarters).entries()) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "chat-quick-action";
      // Their place in the row, for the arrival stagger in motion.css.
      action.style.setProperty("--i", String(index + 1));
      const label = document.createElement("span");
      label.className = "chat-quick-label";
      label.textContent = starter.label;
      const hint = document.createElement("small");
      hint.textContent = starter.hint;
      action.append(createIcon(starter.icon), label, hint);
      action.addEventListener("click", () => {
        if (starter.run) { starter.run(); return; }
        input.value = starter.prompt ?? "";
        autogrowComposer();
        input.focus();
        if (!input.value.endsWith(": ")) submit();
      });
      quickActions.append(action);
    }
  }
  paintSetup();
  /*
   * The dot field, twice, and small both times. Behind an empty conversation it is a faint,
   * slow backdrop, so a blank chat is a place rather than a void. Along the composer's top
   * edge, while the assistant is generating, the same dots become a line with a light running
   * through it: a second, quieter sign of work beside the "Thinking" line. The canvas draws
   * only while it is on screen (dotField.ts), so it costs nothing once a conversation starts.
   */
  const welcomeField = createDotField({ pitch: 9, mood: "calm" });
  welcomeField.element.classList.add("chat-welcome-field");
  // Where a due card is drawn when the person starts a new chat (notifications.ts placementHost).
  const welcomeAd = document.createElement("div");
  welcomeAd.className = "chat-welcome-ad";
  welcomeAd.dataset["adPlacement"] = "new-chat";
  welcome.append(welcomeField.element, welcomeBuck.element, welcomeTitle, welcomeText, welcomeStreak, setupSteps, welcomeImport, welcomeAd);
  // A canvas field is too short to show anything along a 12px edge, so this one is CSS:
  // a dotted line with a bright band sweeping along it (dotDetails.css).
  const busyDots = document.createElement("span");
  busyDots.className = "chat-busy-dots";
  busyDots.setAttribute("aria-hidden", "true");
  busyDots.append(document.createElement("span"));
  composer.prepend(busyDots);
  const refreshWelcome = (): void => {
    const empty = transcript.childElementCount === 0;
    if (empty) {
      paintGreeting();
      paintStreak();
      void paintContinue();
    }
    welcome.hidden = !empty;
    quickActions.hidden = !empty;
    conversation.dataset["empty"] = String(empty);
    // A cleared transcript has nothing below to jump to. Without this the pill kept its
    // "Jump to latest · 7 new" from the last conversation over a brand-new, empty one.
    if (empty) {
      pendingUnread = 0;
      stickToBottom = true;
    }
    // Once a frame, not once per change: this runs after every row added to the transcript.
    scheduleScrollButton();
  };
  new MutationObserver(refreshWelcome).observe(transcript, { childList: true });
  // Floating "go to bottom" pill, anchored to the conversation above the
  // composer. Hidden while the user is already at the tail; appears with an
  // unread count when streamed content arrives while scrolled up.
  scrollButton = document.createElement("button");
  scrollButton.type = "button";
  scrollButton.className = "chat-scroll-bottom";
  scrollButton.hidden = true;
  scrollButton.setAttribute("aria-label", "Scroll to latest messages");
  const scrollArrow = document.createElement("span");
  scrollArrow.className = "chat-scroll-bottom-arrow";
  scrollArrow.append(createIcon(ArrowDown));
  scrollArrow.setAttribute("aria-hidden", "true");
  scrollButtonLabel = document.createElement("span");
  scrollButtonLabel.className = "chat-scroll-bottom-label";
  scrollButtonLabel.textContent = "Jump to latest";
  const scrollDot = document.createElement("span");
  scrollDot.className = "chat-scroll-bottom-mascot";
  scrollDot.setAttribute("aria-hidden", "true");
  scrollButton.append(scrollDot, scrollButtonLabel, scrollArrow);
  scrollButton.addEventListener("click", () => {
    scrollToEnd(true);
    input.focus({ preventScroll: true });
  });
  transcript.addEventListener("scroll", () => updateScrollButton(), { passive: true });
  conversation.append(memory, connectBanner, welcome, transcript, scrollButton, runningNow.element, sponsorStrip.element, composer, quickActions);
  // The card lines up with the composer under it, in every layout: the strip takes the
  // composer's own left and right insets, so the ad reads as part of the chat, not a slab.
  if (typeof ResizeObserver === "function") {
    const alignStrip = (): void => {
      if (sponsorStrip.element.hidden) return;
      const outer = conversation.getBoundingClientRect();
      const inner = composer.getBoundingClientRect();
      if (inner.width === 0) return;
      sponsorStrip.element.style.paddingLeft = `${String(Math.max(0, Math.round(inner.left - outer.left)))}px`;
      sponsorStrip.element.style.paddingRight = `${String(Math.max(0, Math.round(outer.right - inner.right)))}px`;
    };
    const aligner = new ResizeObserver(alignStrip);
    aligner.observe(conversation);
    aligner.observe(composer);
    aligner.observe(sponsorStrip.element);
    // Read at the bottom, it stays at the bottom when the transcript gets shorter - a sponsored
    // card or a taller composer arriving under it - instead of leaving the newest lines hidden.
    let followedHeight = 0;
    new ResizeObserver(() => {
      const height = transcript.clientHeight;
      if (height === followedHeight) return;
      followedHeight = height;
      if (stickToBottom && transcript.childElementCount > 0) scrollToEnd();
    }).observe(transcript);
  }
  refreshWelcome();
  /*
   * The "is writing" row: what the assistant is doing, for how long, and the way to stop it
   * - in the conversation, where the eye already is, rather than only as the square the send
   * button turns into at the far corner of the composer.
   *
   * The face at work is here: Buck, changing what he is doing with each word. The turn's
   * heading has a Buck of its own, and it steps aside while this row shows (chatControls.css),
   * so one running assistant is still one face, at the foot where the eye rests.
   */
  let appearance: ChatAppearance = chatAppearanceFrom({});
  const working = document.createElement("div");
  working.className = "chat-working";
  working.hidden = true;
  working.setAttribute("role", "status");
  /*
   * A task waiting out a usage limit: a card above the "is writing" row, so the wait reads as
   * what it is - with when it carries on and what ends it sooner - instead of as thinking.
   */
  const limitCard = createLimitPauseCard((action, pause) => {
    if (action === "models") deps.openConnect();
    else void window.open(action === "buy-tokens" ? pause.buyUrl ?? BUY_TOKENS_URL : `${BUY_TOKENS_URL}#plans`, "_blank", "noopener");
  });
  const hideLimitCard = (): void => { if (!limitCard.visible) return; limitCard.hide(); limitCard.element.remove(); };
  const workingText = document.createElement("span");
  workingText.className = "chat-working-text";
  workingText.textContent = "Thinking";
  /*
   * Buck at the foot of the conversation, doing something different with each new word -
   * chin in hand, peering about, typing, joining his brackets into a link, now and then
   * flipping his coin (workingMood). The pixel mosaic he replaces said only "busy".
   */
  const workingMascot = createAdcodeMascot({ mood: "thinking", size: 34 });
  workingMascot.element.classList.add("chat-working-spinner", "chat-working-mascot");
  workingMascot.element.setAttribute("aria-hidden", "true");
  // Ticks every second, so it is kept out of the live region: a screen reader would read it.
  const workingElapsed = document.createElement("span");
  workingElapsed.className = "chat-working-elapsed";
  workingElapsed.setAttribute("aria-hidden", "true");
  const workingStop = document.createElement("button");
  workingStop.type = "button";
  workingStop.className = "chat-working-stop";
  workingStop.title = "Stop this turn (Esc)";
  workingStop.setAttribute("aria-label", "Stop this turn");
  const workingStopIcon = document.createElement("span");
  workingStopIcon.className = "chat-working-stop-icon";
  workingStopIcon.setAttribute("aria-hidden", "true");
  const workingStopKey = document.createElement("kbd");
  workingStopKey.textContent = "Esc";
  workingStopKey.setAttribute("aria-hidden", "true");
  workingStop.append(workingStopIcon, document.createTextNode("Stop"), workingStopKey);
  workingStop.addEventListener("click", () => stopTurn());
  /*
   * ADtention's sponsor line (adtentionLine.ts, 2026-11-29): one labelled line of plain text in
   * this row while the assistant works, asked for only when the row is on screen and no other ad
   * holds the floor, and gone with the row.
   */
  const adtentionLine = createAdtentionLine({
    fetchLine: (sessionId) => window.adcode.ads.adtentionLine(sessionId),
    open: (impressionId) => window.adcode.ads.openAdtentionLine(impressionId),
    workingFor: () => (working.hidden || !working.isConnected ? null : activeSessionId),
    yielding: () => sponsorStrip.element.dataset["yielding"] === "true",
  });
  working.append(workingMascot.element, workingText, workingElapsed, adtentionLine.element, workingStop);
  let workingSince = 0;
  let workingClock: number | null = null;
  function paintElapsed(): void {
    const seconds = Math.max(0, Math.floor((Date.now() - workingSince) / 1_000));
    workingElapsed.textContent = seconds < 60 ? `${String(seconds)}s` : `${String(Math.floor(seconds / 60))}m ${String(seconds % 60).padStart(2, "0")}s`;
    paintWorkingWord();
  }
  /*
   * Thinking and writing wear a changing word ("Pondering", "Making"); a tool run, a limit
   * pause or a stop keeps its own plain label (`setWorkingLabel`).
   */
  let workingPhase: WorkingPhase | null = null;
  let workingPhaseSince = 0;
  const workingSeed = workingWordSeed();
  function paintWorkingWord(): void {
    if (workingPhase === null) return;
    const seconds = (Date.now() - workingPhaseSince) / 1_000;
    const word = workingWord(workingPhase, seconds, workingSeed);
    if (workingText.textContent === word) return;
    workingText.textContent = word;
    workingMascot.setMood(workingMood(workingPhase, seconds, workingSeed));
    // Each word in its own colour, popping in as it arrives (ai.css .chat-working-text[data-tone]).
    workingText.dataset["tone"] = String(workingTone(workingPhase, seconds, workingSeed));
    workingText.classList.remove("is-new");
    // Restarted on the next frame rather than by reading offsetWidth, which laid out the whole
    // transcript every time the word changed.
    requestAnimationFrame(() => workingText.classList.add("is-new"));
  }
  function setWorkingPhase(phase: WorkingPhase): void {
    if (workingPhase !== phase) { workingPhase = phase; workingPhaseSince = Date.now(); }
    paintWorkingWord();
  }
  function setWorkingLabel(text: string, mood: "loading" | "sleeping" | "searching" = "loading"): void {
    workingPhase = null;
    workingText.textContent = text;
    // A plain label (a tool run, a limit pause) says something real: no colour show.
    delete workingText.dataset["tone"];
    workingText.classList.remove("is-new");
    workingMascot.setMood(mood);
  }
  /**
   * A tool at work. Under an open timeline the step already has its own row naming it, so the
   * foot of the turn keeps its changing word and Buck keeps busy instead of repeating the row;
   * with no timeline yet, the row is where the tool is named.
   */
  function setWorkingTool(label: string): void {
    if (working.dataset["activity"] === "open") setWorkingPhase("thinking");
    else setWorkingLabel(label, "searching");
  }

  /* Faces and names on replies, and the reply layout, from Settings > Appearance. */
  const authorMascots: AgentMascot[] = [];
  /** True until the turn's first reply has its author line. */
  let authorPending = true;
  /**
   * The turn's author line, once: above its first block of work or its first reply.
   *
   * While its turn runs the line shows the name only: the face at work is the activity
   * block's mascot, and two faces for one assistant read as two assistants. The face
   * appears when the turn is over, as the signature on the finished reply.
   */
  function ensureAuthor(): void {
    if (!authorPending) return;
    authorPending = false;
    const line = authorLine();
    if (turnActive) line.dataset["live"] = "true";
    if (working.isConnected) transcript.insertBefore(line, working);
    else transcript.append(line);
  }
  function settleAuthorLines(): void {
    for (const line of transcript.querySelectorAll<HTMLElement>(".chat-author[data-live]")) delete line.dataset["live"];
  }
  function authorLine(): HTMLElement {
    const line = document.createElement("div");
    line.className = "chat-author";
    const mascot = createAgentMascot({ look: appearance.look, mood: "happy", size: 18 });
    authorMascots.push(mascot);
    const name = document.createElement("span");
    name.className = "chat-author-name";
    name.textContent = appearance.name;
    line.append(mascot.element, name);
    return line;
  }
  function applyAppearance(next: ChatAppearance): void {
    appearance = next;
    card.dataset["messageStyle"] = next.style;
    card.dataset["avatars"] = String(next.avatars);
    for (let index = authorMascots.length - 1; index >= 0; index -= 1) {
      const mascot = authorMascots[index]!;
      if (!mascot.element.isConnected) authorMascots.splice(index, 1);
      else mascot.setLook(next.look);
    }
    for (const name of transcript.querySelectorAll<HTMLElement>(".chat-author-name")) name.textContent = next.name;
  }
  watchChatAppearance(applyAppearance);

  const inspector = document.createElement("aside");
  inspector.className = "chat-inspector";
  inspector.id = "chat-inspector-panel";
  inspector.setAttribute("aria-label", "AI task inspector");
  const inspectorHeading = document.createElement("h2");
  inspectorHeading.className = "chat-section-heading";
  inspectorHeading.textContent = "Team, schedules and activity";
  inspector.append(inspectorHeading, teamPanel, automationPanel);
  const inspectorListeners: ((open: boolean) => void)[] = [];
  const busyListeners: ((busy: boolean) => void)[] = [];
  let announcedInspector = false;

  const body = document.createElement("div");
  body.className = "chat-body";
  // The inspector is not part of the chat's own layout: the host floats it (see `inspector`).
  body.append(history, conversation);
  card.append(header, body);

  // History floats over the conversation instead of squeezing it, so an open
  // list dims what is behind it. One click on the dimming returns to the
  // conversation - the same dismissal a popup offers.
  const scrim = document.createElement("div");
  scrim.className = "chat-scrim";
  scrim.hidden = true;
  scrim.setAttribute("aria-hidden", "true");
  scrim.addEventListener("click", () => {
    historyOpen = false;
    applyDisclosures();
    input.focus();
  });
  body.prepend(scrim);
  const updateLayout = attachChatLayout(card, body, () => {
    historyOpen = false;
    card.dataset["historyOpen"] = "false";
    history.hidden = true;
    historyButton.setAttribute("aria-expanded", "false");
  });

  function applyDisclosures(): void {
    card.dataset["historyOpen"] = String(!externalHistory && historyOpen);
    // Never true: the inspector lives in the host's floating panel, not the chat's grid.
    card.dataset["inspectorOpen"] = "false";
    history.hidden = !externalHistory && !historyOpen;
    inspector.hidden = false;
    scrim.hidden = !(historyOpen && !externalHistory);
    historyButton.setAttribute("aria-expanded", String(historyOpen));
    inspectorButton.setAttribute("aria-expanded", String(inspectorOpen));
    if (announcedInspector !== inspectorOpen) {
      announcedInspector = inspectorOpen;
      for (const listener of inspectorListeners) listener(inspectorOpen);
    }
    updateLayout();
  }

  function toggleInspector(): void {
    inspectorOpen = !inspectorOpen;
    applyDisclosures();
  }

  function revealInspector(): void {
    inspectorOpen = true;
    applyDisclosures();
  }

  applyDisclosures();

  window.adcode.chat.onChanged((session) => renderMemory(session));
  void window.adcode.chat.current().then((session) => renderMemory(session));

  /* ── Rendering ────────────────────────────────────────────────────────── */

  /*
   * Scrolling happens at most once a frame (2026-12-04). Reading the scroll position or setting
   * it makes the browser lay out the whole transcript first, and this ran for every event: a chat
   * opened partway through a long agent turn replays hundreds of events, each appending a row and
   * then forcing a full layout of thousands of messages. Measured with scripts/probe-chat-switch.mjs
   * on a 3,000-message chat and a turn of ~100 steps: 18-37 s with the window frozen, all of it in
   * the layout these forced. Now a burst of events asks for one scroll, made on the next frame,
   * after every row of the burst is in.
   */

  function scrollToEnd(force = false): void {
    if (!working.hidden && transcript.lastElementChild !== working) transcript.append(working);
    // A chat being opened always ends at its newest message, however far up the last one was read.
    const landing = restoring || (landingFor !== null && landingFor === resumeGeneration);
    if (!force && !landing && !stickToBottom) {
      pendingUnread += 1;
      scheduleScrollButton();
      return;
    }
    pendingUnread = 0;
    stickToBottom = true;
    scrollPlan = { force: (scrollPlan?.force ?? false) || force, landing: (scrollPlan?.landing ?? false) || landing };
    if (scrollFrame === null) scrollFrame = requestAnimationFrame(flushScroll);
  }

  function flushScroll(): void {
    scrollFrame = null;
    const plan = scrollPlan;
    scrollPlan = null;
    if (plan === null) return;
    if (scrollButtonFrame !== null) { cancelAnimationFrame(scrollButtonFrame); scrollButtonFrame = null; }
    // Scrolled up since it was asked for: stay put, and say there is more below.
    if (!plan.force && !plan.landing && !stickToBottom) {
      updateScrollButton();
      return;
    }
    const landing = plan.landing;
    // Opening a chat jumps; a reply being written and Jump to latest glide (ai.css).
    if (landing) {
      // The transcript is display:none while the chat counts as empty, and that is settled by
      // a MutationObserver that has not run yet: a jump into a hidden box went nowhere, and
      // whatever scrolled next glided down the whole conversation. Settle it first.
      refreshWelcome();
      jumpToBottom(transcript);
    } else transcript.scrollTop = transcript.scrollHeight;
    updateScrollButton();
  }

  let lastUserPrompt = "";
  /**
   * A turn the model could not run, waiting for another model to be chosen. Cleared as soon
   * as any turn starts: whatever was sent instead is where the conversation went.
   */
  let resumeOnSwitch: { readonly card: HTMLElement; readonly failedOn: ModelInUse; readonly prompt: string } | null = null;
  let waitingForIncludedLimit = false;
  let includedWaitGeneration = 0;

  /* ── The turn's timeline: what the assistant thought, did and said, in order ──
   *
   * The backend already streams everything this needs — `thinking`, `tool-call`,
   * `tool-result`, `text` — so the timeline is a pure presentation mapping. No new
   * message model, no new IPC: thinking becomes thinking rows, a run of one tool becomes one
   * grouped row, and the text written between steps stays in the timeline with them.
   * `trace()` below stays for persisted Team / workspace traces and for errors.
   *
   * One timeline per turn. When the turn ends it folds to "Worked for 2m 31s" and the text
   * after its last step - the answer - is left below it, outside the fold.
   */
  let timeline: TurnTimeline | null = null;
  /**
   * A coding CLI's tool rows in each turn's timeline, by the CLI's call id, and whether each has
   * settled. Per timeline: Codex numbers its items afresh every turn.
   */
  const outsideRows = new WeakMap<TurnTimeline, Map<string, boolean>>();
  /** When the next timeline's turn began, if earlier than now (a replayed turn). */
  let timelineStartsAt: number | null = null;

  function ensureTimeline(): TurnTimeline {
    if (timeline !== null) return timeline;
    // Who is replying goes above the work it did, not below it.
    ensureAuthor();
    // The timeline names the step and keeps the time, so the "is writing" row underneath
    // shows only the spinner and Stop rather than a second, competing clock.
    working.dataset["activity"] = "open";
    timeline = createTurnTimeline(timelineStartsAt === null ? undefined : { startedAt: timelineStartsAt });
    timelineStartsAt = null;
    transcript.append(timeline.element);
    // The plan is usually drawn a moment before the steps it plans; it goes under them.
    bringCardsDown();
    scrollToEnd();
    return timeline;
  }

  /**
   * Where the turn's text goes. Inside the timeline once it has steps; before that, a
   * "Working" heading over nothing but text is a placeholder, and the text replaces it.
   */
  function placeText(node: HTMLElement): void {
    if (timeline === null) return;
    if (!timeline.hasSteps()) {
      dropTimeline();
      return;
    }
    timeline.appendText(node);
  }

  /*
   * The turn's live cards - its plan, its live window, the page it looked at - follow the work.
   *
   * Each is made once per turn and updated in place, so before this a plan made in the first
   * minute stayed where it first appeared while fifty steps, notes and answers piled up under it,
   * and the person scrolled back up to see which step was running. Now, whenever one of them
   * changes, the three of them (in that order) become the last things above the "is writing"
   * row again. Only when something else has landed below them: an update that changes nothing
   * moves nothing. Someone reading further up keeps their place - the transcript's scroll
   * anchoring compensates for a card leaving the part above them.
   */
  function turnCards(): HTMLElement[] {
    return [planCard?.element ?? null, live.chatWindow.current(), viewCard?.element ?? null]
      .filter((card): card is HTMLElement => card !== null && card.parentElement === transcript);
  }

  function bringCardsDown(): void {
    // A finished turn's cards have settled; an event after the end must not pull them back.
    if (!turnActive) return;
    const cards = turnCards();
    if (cards.length === 0) return;
    // The last items, not counting the "is writing" row - which a new message can briefly sit
    // above until the next scroll puts the row back at the end.
    const tail: Element[] = [];
    for (let node = transcript.lastElementChild; node !== null && tail.length < cards.length; node = node.previousElementSibling) {
      if (node !== working) tail.unshift(node);
    }
    if (tail.length === cards.length && tail.every((node, index) => node === cards[index])) return;
    for (const card of cards) transcript.append(card);
    if (working.parentElement === transcript) transcript.append(working);
  }

  /*
   * When the turn ends they settle just above "Worked for 2m 31s", so the turn reads plan, the
   * code it wrote, the page it saw, the folded steps - and then the answer, last, where the
   * person's eyes already are.
   */
  function settleCards(turn: HTMLElement): void {
    if (turn.parentElement !== transcript) return;
    for (const card of turnCards()) transcript.insertBefore(card, turn);
  }

  function finishTimeline(outcome: Parameters<TurnTimeline["finish"]>[0] = "auto"): void {
    delete working.dataset["activity"];
    if (timeline === null) return;
    const turn = timeline.element;
    timeline.finish(outcome);
    settleCards(turn);
    timeline = null;
    scrollToEnd();
  }

  function dropTimeline(): void {
    delete working.dataset["activity"];
    timeline?.destroy();
    timeline = null;
  }

  /** Drop a live timeline without finishing it (reset / resume replace the transcript). */
  function resetActivity(): void {
    waitingForIncludedLimit = false;
    includedWaitGeneration += 1;
    streamPaint.cancel();
    dirtyMessages.clear();
    dropTimeline();
  }

  /** A failed turn never claims it worked. */
  function finishActivityFailed(): void {
    planCard?.finish("failed");
    finishTimeline("failed");
  }

  /*
   * A send that never reached a model ends with a way forward, not a silent
   * collapse: one assistant bubble explaining the miss, with a button that
   * opens Connect. Deduped so retries cannot stack the same card.
   */
  /*
   * What was typed before a model was connected. It is sent the moment one is, so
   * connecting is the last step rather than the start of a new one.
   */
  let waitingForModel: string | null = null;
  let nudgeConnect: QuickConnect | null = null;
  /** Set when making a project for a message failed, so the retry sends instead of looping. */
  let skipProjectOnce = false;
  /** Set while a send re-asks whether a model is ready, so it asks once and not forever. */
  let readyRechecked = false;

  /**
   * The answer to a prompt sent with no model: the ways to connect one, right here.
   *
   * It used to be a sentence and a button to the full Connect screen - fourteen providers,
   * every one marked "needs a key". This is the quick panel instead, led by a free key,
   * and the prompt goes as soon as something answers.
   */
  function connectNudge(pending: string | null = null): void {
    if (pending !== null) waitingForModel = pending;
    const last = transcript.lastElementChild;
    if (last instanceof HTMLElement && last.dataset["nudge"] === "connect") {
      nudgeConnect?.refresh();
      scrollToEnd();
      return;
    }
    nudgeConnect?.dispose();
    const element = bubble(
      "assistant",
      pending === null
        ? "I need an AI model to work with. The free option takes about a minute and needs no card:"
        : "Ready when you are - I just need an AI model first. The free option takes about a minute and needs no card. Your message is waiting below and sends itself once one is connected.",
    );
    element.dataset["nudge"] = "connect";
    nudgeConnect = createQuickConnect({
      compact: true,
      openAllProviders: () => deps.openConnect(),
      // The refresh sends a waiting message itself, if the person has not since changed it.
      onConnected: () => {
        void refreshModelStatus().then(() => input.focus());
      },
    });
    element.append(nudgeConnect.element);
    window.adcode.milestones.record("ai_needed");
    scrollToEnd();
  }

  /*
   * A task paused by its token cap ends with three ways forward, not a bare
   * error line: remove the cap, raise it, or start fresh. Same deduped card
   * shape as connectNudge, so retries cannot stack it.
   */
  function budgetNudge(): void {
    const last = transcript.lastElementChild;
    if (last instanceof HTMLElement && last.dataset["nudge"] === "budget") {
      scrollToEnd();
      return;
    }
    const element = bubble(
      "assistant",
      "This task paused at its token cap. Your key is fine and nothing is lost - pick how to continue.",
    );
    element.dataset["nudge"] = "budget";
    const row = document.createElement("div");
    row.className = "chat-nudge-row";
    const choice = (
      label: string,
      title: string,
      run: () => void,
    ): HTMLButtonElement => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "chat-send chat-nudge-action";
      option.textContent = label;
      option.title = title;
      option.addEventListener("click", run);
      row.append(option);
      return option;
    };
    choice("Remove limit", "Never pause tasks for tokens again", () => {
      void window.adcode.settings.write("adcode.ai.taskTokenBudget", "unlimited").then(
        () => void window.adcode.ai.send("Continue where you left off.", undefined, null, activeSessionId ?? undefined),
        () => undefined,
      );
    });
    choice("Raise to 250k", "Keep a cap, but a larger one", () => {
      void window.adcode.settings.write("adcode.ai.taskTokenBudget", "250000").then(
        () => void window.adcode.ai.send("Continue where you left off.", undefined, null, activeSessionId ?? undefined),
        () => undefined,
      );
    });
    choice("Custom…", "Set any cap from 1,000 to 10,000,000 tokens", () => {
      const prompt = deps.promptText ?? deps.askForName;
      void prompt("Custom token budget", "Tokens per task, 1000 to 10000000. Empty clears the custom value.", "").then(
        (raw) => {
          if (raw === null) return;
          const cleaned = raw.trim().replace(/[,_\s]/g, "");
          if (cleaned.length === 0) {
            void window.adcode.settings.write("adcode.ai.taskTokenBudgetCustom", "").then(
              () => void window.adcode.ai.send("Continue where you left off.", undefined, null, activeSessionId ?? undefined),
              () => undefined,
            );
            return;
          }
          if (!/^\d{4,8}$/.test(cleaned) || Number(cleaned) < 1000 || Number(cleaned) > 10_000_000) {
            bubble("assistant", "That custom budget needs to be a number from 1000 to 10000000.");
            return;
          }
          void window.adcode.settings.write("adcode.ai.taskTokenBudgetCustom", cleaned).then(
            () => void window.adcode.ai.send("Continue where you left off.", undefined, null, activeSessionId ?? undefined),
            () => undefined,
          );
        },
        () => undefined,
      );
    });
    choice("New task", "Start over with a fresh task workspace", () => {
      resetButton.click();
    });
    element.append(row);
    scrollToEnd();
  }

  /*
   * A turn blocked by unsaved files ends with the actual choice: save them,
   * or hear the answer anyway without file tools. Names the files so nobody
   * hunts through tabs, and dedupes like every other nudge.
   */
  function draftNudge(): void {
    const last = transcript.lastElementChild;
    if (last instanceof HTMLElement && last.dataset["nudge"] === "drafts") {
      scrollToEnd();
      return;
    }
    const element = bubble(
      "assistant",
      "Unsaved files are holding this turn back - the isolated task must start from what you see on disk.",
    );
    element.dataset["nudge"] = "drafts";
    const row = document.createElement("div");
    row.className = "chat-nudge-row";
    const choice = (
      label: string,
      title: string,
      run: () => void,
    ): void => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "chat-send chat-nudge-action";
      option.textContent = label;
      option.title = title;
      option.addEventListener("click", run);
      row.append(option);
    };
    choice("Save all files", "Save every open editor, then continue", () => {
      deps.saveAllOpenFiles();
      if (resend(lastUserPrompt)) {
        element.dataset["nudge"] = "drafts-sent";
      }
    });
    choice("Answer anyway", "Answer from the conversation only, without file tools", () => {
      window.adcode.ai.answerAnyway();
      if (resend(lastUserPrompt)) {
        element.dataset["nudge"] = "drafts-sent";
      }
    });
    element.append(row);
    scrollToEnd();
  }

  /** Working and finished marks in History without a full re-render (keeps scroll). */
  function paintWorkingStatus(): void {
    const working = card.dataset["working"] === "true";
    for (const row of historyList.querySelectorAll<HTMLElement>(".chat-history-row[data-session-id]")) {
      const icon = row.querySelector<HTMLElement>(".chat-history-status");
      if (!icon) continue;
      const id = row.dataset["sessionId"] ?? "";
      const isActive = id === activeSessionId;
      if (questionWaiting.has(id)) {
        // A question is the one thing a chat cannot finish without, so it reads louder than
        // "working" - and quieter than a failure, because nothing is wrong.
        icon.dataset["status"] = "attention";
        icon.title = "The assistant is waiting for your answer";
      } else if (runningChats.has(id) || (isActive && working)) {
        icon.dataset["status"] = "working";
        icon.title = "Working";
      } else if (finishedUnseen.has(id)) {
        const ended = finishedUnseen.get(id);
        icon.dataset["status"] = ended === "finished" ? "finished" : "attention";
        icon.title = ended === "finished" ? "Finished - not opened yet" : "Stopped before finishing - open it to see why";
      } else if (isActive && row.dataset["active"] === "true") {
        icon.dataset["status"] = "idle";
        icon.title = "Current conversation";
      } else if (icon.dataset["status"] === "working") {
        icon.dataset["status"] = "idle";
        icon.title = "Idle";
      }
    }
    paintGroupMarks();
  }

  function messageTime(at: number): HTMLElement {
    const formatted = formatMessageTime(at);
    const time = document.createElement("span");
    time.className = "chat-message-time";
    time.textContent = formatted.text;
    time.title = `Sent ${formatted.title}`;
    return time;
  }

  /** One open overflow menu at a time; anything else (outside press, Escape, send) closes it. */
  let openMenu: { menu: HTMLElement; button: HTMLButtonElement } | null = null;

  function closeOpenMenu(refocus = false): void {
    if (openMenu === null) return;
    const { menu, button } = openMenu;
    openMenu = null;
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (refocus) button.focus();
  }

  document.addEventListener("pointerdown", (event) => {
    if (openMenu !== null && !openMenu.menu.contains(event.target as Node) &&
      !openMenu.button.contains(event.target as Node)) {
      closeOpenMenu();
    }
  });

  function bubble(
    role: "user" | "assistant",
    text: string,
    attachments: readonly AiAttachmentView[] = [],
    at: number = Date.now(),
    restoredRequestId?: string,
  ): HTMLElement {
    const element = document.createElement("div");
    element.className = `chat-bubble chat-bubble-${role}`;
    element.dataset["at"] = String(at);
    if (!restoring && role === "user") includedFeedbackRequest = null;
    const requestId = restoring ? restoredRequestId : includedFeedbackRequest;
    if (role === "assistant" && requestId) element.dataset["includedRequestId"] = requestId;
    // New messages rise in; a reopened conversation's hundred messages do not.
    if (!restoring) markFor(element, "enter", "true", 700);
    if (role === "user" && text.trim().length > 0) lastUserPrompt = text;
    if (role === "assistant" && text.length === 0) element.classList.add("is-streaming");
    // In a team chat every message is named; this one is the person at the keyboard.
    if (!restoring && role === "user" && activeSessionId?.startsWith("team-") === true) element.dataset["author"] = "You";
    if (attachments.length > 0) {
      const row = document.createElement("div");
      row.className = "chat-bubble-attachments";
      for (const attachment of attachments) {
        const chip = document.createElement("span");
        chip.className = "chat-bubble-attachment";
        if (attachment.kind === "image") {
          const thumb = document.createElement("img");
          thumb.className = "chat-bubble-thumb";
          thumb.alt = attachment.name;
          thumb.title = attachment.name;
          // Data URLs only: the bubble never points at the user's disk.
          if (attachment.data.length > 0) {
            thumb.src = `data:${attachment.mediaType};base64,${attachment.data}`;
          }
          chip.append(thumb);
        } else {
          chip.textContent = `≡ ${attachment.name}`;
          chip.title = attachment.name;
        }
        row.append(chip);
      }
      element.append(row);
    }
    renderMessage(element, text);
    // Who is replying, once per turn: above the first reply after your message.
    if (role === "user") authorPending = true;
    else ensureAuthor();
    transcript.append(element);
    if (role === "assistant" && text.length > 0) transcript.append(messageActions(element));
    if (role === "user" && text.trim().length > 0) transcript.append(userMessageActions(element, text));
    /*
     * A reopened chat or a batch of older messages scrolls once when it is all drawn (resume,
     * transcriptWindow). Scrolling per message forced a layout of the whole transcript each time:
     * measured on a day-long chat, 150 older messages took 9.5 s, 7.4 s of it here.
     */
    if (!restoring) scrollToEnd(role === "user");
    return element;
  }

  /** Copy the stored source so code blocks copy exactly, with timed feedback. */
  function wireCopyButton(copy: HTMLButtonElement, bubbleElement: HTMLElement, label: string): void {
    copy.addEventListener("click", () => {
      const source = messageSources.get(bubbleElement) ?? "";
      copy.disabled = true;
      const hasIcon = copy.querySelector("svg") !== null;
      const originalTitle = copy.title;
      const done = (ok: boolean): void => {
        if (hasIcon) {
          // Icon buttons keep their ink; feedback lives in the tooltip.
          copy.title = ok ? "Copied" : "Copy failed";
          copy.setAttribute("aria-label", ok ? "Copied" : "Copy failed");
          copy.dataset["copied"] = ok ? "true" : "false";
          window.setTimeout(() => {
            copy.title = originalTitle;
            copy.setAttribute("aria-label", originalTitle);
            delete copy.dataset["copied"];
            copy.disabled = false;
          }, 1400);
          return;
        }
        copy.textContent = ok ? "Copied" : "Failed";
        window.setTimeout(() => {
          copy.textContent = label;
          copy.disabled = false;
        }, 1400);
      };
      void copyText(source).then(done, () => done(false));
    });
  }

  /** Read a response aloud. A second press stops it. */
  function speakText(text: string, button: HTMLButtonElement): void {
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      if (synth.speaking) {
        synth.cancel();
        button.setAttribute("aria-pressed", "false");
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 2000));
      utterance.onend = () => button.setAttribute("aria-pressed", "false");
      utterance.onerror = () => button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      synth.speak(utterance);
    } catch {
      // Speech is a convenience; silence is acceptable.
    }
  }

  function iconActionButton(
    icon: string,
    label: string,
    title: string,
  ): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chat-message-action chat-message-icon";
    button.append(createIcon(icon));
    button.title = title;
    button.setAttribute("aria-label", label);
    return button;
  }

  /** Re-send a prompt, unless a turn is already running. */
  /** Output-limit stops since a turn last finished: a second one means Continue is not helping. */
  let outputLimitStops = 0;
  let recoverySend: AbortController | null = null;
  let recoveryWaiting = false;
  let recoverySendGeneration = 0;
  async function sendRecovery(prompt: string, attachments: readonly AiAttachmentView[] | undefined, editor: AiEditorContextView | null, stillWanted?: () => boolean): Promise<boolean> {
    recoverySend?.abort();
    const controller=new AbortController(), generation=++recoverySendGeneration, conversation=activeSessionId;
    recoverySend=controller;
    const current=()=>generation===recoverySendGeneration && activeSessionId===conversation && (stillWanted?.() ?? true);
    try {
      const ok=await sendWhenConversationIdle({sessionId:conversation,runs:()=>window.adcode.ai.runs(),subscribe:listener=>window.adcode.ai.onRunsChanged(listener),signal:controller.signal,current,waiting:()=>{recoveryWaiting=true;},sending:()=>{recoveryWaiting=false;},send:()=>window.adcode.ai.send(prompt,attachments,editor,conversation ?? undefined)});
      if(!ok && current()){finishActivityFailed();setSendMode("send");}
      return ok;
    } catch(error) {
      if(!controller.signal.aborted && current()) { finishActivityFailed();setSendMode("send");failureCard(error instanceof Error?error.message:String(error)); }
      return false;
    } finally { if(recoverySend===controller){recoverySend=null;recoveryWaiting=false;} }
  }
  /**
   * Send once the turn that just ended has fully returned. The step-limit error arrives
   * while main is still finishing that turn, and a send in that moment is refused.
   */
  function continueWhenIdle(prompt: string, _attempts = 12, stillWanted?: () => boolean): void {
    if (stillWanted !== undefined && !stillWanted()) return;
    setSendMode("stop");
    streamingBubble = null;
    void sendRecovery(prompt,undefined,currentEditorContext(),stillWanted);
  }

  function resend(prompt: string): boolean {
    if (sendButton.dataset["mode"] === "stop") return false;
    if (prompt.trim().length === 0) return false;
    const editor = currentEditorContext();
    const conversation=activeSessionId;
    if (parseSlashCommand(prompt)?.command.kind === "diff") {
      // A retried /review or /commit looks at the changes as they are now, attached again.
      void (deps.uncommittedDiff?.() ?? Promise.resolve(""))
        .catch(() => "")
        .then((diff) => {
          const data = diff.length > MAX_TEXT_CHARS ? diff.slice(0, MAX_TEXT_CHARS) : diff;
          const attached: AiAttachmentView[] = data.trim().length === 0 ? [] : [{ name: DIFF_CHIP, kind: "text", mediaType: "text/plain", data }];
          return sendRecovery(prompt, attached.length === 0 ? undefined : attached, editor,()=>activeSessionId===conversation);
        })
        .catch(() => undefined);
    } else void sendRecovery(prompt, undefined, editor);
    setSendMode("stop");
    streamingBubble = null;
    return true;
  }

  /*
   * A turn that ran out of steps or output tokens is not a failure of the work - the
   * conversation holds everything done so far. One button picks it back up.
   */
  function continueNudge(): void {
    const last = transcript.lastElementChild;
    if (last instanceof HTMLElement && last.dataset["nudge"] === "continue") {
      scrollToEnd();
      return;
    }
    const element = bubble(
      "assistant",
      "I stopped at a limit before finishing. Everything so far is kept - continue and I'll pick up the remaining steps.",
    );
    element.dataset["nudge"] = "continue";
    const action = document.createElement("button");
    action.type = "button";
    action.className = "chat-send chat-nudge-action";
    action.textContent = "Continue";
    action.title = "Pick up where the assistant stopped";
    action.addEventListener("click", () => {
      if (resend(CONTINUE_PROMPT)) {
        element.dataset["nudge"] = "continue-sent";
        action.disabled = true;
      }
    });
    element.append(action);
    scrollToEnd();
  }

  /*
   * A failed turn says why, where the user is looking.
   *
   * It used to collapse to "Failed after 34s" with the reason only in the inspector's
   * trace, so a rate limit, a rejected key and a broken tool call all looked the same:
   * like the assistant simply not working. The card names the problem, says what to do,
   * offers those actions as buttons, and keeps the provider's exact words one click away.
   */
  function failureCard(detail: string): void {
    const failure = describeAiFailure(detail);
    const last = transcript.lastElementChild;
    if (last instanceof HTMLElement && last.dataset["failureDetail"] === failure.detail) {
      resumeAfterSwitchOf(last, failure);
      scrollToEnd(true);
      return;
    }
    const card = document.createElement("section");
    card.className = "chat-failure";
    card.dataset["failure"] = failure.kind;
    card.dataset["failureDetail"] = failure.detail;
    card.setAttribute("role", "alert");
    // Retention: the screens that explain somebody leaving, as a fixed kind - never the detail.
    const limitKind = failure.kind === "daily-limit" ? "daily" : failure.kind === "tokens" ? "tokens" : failure.kind === "credits" ? "credits" : null;
    if (failure.kind === "sign-in") window.adcode.retention.record("sign_in_needed");
    else if (limitKind !== null) window.adcode.retention.record("limit_reached", limitKind);

    const icon = document.createElement("span");
    icon.className = "chat-failure-icon";
    if (failure.kind === "sign-in") icon.append(createIcon(ArrowRight));
    else {
      icon.append(createAdcodeMascot({ mood: "error", size: 36 }).element);
      icon.dataset["buck"] = "true";
    }
    icon.setAttribute("aria-hidden", "true");

    const body = document.createElement("div");
    body.className = "chat-failure-body";
    const heading = document.createElement("h3");
    heading.className = "chat-failure-title";
    heading.textContent = failure.title;
    const text = document.createElement("p");
    text.className = "chat-failure-text";
    text.textContent = failure.explanation;

    const actions = document.createElement("div");
    actions.className = "chat-failure-actions";
    const action = (label: string, run: () => void, primary = false): HTMLButtonElement => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `chat-failure-button${primary ? " is-primary" : ""}`;
      button.textContent = label;
      button.addEventListener("click", run);
      actions.append(button);
      return button;
    };
    failure.actions.forEach((kind, index) => {
      const primary = index === 0;
      if (kind === "retry") {
        const retry = action("Try again", () => { if (resend(retryAfterFailure(failure, lastUserPrompt))) retry.disabled = true; }, primary);
        retry.disabled = lastUserPrompt.trim().length === 0;
      } else if (kind === "compact-continue") {
        const compact = action("Compact and continue", () => {
          const session = activeSessionId; compact.disabled = true;
          void compactNow().then(ok => { if (ok && activeSessionId === session) resend(CONTINUE_PROMPT); }).finally(() => { compact.disabled = false; });
        }, primary);
      } else if (kind === "save-continue") {
        const save = action("Save all and continue", () => {
          save.disabled = true;
          deps.saveAllOpenFiles();
          // Saving is asynchronous in the editor; give it a moment before the task goes on.
          window.setTimeout(() => { if (!resend(CONTINUE_PROMPT)) save.disabled = false; }, 400);
        }, primary);
      } else if (kind === "open-folder") {
        action("Open a folder", () => deps.switchFolder?.(), primary);
      } else if (kind === "usage") {
        action("View AI usage", () => void openUsageDialog(), primary);
      } else if (kind === "buy-model-credits") {
        action("Add paid credits", () => void window.open(`${BUY_TOKENS_URL}#wallet`, "_blank", "noopener"), primary);
      } else if (kind === "buy-tokens") {
        // Paying happens on the website; the paused task resumes by itself once the credits arrive.
        action("Buy credits", () => void window.open(BUY_TOKENS_URL, "_blank", "noopener"), primary);
      } else if (kind === "upgrade-plan") {
        action("Upgrade plan", () => void window.open(`${BUY_TOKENS_URL}#plans`, "_blank", "noopener"), primary);
      } else if (kind === "models") {
        action("Switch model", () => deps.openConnect(), primary).title = "Choose another model - the request carries on with it";
      } else if (kind === "new-conversation") {
        // A fresh conversation carries no history, which is the fix; the request comes along.
        action("Start fresh with this request", () => {
          const request = lastUserPrompt;
          api.newConversation();
          input.value = request;
          autogrowComposer();
        }, primary);
      } else if (kind === "report") {
        action("Report problem", () => reportFailure(failure.title, failure.detail), primary);
      } else if (kind === "sign-in") {
        // Signing in is the whole fix, so the request goes again by itself once the account
        // links - a newcomer's first build carries on instead of waiting to be retyped.
        const request = lastUserPrompt;
        let waiting: (() => void) | null = null;
        const needsVerification=failure.title==="Verify your email to use free AI";
        const signIn = action(needsVerification?"Verify email":"Sign in", () => {
          deps.openAccount?.();
          if (waiting !== null || request.trim().length === 0) return;
          signIn.textContent = needsVerification?"Waiting for verification…":"Waiting for sign-in…";
          waiting = window.adcode.account.onChanged((state) => {
            if (state.state !== "linked") return;
            waiting?.(); waiting = null;
            signIn.textContent = needsVerification?"Account refreshed":"Signed in";
            signIn.disabled = true;
            text.textContent = needsVerification?"Checking your account and sending your message again…":"You're signed in. Sending your message again…";
            continueWhenIdle(request);
          });
        }, primary);
        signIn.hidden = deps.openAccount === undefined;
        // A build without accounts cannot sign anyone in; switching model is then the way on.
        void window.adcode.account.status().then((state) => { if (state.state === "unavailable") signIn.hidden = true; }, () => undefined);
      }
    });
    if (!failure.actions.includes("report") && deps.reportProblem !== undefined) {
      action("Report problem", () => reportFailure(failure.title, failure.detail));
    }

    const details = document.createElement("details");
    details.className = "chat-failure-detail";
    const summary = document.createElement("summary");
    summary.textContent = "Details";
    const code = document.createElement("code");
    code.textContent = failure.detail;
    details.append(summary, code);

    body.append(heading, text, actions, details);
    card.append(icon, body);
    transcript.append(card);
    resumeAfterSwitchOf(card, failure);
    scrollToEnd(true);
  }

  /*
   * A turn the model could not run - out of credit, key refused, model withdrawn - picks
   * itself back up once another model is chosen, wherever it is chosen: the card's Switch
   * model, the model chip, Connect or Settings. Reported: the user switched model after
   * "out of credit" and nothing happened until they asked again.
   */
  function resumeAfterSwitchOf(card: HTMLElement, failure: AiFailure): void {
    const prompt = resumeAfterModelSwitch(failure, lastUserPrompt);
    if (prompt === null) return;
    void window.adcode.ai.status().then((status) => {
      // Something was sent meanwhile: that turn, not this card, is where the conversation is.
      if (!card.isConnected || sendButton.dataset["mode"] === "stop") return;
      resumeOnSwitch = { card, failedOn: { provider: status.activeProvider, model: status.activeModel }, prompt };
    }, () => undefined);
  }

  let resumeTimer: number | null = null;
  function scheduleResume(): void {
    if (resumeOnSwitch === null) return;
    if (resumeTimer !== null) window.clearTimeout(resumeTimer);
    // Let a switch settle first: Connect and Settings write the provider, then the model.
    resumeTimer = window.setTimeout(() => {
      resumeTimer = null;
      void resumeIfSwitched();
    }, 400);
  }
  window.adcode.settings.onChanged(() => scheduleResume());

  /** Send the waiting turn if the model has changed to one that can answer. True when it went. */
  async function resumeIfSwitched(): Promise<boolean> {
    const pending = resumeOnSwitch;
    if (pending === null || choosingModel) return false;
    // A new conversation, or the old one reopened: the card it belonged to has gone.
    if (!pending.card.isConnected) {
      resumeOnSwitch = null;
      return false;
    }
    // Still choosing in Connect: wait for it to close, so the turn runs on the model picked last.
    if (deps.modelPickerOpen?.() === true) return false;
    const status = await window.adcode.ai.status().catch(() => null);
    if (status === null || resumeOnSwitch !== pending || !switchedFrom(pending.failedOn, status)) return false;
    resumeOnSwitch = null;
    pending.card.dataset["resumed"] = "true";
    modeNote(`Now using ${chipLabel(status)} - picking up where it stopped.`);
    resend(pending.prompt);
    return true;
  }

  function reportFailure(title: string, detail: string): void {
    deps.reportProblem?.({
      title: `Assistant: ${title}`.slice(0, 120),
      body: `What I asked for:\n\nWhat happened: ${detail.slice(0, 600)}`,
    });
  }

  /*
   * A stopped turn ends with a way forward, not a bare trace line: the
   * Claude-style interrupted banner with Edit prompt and Try again. Deduped
   * so repeated stops cannot stack the same card.
   */
  function interruptedBanner(): void {
    const last = transcript.lastElementChild;
    if (last instanceof HTMLElement && last.dataset["interrupted"] === "true") {
      scrollToEnd(true);
      return;
    }
    const banner = document.createElement("div");
    banner.className = "chat-interrupted";
    banner.dataset["interrupted"] = "true";
    banner.setAttribute("role", "status");

    const info = document.createElement("span");
    info.className = "chat-interrupted-icon";
    info.textContent = "i";
    info.setAttribute("aria-hidden", "true");

    const text = document.createElement("span");
    text.className = "chat-interrupted-text";
    text.textContent = "Response was interrupted.";

    const editPrompt = document.createElement("button");
    editPrompt.type = "button";
    editPrompt.className = "chat-interrupted-button";
    editPrompt.textContent = "Edit prompt";
    editPrompt.title = "Edit your last message in the composer";
    editPrompt.addEventListener("click", () => {
      if (lastUserPrompt.trim().length > 0) {
        input.value = lastUserPrompt;
        autogrowComposer();
      }
      input.focus();
    });

    const tryAgain = document.createElement("button");
    tryAgain.type = "button";
    tryAgain.className = "chat-interrupted-button is-primary";
    tryAgain.textContent = "Try again";
    tryAgain.title = "Send the last message again";
    tryAgain.addEventListener("click", () => {
      if (resend(lastUserPrompt)) {
        banner.dataset["interrupted"] = "retried";
        tryAgain.disabled = true;
      }
    });

    banner.append(info, text, editPrompt, tryAgain);
    transcript.append(banner);
    scrollToEnd(true);
  }

  /*
   * Per-message action bar: Claude-style icon row under the message — copy,
   * read aloud, helpful / not helpful, retry — with the time it was sent and a
   * single overflow menu kept for secondary acts. Hover-revealed on precise
   * pointers (CSS), always visible on touch.
   */
  function messageActions(bubbleElement: HTMLElement): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "chat-message-actions";
    bar.setAttribute("aria-label", "Response actions");
    bar.append(messageTime(Number(bubbleElement.dataset["at"] ?? Date.now())));

    const copy = iconActionButton(ICON.copy, "Copy response", "Copy response");
    wireCopyButton(copy, bubbleElement, "Copy response");

    const speaker = iconActionButton(ICON.speaker, "Read response aloud", "Read aloud");
    speaker.setAttribute("aria-pressed", "false");
    speaker.addEventListener("click", () => {
      speakText(messageSources.get(bubbleElement) ?? "", speaker);
    });

    const vote = (chosen: HTMLButtonElement, other: HTMLButtonElement): void => {
      const pressed = chosen.getAttribute("aria-pressed") === "true";
      chosen.setAttribute("aria-pressed", String(!pressed));
      other.setAttribute("aria-pressed", "false");
    };
    const good = iconActionButton(ICON.thumbUp, "Mark helpful", "Helpful (stored on this machine only)");
    good.setAttribute("aria-pressed", "false");
    const bad = iconActionButton(ICON.thumbDown, "Mark not helpful", "Not helpful (stored on this machine only)");
    bad.setAttribute("aria-pressed", "false");
    const requestId = bubbleElement.dataset["includedRequestId"];
    let feedbackOpen = false;
    const rate = (rating: "helpful" | "not-helpful"): void => {
      if (!requestId) { vote(rating === "helpful" ? good : bad,rating === "helpful" ? bad : good); return; }
      if (feedbackOpen) return;
      feedbackOpen = true;
      void openModelFeedback(requestId,rating,true,input => window.adcode.aiUsage.feedback(input)).then(result => {
        if (result === undefined) return;
        good.setAttribute("aria-pressed",String(result === "helpful")); bad.setAttribute("aria-pressed",String(result === "not-helpful"));
        goodMenu.setAttribute("aria-pressed",String(result === "helpful")); badMenu.setAttribute("aria-pressed",String(result === "not-helpful"));
      }).finally(() => { feedbackOpen = false; });
    };
    if (requestId) { good.title = "Send helpful feedback to ADCode"; bad.title = "Send feedback about this model to ADCode"; }
    good.addEventListener("click", () => rate("helpful"));
    bad.addEventListener("click", () => rate("not-helpful"));

    const retry = iconActionButton(ICON.reload, "Retry last message", "Send the last message again");
    retry.addEventListener("click", () => {
      if (!resend(lastUserPrompt)) return;
      retry.disabled = true;
      window.setTimeout(() => {
        retry.disabled = false;
      }, 2000);
    });

    const wrap = document.createElement("span");
    wrap.className = "chat-message-more-wrap";
    const more = document.createElement("button");
    more.type = "button";
    more.className = "chat-message-action chat-message-more";
    more.append(createIcon(ICON.more));
    more.title = "More actions";
    more.setAttribute("aria-label", "More response actions");
    more.setAttribute("aria-haspopup", "menu");
    more.setAttribute("aria-expanded", "false");

    const menu = document.createElement("div");
    menu.className = "chat-message-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;

    const menuItem = (label: string, pressed: boolean): HTMLButtonElement => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "chat-message-menu-item";
      item.textContent = label;
      item.setAttribute("role", "menuitem");
      item.setAttribute("aria-pressed", String(pressed));
      return item;
    };
    const goodMenu = menuItem("Mark helpful", false);
    goodMenu.title = "Helpful (stored on this machine only)";
    goodMenu.setAttribute("aria-label", "Mark helpful");
    const badMenu = menuItem("Mark not helpful", false);
    badMenu.title = "Not helpful (stored on this machine only)";
    badMenu.setAttribute("aria-label", "Mark not helpful");
    goodMenu.addEventListener("click", () => {
      rate("helpful");
      if (!requestId) vote(goodMenu, badMenu);
      closeOpenMenu();
    });
    badMenu.addEventListener("click", () => {
      rate("not-helpful");
      if (!requestId) vote(badMenu, goodMenu);
      closeOpenMenu();
    });
    menu.append(goodMenu, badMenu);
    if (requestId) { goodMenu.title = good.title; badMenu.title = bad.title; }
    wrap.append(more, menu);

    more.addEventListener("click", () => {
      if (openMenu?.menu === menu) {
        closeOpenMenu();
        return;
      }
      closeOpenMenu();
      openMenu = { menu, button: more };
      menu.hidden = false;
      more.setAttribute("aria-expanded", "true");
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeOpenMenu(true);
      }
    });

    bar.append(copy, speaker, good, bad, retry, wrap);
    return bar;
  }

  /*
   * Your own messages get Edit (back into the composer), Copy, and Retry for
   * that exact prompt — plus the time it was sent.
   */
  function userMessageActions(bubbleElement: HTMLElement, text: string): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "chat-message-actions is-user";
    bar.setAttribute("aria-label", "Message actions");
    bar.append(messageTime(Number(bubbleElement.dataset["at"] ?? Date.now())));

    const edit = iconActionButton(ICON.edit, "Edit message", "Edit this message in the composer");
    edit.addEventListener("click", () => {
      input.value = messageSources.get(bubbleElement) ?? text;
      input.focus();
      autogrowComposer();
    });

    const copy = iconActionButton(ICON.copy, "Copy message", "Copy message");
    wireCopyButton(copy, bubbleElement, "Copy message");

    const retry = iconActionButton(ICON.reload, "Resend message", "Send this message again");
    retry.addEventListener("click", () => {
      resend(messageSources.get(bubbleElement) ?? text);
    });

    bar.append(edit, copy, retry);
    return bar;
  }

  /**
   * One trace line. §5.3: "Collapsed to one line by default, expandable to full detail."
   * A `<details>` gives that for free, with correct keyboard and screen-reader behaviour.
   */
  function trace(summary: string, detail: string, state: "running" | "ok" | "error"): HTMLElement {
    const element = document.createElement("details");
    element.className = "trace-entry";
    element.dataset["state"] = state;

    const line = document.createElement("summary");
    line.className = "trace-summary";
    line.textContent = summary;

    const body = document.createElement("pre");
    body.className = "trace-detail";
    body.textContent = detail;

    element.append(line, body);
    transcript.append(element);
    scrollToEnd();
    return element;
  }

  function showOnlyTeamActions(visible: readonly HTMLButtonElement[]): void {
    const shown = new Set(visible);
    for (const button of [
      teamSetup,
      teamStart,
      teamTrace,
      teamReview,
      teamConflict,
      teamCancel,
      teamDismiss,
    ]) {
      button.hidden = !shown.has(button);
    }
  }

  function renderTeamRole(label: string, state: string): HTMLElement {
    const role = document.createElement("article");
    role.className = "ai-team-role";
    role.dataset["state"] = state;
    const name = document.createElement("strong");
    name.textContent = label;
    const status = document.createElement("span");
    status.className = "ai-team-role-state";
    status.textContent = state;
    role.append(name, status);
    teamRoles.append(role);
    return role;
  }

  function paintTeamSuggestion(suggestion: AiTeamSuggestionView, prompt: string): void {
    activeSuggestion = suggestion;
    suggestionPrompt = prompt;
    teamPanel.hidden = false;
    teamPanel.dataset["mode"] = "suggestion";
    teamPanel.dataset["state"] = "configured";
    teamState.textContent = "Team suggested";
    teamUsage.textContent = `${String(suggestion.estimatedParallelMinutes.min)}-${String(
      suggestion.estimatedParallelMinutes.max,
    )} min · up to ${String(Math.ceil(suggestion.estimatedTokens.max / 1_000))}k tokens`;
    teamRoles.replaceChildren();
    for (const role of suggestion.roles) renderTeamRole(role.label, "suggested");
    teamReason.textContent = suggestion.reasons.join(" ");
    teamNotice.textContent = "Review the roles first. No agent starts until you confirm Start Team.";
    showOnlyTeamActions([teamSetup, teamDismiss]);
  }

  function paintTeam(team: AiTeamView | null): void {
    activeTeam = team;
    activeSuggestion = null;
    teamNotice.textContent = "";
    if (team === null) {
      teamPanel.hidden = true;
      return;
    }
    teamPanel.hidden = false;
    teamPanel.dataset["mode"] = "team";
    teamPanel.dataset["state"] = team.state;
    teamState.textContent = aiTeamStateLabel(team.state);
    teamStart.textContent = team.state === "paused" ? "Resume Team" : "Start Team";
    teamUsage.textContent = formatAiTeamUsage(team);
    teamRoles.replaceChildren();
    for (const role of team.roles) {
      const nodes = team.nodes.filter((node) => node.roleId === role.id);
      const state =
        nodes.find((node) => node.state === "running")?.state ??
        nodes.find((node) => node.state === "failed" || node.state === "blocked")?.state ??
        (nodes.every((node) => node.state === "completed") ? "completed" : nodes[0]?.state ?? "pending");
      const row = renderTeamRole(role.label, state);
      row.dataset["roleId"] = role.id;
      const objective = document.createElement("p");
      objective.textContent = role.objective;
      const tasks = document.createElement("p");
      tasks.textContent = nodes.map(node => `${node.title}: ${node.state}${node.failure ? ` · ${node.failure}` : ""}`).join(" · ");
      const route = nodes.map(node => team.routes[node.id]).find(value => value !== undefined);
      const routeLabel = document.createElement("p");
      routeLabel.textContent = route ? `${route.providerId} · ${route.modelId}` : role.route ? `${role.route.provider} · ${role.route.model}` : "Current connected model";
      const activity = document.createElement("button");
      activity.type = "button";
      activity.className = "ghost-button";
      activity.textContent = "Agent trace";
      activity.setAttribute("aria-label", `View ${role.label} trace`);
      activity.disabled = team.confirmedAt === null;
      activity.addEventListener("click", () => void renderTeamTrace(team, role.id));
      const latest = document.createElement("p");
      latest.className = "ai-team-latest";
      latest.textContent = team.handoffs.find(handoff => nodes.some(node => node.id === handoff.nodeId))?.summary ?? "";
      row.append(objective, tasks, routeLabel, latest, activity);
    }
    const completed = team.nodes.filter((node) => node.state === "completed").length;
    teamReason.textContent =
      team.state === "configured"
        ? "The role plan is saved. Starting captures one immutable base and may use your connected model."
        : `${String(completed)} of ${String(team.nodes.length)} tasks complete · ${String(team.concurrency)} max in parallel`;
    const actions = aiTeamActions(team);
    const visibleActions: HTMLButtonElement[] = [];
    if (actions.start) visibleActions.push(teamStart);
    if (actions.trace) visibleActions.push(teamTrace);
    if (actions.review) visibleActions.push(teamReview);
    if (actions.conflict) visibleActions.push(teamConflict);
    if (actions.cancel) visibleActions.push(teamCancel);
    showOnlyTeamActions(visibleActions);
    if (open && inspectorOpen) void refreshAgentActivity();
  }

  let activityRefreshing = false;
  async function refreshAgentActivity(): Promise<void> {
    const team = activeTeam;
    if (team === null || team.confirmedAt === null || activityRefreshing) return;
    activityRefreshing = true;
    try {
      const events = await window.adcode.aiTeam.traces(team.id);
      if (activeTeam?.id !== team.id || !open) return;
      for (const row of teamRoles.querySelectorAll<HTMLElement>("[data-role-id]")) {
        const nodeIds = team.nodes.filter(node => node.roleId === row.dataset["roleId"]).map(node => node.id);
        if (team.handoffs.some(handoff => nodeIds.includes(handoff.nodeId))) continue;
        const latest = [...events].reverse().find(event => event.roleId === row.dataset["roleId"] || (event.nodeId !== null && nodeIds.includes(event.nodeId)));
        const target = row.querySelector<HTMLElement>(".ai-team-latest");
        if (latest && target) {
          target.textContent = [latest.summary, latest.detail].filter(Boolean).join(" — ");
          target.title = target.textContent;
        }
      }
    } catch { /* A trace read must not interrupt the agent or its controls. */ }
    finally { activityRefreshing = false; }
  }

  async function refreshTeam(): Promise<void> {
    const generation = ++teamRefreshGeneration;
    const teams = await window.adcode.aiTeam.list().catch(() => []);
    if (generation === teamRefreshGeneration) paintTeam(teams[0] ?? null);
  }

  async function renderTeamTrace(team: AiTeamView, roleId?: string): Promise<void> {
    teamTrace.disabled = true;
    try {
      const allEvents = await window.adcode.aiTeam.traces(team.id);
      const events = roleId === undefined ? allEvents : allEvents.filter(event => event.roleId === roleId || team.nodes.some(node => node.roleId === roleId && node.id === event.nodeId));
      if (events.length === 0) {
        teamNotice.textContent = "No Team trace events yet.";
        return;
      }
      for (const event of events) {
        const node = team.nodes.find(item => item.id === event.nodeId);
        const lane = team.roles.find(item => item.id === (event.roleId ?? node?.roleId))?.label ?? "Team";
        trace(`${lane} · ${event.summary}`, event.detail, traceTone(event.outcome));
      }
    } catch (error) {
      teamNotice.textContent = error instanceof Error ? error.message : "Could not load Team trace.";
    } finally {
      teamTrace.disabled = false;
    }
  }

  function renderTeamConflicts(team: AiTeamView): void {
    transcript.querySelectorAll(`[data-team-conflict="${team.id}"]`).forEach((node) => node.remove());
    for (const conflict of team.merge.conflicts) {
      const panel = document.createElement("div");
      panel.className = "diff-panel";
      panel.dataset["teamConflict"] = team.id;
      const heading = document.createElement("div");
      heading.className = "diff-heading";
      heading.textContent = `Team conflict — ${conflict.path}`;
      panel.append(heading);
      for (const proposal of conflict.proposals) {
        const roleHeading = document.createElement("div");
        roleHeading.className = "ai-team-conflict-role";
        roleHeading.textContent = proposal.nodeId;
        panel.append(roleHeading);
        for (const hunk of proposal.hunks) {
          const body = document.createElement("pre");
          body.className = "diff-body ai-team-conflict-hunk";
          for (const line of hunk.original) {
            const removed = document.createElement("span");
            removed.className = "diff-line diff-removed";
            removed.textContent = `- ${line}`;
            body.append(removed);
          }
          for (const line of hunk.replacement) {
            const added = document.createElement("span");
            added.className = "diff-line diff-added";
            added.textContent = `+ ${line}`;
            body.append(added);
          }
          panel.append(body);
        }
      }
      transcript.append(panel);
    }
    teamNotice.textContent = "No proposal was chosen automatically. Inspect each role before continuing.";
    scrollToEnd();
  }

  teamSetup.addEventListener("click", () => {
    const suggestion = activeSuggestion;
    if (suggestion === null || suggestionPrompt.length === 0) return;
    teamSetup.disabled = true;
    void window.adcode.aiTeam
      .configure(buildAiTeamConfigureInput(suggestionPrompt, suggestion))
      .then((team) => {
        paintTeam(team);
        bubble("user", `Team plan: ${suggestionPrompt}`);
        input.value = "";
      })
      .catch((error: unknown) => {
        teamNotice.textContent = error instanceof Error ? error.message : "Could not configure Team.";
      })
      .finally(() => {
        teamSetup.disabled = false;
      });
  });

  teamStart.addEventListener("click", () => {
    const team = activeTeam;
    if (team === null) return;
    teamStart.disabled = true;
    if (team.state === "paused") {
      teamNotice.textContent = "Revalidating the Team budget and isolated role workspaces...";
    } else {
      teamNotice.textContent = "Capturing the immutable project base...";
    }
    void window.adcode.aiTeam
      .start(team.id)
      .then((started) => paintTeam(started))
      .catch((error: unknown) => {
        teamNotice.textContent = error instanceof Error ? error.message : "Could not start Team.";
      })
      .finally(() => {
        teamStart.disabled = false;
      });
  });

  teamTrace.addEventListener("click", () => {
    if (activeTeam !== null) void renderTeamTrace(activeTeam);
  });
  teamReview.addEventListener("click", () => {
    const combinedId = activeTeam?.merge.combinedTaskId;
    if (combinedId === null || combinedId === undefined) return;
    teamReview.disabled = true;
    void window.adcode.aiWorkspace
      .list()
      .then((tasks) => {
        const task = tasks.find((candidate) => candidate.id === combinedId);
        if (task === undefined) {
          teamNotice.textContent = "Combined review task was not found.";
          return;
        }
        paintWorkspaceTask(task);
        return renderPersistedReview(task);
      })
      .finally(() => {
        teamReview.disabled = false;
      });
  });
  teamConflict.addEventListener("click", () => {
    if (activeTeam !== null) renderTeamConflicts(activeTeam);
  });
  teamCancel.addEventListener("click", async () => {
    const team = activeTeam;
    if (team === null || !await askThemed({ title: "Cancel this Team?", body: "The Team stops, and its isolated proposals will not reach your project.", confirmLabel: "Cancel Team", cancelLabel: "Keep going", danger: true })) {
      return;
    }
    teamCancel.disabled = true;
    void window.adcode.aiTeam
      .cancel(team.id)
      .then((cancelled) => paintTeam(cancelled))
      .finally(() => {
        teamCancel.disabled = false;
      });
  });
  teamDismiss.addEventListener("click", () => {
    if (activeSuggestion !== null && activeSuggestion.dismissalKey !== "manual-team") {
      try {
        localStorage.setItem(activeSuggestion.dismissalKey, "dismissed");
      } catch {
        // A disabled local store costs only this remembered dismissal.
      }
    }
    activeSuggestion = null;
    teamPanel.hidden = true;
  });

  window.adcode.aiTeam.onChanged((team) => {
    if (activeTeam === null || activeTeam.id === team.id) paintTeam(team);
  });
  void refreshTeam();

  function localDateTimeValue(at: number): string {
    const date = new Date(at);
    const local = new Date(at - date.getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 16);
  }

  function refreshAutomationTargets(): void {
    const selected = automationTarget.value;
    automationTarget.replaceChildren();
    for (const target of aiAutomationTargets()) {
      const option = document.createElement("option");
      option.value = target.id;
      option.textContent = target.label;
      automationTarget.append(option);
    }
    if ([...automationTarget.options].some((option) => option.value === selected)) {
      automationTarget.value = selected;
    }
    automationCreate.disabled = automationTarget.options.length === 0;
    if (automationTarget.options.length === 0 && !automationPanel.hidden) {
      automationNotice.textContent = "Connect the built-in assistant or start a supported terminal AI first.";
    }
  }

  function paintAutomations(items: readonly AiAutomationView[]): void {
    automationList.replaceChildren();
    const visible = items
      .filter((item) => item.state !== "cancelled")
      .sort((a, b) => {
        const activeA = aiAutomationCanCancel(a) ? 0 : 1;
        const activeB = aiAutomationCanCancel(b) ? 0 : 1;
        return activeA - activeB || a.dueAt - b.dueAt;
      })
      .slice(0, 4);
    for (const item of visible) {
      const row = document.createElement("div");
      row.className = "ai-automation-row";
      row.dataset["state"] = item.state;
      const copy = document.createElement("span");
      copy.className = "ai-automation-copy";
      copy.textContent = summarizeAiAutomation(item);
      copy.title = item.lastError === null ? item.message : `${item.message}\n${item.lastError}`;
      row.append(copy);
      if (aiAutomationCanRunMissed(item)) {
        const run = document.createElement("button");
        run.type = "button";
        run.className = "chat-send";
        run.textContent = "Run now";
        run.addEventListener("click", async () => {
          if (!await askThemed({ title: "Run this missed message now?", body: "It was scheduled while ADCode was closed. Sending it now starts the assistant on it.", confirmLabel: "Run now" })) return;
          run.disabled = true;
          void window.adcode.aiAutomation.confirmMissed(item.id).then(() => refreshAutomations());
        });
        row.append(run);
      }
      if (aiAutomationCanCancel(item)) {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "ghost-button ai-workspace-danger";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", () => {
          cancel.disabled = true;
          void window.adcode.aiAutomation.cancel(item.id).then(() => refreshAutomations());
        });
        row.append(cancel);
      }
      automationList.append(row);
    }
  }

  async function refreshAutomations(): Promise<void> {
    paintAutomations(await window.adcode.aiAutomation.list().catch(() => []));
  }

  function showScheduleComposer(): void {
    revealInspector();
    automationPanel.hidden = false;
    refreshAutomationTargets();
    if (automationDue.value.length === 0) {
      automationDue.value = localDateTimeValue(Date.now() + 15 * 60_000);
    }
    void refreshAutomations();
  }

  scheduleMessage.addEventListener("click", () => api.openScheduleComposer());

  automationClose.addEventListener("click", () => {
    automationPanel.hidden = true;
  });

  automationCreate.addEventListener("click", () => {
    const message = input.value.trim();
    const option = automationTarget.selectedOptions[0];
    const dueAt = new Date(automationDue.value).getTime();
    if (message.length === 0) {
      automationNotice.textContent = "Write the message in the composer first.";
      input.focus();
      return;
    }
    if (option === undefined || !Number.isFinite(dueAt)) {
      automationNotice.textContent = "Choose a connected AI and delivery time.";
      return;
    }
    automationCreate.disabled = true;
    void window.adcode.aiAutomation
      .create({ message, targetId: option.value, targetLabel: option.textContent, dueAt })
      .then((item) => {
        bubble("user", `Scheduled for ${item.targetLabel}: ${message}`);
        input.value = "";
        automationNotice.textContent = "Scheduled locally. It will run only while ADCode and this project are open.";
        return refreshAutomations();
      })
      .catch((error: unknown) => {
        automationNotice.textContent = error instanceof Error ? error.message : "Could not schedule the message.";
      })
      .finally(() => {
        automationCreate.disabled = automationTarget.options.length === 0;
      });
  });

  onAiAutomationTargetsChanged(refreshAutomationTargets);
  window.adcode.aiAutomation.onChanged(() => {
    if (!automationPanel.hidden) void refreshAutomations();
  });
  refreshAutomationTargets();

  function paintWorkspaceTask(task: AiWorkspaceTaskView | null): void {
    activeWorkspaceTask = task;
    // Mid-turn a Review task is already "ready" after its first edit; offering it then
    // would show a card missing the rest of the turn. The turn's end offers it instead
    // (`offerStagedChanges`), and work that arrives outside a turn - a Team's combined
    // result - is offered here, once.
    if (task === null || turnActive) return;
    if (aiWorkspaceActions(task).review && !reviewShownFor.has(task.id)) {
      reviewShownFor.add(task.id);
      void renderPersistedReview(task).catch(() => undefined);
    }
  }

  /** When a turn ends: if it staged changes (Review mode), offer them - one card, with everything the turn did. */
  async function offerStagedChanges(since: number): Promise<void> {
    const task = await window.adcode.aiWorkspace.current().catch(() => null);
    if (task === null || !aiWorkspaceActions(task).review || task.updatedAt < since) return;
    activeWorkspaceTask = task;
    reviewShownFor.add(task.id);
    await renderPersistedReview(task).catch(() => undefined);
  }

  async function refreshWorkspaceTask(): Promise<void> {
    const generation = ++taskRefreshGeneration;
    const task = await window.adcode.aiWorkspace.current().catch(() => null);
    if (generation === taskRefreshGeneration) paintWorkspaceTask(task);
  }

  function persistedDiff(task: AiWorkspaceTaskView, change: AiWorkspaceChangeView): HTMLElement {
    const panel = document.createElement("div");
    panel.className = "diff-panel";
    panel.dataset["taskReview"] = task.id;

    const heading = document.createElement("div");
    heading.className = "diff-heading";
    heading.textContent = `Task change — ${change.path}`;
    panel.append(heading);
    const openFile = document.createElement("button");
    openFile.type = "button";
    openFile.className = "ghost-button";
    openFile.textContent = "Open project file";
    openFile.title = "Open the current project copy in Code. Proposed changes are shown below.";
    openFile.addEventListener("click", () => deps.openExternalPath(change.path));
    // A new file is not in the project yet; opening it could only fail.
    if (!change.isNew) panel.append(openFile);
    else heading.textContent = `New file — ${change.path}`;

    const accepted = new Set(change.hunks.map((hunk) => hunk.id));
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "chat-send";
    apply.textContent = "Apply selected";
    apply.hidden = !aiWorkspaceActions(task).review;

    for (const hunk of change.hunks) {
      const block = document.createElement("div");
      block.className = "diff-hunk";
      block.dataset["accepted"] = "true";

      const toggle = document.createElement("label");
      toggle.className = "diff-toggle";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = true;
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) accepted.add(hunk.id);
        else accepted.delete(hunk.id);
        block.dataset["accepted"] = String(checkbox.checked);
        apply.disabled = accepted.size === 0;
      });
      const label = document.createElement("span");
      label.textContent = `Line ${String(hunk.startLine + 1)}`;
      toggle.append(checkbox, label);

      const body = document.createElement("pre");
      body.className = "diff-body";
      for (const line of hunk.original) {
        const removed = document.createElement("span");
        removed.className = "diff-line diff-removed";
        removed.textContent = `- ${line}`;
        body.append(removed);
      }
      for (const line of hunk.replacement) {
        const added = document.createElement("span");
        added.className = "diff-line diff-added";
        added.textContent = `+ ${line}`;
        body.append(added);
      }
      block.append(toggle, body);
      panel.append(block);
    }

    const actions = document.createElement("div");
    actions.className = "diff-actions";
    apply.addEventListener("click", () => {
      apply.disabled = true;
      void window.adcode.aiWorkspace
        .apply(task.id, [{ path: change.path, acceptedHunkIds: [...accepted] }])
        .then((result) => {
          paintWorkspaceTask(result.task);
          heading.textContent = result.ok ? `Applied — ${change.path}` : result.message;
          if (result.ok) actions.remove();
          else apply.disabled = false;
        })
        .catch((error: unknown) => {
          heading.textContent = applyFailureMessage(error, `Could not apply ${change.path}`);
          // A task that is not applicable here stays that way; a live button would only
          // invite the same refusal again.
          if (isUnavailableTask(error)) actions.remove();
          else apply.disabled = false;
        });
    });
    actions.append(apply);
    panel.append(actions);
    return panel;
  }

  /**
   * The one place staged work is reviewed: what the task asked for, its line counts, the
   * ways forward, and each file's diff below. Rendering again replaces the card, so it
   * always shows the task as it is now.
   */
  async function renderPersistedReview(task: AiWorkspaceTaskView): Promise<void> {
    const changes = await window.adcode.aiWorkspace.changes(task.id);
    transcript.querySelectorAll(`[data-task-review="${task.id}"]`).forEach((node) => node.remove());
    const summary = document.createElement("section");
    summary.className = "task-review-summary";
    summary.dataset["taskReview"] = task.id;
    const title = document.createElement("h3");
    title.textContent = task.prompt;
    const state = document.createElement("p");
    state.setAttribute("role", "status");
    const hunks = changes.flatMap(change => change.hunks);
    state.textContent = `${summarizeAiWorkspaceTask(task)} · +${hunks.reduce((n, h) => n + h.replacement.length, 0)} −${hunks.reduce((n, h) => n + h.original.length, 0)}`;
    const actions = document.createElement("div");
    actions.className = "task-review-actions";
    const action = (label: string, run: () => void, primary = false): HTMLButtonElement => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = primary ? "chat-send" : "ghost-button";
      button.textContent = label;
      button.addEventListener("click", run);
      actions.append(button);
      return button;
    };
    const settle = (): void => {
      for (const button of transcript.querySelectorAll<HTMLButtonElement>(`[data-task-review="${task.id}"] .diff-actions button`)) button.disabled = true;
    };
    const applyAll = action("Apply all changes", () => {
      applyAll.disabled = true;
      // All means all: whatever the task holds now, not only what was listed when drawn.
      void window.adcode.aiWorkspace.changes(task.id).then(current =>
        window.adcode.aiWorkspace.apply(task.id, current.map(change => ({ path: change.path, acceptedHunkIds: change.hunks.map(h => h.id) })))
      ).then(result => {
        paintWorkspaceTask(result.task);
        state.textContent = result.message;
        paintActions(result.task);
        if (result.ok) settle();
        else applyAll.disabled = false;
      }).catch((error: unknown) => {
        state.textContent = applyFailureMessage(error, "Could not apply changes. Your project may have changed; review and retry.");
        applyAll.disabled = isUnavailableTask(error);
      });
    }, true);
    const discard = action("Discard", () => {
      void (async () => {
        if (!await askThemed({ title: "Discard these changes?", body: "The staged changes are thrown away. Your project files are not touched.", confirmLabel: "Discard", danger: true })) return;
        discard.disabled = true;
        try {
          const discarded = await window.adcode.aiWorkspace.discard(task.id);
          paintWorkspaceTask(discarded);
          state.textContent = discarded === null ? "This task is already gone." : "Discarded - your project files were not touched.";
          if (discarded !== null) paintActions(discarded);
          settle();
        } catch {
          state.textContent = "Could not discard these changes. Try again.";
        } finally {
          discard.disabled = false;
        }
      })();
    });
    const rollback = action("Roll back", () => {
      rollback.disabled = true;
      void window.adcode.aiWorkspace.rollback(task.id).then((result) => {
        paintWorkspaceTask(result.task);
        state.textContent = result.message;
        paintActions(result.task);
      }, () => {
        state.textContent = "Could not roll back this task. Try again.";
      }).finally(() => { rollback.disabled = false; });
    });
    if (deps.openPreview) action("Open preview", deps.openPreview);
    action("Work history", () => { void renderPersistedTrace(task).catch(() => { state.textContent = "Could not load work history. Try again."; }); });
    function paintActions(current: AiWorkspaceTaskView): void {
      const allowed = aiWorkspaceActions(current);
      applyAll.hidden = !allowed.review || changes.length === 0;
      discard.hidden = !allowed.discard;
      rollback.hidden = !allowed.rollback;
    }
    paintActions(task);
    summary.append(title, state, actions);
    transcript.append(summary);
    if (changes.length === 0) {
      state.textContent = `${summarizeAiWorkspaceTask(task)} · No pending file changes. Open work history for recorded commands and results.`;
      scrollToEnd();
      return;
    }
    for (const change of changes) transcript.append(persistedDiff(task, change));
    scrollToEnd();
  }

  async function renderPersistedTrace(task: AiWorkspaceTaskView): Promise<void> {
    const events = await window.adcode.aiWorkspace.traces(task.id);
    if (events.length === 0) {
      taskStatus("No operational trace events yet.");
      return;
    }
    // Long tool runs record a start and a finish per call. Pairing them keeps
    // the history readable, and the cap keeps a 40-step task to one screen.
    const grouped = groupWorkspaceTraces(events);
    const visible = grouped.slice(0, TRACE_PREVIEW_LIMIT);
    for (const row of visible) {
      trace(
        row.count > 1 ? `${row.summary} · ${traceTone(row.outcome) === "ok" ? "done" : row.outcome}` : row.summary,
        row.detail,
        traceTone(row.outcome),
      );
    }
    if (grouped.length > visible.length) {
      const remaining = grouped.length - visible.length;
      const more = bubble(
        "assistant",
        `${remaining} more step${remaining === 1 ? "" : "s"} recorded for this task.`,
      );
      const show = document.createElement("button");
      show.type = "button";
      show.className = "chat-send chat-nudge-action";
      show.textContent = `Show all ${grouped.length} steps`;
      show.addEventListener("click", () => {
        show.disabled = true;
        for (const row of grouped.slice(visible.length)) {
          trace(
            row.count > 1 ? `${row.summary} · ${traceTone(row.outcome) === "ok" ? "done" : row.outcome}` : row.summary,
            row.detail,
            traceTone(row.outcome),
          );
        }
        more.dataset["nudge"] = "trace-expanded";
      });
      more.append(show);
      scrollToEnd();
    }
  }

  window.adcode.aiWorkspace.onChanged((task) => {
    paintWorkspaceTask(task);
    paintFolderBanner();
  });
  void refreshWorkspaceTask();
  paintFolderBanner();

  /* ── Events from the agent ────────────────────────────────────────────── */

  function setSendMode(mode: "send" | "stop"): void {
    // Sending from a conversation that has no id yet: its first event or run names it.
    if (mode === "stop" && activeSessionId === null) awaitingNewChat = true;
    working.hidden = mode !== "stop";
    if (mode === "stop") {
      resumeOnSwitch = null;
      transcript.append(working);
      scrollToEnd();
    } else {
      working.remove();
      hideLimitCard();
      adtentionLine.clear();
    }
    const wasWorking = card.dataset["working"] === "true";
    card.dataset["working"] = String(mode === "stop");
    if (wasWorking !== (mode === "stop")) for (const listener of busyListeners) listener(mode === "stop");
    if (mode === "stop") {
      setWorkingPhase("thinking");
      workingStop.disabled = false;
      if (!wasWorking) workingSince = Date.now();
      paintElapsed();
      workingClock ??= window.setInterval(paintElapsed, 1_000);
    } else if (workingClock !== null) {
      window.clearInterval(workingClock);
      workingClock = null;
    }
    sendButton.dataset["mode"] = mode;
    // Cursor-style stop: while a turn runs the button stops it, so it stays
    // enabled and wears a spinner ring (CSS) rather than going dead. Enter with
    // something typed queues it for when the turn finishes; with nothing, it stops.
    sendButton.disabled = false;
    sendButton.setAttribute("aria-busy", String(mode === "stop"));
    input.setAttribute("aria-busy", String(mode === "stop"));
    if (mode === "stop") {
      sendButton.replaceChildren(createIcon("M5 5h6v6H5z"));
      sendButton.title = "Stop this turn";
      sendButton.setAttribute("aria-label", "Stop this turn");
    } else {
      sendButton.replaceChildren(createIcon("M8 12V4M4 8l4-4 4 4"));
      sendButton.title = "Send (Enter)";
      sendButton.setAttribute("aria-label", "Send message");
    }
    refreshStopTitle();
    paintWorkingStatus();
  }

  window.adcode.ai.onEvent((raw) => handleAgentEvent(raw));
  // An older cloud sandbox (a page deployed ahead of it) knows no runs: it answers nothing, and
  // its events carry no conversation, which reads as "the chat on screen" - as before.
  window.adcode.ai.onRunsChanged((list) => applyRuns(Array.isArray(list) ? list : []));
  void window.adcode.ai.runs().then((list) => applyRuns(Array.isArray(list) ? list : []), () => undefined);

  /** One agent event, live or replayed. `replaying` skips what must happen once: opening the preview. */
  function handleAgentEvent(raw: unknown, replaying = false): void {
    const event = raw as { kind: string; [key: string]: unknown };
    const eventSession = typeof event["sessionId"] === "string" ? event["sessionId"] : null;
    // How a run ended, for its mark in History - for every chat, shown or not.
    if (event.kind === "run-ended") {
      const ended = event["ended"];
      if (eventSession !== null && (ended === "finished" || ended === "stopped" || ended === "failed")) runEndings.set(eventSession, ended);
      return;
    }
    // Gravity's card for a message (main/gravityAds.ts): kept until the reply finishes. Not a
    // turn event - it must not start a turn or touch the transcript.
    // A message went to the model (main/adtentionAds.ts): the working row may ask for ADtention's line.
    if (event.kind === "adtention-slot") {
      if (eventSession !== null && !replaying) adtentionLine.ask(eventSession);
      return;
    }
    if (event.kind === "gravity-ad") {
      if (eventSession === null || replaying) return;
      if (event["pending"] === true) gravity.asked(eventSession);
      else gravity.settle(eventSession, typeof event["ad"] === "object" && event["ad"] !== null && !Array.isArray(event["ad"]) ? event["ad"] as Record<string, unknown> : null);
      return;
    }
    // Another chat's work: History shows it working, and opening that chat shows all of it.
    if (!eventIsShown(eventSession)) return;
    if (!replaying && replayingFor !== null && eventSession === replayingFor) return;
    if (event.kind === "included-request") {
      includedFeedbackRequest = typeof event["requestId"] === "string" ? event["requestId"] : null;
      if (streamingBubble !== null && includedFeedbackRequest !== null) streamingBubble.dataset["includedRequestId"] = includedFeedbackRequest;
      return;
    }
    // Flush before tool boundaries, cancellation, and completion so no final text
    // is stranded in a scheduled frame or attached to the next message.
    if (event.kind !== "text") flushStream();
    if (event.kind === "context") {
      const tokens = Number(event["tokens"]);
      const contextWindow = Number(event["contextWindow"]);
      if (lastUsage !== null && Number.isFinite(tokens) && Number.isFinite(contextWindow)) {
        contextRequest += 1;
        lastUsage = { ...lastUsage, tokens, contextWindow };
        contextMeter.update(lastUsage);
      } else refreshContextMeter();
      return;
    }
    if (event.kind === "compacted") {
      const summary = String(event["summary"] ?? "");
      if (summary.trim().length > 0) currentSummary = summary;
      transcript.append(compactionDivider());
      scrollToEnd();
      // Compact now between turns is not a turn; one that happened mid-turn is part of it.
      if (!turnActive) return;
    }
    // Turns are followed from the events, which every window receives - a turn may have
    // started in the other window's chat, or from an automation, not from this composer.
    const ending = event.kind === "turn-end" || event.kind === "error" || event.kind === "cancelled" || event.kind === "refusal";
    if (!ending && !turnActive) {
      turnActive = true;
      turnStartedAt = Date.now();
      // A turn this composer did not start - the other window's, a schedule's - can still
      // be stopped from here: it is the same assistant, and it needs the same Stop.
      if (sendButton.dataset["mode"] !== "stop") setSendMode("stop");
      ensureAuthor();
      // A new turn gets its own plan and its own view, below its own question.
      planCard = null;
      viewCard = null;
      live.chatWindow.reset();
    } else if (ending && turnActive) {
      turnActive = false;
      settleAuthorLines();
      live.chatWindow.finish(event.kind === "turn-end");
      void offerStagedChanges(turnStartedAt);
    }

    // Code being written or a command running: watch it in the turn's live window.
    const liveWindow = live.chatWindow.handle(event);
    if (liveWindow !== null) {
      ensureTimeline();
      streamingBubble?.classList.remove("is-streaming");
      streamingBubble = null;
      transcript.append(liveWindow);
      bringCardsDown();
      scrollToEnd();
    } else if (event.kind !== "text" && live.chatWindow.current() !== null) {
      // The window is in use - reading, typing, running: keep it beside the latest work.
      bringCardsDown();
    }
    // Anything but a status line means the paused task is moving again.
    if (event.kind !== "status") { waitingForIncludedLimit = false; if (!(choosingModel && event.kind === "cancelled")) includedWaitGeneration += 1; hideLimitCard(); }
    if (event.kind === "tool-draft") {
      const path = typeof event["path"] === "string" ? event["path"] : null;
      const label = path === null ? "Writing a file" : `Writing ${path}`;
      setWorkingTool(label);
      ensureTimeline().setStatus(label);
      return;
    }

    switch (event.kind) {
      case "text": {
        setWorkingPhase("writing");
        // Append to the live bubble rather than creating one per delta. The
        // bubble streams with a blinking orange caret (CSS) until turn-end.
        if (streamingBubble === null) {
          streamingBubble = bubble("assistant", "");
          // Text between steps belongs to the timeline, in order with them.
          placeText(streamingBubble);
        }
        messageSources.set(streamingBubble, `${messageSources.get(streamingBubble) ?? ""}${String(event["text"])}`);
        dirtyMessages.add(streamingBubble);
        if (open && !document.hidden) streamPaint.schedule();
        break;
      }

      case "status": {
        // Host progress, not model reasoning: "Waiting 21s for Groq's rate limit" is
        // shown live, so a wait never reads as a hang.
        const text = String(event["text"] ?? "");
        const pause = parseLimitPause(event["limit"]);
        if (pause !== null) {
          waitingForIncludedLimit = true;
          limitCard.show(pause);
          if (working.isConnected) transcript.insertBefore(limitCard.element, working);
          else transcript.append(limitCard.element);
          setWorkingLabel("Paused until the limit resets", "sleeping");
          ensureTimeline().setStatus("Paused until the limit resets");
          scrollToEnd();
          break;
        }
        hideLimitCard();
        waitingForIncludedLimit = false;
        if (/^(?:Free AI (?:allowance reached|is temporarily limited)|This (?:session|week)'s free AI credits are used up)\./.test(text)) waitingForIncludedLimit = true;
        else if (text === "Checking the limit and resuming this task automatically…") waitingForIncludedLimit = false;
        // A helper's own line ("Helper 2 of 3 · Tests: editing src/a.ts") belongs to its
        // row in the helpers step, not beside the heading.
        if (timeline?.helperStatus(text) === true) break;
        setWorkingLabel(text);
        ensureTimeline().setStatus(text);
        break;
      }

      case "continuing": {
        // Out of steps, and Keep going until done is on: the main process carries on by itself.
        const label = `Reached the step limit - keeping going (${String(event["count"] ?? "")} of ${String(event["limit"] ?? "")})`;
        setWorkingLabel(label);
        ensureTimeline().setStatus(label);
        break;
      }

      case "compacting": {
        setWorkingLabel("Compacting the conversation");
        ensureTimeline().setStatus("Compacting the conversation");
        break;
      }

      case "thinking": {
        setWorkingPhase("thinking");
        // Thinking after text: that text is finished.
        streamingBubble?.classList.remove("is-streaming");
        streamingBubble = null;
        ensureTimeline().thinking(String(event["text"] ?? ""));
        scrollToEnd();
        break;
      }

      case "tool-call": {
        const call = event["call"] as { id?: string; name: string; input: unknown };
        if (call.name === "open_preview" && call.id) previewCalls.add(call.id);
        if (call.name === "update_plan") {
          const steps = planStepsFrom(call.input);
          if (steps.length > 0) {
            if (planCard === null) {
              planCard = createPlanCard();
              transcript.append(planCard.element);
            }
            planCard.update(steps);
            bringCardsDown();
          }
        }
        setWorkingTool(toolHeaderLabel(call.name));
        const rowId = typeof call.id === "string" && call.id.length > 0 ? call.id : `${call.name}-${String(Date.now())}`;
        ensureTimeline().toolCall({ id: rowId, name: call.name, detail: summarizeToolInput(call.input), input: call.input });
        // That bubble is finished: without this its streaming caret blinked forever.
        streamingBubble?.classList.remove("is-streaming");
        streamingBubble = null;
        scrollToEnd();
        break;
      }

      case "agent-tool": {
        // A coding CLI's own tool call: the same row ADCode's own tool of that kind draws,
        // opened when the call starts and settled under the same id when it ends.
        streamingBubble?.classList.remove("is-streaming");
        streamingBubble = null;
        const tool = outsideToolFrom(event["tool"]);
        const steps = ensureTimeline();
        if (tool === null) {
          // Not a shape this window knows: still said, as a line of the agent's activity.
          const raw = (typeof event["tool"] === "object" && event["tool"] !== null ? event["tool"] : {}) as Record<string, unknown>;
          const words = [raw["name"], raw["detail"]].filter((part): part is string => typeof part === "string" && part !== "").join(": ");
          if (words !== "") steps.thinking(`› ${words}\n`);
          break;
        }
        let rows = outsideRows.get(steps);
        if (rows === undefined) outsideRows.set(steps, (rows = new Map()));
        const name = outsideToolRowName(tool);
        if (!rows.has(tool.id)) {
          // A settle for a call this turn never showed opens nothing: it names no tool to draw.
          if (tool.status !== "running" && tool.name === "") break;
          rows.set(tool.id, false);
          setWorkingTool(toolHeaderLabel(name));
          steps.toolCall({ id: tool.id, name, detail: tool.detail });
        }
        if (tool.status !== "running" && rows.get(tool.id) === false) {
          rows.set(tool.id, true);
          steps.toolResult(tool.id, tool.status === "done");
        }
        scrollToEnd();
        break;
      }

      case "tool-result": {
        setWorkingTool("Reviewing results");
        const isError = event["isError"] === true;
        const toolCallId = typeof event["toolCallId"] === "string" ? event["toolCallId"] : null;
        if (toolCallId !== null && previewCalls.delete(toolCallId)) {
          try {
            const result = JSON.parse(String(event["content"])) as { type?: string; status?: PreviewStatus; page?: string | null };
            if (result.type === "live-preview" && result.status) {
              const page = typeof result.page === "string" ? result.page : null;
              chatPreview.show(result.status, page);
              if (page !== null && !replaying) deps.showPreviewPage?.(page);
            }
          } catch { /* A failed tool's text stays in the activity trace. */ }
        }
        // The page the assistant looked at, as it saw it.
        const pictures = Array.isArray(event["images"]) ? (event["images"] as { mediaType?: unknown; data?: unknown }[]) : [];
        const picture = pictures[0];
        if (event["name"] === "view_page" && picture !== undefined && typeof picture.data === "string" && (picture.mediaType === "image/jpeg" || picture.mediaType === "image/png")) {
          if (viewCard === null) {
            viewCard = createAgentViewCard(openPageInChat);
            transcript.append(viewCard.element);
          }
          viewCard.update({ image: `data:${picture.mediaType};base64,${picture.data}`, report: String(event["content"] ?? "") });
          bringCardsDown();
        }
        ensureTimeline();
        // A delegation's result is its helpers' endings and reports, not one row's outcome.
        if (event["name"] === "delegate_task") timeline?.helperResult(toolCallId, typeof event["content"] === "string" ? event["content"] : "", !isError);
        // An edit brings its lines: "+6 −5" and the diff under its row (editDiffView.ts).
        else timeline?.toolResult(toolCallId, !isError, parseEditDiff(event["diff"]));
        scrollToEnd();
        break;
      }

      case "refusal":
        waitingForIncludedLimit = false;
        planCard?.finish("stopped");
        streamingBubble?.classList.remove("is-streaming");
        streamingBubble = null;
        finishTimeline("declined");
        setSendMode("send");
        bubble("assistant", `The model declined this request. ${String(event["detail"] ?? "")}`.trim());
        break;

      case "error": {
        waitingForIncludedLimit = false;
        streamingBubble?.classList.remove("is-streaming");
        streamingBubble = null;
        finishActivityFailed();
        setSendMode("send");
        holdGoal("the last turn failed");
        const detail = String(event["detail"] ?? "unknown");
        // A capped task pauses: offer the ways forward as buttons.
        if (/token budget|token-limit/i.test(detail)) {
          trace("Error", detail, "error");
          budgetNudge();
          break;
        }
        // Unsaved files block file tools: name the way out as buttons.
        if (/isolated task begins/i.test(detail)) {
          trace("Error", detail, "error");
          draftNudge();
          break;
        }
        // A step or output limit stops the turn, not the work: offer to continue -
        // or, with Keep going until done on, continue without asking (five times at most).
        if (/step limit|response limit/i.test(detail)) {
          trace("Error", detail, "error");
          // A follow-up the person queued steers better than "continue": send it instead.
          // (While Keep going until done is on, the main process continues by itself and this
          // error only arrives once it has used all its continuations.)
          if (/step limit/i.test(detail) && drainFollowUps()) break;
          // The agent already continued a cut-off reply by itself, with more room each time.
          // Reaching the output limit again after a Continue means one more will not help:
          // say what will, instead of offering the same button again.
          if (/response limit/i.test(detail)) {
            outputLimitStops += 1;
            if (outputLimitStops >= 2) {
              failureCard(OUTPUT_LIMIT_AGAIN);
              break;
            }
          }
          continueNudge();
          break;
        }
        // Everything else says what went wrong, in the conversation, with the way out.
        failureCard(detail);
        break;
      }

      case "cancelled":
        waitingForIncludedLimit = false;
        planCard?.finish("stopped");
        streamingBubble?.classList.remove("is-streaming");
        streamingBubble = null;
        finishTimeline("stopped");
        setSendMode("send");
        // Stopped to send a queued follow-up now: the follow-up is the way forward.
        if (sendAfterCancel !== null) {
          const item = sendAfterCancel;
          sendAfterCancel = null;
          window.setTimeout(() => sendQueued(item), 250);
          holdGoal("you sent a queued message");
          break;
        }
        holdGoal("you stopped the turn");
        interruptedBanner();
        break;

      case "turn-end": {
        waitingForIncludedLimit = false;
        planCard?.finish("finished");
        outputLimitStops = 0;
        const finished = streamingBubble;
        finished?.classList.remove("is-streaming");
        streamingBubble = null;
        // The chime, for anyone who asked for one: a long task, or one that ended while they were elsewhere.
        if (!replaying && shouldChime({ enabled: doneSound, elapsedMs: turnStartedAt === 0 ? 0 : Date.now() - turnStartedAt, windowFocused: document.hasFocus(), failed: finished === null })) playDoneSound();
        // Fold the timeline to "Worked for Ns", leaving the answer below it, before the actions row lands.
        finishTimeline();
        setSendMode("send");
        if (finished && !finished.nextElementSibling?.classList.contains("chat-message-actions")) {
          finished.after(messageActions(finished));
          scrollToEnd();
        }
        // The sponsor strip (sponsoredReply.ts): a live finished reply only, never a replay.
        // A finished reply asks once, about that exchange; the box never asks again for the same one.
        if (finished && !replaying && sponsoredReplies) {
          const response = messageSources.get(finished) ?? "";
          if (lastUserPrompt.trim() !== "" && response.trim() !== "") sponsorExchange = { request: lastUserPrompt, response };
          const session = eventSession ?? activeSessionId ?? launchSponsorSession;
          const exchange = sponsorExchange;
          // Gravity's card first, when one came for this message: it was asked for beside the model
          // call, so it is usually here already. It takes the slot, and no other partner is asked
          // about this exchange. Without one - or beside a sponsored notification, which Gravity's
          // card may not share the screen with - the partners are asked as before.
          void gravity.take(session).then((ad) => {
            if (!sponsoredReplies) return;
            if (ad !== null && exchange !== null && !adFloor.toast) {
              const turn = sponsorAsks.claim(session, exchange);
              if (turn !== null) {
                sponsorStrip.show({ ...exchange, sessionId: session, theme: document.documentElement.dataset["theme"] === "light" ? "light" : "dark", turn, layout: "banner", gravityAd: ad });
                return;
              }
            }
            const next = nextSponsorExchange(session);
            if (next !== null) sponsorStrip.show(next);
          });
        }
        void refreshHistory();
        // /goal: a turn that made progress is followed by the next one, unless the person queued theirs.
        if (!replaying) continueGoal(finished === null ? "" : messageSources.get(finished) ?? "");
        // A follow-up typed while this turn ran goes now.
        drainFollowUps();
        // A chat that has run all day sets its oldest finished elements aside.
        transcriptWindow.trim();
        break;
      }
    }
  }

  /*
   * What an automatic-mode turn changed, with Undo.
   *
   * The safety net for "Apply automatically": the files the turn touched, each one a way
   * into the editor, and one button that puts them all back. Undo refuses to overwrite
   * edits the user made afterwards until they say so.
   */
  window.adcode.ai.onCheckpoint((checkpoint) => {
    // Another chat's changes: its Undo card is there when that chat is opened.
    if (checkpoint.sessionId !== undefined && checkpoint.sessionId !== activeSessionId) return;
    appendEditSummary(checkpoint);
    scrollToEnd();
  });
  function appendEditSummary(checkpoint: AiCheckpointView): void {
    transcript.append(createEditSummary(checkpoint, {
      openFile: path => deps.openExternalPath(path),
      undo: (id, force) => window.adcode.ai.undoCheckpoint(id, force),
    }));
  }

  /*
   * The assistant asking the user something.
   *
   * `ask_user` blocks its turn until the card comes back, so the card is drawn in the chat
   * the question belongs to; a chat that is not on screen keeps its card - and its History
   * mark - until it is opened. The first answer from any window settles it everywhere.
   */
  window.adcode.ai.onQuestion((view) => {
    if (typeof view?.id !== "string" || !Array.isArray(view.questions) || view.questions.length === 0) return;
    if (questionCards.has(view.id)) return;
    const card = createQuestionCard(view, (answers) => {
      window.adcode.ai.answerQuestion(view.id, answers ?? []);
    });
    questionCards.set(view.id, { view, card });
    if (view.sessionId === activeSessionId) {
      transcript.append(card.element);
      scrollToEnd();
      deps.requestOpen();
    } else {
      questionWaiting.add(view.sessionId);
      paintWorkingStatus();
    }
  });
  window.adcode.ai.onQuestionDone((done: AiQuestionDoneView) => {
    const entry = typeof done?.id === "string" ? questionCards.get(done.id) : undefined;
    if (entry === undefined) return;
    questionCards.delete(done.id);
    questionWaiting.delete(entry.view.sessionId);
    entry.card.finish(Array.isArray(done.answers) ? done.answers : null);
    paintWorkingStatus();
  });
  /* ── Sending ──────────────────────────────────────────────────────────── */

  /**
   * Send what the composer holds. `fromKey` is Enter: while a turn runs, Enter with something
   * typed queues it for when the turn finishes, and the button - a stop square - still stops.
   */
  function submit(fromKey = false): void {
    closeOpenMenu();
    // Nothing hidden reaches the model, however it got into the box: typed, dropped, a
    // draft from a button or the phone. Paste already cleaned and said so.
    const visible = withoutHiddenText(input.value);
    if (visible !== input.value) {
      input.value = visible;
      autogrowComposer();
    }
    // A Team suggestion still waiting on its debounce belongs to text that is leaving now.
    if (suggestionTimer !== null) {
      window.clearTimeout(suggestionTimer);
      suggestionTimer = null;
    }

    /*
     * A command typed out in full works like one picked from the menu. Actions act at once,
     * even mid-turn - `/model` while an answer streams opens the picker - and `/compact
     * <focus>` makes room rather than asking anything. Review and commit fetch the diff
     * first, then send (or queue) as typed; the main process expands every prompt command.
     */
    const typed = parseSlashCommand(input.value);
    if (typed !== null && typed.command.kind === "action") {
      // These read the words after them; the others leave them in the composer.
      input.value = ["new", "compact", "goal", "btw", "stash", "parallel"].includes(typed.command.id) ? "" : typed.rest;
      autogrowComposer();
      composerMenu.hide();
      runSlashAction(typed.command.id, typed.rest);
      return;
    }
    if (typed !== null && typed.command.kind === "diff" && !pending.some((item) => item.name === DIFF_CHIP)) {
      void attachUncommittedDiff().then((attached) => { if (attached) submit(fromKey); });
      return;
    }

    // A document still being read would be left out of the message. Stopping a turn never waits.
    const stopping = sendButton.dataset["mode"] === "stop" && (!fromKey || (input.value.trim().length === 0 && pending.length === 0));
    if (reading.size > 0 && !stopping) {
      complain(`Still reading ${[...reading].join(", ")} - send again in a moment.`);
      return;
    }

    if (sendButton.dataset["mode"] === "stop") {
      if (fromKey && (input.value.trim().length > 0 || pending.length > 0)) {
        if (followUps.add(input.value, pending) !== null) {
          input.value = "";
          autogrowComposer();
          pending = [];
          renderAttachments();
          refreshStopTitle();
        }
        return;
      }
      // Cursor-style stop: with nothing typed, the send key stops the running turn.
      stopTurn();
      return;
    }
    const text = input.value;
    if (text.trim().length === 0 && pending.length === 0) return;

    // Explicitly not connected: printing the message into a turn that cannot
    // run answers nothing. Say the true thing instead — how to start — with a
    // button that does it. (Unknown status proceeds; the backend reports back.)
    if (modelLabel.dataset["ready"] === "false") {
      // The pill refreshes on a timer, so "not connected" can be a few seconds stale - the
      // welcome connects a model and sends the idea straight after. Ask once more first.
      if (!readyRechecked) {
        readyRechecked = true;
        void refreshModelStatus().finally(() => submit());
        return;
      }
      readyRechecked = false;
      // The message stays in the composer and goes by itself once a model answers.
      connectNudge(text.trim().length > 0 ? text : null);
      input.focus();
      return;
    }
    readyRechecked = false;

    /*
     * A build request with no folder open: make the project, then send. The person has an
     * idea, not a folder, and "open a project folder" was the step that stopped them.
     */
    if (!skipProjectOnce && currentFolderRoot === null && deps.createProjectFor !== undefined && pending.length === 0 && looksLikeBuildRequest(text)) {
      const idea = text;
      input.value = "";
      autogrowComposer();
      taskStatus("Making a project folder for this…");
      void deps.createProjectFor(idea).then(
        (created) => {
          input.value = created ? firstBuildPrompt(idea, true) : idea;
          autogrowComposer();
          // `created` false means no folder; send anyway, as a general question.
          if (!created) skipProjectOnce = true;
          submit();
        },
        () => {
          input.value = idea;
          skipProjectOnce = true;
          submit();
        },
      );
      return;
    }
    skipProjectOnce = false;

    if (activeSuggestion !== null) {
      activeSuggestion = null;
      teamPanel.hidden = true;
    }

    const payload: AiAttachmentView[] = pending.map((item) => ({
      name: item.name,
      kind: item.kind,
      mediaType: item.mediaType,
      data: item.data,
    }));
    const editor = currentEditorContext();
    composerMenu.hide();

    if (
      !dispatchChatSend(
        text,
        {
          showUser: (message, attachments) => bubble("user", message, attachments),
          // The chat this composer shows, by id: left out, the main process used whichever chat it
          // last had on screen, and a message sent while another chat was still opening (or from
          // a second window) landed in the wrong conversation.
          aiSend: (message, attachments) => window.adcode.ai.send(message, attachments, editor, activeSessionId ?? undefined),
          onFailure: () => {
            // A send that returned false failed, whichever of this and the error event
            // arrives first - the block must never read "Worked for" after a failure.
            finishActivityFailed();
            setSendMode("send");
          },
        },
        payload,
      )
    ) {
      return;
    }

    rememberSent(text);
    forgetSentDraft(browserStore, text);
    input.value = "";
    autogrowComposer();
    clearAttachments();
    setSendMode("stop");
    streamingBubble = null;
    // Default "Thinking" state before the first backend event arrives.
    resetActivity();
    ensureTimeline();
  }

  /* Drag-drop and paste share the strip: whatever brought the file, it lands pending. */

  function hasFiles(event: DragEvent): boolean {
    return event.dataTransfer?.types.includes("Files") === true;
  }

  card.addEventListener("dragenter", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    card.dataset["drop"] = "true";
  });
  card.addEventListener("dragover", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  });
  card.addEventListener("dragleave", (event) => {
    if (event.relatedTarget !== null && card.contains(event.relatedTarget as Node)) return;
    delete card.dataset["drop"];
  });
  card.addEventListener("drop", (event) => {
    delete card.dataset["drop"];
    if (!hasFiles(event) || event.dataTransfer === null) return;
    event.preventDefault();
    void addFiles([...event.dataTransfer.files]);
  });

  input.addEventListener("paste", (event) => {
    const files = event.clipboardData === null ? [] : [...event.clipboardData.files];
    if (files.length === 0) {
      const pasted = event.clipboardData?.getData("text/plain") ?? "";
      const clean = stripHiddenText(pasted);
      // A log or a file's worth of text becomes an attachment instead of filling the box.
      if (takeBigPaste(clean.text)) {
        event.preventDefault();
        if (clean.removed > 0) withoutHiddenText(pasted);
        return;
      }
      // Hidden characters are taken out as the text lands, so the warning comes before Send.
      if (clean.removed > 0) {
        event.preventDefault();
        input.setRangeText(withoutHiddenText(pasted), input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, "end");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        autogrowComposer();
      }
      return;
    }
    // Pasting a screenshot must attach it, not dump binary into the prompt.
    event.preventDefault();
    void addFiles(files);
  });

  /*
   * Right-click in the box. Electron draws no menu of its own, so a right-click here used to do
   * nothing at all. Paste is the window's real paste - the one Ctrl+V makes - so a copied
   * screenshot or a file copied in Explorer attaches, and a long log becomes an attachment,
   * exactly as from the keyboard.
   */
  const inputMenu = createContextMenu(document.body);
  attachContextMenuDismissal(inputMenu, () => input.focus());
  const modifier = navigator.platform.toLowerCase().startsWith("mac") ? "Cmd" : "Ctrl";
  function nativeEdit(command: EditCommand): () => Promise<void> {
    return async () => {
      input.focus();
      await window.adcode.clipboard.edit(command).catch(() => complain("The clipboard could not be reached. Try the keyboard shortcut instead."));
    };
  }
  input.addEventListener("contextmenu", (event) => {
    // A browser has its own menu with a real Paste in it; on the web, that one stays.
    if (isWebSurface()) return;
    event.preventDefault();
    const selected = input.selectionStart !== input.selectionEnd;
    inputMenu.open(event.clientX, event.clientY, [
      { label: "Cut", accelerator: `${modifier}+X`, disabled: !selected, run: nativeEdit("cut") },
      { label: "Copy", accelerator: `${modifier}+C`, disabled: !selected, run: nativeEdit("copy") },
      { label: "Paste", accelerator: `${modifier}+V`, run: nativeEdit("paste") },
      {
        label: "Paste as plain text",
        accelerator: `${modifier}+Shift+V`,
        // The same as Ctrl+Shift+V: a long text goes into the box instead of becoming a file.
        run: async () => {
          pasteInline = true;
          await nativeEdit("paste")();
          window.setTimeout(() => { pasteInline = false; }, 1_000);
        },
      },
      { kind: "separator" },
      { label: "Select all", accelerator: `${modifier}+A`, disabled: input.value.length === 0, run: () => { input.focus(); input.select(); } },
      { kind: "separator" },
      { label: "Attach files…", run: () => filePicker.click() },
    ], () => undefined);
  });

  composer.addEventListener("submit", (event) => {
    event.preventDefault();
    submit();
  });

  input.addEventListener("keydown", (event) => {
    // A key that finishes an IME composition belongs to the IME, not to send.
    if (event.isComposing) return;
    // Ctrl+1-9 (Cmd on a Mac) switches to that favourite model.
    if (modelPicker.handleShortcut(event)) return;
    // An open `/` or `@` menu owns arrows, Enter, Tab and Escape.
    if (composerMenu.handleKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const singleLine = !input.value.includes("\n");
    if (event.key === "ArrowUp" && !event.shiftKey && singleLine && (input.value.length === 0 || historyIndex !== null)) {
      if (recallPrompt(-1)) event.preventDefault();
      return;
    }
    if (event.key === "ArrowDown" && !event.shiftKey && historyIndex !== null) {
      if (recallPrompt(1)) event.preventDefault();
      return;
    }
    // Enter sends, Shift+Enter is a newline - the convention every chat surface uses.
    // While the assistant works, Enter queues what was typed for when it finishes, and
    // Ctrl+Enter stops it and sends now; Ctrl+Shift+Enter sends the oldest queued message.
    if (event.key === "Enter") {
      const action = composerEnterAction(
        { shift: event.shiftKey, mod: modifier === "Cmd" ? event.metaKey : event.ctrlKey },
        { running: sendButton.dataset["mode"] === "stop", typed: input.value.trim().length > 0 || pending.length > 0, queued: followUps.items().length },
      );
      if (action === null) return;
      event.preventDefault();
      if (action === "submit") submit(true);
      else if (action === "sendNow") sendNowFromComposer();
      else if (action === "sendFirstQueued") {
        const first = followUps.items()[0];
        if (first !== undefined) sendFollowUpNow(first.id);
      }
    }
  });

  /** Ctrl+Enter mid-turn: what is typed goes now, not after the turn - the turn stops for it. */
  function sendNowFromComposer(): void {
    // A typed command keeps its own path (an action acts at once; a review fetches its diff).
    if (parseSlashCommand(input.value) !== null) {
      submit(true);
      return;
    }
    if (reading.size > 0) {
      complain(`Still reading ${[...reading].join(", ")} - send again in a moment.`);
      return;
    }
    const item = followUps.add(withoutHiddenText(input.value), pending);
    if (item === null) return;
    input.value = "";
    autogrowComposer();
    pending = [];
    renderAttachments();
    refreshStopTitle();
    sendFollowUpNow(item.id);
  }
  input.addEventListener("input", () => refreshStopTitle());

  /**
   * Stop the running turn. The send button, the "is writing" row, Esc, and the turn's live
   * window all come here, so stopping means one thing wherever it is asked for.
   */
  function stopTurn(): void {
    if (sendButton.dataset["mode"] !== "stop") return;
    const onlyWaiting=recoveryWaiting && (activeSessionId===null || !runningChats.has(activeSessionId));
    recoverySend?.abort(); recoverySend=null; recoveryWaiting=false; recoverySendGeneration+=1;
    waitingForIncludedLimit = false;
    includedWaitGeneration += 1;
    closeOpenMenu();
    if(onlyWaiting){setSendMode("send");return;}
    setWorkingLabel("Stopping");
    workingStop.disabled = true;
    window.adcode.ai.cancel(activeSessionId ?? undefined);
  }

  // Esc stops a running turn from anywhere in the chat. Marked handled, so the floating
  // panel's own Escape (close) waits until there is nothing left to stop.
  card.addEventListener("keydown", (event) => {
    // Ctrl+F (Cmd+F on a Mac) anywhere in the chat finds in this conversation.
    const mod = modifier === "Cmd" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (mod && !event.shiftKey && !event.altKey && event.code === "KeyF" && !event.defaultPrevented) {
      event.preventDefault();
      findInConversation();
      return;
    }
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
    if (sendButton.dataset["mode"] !== "stop") return;
    event.preventDefault();
    stopTurn();
  });

  /** The stop button says what Enter would do while a turn runs. */
  function refreshStopTitle(): void {
    if (sendButton.dataset["mode"] !== "stop") return;
    sendButton.title = stopButtonTitle(input.value.trim().length > 0 || pending.length > 0, modifier);
  }

  /** Send a queued follow-up as its own turn, retrying while the last turn finishes returning. */
  function sendQueued(item: QueuedMessage<PendingAttachment>, attempts = 12): void {
    const payload: AiAttachmentView[] = item.attachments.map((one) => ({ name: one.name, kind: one.kind, mediaType: one.mediaType, data: one.data }));
    const text = item.text.trim();
    if (attempts === 12) {
      bubble("user", text, payload);
      rememberSent(item.text);
      setSendMode("stop");
      streamingBubble = null;
      resetActivity();
      ensureTimeline();
    }
    void sendRecovery(text, payload.length === 0 ? undefined : payload, currentEditorContext());
  }

  /** The next queued follow-up, once the turn before it has finished well. */
  function drainFollowUps(): boolean {
    const next = followUps.next();
    if (next === undefined) return false;
    window.setTimeout(() => sendQueued(next), 250);
    return true;
  }

  /** Send now: stop the running turn, then send this one. */
  function sendFollowUpNow(id: number): void {
    const item = followUps.take(id);
    if (item === undefined) return;
    if (sendButton.dataset["mode"] === "stop") {
      sendAfterCancel = item;
      window.adcode.ai.cancel(activeSessionId ?? undefined);
      return;
    }
    sendQueued(item);
  }

  function canOfferAnotherTeam(): boolean {
    return (
      activeTeam === null ||
      activeTeam.state === "completed" ||
      activeTeam.state === "cancelled"
    );
  }

  async function suggestForComposer(manual: boolean): Promise<void> {
    // An AI Team merges its agents' work through git worktrees: a desktop feature, never offered on the web.
    if (!aiTeamAvailable) return;
    const prompt = input.value.trim();
    if (prompt.length === 0 || parseSlashCommand(prompt)?.command.id === "team") {
      // The automatic offer fires after a debounce, by when a fast Enter has already emptied
      // the composer: it says nothing. Asked for by hand with no task yet, the composer gets
      // `/team ` - type the task, press Enter, and the typed command sets the Team up.
      if (!manual) return;
      if (prompt.length === 0) input.value = "/team ";
      input.setSelectionRange(input.value.length, input.value.length);
      autogrowComposer();
      input.focus();
      return;
    }
    if (!canOfferAnotherTeam()) {
      teamNotice.textContent = "Finish or cancel the current Team before setting up another.";
      return;
    }
    const generation = ++suggestionGeneration;
    const fileHints = extractTeamFileHints(prompt);
    const suggested = await window.adcode.aiTeam
      .suggest({
        prompt,
        contextTokens: Math.ceil(prompt.length / 3),
        fileHints,
      })
      .catch(() => null);
    if (generation !== suggestionGeneration || input.value.trim() !== prompt) return;
    const result = suggested ?? (manual ? manualTeamSuggestion(prompt) : null);
    if (result === null) return;
    if (!manual) {
      try {
        if (localStorage.getItem(result.dismissalKey) === "dismissed") return;
      } catch {
        // A disabled local store means the suggestion may return next time.
      }
    }
    if (activeTeam?.state === "completed" || activeTeam?.state === "cancelled") activeTeam = null;
    paintTeamSuggestion(result, prompt);
  }

  manualTeam.addEventListener("click", () => api.openTeamSetup());

  input.addEventListener("input", () => {
    if (suggestionTimer !== null) window.clearTimeout(suggestionTimer);
    if (!canOfferAnotherTeam() || input.value.trim().length < 20) {
      if (activeSuggestion !== null) {
        activeSuggestion = null;
        teamPanel.hidden = true;
      }
      return;
    }
    suggestionTimer = window.setTimeout(() => {
      suggestionTimer = null;
      void suggestForComposer(false);
    }, 350);
  });

  /* ── Coordinator lifecycle ────────────────────────────────────────────── */

  const visibilityListeners: ((open: boolean) => void)[] = [];
  const announce = (): void => {
    for (const listener of visibilityListeners) listener(open);
  };

  const api: ChatWidget = {
    element: card,
    connectButton,
    busy: () => ({ busy: card.dataset["working"] === "true", title: conversationTitle.textContent ?? "" }),
    onBusyChange(listener): void {
      busyListeners.push(listener);
    },
    inspector: {
      element: inspector,
      onToggle(listener): void {
        inspectorListeners.push(listener);
      },
      close(): void {
        if (!inspectorOpen) return;
        inspectorOpen = false;
        applyDisclosures();
      },
    },
    draft(question): void {
      api.open();
      input.value = [input.value.trim(), question.trim()].filter(Boolean).join("\n\n");
      autogrowComposer();
      input.focus();
    },
    openConversation(id): Promise<void> {
      api.open();
      return resume(id);
    },
    addAttachments(files): void {
      api.open();
      void addFiles(files);
    },
    modelPickerClosed(): void {
      scheduleResume();
    },
    openModelPicker(): void {
      api.open();
      // After the card has laid out, so the popover finds the chip where it will stay.
      requestAnimationFrame(() => requestAnimationFrame(() => void modelPicker.open()));
    },
    reviewTask(task): void {
      api.open();
      // Changes waiting to apply go straight to their card; anything else opens its details.
      const waiting = aiWorkspaceActions(task).review;
      if (waiting) reviewShownFor.add(task.id);
      paintWorkspaceTask(task);
      if (waiting) {
        void renderPersistedReview(task).then(() => scrollToEnd(true), () => taskStatus("Could not load these changes. Try again."));
        return;
      }
      detailsDialog.open(task);
    },
    openTasksPopup(): void {
      openTasksPopup();
    },

    setDocked(next, historyHost): void {
      docked = next;
      externalHistory = next && !!historyHost;
      card.dataset["docked"] = String(next);
      presentationButton.replaceChildren(next ? createIcon(Maximize2) : document.createTextNode("Float"));
      presentationButton.title = next ? "Expand assistant workspace" : "Return the assistant to its floating panel";
      presentationButton.setAttribute("aria-label", presentationButton.title);
      resetButton.textContent = next ? "+" : "+ New";
      if (next) closeButton.replaceChildren(createIcon(ICON.close));
      else closeButton.textContent = "Close";
      moreActions.hidden = !next;
      moreActions.open = false;
      for (const action of secondaryActions) {
        if (next) moreMenu.append(action);
        else headerActions.insertBefore(action, resetButton);
      }
      historyHeading.textContent = next ? "Sessions" : "Chats and tasks";
      if (next && historyHost) historyHost.append(history);
      else body.prepend(history);
      applyDisclosures();
      void refreshHistory();
    },

    open(): void {
      deps.requestOpen();
    },

    shown(focus = true): void {
      if (open) return;
      open = true;
      if (dirtyMessages.size) streamPaint.schedule();
      announce();

      if (focus) requestAnimationFrame(() => {
        input.focus();
      });

      void refreshModelStatus();
      liveDock.refresh();
      refreshContextMeter();
      statusTimer = window.setInterval(() => { if (!document.hidden) void refreshModelStatus(); }, 5_000);
      void refreshWorkspaceTask();
      paintFolderBanner();
      void refreshTeam();
      if (!automationPanel.hidden) void refreshAutomations();

    },

    hidden(): void {
      if (!open) return;
      open = false;
      if (statusTimer !== null) window.clearInterval(statusTimer);
      statusTimer = null;
      announce();
    },

    newConversation(): void {
      window.dispatchEvent(new Event("adcode-private-chat"));
      api.open();
      resetButton.click();
      requestAnimationFrame(() => requestAnimationFrame(() => input.focus()));
    },

    forkConversation(): void {
      api.open();
      if (activeSessionId === null) {
        complain("Send a message first, then fork the conversation.");
        return;
      }
      void forkChat(activeSessionId);
    },

    startCommand(command): void {
      api.open();
      typeCommand(command);
    },

    openStash(): void {
      api.open();
      openStash(toolsLabel);
    },

    attachFiles(): void {
      api.open();
      filePicker.click();
    },

    findInConversation(): void {
      api.open();
      findInConversation();
    },

    openChatSwitcher(): void {
      openChatSwitcher();
    },
    openFolderMenu(): void {
      api.open();
      requestAnimationFrame(() => workspaceChips?.openFolderMenu());
    },
    openRunParallel(text?: string): void {
      openRunParallel(text ?? input.value);
    },
    showRunningNow(): void {
      runningNow.open();
    },
    showConversations(): void {
      api.open();
      if (externalHistory) {
        deps.revealHistory?.();
      } else if (!historyOpen) {
        historyOpen = true;
        applyDisclosures();
      }
      void refreshHistory();
    },

    openTeamSetup(): void {
      if (!aiTeamAvailable) return;
      runChatWidgetIntent("team", {
        open: () => api.open(),
        showTeam: () => {
          revealInspector();
          void suggestForComposer(true);
        },
        showSchedule: showScheduleComposer,
      });
    },

    compactConversation(focus?: string): void {
      api.open();
      void compactNow(focus);
    },

    showChatUsage(): void {
      api.open();
      // After the panel has laid out, so the box is placed under the chip, not where it was hidden.
      requestAnimationFrame(() => usagePopover.open());
    },

    toggleLiveRoom(): void {
      api.open();
      liveButton.click();
    },

    exportConversation(format: "markdown" | "json" = "markdown"): void {
      api.open();
      const messages = transcriptMessages().filter(([, text]) => text.trim() !== "");
      if (messages.length === 0) {
        complain("There is nothing to export yet. Send a message first.");
        return;
      }
      const title = conversationTitle.textContent?.trim() || "Conversation";
      const exported = exportConversationText(title, messages, format, new Date());
      void window.adcode.files.saveAs(exported.text, exported.fileName).then((path) => {
        if (path === null) return;
        composerNotice.textContent = `Conversation saved to ${path}`;
        composerNotice.hidden = false;
        window.setTimeout(() => { composerNotice.hidden = true; }, 6000);
      }, () => complain("The conversation could not be saved."));
    },

    viewConversationSummary(): void {
      api.open();
      viewSummary();
    },

    openScheduleComposer(): void {
      runChatWidgetIntent("schedule", {
        open: () => api.open(),
        showTeam: () => {
          revealInspector();
          void suggestForComposer(true);
        },
        showSchedule: showScheduleComposer,
      });
    },

    close(): void {
      deps.requestClose();
    },

    toggle(): void {
      if (open) api.close();
      else api.open();
    },

    isOpen: () => open,

    ask(question: string): void {
      const text = question.trim();
      if (text.length === 0) return;

      api.open();
      input.value = text;

      // `open()` focuses the input across two animation frames. Submitting inside the same
      // tick would race that: the value lands, the frame callback fires afterwards, and
      // the user is left looking at their own question sitting unsent in the box.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => submit());
      });
    },

    addContext(name: string, text: string): void {
      if (text.trim().length === 0) return;
      api.open();
      addTextContext(name, text);
      requestAnimationFrame(() => requestAnimationFrame(() => input.focus()));
    },

    openComposerMenu(trigger): void {
      api.open();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        input.focus();
        if (trigger === "/") {
          // A command reads the rest of the composer as its detail, so `/` goes first.
          if (!input.value.startsWith("/")) input.value = `/${input.value}`;
          input.setSelectionRange(1, 1);
        } else {
          attachContext.click();
          return;
        }
        refreshComposerMenu();
      }));
    },

    requestFullAccess(): void {
      api.open();
      if (fullAccess) setFullAccess(false);
      else showFullAccessCard();
    },

    setWorkspace(root: string | null): void {
      resumeGeneration += 1;
      if (root !== currentFolderRoot) {
        waitingForIncludedLimit = false;
        includedWaitGeneration += 1;
        // Another project's chat opened in this window (1 December 2026): the chat that was on
        // screen keeps working in the background, as switching chats in one project always did.
        // It used to be stopped here, so opening a chat from the list stopped the one you left.
        // The new project opens on a fresh chat (New chat's own path, which puts the old one away
        // without stopping it); a chat picked from the list arrives after, through the handoff.
        if (activeSessionId !== null) resetButton.click(); else leaveShownChat();
      }
      chatPreview.clear();
      previewCalls.clear();
      detailsDialog.close();
      tasksPopup.close();
      reviewShownFor.clear();
      currentFolderRoot = root;
      otherProjects = [];
      otherProjectsFor = "";
      liveDock.setWorkspace(root);
      paintFolderBanner();
      paintSetup();
      void refreshHistory();
      suggestionGeneration += 1;
      if (suggestionTimer !== null) {
        window.clearTimeout(suggestionTimer);
        suggestionTimer = null;
      }
      activeSuggestion = null;
      activeTeam = null;
      teamPanel.hidden = true;
      automationPanel.hidden = true;
      automationList.replaceChildren();
      if (root === null) {
        paintWorkspaceTask(null);
      } else {
        void refreshWorkspaceTask();
        void refreshTeam();
      }
    },

    onVisibilityChange(listener): void {
      visibilityListeners.push(listener);
    },
  };

  return api;
}
