/**
 * A plugin's own page: everything its author said, what it will be able to do, every skill,
 * command, agent, hook and server it brings with its own description, and the buttons that
 * install, switch, approve, update and remove it.
 *
 * Built from `@adcode/community`'s decisions (`pluginAbilities`, `pluginStatus`) so the page
 * and the install model cannot disagree about what needs the person's OK. DOM only; the
 * Plugins page passes the data in and runs what the buttons ask for.
 */
import {
  ADDON_DATA, ADDON_SLOTS, PLUGIN_CATEGORIES, PLUGIN_HOOK_EVENTS, compareVersions, describeContributions, describeServer, pluginAbilities,
  type PluginManifest, type PluginSourceRef, type PluginStatusView, type PluginVerb,
} from "@adcode/community";
import { renderChatBlocksHtml } from "../ai/chatMarkdown.ts";
import { button, el } from "../dialogs/formDialog.ts";
import { createIcon, ICON } from "../workbench/icons.ts";
import type { InstalledPluginView } from "../../shared/community.ts";
import { chip, monogram } from "./communityShell.ts";

export interface PluginDetailSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly by: string;
  /** The newest version the source offers, or null when no source offers one. */
  readonly available: string | null;
  readonly source: PluginSourceRef;
  readonly homepage?: string;
  readonly license?: string;
  readonly keywords?: readonly string[];
  readonly stats?: readonly { readonly label: string; readonly value: string }[];
}

export interface PluginDetailInput {
  readonly summary: PluginDetailSummary;
  /** The full manifest, or null while it is being read (or when the source could not be read). */
  readonly manifest: PluginManifest | null;
  readonly installed: InstalledPluginView | null;
  readonly status: PluginStatusView;
  /** Why it cannot be installed or read from here, said plainly. */
  readonly problem: string | null;
  readonly loading: boolean;
}

export interface PluginDetailActions {
  back(): void;
  run(verb: PluginVerb, from: HTMLButtonElement): void;
  /** Extra buttons the page owns: Settings, Versions, Star, Report, Remix. */
  readonly extras?: readonly HTMLElement[];
  /** Hand an approved plugin's MCP servers to the Tools page. */
  addServers?(): void;
}

const VERB_LABEL: Readonly<Record<PluginVerb, string>> = {
  install: "Install", enable: "Turn on", disable: "Turn off", approve: "Review and allow…", revoke: "Stop hooks and servers",
  update: "Update", uninstall: "Uninstall",
};

const VERB_CLASS: Readonly<Record<PluginVerb, string>> = {
  install: "ad-btn ad-btn-primary", enable: "ad-btn ad-btn-primary", approve: "ad-btn ad-btn-primary", update: "ad-btn ad-btn-primary",
  disable: "ad-btn", revoke: "ad-btn", uninstall: "ad-btn ad-btn-tertiary",
};

const categoryLabel = (id: string): string => PLUGIN_CATEGORIES.find((one) => one.id === id)?.label ?? id;

