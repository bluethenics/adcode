import { readFileSync } from "node:fs";
import { MEMORY_KINDS, openNodeMemory, type MemoryKind } from "@adcode/memory";
import { parseAgentSettings, type ToolRule } from "@adcode/ai";
import type { AppContext } from "../context.ts";
import { createAgentFile, loadAgentFiles } from "../agent/agentFiles.ts";
import { listSkills } from "../agent/skills.ts";
import { projectSettingsPath, rememberAllowRule, userSettingsPath } from "../agent/policy.ts";
import { cliTools, memoryEnabled } from "../agent/host.ts";
import { mcpConfigPath } from "../agent/mcp.ts";
import { credentialsPath } from "../credentials.ts";
import { listSessions } from "../ai/sessions.ts";
import { fetchIncludedUsage } from "../ai/usage.ts";
import { apiOrigin } from "../account.ts";
import { commandHeader, errorPanel, printLines, sectionHeader } from "../tui/components.ts";
import { cliDataDir, cliPaths, desktopDataDir } from "../util/paths.ts";
import { formatCount, relativeTime } from "../util/format.ts";
import { openExternal } from "../util/open.ts";

/**
 * The agent's furniture, from the shell: helper agents, skills, project memory, the rules it
 * plays by, usage, and where everything lives. Each reads the same files the desktop reads,
 * so nothing set here has to be set again in the app.
 */

function json(ctx: AppContext, value: Record<string, unknown>): void {
  ctx.stdout.write(`${JSON.stringify({ generatedAt: new Date().toISOString(), ...value }, null, 2)}\n`);
}

function fail(ctx: AppContext, command: string, message: string, hint: string, code = 2): number {
  if (ctx.flags.json) {
    json(ctx, { command, error: { message, hint } });
    return code;
  }
  printLines(["", ...errorPanel(ctx.ui, { title: "Not quite", message, hint }), ""], ctx.stderr);
  return code;
}

function done(ctx: AppContext, title: string, detail?: string): void {
  const ui = ctx.ui;
  printLines(["", `  ${ui.paint(ui.glyphs.check, "success", { bold: true })} ${ui.paint(title, "ink", { bold: true })}`, ...(detail === undefined ? [] : [`  ${ui.paint(detail, "faint")}`]), ""], ctx.stdout);
}

function width(ctx: AppContext): number {
  return Math.min(ctx.ui.width - 4, 104);
}

/* ── agent ───────────────────────────────────────────────────────────── */

export async function runAgent(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const [action = "list", id = "", ...rest] = args;
  if (action === "new" || action === "create") {
    try {
      const path = createAgentFile(ctx.cwd, id, rest.join(" ").trim(), ctx.flags.all ? "user" : "project");
      if (ctx.flags.json) json(ctx, { command: "agent", action: "new", id, path });
      else done(ctx, `Created the ${id} agent`, `${path} - edit its instructions; the agent hands it tasks with delegate_task.`);
      return 0;
    } catch (error) {
      return fail(ctx, "agent", error instanceof Error ? error.message : String(error), "adcode agent new test-writer \"Writes and fixes unit tests\"");
    }
  }
  const { agents, problems } = loadAgentFiles(ctx.cwd);
  if (action === "show") {
    const agent = agents.find((one) => one.id === id || one.name.toLowerCase() === id.toLowerCase());
    if (agent === undefined) return fail(ctx, "agent", `No agent is called "${id}".`, "adcode agent list", 1);
    if (ctx.flags.json) {
      json(ctx, { command: "agent", agent });
      return 0;
    }
    printLines([
      ...commandHeader(ui, { title: agent.name, subtitle: agent.description ?? "", note: `${agent.origin} · ${agent.useCurrentModel ? "runs on the chat's model" : `${agent.provider}/${agent.model}`}` }),
      ...agent.instructions.split("\n").map((line) => `  ${ui.paint(line, "muted")}`),
      "",
    ], ctx.stdout);
    return 0;
  }
  if (ctx.flags.json) {
    json(ctx, { command: "agent", agents: agents.map((agent) => ({ id: agent.id, name: agent.name, description: agent.description ?? null, origin: agent.origin, model: agent.useCurrentModel ? "inherit" : `${agent.provider}/${agent.model}`, tools: agent.toolAccess ?? "all" })), problems });
    return 0;
  }
  const lines = [
    ...commandHeader(ui, {
      title: "Agents",
      subtitle: "Build makes changes; Plan reads and plans (shift+tab switches in the app). Helper agents written as Markdown take tasks the lead hands them.",
    }),
    ...sectionHeader(ui, "01", "PRIMARY", width(ctx)),
    `  ${ui.paint("build".padEnd(22), "accent", { bold: true })} ${ui.paint("Makes the changes and runs the checks. The default.", "muted")}`,
    `  ${ui.paint("plan".padEnd(22), "warning", { bold: true })} ${ui.paint("Reads, searches and writes a plan; never changes files. --agent plan", "muted")}`,
    "",
    ...sectionHeader(ui, "02", "HELPERS", width(ctx), ".adcode/agents and .claude/agents"),
    ...(agents.length === 0
      ? [`  ${ui.paint("None yet.", "muted")}  ${ui.paint("adcode agent new test-writer \"Writes and fixes unit tests\"", "accent")}`]
      : agents.map((agent) => `  ${ui.paint(agent.id.padEnd(22), "ink", { bold: true })} ${ui.paint(ui.truncate(agent.description ?? agent.instructions.split("\n")[0] ?? "", Math.max(10, width(ctx) - 26)), "muted")}`)),
    ...problems.map((problem) => `  ${ui.paint(problem, "warning")}`),
    "",
  ];
  printLines(lines, ctx.stdout);
  return 0;
}

