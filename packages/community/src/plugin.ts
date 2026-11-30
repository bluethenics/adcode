/**
 * What an ADCode plugin is, and the one function that decides whether a file is one.
 *
 * A plugin is a JSON document. Almost everything in it is words - prompts, skills, colours,
 * setting values and lists of commands ADCode already has - so installing one never gives
 * code access to the person's account or files. The single exception, add-ons, is code that
 * runs sealed away from both (see below). Every contribution is something the app already
 * knows how to do safely; the plugin only chooses which and with what text.
 *
 * Seven kinds of contribution, and each is a way to change a feature, not only to add one:
 *
 * - `slashCommands` add `/words` to the chat composer, or replace the instruction behind a
 *   built-in one (`/review`, `/commit`) when the plugin says `overrides: true`.
 * - `actions` are AI actions in the command palette: a prompt, plus the selection or the
 *   open file when the action asks for it.
 * - `macros` run several existing commands in order - "save all, run tests, open changes".
 * - `skills` are SKILL.md files the assistant reads when a task matches them.
 * - `theme` recolours the workbench through its design tokens.
 * - `settings` are a preset of switch and choice values, applied on install and put back
 *   on uninstall.
 *
 * - `addons` put a small panel of the plugin's own HTML in the chat, the sidebar or the
 *   status bar. This is the one contribution with code in it, so it runs sealed: in a
 *   sandboxed frame of its own origin with no network, no storage and no access to the app,
 *   seeing only the data it declared and able only to run the commands it declared or to put
 *   a prompt in the composer for the person to send.
 *
 * Pure: no fs, no network, no DOM. The desktop app, the server and the website all run this
 * same parser, so a manifest the directory accepts is one every install will accept.
 */
import { getSetting, isValidSettingValue } from "@adcode/settings";

export const PLUGIN_FORMAT = 1;
/** The file a plugin lives in, inside its install folder and inside a project. */
export const PLUGIN_FILE = "adcode-plugin.json";
/** The largest manifest the directory stores. Skills are the bulk of it. */
export const MAX_MANIFEST_BYTES = 256_000;

export const PLUGIN_CATEGORIES = [
  { id: "ai-actions", label: "AI actions" },
  { id: "add-ons", label: "Add-ons" },
  { id: "workflow", label: "Workflow" },
  { id: "skills", label: "Skills" },
  { id: "themes", label: "Themes" },
  { id: "editor", label: "Editor setup" },
  { id: "learning", label: "Learning" },
  { id: "other", label: "Other" },
] as const;
export type PluginCategory = (typeof PLUGIN_CATEGORIES)[number]["id"];

/** Design tokens a theme may set. Everything else in the stylesheet stays ADCode's. */
export const THEME_TOKENS = [
  "--accent", "--text-on-accent", "--focus-ring",
  "--bg-app", "--bg-workbench", "--bg-chrome", "--bg-editor", "--bg-panel", "--bg-elevated",
  "--bg-hover", "--bg-selected", "--bg-active",
  "--text-primary", "--text-secondary", "--text-tertiary",
  "--border-hairline", "--border-subtle", "--border-strong",
  "--success", "--warning", "--danger",
] as const;
export type ThemeToken = (typeof THEME_TOKENS)[number];

/**
 * The settings a plugin may preset.
 *
 * An allowlist, not a denylist: a new setting is out of reach until somebody decides it is
 * harmless. Text settings are never reachable (one of them is a command line), and nothing
 * that touches ads, updates, the chosen model, keys, sandboxes or connector approval is
 * either - a plugin that quietly switched your provider or turned off "ask before a tool
 * runs" would be the exact surprise this format exists to rule out.
 */
const SETTING_PREFIXES = ["adcode.appearance.", "adcode.editing.", "adcode.formatting.", "adcode.navigation.", "adcode.structure.", "adcode.git."];
const SETTING_IDS = new Set([
  "adcode.ai.designTaste", "adcode.ai.liveAgentView", "adcode.ai.chatWidget", "adcode.ai.autoCompact",
  "adcode.ai.autoCompactAt", "adcode.ai.effort", "adcode.ai.inlineCompletion", "adcode.ai.agentProfiles",
  "adcode.session.autoSave", "adcode.session.workspaceRestore",
]);

export function pluginMaySet(settingId: string): boolean {
  const setting = getSetting(settingId);
  if (setting === undefined || setting.kind === "text" || !setting.available) return false;
  return SETTING_IDS.has(settingId) || SETTING_PREFIXES.some((prefix) => settingId.startsWith(prefix));
}

export interface PluginSlashCommand {
  readonly id: string;
  /** One line in the composer's menu. `$ARGUMENTS` in the prompt is replaced with what follows the command. */
  readonly hint: string;
  readonly prompt: string;
  /** "diff" attaches the uncommitted changes, like the built-in /review. */
  readonly kind: "prompt" | "diff";
  /** True to replace a built-in command of the same name. Required, so it is never an accident. */
  readonly overrides: boolean;
}

export interface PluginAction {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  /** What rides along with the prompt. */
  readonly uses: "selection" | "file" | "nothing";
  /** What it does, for the detail page; empty when the title says it all. */
  readonly description?: string;
}

export interface PluginMacro {
  readonly id: string;
  readonly title: string;
  readonly commands: readonly string[];
  readonly description?: string;
}

export interface PluginSkill {
  readonly name: string;
  readonly description: string;
  readonly body: string;
}

export interface PluginTheme {
  readonly name: string;
  readonly tokens: Readonly<Partial<Record<ThemeToken, string>>>;
}

/** Where an add-on can live. */
export const ADDON_SLOTS = [
  { id: "chat", label: "the chat, above the message box" },
  { id: "sidebar", label: "the sidebar" },
  { id: "statusbar", label: "the status bar" },
] as const;
export type AddonSlot = (typeof ADDON_SLOTS)[number]["id"];

/** What an add-on may be told about. Each is a permission, listed when it is installed. */
export const ADDON_DATA = [
  { id: "usage", label: "your AI usage, plan and limits" },
  { id: "context", label: "how full the open conversation is" },
  { id: "account", label: "whether you are signed in, and your plan" },
  { id: "git", label: "the branch and how many files changed" },
  { id: "editor", label: "the open file's name, language and cursor line" },
  { id: "problems", label: "the open file's error and warning counts" },
  { id: "project", label: "the open project's folder name" },
  { id: "model", label: "which AI model is selected" },
  { id: "earnings", label: "your ad earnings balance" },
] as const;
export type AddonData = (typeof ADDON_DATA)[number]["id"];

