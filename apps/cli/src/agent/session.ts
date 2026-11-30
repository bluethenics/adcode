import { readFileSync, statSync } from "node:fs";
import { extname, isAbsolute, relative, resolve } from "node:path";
import type { ImageBlock, ImageMediaType, Message } from "@adcode/ai";
import { createCommandRunner, type CommandRunner } from "../../../desktop/src/main/aiCommands.ts";
import type { AppContext } from "../context.ts";
import { addUsage, saveSession, withMessage, type ChatSession } from "../ai/sessions.ts";
import { describeChatError } from "../ai/chat.ts";
import { CheckpointLog, type RestoreResult } from "./checkpoints.ts";
import { createCliAgent, type AgentPrompts, type CliAgent } from "./host.ts";
import { readMcpConfig, startMcp, type McpHub } from "./mcp.ts";
import type { AgentMode } from "./prompt.ts";
import { saveParts, TurnRecorder } from "./turn.ts";

/**
 * A conversation with the agent, independent of how it is drawn.
 *
 * The full-screen app and `adcode run` both hold one of these. It owns what outlives a
 * single request: the saved session and the agent's history, the undo log, connectors and
 * background commands, the chosen agent (Build or Plan) and approval mode. Switching model
 * rebuilds the agent around the same history, so a conversation survives the switch.
 */

const MAX_ATTACHMENT_BYTES = 200_000;
const MAX_IMAGE_BYTES = 3_500_000;
const IMAGE_TYPES: Readonly<Record<string, ImageMediaType>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

export interface Attachment {
  readonly path: string;
  readonly kind: "text" | "image" | "skipped";
  readonly note: string;
}

export interface PreparedPrompt {
  readonly text: string;
  readonly images: readonly ImageBlock[];
  readonly attachments: readonly Attachment[];
}

/**
 * The message as sent: `@path` mentions and `--file` attachments read in.
 *
 * Text files travel as fenced blocks after the message, images as image parts. A mention that
 * is not a file stays as typed - `@types/node` in a question is a package, not a path.
 */
