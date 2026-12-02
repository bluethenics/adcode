/**
 * Fork chats: one conversation starts others that stay visible.
 *
 * A helper (`delegate_task`) is a fresh agent the parent owns and whose report is folded
 * back into one tool result. A fork is different: it is a real conversation with its own
 * tab, its own history and its own lifetime. The parent starts it from a copy of the
 * conversation so it already knows the task, then talks to it like a teammate. Forks can
 * message each other while they work, which is what makes a divided task feel like a team
 * rather than four isolated prompts.
 *
 * This module is the pure part: the tools, the task validation, the fork record and the
 * briefing a fork reads. Running agents, mailboxes and files belong to the shell.
 */
import type { ChatModelChoice, ChatSession } from "./sessions.ts";
import type { ToolDefinition } from "./types.ts";

/**
 * How many forks one call may start. Those beyond the free chat slots (AI > Chats working at
 * once) wait in line and start by themselves as slots free up.
 */
export const MAX_CHAT_FORKS = 6;
/** How many messages one fork family may exchange before it is told to finish. */
export const MAX_CHAT_FORK_MESSAGES = 40;
/** What one fork's final report may add to the parent's context. */
export const CHAT_FORK_REPORT_CHARS = 6_000;

export const FORK_CHATS_NAME = "fork_chats";
export const SEND_CHAT_MESSAGE_NAME = "send_chat_message";
export const READ_CHAT_MESSAGES_NAME = "read_chat_messages";
export const WAIT_FOR_CHAT_FORKS_NAME = "wait_for_chat_forks";
export const LIST_CHAT_FORKS_NAME = "list_chat_forks";
export const STOP_CHAT_NAME = "stop_chat";

export interface ChatForkTask {
  readonly title: string;
  readonly prompt: string;
  /**
   * Start with nothing but the prompt instead of a copy of the conversation. Cheaper and
   * faster when the conversation is long - a chat that has run all day - or the part is
   * self-contained.
   */
  readonly fresh?: boolean;
  /**
   * The model this fork runs on instead of its parent's. Set by the person's Run in parallel
   * ("same task on several models"); the tool does not offer it to the model, which cannot know
   * which models the person has connected.
   */
  readonly model?: ChatModelChoice;
}

/** A `{ provider, model }` pair; undefined when absent, null when malformed. */
function modelChoiceOf(raw: unknown): ChatModelChoice | null | undefined {
  if (raw === undefined) return undefined;
  const record = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const provider = typeof record["provider"] === "string" ? record["provider"].trim() : "";
  const model = typeof record["model"] === "string" ? record["model"].trim() : "";
  if (!/^[a-z0-9][a-z0-9_.-]{0,63}$/i.test(provider) || model.length === 0 || model.length > 200) return null;
  return { provider, model };
}

/** The tasks a fork call asks for, or why they cannot run. */
export function parseChatForkTasks(input: unknown): readonly ChatForkTask[] | string {
  const raw = typeof input === "object" && input !== null ? (input as Record<string, unknown>)["tasks"] : undefined;
  if (!Array.isArray(raw) || raw.length === 0) return `Pass tasks: a list of one to ${String(MAX_CHAT_FORKS)} { title, prompt } objects.`;
  if (raw.length > MAX_CHAT_FORKS) return `At most ${String(MAX_CHAT_FORKS)} fork chats per call. Group the work, or start the rest after these finish.`;
  const tasks: ChatForkTask[] = [];
  for (const [index, item] of raw.entries()) {
    const fields = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
    const title = typeof fields["title"] === "string" ? fields["title"].trim() : "";
    const prompt = typeof fields["prompt"] === "string" ? fields["prompt"].trim() : "";
    if (title === "" || prompt === "") return `Task ${String(index + 1)} needs a title and a prompt.`;
    const context = fields["context"];
    if (context !== undefined && context !== "fork" && context !== "fresh") return `Task ${String(index + 1)}: context is "fork" or "fresh".`;
    const model = modelChoiceOf(fields["model"]);
    if (model === null) return `Task ${String(index + 1)}: model is { provider, model }.`;
    tasks.push({
      title: title.slice(0, 120),
      prompt: prompt.slice(0, 20_000),
      ...(context === "fresh" ? { fresh: true } : {}),
      ...(model === undefined ? {} : { model }),
    });
  }
  return tasks;
}