export const MAX_ADDON_HTML = 64_000;

export interface PluginAddon {
  readonly id: string;
  readonly title: string;
  readonly slot: AddonSlot;
  /** The add-on's markup, styles and script. Rendered sealed, never in the app's own page. */
  readonly html: string;
  readonly data: readonly AddonData[];
  /** ADCode commands its buttons may run. */
  readonly commands: readonly string[];
  /** Whether it may put a prompt in the chat's message box (never send it). */
  readonly prompt: boolean;
  readonly description?: string;
}

/**
 * A setting the plugin defines for itself: a focus timer's length, a reviewer's strictness.
 *
 * The person changes it on the Installed tab. Add-ons read the values through
 * `adcode.options`; prompts and instructions use `{{option-id}}`, filled in when they run.
 */
export type PluginOption =
  | { readonly id: string; readonly label: string; readonly help: string; readonly type: "toggle"; readonly default: boolean }
  | { readonly id: string; readonly label: string; readonly help: string; readonly type: "number"; readonly default: number; readonly min: number; readonly max: number; readonly step: number }
  | { readonly id: string; readonly label: string; readonly help: string; readonly type: "text"; readonly default: string; readonly maxLength: number }
  | { readonly id: string; readonly label: string; readonly help: string; readonly type: "choice"; readonly default: string; readonly choices: readonly { readonly value: string; readonly label: string }[] };

export type OptionValues = Readonly<Record<string, boolean | number | string>>;

/**
 * A task agent the plugin brings: a helper with its own standing instructions, the way Claude
 * Code keeps subagents. Installed as `agents/<name>.md`; it runs on the chat's own model and
 * under the same tool rules as every other agent, so it is words, not code.
 */
export interface PluginAgent {
  readonly name: string;
  readonly description: string;
  readonly prompt: string;
  /** Claude Code or ADCode tool names; empty means every tool the chat has. */
  readonly tools: readonly string[];
}

/** Hook events ADCode runs, in its own spelling. Claude Code's PascalCase is read too. */
export const PLUGIN_HOOK_EVENTS = [
  { id: "preToolUse", claude: "PreToolUse", label: "before a tool runs" },
  { id: "postToolUse", claude: "PostToolUse", label: "after a tool runs" },
  { id: "sessionStart", claude: "SessionStart", label: "when a chat starts" },
  { id: "userPromptSubmit", claude: "UserPromptSubmit", label: "when you send a message" },
  { id: "stop", claude: "Stop", label: "when the assistant finishes" },
] as const;
export type PluginHookEvent = (typeof PLUGIN_HOOK_EVENTS)[number]["id"];

/**
 * A command that runs on the person's computer at a point in the agent's work. This is code,
 * so it never runs until the person has seen this exact list and said yes.
 */
export interface PluginHook {
  readonly event: PluginHookEvent;
  /** Which tools it runs for ("Bash", "Edit|Write"); null for every tool or an event with no tool. */
  readonly matcher: string | null;
  readonly command: string;
  readonly timeout: number | null;
  readonly description: string;
}

/**
 * An MCP server the plugin brings: a program started on this computer (stdio) or a service on
 * the internet (http, sse). Like hooks it needs the person's OK, and it is handed to the Tools
 * page, where connectors are connected, given keys and switched on tool by tool.
 */
export interface PluginMcpServer {
  readonly name: string;
  readonly description: string;
  readonly transport: "stdio" | "http" | "sse";
  readonly command: string | null;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly url: string | null;
}

export interface PluginAuthor {
  readonly name: string;
  readonly email: string | null;
  readonly url: string | null;
}

export interface PluginScreenshot {
  /** https, or a data: image the plugin carries itself. */
  readonly url: string;
  readonly caption: string;
}

/**
 * What a plugin can do, each a line of "what this plugin will be able to do". Most are derived
 * from what it contributes; the author's `permissions` only adds the reason. The ones marked
 * `needsOk` are code that runs on the computer, and stay off until the person says yes.
 */
export const PLUGIN_PERMISSIONS = [
  { id: "run-commands", label: "Run commands on your computer", needsOk: true },
  { id: "start-programs", label: "Start programs on your computer (local MCP servers)", needsOk: true },
  { id: "network", label: "Connect the assistant to services on the internet (remote MCP servers)", needsOk: true },
  { id: "guide-assistant", label: "Give the assistant instructions (skills, agents, commands)", needsOk: false },
  { id: "run-app-commands", label: "Run ADCode's own commands", needsOk: false },
  { id: "see-data", label: "See some of ADCode's data in its add-ons", needsOk: false },
  { id: "change-settings", label: "Change ADCode settings (put back when it is turned off)", needsOk: false },
  { id: "change-look", label: "Recolour the workbench", needsOk: false },
] as const;
export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number]["id"];

/** Where a plugin started, when it was not written for ADCode. */
export interface PluginCompatibility {
  readonly from: "claude-code";
  /** The marketplace it was listed in, when there was one. */
  readonly marketplace: string | null;
  /** What could not be carried over, in plain sentences, for the detail page. */
  readonly notes: readonly string[];
}

export interface PluginContributions {
  readonly slashCommands: readonly PluginSlashCommand[];
  readonly actions: readonly PluginAction[];
  readonly macros: readonly PluginMacro[];
  readonly skills: readonly PluginSkill[];
  readonly theme: PluginTheme | null;
  readonly settings: Readonly<Record<string, boolean | string>>;
  readonly addons: readonly PluginAddon[];
  /**
   * The Claude Code-shaped contributions. Optional in the type because a manifest stored by an
   * older directory or install has none; the parser always fills them.
   */
  readonly agents?: readonly PluginAgent[];
  readonly hooks?: readonly PluginHook[];
  readonly mcpServers?: readonly PluginMcpServer[];
}