/* ── skills ──────────────────────────────────────────────────────────── */

export async function runSkills(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const [action = "list", name = ""] = args;
  const skills = await listSkills(ctx.cwd);
  if (action === "show") {
    const skill = skills.find((one) => one.name === name);
    if (skill === undefined) return fail(ctx, "skills", `No skill is called "${name}".`, "adcode skills", 1);
    if (ctx.flags.json) {
      json(ctx, { command: "skills", skill: { name: skill.name, description: skill.description, source: skill.source, path: skill.path, error: skill.error, content: skill.content } });
      return 0;
    }
    ctx.stdout.write(`${skill.content}\n`);
    return 0;
  }
  if (ctx.flags.json) {
    json(ctx, { command: "skills", skills: skills.map((skill) => ({ name: skill.name, description: skill.description, source: skill.source, path: skill.path, error: skill.error })) });
    return 0;
  }
  const groups = new Map<string, typeof skills>();
  for (const skill of skills) groups.set(skill.source, [...(groups.get(skill.source) ?? []), skill]);
  const lines = commandHeader(ui, {
    title: `${skills.length} skills`,
    subtitle: "Guides the agent reads before work they cover (load_skill). Add your own as <name>/SKILL.md under .adcode/skills, .claude/skills or ~/.adcode/skills.",
  });
  let index = 0;
  for (const [source, items] of groups) {
    index += 1;
    lines.push(...sectionHeader(ui, String(index).padStart(2, "0"), source.toUpperCase(), width(ctx)));
    for (const skill of items) {
      lines.push(`  ${ui.paint(skill.name.padEnd(30), skill.error === null ? "ink" : "warning", { bold: true })} ${ui.paint(ui.truncate(skill.error ?? skill.description, Math.max(10, width(ctx) - 34)), skill.error === null ? "muted" : "warning")}`);
    }
    lines.push("");
  }
  printLines(lines, ctx.stdout);
  return 0;
}

/* ── memory ──────────────────────────────────────────────────────────── */