export interface ForkChatSessionInput {
  readonly parent: ChatSession;
  readonly id: string;
  readonly title: string;
  readonly task?: string;
  readonly at: number;
  /** Start empty rather than with the parent's transcript. */
  readonly fresh?: boolean;
  /** A side chat (/btw): answers questions about the copy, never continues its work. */
  readonly side?: boolean;
  /** Run on this model instead of the parent's. */
  readonly model?: ChatModelChoice;
}

/**
 * A fork's saved conversation: the parent's transcript, then a new identity.
 *
 * The history is copied rather than referenced because the two conversations diverge from
 * this point. `parentId` always names the family's main chat, so a fork of a fork still
 * finds every sibling it is allowed to message.
 */
export function forkChatSession(input: ForkChatSessionInput): ChatSession {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(input.id)) throw new Error("Fork chat id is invalid");
  if (!Number.isFinite(input.at) || input.at < 0) throw new Error("Fork chat time is invalid");
  const title = input.title.trim().slice(0, 120);
  if (title.length === 0) throw new Error("Fork chat title is invalid");
  const task = input.task?.trim() ?? "";
  return {
    id: input.id,
    title,
    renamed: true,
    createdAt: input.at,
    updatedAt: input.at,
    messages: input.fresh === true ? [] : input.parent.messages.map((message) => ({ ...message })),
    summary: input.fresh === true ? null : input.parent.summary ?? null,
    parentId: input.parent.parentId ?? input.parent.id,
    forkedAt: input.at,
    ...(task.length === 0 ? {} : { forkTask: task.slice(0, 2_000) }),
    ...(input.side === true ? { side: true } : {}),
    // A fork carries on its parent's work, on its parent's model - not on whatever another chat
    // chose last - unless it was started on a model of its own (Run in parallel, several models).
    ...(input.model !== undefined
      ? { model: { ...input.model } }
      : input.parent.model === undefined ? {} : { model: { ...input.parent.model } }),
  };
}

/**
 * What a fork is told before its first task: who it is, who its siblings are, and how to
 * talk to them without involving the person. This is context, not a transcript message -
 * the task itself is the first thing that appears in the fork's chat.
 */
export function chatForkBriefing(input: {
  readonly parentTitle: string;
  readonly task: string;
  readonly siblings: readonly string[];
}): string {
  const siblings = input.siblings.filter((title) => title.trim().length > 0);
  return [
    `You are a fork chat started by "${input.parentTitle}". You share the same project and files, but this is your own conversation.`,
    input.task.trim().length === 0 ? null : `Your part: ${input.task.trim()}`,
    siblings.length === 0 ? null : `Your sibling chats are: ${siblings.join(", ")}.`,
    `Use send_chat_message to ask a sibling or the main chat something, or to warn them about a shared file. Messages from them arrive between your tool calls; read_chat_messages shows anything still unread.`,
    `When your part is done, finish with a short report: what you changed or found (with file paths), how you checked it, and anything left undone. The main chat is waiting for it.`,
  ].filter((line): line is string => line !== null).join("\n");
}

/**
 * What a side chat (/btw) is told with every message.
 *
 * Without it a side chat read the fork briefing - "finish your part with a report, the main
 * chat is waiting" - on top of a transcript that ends mid-task, and did the obvious thing:
 * carried on the main chat's work. Sent every turn rather than once, because it is not saved
 * in the transcript and a side chat reopened after a restart must still know what it is.
 */