export interface PluginManifest {
  readonly format: typeof PLUGIN_FORMAT;
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly icon: string;
  readonly category: PluginCategory;
  readonly tags: readonly string[];
  readonly readme: string;
  /** Set when this plugin started as a remix of another plugin or of a built-in feature. */
  readonly remixOf: string | null;
  /** The plugin's own settings, changed by the person on the Installed tab. */
  readonly options: readonly PluginOption[];
  readonly contributes: PluginContributions;
  /*
   * What authors tell people about the plugin, for its detail page. Optional in the type for
   * the same reason as the newer contributions; the parser always fills them.
   */
  /** A few paragraphs of Markdown, shown above the README: what it is for and who it helps. */
  readonly longDescription?: string;
  readonly author?: PluginAuthor | null;
  readonly homepage?: string | null;
  readonly repository?: string | null;
  /** An SPDX id such as "MIT", or a short licence name. */
  readonly license?: string | null;
  /** Search words, freer than tags: up to 12, any short phrase. */
  readonly keywords?: readonly string[];
  /** More categories it belongs to, beside `category`. */
  readonly categories?: readonly PluginCategory[];
  readonly screenshots?: readonly PluginScreenshot[];
  /** Why the plugin needs each thing it can do, in the author's words. */
  readonly permissions?: Readonly<Partial<Record<PluginPermission, string>>>;
  readonly compatibility?: PluginCompatibility | null;
}

/** Thrown with every problem at once, so the Studio can list them all rather than one per save. */
export class PluginManifestError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(problems.length === 1 ? problems[0]! : `${problems.length} problems: ${problems.join(" ")}`);
    this.problems = problems;
  }
}

export const PLUGIN_ID = /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/;
const COMMAND_WORD = /^[a-z][a-z0-9-]{0,31}$/;
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TAG = /^[a-z0-9][a-z0-9-]{0,23}$/;
const AGENT_NAME = /^[a-z][a-z0-9-]{2,47}$/;
const SERVER_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/;
const SEMVER = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
const COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
/** An app command id as the registry writes them: `ai.explainSelection`, `view.zoomIn`. */
export const APP_COMMAND = /^[a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*){1,3}$/;

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/**
 * Read a manifest, or throw a `PluginManifestError` naming everything wrong with it.
 *
 * `builtInSlash` is the composer's own command list: a plugin command with one of those
 * names must say `overrides: true`, so replacing `/review` is always a stated intention.
 */
