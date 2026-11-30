import { createInterface } from "node:readline";
import type { AgentEvent } from "@adcode/ai";
import type { AiQuestionAnswerView, AiQuestionItemView } from "../../../desktop/src/shared/api.ts";
import type { AppContext } from "../context.ts";
import { createSession, forkSession, type ChatSession } from "../ai/sessions.ts";
import { AgentSession } from "../agent/session.ts";
import type { AgentPrompts } from "../agent/host.ts";
import type { Approval, ApprovalRequest } from "../agent/policy.ts";
import { TurnRecorder } from "../agent/turn.ts";
import { planLines, toolLines } from "../chat/parts.ts";
import { Spinner } from "../tui/motion.ts";
import { printLines } from "../tui/components.ts";
import { combinePrompt, readPipedInput } from "../util/stdin.ts";
import { formatCount, formatDuration, plural } from "../util/format.ts";
import { errorLines, findRequestedModel, LiveWriter, modelPayload, resolveSession, restoreModel, writeJson } from "./chatCommon.ts";

/**
 * `adcode run "..."`: the agent once, then back to the shell. OpenCode's `run`, with
 * ADCode's account, models and rules.
 *
 * In a terminal the work streams as it happens - a row per tool, diffs, the reply - and any
 * call that needs approval is asked on the spot. Piped or redirected, stdout carries only the
 * reply so `adcode run "write a changelog" > CHANGELOG.md` makes a clean file; with nobody to
 * ask, calls that need approval are refused unless `--auto` was given. `--format json`
 * streams every event as a line of JSON for scripts and CI; `--json` returns one object.
 */

export interface RunOptions {
  /** "chat" keeps `adcode chat "..."`'s JSON shape and wording. */
  readonly command?: "run" | "chat" | "init" | "review" | "commit";
  /** Shown instead of the full prompt (for built-in prompts like init). */
  readonly shown?: string;
  /** A prompt that replaces the typed one (built-in commands). */
  readonly prompt?: string;
}

function ask(ctx: AppContext, question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: ctx.stdin, output: ctx.stderr, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
    rl.once("SIGINT", () => {
      rl.close();
      resolve("");
    });
  });
}

/** Approvals and questions on the keyboard, between streamed lines. Null when nobody is there. */
export function linePrompts(ctx: AppContext, pause: () => void): AgentPrompts {
  const interactive = ctx.stdin.isTTY === true && ctx.stderr.isTTY === true && !ctx.flags.json && ctx.flags.format !== "json";
  const ui = ctx.ui;
  if (!interactive) return { approve: null, askUser: null, confirm: null };
  return {
    approve: async (request: ApprovalRequest): Promise<Approval> => {
      pause();
      const rows = [
        "",
        `  ${ui.paint(ui.glyphs.warning, "warning", { bold: true })} ${ui.paint(request.title, "ink", { bold: true })}`,
        ...request.body.split("\n").filter((line) => line.length > 0).slice(0, 6).map((line) => `    ${ui.paint(line, "muted")}`),
      ];
      printLines(rows, ctx.stderr);
      const options = request.reason === "rule"
        ? "[y] allow once  [n] deny"
        : `[y] allow once  [a] always this session${request.suggestedRule === null ? "" : `  [s] save rule ${request.suggestedRule}`}  [n] deny`;
      const answer = (await ask(ctx, `    ${ui.paint(options, "faint")}  › `)).toLowerCase();
      if (answer === "y" || answer === "yes") return "once";
      if (request.reason !== "rule" && (answer === "a" || answer === "always")) return "session";
      if (request.reason !== "rule" && answer === "s" && request.suggestedRule !== null) return "save";
      return "deny";
    },
    askUser: async (questions: readonly AiQuestionItemView[]): Promise<readonly AiQuestionAnswerView[] | null> => {
      pause();
      const answers: AiQuestionAnswerView[] = [];
      for (const question of questions) {
        printLines(["", `  ${ui.paint("?", "accent", { bold: true })} ${ui.paint(question.question, "ink", { bold: true })}`], ctx.stderr);
        question.options.forEach((option, index) => {
          printLines([`    ${ui.paint(`${index + 1}.`, "accent")} ${option.label}${option.description === undefined ? "" : ui.paint(`  ${option.description}`, "faint")}`], ctx.stderr);
        });
        const reply = await ask(ctx, `    ${ui.paint(question.multiSelect ? "numbers separated by commas, or type an answer" : "a number, or type an answer", "faint")}  › `);
        if (reply.length === 0) return null;
        const picks = reply.split(/[,\s]+/).map((part) => Number(part)).filter((number) => Number.isInteger(number) && number >= 1 && number <= question.options.length);
        answers.push(picks.length > 0 && /^[\d,\s]+$/.test(reply)
          ? { questionId: question.id, optionIds: picks.map((number) => question.options[number - 1]!.id), text: "" }
          : { questionId: question.id, optionIds: [], text: reply });
      }
      return answers;
    },
    confirm: async (title: string, body: string): Promise<boolean> => {
      pause();
      printLines(["", `  ${ui.paint(ui.glyphs.warning, "warning", { bold: true })} ${ui.paint(title, "ink", { bold: true })}`, ...body.split("\n").map((line) => `    ${ui.paint(line, "muted")}`)], ctx.stderr);
      const answer = (await ask(ctx, `    ${ui.paint("[y] yes  [n] no", "faint")}  › `)).toLowerCase();
      return answer === "y" || answer === "yes";
    },
  };
}