function link(text: string, url: string): HTMLElement {
  const anchor = el("a", "plugin-detail-link", text);
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

/** Markdown in a box of its own, rendered by the chat's escaping renderer: nothing in it can become markup. */
function markdown(text: string, className: string): HTMLElement {
  const box = el("div", `plugin-markdown ${className}`);
  box.innerHTML = renderChatBlocksHtml(text);
  // The chat's code references are buttons that open files; a README's open nothing.
  for (const ref of box.querySelectorAll("button")) ref.replaceWith(el("code", "", ref.textContent ?? ""));
  return box;
}

function block(title: string, note: string, body: HTMLElement | readonly HTMLElement[]): HTMLElement {
  const wrap = el("section", "plugin-detail-block");
  wrap.append(el("h3", "plugin-detail-heading", title));
  if (note) wrap.append(el("p", "plugin-detail-note", note));
  wrap.append(...(Array.isArray(body) ? body : [body as HTMLElement]));
  return wrap;
}

/** One thing the plugin brings: its name, what it is, and the facts that matter. */
function item(name: string, about: string, facts: readonly string[] = [], code: string | null = null): HTMLElement {
  const row = el("li", "plugin-item");
  const head = el("div", "plugin-item-head");
  head.append(el("strong", "plugin-item-name", name));
  for (const fact of facts) head.append(chip(fact, "community-chip plugin-item-fact"));
  row.append(head);
  if (about) row.append(el("p", "plugin-item-about", about));
  if (code !== null) row.append(el("code", "plugin-item-code", code));
  return row;
}

function items(rows: readonly HTMLElement[]): HTMLElement {
  const listNode = el("ul", "plugin-items");
  listNode.append(...rows);
  return listNode;
}

/** "What it adds", one group per kind, each entry with its own explanation. */
function contents(manifest: PluginManifest): HTMLElement[] {
  const c = manifest.contributes;
  const groups: HTMLElement[] = [];
  const group = (title: string, note: string, rows: readonly HTMLElement[]): void => { if (rows.length > 0) groups.push(block(title, note, items(rows))); };
  group("Skills", "Instructions the assistant reads when a task matches them.", c.skills.map((skill) => item(skill.name, skill.description)));
  group("Chat commands", "Type / in the chat to use them. Words after the command are passed along.", c.slashCommands.map((command) =>
    item(`/${command.id}`, command.hint, [command.kind === "diff" ? "Sends your uncommitted changes" : "", command.overrides ? "Replaces the built-in one" : ""].filter(Boolean))));
  group("Agents", "Helpers the assistant can hand part of a task to. They run on your chat's model, under your tool rules.", (c.agents ?? []).map((agent) =>
    item(agent.name, agent.description, agent.tools.length > 0 ? [`Tools: ${agent.tools.join(", ")}`] : ["Every tool the chat has"])));
  group("AI actions", "In the command palette.", c.actions.map((action) =>
    item(action.title, action.description ?? "", [action.uses === "selection" ? "Uses your selection" : action.uses === "file" ? "Uses the open file" : "Uses nothing"])));
  group("Hooks", "Commands that run on your computer while the assistant works. They run only after you allow them.", (c.hooks ?? []).map((hook) => {
    const when = PLUGIN_HOOK_EVENTS.find((one) => one.id === hook.event)?.label ?? hook.event;
    return item(when[0]!.toUpperCase() + when.slice(1), hook.description, [hook.matcher === null ? "" : `For ${hook.matcher}`, hook.timeout === null ? "" : `Stops after ${hook.timeout} s`].filter(Boolean), hook.command);
  }));
  group("MCP servers", "Tools for the assistant from a program or a service. After you allow them, add them on the Tools page to connect.", (c.mcpServers ?? []).map((server) =>
    item(server.name, server.description, [server.transport === "stdio" ? "Runs on this computer" : "On the internet", ...Object.keys(server.env).map((key) => `Sets ${key}`)], describeServer(server).replace(/^[^:]+:\s*/, ""))));
  group("Macros", "Several ADCode commands in a row, from the command palette.", c.macros.map((macro) => item(macro.title, macro.description ?? "", [], macro.commands.join(" → "))));
  group("Add-ons", "Small panels that run sealed: no internet, no files, no account.", c.addons.map((addon) =>
    item(addon.title, addon.description ?? "", [`In ${ADDON_SLOTS.find((slot) => slot.id === addon.slot)?.label ?? addon.slot}`, ...addon.data.map((key) => `Sees ${ADDON_DATA.find((one) => one.id === key)?.label ?? key}`)])));
  if (c.theme !== null) group("Theme", "Recolours the workbench while the plugin is on.", [item(c.theme.name, "", Object.keys(c.theme.tokens).slice(0, 4))]);
  const settings = Object.entries(c.settings);
  group("Settings it changes", "Put back the way they were when you turn the plugin off.", settings.map(([id, value]) => item(id, "", [`Set to ${String(value)}`])));
  return groups;
}

/** "What this plugin will be able to do", the parts that run code first and marked as such. */
function abilities(manifest: PluginManifest, installed: InstalledPluginView | null): HTMLElement {
  const rows = pluginAbilities(manifest).map((ability) => {
    const row = el("li", "plugin-ability");
    row.dataset["needsOk"] = String(ability.needsOk);
    const head = el("div", "plugin-ability-head");
    head.append(createIcon(ability.needsOk ? ICON.shield : ICON.check), el("strong", "", ability.label));
    if (ability.needsOk) head.append(chip(installed?.approval === "approved" ? "Allowed" : "Needs your OK", "community-chip plugin-ability-ok"));
    row.append(head);
    if (ability.reason) row.append(el("p", "plugin-ability-reason", `The author says: ${ability.reason}`));
    if (ability.details.length > 0) {
      const details = el("ul", "plugin-ability-details");
      for (const line of ability.details.slice(0, 12)) details.append(el("li", "", line));
      if (ability.details.length > 12) details.append(el("li", "", `and ${ability.details.length - 12} more`));
      row.append(details);
    }
    return row;
  });
  const listNode = el("ul", "plugin-abilities");
  listNode.append(...rows);
  return block("What this plugin will be able to do", "Nothing runs when you install it. Hooks and MCP servers stay off until you allow them.", rows.length > 0 ? listNode : el("p", "plugin-detail-note", "Nothing that needs your OK: it adds only what is listed below."));
}

export function pluginDetailView(input: PluginDetailInput, actions: PluginDetailActions): HTMLElement {
  const { summary, manifest, installed, status } = input;
  const page = el("article", "plugin-detail");
  page.setAttribute("aria-label", `${summary.name} plugin`);

  const back = button("All plugins", "ad-btn ad-btn-tertiary plugin-detail-back", actions.back);
  const backIcon = createIcon(ICON.chevronRight);
  backIcon.classList.add("plugin-detail-back-icon");
  back.prepend(backIcon);

  /* ----- head ----- */
  const head = el("header", "plugin-detail-head");
  const names = el("div", "plugin-detail-names");
  const title = el("h2", "plugin-detail-title", summary.name);
  title.tabIndex = -1;
  const by = el("p", "plugin-detail-by");
  by.append(document.createTextNode(summary.by ? `by ${summary.by}` : "Author not given"), document.createTextNode(` · ${summary.source.label}`));
  names.append(title, by, el("p", "plugin-detail-summary", summary.description));
  const facts = el("div", "plugin-detail-facts");
  const installedVersion = installed?.manifest.version ?? null;
  facts.append(chip(status.label, `community-chip plugin-status plugin-status-${status.status}`));
  if (installedVersion !== null) facts.append(chip(`Installed ${installedVersion}`));
  if (summary.available !== null && (installedVersion === null || compareVersions(summary.available, installedVersion) !== 0)) facts.append(chip(`Available ${summary.available}`));
  if (installed?.pinned) facts.append(chip("Kept at this version"));
  const license = manifest?.license ?? summary.license ?? "";
  if (license) facts.append(chip(`Licence ${license}`));
  for (const stat of summary.stats ?? []) facts.append(chip(`${stat.value} ${stat.label}`));
  names.append(facts);
  head.append(monogram(summary.name), names);

  /* ----- buttons ----- */
  const bar = el("div", "plugin-detail-actions");
  for (const verb of status.verbs) {
    const control = button(verb === "update" && summary.available !== null ? `Update to ${summary.available}` : VERB_LABEL[verb], VERB_CLASS[verb], () => actions.run(verb, control));
    if (input.problem !== null && (verb === "install" || verb === "update")) control.disabled = true;
    bar.append(control);
  }
  if (installed?.approval === "approved" && (manifest?.contributes.mcpServers ?? []).length > 0 && installed.enabled && actions.addServers !== undefined) {
    bar.append(button("Add its servers in Tools", "ad-btn", actions.addServers));
  }
  bar.append(...(actions.extras ?? []));

  const linksRow = el("div", "plugin-detail-links");
  const homepage = manifest?.homepage ?? (summary.homepage || null);
  if (homepage) linksRow.append(link("Homepage", homepage));
  if (manifest?.repository) linksRow.append(link("Source code", manifest.repository));
  if (manifest?.author?.url && manifest.author.url !== homepage) linksRow.append(link(`About ${manifest.author.name}`, manifest.author.url));

  page.append(back, head, bar);
  if (linksRow.childElementCount > 0) page.append(linksRow);
  if (input.problem !== null) {
    const problem = el("p", "plugin-detail-problem", input.problem);
    problem.setAttribute("role", "note");
    page.append(problem);
  }
  if (installed?.approval === "waiting" && installed.enabled) {
    const waiting = el("p", "plugin-detail-waiting");
    waiting.append(createIcon(ICON.lock), document.createTextNode("Its skills, commands and agents work now. Its hooks and MCP servers stay off until you review and allow them."));
    page.append(waiting);
  }

  if (manifest === null) {
    page.append(el("p", "plugin-detail-note", input.loading ? "Reading what this plugin contains…" : "What this plugin contains is shown once it can be read."));
    if (summary.keywords !== undefined && summary.keywords.length > 0) page.append(block("Keywords", "", el("p", "plugin-detail-note", summary.keywords.join(", "))));
    return page;
  }

  /* ----- body ----- */
  const body = el("div", "plugin-detail-body");
  const main = el("div", "plugin-detail-main");
  const side = el("aside", "plugin-detail-side");

  if (manifest.longDescription) main.append(block("About", "", markdown(manifest.longDescription, "plugin-about")));
  if ((manifest.screenshots ?? []).length > 0) {
    const strip = el("div", "plugin-shots");
    for (const shot of manifest.screenshots ?? []) {
      const figure = el("figure", "plugin-shot");
      const image = el("img", "");
      image.src = shot.url;
      image.alt = shot.caption || `${manifest.name} screenshot`;
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      figure.append(image);
      if (shot.caption) figure.append(el("figcaption", "", shot.caption));
      strip.append(figure);
    }
    main.append(block("Screenshots", "", strip));
  }
  main.append(abilities(manifest, installed));
  const groups = contents(manifest);
  main.append(block("What it adds", describeContributions(manifest.contributes), groups));
  const notes = manifest.compatibility?.notes ?? [];
  if (manifest.compatibility?.from === "claude-code") {
    const listNode = el("ul", "plugin-compat-notes");
    for (const note of notes) listNode.append(el("li", "", note));
    main.append(block("From Claude Code", `A Claude Code plugin${manifest.compatibility.marketplace ? ` from the ${manifest.compatibility.marketplace} marketplace` : ""}, read as an ADCode plugin.`,
      notes.length > 0 ? listNode : el("p", "plugin-detail-note", "Everything it brings works in ADCode.")));
  }
  if (manifest.readme) main.append(block("Read me", "", markdown(manifest.readme, "plugin-readme")));

  const sideFacts = el("dl", "plugin-side-facts");
  const fact = (label: string, value: string | HTMLElement): void => {
    sideFacts.append(el("dt", "", label));
    const cell = el("dd", "");
    cell.append(value);
    sideFacts.append(cell);
  };
  fact("Version", installedVersion !== null && summary.available !== null && installedVersion !== summary.available ? `${installedVersion} installed, ${summary.available} available` : installedVersion ?? summary.available ?? manifest.version);
  if (manifest.author) fact("Author", manifest.author.email ? `${manifest.author.name} (${manifest.author.email})` : manifest.author.name);
  fact("Categories", [manifest.category, ...(manifest.categories ?? [])].map(categoryLabel).join(", "));
  const words = [...new Set([...manifest.tags, ...(manifest.keywords ?? [])])];
  if (words.length > 0) fact("Keywords", words.join(", "));
  if (manifest.license) fact("Licence", manifest.license);
  fact("Id", manifest.id);
  side.append(block("Details", "", sideFacts));

  body.append(main, side);
  page.append(body);
  return page;
}