export async function runMemory(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const [action = "list", ...rest] = args;
  const memory = openNodeMemory(ctx.cwd);
  try {
    if (action === "search") {
      const query = rest.join(" ").trim();
      if (query.length === 0) return fail(ctx, "memory", "Say what to look for.", "adcode memory search \"testing conventions\"");
      await memory.reindex();
      const hits = memory.index.search(query);
      if (ctx.flags.json) {
        json(ctx, { command: "memory", action: "search", query, hits });
        return 0;
      }
      printLines(hits.length === 0
        ? [`  ${ui.paint("Nothing remembered matches that.", "muted")}`]
        : hits.flatMap((hit) => [`  ${ui.paint(hit.name, "ink", { bold: true })} ${ui.paint(hit.type, "faint")}  ${ui.paint(hit.description, "muted")}`]), ctx.stdout);
      return 0;
    }
    if (action === "show") {
      const record = await memory.store.read(rest[0] ?? "");
      if (record === null) return fail(ctx, "memory", `No memory is called "${rest[0] ?? ""}".`, "adcode memory", 1);
      if (ctx.flags.json) json(ctx, { command: "memory", memory: record });
      else printLines([...commandHeader(ui, { title: record.name, subtitle: record.description, note: `${record.type} · ${record.created} · ${record.agents.join(", ")}` }), ...record.body.split("\n").map((line) => `  ${line}`), ""], ctx.stdout);
      return 0;
    }
    if (action === "add" || action === "remember") {
      const [kind = "", name = "", ...words] = rest;
      if (!MEMORY_KINDS.includes(kind as MemoryKind)) return fail(ctx, "memory", `"${kind}" is not a kind of memory.`, `Use one of: ${MEMORY_KINDS.join(", ")}. adcode memory add convention test-style "Tests sit beside the code they cover"`);
      const body = words.join(" ").trim();
      if (name.length === 0 || body.length === 0) return fail(ctx, "memory", "Give it a name and the text to remember.", "adcode memory add decision api-version \"Every route lives under /v1\"");
      const record = await memory.store.write({ name, description: body.split("\n")[0]!.slice(0, 120), type: kind as MemoryKind, body, agent: "adcode-cli" });
      if (record === null) return fail(ctx, "memory", "That name cannot be used.", "Use lowercase letters, digits and dashes.");
      if (ctx.flags.json) json(ctx, { command: "memory", action: "add", memory: record });
      else done(ctx, `Remembered ${record.name}`, "Every agent working in this project - in the app, the terminal or over MCP - can now find it.");
      return 0;
    }
    if (action === "delete" || action === "forget") {
      const removed = await memory.store.delete(rest[0] ?? "");
      if (ctx.flags.json) json(ctx, { command: "memory", action: "delete", name: rest[0] ?? "", removed });
      else if (removed) done(ctx, `Forgot ${rest[0] ?? ""}`);
      else return fail(ctx, "memory", `No memory is called "${rest[0] ?? ""}".`, "adcode memory", 1);
      return removed ? 0 : 1;
    }
    const list = await memory.store.list();
    if (ctx.flags.json) {
      json(ctx, { command: "memory", root: memory.root, capture: memoryEnabled(), memories: list });
      return 0;
    }
    const lines = commandHeader(ui, {
      title: `${list.length} ${list.length === 1 ? "memory" : "memories"} for this project`,
      subtitle: "Decisions and conventions every agent in this project shares. adcode memory add <kind> <name> <text> remembers one; search, show and delete do the rest.",
      note: `${memory.root}${memoryEnabled() ? "" : " · capture is off in Settings, so the agent will not read or write these"}`,
    });
    for (const kind of MEMORY_KINDS) {
      const items = list.filter((one) => one.type === kind);
      if (items.length === 0) continue;
      lines.push(...sectionHeader(ui, String(MEMORY_KINDS.indexOf(kind) + 1).padStart(2, "0"), `${kind.toUpperCase()}S`, width(ctx)));
      for (const item of items) lines.push(`  ${ui.paint(item.name.padEnd(28), "ink", { bold: true })} ${ui.paint(ui.truncate(item.description, Math.max(10, width(ctx) - 32)), "muted")}`);
      lines.push("");
    }
    if (list.length === 0) lines.push(`  ${ui.paint("Nothing yet. The agent writes here as it learns, or: adcode memory add convention <name> <text>", "muted")}`, "");
    printLines(lines, ctx.stdout);
    return 0;
  } finally {
    memory.close();
  }
}

/* ── rules ───────────────────────────────────────────────────────────── */

function readRules(path: string, source: "user" | "project"): { rules: readonly ToolRule[]; hooks: number; problems: readonly string[]; exists: boolean } {
  try {
    const parsed = parseAgentSettings(readFileSync(path, "utf8"), source);
    return { rules: parsed.rules, hooks: parsed.hooks.length, problems: parsed.problems, exists: true };
  } catch {
    return { rules: [], hooks: 0, problems: [], exists: false };
  }
}