export function preparePrompt(root: string, text: string, files: readonly string[] = []): PreparedPrompt {
  const mentioned = [...text.matchAll(/(?:^|\s)@([^\s"'`]+)/g)].map((match) => match[1]!.replace(/[.,;:!?)]+$/, ""));
  const wanted = [...new Set([...files, ...mentioned])];
  const blocks: string[] = [];
  const images: ImageBlock[] = [];
  const attachments: Attachment[] = [];
  for (const raw of wanted) {
    const absolute = isAbsolute(raw) ? raw : resolve(root, raw);
    let size: number;
    try {
      const info = statSync(absolute);
      if (!info.isFile()) continue;
      size = info.size;
    } catch {
      if (files.includes(raw)) attachments.push({ path: raw, kind: "skipped", note: "not found" });
      continue;
    }
    const shown = relative(root, absolute).startsWith("..") ? absolute : relative(root, absolute).replaceAll("\\", "/");
    const imageType = IMAGE_TYPES[extname(absolute).toLowerCase()];
    if (imageType !== undefined) {
      if (size > MAX_IMAGE_BYTES) {
        attachments.push({ path: shown, kind: "skipped", note: "image over 3.5 MB" });
        continue;
      }
      images.push({ type: "image", mediaType: imageType, data: readFileSync(absolute).toString("base64") });
      attachments.push({ path: shown, kind: "image", note: `${Math.round(size / 1024)} KB` });
      continue;
    }
    const bytes = readFileSync(absolute);
    if (bytes.subarray(0, 8_000).includes(0)) {
      attachments.push({ path: shown, kind: "skipped", note: "binary file" });
      continue;
    }
    const cut = bytes.length > MAX_ATTACHMENT_BYTES;
    const body = bytes.subarray(0, MAX_ATTACHMENT_BYTES).toString("utf8");
    blocks.push(`<file path=${JSON.stringify(shown)}${cut ? ' truncated="true"' : ""}>\n${body}\n</file>`);
    attachments.push({ path: shown, kind: "text", note: `${body.split("\n").length} lines${cut ? ", cut to 200 KB" : ""}` });
  }
  return { text: blocks.length === 0 ? text : `${text}\n\n${blocks.join("\n\n")}`, images, attachments };
}

/** The old chats saved before the agent, as history the agent can carry on from. */
export function historyFor(session: ChatSession): Message[] {
  if (session.history !== undefined) return [...session.history];
  return session.messages.map((message) => ({ role: message.role, content: [{ type: "text" as const, text: message.text }] }));
}

export interface AgentSessionOptions {
  readonly ctx: AppContext;
  readonly session: ChatSession;
  readonly prompts: AgentPrompts;
  readonly mode?: AgentMode;
  readonly auto?: boolean;
  /** Connect MCP servers from mcp.json. Off for tests and for `--json` one-shots that ask for it. */
  readonly connectors?: boolean;
}

export interface TurnOutcome {
  readonly recorder: TurnRecorder;
  readonly saved: boolean;
  readonly error: string | null;
}

export class AgentSession {
  readonly ctx: AppContext;
  readonly root: string;
  readonly checkpoints: CheckpointLog;
  readonly commands: CommandRunner;
  session: ChatSession;
  mode: AgentMode;
  auto: boolean;
  mcp: McpHub | null = null;
  #prompts: AgentPrompts;
  #agent: CliAgent | null = null;
  #history: Message[];
  #controller: AbortController | null = null;
  #connectors: boolean;
  #mcpStarted: Promise<void> | null = null;

  constructor(options: AgentSessionOptions) {
    this.ctx = options.ctx;
    this.root = options.ctx.cwd;
    this.session = { ...options.session, cwd: options.session.cwd ?? options.ctx.cwd };
    this.mode = options.mode ?? "build";
    this.auto = options.auto ?? false;
    this.#prompts = options.prompts;
    this.#history = historyFor(options.session);
    this.checkpoints = new CheckpointLog(this.root);
    this.commands = createCommandRunner();
    this.#connectors = options.connectors ?? true;
  }

  get busy(): boolean {
    return this.#controller !== null;
  }

  /** Connect MCP servers once, in the background of the first request. */
  async startConnectors(): Promise<void> {
    if (!this.#connectors) return;
    this.#mcpStarted ??= (async () => {
      const config = readMcpConfig();
      if (Object.keys(config.servers).length === 0) return;
      this.mcp = await startMcp(config);
      this.#agent = null;
    })();
    await this.#mcpStarted;
  }

  async #ensureAgent(): Promise<CliAgent> {
    if (this.#agent !== null && this.#agent.built.selection.modelId === this.ctx.selection.modelId && this.#agent.built.selection.providerId === this.ctx.selection.providerId) {
      return this.#agent;
    }
    if (this.#agent !== null) this.#history = [...this.#agent.agent.history()];
    this.#agent = await createCliAgent({
      ctx: this.ctx,
      root: this.root,
      history: this.#history,
      prompts: this.#prompts,
      mode: () => this.mode,
      auto: () => this.auto,
      checkpoints: this.checkpoints,
      mcp: this.mcp,
      commands: this.commands,
    });
    return this.#agent;
  }

  /** The tools the agent is offered now, for /tools and `adcode debug tools`. */
  async tools(): Promise<readonly { name: string; description: string }[]> {
    await this.startConnectors();
    const agent = await this.#ensureAgent();
    return agent.tools.map((tool) => ({ name: tool.name, description: tool.description }));
  }

  contextUsage(): { tokens: number; contextWindow: number } | null {
    return this.#agent?.agent.contextUsage() ?? null;
  }

  history(): readonly Message[] {
    return this.#agent?.agent.history() ?? this.#history;
  }

  /** Run one turn. Never throws: every failure is on the recorder. */
  async send(text: string, options: { files?: readonly string[]; recorder?: TurnRecorder; displayText?: string } = {}): Promise<TurnOutcome> {
    const recorder = options.recorder ?? new TurnRecorder();
    const prepared = preparePrompt(this.root, text, options.files ?? []);
    const startedAt = Date.now();
    const messagesBefore = this.session.messages.length;
    this.session = withMessage(this.session, { role: "user", text: options.displayText ?? text, at: startedAt });
    const controller = new AbortController();
    this.#controller = controller;
    let agent: CliAgent;
    try {
      await this.startConnectors();
      agent = await this.#ensureAgent();
    } catch (error) {
      this.#controller = null;
      const message = describeChatError(error, this.ctx.selection);
      recorder.push({ kind: "error", detail: message });
      return { recorder, saved: this.#save(), error: message };
    }
    this.checkpoints.begin(text, messagesBefore, agent.agent.history().length);
    try {
      for await (const event of agent.agent.send(prepared.text, { images: prepared.images, signal: controller.signal })) {
        recorder.push(event);
      }
    } catch (error) {
      recorder.push({ kind: "error", detail: describeChatError(error, this.ctx.selection) });
    } finally {
      this.checkpoints.end();
      this.#controller = null;
    }
    this.#history = [...agent.agent.history()];
    const reply = recorder.text();
    const thinking = recorder.parts.filter((part) => part.kind === "thinking").map((part) => part.text).join("\n").trim();
    const tools = saveParts(recorder.parts);
    if (reply.length > 0 || tools.length > 0) {
      this.session = withMessage(this.session, {
        role: "assistant",
        text: reply.length > 0 ? reply : recorder.error ?? "",
        at: Date.now(),
        provider: agent.built.selection.providerId,
        model: agent.built.selection.modelId,
        agent: this.mode,
        ...(tools.length > 0 ? { tools } : {}),
        ...(thinking.length > 0 ? { thinking } : {}),
        usage: { input: recorder.usage.input, output: recorder.usage.output },
      });
    }
    this.session = addUsage(
      { ...this.session, provider: agent.built.selection.providerId, model: agent.built.selection.modelId, history: this.#history },
      recorder.usage,
    );
    return { recorder, saved: this.#save(), error: recorder.ended === "error" ? recorder.error : null };
  }

  stop(): boolean {
    if (this.#controller === null) return false;
    this.#controller.abort();
    this.#agent?.agent.cancel();
    return true;
  }

  /** Take the last turn back: its files and its place in the conversation. */
  async undo(): Promise<RestoreResult | null> {
    if (this.busy) return null;
    const result = await this.checkpoints.undo();
    if (result === null) return null;
    this.session = { ...this.session, messages: this.session.messages.slice(0, result.turn.messagesBefore), updatedAt: Date.now() };
    const history = this.history().slice(0, result.turn.historyBefore);
    this.#rebuild(history);
    this.#save();
    return result;
  }

  /** Put the files of the last undone turn back. The conversation stays as it is. */
  async redo(): Promise<RestoreResult | null> {
    if (this.busy) return null;
    return this.checkpoints.redo();
  }

  async compact(focus?: string): Promise<{ ok: boolean; message: string }> {
    const agent = await this.#ensureAgent();
    const outcome = await agent.agent.compact(focus);
    if (!outcome.ok) return { ok: false, message: outcome.reason };
    this.#history = [...agent.agent.history()];
    this.session = { ...this.session, history: this.#history };
    this.#save();
    return { ok: true, message: `About ${Math.round(outcome.before / 1000)}k → ${Math.round(outcome.after / 1000)}k tokens; the newest ${outcome.keptMessages} messages kept word for word.` };
  }

  /** Start over in the same process: a new session, the same connectors and commands. */
  reset(session: ChatSession): void {
    this.session = { ...session, cwd: this.root };
    this.#rebuild([]);
  }

  #rebuild(history: readonly Message[]): void {
    this.#history = [...history];
    this.#agent = null;
    this.session = { ...this.session, history: this.#history };
  }

  #save(): boolean {
    if (!this.session.messages.some((message) => message.role === "user")) return false;
    try {
      this.session = saveSession(this.session);
      return true;
    } catch {
      return false;
    }
  }

  save(): boolean {
    return this.#save();
  }

  async close(): Promise<void> {
    this.stop();
    this.commands.stopAll();
    await this.mcp?.close().catch(() => undefined);
  }
}
