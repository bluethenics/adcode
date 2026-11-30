import { spawn } from "node:child_process";
import { join } from "node:path";
import { getSetting, GROUPS, isValidSettingValue, SETTINGS_SCHEMA, type Setting } from "@adcode/settings";
import { createSettingsStore } from "../../../desktop/src/main/settingsStore.ts";
import type { AppContext } from "../context.ts";
import { allFeatures, describeSettingValue, desktopCommandFor, findFeature, findFeatures, routesFor } from "../agent/features.ts";
import { commandHeader, errorPanel, printLines, sectionHeader } from "../tui/components.ts";
import { desktopDataDir } from "../util/paths.ts";

/**
 * `adcode features` and `adcode settings`: the whole app, from the terminal.
 *
 * Features come from the desktop's own catalogue, so this list is never behind the app.
 * Settings read and write the desktop's own settings file through its own store, with the
 * same validation the Settings screen uses.
 */

function json(ctx: AppContext, value: unknown): void {
  ctx.stdout.write(`${JSON.stringify({ generatedAt: new Date().toISOString(), ...(value as Record<string, unknown>) }, null, 2)}\n`);
}

function fail(ctx: AppContext, command: string, message: string, hint: string, code = 2): number {
  if (ctx.flags.json) {
    json(ctx, { command, error: { message, hint } });
    return code;
  }
  printLines(["", ...errorPanel(ctx.ui, { title: "Not quite", message, hint }), ""], ctx.stderr);
  return code;
}