export async function runRules(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const [action = "list", ...rest] = args;
  if (action === "allow") {
    const rule = rest.join(" ").trim();
    if (rule.length === 0) return fail(ctx, "rules", "Say what to allow.", "adcode rules allow \"run_command(npm test*)\"");
    const path = await rememberAllowRule(ctx.cwd, rule);
    if (ctx.flags.json) json(ctx, { command: "rules", action: "allow", rule, path });
    else done(ctx, `Allowed ${rule}`, `Written to ${path}. The app and the terminal both read it.`);
    return 0;
  }
  const project = readRules(projectSettingsPath(ctx.cwd), "project");
  const user = readRules(userSettingsPath(), "user");
  if (ctx.flags.json) {
    json(ctx, {
      command: "rules",
      project: { path: projectSettingsPath(ctx.cwd), rules: project.rules.map((rule) => ({ decision: rule.decision, text: rule.text })), hooks: project.hooks, problems: project.problems },
      user: { path: userSettingsPath(), rules: user.rules.map((rule) => ({ decision: rule.decision, text: rule.text })), hooks: user.hooks, problems: user.problems },
    });
    return 0;
  }
  const rows = (rules: readonly ToolRule[]): string[] => rules.map((rule) => `  ${ui.paint(rule.decision.padEnd(6), rule.decision === "deny" ? "danger" : rule.decision === "ask" ? "warning" : "success", { bold: true })} ${ui.paint(rule.text, "ink")}`);
  printLines([
    ...commandHeader(ui, {
      title: "Agent rules",
      subtitle: "Allow, ask and deny rules and hooks for every agent, in the app and the terminal alike. Without a rule, the terminal asks before commands, deletions, moves and outside tools.",
    }),
    ...sectionHeader(ui, "01", "THIS PROJECT", width(ctx), projectSettingsPath(ctx.cwd)),
    ...(project.rules.length === 0 ? [`  ${ui.paint(project.exists ? "No rules." : "No file yet.", "muted")}  ${ui.paint("adcode rules allow \"run_command(npm test*)\"", "accent")}`] : rows(project.rules)),
    ...(project.hooks > 0 ? [`  ${ui.paint(`${project.hooks} hook${project.hooks === 1 ? "" : "s"} (run only after you approve them)`, "faint")}`] : []),
    ...project.problems.map((problem) => `  ${ui.paint(problem, "warning")}`),
    "",
    ...sectionHeader(ui, "02", "YOURS, EVERY PROJECT", width(ctx), userSettingsPath()),
    ...(user.rules.length === 0 ? [`  ${ui.paint(user.exists ? "No rules." : "No file yet.", "muted")}`] : rows(user.rules)),
    ...(user.hooks > 0 ? [`  ${ui.paint(`${user.hooks} hook${user.hooks === 1 ? "" : "s"}`, "faint")}`] : []),
    "",
  ], ctx.stdout);
  return 0;
}

/* ── usage / stats ───────────────────────────────────────────────────── */

