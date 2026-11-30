/**
 * What `adcode chat` and `adcode run` share: JSON output, the model payload, finding the
 * conversation and the model a person asked for, error panels and the streamed reply writer.
 *
 * Its own module (30 Nov 2026) so that chat.ts can hand one-message chats to run.ts without the
 * two importing each other - a cycle the dependency firewall refuses.
 */
import { errorPanel } from "../tui/components.ts";
import { renderMarkdown } from "../chat/markdown.ts";
import { recommendedFor } from "../ai/catalogue.ts";
import { findSession, latestSession, type ChatSession } from "../ai/sessions.ts";
import type { AppContext } from "../context.ts";

export interface ChatOptions {
  readonly sessionId?: string;
  readonly initialPrompt?: string;
}

interface ResolvedSession {
  readonly session: ChatSession | null;
  readonly resumed: boolean;
  readonly error?: { readonly message: string; readonly hint: string };
}

export function writeJson(out: NodeJS.WriteStream, value: unknown): void {
  out.write(`${JSON.stringify(value, null, 2)}\n`);
}

export function modelPayload(ctx: AppContext): Record<string, unknown> {
  return {
    provider: ctx.selection.providerId,
    providerName: ctx.selection.providerName,
    id: ctx.selection.modelId,
    name: ctx.selection.modelName,
    ready: ctx.selection.ready,
    reason: ctx.selection.reason,
    included: ctx.selection.included,
    catalogue: ctx.catalogue.source,
  };
}

export function resolveSession(ctx: AppContext, options: ChatOptions): ResolvedSession {
  const requested = options.sessionId ?? ctx.flags.session;
  if (ctx.flags.continueSession && requested !== null && requested !== undefined) {
    return {
      session: null,
      resumed: false,
      error: {
        message: "--continue and --session point at two different conversations.",
        hint: "Use one, or run `adcode sessions` to find the id you want.",
      },
    };
  }
  if (requested !== undefined && requested !== null) {
    const found = findSession(requested);
    if ("session" in found) return { session: found.session, resumed: true };
    return {
      session: null,
      resumed: false,
      error: found.error === "ambiguous"
        ? {
            message: `"${requested}" is the start of ${found.matches.length} saved ids.`,
            hint: `Add a few more letters: ${found.matches.slice(0, 3).map((one) => one.id).join(", ")}.`,
          }
        : {
            message: `No saved conversation matches "${requested}".`,
            hint: "Run `adcode sessions` for the list; a number, `latest` or the start of an id all work.",
          },
    };
  }
  if (ctx.flags.continueSession) {
    const session = latestSession();
    return { session, resumed: session !== null };
  }
  return { session: null, resumed: false };
}

export function findRequestedModel(ctx: AppContext): { error?: { message: string; hint: string } } {
  const providerId = ctx.flags.provider;
  const modelId = ctx.flags.model;
  if (providerId === null && modelId === null) return {};

  const provider = providerId === null
    ? undefined
    : ctx.catalogue.providers.find((one) => one.id === providerId || one.name.toLowerCase() === providerId.toLowerCase());
  if (providerId !== null && provider === undefined) {
    return {
      error: {
        message: `"${providerId}" is not a provider in the catalogue.`,
        hint: "Run `adcode models` to see the providers that are ready.",
      },
    };
  }

  const pools = provider === undefined ? ctx.catalogue.providers : [provider];
  const lookup = (pool: typeof pools, id: string) => pool
    .flatMap((one) => one.models.map((model) => ({ provider: one, model })))
    .find((entry) => entry.model.id === id || entry.model.name.toLowerCase() === id.toLowerCase());
  // OpenCode's provider/model spelling, tried after an exact id: OpenRouter ids contain a slash too.
  const slash = modelId === null || provider !== undefined ? -1 : modelId.indexOf("/");
  const prefixed = slash > 0 ? ctx.catalogue.providers.find((one) => one.id === modelId!.slice(0, slash) || one.name.toLowerCase() === modelId!.slice(0, slash).toLowerCase()) : undefined;
  const found = modelId === null
    ? undefined
    : lookup(pools, modelId) ?? (prefixed === undefined ? undefined : lookup([prefixed], modelId.slice(slash + 1)));

  if (modelId !== null && found === undefined) {
    const hint = provider === undefined
      ? "Run `adcode models --all` to see every model id."
      : `Run \`adcode models\` and look under ${provider.name}.`;
    return { error: { message: `"${modelId}" is not in the catalogue.`, hint } };
  }

  if (found !== undefined) {
    ctx.chooseModel(found.provider.id, found.model.id, false);
    return {};
  }
  if (provider !== undefined) {
    const recommended = recommendedFor(ctx.catalogue, provider.id) ?? provider.models[0]?.id;
    if (recommended !== null && recommended !== undefined) ctx.chooseModel(provider.id, recommended, false);
    return {};
  }
  return {};
}

