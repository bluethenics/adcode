/**
 * Installing, enabling and approving a plugin: the decisions, apart from the disk.
 *
 * Three facts make up an installed plugin's state - is it installed, is it on, and which
 * exact set of hooks and MCP servers the person has said yes to. From those:
 *
 * - Installing runs nothing. Skills, agents, commands, actions and add-ons are words or
 *   sealed panels and work as soon as the plugin is on. Hooks and MCP servers are code that
 *   runs on the computer, so they wait for the person's OK, and the plugin says so.
 * - The OK covers one fingerprint of those parts. An update that changes a hook command or
 *   a server's arguments changes the fingerprint and asks again; an update that only edits
 *   the README keeps the OK.
 * - Turning the plugin off stops everything it adds; turning it on again needs no new OK
 *   unless its code changed.
 *
 * Pure: the desktop app keeps the state in the plugin's folder and calls these.
 */
import {
  PLUGIN_HOOK_EVENTS, PLUGIN_PERMISSIONS, compareVersions, pluginPermissionsUsed,
  type PluginHook, type PluginManifest, type PluginMcpServer, type PluginPermission,
} from "./plugin.ts";

/** A stable fingerprint of the parts that run code; "" when there are none. */
export function riskFingerprint(manifest: Pick<PluginManifest, "contributes">): string {
  const hooks = manifest.contributes.hooks ?? [];
  const servers = manifest.contributes.mcpServers ?? [];
  if (hooks.length === 0 && servers.length === 0) return "";
  return JSON.stringify({
    hooks: hooks.map((hook) => [hook.event, hook.matcher, hook.command, hook.timeout]),
    servers: servers.map((server) => [server.name, server.transport, server.command, server.args, Object.entries(server.env).sort(), server.url]),
  });
}

export interface PluginInstallState {
  readonly enabled: boolean;
  /** The fingerprint the person approved, or null when nothing has been approved. */
  readonly approved: string | null;
}

/** True while the plugin has hooks or servers the person has not said yes to in this form. */
export function needsApproval(manifest: Pick<PluginManifest, "contributes">, state: Pick<PluginInstallState, "approved">): boolean {
  const fingerprint = riskFingerprint(manifest);
  return fingerprint !== "" && state.approved !== fingerprint;
}

/** What is actually in force: the words-only parts when on, the code parts only when on and approved. */
export function activeParts(manifest: Pick<PluginManifest, "contributes">, state: PluginInstallState): { readonly safe: boolean; readonly code: boolean } {
  return { safe: state.enabled, code: state.enabled && riskFingerprint(manifest) !== "" && !needsApproval(manifest, state) };
}

/** The state a fresh install starts in: on, with nothing that runs code approved. */
export const freshInstallState = (): PluginInstallState => ({ enabled: true, approved: null });

/** The state after an update: the OK survives only when the code parts are exactly the same. */
export function stateAfterUpdate(previous: PluginInstallState | null, next: Pick<PluginManifest, "contributes">): PluginInstallState {
  if (previous === null) return freshInstallState();
  const fingerprint = riskFingerprint(next);
  return { enabled: previous.enabled, approved: fingerprint !== "" && previous.approved === fingerprint ? fingerprint : null };
}

/** The state after the person says yes to the code parts shown to them. */
export function approve(manifest: Pick<PluginManifest, "contributes">, state: PluginInstallState): PluginInstallState {
  const fingerprint = riskFingerprint(manifest);
  return { enabled: true, approved: fingerprint === "" ? null : fingerprint };
}

/** The state after the person takes the OK back: the plugin stays on, its code parts stop. */
export const revoke = (state: PluginInstallState): PluginInstallState => ({ ...state, approved: null });

export type PluginStatus = "available" | "installed" | "off" | "needs-approval" | "update";
export type PluginVerb = "install" | "enable" | "disable" | "approve" | "revoke" | "update" | "uninstall";

export interface PluginStatusView {
  readonly status: PluginStatus;
  /** A short label for a card: "Installed", "Update to 1.2.0". */
  readonly label: string;
  /** What the detail page offers, the main one first. */
  readonly verbs: readonly PluginVerb[];
}

/**
 * Where a plugin stands and what can be done with it. `installed` is null when it is not
 * installed; `available` is the newest version a source offers, or null when none does
 * (a plugin tried from the Studio, or a source that is offline).
 */