export function sideChatNote(input: { readonly parentTitle: string; readonly pictures?: number }): string {
  const pictures = input.pictures ?? 0;
  return [
    `Automatic note from ADCode, not from the person: this is a side chat. The conversation above is a copy of "${input.parentTitle}", which is still doing that work in its own chat.`,
    "The person is asking you a question on the side. Answer it - read files or look things up if that helps - but do not continue, redo or take over the main chat's task: do not edit files, run commands that change anything, or start work the question does not ask for. Your tools here are read-only.",
    pictures === 0 ? null : `${pictures === 1 ? "The latest picture" : `The latest ${String(pictures)} pictures`} from the main chat ${pictures === 1 ? "is" : "are"} attached to this message, so you can see what the person saw there.`,
    "Keep the answer short and direct. The person's question follows.",
  ].filter((line): line is string => line !== null).join("\n");
}

/** The newest pictures in a conversation's live history, oldest first, at most `limit`. */
export function latestPictures<T extends { readonly type: string }>(messages: readonly { readonly role: string; readonly content: readonly T[] }[], limit: number): T[] {
  const found: T[] = [];
  for (let index = messages.length - 1; index >= 0 && found.length < limit; index -= 1) {
    const message = messages[index]!;
    if (message.role !== "user") continue;
    for (let block = message.content.length - 1; block >= 0 && found.length < limit; block -= 1) {
      if (message.content[block]!.type === "image") found.push(message.content[block]!);
    }
  }
  return found.reverse();
}

/**
 * What wakes an idle main chat when its forks are done.
 *
 * Claude's nested sessions report back to the session that started them once it is idle; a
 * fork family did not, so a main chat that finished its turn before its forks never heard
 * from them unless the person asked. The note is labelled as ADCode's, not the person's,
 * because it arrives in the main chat as the message that starts its next turn.
 */
export function chatForkReportNote(reports: readonly { readonly title: string; readonly id: string; readonly outcome: string; readonly report: string }[]): string {
  const count = reports.length;
  return [
    `Automatic note from ADCode, not from the person: ${count === 1 ? "your fork chat has" : `all ${String(count)} of your fork chats have`} finished while you were idle.`,
    "",
    ...reports.flatMap((report) => [`## ${report.title} (${report.id}) - ${report.outcome}`, report.report.trim().length === 0 ? "(no report)" : report.report.trim(), ""]),
    "Check what they changed, then tell the person in a few lines where the work stands. Start new work only if the original request still needs it.",
  ].join("\n");
}

/**
 * What the main chat is told when it may fork without being asked. The tool's own description
 * says what forks are; this says when to reach for them, so a model splits a large independent
 * job by itself instead of grinding through it serially (owner's request, 3 November 2026).
 */
export const AUTO_FORK_GUIDANCE = [
  "Parallel work: when a request has two or more independent parts that each need several steps (separate features or areas, an investigation alongside a build), start them as fork chats with fork_chats (load it first), each owning its own files, and say in one line which you started.",
  "Keep small or connected work in this chat and never fork just to read files. Collect the reports with wait_for_chat_forks, check them, and summarise.",
].join(" ");

export const FORK_CHATS: ToolDefinition = {
  name: FORK_CHATS_NAME,
  description: [
    "Split a task into visible fork chats that work at the same time.",
    "A fork is a real conversation with its own tab, not a hidden helper: it starts with a copy of this conversation and its own task, and you can send it more instructions, read its report or stop it later.",
    "Set context to fresh for a self-contained part, or whenever this conversation is long: the fork then starts with only its prompt, which is faster and much cheaper than copying the whole history.",
    "If you finish your turn before the forks do, their reports come back to you automatically when they are all done.",
    "Use it when the parts can run independently - research several areas, build separate files or features, write tests while another part is built. Give each fork everything it needs in its prompt: it cannot see what happens here after the fork unless you message it.",
    "Fork chats can message you and each other with send_chat_message. Collect their reports with wait_for_chat_forks before you tell the user the work is done.",
    "Give each fork its own files: a file another working chat is editing is refused to the others until that chat is done with it.",
    `Up to ${String(MAX_CHAT_FORKS)} forks per call; any beyond the free chat slots wait in line and start by themselves. Do small or tightly connected work yourself instead.`,
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      tasks: {
        type: "array",
        minItems: 1,
        maxItems: MAX_CHAT_FORKS,
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "A few words naming the fork, shown as its chat title" },
            prompt: { type: "string", description: "Everything the fork needs: the goal, files or area, constraints, and what to report back" },
            context: { type: "string", enum: ["fork", "fresh"], description: "fork (default) copies this conversation so it already knows the background; fresh starts with only the prompt - use it for self-contained parts and long conversations" },
          },
          required: ["title", "prompt"],
        },
      },
    },
    required: ["tasks"],
  },
  mutating: true,
};

