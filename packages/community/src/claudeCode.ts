/**
 * Claude Code plugins and marketplaces, read as ADCode plugins.
 *
 * A Claude Code plugin is a folder: `.claude-plugin/plugin.json` for its name and links,
 * `skills/<name>/SKILL.md`, `commands/*.md`, `agents/*.md`, `hooks/hooks.json` and `.mcp.json`.
 * `manifestFromClaudePlugin` turns those files into one ADCode manifest, so a Claude Code
 * plugin is listed, explained, installed, switched on and off and updated exactly like one
 * written for ADCode - and its hooks and servers wait for the same OK.
 *
 * Nothing is lost silently: whatever ADCode cannot carry over (a hook event it does not have,
 * an output style, a skill's extra files) becomes a sentence in `compatibility.notes`, which
 * the detail page shows under "From Claude Code".
 *
 * A marketplace is `.claude-plugin/marketplace.json`: a named catalogue whose entries point at
 * a folder inside it, a GitHub repository, or another git host. `parseClaudeMarketplace` reads
 * it; `marketplaceAddress` reads what a person types to add one ("owner/repo", a URL, a folder).
 *
 * Pure: the desktop app reads the files and passes their text in.
 */
import { PLUGIN_CATEGORIES, PLUGIN_HOOK_EVENTS, PLUGIN_ID, type PluginCategory } from "./plugin.ts";

/** The files of one plugin, by path relative to its root, with forward slashes. */
export type PluginFiles = Readonly<Record<string, string>>;

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const textOf = (value: unknown, limit: number): string => (typeof value === "string" ? value.trim().slice(0, limit) : "");