export function pluginStatus(
  installed: { readonly manifest: Pick<PluginManifest, "contributes" | "version">; readonly state: PluginInstallState; readonly pinned?: boolean } | null,
  available: string | null,
): PluginStatusView {
  if (installed === null) return { status: "available", label: "Not installed", verbs: available === null ? [] : ["install"] };
  const { manifest, state } = installed;
  const newer = available !== null && installed.pinned !== true && compareVersions(available, manifest.version) > 0;
  const hasCode = riskFingerprint(manifest) !== "";
  const tail: PluginVerb[] = [...(hasCode && state.approved !== null && !needsApproval(manifest, state) ? ["revoke" as const] : []), "uninstall"];
  if (newer) return { status: "update", label: `Update to ${available}`, verbs: ["update", state.enabled ? "disable" : "enable", ...tail] };
  if (!state.enabled) return { status: "off", label: "Installed, off", verbs: ["enable", ...tail] };
  if (needsApproval(manifest, state)) return { status: "needs-approval", label: "Waiting for your OK", verbs: ["approve", "disable", ...tail] };
  return { status: "installed", label: "Installed", verbs: ["disable", ...tail] };
}

/* ---------- what this plugin will be able to do ---------- */

export interface PluginAbility {
  readonly id: PluginPermission;
  readonly label: string;
  /** Code that runs on the computer: off until the person says yes. */
  readonly needsOk: boolean;
  /** The author's reason, or "" when they gave none. */
  readonly reason: string;
  /** Concrete lines: each command, each server, each setting. */
  readonly details: readonly string[];
}

const hookEventLabel = (event: PluginHook["event"]): string => PLUGIN_HOOK_EVENTS.find((one) => one.id === event)?.label ?? event;

/** One line for a hook, exactly as it would run. */
export function describeHook(hook: PluginHook): string {
  const when = hook.matcher === null ? hookEventLabel(hook.event) : `${hookEventLabel(hook.event)} (${hook.matcher})`;
  return `${when[0]!.toUpperCase()}${when.slice(1)}: ${hook.command}`;
}

/** One line for an MCP server, with what it starts or where it connects. */
export function describeServer(server: PluginMcpServer): string {
  if (server.transport === "stdio") return `${server.name}: starts ${[server.command ?? "", ...server.args].join(" ").trim()}`;
  return `${server.name}: connects to ${server.url ?? "(no address)"}`;
}

/** "What this plugin will be able to do", most serious first. */
export function pluginAbilities(manifest: PluginManifest): PluginAbility[] {
  const c = manifest.contributes;
  const used = pluginPermissionsUsed(c);
  const details: Record<PluginPermission, string[]> = {
    "run-commands": (c.hooks ?? []).map(describeHook),
    "start-programs": (c.mcpServers ?? []).filter((server) => server.transport === "stdio").map(describeServer),
    "network": (c.mcpServers ?? []).filter((server) => server.transport !== "stdio").map(describeServer),
    "guide-assistant": [
      ...c.skills.map((skill) => `Skill ${skill.name}`),
      ...(c.agents ?? []).map((agent) => `Agent ${agent.name}`),
      ...c.slashCommands.map((command) => `/${command.id}${command.overrides ? " (replaces the built-in one)" : ""}`),
      ...c.actions.map((action) => `Action "${action.title}"`),
    ],
    "run-app-commands": [...new Set([...c.macros.flatMap((macro) => macro.commands), ...c.addons.flatMap((addon) => addon.commands)])],
    "see-data": [...new Set(c.addons.flatMap((addon) => addon.data))],
    "change-settings": Object.entries(c.settings).map(([id, value]) => `${id} → ${String(value)}`),
    "change-look": c.theme === null ? [] : [`Theme "${c.theme.name}"`],
  };
  return PLUGIN_PERMISSIONS.filter((one) => used.includes(one.id)).map((one) => ({
    id: one.id, label: one.label, needsOk: one.needsOk, reason: manifest.permissions?.[one.id] ?? "", details: details[one.id],
  })).sort((a, b) => Number(b.needsOk) - Number(a.needsOk));
}

/** The words of the OK dialog's list: every hook and server, exactly as it would run. */
export function approvalLines(manifest: PluginManifest): string[] {
  return [...(manifest.contributes.hooks ?? []).map(describeHook), ...(manifest.contributes.mcpServers ?? []).map(describeServer)];
}

/* ---------- browsing every source at once ---------- */

export type PluginSourceKind = "adcode" | "community" | "marketplace" | "local";

export interface PluginSourceRef {
  readonly kind: PluginSourceKind;
  /** "adcode", "community", a marketplace's name, or "local". */
  readonly id: string;
  readonly label: string;
}

/** One plugin as a source offers it, before anything is known about what is installed. */
export interface PluginOffer {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly by: string;
  readonly version: string | null;
  readonly categories: readonly string[];
  readonly keywords: readonly string[];
  /** "2 skills · 1 agent", or "" when the source does not say. */
  readonly contributes: string;
  readonly source: PluginSourceRef;
  /** Whether ADCode can install it from here (a marketplace entry in another git host may not be). */
  readonly installable: boolean;
  readonly installs?: number;
  readonly stars?: number;
  readonly featured?: boolean;
}