/** Launch the desktop app on one command, through the same launcher as `adcode app`. */
export function openInDesktop(ctx: AppContext, command: string): Promise<number> {
  return new Promise<number>((resolve) => {
    const child = spawn(process.execPath, [join(ctx.root, "scripts/adcode.mjs"), "app", "--run", command, ctx.cwd], { stdio: "inherit", shell: false });
    child.once("error", (error) => {
      ctx.stderr.write(`Could not open ADCode: ${error.message}\n`);
      resolve(1);
    });
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

export async function runFeatures(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const [first = "", ...rest] = args;
  if (first === "open") {
    const id = rest[0] ?? "";
    const record = findFeature(id);
    if (record === undefined) return fail(ctx, "features", `No feature matches "${id}".`, "Run adcode features to see every id.");
    const which = Number(rest[1] ?? "1");
    const command = desktopCommandFor(record, Number.isInteger(which) && which >= 1 ? which : 1);
    if (command === null) {
      const routes = routesFor(record);
      return fail(ctx, "features", `${record.entry.title} has no screen to open in the app.`, routes[0] === undefined ? record.entry.how : `From here: ${routes[0].command}`, 1);
    }
    if (ctx.flags.json) {
      json(ctx, { command: "features", action: "open", feature: record.entry.id, desktopCommand: command, launch: `adcode app --run ${command}` });
      return 0;
    }
    printLines(["", `  ${ui.gradient(ui.glyphs.mark)}  ${ui.paint(`Opening ${record.entry.title} in ADCode`, "ink", { bold: true })}  ${ui.paint(command, "faint")}`, ""], ctx.stdout);
    return openInDesktop(ctx, command);
  }

  const showOne = first === "show" ? rest.join(" ") : null;
  const query = showOne ?? args.join(" ");
  if (showOne !== null || (query.length > 0 && findFeatures(query).length === 1)) {
    const record = findFeature(query);
    if (record === undefined) return fail(ctx, "features", `No feature matches "${query}".`, "Try other words, or run adcode features for the list.");
    const routes = routesFor(record);
    if (ctx.flags.json) {
      json(ctx, { command: "features", feature: { id: record.entry.id, title: record.entry.title, group: record.entry.group, plain: record.entry.plain, why: record.entry.why, how: record.entry.how, surface: record.surface, routes } });
      return 0;
    }
    const width = Math.min(ui.width - 4, 100);
    const lines = [
      ...commandHeader(ui, { title: record.entry.title, subtitle: record.entry.plain, note: `${record.entry.id} · ${record.entry.group}` }),
      ...ui.wrap(`When: ${record.entry.why}`, width).map((line) => `  ${ui.paint(line, "muted")}`),
      "",
      ...ui.wrap(`In the app: ${record.entry.how}`, width).map((line) => `  ${ui.paint(line, "muted")}`),
      "",
      ...sectionHeader(ui, "01", "FROM THE TERMINAL", width),
      ...(routes.length === 0 ? [`  ${ui.paint("adcode app opens the desktop editor.", "muted")}`] : routes.map((route) => `  ${ui.paint(route.command, route.kind === "cli" ? "accent" : route.kind === "setting" ? "info" : "muted")}  ${ui.paint(route.label, "faint")}`)),
      "",
    ];
    printLines(lines, ctx.stdout);
    return 0;
  }

  const records = findFeatures(query);
  if (ctx.flags.json) {
    json(ctx, {
      command: "features",
      query,
      count: records.length,
      features: records.map((record) => ({ id: record.entry.id, title: record.entry.title, group: record.entry.group, plain: record.entry.plain, routes: routesFor(record).map((route) => route.command) })),
    });
    return 0;
  }
  if (records.length === 0) return fail(ctx, "features", `No feature matches "${query}".`, "Try other words, or run adcode features for the list.", 1);
  const width = Math.min(ui.width - 4, 110);
  const lines = commandHeader(ui, {
    title: query.length > 0 ? `${records.length} features matching "${query}"` : `${records.length} ADCode features`,
    subtitle: "Every feature of the app, and how to reach it from here. adcode features <words> searches; adcode features show <id> gives every route.",
  });
  const groups = new Map<string, typeof records[number][]>();
  for (const record of records) groups.set(record.entry.group, [...(groups.get(record.entry.group) ?? []), record]);
  let index = 0;
  for (const [group, items] of groups) {
    index += 1;
    const title = GROUPS.find((one) => one.id === group)?.title ?? group.charAt(0).toUpperCase() + group.slice(1);
    lines.push(...sectionHeader(ui, String(index).padStart(2, "0"), title.toUpperCase(), width));
    for (const record of items) {
      const route = routesFor(record)[0];
      lines.push(`  ${ui.paint(ui.truncate(record.entry.title, 44).padEnd(44), "ink")}  ${ui.paint(ui.truncate(route?.command ?? "adcode app", Math.max(10, width - 48)), route?.kind === "cli" ? "accent" : "faint")}`);
    }
    lines.push("");
  }
  printLines(lines, ctx.stdout);
  return 0;
}

/* ── settings ───────────────────────────────────────────────────────────── */

function parseValue(setting: Setting, raw: string): boolean | string | null {
  if (setting.kind === "boolean") {
    if (["on", "true", "yes", "1"].includes(raw.toLowerCase())) return true;
    if (["off", "false", "no", "0"].includes(raw.toLowerCase())) return false;
    return null;
  }
  if (setting.kind === "enum") return setting.options.some((option) => option.value === raw) ? raw : null;
  return raw;
}

export async function runSettings(ctx: AppContext, args: readonly string[]): Promise<number> {
  const ui = ctx.ui;
  const store = createSettingsStore(desktopDataDir());
  const values = await store.load();
  const [action = "list", id = "", ...rest] = args;
  if (action === "get" || (action !== "list" && action !== "set" && getSetting(action) !== undefined)) {
    const key = action === "get" ? id : action;
    const setting = getSetting(key);
    if (setting === undefined) return fail(ctx, "settings", `There is no setting "${key}".`, "adcode settings lists them all.");
    if (ctx.flags.json) {
      json(ctx, { command: "settings", id: key, value: values[key], default: setting.default, kind: setting.kind, label: setting.label });
      return 0;
    }
    printLines([`${key} = ${describeSettingValue(key, values[key])}`], ctx.stdout);
    return 0;
  }
  if (action === "set") {
    const setting = getSetting(id);
    if (setting === undefined) return fail(ctx, "settings", `There is no setting "${id}".`, "adcode settings lists them all.");
    const raw = rest.join(" ").trim();
    const value = parseValue(setting, raw);
    if (value === null || !isValidSettingValue(setting, value)) {
      const allowed = setting.kind === "boolean" ? "on or off" : setting.kind === "enum" ? setting.options.map((option) => option.value).join(", ") : "text";
      return fail(ctx, "settings", `"${raw}" is not a value for ${setting.label}.`, `Use ${allowed}.`);
    }
    if (setting.id === "adcode.ai.fullAccess") {
      return fail(ctx, "settings", "Full access is never saved: it lasts one run of the app by design.", "Use --auto or /auto for this terminal session instead.");
    }
    await store.write(id, value);
    if (ctx.flags.json) {
      json(ctx, { command: "settings", id, value, saved: true });
      return 0;
    }
    printLines([
      "",
      `  ${ui.paint(ui.glyphs.check, "success", { bold: true })} ${ui.paint(setting.label, "ink", { bold: true })} ${ui.paint("→", "faint")} ${ui.paint(describeSettingValue(id, value), "accent")}`,
      `  ${ui.paint("ADCode reads it the next time it starts; a window that is open now keeps its current value until then.", "faint")}`,
      "",
    ], ctx.stdout);
    return 0;
  }
  const query = action === "list" ? id : action;
  const shown = SETTINGS_SCHEMA.filter((setting) => setting.available && (query.length === 0 || `${setting.id} ${setting.label} ${setting.description}`.toLowerCase().includes(query.toLowerCase())));
  if (ctx.flags.json) {
    json(ctx, { command: "settings", settings: shown.map((setting) => ({ id: setting.id, label: setting.label, group: setting.group, kind: setting.kind, value: values[setting.id], default: setting.default })) });
    return 0;
  }
  const width = Math.min(ui.width - 4, 110);
  const lines = commandHeader(ui, { title: "ADCode settings", subtitle: "The desktop app's settings, read and written in place. adcode settings set <id> <value> changes one." });
  let index = 0;
  for (const group of GROUPS) {
    const items = shown.filter((setting) => setting.group === group.id);
    if (items.length === 0) continue;
    index += 1;
    lines.push(...sectionHeader(ui, String(index).padStart(2, "0"), group.title.toUpperCase(), width));
    for (const setting of items) {
      const value = describeSettingValue(setting.id, values[setting.id]);
      const changed = values[setting.id] !== setting.default;
      lines.push(`  ${ui.paint(ui.truncate(setting.id, 46).padEnd(46), "muted")}  ${ui.paint(ui.truncate(value, 24), changed ? "accent" : "ink")}  ${ui.paint(ui.truncate(setting.label, Math.max(8, width - 76)), "faint")}`);
    }
    lines.push("");
  }
  printLines(lines, ctx.stdout);
  return 0;
}

export function featureCount(): number {
  return allFeatures().length;
}
