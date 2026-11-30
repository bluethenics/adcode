import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  addAllowRule,
  callTargets,
  decideToolCall,
  EMPTY_AGENT_SETTINGS,
  hooksFingerprint,
  mergeAgentSettings,
  parseAgentSettings,
  suggestAllowRule,
  type AgentHook,
  type AgentPolicy,
  type AgentSettings,
  type HookRun,
  type PolicyQuestion,
  type ToolCallBlock,
  type ToolRunner,
} from "@adcode/ai";
import { killTree, shellFor } from "../../../desktop/src/main/aiCommands.ts";
import { cliDataDir } from "../util/paths.ts";

/**
 * The rules an agent in the terminal plays by.
 *
 * The same two files the desktop reads - `~/.adcode/settings.json` and the project's
 * `.adcode/settings.json` - so an allow, ask or deny rule written once holds in the app and
 * in the terminal alike. On top of those the terminal has its own defaults, OpenCode-style:
 * reading is free, file edits apply (and `/undo` takes them back), and anything that runs a
 * program, deletes a file or calls an outside tool asks first, unless the person started
 * with `--auto` or said "always" for this session.
 */

export const projectSettingsPath = (root: string): string => join(root, ".adcode", "settings.json");
export const userSettingsPath = (): string => join(homedir(), ".adcode", "settings.json");

const MAX_HOOK_OUTPUT = 64_000;

/** What the terminal asks before by default, when no rule in either file speaks to a call. */
export const ASK_BY_DEFAULT: ReadonlySet<string> = new Set(["run_command", "delete_file", "move_file"]);

/** Tools that change the project. In the Plan agent they are refused outright. */
export const CHANGING_TOOLS: ReadonlySet<string> = new Set(["edit_file", "propose_edit", "move_file", "delete_file"]);

export type Approval = "once" | "session" | "save" | "deny";

export interface ApprovalRequest extends PolicyQuestion {
  /** Who asks: a project rule, or the terminal's own default. */
  readonly reason: "rule" | "default" | "plan";
}

async function readSettings(path: string, source: "user" | "project"): Promise<AgentSettings> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    return code === "ENOENT" ? EMPTY_AGENT_SETTINGS : { ...EMPTY_AGENT_SETTINGS, unreadable: `${path} could not be read (${code ?? "error"})` };
  }
  return parseAgentSettings(text, source);
}

/* ── Project hooks need the person's say-so, once per version ─────────────── */

const approvalsFile = (): string => join(cliDataDir(), "hook-approvals.json");