export interface InstalledEntry {
  readonly manifest: PluginManifest;
  readonly state: PluginInstallState;
  readonly pinned?: boolean;
  readonly source: PluginSourceRef;
}

export interface BrowseEntry {
  /** `<source>:<id>`, unique across sources. */
  readonly key: string;
  readonly offer: PluginOffer | null;
  readonly installed: InstalledEntry | null;
  readonly status: PluginStatusView;
  readonly name: string;
  readonly description: string;
  readonly categories: readonly string[];
  readonly source: PluginSourceRef;
}

const offerFromInstalled = (one: InstalledEntry): PluginOffer => ({
  id: one.manifest.id,
  name: one.manifest.name,
  description: one.manifest.description,
  by: one.manifest.author?.name ?? (one.source.kind === "adcode" ? "ADCode" : ""),
  version: null,
  categories: [one.manifest.category, ...(one.manifest.categories ?? [])],
  keywords: [...one.manifest.tags, ...(one.manifest.keywords ?? [])],
  contributes: "",
  source: one.source,
  installable: false,
});

/**
 * Every offer and every installed plugin as one list. An installed plugin is matched to the
 * offer it came from (same source, same id), so the card shows "Update to 1.3.0" on the
 * right entry; an installed plugin no source offers any more still appears, installed.
 */
export function browseEntries(offers: readonly PluginOffer[], installed: readonly InstalledEntry[]): BrowseEntry[] {
  const keyOf = (source: PluginSourceRef, id: string): string => `${source.kind}:${source.kind === "marketplace" ? `${source.id}:` : ""}${id}`;
  const mine = new Map(installed.map((one) => [keyOf(one.source, one.manifest.id), one] as const));
  const seen = new Set<string>();
  const entries: BrowseEntry[] = [];
  for (const offer of offers) {
    const key = keyOf(offer.source, offer.id);
    if (seen.has(key)) continue;
    seen.add(key);
    const own = mine.get(key) ?? null;
    entries.push({
      key, offer, installed: own,
      status: pluginStatus(own, offer.installable ? offer.version : null),
      name: offer.name, description: offer.description, categories: offer.categories, source: offer.source,
    });
  }
  for (const [key, one] of mine) {
    if (seen.has(key)) continue;
    const offer = offerFromInstalled(one);
    entries.push({ key, offer: null, installed: one, status: pluginStatus(one, null), name: offer.name, description: offer.description, categories: offer.categories, source: one.source });
  }
  return entries;
}

export type BrowseShow = "all" | "installed" | "available" | "updates";

export interface BrowseFilter {
  readonly query?: string;
  readonly category?: string | null;
  /** A source id ("adcode", "community", a marketplace name, "local"), or null for every source. */
  readonly source?: string | null;
  readonly show?: BrowseShow;
}

/** Search, category, source and installed-or-not, in that order of narrowing. Best matches first. */
export function filterEntries(entries: readonly BrowseEntry[], filter: BrowseFilter): BrowseEntry[] {
  const words = (filter.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const show = filter.show ?? "all";
  const scored: { entry: BrowseEntry; score: number; index: number }[] = [];
  entries.forEach((entry, index) => {
    if (filter.category != null && !entry.categories.includes(filter.category)) return;
    if (filter.source != null && entry.source.id !== filter.source) return;
    if (show === "installed" && entry.installed === null) return;
    if (show === "available" && entry.installed !== null) return;
    if (show === "updates" && entry.status.status !== "update") return;
    let score = 0;
    if (words.length > 0) {
      const name = entry.name.toLowerCase();
      const rest = `${entry.description} ${(entry.offer?.keywords ?? entry.installed?.manifest.keywords ?? []).join(" ")} ${entry.offer?.by ?? ""} ${entry.installed?.manifest.id ?? entry.offer?.id ?? ""}`.toLowerCase();
      for (const word of words) {
        if (name.includes(word)) score += name.startsWith(word) ? 3 : 2;
        else if (rest.includes(word)) score += 1;
        else return;
      }
    }
    scored.push({ entry, score, index });
  });
  return scored.sort((a, b) => b.score - a.score || a.index - b.index).map((one) => one.entry);
}

/** The sources present in a list, in the order they first appear, for the source picker. */
export function browseSources(entries: readonly BrowseEntry[]): PluginSourceRef[] {
  const found = new Map<string, PluginSourceRef>();
  for (const entry of entries) if (!found.has(entry.source.id)) found.set(entry.source.id, entry.source);
  return [...found.values()];
}