export function restoreModel(ctx: AppContext, session: ChatSession | null): void {
  if (session === null || ctx.flags.provider !== null || ctx.flags.model !== null) return;
  if (session.provider === null || session.model === null) return;
  const provider = ctx.catalogue.providers.find((one) => one.id === session.provider);
  if (provider === undefined || !provider.models.some((one) => one.id === session.model)) return;
  ctx.chooseModel(provider.id, session.model, false);
}

export function errorLines(ctx: AppContext, title: string, message: string, hint?: string, details?: string): string[] {
  return errorPanel(ctx.ui, {
    title,
    message,
    ...(hint === undefined ? {} : { hint }),
    ...(details === undefined ? {} : { details }),
    width: Math.min(ctx.ui.width - 4, 92),
  });
}

export class LiveWriter {
  readonly ui: AppContext["ui"];
  readonly out: NodeJS.WriteStream;
  readonly width: number;
  buffer = "";
  started = false;
  fence = false;
  prefix: string;

  constructor(ui: AppContext["ui"], out: NodeJS.WriteStream, width: number) {
    this.ui = ui;
    this.out = out;
    this.width = Math.max(20, width);
    this.prefix = `  ${ui.paint(ui.glyphs.vertical, "borderSoft")} `;
  }

  #emit(raw: string): void {
    const line = raw.replace(/\t/g, "  ");
    const marker = /^\s*```/.test(line);
    if (marker) {
      this.fence = !this.fence;
      return;
    }
    if (line.trim().length === 0) {
      this.out.write(`${this.prefix}\n`);
      return;
    }
    if (this.fence) {
      for (const part of this.ui.wrap(line, Math.max(8, this.width - 4))) {
        this.out.write(`${this.prefix}${this.ui.paint(part, "muted")}\n`);
      }
      return;
    }
    const rendered = renderMarkdown(line, { ui: this.ui, width: Math.max(8, this.width - 4) });
    if (rendered.length === 0) rendered.push("");
    for (const part of rendered) this.out.write(`${this.prefix}${part}\n`);
  }

  #take(): boolean {
    const newline = this.buffer.indexOf("\n");
    if (newline >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      this.#emit(line);
      return true;
    }
    const visible = this.ui.visibleWidth(this.buffer);
    if (visible < Math.max(20, this.width - 6)) return false;
    let cut = Math.max(1, Math.floor(this.buffer.length * 0.75));
    for (let index = Math.min(this.buffer.length - 1, cut); index > 0; index -= 1) {
      if (/\s/.test(this.buffer[index] ?? "")) {
        cut = index;
        break;
      }
    }
    const line = this.buffer.slice(0, cut);
    this.buffer = this.buffer.slice(cut).replace(/^[ \t]+/, "");
    this.#emit(line);
    return true;
  }

  push(delta: string): void {
    this.buffer += delta;
    while (this.#take()) {
      // One completed line at a time.
    }
  }

  finish(): void {
    if (this.buffer.trim().length > 0) this.#emit(this.buffer);
    this.buffer = "";
  }
}
