import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  BUILT_IN_TOOLS,
  createAgent,
  DELEGATE_TASK,
  DELEGATE_TASK_NAME,
  withSubagents,
  withToolPolicy,
  type Agent,
  type AgentEvent,
  type Message,
  type ToolDefinition,
  type ToolRunner,
} from "@adcode/ai";
import { openNodeMemory, type NodeMemory } from "@adcode/memory";
import { defaultSettings } from "@adcode/settings";
import { createAiToolRunner } from "../../../desktop/src/main/aiTools.ts";
import { createCommandRunner, type CommandRunner } from "../../../desktop/src/main/aiCommands.ts";
import { resolveSandboxPath } from "../../../desktop/src/main/aiSandbox.ts";
import type { AiQuestionAnswerView, AiQuestionItemView } from "../../../desktop/src/shared/api.ts";
import type { AppContext } from "../context.ts";
import type { BuiltProvider } from "../ai/provider.ts";
import { desktopPaths, readJsonFile } from "../util/paths.ts";
import type { CheckpointLog } from "./checkpoints.ts";
import { ADCODE_FEATURES, withFeatures } from "./features.ts";
import { isMcpTool, mcpContext, type McpHub } from "./mcp.ts";
import { createPolicyLoader, runHook, withCliApprovals, type Approval, type ApprovalRequest } from "./policy.ts";
import { CLI_SYSTEM, stableContext, turnContext, type AgentMode } from "./prompt.ts";
import { LOAD_SKILL, listSkills, skillsContext, withSkills, type CliSkill } from "./skills.ts";

/**
 * One agent for the terminal, built from the desktop's own parts.
 *
 * The loop is `packages/ai`'s, the tools are the desktop's tool runner pointed at the folder
 * the terminal was started in, and the rules are the shared `.adcode/settings.json`. What is
 * the terminal's own is only what a terminal needs: answers to questions and approvals come
 * from the keyboard, and edits are recorded for `/undo` instead of staged for a review pane.
 */

/** Tools that need the desktop's browser or preview pane, which a terminal does not have. */
const WINDOW_ONLY = new Set(["open_preview", "view_page", "audit_page"]);
const MEMORY_TOOLS = new Set(["project_context", "memory_search", "memory_write"]);

export interface AgentPrompts {
  /** Approve a call. Null when nobody can answer: calls that need approval are refused. */
  readonly approve: ((request: ApprovalRequest, signal: AbortSignal) => Promise<Approval>) | null;
  /** Answer the agent's ask_user questions. Null leaves them unanswered. */
  readonly askUser: ((questions: readonly AiQuestionItemView[], signal: AbortSignal) => Promise<readonly AiQuestionAnswerView[] | null>) | null;
  /** Yes or no, for project hooks the first time they are seen. */
  readonly confirm: ((title: string, body: string) => Promise<boolean>) | null;
  /** Helper progress and other passing status. */
  readonly status?: (text: string) => void;
  /** Every helper's events, for usage totals. */
  readonly onHelperEvent?: (event: AgentEvent) => void;
}

export interface CliAgentOptions {
  readonly ctx: AppContext;
  readonly root: string;
  readonly history: readonly Message[];
  readonly prompts: AgentPrompts;
  readonly mode: () => AgentMode;
  readonly auto: () => boolean;
  readonly checkpoints: CheckpointLog;
  readonly mcp: McpHub | null;
  /** Shared across agents in one process, so background commands survive a model switch. */
  readonly commands?: CommandRunner;
}

export interface CliAgent {
  readonly agent: Agent;
  readonly built: BuiltProvider;
  readonly tools: readonly ToolDefinition[];
  readonly commands: CommandRunner;
  readonly skills: () => Promise<readonly CliSkill[]>;
}

/** The desktop's own switch for memory: off there means off here. */
export function memoryEnabled(): boolean {
  const saved = readJsonFile(desktopPaths.settings());
  const values = typeof saved === "object" && saved !== null ? (saved as { values?: Record<string, unknown> }).values : undefined;
  const value = values?.["adcode.ai.memoryCapture"];
  return typeof value === "boolean" ? value : defaultSettings()["adcode.ai.memoryCapture"] === true;
}

/** Every tool the terminal agent is offered, before any MCP server adds its own. */
export function cliTools(options: { readonly memory: boolean; readonly lean: boolean }): ToolDefinition[] {
  const base = BUILT_IN_TOOLS.filter((tool) => !WINDOW_ONLY.has(tool.name) && (options.memory || !MEMORY_TOOLS.has(tool.name)));
  return [...base, ADCODE_FEATURES, LOAD_SKILL, ...(options.lean ? [] : [DELEGATE_TASK])];
}

function describeBackground(commands: CommandRunner): string | null {
  const running = commands.list().filter((item) => item.running);
  if (running.length === 0) return null;
  return `Background commands still running: ${running.map((item) => `${item.id} (${item.command}${item.url === null ? "" : ` at ${item.url}`})`).join(", ")}. command_output reads them; stop_command ends one.`;
}

