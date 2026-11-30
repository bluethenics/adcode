import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import type { AppContext } from "../context.ts";
import { forgetProviderKey, storedProviders, storeProviderKey } from "../credentials.ts";
import { clearKeyCache } from "../keychain.ts";
import { desktopServers, isServerName, mcpConfigPath, parseServer, readMcpConfig, startMcp, writeMcpConfig, type McpServerConfig } from "../agent/mcp.ts";
import { commandHeader, errorPanel, printLines, sectionHeader } from "../tui/components.ts";
import { relativeTime } from "../util/format.ts";
import { openInDesktop } from "./features.ts";

/**
 * `adcode auth` - who you are and which providers can answer - and `adcode mcp`, the
 * connectors the agent can use. OpenCode's two setup commands, over ADCode's account,
 * catalogue and the desktop's own keychain.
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

/** Read a secret without echoing it. */
function readSecret(ctx: AppContext, prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: ctx.stdin, output: ctx.stderr, terminal: true });
    const output = rl as unknown as { _writeToOutput?: (text: string) => void };
    ctx.stderr.write(prompt);
    output._writeToOutput = (text: string) => {
      if (text.includes("\n") || text.includes("\r")) ctx.stderr.write("\n");
    };
    rl.question("", (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/* ── auth ─────────────────────────────────────────────────────────────── */

export async function runAuth(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const [action = "list", target = "", ...rest] = args;
  if (action === "login") {
    if (target === "" || target === "adcode" || target === "account") {
      if (ctx.flags.json) return fail(ctx, "auth", "Signing in to ADCode happens in the app.", "Run adcode auth login adcode in a terminal to open it.");
      printLines(["", `  ${ui.paint("Signing in to your ADCode account happens in the app; the terminal shares that sign-in.", "muted")}`], ctx.stdout);
      return openInDesktop(ctx, "account.open");
    }
    const provider = ctx.catalogue.providers.find((one) => one.id === target || one.name.toLowerCase() === target.toLowerCase());
    if (provider === undefined) return fail(ctx, "auth", `"${target}" is not a provider in the catalogue.`, "adcode models --all lists every provider id.");
    if (provider.included || provider.id === "ollama") return fail(ctx, "auth", `${provider.name} needs no key.`, provider.included ? "It uses your ADCode account." : "It runs on this machine.", 1);
    const key = rest.join(" ").trim().length > 0
      ? rest.join(" ").trim()
      : ctx.stdin.isTTY === true
        ? await readSecret(ctx, `  Paste the ${provider.name} API key (input hidden): `)
        : (await new Promise<string>((resolve) => {
            let text = "";
            ctx.stdin.on("data", (chunk) => { text += String(chunk); });
            ctx.stdin.on("end", () => resolve(text.trim()));
          }));
    if (key.length < 8) return fail(ctx, "auth", "That does not look like an API key.", "Paste the whole key, or pipe it in: echo $KEY | adcode auth login openai");
    const protection = await storeProviderKey(provider.id, key);
    clearKeyCache();
    if (ctx.flags.json) {
      json(ctx, { command: "auth", action: "login", provider: provider.id, stored: true, protection });
      return 0;
    }
    done(ctx, `${provider.name} is ready`, protection === "dpapi" ? "Saved for your Windows account only (DPAPI). adcode models --refresh lists its models." : "Saved readable by you only. An environment variable, if set, still wins.");
    return 0;
  }
  if (action === "logout") {
    if (target === "") return fail(ctx, "auth", "Name the provider to forget.", "adcode auth logout openai");
    const removed = forgetProviderKey(target);
    clearKeyCache();
    if (ctx.flags.json) {
      json(ctx, { command: "auth", action: "logout", provider: target, removed });
      return removed ? 0 : 1;
    }
    if (!removed) return fail(ctx, "auth", `The terminal holds no key for "${target}".`, "Keys in the environment or the desktop app are managed there.", 1);
    done(ctx, `Forgot the ${target} key`, "The desktop app's own keys are untouched.");
    return 0;
  }

  const stored = storedProviders();
  const uid = ctx.account.uid();
  const providers = ctx.catalogue.providers.filter((one) => one.ready || stored.some((entry) => entry.provider === one.id));
  if (ctx.flags.json) {
    json(ctx, {
      command: "auth",
      account: { signedIn: uid !== null, source: ctx.account.source, uid: uid === null ? null : `${uid.slice(0, 6)}…` },
      providers: providers.map((one) => ({ id: one.id, name: one.name, ready: one.ready, keySource: one.keySource })),
      terminalKeys: stored,
    });
    return 0;
  }
  const width = Math.min(ui.width - 4, 100);
  printLines([
    ...commandHeader(ui, { title: "Accounts and keys", subtitle: "Who you are, and which providers can answer. adcode auth login <provider> adds a key." }),
    ...sectionHeader(ui, "01", "ADCODE ACCOUNT", width),
    uid === null
      ? `  ${ui.paint(ui.glyphs.circle, "warning")} ${ui.paint("Not signed in. Included AI and earnings need the account: adcode auth login adcode", "muted")}`
      : `  ${ui.paint(ui.glyphs.solidCircle, "success")} ${ui.paint(`Signed in (${ctx.account.source})`, "ink")}  ${ui.paint(`${uid.slice(0, 8)}…`, "faint")}`,
    "",
    ...sectionHeader(ui, "02", "PROVIDERS THAT CAN ANSWER", width),
    ...(providers.length === 0
      ? [`  ${ui.paint("None yet. adcode auth login openai (or anthropic, google, groq, openrouter…)", "muted")}`]
      : providers.map((one) => `  ${ui.paint(ui.glyphs.solidCircle, one.ready ? "success" : "warning")} ${ui.paint(one.name.padEnd(28), "ink")} ${ui.paint(one.keySource, "faint")}`)),
    "",
    ...(stored.length === 0 ? [] : [
      ...sectionHeader(ui, "03", "KEYS THE TERMINAL HOLDS", width),
      ...stored.map((entry) => `  ${ui.paint(entry.provider.padEnd(28), "ink")} ${ui.paint(`${entry.protection === "dpapi" ? "DPAPI" : "file"} · saved ${relativeTime(entry.savedAt)}`, "faint")}`),
      "",
    ]),
  ], ctx.stdout);
  return 0;
}

/* ── mcp ──────────────────────────────────────────────────────────────── */

export async function runMcp(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const [action = "list", name = "", ...rest] = args;
  const config = readMcpConfig();
  const save = (servers: Record<string, McpServerConfig>): void => writeMcpConfig({ servers });

  if (action === "add") {
    if (!isServerName(name)) return fail(ctx, "mcp", "Give the server a short name: letters, digits, - and _.", "adcode mcp add github npx -y @modelcontextprotocol/server-github");
    if (rest.length === 0) return fail(ctx, "mcp", "Say how to start it: a command, or an http(s) URL.", "adcode mcp add docs https://example.com/mcp");
    const first = rest[0]!;
    const server = /^https?:\/\//i.test(first)
      ? parseServer({ url: first, type: rest.includes("--sse") ? "sse" : "http" }, "added by hand")
      : parseServer({ command: first, args: rest.slice(1) }, "added by hand");
    if (server === null) return fail(ctx, "mcp", "That is not a command or an http(s) URL.", "adcode mcp add <name> <command> [args…]");
    save({ ...config.servers, [name]: server });
    if (ctx.flags.json) {
      json(ctx, { command: "mcp", action: "add", name, server });
      return 0;
    }
    done(ctx, `Added ${name}`, `Saved in ${mcpConfigPath()}. The agent connects it on the next message; adcode mcp list checks it now.`);
    return 0;
  }
  if (action === "remove" || action === "rm") {
    if (!(name in config.servers)) return fail(ctx, "mcp", `There is no server called "${name}".`, "adcode mcp list", 1);
    const { [name]: _removed, ...others } = config.servers;
    save(others);
    if (ctx.flags.json) json(ctx, { command: "mcp", action: "remove", name });
    else done(ctx, `Removed ${name}`);
    return 0;
  }
  if (action === "enable" || action === "disable") {
    const server = config.servers[name];
    if (server === undefined) return fail(ctx, "mcp", `There is no server called "${name}".`, "adcode mcp list", 1);
    save({ ...config.servers, [name]: { ...server, enabled: action === "enable" } });
    if (ctx.flags.json) json(ctx, { command: "mcp", action, name });
    else done(ctx, `${action === "enable" ? "Enabled" : "Disabled"} ${name}`);
    return 0;
  }
  if (action === "import") {
    const source = name;
    const imported: Array<{ name: string; server: McpServerConfig; missing: readonly string[] }> = [];
    if (source === "" || source === "desktop") imported.push(...desktopServers());
    else {
      try {
        const raw = JSON.parse(readFileSync(source, "utf8")) as Record<string, unknown>;
        const block = (raw["mcpServers"] ?? raw["servers"] ?? raw["mcp"] ?? {}) as Record<string, unknown>;
        for (const [entryName, value] of Object.entries(block)) {
          const server = isServerName(entryName) ? parseServer(value, source) : null;
          if (server !== null) imported.push({ name: entryName, server, missing: [] });
        }
      } catch (error) {
        return fail(ctx, "mcp", `Could not read ${source}: ${error instanceof Error ? error.message : String(error)}`, "Point at a JSON file with an mcpServers block (Claude, Cursor, VS Code and OpenCode all write one).");
      }
    }
    if (imported.length === 0) return fail(ctx, "mcp", source === "" || source === "desktop" ? "The desktop app has no MCP servers to copy." : `No servers found in ${source}.`, "adcode mcp add <name> <command…> adds one by hand.", 1);
    const next = { ...config.servers };
    for (const entry of imported) next[entry.name] = entry.server;
    save(next);
    if (ctx.flags.json) {
      json(ctx, { command: "mcp", action: "import", imported: imported.map((entry) => ({ name: entry.name, missing: entry.missing })) });
      return 0;
    }
    printLines([
      "",
      `  ${ui.paint(ui.glyphs.check, "success", { bold: true })} ${ui.paint(`Imported ${imported.length} server${imported.length === 1 ? "" : "s"}`, "ink", { bold: true })}`,
      ...imported.map((entry) => `    ${ui.paint(entry.name, "ink")}${entry.missing.length === 0 ? "" : ui.paint(`  needs ${entry.missing.join(", ")} - add to "env" or "headers" in ${mcpConfigPath()}`, "warning")}`),
      "",
    ], ctx.stdout);
    return 0;
  }

  // list (and "tools"): connect each enabled server and say what it offers.
  const hub = await startMcp(config);
  await hub.close();
  if (ctx.flags.json) {
    json(ctx, { command: "mcp", config: mcpConfigPath(), servers: hub.status.map((server) => ({ ...server, config: config.servers[server.name] })) });
    return 0;
  }
  const width = Math.min(ui.width - 4, 100);
  const lines = commandHeader(ui, { title: "MCP servers", subtitle: `The connectors the agent can use. Each tool call asks first unless you allow it. Saved in ${mcpConfigPath()}.` });
  if (hub.status.length === 0) {
    lines.push(`  ${ui.paint("No servers yet.", "muted")}`, "", `  ${ui.paint("adcode mcp add github npx -y @modelcontextprotocol/server-github", "accent")}`, `  ${ui.paint("adcode mcp import            copy the desktop app's servers", "accent")}`, `  ${ui.paint("adcode mcp import .mcp.json  copy from a Claude/Cursor/VS Code file", "accent")}`, "");
    printLines(lines, ctx.stdout);
    return 0;
  }
  lines.push(...sectionHeader(ui, "01", "SERVERS", width));
  for (const server of hub.status) {
    const tone = server.status === "connected" ? "success" : server.status === "failed" ? "danger" : "faint";
    const entry = config.servers[server.name];
    const where = entry?.type === "stdio" ? `${entry.command ?? ""} ${(entry.args ?? []).join(" ")}` : entry?.url ?? "";
    lines.push(`  ${ui.paint(ui.glyphs.solidCircle, tone)} ${ui.paint(server.name.padEnd(20), "ink", { bold: true })} ${ui.paint(server.status.padEnd(10), tone)} ${ui.paint(ui.truncateMiddle(where, Math.max(10, width - 36)), "faint")}`);
    if (server.error !== null) lines.push(`      ${ui.paint(server.error, "danger")}`);
    if (action === "tools" || ctx.flags.verbose) for (const tool of server.tools) lines.push(`      ${ui.paint(`mcp__${server.name}__${tool}`, "muted")}`);
    else if (server.tools.length > 0) lines.push(`      ${ui.paint(`${server.tools.length} tools: ${server.tools.slice(0, 6).join(", ")}${server.tools.length > 6 ? ", …" : ""}`, "faint")}`);
  }
  lines.push("");
  printLines(lines, ctx.stdout);
  return 0;
}