export const SEND_CHAT_MESSAGE: ToolDefinition = {
  name: SEND_CHAT_MESSAGE_NAME,
  description:
    "Send a short message to the main chat, one fork, or every fork in this family. Use it to hand over a decision, warn about a file another chat is editing, ask a question, or give a fork its next instruction. A message to a chat that is idle starts it working on that message; one to a chat that is busy reaches it at its next step. Keep it to what the recipient needs.",
  inputSchema: {
    type: "object",
    properties: {
      to: { type: "string", description: "A chat id, a fork title, 'parent', or 'all'" },
      text: { type: "string", description: "The message, one or two sentences" },
    },
    required: ["to", "text"],
  },
  mutating: false,
};

export const READ_CHAT_MESSAGES: ToolDefinition = {
  name: READ_CHAT_MESSAGES_NAME,
  description: "Read messages from the main chat or sibling forks that you have not seen yet.",
  inputSchema: { type: "object", properties: {} },
  mutating: false,
  concurrent: true,
};

export const WAIT_FOR_CHAT_FORKS: ToolDefinition = {
  name: WAIT_FOR_CHAT_FORKS_NAME,
  description:
    "Wait until some or all fork chats in this family are no longer working, then return their status and final reports. Use it after starting forks, and again after sending one a follow-up. Waiting does not stop them; you can still be messaged while you wait.",
  inputSchema: {
    type: "object",
    properties: {
      ids: {
        type: "array",
        items: { type: "string" },
        description: "Fork chat ids to wait for. Omit to wait for every fork started from this chat.",
      },
    },
  },
  mutating: false,
  concurrent: true,
};

export const LIST_CHAT_FORKS: ToolDefinition = {
  name: LIST_CHAT_FORKS_NAME,
  description: "List the chats in this fork family: their ids, titles, whether they are working, and their latest reply.",
  inputSchema: { type: "object", properties: {} },
  mutating: false,
  concurrent: true,
};

export const STOP_CHAT: ToolDefinition = {
  name: STOP_CHAT_NAME,
  description: "Stop a fork chat that is working. Its conversation and any changes it already made stay.",
  inputSchema: {
    type: "object",
    properties: { id: { type: "string", description: "The fork chat id" } },
    required: ["id"],
  },
  mutating: false,
};

/** What the main chat is offered: starts forks and manages them. */
export const CHAT_FORK_TOOLS: readonly ToolDefinition[] = [
  FORK_CHATS,
  SEND_CHAT_MESSAGE,
  READ_CHAT_MESSAGES,
  WAIT_FOR_CHAT_FORKS,
  LIST_CHAT_FORKS,
  STOP_CHAT,
];

/** What a fork is offered: talks to its family, but cannot start more forks. */
export const CHAT_FORK_PARTICIPANT_TOOLS: readonly ToolDefinition[] = [
  SEND_CHAT_MESSAGE,
  READ_CHAT_MESSAGES,
  LIST_CHAT_FORKS,
];

const CHAT_FORK_TOOL_NAMES: ReadonlySet<string> = new Set([
  FORK_CHATS_NAME,
  SEND_CHAT_MESSAGE_NAME,
  READ_CHAT_MESSAGES_NAME,
  WAIT_FOR_CHAT_FORKS_NAME,
  LIST_CHAT_FORKS_NAME,
  STOP_CHAT_NAME,
]);

export function isChatForkTool(name: string): boolean {
  return CHAT_FORK_TOOL_NAMES.has(name);
}