export async function createCliAgent(options: CliAgentOptions): Promise<CliAgent> {
  const { ctx, root, prompts, checkpoints } = options;
  const built = await ctx.buildSelection();
  const lean = built.selection.providerId === "ollama";
  const memoryOn = memoryEnabled();
  const commands = options.commands ?? createCommandRunner();
  let memory: NodeMemory | null = null;
  const workspace = { taskId: "cli", sandboxRoot: root, humanRoot: root };

  const base = createAiToolRunner({
    workspace: async () => workspace,
    directWrites: true,
    reviewPolicy: () => "trusted",
    backgroundCommands: commands,
    recordUndo: (path, before, after, encoding) => checkpoints.record(path, before, after, encoding),
    memory: () => {
      if (!memoryOn) return null;
      memory ??= openNodeMemory(root);
      return memory;
    },
    writeSandboxFile: async (path, contents) => {
      const absolute = await resolveSandboxPath(root, path);
      let original: string | null = null;
      try {
        original = await readFile(absolute, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException | null)?.code !== "ENOENT") throw error;
      }
      await mkdir(dirname(absolute), { recursive: true });
      const temporary = `${absolute}.adcode-${randomUUID()}.tmp`;
      await writeFile(temporary, contents, "utf8");
      try {
        await rename(temporary, absolute);
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        throw error;
      }
      checkpoints.record(path, original, contents);
      return { path, original, proposed: contents };
    },
    onProposedEdit: () => undefined,
    ...(prompts.askUser === null ? {} : { askUser: prompts.askUser }),
  });

  let skillCache: Promise<readonly CliSkill[]> | null = null;
  const skills = (): Promise<readonly CliSkill[]> => (skillCache ??= listSkills(root));
  const loader = createPolicyLoader(root, prompts.confirm);
  const mcp = options.mcp;
  const extended = withFeatures(withSkills(mcp === null ? base : mcp.runner(base), skills));
  const gated = withCliApprovals(extended, {
    root,
    policy: loader,
    auto: options.auto,
    planning: () => options.mode() === "plan",
    ask: prompts.approve,
    isExternal: isMcpTool,
  });
  const guarded: ToolRunner = withToolPolicy(gated, {
    policy: () => loader.load(),
    ask: async (question, signal) => {
      if (prompts.approve === null) return false;
      const answer = await prompts.approve({ ...question, reason: "rule" }, signal);
      return answer !== "deny";
    },
    runHook: (hook, input, signal) => runHook(hook, input, root, signal),
    hookFields: () => ({ agent: "cli" }),
  });

  const tools = [...cliTools({ memory: memoryOn, lean }), ...(mcp?.tools ?? [])];
  const policy = await loader.load().catch(() => null);
  const context = async (): Promise<string> =>
    stableContext({ root, settings: policy?.settings ?? null, skills: skillsContext(await skills()), mcp: mcp === null ? null : mcpContext(mcp.status), lean });
  const perTurn = (): string => turnContext(options.mode(), options.auto(), describeBackground(commands));
  const effort = ctx.flags.effort ?? ctx.desktop.settings.effort;
  const resolvedEffort = effort === "low" || effort === "medium" || effort === "high" || effort === "max" ? effort : undefined;
  const contextWindow = built.model.contextWindow > 0 ? built.model.contextWindow : 128_000;

  const helperTools = (): readonly ToolDefinition[] => tools.filter((tool) => tool.name !== DELEGATE_TASK_NAME);
  const runner = withSubagents(guarded, {
    start: (_task, offered) =>
      createAgent({
        provider: built.provider,
        model: built.selection.modelId,
        tools: offered,
        runner: guarded,
        system: CLI_SYSTEM,
        context,
        turnContext: perTurn,
        effort: resolvedEffort,
        ...(built.model.maxOutput > 0 ? { maxOutputTokens: built.model.maxOutput } : {}),
        compaction: { contextWindow: () => contextWindow, thresholdPercent: () => 85 },
      }),
    tools: helperTools,
    ...(prompts.status === undefined ? {} : { status: prompts.status }),
    ...(prompts.onHelperEvent === undefined ? {} : { onEvent: (_task, event) => prompts.onHelperEvent?.(event) }),
  });

  const agent = createAgent({
    provider: built.provider,
    model: built.selection.modelId,
    tools,
    runner,
    system: CLI_SYSTEM,
    context,
    turnContext: perTurn,
    lean: () => lean,
    effort: resolvedEffort,
    ...(built.model.maxOutput > 0 ? { maxOutputTokens: built.model.maxOutput } : {}),
    compaction: { contextWindow: () => contextWindow, thresholdPercent: () => 85 },
    initialMessages: options.history,
  });

  return { agent, built, tools, commands, skills };
}