/** `key: value` front matter and the body below it. Lists under a key are joined with commas. */
export function splitFrontMatter(text: string): { readonly fields: Readonly<Record<string, string>>; readonly body: string } {
  const normalised = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(normalised);
  if (match === null) return { fields: {}, body: normalised.trim() };
  const fields: Record<string, string> = {};
  let last: string | null = null;
  for (const line of match[1]!.split("\n")) {
    const pair = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (pair !== null) {
      last = pair[1]!.toLowerCase();
      fields[last] = pair[2]!.trim().replace(/^(["'])(.*)\1$/, "$2");
    } else if (last !== null && /^\s+-\s+/.test(line)) {
      const item = line.replace(/^\s+-\s+/, "").trim();
      fields[last] = fields[last] === "" ? item : `${fields[last]}, ${item}`;
    } else if (last !== null && /^\s+\S/.test(line)) {
      // A folded description over several indented lines.
      fields[last] = `${fields[last]} ${line.trim()}`.trim();
    }
  }
  return { fields, body: normalised.slice(match[0].length).trim() };
}

/** "Deploy_Tools" → "deploy-tools", padded to ADCode's three-character minimum. */
export function claudePluginId(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
  if (PLUGIN_ID.test(slug)) return slug;
  const padded = `${slug || "claude"}-plugin`.slice(0, 48);
  return PLUGIN_ID.test(padded) ? padded : "claude-plugin";
}

const wordFrom = (value: string, max: number): string =>
  value.toLowerCase().replace(/\.md$/i, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/, "");

/** The first sentence-ish line of a body, for a description an author did not write. */
function firstLine(body: string): string {
  const line = body.split("\n").map((one) => one.replace(/^#+\s*/, "").trim()).find((one) => one.length > 0) ?? "";
  return line.slice(0, 200);
}

/** Paths a plugin.json field names: one "./path" or a list of them, never outside the plugin. */
function componentPaths(value: unknown): string[] | null {
  const list = typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : null;
  if (list === null) return null;
  return list.map((one) => one.replace(/^\.\//, "").replace(/\/+$/, "")).filter((one) => !one.split("/").includes(".."));
}

/** Files under any of `folders` (or exactly one of them, when it names a file) ending in `.md`. */
function markdownUnder(files: PluginFiles, folders: readonly string[], depth: number): string[] {
  return Object.keys(files).filter((path) => /\.md$/i.test(path) && folders.some((folder) => {
    if (folder === "" || folder === ".") return path.split("/").length <= depth;
    if (path === folder) return true;
    if (!path.startsWith(`${folder}/`)) return false;
    return path.slice(folder.length + 1).split("/").length <= depth;
  })).sort();
}

const parseJson = (text: string | undefined): unknown => {
  if (text === undefined) return undefined;
  try { return JSON.parse(text); } catch { return null; }
};

export interface ClaudePluginContext {
  /** The folder name, used when plugin.json has no name. */
  readonly folderName: string;
  /** The marketplace it came from, if any. */
  readonly marketplace?: string | null;
  /** The marketplace's entry for it: its description, version and category fill gaps. */
  readonly entry?: ClaudeMarketplaceEntry | null;
}

export interface ClaudePluginConversion {
  /** A raw ADCode manifest: run it through `parsePluginManifest` like any other. */
  readonly manifest: Record<string, unknown>;
  readonly notes: readonly string[];
}

/** True when a set of files is a Claude Code plugin rather than an ADCode one. */
export function looksLikeClaudePlugin(files: PluginFiles): boolean {
  if (files[".claude-plugin/plugin.json"] !== undefined) return true;
  return Object.keys(files).some((path) => /^(skills\/[^/]+\/SKILL\.md|commands\/[^/]+\.md|agents\/[^/]+\.md|hooks\/hooks\.json|\.mcp\.json)$/.test(path));
}

/**
 * One Claude Code plugin folder as an ADCode manifest. Throws only when the folder has nothing
 * ADCode can use; everything else that does not fit is left out and noted.
 */
export function manifestFromClaudePlugin(files: PluginFiles, context: ClaudePluginContext): ClaudePluginConversion {
  const notes: string[] = [];
  const pj = record(parseJson(files[".claude-plugin/plugin.json"])) ?? {};
  if (files[".claude-plugin/plugin.json"] !== undefined && parseJson(files[".claude-plugin/plugin.json"]) === null) notes.push("plugin.json is not valid JSON, so the folder name and the marketplace entry were used instead.");
  const entry = context.entry ?? null;
  const rawName = textOf(pj["name"], 64) || entry?.name || context.folderName;
  const id = claudePluginId(rawName);
  const displayName = textOf(pj["displayName"], 60) || entry?.displayName || rawName;
  const name = displayName.length >= 2 ? displayName.slice(0, 60) : `${displayName} plugin`;

  const versionText = textOf(pj["version"], 32) || entry?.version || "";
  const semver = /(\d{1,5})\.(\d{1,5})\.(\d{1,5})/.exec(versionText);
  const version = semver === null ? "1.0.0" : `${Number(semver[1])}.${Number(semver[2])}.${Number(semver[3])}`;
  if (versionText !== "" && (semver === null || semver[0] !== versionText)) notes.push(`Its version "${versionText}" is shown as ${version}.`);

  let description = textOf(pj["description"], 2000) || entry?.description || "";
  const longDescription = description.length > 300 ? description.slice(0, 4000) : "";
  if (description.length > 300) description = `${description.slice(0, 297).replace(/\s+\S*$/, "")}…`;
  if (description.length < 10) description = `${name}: a Claude Code plugin.`.slice(0, 300);

  /* --- skills --- */
  const skillRoots = ["skills", ...(componentPaths(pj["skills"]) ?? [])];
  const skillFiles = Object.keys(files).filter((path) => /(^|\/)SKILL\.md$/.test(path) && skillRoots.some((root) => root === "." || root === "" ? true : path.startsWith(`${root}/`))).sort();
  const skills: Record<string, unknown>[] = [];
  const skillNames = new Set<string>();
  for (const path of skillFiles) {
    const folder = path.split("/").slice(0, -1).pop() ?? "";
    const { fields, body } = splitFrontMatter(files[path] ?? "");
    const skillName = wordFrom(fields["name"] || folder, 64);
    if (skillName === "" || skillNames.has(skillName)) continue;
    if (skills.length >= 10) { notes.push(`Only the first 10 skills were carried over; ${path} was left out.`); continue; }
    const about = (fields["description"] || firstLine(body)).slice(0, 1024);
    if (about.length < 10 || body.length < 20) { notes.push(`The skill in ${path} has no description or instructions, so it was left out.`); continue; }
    const extra = Object.keys(files).filter((other) => other !== path && other.startsWith(`${path.slice(0, -"SKILL.md".length)}`)).length;
    if (extra > 0) notes.push(`The skill ${skillName} comes with ${extra} more file${extra === 1 ? "" : "s"}; they are kept in the plugin's folder for its instructions to point at.`);
    skillNames.add(skillName);
    skills.push({ name: skillName, description: about, body: body.slice(0, 48_000) });
  }

  /* --- commands --- */
  const inlineCommands = record(pj["commands"]);
  const commandFolders = inlineCommands !== null ? [] : componentPaths(pj["commands"]) ?? ["commands"];
  const slashCommands: Record<string, unknown>[] = [];
  const commandWords = new Set<string>();
  const addCommand = (word: string, hint: string, prompt: string, from: string): void => {
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(word) || commandWords.has(word)) { notes.push(`The command in ${from} has a name ADCode cannot use, so it was left out.`); return; }
    if (slashCommands.length >= 20) { notes.push(`Only the first 20 commands were carried over; /${word} was left out.`); return; }
    if (prompt.length < 10) { notes.push(`/${word} has no instructions, so it was left out.`); return; }
    commandWords.add(word);
    slashCommands.push({ id: word, hint: (hint || `/${word} from ${name}`).slice(0, 120).padEnd(3, "."), prompt: prompt.slice(0, 4000), kind: "prompt", overrides: false });
    if (prompt.length > 4000) notes.push(`/${word}'s instructions were cut at 4,000 characters.`);
  };
  for (const path of markdownUnder(files, commandFolders, 3)) {
    const { fields, body } = splitFrontMatter(files[path] ?? "");
    const relative = commandFolders.reduce((rest, folder) => (rest.startsWith(`${folder}/`) ? rest.slice(folder.length + 1) : rest), path);
    addCommand(wordFrom(relative.replace(/\//g, "-"), 32), fields["description"] ?? firstLine(body), body, path);
  }
  if (inlineCommands !== null) {
    for (const [key, value] of Object.entries(inlineCommands)) {
      const one = record(value);
      const source = typeof one?.["source"] === "string" ? files[one["source"].replace(/^\.\//, "")] : undefined;
      const parsed = source !== undefined ? splitFrontMatter(source) : { fields: {} as Record<string, string>, body: textOf(one?.["content"], 8000) };
      addCommand(wordFrom(key, 32), textOf(one?.["description"], 120) || parsed.fields["description"] || firstLine(parsed.body), parsed.body, `commands.${key}`);
    }
  }

  /* --- agents --- */
  const agentFolders = componentPaths(pj["agents"]) ?? ["agents"];
  const agents: Record<string, unknown>[] = [];
  const agentNames = new Set<string>();
  for (const path of markdownUnder(files, agentFolders, 3)) {
    const { fields, body } = splitFrontMatter(files[path] ?? "");
    const agentName = wordFrom(fields["name"] || path.split("/").pop() || "", 48);
    if (!/^[a-z][a-z0-9-]{2,47}$/.test(agentName) || agentNames.has(agentName)) { notes.push(`The agent in ${path} has a name ADCode cannot use, so it was left out.`); continue; }
    if (agents.length >= 10) { notes.push(`Only the first 10 agents were carried over; ${agentName} was left out.`); continue; }
    if (body.length < 20) { notes.push(`The agent ${agentName} has no instructions, so it was left out.`); continue; }
    const about = (fields["description"] || firstLine(body)).slice(0, 300);
    const tools = (fields["tools"] ?? "").replace(/^\[|\]$/g, "").split(/[,\s]+/).map((tool) => tool.replace(/\(.*$/, "").replace(/^["']|["']$/g, "")).filter((tool) => /^[A-Za-z][A-Za-z0-9_*-]{0,47}$/.test(tool));
    if (fields["model"] && !/^(inherit|sonnet|opus|haiku|fable)$/i.test(fields["model"])) notes.push(`The agent ${agentName} asks for the model "${fields["model"]}"; in ADCode it runs on the chat's own model.`);
    agentNames.add(agentName);
    agents.push({ name: agentName, description: about.length >= 10 ? about : `${agentName}: a helper from ${name}.`, prompt: body.slice(0, 8000), tools: [...new Set(tools)].slice(0, 30) });
  }

  /* --- hooks --- */
  const hookSources: unknown[] = [];
  const hooksFile = parseJson(files["hooks/hooks.json"]);
  if (hooksFile !== undefined) hookSources.push(record(hooksFile)?.["hooks"] ?? hooksFile);
  for (const value of Array.isArray(pj["hooks"]) ? pj["hooks"] : pj["hooks"] === undefined ? [] : [pj["hooks"]]) {
    if (typeof value === "string") {
      const fromFile = parseJson(files[value.replace(/^\.\//, "")]);
      if (fromFile !== undefined && value.replace(/^\.\//, "") !== "hooks/hooks.json") hookSources.push(record(fromFile)?.["hooks"] ?? fromFile);
    } else hookSources.push(record(value)?.["hooks"] ?? value);
  }
  const hooks: Record<string, unknown>[] = [];
  const skippedEvents = new Set<string>();
  for (const table of hookSources) {
    const events = record(table);
    if (events === null) continue;
    for (const [event, groups] of Object.entries(events)) {
      const known = PLUGIN_HOOK_EVENTS.find((one) => one.claude === event || one.id === event);
      if (known === undefined) { skippedEvents.add(event); continue; }
      for (const group of Array.isArray(groups) ? groups : []) {
        const one = record(group);
        const matcher = typeof one?.["matcher"] === "string" && one["matcher"] !== "" && one["matcher"] !== "*" && (known.id === "preToolUse" || known.id === "postToolUse") ? one["matcher"] : null;
        for (const handler of Array.isArray(one?.["hooks"]) ? one["hooks"] : [one]) {
          const h = record(handler);
          if (h === null) continue;
          if (h["type"] !== undefined && h["type"] !== "command") { notes.push(`A ${event} hook of type "${String(h["type"])}" was left out: ADCode runs command hooks only.`); continue; }
          const command = textOf(h["command"], 2000);
          if (command === "") continue;
          const args = Array.isArray(h["args"]) ? h["args"].filter((arg): arg is string => typeof arg === "string").map((arg) => (/[\s"]/.test(arg) ? JSON.stringify(arg) : arg)) : [];
          if (hooks.length >= 20) { notes.push("Only the first 20 hooks were carried over."); continue; }
          hooks.push({
            event: known.id, matcher, command: [command, ...args].join(" ").slice(0, 2000),
            ...(typeof h["timeout"] === "number" && h["timeout"] > 0 ? { timeout: Math.min(600, Math.round(h["timeout"])) } : {}),
          });
        }
      }
    }
  }
  if (skippedEvents.size > 0) notes.push(`Hooks for ${[...skippedEvents].join(", ")} were left out: ADCode runs hooks before and after tools, when a chat starts, when you send a message and when the assistant stops.`);

  /* --- MCP servers --- */
  const serverTables: unknown[] = [];
  const mcpFile = parseJson(files[".mcp.json"]);
  if (mcpFile !== undefined) serverTables.push(record(mcpFile)?.["mcpServers"] ?? mcpFile);
  for (const value of Array.isArray(pj["mcpServers"]) ? pj["mcpServers"] : pj["mcpServers"] === undefined ? [] : [pj["mcpServers"]]) {
    if (typeof value === "string") {
      const path = value.replace(/^\.\//, "");
      if (/\.(mcpb|dxt)$/i.test(path) || /^https?:/i.test(value)) { notes.push(`The bundled server ${value} was left out; add it from the Tools page.`); continue; }
      const fromFile = parseJson(files[path]);
      if (fromFile !== undefined && path !== ".mcp.json") serverTables.push(record(fromFile)?.["mcpServers"] ?? fromFile);
    } else serverTables.push(record(value)?.["mcpServers"] ?? value);
  }
  const mcpServers: Record<string, unknown>[] = [];
  for (const table of serverTables) {
    for (const [serverName, value] of Object.entries(record(table) ?? {})) {
      const one = record(value);
      if (one === null || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(serverName) || mcpServers.some((server) => server["name"] === serverName)) continue;
      if (mcpServers.length >= 8) { notes.push(`Only the first 8 MCP servers were carried over; ${serverName} was left out.`); continue; }
      const env = Object.fromEntries(Object.entries(record(one["env"]) ?? {}).filter(([, item]) => typeof item === "string"));
      if (typeof one["url"] === "string") {
        const transport = one["type"] === "sse" ? "sse" : "http";
        if (record(one["headers"]) !== null) notes.push(`${serverName} sends headers; enter any keys it needs on the Tools page.`);
        mcpServers.push({ name: serverName, transport, url: one["url"], env });
      } else if (typeof one["command"] === "string") {
        mcpServers.push({ name: serverName, transport: "stdio", command: one["command"], args: Array.isArray(one["args"]) ? one["args"].filter((arg): arg is string => typeof arg === "string") : [], env });
      }
    }
  }

  /* --- what is not carried over at all --- */
  const others: string[] = [];
  if (Object.keys(files).some((path) => path.startsWith("output-styles/")) || pj["outputStyles"] !== undefined) others.push("output styles");
  if (files[".lsp.json"] !== undefined || pj["lspServers"] !== undefined) others.push("language servers");
  if (Object.keys(files).some((path) => path.startsWith("themes/"))) others.push("Claude Code themes");
  if (Object.keys(files).some((path) => path.startsWith("workflows/"))) others.push("workflows");
  if (Object.keys(files).some((path) => path.startsWith("monitors/"))) others.push("monitors");
  if (pj["userConfig"] !== undefined) others.push("its settings form (userConfig)");
  if (others.length > 0) notes.push(`ADCode does not use Claude Code ${others.join(", ")}; they are kept in the plugin's folder but do nothing here.`);

  if (skills.length + slashCommands.length + agents.length + hooks.length + mcpServers.length === 0) {
    throw new Error(`${name} has no skills, commands, agents, hooks or MCP servers ADCode can use.`);
  }

  /* --- who made it, and where to read more --- */
  const authorRaw = record(pj["author"]) ?? (entry?.author ? { name: entry.author } : null);
  const https = (value: unknown): string | undefined => {
    const raw = typeof value === "string" ? value : textOf(record(value)?.["url"], 2048);
    if (/^https:\/\/[^\s<>"]+$/.test(raw)) return raw.slice(0, 2048);
    const git = /^git@github\.com:(.+?)(?:\.git)?$/.exec(raw);
    return git ? `https://github.com/${git[1]}` : undefined;
  };
  const keywords = [...new Set([...(Array.isArray(pj["keywords"]) ? pj["keywords"] : []), ...(entry?.keywords ?? []), ...(entry?.tags ?? [])]
    .filter((word): word is string => typeof word === "string" && word.trim().length > 0 && word.length <= 40).map((word) => word.trim().toLowerCase()))].slice(0, 12);
  const tags = keywords.map((word) => wordFrom(word, 24)).filter((tag) => /^[a-z0-9][a-z0-9-]{0,23}$/.test(tag)).slice(0, 6);
  const category = pickCategory(entry?.category ?? "", { skills: skills.length, commands: slashCommands.length, agents: agents.length, hooks: hooks.length, servers: mcpServers.length });
  const readme = Object.entries(files).find(([path]) => /^readme(\.md)?$/i.test(path))?.[1] ?? "";
  if (readme.length > 20_000) notes.push("The README was cut at 20,000 characters.");
  const license = textOf(pj["license"], 64) || entry?.license || "";

  const manifest: Record<string, unknown> = {
    format: 1, id, name, version, description, icon: "", category, tags, readme: readme.slice(0, 20_000),
    ...(longDescription ? { longDescription } : {}),
    ...(authorRaw !== null && textOf(authorRaw["name"], 100) !== "" ? {
      author: {
        name: textOf(authorRaw["name"], 100),
        ...(typeof authorRaw["email"] === "string" && /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(authorRaw["email"]) ? { email: authorRaw["email"] } : {}),
        ...(https(authorRaw["url"]) ? { url: https(authorRaw["url"]) } : {}),
      },
    } : {}),
    ...(https(pj["homepage"]) ?? entry?.homepage ? { homepage: https(pj["homepage"]) ?? entry?.homepage } : {}),
    ...(https(pj["repository"]) ?? entry?.repository ? { repository: https(pj["repository"]) ?? entry?.repository } : {}),
    ...(license ? { license } : {}),
    ...(keywords.length > 0 ? { keywords } : {}),
    contributes: { skills, slashCommands, agents, hooks, mcpServers, actions: [], macros: [], settings: {} },
    compatibility: { from: "claude-code", marketplace: context.marketplace ?? null, notes },
  };
  return { manifest, notes };
}

function pickCategory(written: string, counts: { skills: number; commands: number; agents: number; hooks: number; servers: number }): PluginCategory {
  const word = written.toLowerCase();
  const direct = PLUGIN_CATEGORIES.find((one) => one.id === word || one.label.toLowerCase() === word);
  if (direct !== undefined) return direct.id;
  if (/learn|educat|tutor/.test(word)) return "learning";
  if (/theme|style|design/.test(word)) return "themes";
  if (counts.skills > 0 && counts.commands + counts.agents + counts.hooks + counts.servers === 0) return "skills";
  return "workflow";
}

/* ---------- marketplaces ---------- */

export type ClaudePluginSource =
  | { readonly kind: "path"; readonly path: string }
  | { readonly kind: "github"; readonly repo: string; readonly ref: string | null; readonly path: string }
  | { readonly kind: "git"; readonly url: string; readonly ref: string | null; readonly path: string }
  | { readonly kind: "unsupported"; readonly label: string };

export interface ClaudeMarketplaceEntry {
  readonly name: string;
  readonly displayName: string;
  readonly description: string;
  readonly version: string;
  readonly author: string;
  readonly homepage: string;
  readonly repository: string;
  readonly license: string;
  readonly keywords: readonly string[];
  readonly tags: readonly string[];
  readonly category: string;
  readonly source: ClaudePluginSource;
}

export interface ClaudeMarketplace {
  readonly name: string;
  readonly owner: string;
  readonly description: string;
  readonly plugins: readonly ClaudeMarketplaceEntry[];
}

const MARKETPLACE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const safeSubPath = (value: string): string | null => {
  const path = value.replace(/^\.\//, "").replace(/\/+$/, "");
  if (path.includes("\\") || path.split("/").some((part) => part === ".." ) || path.startsWith("/")) return null;
  return path === "." ? "" : path;
};

/** `.claude-plugin/marketplace.json`, read leniently: a bad entry is dropped, the rest stay. */
export function parseClaudeMarketplace(json: string): ClaudeMarketplace {
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new Error("marketplace.json is not valid JSON."); }
  const root = record(parsed);
  if (root === null) throw new Error("marketplace.json must be a JSON object.");
  const name = textOf(root["name"], 64);
  if (!MARKETPLACE_NAME.test(name) || name.includes("..")) throw new Error("A marketplace needs a name of letters, digits, dots, hyphens or underscores.");
  const metadata = record(root["metadata"]) ?? {};
  const pluginRoot = typeof metadata["pluginRoot"] === "string" ? safeSubPath(metadata["pluginRoot"]) ?? "" : "";
  const plugins: ClaudeMarketplaceEntry[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(root["plugins"]) ? root["plugins"].slice(0, 500) : []) {
    const item = record(raw);
    const pluginName = textOf(item?.["name"], 64);
    if (item === null || pluginName === "" || seen.has(pluginName)) continue;
    seen.add(pluginName);
    const author = record(item["author"]);
    const words = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one): one is string => typeof one === "string").map((one) => one.slice(0, 40)).slice(0, 12) : []);
    plugins.push({
      name: pluginName,
      displayName: textOf(item["displayName"], 60),
      description: textOf(item["description"], 2000),
      version: textOf(item["version"], 32),
      author: author !== null ? textOf(author["name"], 100) : textOf(item["author"], 100),
      homepage: /^https:\/\//.test(textOf(item["homepage"], 2048)) ? textOf(item["homepage"], 2048) : "",
      repository: /^https:\/\//.test(textOf(record(item["repository"])?.["url"] ?? item["repository"], 2048)) ? textOf(record(item["repository"])?.["url"] ?? item["repository"], 2048) : "",
      license: textOf(item["license"], 64),
      keywords: words(item["keywords"]),
      tags: words(item["tags"]),
      category: textOf(item["category"], 40),
      source: readSource(item["source"], pluginRoot),
    });
  }
  return {
    name,
    owner: textOf(record(root["owner"])?.["name"] ?? root["owner"], 100),
    description: textOf(root["description"], 500) || textOf(metadata["description"], 500),
    plugins,
  };
}

function readSource(value: unknown, pluginRoot: string): ClaudePluginSource {
  if (typeof value === "string") {
    const relative = value.startsWith("./") || value === "." ? value : pluginRoot !== "" && /^[A-Za-z0-9._-]+$/.test(value) ? `./${pluginRoot}/${value}` : null;
    const path = relative === null ? null : safeSubPath(relative);
    return path === null ? { kind: "unsupported", label: value.slice(0, 120) } : { kind: "path", path };
  }
  const one = record(value);
  const kind = textOf(one?.["source"], 20);
  const ref = textOf(one?.["ref"], 200) || textOf(one?.["sha"], 64) || null;
  const sub = safeSubPath(textOf(one?.["path"], 300)) ?? "";
  if (kind === "github" && /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(textOf(one?.["repo"], 141))) return { kind: "github", repo: textOf(one?.["repo"], 141), ref, path: sub };
  if ((kind === "url" || kind === "git-subdir") && /^https:\/\/[^\s]+$/.test(textOf(one?.["url"], 2048))) {
    const url = textOf(one?.["url"], 2048);
    const github = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(url);
    if (github !== null) return { kind: "github", repo: github[1]!, ref, path: sub };
    return { kind: "git", url, ref, path: sub };
  }
  return { kind: "unsupported", label: kind || "an unknown source" };
}

/** Where to read a marketplace from, as a person typed it. */
export type MarketplaceAddress =
  | { readonly kind: "github"; readonly repo: string; readonly ref: string | null }
  | { readonly kind: "url"; readonly url: string }
  | { readonly kind: "folder"; readonly path: string };

/**
 * "owner/repo", "owner/repo@ref", a github.com link, an https link to a marketplace.json, or a
 * folder on this computer - the same things `/plugin marketplace add` takes.
 */
export function marketplaceAddress(input: string): MarketplaceAddress | null {
  const value = input.trim();
  if (value === "") return null;
  const short = /^([A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}?)(?:[@#]([^\s]{1,200}))?$/.exec(value);
  if (short !== null && !value.includes("://") && !/^[A-Za-z]:/.test(value) && !value.startsWith(".")) return { kind: "github", repo: short[1]!, ref: short[2] ?? null };
  const github = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:\/tree\/([^\s/]+))?\/?$/.exec(value);
  if (github !== null) return { kind: "github", repo: github[1]!, ref: github[2] ?? null };
  if (/^https:\/\/[^\s]+\.json$/.test(value)) return { kind: "url", url: value };
  if (/^(?:[A-Za-z]:[\\/]|\/|~[\\/]|\\\\)/.test(value)) return { kind: "folder", path: value };
  return null;
}

/** Where a plugin of a marketplace can be fetched from, or why it cannot. */
export function entryLocation(marketplace: MarketplaceAddress, entry: ClaudeMarketplaceEntry): { readonly repo: string; readonly ref: string | null; readonly path: string } | { readonly folder: string; readonly path: string } | { readonly problem: string } {
  const source = entry.source;
  if (source.kind === "path") {
    if (marketplace.kind === "github") return { repo: marketplace.repo, ref: marketplace.ref, path: source.path };
    if (marketplace.kind === "folder") return { folder: marketplace.path, path: source.path };
    return { problem: "This marketplace was added from a single file, so ADCode cannot read the plugin folders beside it. Add it as owner/repo or as a folder instead." };
  }
  if (source.kind === "github") return { repo: source.repo, ref: source.ref, path: source.path };
  if (source.kind === "git") return { problem: `This plugin lives at ${source.url}. ADCode installs plugins from GitHub and from folders; clone it and add the folder instead.` };
  return { problem: `This plugin comes from ${source.label}, which ADCode cannot install from yet.` };
}