function loadApprovals(): Record<string, string> {
  try {
    const parsed = JSON.parse(readFileSync(approvalsFile(), "utf8")) as unknown;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveApproval(key: string, fingerprint: string): void {
  const approvals = { ...loadApprovals(), [key]: fingerprint };
  mkdirSync(dirname(approvalsFile()), { recursive: true });
  writeFileSync(approvalsFile(), `${JSON.stringify(approvals, null, 2)}\n`, "utf8");
}

export function hookApprovalKey(root: string): string {
  return createHash("sha256").update(resolve(root).toLowerCase()).digest("hex").slice(0, 24);
}

export interface PolicyLoader {
  /** The rules and hooks in force now, read fresh so an edited file applies at once. */
  load(signal?: AbortSignal): Promise<AgentPolicy>;
}

/**
 * Read both files. Project hooks run only once approved: `confirm` is asked the first time a
 * project's hooks are seen and again whenever they change; null means nobody can answer, and
 * the hooks stay off.
 */
export function createPolicyLoader(root: string, confirm: ((title: string, body: string) => Promise<boolean>) | null): PolicyLoader {
  const declined = new Set<string>();
  return {
    async load(): Promise<AgentPolicy> {
      const userPath = userSettingsPath();
      const user = await readSettings(userPath, "user");
      const sameFile = resolve(projectSettingsPath(root)).toLowerCase() === resolve(userPath).toLowerCase();
      const project = sameFile ? EMPTY_AGENT_SETTINGS : await readSettings(projectSettingsPath(root), "project");
      let hooks: readonly AgentHook[] = [];
      if (project.hooks.length > 0) {
        const key = hookApprovalKey(root);
        const print = hooksFingerprint(project.hooks);
        if (loadApprovals()[key] === print) hooks = project.hooks;
        else if (confirm !== null && !declined.has(print)) {
          const yes = await confirm(
            "Run this project's hooks?",
            [
              "This project's .adcode/settings.json asks ADCode's agents to run these commands:",
              ...project.hooks.map((hook) => `  ${hook.event}${hook.matchers === null ? "" : ` (${hook.matchers.map((rule) => rule.text).join(", ")})`}: ${hook.command}`),
              "Only allow this for a project you trust. You are asked again whenever they change.",
            ].join("\n"),
          );
          if (yes) {
            saveApproval(key, print);
            hooks = project.hooks;
          } else declined.add(print);
        }
      }
      return { root, settings: mergeAgentSettings(user, { ...project, hooks }) };
    },
  };
}

/** Run one hook command in the project folder, with `input` as JSON on stdin. */
export function runHook(hook: AgentHook, input: unknown, root: string, signal: AbortSignal): Promise<HookRun> {
  return new Promise((done) => {
    const { file, args, verbatim } = shellFor(hook.command);
    let child: ChildProcess;
    try {
      child = spawn(file, args, {
        cwd: root,
        windowsHide: true,
        windowsVerbatimArguments: verbatim,
        detached: process.platform !== "win32",
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, ADCODE_PROJECT_DIR: root, CLAUDE_PROJECT_DIR: root, ADCODE_HOOK_EVENT: hook.event },
      });
    } catch (error) {
      done({ exitCode: null, stdout: "", stderr: error instanceof Error ? error.message : "could not start", timedOut: false });
      return;
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, hook.timeoutMs);
    const abort = (): void => killTree(child);
    signal.addEventListener("abort", abort, { once: true });
    const finish = (exitCode: number | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      done({ exitCode: timedOut ? null : exitCode, stdout, stderr, timedOut });
    };
    child.stdout?.on("data", (chunk: Buffer) => { if (stdout.length < MAX_HOOK_OUTPUT) stdout += chunk.toString("utf8"); });
    child.stderr?.on("data", (chunk: Buffer) => { if (stderr.length < MAX_HOOK_OUTPUT) stderr += chunk.toString("utf8"); });
    child.on("error", (error) => {
      stderr += error.message;
      finish(null);
    });
    child.on("close", (code) => finish(code));
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(JSON.stringify(input));
  });
}

/** Write "always allow" into the project's settings file, keeping its comments and layout. */
export async function rememberAllowRule(root: string, rule: string): Promise<string> {
  const path = projectSettingsPath(root);
  let source = "";
  try {
    source = await readFile(path, "utf8");
  } catch {
    // A first rule creates the file.
  }
  let next = addAllowRule(source, rule);
  if (next === null) {
    const parsed = JSON.parse(source.length === 0 ? "{}" : source) as Record<string, unknown>;
    const permissions = (typeof parsed["permissions"] === "object" && parsed["permissions"] !== null ? parsed["permissions"] : {}) as Record<string, unknown>;
    const allow = Array.isArray(permissions["allow"]) ? permissions["allow"] : [];
    next = `${JSON.stringify({ ...parsed, permissions: { ...permissions, allow: [rule, ...allow] } }, null, 2)}\n`;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, next, "utf8");
  return path;
}

export interface ApprovalDeps {
  readonly root: string;
  readonly policy: PolicyLoader;
  /** Approve everything no rule denies: `--auto`, or `/auto` in the session. */
  readonly auto: () => boolean;
  /** The Plan agent reads and plans; it never changes the project. */
  readonly planning: () => boolean;
  /** Ask the person. Null when nobody can answer (piped output, CI): the call is refused. */
  readonly ask: ((request: ApprovalRequest, signal: AbortSignal) => Promise<Approval>) | null;
  readonly isExternal: (name: string) => boolean;
}

const refuse = (content: string) => ({ content, isError: true });

/**
 * The terminal's own gate, inside the shared rules (`withToolPolicy`). It only speaks when no
 * rule matched a call: a rule that allowed or asked has already had its say.
 */
export function withCliApprovals(inner: ToolRunner, deps: ApprovalDeps): ToolRunner {
  const allowedThisSession = new Set<string>();
  return {
    async run(call: ToolCallBlock, signal: AbortSignal) {
      if (deps.planning() && CHANGING_TOOLS.has(call.name)) {
        return refuse(
          "The Plan agent does not change files. Describe the change instead, and say the person can switch to the Build agent (shift+tab) to make it.",
        );
      }
      const gated = ASK_BY_DEFAULT.has(call.name) || deps.isExternal(call.name) || (deps.planning() && call.name === "run_command");
      if (!gated) return inner.run(call, signal);
      const { settings } = await deps.policy.load(signal);
      const verdict = decideToolCall(settings.rules, call, deps.root);
      if (verdict.rule !== null) return inner.run(call, signal);
      if (deps.auto() && !deps.planning()) return inner.run(call, signal);
      const suggested = suggestAllowRule(call, deps.root);
      const key = suggested ?? `${call.name}:${JSON.stringify(call.input)}`;
      if (allowedThisSession.has(key)) return inner.run(call, signal);
      if (deps.ask === null) {
        return refuse(
          `Not run: ${call.name} needs the person's approval and nobody is at the keyboard. Re-run with --auto to allow it, or add an allow rule to .adcode/settings.json.`,
        );
      }
      const targets = callTargets(call, deps.root);
      const shown = targets === null ? call.name : targets.kind === "command" ? targets.values[0] ?? "" : targets.values.join(" -> ");
      const titles: Record<string, string> = {
        run_command: "Run this command?",
        delete_file: "Delete this file?",
        move_file: "Move this file?",
      };
      const answer = await deps.ask(
        {
          title: titles[call.name] ?? (deps.isExternal(call.name) ? "Use this external tool?" : `Allow ${call.name}?`),
          body: shown,
          call,
          suggestedRule: suggested,
          reason: deps.planning() ? "plan" : "default",
        },
        signal,
      );
      if (answer === "deny") {
        return refuse("The person declined this call. Do not retry it; carry on without it, or ask how they want to proceed.");
      }
      if (answer === "session") allowedThisSession.add(key);
      if (answer === "save" && suggested !== null) await rememberAllowRule(deps.root, suggested).catch(() => undefined);
      return inner.run(call, signal);
    },
  };
}