function eventJson(event: AgentEvent): Record<string, unknown> {
  switch (event.kind) {
    case "tool-call":
      return { type: "tool-call", id: event.call.id, name: event.call.name, input: event.call.input };
    case "tool-result":
      return { type: "tool-result", id: event.toolCallId, name: event.name, isError: event.isError, content: event.content.slice(0, 4_000) };
    case "tool-draft":
      return { type: "tool-draft", id: event.id, name: event.name };
    default:
      return { type: event.kind, ...Object.fromEntries(Object.entries(event).filter(([key]) => key !== "kind")) };
  }
}

export async function runRun(ctx: AppContext, args: readonly string[], options: RunOptions = {}): Promise<number> {
  const command = options.command ?? "run";
  const typed = args.join(" ").trim();
  const piped = options.prompt === undefined ? await readPipedInput(ctx.stdin) : null;
  const prompt = options.prompt ?? combinePrompt(typed, piped);
  const shown = options.shown ?? (piped === null
    ? prompt
    : `${typed.length > 0 ? `${typed}\n` : ""}[${piped.text.split("\n").length.toLocaleString("en-US")} piped ${plural(piped.text.split("\n").length, "line")}${piped.truncated ? ", cut to fit" : ""}]`);
  const fail = (title: string, message: string, hint: string, code = 2): number => {
    if (ctx.flags.json || ctx.flags.format === "json") {
      writeJson(ctx.stdout, { generatedAt: new Date().toISOString(), command, error: { message, hint } });
      return code;
    }
    ctx.stderr.write(`${errorLines(ctx, title, message, hint).join("\n")}\n`);
    return code;
  };
  if (prompt.length === 0) {
    return fail("Nothing to run", `adcode ${command} needs a message.`, `Try adcode ${command} "fix the failing test", or pipe text in.`);
  }

  const selected = resolveSession(ctx, {});
  if (selected.error !== undefined) return fail("Not this time", selected.error.message, selected.error.hint);
  const requested = findRequestedModel(ctx);
  if (requested.error !== undefined) return fail("Not this time", requested.error.message, requested.error.hint);
  if (!ctx.selection.ready || ctx.flags.refresh) {
    try {
      await ctx.refreshCatalogue({ live: ctx.flags.refresh });
    } catch {
      // The cached catalogue still answers.
    }
  }
  restoreModel(ctx, selected.session);
  if (!ctx.selection.ready) {
    return fail("Model needs setup", `${ctx.selection.providerName} is not ready.`, ctx.selection.reason ?? "Run adcode models to choose a model that is ready, or adcode auth login <provider>.", 1);
  }

  let base: ChatSession = selected.session ?? createSession(ctx.selection.providerId, ctx.selection.modelId);
  if (ctx.flags.fork && selected.session !== null) base = forkSession(selected.session);
  if (ctx.flags.title !== null) base = { ...base, title: ctx.flags.title };

  const json = ctx.flags.json;
  const events = ctx.flags.format === "json";
  const plain = !json && !events && ctx.stdout.isTTY !== true;
  const pretty = !json && !events && !plain;
  const progress = plain && ctx.stderr.isTTY === true ? ctx.stderr : pretty ? ctx.stdout : null;
  const ui = ctx.ui;
  const width = Math.min(ui.width - 2, 110);

  let spinner: Spinner | null = null;
  let writer: LiveWriter | null = null;
  const pause = (): void => {
    spinner?.stop();
    spinner = null;
    writer?.finish();
  };
  const prompts = linePrompts(ctx, pause);
  const agentSession = new AgentSession({
    ctx,
    session: base,
    prompts: { ...prompts, status: (text) => spinner?.update(text) },
    mode: ctx.flags.agent ?? "build",
    auto: ctx.flags.auto,
  });

  if (pretty) {
    printLines(
      [
        "",
        `  ${ui.gradient(ui.glyphs.mark)}  ${ui.paint("ADCODE", "ink", { bold: true })}  ${ui.paint(`${agentSession.mode === "plan" ? "Plan" : "Build"} ${ui.glyphs.dot} ${ctx.selection.modelName} ${ui.glyphs.dot} ${ctx.selection.providerName}`, "muted")}${ctx.flags.auto ? `  ${ui.paint("auto-approve", "warning")}` : ""}`,
        `  ${ui.paint(selected.resumed ? `${ctx.flags.fork ? "forked from" : "continuing"} ${ui.glyphs.dot} ${selected.session?.title ?? ""}` : ui.truncateMiddle(ctx.cwd, Math.max(20, width - 4)), "faint")}`,
        "",
        ...shown.split("\n").flatMap((part) => ui.wrap(part, Math.max(20, width - 6))).slice(0, 12).map((line) => `  ${ui.paint("┃", "accent")} ${ui.paint(line, "ink")}`),
        "",
      ],
      ctx.stdout,
    );
  }
  if (events) writeJson(ctx.stdout, { type: "start", session: agentSession.session.id, model: modelPayload(ctx), agent: agentSession.mode });

  const recorder = new TurnRecorder();
  let wrotePlain = false;
  const printed = new Set<string>();
  recorder.onEvent((event) => {
    if (events) {
      ctx.stdout.write(`${JSON.stringify(eventJson(event))}\n`);
      return;
    }
    if (event.kind === "text") {
      if (plain) {
        const text = wrotePlain ? event.text : event.text.replace(/^\s+/, "");
        if (text.length > 0) {
          wrotePlain = true;
          ctx.stdout.write(text);
        }
        return;
      }
      if (pretty) {
        spinner?.stop();
        spinner = null;
        writer ??= new LiveWriter(ui, ctx.stdout, width);
        writer.push(event.text);
      }
      return;
    }
    if (progress === null) return;
    if (event.kind === "thinking") {
      if (spinner === null && ctx.motion.enabled && pretty) spinner = new Spinner(ui, ctx.motion, { out: ctx.stdout }).start("thinking");
      return;
    }
    if (event.kind === "tool-call") {
      writer?.finish();
      writer = null;
      if (pretty && ctx.motion.enabled) {
        spinner?.stop();
        const part = recorder.tools().find((one) => one.id === event.call.id);
        spinner = new Spinner(ui, ctx.motion, { out: ctx.stdout }).start(part === undefined ? event.call.name : `${part.verb} ${part.target}`);
      }
      return;
    }
    if (event.kind === "tool-result") {
      spinner?.stop();
      spinner = null;
      const part = recorder.tools().find((one) => one.id === event.toolCallId);
      if (part === undefined || printed.has(part.id)) return;
      printed.add(part.id);
      const lines = toolLines(ui, part, { width, details: true });
      if (part.name === "update_plan" && recorder.plan !== null) lines.push(...planLines(ui, recorder.plan, width, "     "));
      printLines(lines, progress);
      return;
    }
    if (event.kind === "compacted" || event.kind === "error" || event.kind === "refusal") {
      const last = recorder.parts[recorder.parts.length - 1];
      if (last?.kind === "notice") printLines([`  ${ui.paint(last.text, last.tone === "info" ? "muted" : last.tone)}`], progress);
    }
  });

  const startedAt = Date.now();
  const interrupt = (): void => {
    agentSession.stop();
  };
  process.once("SIGINT", interrupt);
  if (pretty && ctx.motion.enabled) spinner = new Spinner(ui, ctx.motion, { out: ctx.stdout }).start("thinking");
  let outcome;
  try {
    outcome = await agentSession.send(prompt, { files: ctx.flags.files, recorder, displayText: shown });
  } finally {
    process.off("SIGINT", interrupt);
    pause();
    await agentSession.close();
  }
  const durationMs = Date.now() - startedAt;
  const reply = recorder.text();
  if (plain && wrotePlain && !reply.endsWith("\n")) ctx.stdout.write("\n");
  const cancelled = recorder.ended === "cancelled";
  const failed = recorder.ended === "error";
  const code = cancelled ? 130 : failed || recorder.ended === "refused" ? 1 : 0;

  if (json) {
    writeJson(ctx.stdout, {
      generatedAt: new Date().toISOString(),
      command,
      mode: "one-shot",
      agent: agentSession.mode,
      prompt,
      reply,
      model: modelPayload(ctx),
      provider: ctx.selection.providerId,
      tools: recorder.tools().map((part) => ({ name: part.name, verb: part.verb, target: part.target, status: part.status, summary: part.summary })),
      plan: recorder.plan,
      usage: { inputTokens: recorder.usage.input, outputTokens: recorder.usage.output, cachedTokens: recorder.usage.cached, requests: recorder.usage.requests, stopReason: recorder.ended },
      changedFiles: agentSession.checkpoints.sessionChanges().map((change) => change.path),
      durationMs,
      ...(outcome.error === null ? {} : { error: { message: outcome.error } }),
      session: {
        id: agentSession.session.id,
        title: agentSession.session.title,
        saved: outcome.saved,
        messages: agentSession.session.messages.map((message) => ({ role: message.role, text: message.text, at: message.at })),
      },
    });
    return code;
  }
  if (events) {
    writeJson(ctx.stdout, {
      type: "end",
      session: agentSession.session.id,
      saved: outcome.saved,
      reply,
      stopReason: recorder.ended,
      usage: recorder.usage,
      changedFiles: agentSession.checkpoints.sessionChanges().map((change) => change.path),
      durationMs,
    });
    return code;
  }
  if (plain) {
    if (outcome.error !== null) ctx.stderr.write(`${outcome.error}\n`);
    else if (reply.length === 0 && !cancelled) ctx.stderr.write("The model returned an empty reply.\n");
    return code;
  }

  const changed = agentSession.checkpoints.sessionChanges();
  const facts = [
    formatDuration(durationMs),
    recorder.usage.requests > 0 ? `${formatCount(recorder.usage.input)} in ${ui.glyphs.dot} ${formatCount(recorder.usage.output)} out` : null,
    changed.length > 0 ? `${changed.length} ${plural(changed.length, "file")} changed` : null,
    outcome.saved ? "saved" : "not saved",
  ].filter((fact): fact is string => fact !== null);
  const notice = cancelled
    ? ui.paint("Stopped. What was done is saved; adcode --continue picks it up.", "warning")
    : outcome.error !== null
      ? null
      : reply.length === 0 && recorder.tools().length === 0
        ? ui.paint("The model returned an empty reply. Try again, or switch with adcode models.", "warning")
        : null;
  if (outcome.error !== null && recorder.parts.every((part) => part.kind !== "notice")) {
    ctx.stderr.write(`${errorLines(ctx, "Run stopped", outcome.error, "Try again, or run adcode models to pick a different model.").join("\n")}\n`);
  }
  printLines(
    [
      "",
      ...(notice === null ? [] : [`  ${notice}`]),
      `  ${ui.paint(ui.glyphs.solidCircle, code === 0 ? "money" : "warning")} ${ui.paint(facts.join(`  ${ui.glyphs.dot}  `), "faint")}  ${ui.paint(ui.glyphs.dot, "borderSoft")}  ${ui.paint(outcome.saved ? "adcode -c continues this session" : "adcode run starts fresh", "muted")}`,
      "",
    ],
    ctx.stdout,
  );
  return code;
}