export async function runUsage(ctx: AppContext, _args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  if (ctx.flags.open) {
    const url = `${apiOrigin()}/account`;
    openExternal(url);
    if (!ctx.flags.json) printLines([`  ${ui.paint(`Opened ${url}`, "muted")}`], ctx.stdout);
    return 0;
  }
  const days = ctx.flags.days ?? 30;
  const since = Date.now() - days * 86_400_000;
  const sessions = listSessions().filter((session) => session.updatedAt >= since);
  const byModel = new Map<string, { input: number; output: number; turns: number }>();
  let input = 0;
  let output = 0;
  let cached = 0;
  let requests = 0;
  for (const session of sessions) {
    input += session.usage?.input ?? 0;
    output += session.usage?.output ?? 0;
    cached += session.usage?.cached ?? 0;
    requests += session.usage?.requests ?? 0;
    for (const message of session.messages) {
      if (message.role !== "assistant" || message.at < since) continue;
      const key = message.model ?? "unknown";
      const entry = byModel.get(key) ?? { input: 0, output: 0, turns: 0 };
      entry.input += message.usage?.input ?? 0;
      entry.output += message.usage?.output ?? 0;
      entry.turns += 1;
      byModel.set(key, entry);
    }
  }
  const included = await fetchIncludedUsage(await ctx.account.token().catch(() => null));
  if (ctx.flags.json) {
    json(ctx, { command: "usage", days, sessions: sessions.length, tokens: { input, output, cached, requests }, models: Object.fromEntries(byModel), included });
    return 0;
  }
  const lines = [
    ...commandHeader(ui, { title: "Usage", subtitle: `The terminal's own conversations over the last ${days} days, and your Included AI allowance. --days <n> changes the window; --open opens your account page.` }),
    ...sectionHeader(ui, "01", "INCLUDED AI", width(ctx)),
  ];
  if (included === null) lines.push(`  ${ui.paint("Not available: sign in to ADCode (adcode auth login adcode) to see your credits.", "muted")}`);
  else if (included.unlimited) lines.push(`  ${ui.paint("Unlimited right now.", "money")}`);
  else {
    for (const [label, window] of [["This session", included.session], ["This week", included.weekly]] as const) {
      if (window === null) continue;
      const ratio = window.limit > 0 ? Math.min(1, window.used / window.limit) : 0;
      lines.push(`  ${ui.paint(label.padEnd(14), "ink")} ${ui.gradientBar(24, ratio)} ${ui.paint(`${Math.floor(window.remaining).toLocaleString("en-US")} of ${window.limit.toLocaleString("en-US")} left`, "muted")}${window.resetsAt === null ? "" : ui.paint(`  resets ${relativeTime(window.resetsAt)}`, "faint")}`);
    }
    if (included.walletMicros !== null) lines.push(`  ${ui.paint("Paid credits".padEnd(14), "ink")} ${ui.paint(`$${(included.walletMicros / 1_000_000).toFixed(2)}`, "money")}`);
  }
  lines.push("", ...sectionHeader(ui, "02", "IN THE TERMINAL", width(ctx)));
  lines.push(`  ${ui.paint(`${sessions.length} sessions · ${requests} requests · ${formatCount(input)} tokens in · ${formatCount(output)} out${cached > 0 ? ` · ${Math.round((cached / Math.max(1, input)) * 100)}% read from cache` : ""}`, "muted")}`);
  const models = [...byModel.entries()].sort((a, b) => b[1].turns - a[1].turns).slice(0, 8);
  for (const [model, entry] of models) lines.push(`  ${ui.paint(ui.truncate(model, 40).padEnd(40), "ink")} ${ui.paint(`${entry.turns} turns · ${formatCount(entry.input)} in · ${formatCount(entry.output)} out`, "faint")}`);
  lines.push("");
  printLines(lines, ctx.stdout);
  return 0;
}

/* ── debug ───────────────────────────────────────────────────────────── */

export async function runDebug(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const [action = "paths"] = args;
  if (action === "tools") {
    const tools = cliTools({ memory: memoryEnabled(), lean: false });
    if (ctx.flags.json) {
      json(ctx, { command: "debug", tools: tools.map((tool) => ({ name: tool.name, description: tool.description, changes: tool.mutating })) });
      return 0;
    }
    printLines([
      ...commandHeader(ui, { title: `${tools.length} built-in tools`, subtitle: "What the agent can do. MCP servers add their own (adcode mcp list)." }),
      ...tools.map((tool) => `  ${ui.paint(tool.name.padEnd(20), tool.mutating ? "warning" : "accent", { bold: true })} ${ui.paint(ui.truncate(tool.description.replace(/\s+/g, " "), Math.max(10, width(ctx) - 24)), "muted")}`),
      "",
    ], ctx.stdout);
    return 0;
  }
  const paths: Array<readonly [string, string]> = [
    ["data", cliDataDir()],
    ["config", cliPaths.config()],
    ["sessions", cliPaths.sessions()],
    ["mcp", mcpConfigPath()],
    ["credentials", credentialsPath()],
    ["project rules", projectSettingsPath(ctx.cwd)],
    ["your rules", userSettingsPath()],
    ["desktop profile", desktopDataDir()],
  ];
  if (ctx.flags.json) {
    json(ctx, { command: "debug", paths: Object.fromEntries(paths) });
    return 0;
  }
  printLines([...commandHeader(ui, { title: "Where ADCode keeps things" }), ...paths.map(([label, path]) => `  ${ui.paint(label.padEnd(16), "muted")} ${ui.paint(path, "ink")}`), ""], ctx.stdout);
  return 0;
}