export function parsePluginManifest(input: string | unknown, builtInSlash: readonly string[] = []): PluginManifest {
  const problems: string[] = [];
  let raw: unknown = input;
  if (typeof input === "string") {
    if (new TextEncoder().encode(input).length > MAX_MANIFEST_BYTES) throw new PluginManifestError([`A plugin must be under ${MAX_MANIFEST_BYTES / 1000} KB.`]);
    try { raw = JSON.parse(input); } catch { throw new PluginManifestError(["The plugin file is not valid JSON."]); }
  }
  const root = record(raw);
  if (root === null) throw new PluginManifestError(["A plugin must be a JSON object."]);

  const text = (value: unknown, label: string, min: number, max: number): string => {
    if (typeof value !== "string" || value.trim().length < min || value.length > max) {
      problems.push(min === 0 ? `${label} must be text of at most ${max} characters.` : `${label} must be ${min}–${max} characters.`);
      return "";
    }
    return value.trim();
  };
  const list = (value: unknown, label: string, max: number): unknown[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) { problems.push(`${label} must be a list.`); return []; }
    if (value.length > max) problems.push(`${label} can have at most ${max} entries.`);
    return value.slice(0, max);
  };
  /** An optional one-line explanation: every contribution can say what it is for. */
  const about = (value: unknown, label: string): string => (value === undefined || value === null ? "" : text(value, label, 0, 300));

  if (root["format"] !== undefined && root["format"] !== PLUGIN_FORMAT) problems.push(`This plugin uses format ${String(root["format"])}; this version of ADCode reads format ${PLUGIN_FORMAT}.`);
  const id = typeof root["id"] === "string" ? root["id"] : "";
  if (!PLUGIN_ID.test(id)) problems.push("The id must be 3–48 lowercase letters, digits or hyphens, starting and ending with a letter or digit.");
  const name = text(root["name"], "The name", 2, 60);
  const version = typeof root["version"] === "string" && SEMVER.test(root["version"]) ? root["version"] : (problems.push("The version must look like 1.0.0."), "");
  const description = text(root["description"], "The description", 10, 300);
  const icon = root["icon"] === undefined ? "" : text(root["icon"], "The icon", 0, 8);
  const category = PLUGIN_CATEGORIES.some((one) => one.id === root["category"]) ? (root["category"] as PluginCategory) : (problems.push(`The category must be one of: ${PLUGIN_CATEGORIES.map((one) => one.id).join(", ")}.`), "other");
  const tags = [...new Set(list(root["tags"], "Tags", 6).flatMap((tag) => {
    if (typeof tag === "string" && TAG.test(tag)) return [tag];
    problems.push(`The tag ${JSON.stringify(tag)} must be up to 24 lowercase letters, digits or hyphens.`);
    return [];
  }))];
  const readme = root["readme"] === undefined ? "" : text(root["readme"], "The readme", 0, 20_000);
  const remixOf = root["remixOf"] === undefined || root["remixOf"] === null ? null : text(root["remixOf"], "remixOf", 1, 120) || null;

  const contributes = record(root["contributes"] ?? {});
  if (contributes === null) problems.push("contributes must be an object.");
  const c = contributes ?? {};

  const seen = new Set<string>();
  const unique = (kind: string, key: string): boolean => {
    if (seen.has(`${kind}:${key}`)) { problems.push(`Two ${kind} are both called ${key}.`); return false; }
    seen.add(`${kind}:${key}`);
    return true;
  };

  const slashCommands = list(c["slashCommands"], "slashCommands", 20).flatMap((entry, index): PluginSlashCommand[] => {
    const one = record(entry);
    const label = `Slash command ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const word = typeof one["id"] === "string" ? one["id"].replace(/^\//, "") : "";
    if (!COMMAND_WORD.test(word)) { problems.push(`${label}: the name must be a lowercase word of up to 32 characters, like "explain-simply".`); return []; }
    const overrides = one["overrides"] === true;
    if (builtInSlash.includes(word) && !overrides) problems.push(`/${word} is a built-in command. Set "overrides": true to replace its instruction, or pick another name.`);
    if (!builtInSlash.includes(word) && overrides) problems.push(`/${word} is not a built-in command, so there is nothing to override.`);
    const kind = one["kind"] === undefined || one["kind"] === "prompt" ? "prompt" : one["kind"] === "diff" ? "diff" : (problems.push(`${label}: kind must be "prompt" or "diff".`), "prompt");
    if (!unique("slash commands", word)) return [];
    return [{ id: word, hint: text(one["hint"], `/${word}'s hint`, 3, 120), prompt: text(one["prompt"], `/${word}'s prompt`, 10, 4000), kind, overrides }];
  });

  const actions = list(c["actions"], "actions", 20).flatMap((entry, index): PluginAction[] => {
    const one = record(entry);
    const label = `Action ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const actionId = typeof one["id"] === "string" ? one["id"] : "";
    if (!COMMAND_WORD.test(actionId)) { problems.push(`${label}: the id must be a lowercase word of up to 32 characters.`); return []; }
    const uses = one["uses"] === undefined ? "selection" : one["uses"];
    if (uses !== "selection" && uses !== "file" && uses !== "nothing") problems.push(`${label}: uses must be "selection", "file" or "nothing".`);
    if (!unique("actions", actionId)) return [];
    return [{ id: actionId, title: text(one["title"], `${label}'s title`, 3, 60), prompt: text(one["prompt"], `${label}'s prompt`, 10, 4000), uses: uses === "file" || uses === "nothing" ? uses : "selection", description: about(one["description"], `${label}'s description`) }];
  });

  const macros = list(c["macros"], "macros", 10).flatMap((entry, index): PluginMacro[] => {
    const one = record(entry);
    const label = `Macro ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const macroId = typeof one["id"] === "string" ? one["id"] : "";
    if (!COMMAND_WORD.test(macroId)) { problems.push(`${label}: the id must be a lowercase word of up to 32 characters.`); return []; }
    const commands = list(one["commands"], `${label}'s commands`, 12).flatMap((command) => {
      if (typeof command !== "string" || !APP_COMMAND.test(command)) { problems.push(`${label}: ${JSON.stringify(command)} is not an ADCode command id.`); return []; }
      // A macro that ran plugin commands could run itself, or another plugin nobody reviewed with it.
      if (command.startsWith("plugin.") || command.startsWith("community.")) { problems.push(`${label}: macros run ADCode's own commands, not plugin or community commands.`); return []; }
      return [command];
    });
    if (commands.length === 0) problems.push(`${label} needs at least one command.`);
    if (!unique("macros", macroId)) return [];
    return [{ id: macroId, title: text(one["title"], `${label}'s title`, 3, 60), commands, description: about(one["description"], `${label}'s description`) }];
  });

  const skills = list(c["skills"], "skills", 10).flatMap((entry, index): PluginSkill[] => {
    const one = record(entry);
    const label = `Skill ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const skillName = typeof one["name"] === "string" ? one["name"] : "";
    if (!SKILL_NAME.test(skillName) || skillName.length > 64) { problems.push(`${label}: the name must be lowercase and hyphenated, like "api-review".`); return []; }
    if (!unique("skills", skillName)) return [];
    return [{ name: skillName, description: text(one["description"], `${skillName}'s description`, 10, 1024), body: text(one["body"], `${skillName}'s instructions`, 20, 48_000) }];
  });

  let theme: PluginTheme | null = null;
  if (c["theme"] !== undefined && c["theme"] !== null) {
    const one = record(c["theme"]);
    const tokens = record(one?.["tokens"]);
    if (one === null || tokens === null) problems.push("theme must have a name and a tokens object.");
    else {
      const chosen: Partial<Record<ThemeToken, string>> = {};
      for (const [token, value] of Object.entries(tokens)) {
        if (!(THEME_TOKENS as readonly string[]).includes(token)) { problems.push(`The theme cannot set ${token}. It can set: ${THEME_TOKENS.join(", ")}.`); continue; }
        if (typeof value !== "string" || !COLOR.test(value)) { problems.push(`The theme's ${token} must be a hex colour like #1f6feb.`); continue; }
        chosen[token as ThemeToken] = value.toLowerCase();
      }
      if (Object.keys(chosen).length === 0) problems.push("The theme must set at least one colour.");
      theme = { name: text(one["name"], "The theme's name", 2, 40), tokens: chosen };
    }
  }

  const settings: Record<string, boolean | string> = Object.create(null) as Record<string, boolean | string>;
  const presets = record(c["settings"] ?? {});
  if (presets === null) problems.push("settings must be an object of setting ids and values.");
  else {
    const entries = Object.entries(presets);
    if (entries.length > 30) problems.push("A plugin can preset at most 30 settings.");
    for (const [settingId, value] of entries.slice(0, 30)) {
      const setting = getSetting(settingId);
      if (setting === undefined) { problems.push(`${settingId} is not an ADCode setting.`); continue; }
      if (!pluginMaySet(settingId)) { problems.push(`Plugins cannot change "${setting.label}". It stays in your hands.`); continue; }
      if (!isValidSettingValue(setting, value)) { problems.push(`${JSON.stringify(value)} is not a value "${setting.label}" can hold.`); continue; }
      settings[settingId] = value as boolean | string;
    }
  }

  const addons = list(c["addons"], "addons", 6).flatMap((entry, index): PluginAddon[] => {
    const one = record(entry);
    const label = `Add-on ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const addonId = typeof one["id"] === "string" ? one["id"] : "";
    if (!COMMAND_WORD.test(addonId)) { problems.push(`${label}: the id must be a lowercase word of up to 32 characters.`); return []; }
    const slot = ADDON_SLOTS.find((candidate) => candidate.id === one["slot"])?.id;
    if (slot === undefined) problems.push(`${label}: slot must be one of ${ADDON_SLOTS.map((candidate) => candidate.id).join(", ")}.`);
    const html = typeof one["html"] === "string" && one["html"].trim().length > 0 && one["html"].length <= MAX_ADDON_HTML ? one["html"] : (problems.push(`${label}: html must be 1–${MAX_ADDON_HTML / 1000}k characters of markup.`), "");
    const data = [...new Set(list(one["data"], `${label}'s data`, ADDON_DATA.length).flatMap((key) => {
      if (ADDON_DATA.some((candidate) => candidate.id === key)) return [key as AddonData];
      problems.push(`${label}: ${JSON.stringify(key)} is not something an add-on can see. It can see: ${ADDON_DATA.map((candidate) => candidate.id).join(", ")}.`);
      return [];
    }))];
    const commands = [...new Set(list(one["commands"], `${label}'s commands`, 12).flatMap((command) => {
      if (typeof command !== "string" || !APP_COMMAND.test(command) || command.startsWith("plugin.") || command.startsWith("community.")) { problems.push(`${label}: ${JSON.stringify(command)} is not an ADCode command it may run.`); return []; }
      return [command];
    }))];
    if (one["prompt"] !== undefined && typeof one["prompt"] !== "boolean") problems.push(`${label}: prompt must be true or false.`);
    if (!unique("add-ons", addonId)) return [];
    return [{ id: addonId, title: text(one["title"], `${label}'s title`, 3, 40), slot: slot ?? "chat", html, data, commands, prompt: one["prompt"] === true, description: about(one["description"], `${label}'s description`) }];
  });

  const agents = list(c["agents"], "agents", 10).flatMap((entry, index): PluginAgent[] => {
    const one = record(entry);
    const label = `Agent ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const agentName = typeof one["name"] === "string" ? one["name"] : "";
    if (!AGENT_NAME.test(agentName)) { problems.push(`${label}: the name must be 3–48 lowercase letters, digits or hyphens, starting with a letter, like "test-writer".`); return []; }
    const tools = [...new Set(list(one["tools"], `${agentName}'s tools`, 30).flatMap((tool) => {
      if (typeof tool === "string" && /^[A-Za-z][A-Za-z0-9_*-]{0,47}$/.test(tool)) return [tool];
      problems.push(`${agentName}: ${JSON.stringify(tool)} is not a tool name.`);
      return [];
    }))];
    if (!unique("agents", agentName)) return [];
    return [{ name: agentName, description: text(one["description"], `${agentName}'s description`, 10, 300), prompt: text(one["prompt"], `${agentName}'s instructions`, 20, 8000), tools }];
  });

  const hooks = list(c["hooks"], "hooks", 20).flatMap((entry, index): PluginHook[] => {
    const one = record(entry);
    const label = `Hook ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const event = PLUGIN_HOOK_EVENTS.find((candidate) => candidate.id === one["event"] || candidate.claude === one["event"])?.id;
    if (event === undefined) { problems.push(`${label}: event must be one of ${PLUGIN_HOOK_EVENTS.map((candidate) => candidate.id).join(", ")}.`); return []; }
    const toolEvent = event === "preToolUse" || event === "postToolUse";
    const matcherRaw = one["matcher"];
    let matcher: string | null = null;
    if (matcherRaw !== undefined && matcherRaw !== null && matcherRaw !== "" && matcherRaw !== "*") {
      if (!toolEvent) problems.push(`${label}: only preToolUse and postToolUse hooks take a matcher.`);
      else if (typeof matcherRaw !== "string" || matcherRaw.length > 200 || /[\r\n]/.test(matcherRaw)) problems.push(`${label}: the matcher must be a tool name or pattern like "Bash" or "Edit|Write".`);
      else matcher = matcherRaw.trim();
    }
    const command = typeof one["command"] === "string" && one["command"].trim().length > 0 && one["command"].length <= 2000 ? one["command"].trim() : (problems.push(`${label}: command must be 1–2000 characters.`), "");
    const timeout = one["timeout"] === undefined || one["timeout"] === null ? null
      : typeof one["timeout"] === "number" && one["timeout"] > 0 && one["timeout"] <= 600 ? Math.round(one["timeout"]) : (problems.push(`${label}: timeout must be 1–600 seconds.`), null);
    return [{ event, matcher, command, timeout, description: about(one["description"], `${label}'s description`) }];
  });

  const mcpServers = list(c["mcpServers"], "mcpServers", 8).flatMap((entry, index): PluginMcpServer[] => {
    const one = record(entry);
    const label = `MCP server ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const serverName = typeof one["name"] === "string" ? one["name"] : "";
    if (!SERVER_NAME.test(serverName)) { problems.push(`${label}: the name must be 1–48 letters, digits, hyphens or underscores.`); return []; }
    const url = typeof one["url"] === "string" ? one["url"] : null;
    const transport = one["transport"] === "http" || one["transport"] === "sse" || one["transport"] === "stdio" ? one["transport"] : url !== null ? "http" : "stdio";
    const strings = (value: unknown, what: string, max: number): string[] => list(value, `${serverName}'s ${what}`, max).flatMap((item) => {
      if (typeof item === "string" && item.length <= 1000) return [item];
      problems.push(`${serverName}: each of its ${what} must be text.`);
      return [];
    });
    const env: Record<string, string> = {};
    const envRaw = one["env"] === undefined ? {} : record(one["env"]);
    if (envRaw === null) problems.push(`${serverName}: env must be an object of names and values.`);
    else for (const [key, value] of Object.entries(envRaw).slice(0, 30)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key) || typeof value !== "string" || value.length > 1000) { problems.push(`${serverName}: env ${key} must be a NAME and a text value.`); continue; }
      env[key] = value;
    }
    if (!unique("MCP servers", serverName)) return [];
    if (transport === "stdio") {
      const command = typeof one["command"] === "string" && one["command"].trim().length > 0 && one["command"].length <= 500 ? one["command"].trim() : (problems.push(`${serverName}: a local server needs the command that starts it.`), null);
      return [{ name: serverName, description: about(one["description"], `${serverName}'s description`), transport, command, args: strings(one["args"], "args", 40), env, url: null }];
    }
    if (url === null || !/^https:\/\/[^\s]+$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s]*)?$/.test(url) || url.length > 2048) problems.push(`${serverName}: a remote server needs an https url.`);
    return [{ name: serverName, description: about(one["description"], `${serverName}'s description`), transport, command: null, args: [], env, url }];
  });

  const contributions: PluginContributions = { slashCommands, actions, macros, skills, theme, settings, addons, agents, hooks, mcpServers };

  const optionIds = new Set<string>();
  const options = list(root["options"], "options", 12).flatMap((entry, index): PluginOption[] => {
    const one = record(entry);
    const label = `Option ${index + 1}`;
    if (one === null) { problems.push(`${label} must be an object.`); return []; }
    const optionId = typeof one["id"] === "string" ? one["id"] : "";
    if (!/^[a-z][a-zA-Z0-9]{0,31}$/.test(optionId)) { problems.push(`${label}: the id must be a word like "minutes" or "focusMinutes".`); return []; }
    if (optionIds.has(optionId)) { problems.push(`Two options are both called ${optionId}.`); return []; }
    optionIds.add(optionId);
    const base = { id: optionId, label: text(one["label"], `${optionId}'s label`, 2, 60), help: one["help"] === undefined ? "" : text(one["help"], `${optionId}'s help`, 0, 200) };
    switch (one["type"]) {
      case "toggle":
        if (typeof one["default"] !== "boolean") problems.push(`${optionId}: a toggle's default must be true or false.`);
        return [{ ...base, type: "toggle", default: one["default"] === true }];
      case "number": {
        const min = typeof one["min"] === "number" ? one["min"] : 0, max = typeof one["max"] === "number" ? one["max"] : 100;
        const step = typeof one["step"] === "number" && one["step"] > 0 ? one["step"] : 1;
        const fallback = typeof one["default"] === "number" ? one["default"] : Number.NaN;
        if (!(min < max) || !Number.isFinite(min) || !Number.isFinite(max)) problems.push(`${optionId}: min must be below max.`);
        if (!(fallback >= min && fallback <= max)) problems.push(`${optionId}: the default must be between ${min} and ${max}.`);
        return [{ ...base, type: "number", default: fallback, min, max, step }];
      }
      case "text": {
        const maxLength = typeof one["maxLength"] === "number" && one["maxLength"] >= 1 && one["maxLength"] <= 500 ? Math.floor(one["maxLength"]) : 120;
        if (typeof one["default"] !== "string" || one["default"].length > maxLength) problems.push(`${optionId}: the default must be text of at most ${maxLength} characters.`);
        return [{ ...base, type: "text", default: typeof one["default"] === "string" ? one["default"] : "", maxLength }];
      }
      case "choice": {
        const choices = list(one["choices"], `${optionId}'s choices`, 12).flatMap((choice) => {
          const c = record(choice);
          if (c === null || typeof c["value"] !== "string" || !/^[a-z0-9-]{1,32}$/.test(c["value"])) { problems.push(`${optionId}: each choice needs a value of lowercase letters, digits or hyphens.`); return []; }
          return [{ value: c["value"], label: text(c["label"], `${optionId}'s choice label`, 1, 40) }];
        });
        if (choices.length < 2) problems.push(`${optionId}: a choice needs at least two choices.`);
        if (!choices.some((choice) => choice.value === one["default"])) problems.push(`${optionId}: the default must be one of its choices.`);
        return [{ ...base, type: "choice", default: typeof one["default"] === "string" ? one["default"] : choices[0]?.value ?? "", choices }];
      }
      default:
        problems.push(`${optionId}: type must be toggle, number, text or choice.`);
        return [];
    }
  });
  /* ---------- what the author says about it ---------- */

  const longDescription = root["longDescription"] === undefined ? "" : text(root["longDescription"], "The long description", 0, 4000);
  const link = (value: unknown, label: string): string | null => {
    if (value === undefined || value === null || value === "") return null;
    const raw = record(value)?.["url"] ?? value;
    if (typeof raw === "string" && raw.length <= 2048 && /^https:\/\/[^\s<>"]+$/.test(raw)) return raw;
    problems.push(`${label} must be an https:// address.`);
    return null;
  };
  let author: PluginAuthor | null = null;
  if (root["author"] !== undefined && root["author"] !== null) {
    const one = typeof root["author"] === "string" ? { name: root["author"] } : record(root["author"]);
    if (one === null || typeof one["name"] !== "string") problems.push("author must be a name, or an object with a name and optionally an email and url.");
    else {
      // null is what a parsed manifest saves for "no email", and every install reads its own file back.
      const email = typeof one["email"] === "string" && /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(one["email"]) ? one["email"] : one["email"] === undefined || one["email"] === null ? null : (problems.push("The author's email does not look like an email address."), null);
      author = { name: text(one["name"], "The author's name", 1, 100), email, url: link(one["url"], "The author's url") };
    }
  }
  const homepage = link(root["homepage"], "homepage");
  const repository = link(root["repository"], "repository");
  const license = root["license"] === undefined || root["license"] === null ? null : text(root["license"], "The licence", 1, 64) || null;
  const keywords = [...new Set(list(root["keywords"], "keywords", 12).flatMap((word) => {
    if (typeof word === "string" && word.trim().length > 0 && word.length <= 40) return [word.trim().toLowerCase()];
    problems.push(`The keyword ${JSON.stringify(word)} must be 1–40 characters.`);
    return [];
  }))];
  const categories = [...new Set(list(root["categories"], "categories", 4).flatMap((one) => {
    if (PLUGIN_CATEGORIES.some((candidate) => candidate.id === one)) return [one as PluginCategory];
    problems.push(`${JSON.stringify(one)} is not a category. Use: ${PLUGIN_CATEGORIES.map((candidate) => candidate.id).join(", ")}.`);
    return [];
  }))].filter((one) => one !== category);
  const screenshots = list(root["screenshots"], "screenshots", 6).flatMap((entry, index): PluginScreenshot[] => {
    const one = typeof entry === "string" ? { url: entry } : record(entry);
    const url = one?.["url"];
    const safe = typeof url === "string" && (/^https:\/\/[^\s<>"]+$/.test(url) && url.length <= 2048 || /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url) && url.length <= 400_000);
    if (!safe) { problems.push(`Screenshot ${index + 1} must be an https:// image address or a data:image PNG, JPEG, WebP or GIF.`); return []; }
    return [{ url, caption: one?.["caption"] === undefined ? "" : text(one["caption"], `Screenshot ${index + 1}'s caption`, 0, 160) }];
  });

  const used = new Set(pluginPermissionsUsed(contributions));
  const permissions: Partial<Record<PluginPermission, string>> = {};
  const reasons = root["permissions"] === undefined ? {} : Array.isArray(root["permissions"])
    ? Object.fromEntries((root["permissions"] as unknown[]).map((one) => [String(one), ""]))
    : record(root["permissions"]);
  if (reasons === null) problems.push("permissions must map each permission to the reason the plugin needs it.");
  else for (const [key, reason] of Object.entries(reasons)) {
    if (!PLUGIN_PERMISSIONS.some((candidate) => candidate.id === key)) { problems.push(`${key} is not a permission. Use: ${PLUGIN_PERMISSIONS.map((candidate) => candidate.id).join(", ")}.`); continue; }
    if (!used.has(key as PluginPermission)) { problems.push(`permissions.${key} explains something this plugin does not do. Remove it, or add what needs it.`); continue; }
    if (typeof reason !== "string" || reason.length > 300) { problems.push(`permissions.${key} must be a reason of at most 300 characters.`); continue; }
    if (reason.trim() !== "") permissions[key as PluginPermission] = reason.trim();
  }

  let compatibility: PluginCompatibility | null = null;
  const compat = record(root["compatibility"]);
  if (compat !== null && compat["from"] === "claude-code") {
    compatibility = {
      from: "claude-code",
      marketplace: typeof compat["marketplace"] === "string" ? compat["marketplace"].slice(0, 100) : null,
      notes: Array.isArray(compat["notes"]) ? compat["notes"].filter((note): note is string => typeof note === "string").slice(0, 20).map((note) => note.slice(0, 300)) : [],
    };
  }

  if (problems.length === 0 && contributionCount(contributions) === 0) problems.push("A plugin must contribute something: an add-on, a slash command, an action, a macro, a skill, an agent, a hook, an MCP server, a theme or a settings preset.");
  if (problems.length > 0) throw new PluginManifestError(problems);
  return {
    format: PLUGIN_FORMAT, id, name, version, description, icon, category, tags, readme, remixOf, options, contributes: contributions,
    longDescription, author, homepage, repository, license, keywords, categories, screenshots, permissions, compatibility,
  };
}

/** The non-throwing form, for live validation as somebody types in the Studio. */
export function checkPluginManifest(input: string | unknown, builtInSlash: readonly string[] = []):
  { readonly ok: true; readonly manifest: PluginManifest } | { readonly ok: false; readonly problems: readonly string[] } {
  try {
    return { ok: true, manifest: parsePluginManifest(input, builtInSlash) };
  } catch (error) {
    if (error instanceof PluginManifestError) return { ok: false, problems: error.problems };
    throw error;
  }
}

export function contributionCount(contributes: PluginContributions): number {
  return contributes.slashCommands.length + contributes.actions.length + contributes.macros.length +
    contributes.skills.length + (contributes.theme === null ? 0 : 1) + Object.keys(contributes.settings).length + contributes.addons.length +
    (contributes.agents?.length ?? 0) + (contributes.hooks?.length ?? 0) + (contributes.mcpServers?.length ?? 0);
}

/** "3 slash commands · 1 skill · theme", for a card, in the order a reader cares about. */
export function describeContributions(contributes: PluginContributions): string {
  const parts: string[] = [];
  const add = (count: number, one: string, many: string): void => { if (count > 0) parts.push(`${count} ${count === 1 ? one : many}`); };
  add(contributes.actions.length, "AI action", "AI actions");
  add(contributes.slashCommands.length, "slash command", "slash commands");
  add(contributes.skills.length, "skill", "skills");
  add(contributes.agents?.length ?? 0, "agent", "agents");
  add(contributes.addons.length, "add-on", "add-ons");
  add(contributes.macros.length, "macro", "macros");
  add(contributes.hooks?.length ?? 0, "hook", "hooks");
  add(contributes.mcpServers?.length ?? 0, "MCP server", "MCP servers");
  if (contributes.theme !== null) parts.push("theme");
  add(Object.keys(contributes.settings).length, "setting", "settings");
  return parts.join(" · ");
}

/** The permissions a set of contributions actually uses, in the table's order. */
export function pluginPermissionsUsed(contributes: PluginContributions): PluginPermission[] {
  const servers = contributes.mcpServers ?? [];
  const uses: Record<PluginPermission, boolean> = {
    "run-commands": (contributes.hooks?.length ?? 0) > 0,
    "start-programs": servers.some((server) => server.transport === "stdio"),
    "network": servers.some((server) => server.transport !== "stdio"),
    "guide-assistant": contributes.skills.length + contributes.slashCommands.length + contributes.actions.length + (contributes.agents?.length ?? 0) > 0,
    "run-app-commands": contributes.macros.length > 0 || contributes.addons.some((addon) => addon.commands.length > 0),
    "see-data": contributes.addons.some((addon) => addon.data.length > 0),
    "change-settings": Object.keys(contributes.settings).length > 0,
    "change-look": contributes.theme !== null,
  };
  return PLUGIN_PERMISSIONS.filter((one) => uses[one.id]).map((one) => one.id);
}

/** Semver comparison for x.y.z, which is all the format allows. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number), right = b.split(".").map(Number);
  for (let index = 0; index < 3; index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

/** The next patch version: what the Studio suggests when you publish an update. */
export function nextVersion(version: string): string {
  const [major = 0, minor = 0, patch = 0] = version.split(".").map(Number);
  return `${major}.${minor}.${patch + 1}`;
}

/** A plugin id from a name: "Explain Like I'm Five!" → "explain-like-im-five". */
export function pluginIdFrom(name: string): string {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
  return slug.length >= 3 ? slug : `${slug || "my"}-plugin`;
}

/** A palette command id for one of a plugin's actions or macros. */
/**
 * The values a plugin's options hold: what the person chose where it is still valid, the
 * default everywhere else. Run on every read, so a plugin update that drops or retypes an
 * option never hands an add-on a stale value.
 */
export function optionValues(options: readonly PluginOption[], chosen: unknown): Record<string, boolean | number | string> {
  const raw = typeof chosen === "object" && chosen !== null && !Array.isArray(chosen) ? chosen as Record<string, unknown> : {};
  const values: Record<string, boolean | number | string> = {};
  for (const option of options) {
    const value = raw[option.id];
    switch (option.type) {
      case "toggle": values[option.id] = typeof value === "boolean" ? value : option.default; break;
      case "number": values[option.id] = typeof value === "number" && Number.isFinite(value) ? Math.min(option.max, Math.max(option.min, value)) : option.default; break;
      case "text": values[option.id] = typeof value === "string" ? value.slice(0, option.maxLength) : option.default; break;
      case "choice": values[option.id] = typeof value === "string" && option.choices.some((choice) => choice.value === value) ? value : option.default; break;
    }
  }
  return values;
}

/** What each option says in a prompt: a choice by its label, everything else as its value. */
export function optionDisplay(options: readonly PluginOption[], values: OptionValues): Record<string, string> {
  const display: Record<string, string> = {};
  for (const option of options) {
    const value = values[option.id] ?? option.default;
    display[option.id] = option.type === "choice" ? option.choices.find((choice) => choice.value === value)?.label.toLowerCase() ?? String(value) : String(value);
  }
  return display;
}

/** `{{option-id}}` in a prompt, filled with the option's current value; unknown names are left as written. */
export function fillOptions(text: string, values: OptionValues): string {
  return text.replace(/\{\{\s*([a-z][a-zA-Z0-9]{0,31})\s*\}\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

export const pluginCommandId = (pluginId: string, kind: "action" | "macro", id: string): string => `plugin.${kind}.${pluginId}.${id}`;

/** A blank, valid-once-filled manifest: what "New plugin" starts from. */
export function blankManifest(name = "My plugin"): Record<string, unknown> {
  return {
    format: PLUGIN_FORMAT,
    id: pluginIdFrom(name),
    name,
    version: "1.0.0",
    description: "Say in one sentence what this plugin helps people do.",
    icon: "",
    category: "ai-actions",
    tags: [],
    readme: "",
    contributes: {
      actions: [{ id: "explain-simply", title: "Explain this simply", uses: "selection", prompt: "Explain the selected code to someone who started programming last month. Use one everyday analogy and keep it under 150 words." }],
      slashCommands: [],
      macros: [],
      skills: [],
      settings: {},
    },
  };
}

/** What a built-in feature looks like to the Studio when somebody chooses "Remix this feature". */
export interface RemixableFeature {
  readonly id: string;
  readonly title: string;
  readonly plain: string;
  readonly commands: readonly { readonly command: string; readonly label: string }[];
  /** The feature's settings and their current values. */
  readonly settings: Readonly<Record<string, boolean | string>>;
  /** Built-in slash commands that belong to the feature, with their current instructions. */
  readonly slash?: readonly { readonly id: string; readonly hint: string; readonly prompt: string; readonly kind: "prompt" | "diff" }[];
}

/**
 * A plugin draft that starts as an exact copy of a built-in feature.
 *
 * "Edit any feature" means this: every feature's switches become an editable preset, every
 * command it offers becomes a macro you can reorder or extend, and every chat command it
 * owns becomes an override whose instruction you can rewrite. Publish it and anyone can use
 * your version of the feature.
 */
export function draftFromFeature(feature: RemixableFeature): Record<string, unknown> {
  const settings = Object.fromEntries(Object.entries(feature.settings).filter(([id]) => pluginMaySet(id)));
  const commands = feature.commands.map((one) => one.command).filter((command) => APP_COMMAND.test(command) && !command.startsWith("community.")).slice(0, 12);
  const name = `My ${feature.title}`.slice(0, 60);
  return {
    format: PLUGIN_FORMAT,
    id: pluginIdFrom(`my-${feature.title}`),
    name,
    version: "1.0.0",
    description: `My version of ${feature.title}: ${feature.plain}`.slice(0, 300),
    icon: "",
    category: Object.keys(settings).length > 0 && commands.length === 0 ? "editor" : "workflow",
    tags: [],
    readme: `A remix of ADCode's built-in "${feature.title}".\n\nDescribe what you changed and why.`,
    remixOf: `feature:${feature.id}`,
    contributes: {
      slashCommands: (feature.slash ?? []).map((one) => ({ id: one.id, hint: one.hint, prompt: one.prompt, kind: one.kind, overrides: true })),
      actions: [],
      macros: commands.length > 0 ? [{ id: "run", title: `${feature.title}`.slice(0, 60), commands }] : [],
      skills: [],
      settings,
    },
  };
}

/** A copy of somebody else's plugin, re-identified as yours and credited to theirs. */
export function draftFromPlugin(source: PluginManifest, newName: string): Record<string, unknown> {
  return { ...JSON.parse(JSON.stringify(source)) as Record<string, unknown>, id: pluginIdFrom(newName), name: newName.slice(0, 60), version: "1.0.0", remixOf: `plugin:${source.id}` };
}

/** Pretty JSON with the fields a person edits most at the top. */
export function formatManifest(manifest: Record<string, unknown> | PluginManifest): string {
  const order = ["format", "id", "name", "version", "description", "icon", "category", "categories", "tags", "keywords", "author", "homepage", "repository", "license", "remixOf", "permissions", "options", "contributes", "screenshots", "longDescription", "readme", "compatibility"];
  const source = manifest as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of order) if (source[key] !== undefined) sorted[key] = source[key];
  for (const [key, value] of Object.entries(source)) if (!(key in sorted)) sorted[key] = value;
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

/**
 * The agent file a plugin agent installs as, in the format `.claude/agents/*.md` uses, so the
 * same reader that loads a team's agents loads it. It never names a model: a plugin's agent
 * runs on the chat's own, like a project's.
 */
export function agentMarkdown(agent: PluginAgent, pluginName: string): string {
  const tools = agent.tools.length > 0 ? `tools: ${agent.tools.join(", ")}\n` : "";
  return `---\nname: ${agent.name}\ndescription: ${JSON.stringify(agent.description)}\n${tools}---\n\n<!-- Installed by the ADCode plugin "${pluginName.replace(/--/g, "-")}". Uninstall the plugin to remove it. -->\n\n${agent.prompt}\n`;
}

/** The SKILL.md a plugin skill installs as, frontmatter quoted so a colon cannot break it. */
export function skillMarkdown(skill: PluginSkill, pluginName: string): string {
  return `---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.description)}\n---\n\n<!-- Installed by the ADCode plugin "${pluginName.replace(/--/g, "-")}". Uninstall the plugin to remove it. -->\n\n${skill.body}\n`;
}
