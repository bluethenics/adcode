/**
 * The Plugins page: plugins made by ADCode, the public directory, Claude Code marketplaces,
 * what you installed, the Studio, and your own plugins.
 *
 * - Discover - one list across every source (ADCode's, the community directory, each Claude
 *   Code marketplace added, folders installed from this computer), with search, categories,
 *   a source picker and installed-or-available. Every plugin opens its own page: what its
 *   author says, what it will be able to do, every skill, command, agent, hook and server it
 *   brings with its own description, and install / on / off / allow / update / uninstall.
 * - Installed - on/off, updates, uninstall. Turning one off puts back what it changed.
 *   Hooks and MCP servers never run on install: they wait for the person's OK on the page.
 * - Studio - write a plugin from a template, from any built-in feature, or by asking the
 *   assistant. Try it here, then publish. Selling plugins is coming soon; the waitlist is open.
 * - Your plugins - your level and badges, what you published, and what happened to it.
 */
import {
  PLUGIN_CATEGORIES, approvalLines, blankManifest, browseEntries, browseSources, checkPluginManifest, compactCount, describeContributions,
  draftFromPlugin, filterEntries, formatManifest, nextVersion, pluginAbilities, riskFingerprint, timeAgo,
  type BrowseEntry, type BrowseShow, type CommunityMe, type InstalledEntry, type ListingSort, type PluginListing, type PluginManifest,
  type PluginOffer, type PluginSourceRef, type PluginVerb, type RemixableFeature,
} from "@adcode/community";
import type { InstalledPluginView, MarketplacePluginView, MarketplaceView, PluginDetail } from "../../shared/community.ts";
import { pluginDetailView } from "./pluginDetailView.ts";
import { askThemed } from "../dialogs/confirmDialog.ts";
import { communityMe } from "./communityMe.ts";
import { button, el, field } from "../dialogs/formDialog.ts";
import { markFor } from "../motionFlip.ts";
import { createIcon, ICON } from "../workbench/icons.ts";
import { createComposioAppsView } from "./composioAppsView.ts";
import { CONTRIBUTION_LABELS, addContribution, aiBuildPrompt, featureDraftText, installSummary, type ContributionKind } from "./communityModel.ts";
import {
  activityFor, activityList, chip, createHubShell, detailDialog, door, errorText, installedMark, list, monogram, plural, profileCard,
  progressBar, reportDialog, section, signedOutBox, starButton, stat, swapIn, watchProgress,
} from "./communityShell.ts";

export type PluginsTab = "discover" | "apps" | "installed" | "studio" | "mine";

export interface PluginsPageDeps {
  readonly askAssistant: (prompt: string) => void;
  /** Open the Tools page, where a connector's own tools are switched on and off. */
  readonly openTools: () => void;
  readonly features: () => readonly RemixableFeature[];
  readonly builtInSlash: () => readonly string[];
  readonly signIn: () => void;
  readonly onUnread: (count: number) => void;
  /** A product event for the "Help improve ADCode" counts: a fixed name, never content. */
  readonly track: (event: string) => void;
}

export interface PluginsPage {
  readonly element: HTMLElement;
  shown(): void;
  hidden(): void;
  showTab(tab: PluginsTab): void;
  openStudio(text?: string): void;
  remixFeature(featureId: string): void;
  /** Discover, filtered to add-ons. */
  showAddons(): void;
  focusRemixPicker(): void;
  /** Discover, scrolled to the Claude Code marketplaces with the box to add one focused. */
  showMarketplaces(): void;
  /** Pick a plugin folder (ADCode's or Claude Code's) and install it. */
  installFolder(): Promise<void>;
  showMonetize(): void;
  poll(): Promise<void>;
}

const SORTS: readonly { readonly id: ListingSort; readonly label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "new", label: "New" },
  { id: "top", label: "Most used" },
];

const STUDIO_DRAFT = "adcode.community.studioDraft";

export function createPluginsPage(deps: PluginsPageDeps): PluginsPage {
  let installed: readonly InstalledPluginView[] = [];
  let starters: readonly PluginManifest[] = [];
  let me: CommunityMe | null = null;
  let sort: ListingSort = "trending";
  let category: string | null = null;
  let marketplaces: readonly MarketplaceView[] = [];
  let listings: readonly PluginListing[] | null = null;
  let show: BrowseShow = "all";
  let sourceFilter: string | null = null;
  /** The plugin page open in a tab, by its browse key, or null for the tab's own content. */
  let detail: { readonly key: string; readonly tab: PluginsTab } | null = null;

  /** A tab draws its plugin page while one is open there, and its own content otherwise. */
  const renderTab = (tab: PluginsTab): Promise<void> | void => {
    if (detail !== null && detail.tab === tab) return renderDetail();
    detail = null;
    return tab === "discover" ? renderDiscover() : tab === "apps" ? renderApps() : tab === "installed" ? renderInstalled() : tab === "studio" ? renderStudio() : renderMine();
  };

  const shell = createHubShell<PluginsTab>({
    name: "plugins",
    title: "Plugins",
    summary: "Add skills, chat commands, agents, hooks, MCP servers, themes and add-ons - ADCode's own, the community's, or Claude Code's",
    searchLabel: "Search plugins",
    tabs: [
      { id: "discover", label: "Discover" },
      { id: "apps", label: "Apps" },
      { id: "installed", label: "Installed" },
      { id: "studio", label: "Studio" },
      { id: "mine", label: "Your plugins" },
    ],
    render: (tab) => renderTab(tab),
  });
  const { say, attempt } = shell;
  const apps = createComposioAppsView({ query: () => shell.search.value, askAssistant: deps.askAssistant, say, openTools: deps.openTools });

  function renderApps(): Promise<void> {
    return apps.render(shell.panel("apps"));
  }

  async function refreshInstalled(): Promise<void> {
    installed = await attempt(() => window.adcode.community.installed(), "Could not read installed plugins.") ?? installed;
    shell.setBadge("installed", installed.filter((one) => one.update !== null).length);
  }

  /* ---------- sources, offers and cards ---------- */

  const ADCODE_SOURCE: PluginSourceRef = { kind: "adcode", id: "adcode", label: "Made by ADCode" };
  const COMMUNITY_SOURCE: PluginSourceRef = { kind: "community", id: "community", label: "Community directory" };
  const LOCAL_SOURCE: PluginSourceRef = { kind: "local", id: "local", label: "On this computer" };
  const marketSource = (name: string): PluginSourceRef => ({ kind: "marketplace", id: name, label: `${name} marketplace` });
  /** The same key `browseEntries` gives a plugin from this source. */
  const entryKey = (source: PluginSourceRef, id: string): string => `${source.kind}:${source.kind === "marketplace" ? `${source.id}:` : ""}${id}`;

  function sourceOf(view: InstalledPluginView): PluginSourceRef {
    if (view.source === "starter") return ADCODE_SOURCE;
    if (view.source === "directory") return COMMUNITY_SOURCE;
    if (view.source === "marketplace" && view.marketplace !== null) return marketSource(view.marketplace);
    return LOCAL_SOURCE;
  }

  /** Installed plugins in the install model's terms. The approved fingerprint is the manifest's own when the main process says it is approved. */
  const installedEntries = (): InstalledEntry[] => installed.map((view) => ({
    manifest: view.manifest,
    state: { enabled: view.enabled, approved: view.approval === "approved" ? riskFingerprint(view.manifest) : null },
    pinned: view.pinned,
    source: sourceOf(view),
  }));

  const starterOffer = (manifest: PluginManifest): PluginOffer => ({
    id: manifest.id, name: manifest.name, description: manifest.description, by: manifest.author?.name ?? "ADCode", version: manifest.version,
    categories: [manifest.category, ...(manifest.categories ?? [])], keywords: [...manifest.tags, ...(manifest.keywords ?? [])],
    contributes: describeContributions(manifest.contributes), source: ADCODE_SOURCE, installable: true,
  });

  const listingOffer = (listing: PluginListing): PluginOffer => ({
    id: listing.id, name: listing.name, description: listing.description, by: listing.ownerName, version: listing.version,
    categories: [listing.category], keywords: listing.tags, contributes: listing.contributes, source: COMMUNITY_SOURCE, installable: true,
    installs: listing.installs, stars: listing.stars, featured: listing.featured,
  });

  /** A marketplace's own category words, as the nearest ADCode category. */
  const marketCategory = (word: string): string => {
    const lower = word.toLowerCase();
    return PLUGIN_CATEGORIES.find((one) => one.id === lower || one.label.toLowerCase() === lower)?.id
      ?? (/learn|educat/.test(lower) ? "learning" : /theme|design|style/.test(lower) ? "themes" : /skill/.test(lower) ? "skills" : "workflow");
  };

  const marketOffers = (market: MarketplaceView): PluginOffer[] => market.plugins.map((plugin) => ({
    id: plugin.id, name: plugin.displayName || plugin.name, description: plugin.description || "No description given.", by: plugin.author || market.owner,
    version: /(\d{1,5})\.(\d{1,5})\.(\d{1,5})/.exec(plugin.version)?.slice(1).map(Number).join(".") ?? null,
    categories: [marketCategory(plugin.category)], keywords: plugin.keywords, contributes: "", source: marketSource(market.name),
    installable: plugin.problem === null,
  }));

  const marketPlugin = (entry: BrowseEntry): MarketplacePluginView | null =>
    entry.source.kind !== "marketplace" ? null : marketplaces.find((one) => one.name === entry.source.id)?.plugins.find((plugin) => plugin.id === (entry.offer?.id ?? entry.installed?.manifest.id)) ?? null;

  function currentEntries(): BrowseEntry[] {
    return browseEntries([
      ...starters.map(starterOffer),
      ...(listings ?? []).map(listingOffer),
      ...marketplaces.flatMap(marketOffers),
    ], installedEntries());
  }

  const entryFor = (key: string): BrowseEntry | null => currentEntries().find((entry) => entry.key === key) ?? null;
  const viewFor = (entry: BrowseEntry): InstalledPluginView | null => (entry.installed === null ? null : installed.find((one) => one.manifest.id === entry.installed!.manifest.id) ?? null);

  /**
   * A click anywhere on a plugin's card or row opens its details, as the name does, except on
   * the card's own controls (Install, Update, the on switch). Keyboard users keep the name
   * button, so the card itself takes no tab stop.
   */
  function opensDetail(element: HTMLElement, key: string): void {
    element.classList.add("community-opens-detail");
    element.addEventListener("click", (event) => {
      const target = event.target as Element | null;
      if (target?.closest("button, a, input, label, select, textarea, [role='switch']") !== null) return;
      if ((window.getSelection()?.toString() ?? "").length > 0) return;
      openDetail(key);
    });
  }

  function entryCard(entry: BrowseEntry): HTMLElement {
    const card = el("article", "community-card community-plugin-card");
    opensDetail(card, entry.key);
    card.dataset["source"] = entry.source.kind;
    const top = el("div", "community-card-top");
    const names = el("div", "community-card-names");
    const by = entry.offer?.by ?? entry.installed?.manifest.author?.name ?? "";
    names.append(button(entry.name, "community-card-title", () => openDetail(entry.key)), el("span", "community-card-by", `${by ? `by ${by} · ` : ""}${entry.source.label}`));
    top.append(monogram(entry.name), names);
    if (entry.offer?.featured) top.append(chip("Featured", "community-chip community-chip-featured"));
    else if (entry.installed?.manifest.compatibility?.from === "claude-code" || entry.source.kind === "marketplace") top.append(chip("Claude Code"));
    card.append(top, el("p", "community-card-text", entry.description));
    if (entry.offer?.installs !== undefined) {
      const meta = el("div", "community-card-meta");
      meta.append(stat(entry.offer.installs === 1 ? "install" : "installs", compactCount(entry.offer.installs)), stat(entry.offer.stars === 1 ? "star" : "stars", compactCount(entry.offer.stars ?? 0)));
      card.append(meta);
    }
    const foot = el("div", "community-card-foot");
    const contributes = entry.installed !== null ? describeContributions(entry.installed.manifest.contributes) : entry.offer?.contributes ?? "";
    foot.append(el("span", "community-card-contributes", contributes || "Open it to see what it adds"), entryControl(entry));
    card.append(foot);
    return card;
  }

  function entryControl(entry: BrowseEntry): HTMLElement {
    if (entry.installed !== null) return installedMark(entry.status.label, false);
    if (!entry.status.verbs.includes("install")) return button("Details", "ad-btn", () => openDetail(entry.key));
    const control = button("Install", "ad-btn ad-btn-primary community-install", () => void installEntry(entry, control));
    return control;
  }

  async function installEntry(entry: BrowseEntry, from?: HTMLButtonElement): Promise<boolean> {
    const id = entry.offer?.id ?? entry.installed?.manifest.id ?? "";
    if (entry.source.kind === "adcode") return install(id, entry.name, true, from);
    if (entry.source.kind === "community") return install(id, entry.name, false, from);
    if (entry.source.kind === "marketplace") return installFromMarket(entry, from);
    say("A plugin from a folder updates when you install the folder again: Install from a folder…");
    return false;
  }

  async function installFromMarket(entry: BrowseEntry, from?: HTMLButtonElement): Promise<boolean> {
    const plugin = marketPlugin(entry);
    if (plugin === null) { say("That marketplace no longer lists this plugin. Refresh it from Marketplaces", "error"); return false; }
    const updating = entry.installed !== null;
    const ok = await askThemed({
      title: `${updating ? "Update" : "Install"} ${entry.name}?`,
      body: `ADCode downloads it from the ${entry.source.id} marketplace and reads it as an ADCode plugin.\n\nNothing runs when it is installed. Its skills, commands and agents work once it is on; hooks and MCP servers stay off until you review and allow them.${updating ? "\n\nIf an update changes any hook or server, ADCode asks you again." : ""}`,
      confirmLabel: updating ? "Update" : "Install",
    });
    if (!ok) return false;
    const bar = progressBar("Downloading");
    if (from !== undefined && from.isConnected) swapIn(from, bar.element);
    const stop = watchProgress(`install:${entry.source.id}:${plugin.name}`, bar.update);
    const result = await attempt(() => window.adcode.community.installFromMarketplace(entry.source.id, plugin.name), "That plugin could not be installed.");
    stop();
    if (result === null) { if (bar.element.isConnected && from !== undefined) bar.element.replaceWith(from); return false; }
    if (bar.element.isConnected) await bar.complete();
    installed = result;
    deps.track(updating ? "plugin_marketplace_updated" : "plugin_marketplace_installed");
    const mine = result.find((one) => one.manifest.id === plugin.id);
    say(mine?.approval === "waiting" ? `${entry.name} installed. Its hooks and servers wait for your OK on its page` : `${entry.name} installed`);
    shell.rerender();
    return true;
  }

  /* ---------- Discover ---------- */

  const SHOWS: readonly { readonly id: BrowseShow; readonly label: string }[] = [
    { id: "all", label: "Installed and available" },
    { id: "installed", label: "Installed" },
    { id: "available", label: "Not installed" },
    { id: "updates", label: "Updates" },
  ];

  async function loadSources(): Promise<void> {
    await refreshInstalled();
    if (starters.length === 0) starters = await attempt(() => window.adcode.community.starters(), "Could not read ADCode's plugins.") ?? [];
    marketplaces = await window.adcode.community.marketplaces().then((value) => value, () => marketplaces);
    listings = await window.adcode.community.plugins(sort, shell.search.value.trim(), category).then((value) => value, () => null);
  }

  async function renderDiscover(): Promise<void> {
    const panel = shell.panel("discover");
    shell.loading(panel);
    await loadSources();
    const query = shell.search.value.trim();
    const entries = currentEntries();
    const shown = filterEntries(entries, { query, category, source: sourceFilter, show });

    const doors = el("div", "community-doors");
    doors.append(
      door(ICON.edit, "Build a plugin", "Describe it and the assistant writes it, or start from a template", () => shell.showTab("studio")),
      door(ICON.tool, "Customize a built-in feature", "Make your own version of anything ADCode does, then share it", () => focusRemixPicker()),
      door(ICON.plug, "Connect your apps", "Gmail, Supabase, Cloudflare, GitHub, Slack and more, with one sign-in", () => shell.showTab("apps")),
      door(ICON.globe, "Add a Claude Code marketplace", "Browse and install Claude Code plugins: skills, commands, agents, hooks and MCP servers", () => focusMarketplaceInput()),
    );

    const bar = el("div", "community-bar");
    const categories = el("div", "community-categories");
    categories.setAttribute("role", "group");
    categories.setAttribute("aria-label", "Category");
    for (const option of [{ id: null, label: "All" }, ...PLUGIN_CATEGORIES]) {
      const control = button(option.label, "community-category", () => { category = option.id; void renderDiscover(); });
      control.setAttribute("aria-pressed", String(category === option.id));
      categories.append(control);
    }
    const filters = el("div", "community-filters");
    const sourceSelect = el("select", "ad-select community-source");
    sourceSelect.setAttribute("aria-label", "Where plugins come from");
    sourceSelect.append(new Option("Every source", "", false, sourceFilter === null));
    const sources = new Map(browseSources(entries).map((one) => [one.id, one] as const));
    for (const market of marketplaces) if (!sources.has(market.name)) sources.set(market.name, marketSource(market.name));
    for (const one of sources.values()) sourceSelect.append(new Option(one.label, one.id, false, one.id === sourceFilter));
    sourceSelect.addEventListener("change", () => { sourceFilter = sourceSelect.value || null; void renderDiscover(); });
    const showSelect = el("select", "ad-select community-show");
    showSelect.setAttribute("aria-label", "Installed or available");
    for (const option of SHOWS) showSelect.append(new Option(option.label, option.id, false, option.id === show));
    showSelect.addEventListener("change", () => { show = showSelect.value as BrowseShow; void renderDiscover(); });
    const sortSelect = el("select", "ad-select community-sort");
    sortSelect.setAttribute("aria-label", "Sort community plugins");
    for (const option of SORTS) sortSelect.append(new Option(option.label, option.id, false, option.id === sort));
    sortSelect.addEventListener("change", () => { sort = sortSelect.value as ListingSort; void renderDiscover(); });
    filters.append(sourceSelect, showSelect, sortSelect);
    bar.append(categories, filters);

    const narrowed = query !== "" || category !== null || sourceFilter !== null || show !== "all";
    const note = `${plural(shown.length, "plugin")}${narrowed ? " match" : ` from ${plural(sources.size, "source")}`}. Open one to see everything it adds and what it will be able to do`;
    const empty = query ? `Nothing matches "${query}". Build it in the Studio, or add a marketplace that has it` : "Nothing here yet";
    panel.replaceChildren(
      ...(narrowed ? [] : [doors]),
      bar,
      section("Plugins", note, shell.grid(shown.map(entryCard), empty)),
      ...(listings === null ? [el("p", "community-empty", "The community directory could not be reached. ADCode's plugins and your marketplaces still work")] : []),
      marketplacesSection(),
    );
  }

  /* ---------- marketplaces ---------- */

  const marketInput = el("input", "ad-input community-market-input");
  marketInput.placeholder = "owner/repo, a GitHub link, a marketplace.json link, or a folder";
  marketInput.setAttribute("aria-label", "Marketplace to add");

  function marketplacesSection(): HTMLElement {
    const form = el("form", "community-market-form");
    const add = el("button", "ad-btn ad-btn-primary", "Add marketplace");
    add.type = "submit";
    form.append(marketInput, add, button("Install from a folder…", "ad-btn", () => void installFolder()));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = marketInput.value.trim();
      if (value === "") { marketInput.focus(); return; }
      add.disabled = true;
      void attempt(() => window.adcode.community.addMarketplace(value), "That marketplace could not be read.").then((result) => {
        add.disabled = false;
        if (result === null) return;
        marketplaces = result;
        marketInput.value = "";
        deps.track("plugin_marketplace_added");
        const addedName = result.find((one) => one.input === value)?.name ?? null;
        say(addedName === null ? "Marketplace added" : `${addedName} added. Its plugins are in the list now`);
        sourceFilter = addedName;
        void renderDiscover();
      });
    });
    const rows = marketplaces.map((market) => {
      const row = el("li", "community-installed-row");
      const names = el("div", "community-card-names");
      names.append(el("strong", "community-card-title-text", market.name), el("span", "community-card-by", `${market.owner ? `by ${market.owner} · ` : ""}${plural(market.plugins.length, "plugin")} · ${market.input} · read ${timeAgo(market.refreshedAt, Date.now())}`));
      if (market.description) names.append(el("span", "community-card-by", market.description));
      const actions = el("div", "community-row-actions");
      actions.append(
        button("Browse", "ad-btn ad-btn-tertiary", () => { sourceFilter = market.name; void renderDiscover(); }),
        button("Remove", "ad-btn", () => void attempt(async () => {
          if (!await askThemed({ title: `Remove ${market.name}?`, body: "Its plugins leave the list. Plugins you installed from it stay installed.", confirmLabel: "Remove", danger: true })) return;
          marketplaces = await window.adcode.community.removeMarketplace(market.name);
          if (sourceFilter === market.name) sourceFilter = null;
          void renderDiscover();
        }, "Could not remove it.")),
      );
      row.append(monogram(market.name), names, actions);
      return row;
    });
    const refresh = button("Refresh all", "ad-btn", () => void attempt(async () => {
      const result = await window.adcode.community.refreshMarketplaces();
      marketplaces = result.marketplaces;
      say(result.problems.length === 0 ? "Every marketplace is up to date" : result.problems.join(". "), result.problems.length === 0 ? "info" : "error");
      void renderDiscover();
    }, "Could not refresh the marketplaces."));
    const wrap = section("Claude Code marketplaces", "Add one the way /plugin marketplace add takes it. Adding reads one file; nothing is installed until you choose a plugin",
      list(rows, "No marketplaces yet. Try anthropics/claude-code, or your team's own repository"), marketplaces.length > 0 ? refresh : undefined);
    wrap.classList.add("community-marketplaces");
    wrap.append(form);
    return wrap;
  }

  function focusMarketplaceInput(): void {
    requestAnimationFrame(() => { marketInput.scrollIntoView({ block: "center" }); marketInput.focus(); });
  }

  async function installFolder(): Promise<void> {
    const result = await attempt(() => window.adcode.community.installFromFolder(), "That folder could not be installed.");
    if (result === null || result === undefined) return;
    const before = new Set(installed.map((one) => one.manifest.id));
    installed = result;
    deps.track("plugin_folder_installed");
    const added = result.find((one) => !before.has(one.manifest.id)) ?? result[0];
    say(added === undefined ? "Installed" : added.approval === "waiting" ? `${added.manifest.name} installed. Its hooks and servers wait for your OK on its page` : `${added.manifest.name} installed`);
    shell.rerender();
  }

  /* ---------- a plugin's own page ---------- */

  /** What each page read once: a community plugin's detail, a marketplace plugin's files. */
  const detailCache = new Map<string, { readonly manifest: PluginManifest | null; readonly problem: string | null; readonly directory: PluginDetail | null }>();

  function openDetail(key: string): void {
    detail = { key, tab: shell.current() };
    void renderDetail();
  }

  function closeDetail(): void {
    detail = null;
    shell.rerender();
  }

  async function renderDetail(): Promise<void> {
    if (detail === null) return;
    const { key, tab } = detail;
    const panel = shell.panel(tab);
    const entry = entryFor(key);
    if (entry === null) { closeDetail(); return; }
    const view = viewFor(entry);
    const cached = detailCache.get(key);
    const starter = entry.source.kind === "adcode" ? starters.find((one) => one.id === entry.offer?.id) ?? null : null;
    const needsRead = cached === undefined && (entry.source.kind === "community" || (entry.source.kind === "marketplace" && view === null && entry.offer?.installable === true));
    const draw = (): void => {
      if (detail?.key !== key) return;
      const now = entryFor(key) ?? entry;
      const mine = viewFor(now);
      const read = detailCache.get(key);
      const market = marketPlugin(now);
      const directory = read?.directory ?? null;
      const page = pluginDetailView({
        summary: {
          id: now.offer?.id ?? now.installed?.manifest.id ?? "",
          name: now.name, description: now.description,
          // The plugin's own author when its manifest is known; a marketplace entry may only name the marketplace's owner.
          by: (mine?.manifest ?? starter ?? read?.manifest)?.author?.name ?? now.offer?.by ?? "",
          available: now.offer?.installable === true ? now.offer.version : directory?.version ?? null,
          source: now.source,
          ...(market?.homepage ? { homepage: market.homepage } : {}),
          ...(market?.license ? { license: market.license } : {}),
          keywords: now.offer?.keywords ?? [],
          ...(directory !== null ? { stats: [{ label: "installs", value: compactCount(directory.installs) }, { label: "stars", value: compactCount(directory.stars) }, { label: "remixes", value: compactCount(directory.remixes) }] } : {}),
        },
        manifest: mine?.manifest ?? starter ?? read?.manifest ?? null,
        installed: mine,
        status: now.status,
        problem: market?.problem ?? read?.problem ?? null,
        loading: needsRead && read === undefined,
      }, {
        back: closeDetail,
        run: (verb, from) => void runVerb(now, verb, from),
        extras: detailExtras(now, mine, directory, mine?.manifest ?? starter ?? read?.manifest ?? null),
        addServers: () => void addServers(now),
      });
      panel.replaceChildren(page);
      page.querySelector<HTMLElement>(".plugin-detail-title")?.focus({ preventScroll: true });
    };
    draw();
    if (!needsRead) return;
    if (entry.source.kind === "community") {
      const id = entry.offer?.id ?? "";
      const read = await window.adcode.community.plugin(id).then((value) => ({ manifest: value.manifest, problem: null, directory: value }), (error: unknown) => ({ manifest: null, problem: errorText(error, "This plugin could not be loaded."), directory: null }));
      detailCache.set(key, read);
    } else {
      const plugin = marketPlugin(entry);
      const read = plugin === null ? { manifest: null, problem: "That marketplace no longer lists this plugin.", directory: null }
        : await window.adcode.community.previewFromMarketplace(entry.source.id, plugin.name).then((manifest) => ({ manifest, problem: null, directory: null }), (error: unknown) => ({ manifest: null, problem: errorText(error, "This plugin could not be read."), directory: null }));
      detailCache.set(key, read);
    }
    draw();
  }

  function detailExtras(entry: BrowseEntry, mine: InstalledPluginView | null, directory: PluginDetail | null, manifest: PluginManifest | null): HTMLElement[] {
    const extras: HTMLElement[] = [];
    if (mine !== null && mine.manifest.options.length > 0) extras.push(button("Settings", "ad-btn ad-btn-tertiary", () => optionsDialog(mine)));
    if (entry.source.kind === "community" && directory !== null) {
      if (directory.versions.length > 1) extras.push(button("Versions", "ad-btn ad-btn-tertiary", () => void versionsDialog(directory.id)));
      extras.push(
        starButton("plugin", directory.id, directory.starred, directory.stars, say),
        button("Report", "ad-btn ad-btn-tertiary", () => reportDialog("plugin", directory.id, directory.name, say)),
      );
    }
    if (manifest !== null && (entry.source.kind === "adcode" || entry.source.kind === "community")) {
      extras.push(button(entry.source.kind === "adcode" ? "Open in Studio" : "Remix in Studio", "ad-btn ad-btn-tertiary", () => {
        detail = null;
        openStudio(formatManifest(draftFromPlugin(manifest, entry.source.kind === "adcode" ? `My ${manifest.name}` : `${manifest.name} remix`)));
      }));
    }
    return extras;
  }

  async function runVerb(entry: BrowseEntry, verb: PluginVerb, from: HTMLButtonElement): Promise<void> {
    const mine = viewFor(entry);
    if (verb === "install" || verb === "update") { await installEntry(entry, from); return; }
    if (mine === null) return;
    if (verb === "uninstall") { await uninstall(mine); return; }
    if (verb === "enable" || verb === "disable") {
      const result = await attempt(() => window.adcode.community.setEnabled(mine.manifest.id, verb === "enable"), "Could not change that plugin.");
      if (result === null) return;
      installed = result;
      say(`${mine.manifest.name} is ${verb === "enable" ? "on" : "off"}`);
      shell.rerender();
      return;
    }
    if (verb === "approve") { await approvePlugin(mine); return; }
    const result = await attempt(() => window.adcode.community.setApproved(mine.manifest.id, false), "Could not change that plugin.");
    if (result === null) return;
    installed = result;
    say(`${mine.manifest.name}'s hooks and servers are stopped. Its other parts still work`);
    shell.rerender();
  }

  /** The OK for hooks and servers: every command exactly as it will run, then a yes or a no. */
  async function approvePlugin(mine: InstalledPluginView): Promise<void> {
    const lines = approvalLines(mine.manifest);
    const reasons = pluginAbilities(mine.manifest).filter((one) => one.needsOk && one.reason).map((one) => `${one.label}: ${one.reason}`);
    const ok = await askThemed({
      title: `Allow ${mine.manifest.name} to run code?`,
      body: `These run on your computer with your permissions:\n• ${lines.join("\n• ")}${reasons.length > 0 ? `\n\nThe author says why:\n• ${reasons.join("\n• ")}` : ""}\n\nOnly allow plugins you trust. If an update changes any of these, ADCode asks you again. You can stop them any time on this page.`,
      confirmLabel: "Allow and turn on",
      danger: true,
    });
    if (!ok) return;
    const result = await attempt(() => window.adcode.community.setApproved(mine.manifest.id, true), "Could not allow that plugin.");
    if (result === null) return;
    installed = result;
    deps.track("plugin_code_approved");
    const servers = (mine.manifest.contributes.mcpServers ?? []).length;
    say(servers > 0 ? `${mine.manifest.name}'s hooks are on. Press "Add its servers in Tools" to connect its MCP servers` : `${mine.manifest.name}'s hooks are on`);
    shell.rerender();
  }

  /** Hand the approved servers to the Tools page, where connectors are added, given keys and switched on. */
  async function addServers(entry: BrowseEntry): Promise<void> {
    const mine = viewFor(entry);
    if (mine === null) return;
    const done = await attempt(async () => {
      const text = await window.adcode.community.pluginServers(mine.manifest.id);
      await window.adcode.ai.control({ kind: "import-text", text, fileName: `${mine.manifest.id}.mcp.json` });
      return true;
    }, "Its servers could not be handed to Tools.");
    if (done === null) return;
    say(`${mine.manifest.name}'s servers are waiting on the Tools page. Press Add on each to connect it`);
    deps.openTools();
  }

  /* ---------- Installed ---------- */

  async function renderInstalled(): Promise<void> {
    const panel = shell.panel("installed");
    shell.loading(panel);
    await refreshInstalled();
    if (marketplaces.length === 0) marketplaces = await window.adcode.community.marketplaces().then((value) => value, () => marketplaces);
    const rows = installed.map((plugin) => {
      const row = el("li", "community-installed-row");
      const names = el("div", "community-card-names");
      const from = sourceOf(plugin);
      const key = entryKey(from, plugin.manifest.id);
      opensDetail(row, key);
      names.append(
        button(plugin.manifest.name, "community-card-title", () => openDetail(key)),
        el("span", "community-card-by", `v${plugin.manifest.version}${plugin.pinned ? " (kept)" : ""} · ${describeContributions(plugin.manifest.contributes)} · ${from.label}`),
      );
      const actions = el("div", "community-row-actions");
      if (plugin.approval === "waiting" && plugin.enabled) {
        names.append(chip("Hooks and servers wait for your OK", "community-chip plugin-status plugin-status-needs-approval"));
        actions.append(button("Review", "ad-btn ad-btn-primary", () => openDetail(key)));
      }
      if (plugin.update !== null) {
        const update = button(`Update to ${plugin.update}`, "ad-btn ad-btn-primary", () => {
          const entry = entryFor(key);
          if (entry !== null) void installEntry(entry, update);
        });
        actions.append(update);
      }
      if (plugin.manifest.options.length > 0) actions.append(button("Settings", "ad-btn ad-btn-tertiary", () => optionsDialog(plugin)));
      if (plugin.source === "directory") actions.append(button("Versions", "ad-btn ad-btn-tertiary", () => void versionsDialog(plugin.manifest.id)));
      const toggle = el("label", "ad-switch");
      const input = el("input", "");
      input.type = "checkbox";
      input.setAttribute("role", "switch");
      input.checked = plugin.enabled;
      input.setAttribute("aria-label", `${plugin.manifest.name} on`);
      input.addEventListener("change", () => void attempt(async () => {
        installed = await window.adcode.community.setEnabled(plugin.manifest.id, input.checked);
        say(`${plugin.manifest.name} is ${input.checked ? "on" : "off"}`);
      }, "Could not change that plugin."));
      toggle.append(input);
      actions.append(toggle, button("Uninstall", "ad-btn", () => void uninstall(plugin)));
      row.append(monogram(plugin.manifest.name), names, actions);
      return row;
    });
    panel.replaceChildren(section("Installed", "Changes apply at once. Turning a plugin off puts back the settings it changed", list(rows, "Nothing installed yet. Discover has eight plugins made by ADCode to start with"), button("Check for updates", "ad-btn", () => void checkUpdates())));
  }

  async function checkUpdates(): Promise<void> {
    const result = await attempt(() => window.adcode.community.checkUpdates(), "Could not check for updates.");
    if (result === null) return;
    installed = result;
    const count = result.filter((one) => one.update !== null).length;
    shell.setBadge("installed", count);
    say(count === 0 ? "Every installed plugin is up to date" : `${plural(count, "update")} available`);
    shell.rerender();
  }

  async function install(id: string, name: string, starter: boolean, from?: HTMLButtonElement, version: string | null = null): Promise<boolean> {
    const manifest = starter ? starters.find((one) => one.id === id) ?? null : version !== null ? { ...(await attempt<PluginDetail>(() => window.adcode.community.plugin(id), "That plugin could not be loaded."))?.manifest, version } as PluginManifest : (await attempt<PluginDetail>(() => window.adcode.community.plugin(id), "That plugin could not be loaded."))?.manifest ?? null;
    if (manifest === null || manifest.contributes === undefined) return false;
    const lines = installSummary(manifest);
    const addons = manifest.contributes.addons.length > 0;
    const code = riskFingerprint(manifest) !== "";
    const ok = await askThemed({
      title: `Install ${name}?`,
      body: `It will add:\n• ${lines.join("\n• ")}\n\n${addons ? "Add-ons run sealed: no internet, no files, no account - only the data listed above. " : ""}${code ? "Nothing runs when it is installed: its hooks and MCP servers wait until you review and allow them on its page. " : ""}You can turn it off or uninstall it any time.`,
      confirmLabel: "Install",
    });
    if (!ok) return false;
    const bar = progressBar("Downloading");
    if (from !== undefined && from.isConnected) swapIn(from, bar.element);
    const stop = watchProgress(`install:${id}`, bar.update);
    const keep = version !== null;
    const result = await attempt(() => (starter ? window.adcode.community.installStarter(id) : window.adcode.community.install(id, version, keep)), "That plugin could not be installed.");
    stop();
    if (result === null) {
      if (bar.element.isConnected && from !== undefined) bar.element.replaceWith(from);
      return false;
    }
    if (bar.element.isConnected) await bar.complete();
    installed = result;
    deps.track(starter ? "plugin_starter_installed" : version !== null ? "plugin_version_changed" : "plugin_installed");
    const where = addons ? ` Look for it in ${manifest.contributes.addons.map((addon) => addon.slot === "statusbar" ? "the status bar" : addon.slot === "chat" ? "the chat" : "the sidebar").join(" and ")}` : manifest.contributes.actions.length > 0 ? " Its actions are in the command palette" : manifest.contributes.slashCommands.length > 0 ? " Type / in the chat to use it" : "";
    if (bar.element.isConnected && detail === null) swapIn(bar.element, installedMark(keep ? `Kept at ${version}` : "Installed", true));
    else shell.rerender();
    say(keep ? `${name} ${version} installed and kept at that version. Let it update again from Versions` : `${name} installed.${where}`);
    return true;
  }

  async function uninstall(plugin: InstalledPluginView): Promise<void> {
    const ok = await askThemed({ title: `Uninstall ${plugin.manifest.name}?`, body: "Its commands, skills, add-ons and theme are removed, and any settings it changed are put back.", confirmLabel: "Uninstall", danger: true });
    if (!ok) return;
    const result = await attempt(() => window.adcode.community.uninstall(plugin.manifest.id), "That plugin could not be uninstalled.");
    if (result === null) return;
    installed = result;
    deps.track("plugin_uninstalled");
    say(`${plugin.manifest.name} uninstalled`);
    shell.rerender();
  }

  function addsList(manifest: PluginManifest): HTMLElement {
    const adds = el("ul", "community-adds");
    for (const line of installSummary(manifest)) adds.append(el("li", "", line));
    return adds;
  }

  /* ---------- Settings and versions ---------- */

  /** Every version with its notes; any other installable one has its own Install button. */
  function versionList(detail: PluginDetail, done: () => void): HTMLElement {
    const mine = installed.find((one) => one.manifest.id === detail.id);
    const rows = detail.versions.slice(0, 15).map((version) => {
      const row = el("li", "community-installed-row community-version-row");
      const names = el("div", "community-card-names");
      names.append(el("strong", "community-version-number", version.version), el("span", "community-card-by", `${timeAgo(version.at, Date.now())}${version.notes ? ` - ${version.notes}` : ""}`));
      row.append(names);
      if (mine?.manifest.version === version.version) row.append(installedMark(mine.pinned ? "Installed, kept" : "Installed", false));
      else if (version.available) row.append(button(version.version === detail.version ? "Install latest" : "Install this version", "ad-btn", () => { done(); void install(detail.id, detail.name, false, undefined, version.version === detail.version ? null : version.version); }));
      else row.append(el("span", "community-card-by", "No longer available"));
      return row;
    });
    return list(rows, "");
  }

  async function versionsDialog(id: string): Promise<void> {
    const detail = await attempt<PluginDetail>(() => window.adcode.community.plugin(id), "That plugin could not be loaded.");
    if (detail === null) return;
    const mine = installed.find((one) => one.manifest.id === id);
    const { dialog, card, finish } = detailDialog("community-detail", `${detail.name} versions`);
    card.append(el("p", "result-summary", "Install any published version. An older version is kept where it is: no updates are offered until you let it go."));
    if (mine !== undefined) {
      const keep = el("label", "ad-switch community-keep");
      const input = el("input", "");
      input.type = "checkbox";
      input.setAttribute("role", "switch");
      input.checked = mine.pinned;
      input.addEventListener("change", () => void attempt(async () => {
        installed = await window.adcode.community.setPinned(id, input.checked);
        say(input.checked ? `${detail.name} stays at ${mine.manifest.version}` : `${detail.name} will offer updates again`);
      }, "Could not change that."));
      keep.append(input, document.createTextNode(`Keep ${mine.manifest.version} (do not offer updates)`));
      card.append(keep);
    }
    card.append(versionList(detail, finish));
    const buttons = el("div", "confirm-buttons");
    buttons.append(button("Close", "confirm-cancel", finish));
    card.append(buttons);
    dialog.showModal();
  }

  /** A plugin's own settings, drawn from its manifest with the design system's controls. */
  function optionsDialog(plugin: InstalledPluginView): void {
    const { dialog, card, finish } = detailDialog("community-detail", `${plugin.manifest.name} settings`);
    const form = el("form", "form-dialog-form");
    const read: (() => [string, boolean | number | string])[] = [];
    for (const option of plugin.manifest.options) {
      const current = plugin.options[option.id] ?? option.default;
      if (option.type === "toggle") {
        const wrap = el("label", "ad-switch community-option-toggle");
        const input = el("input", "");
        input.type = "checkbox";
        input.setAttribute("role", "switch");
        input.checked = current === true;
        wrap.append(input, document.createTextNode(option.label));
        form.append(wrap);
        if (option.help) form.append(el("small", "form-field-hint", option.help));
        read.push(() => [option.id, input.checked]);
        continue;
      }
      if (option.type === "choice") {
        const select = el("select", "form-select");
        for (const choice of option.choices) select.append(new Option(choice.label, choice.value, false, choice.value === current));
        form.append(field(option.label, select, option.help || undefined));
        read.push(() => [option.id, select.value]);
        continue;
      }
      const input = el("input", "form-input");
      if (option.type === "number") {
        input.type = "number"; input.min = String(option.min); input.max = String(option.max); input.step = String(option.step);
        input.value = String(current);
        read.push(() => [option.id, Number(input.value)]);
      } else {
        input.maxLength = option.maxLength;
        input.value = String(current);
        read.push(() => [option.id, input.value]);
      }
      form.append(field(option.label, input, option.help || undefined));
    }
    const buttons = el("div", "confirm-buttons");
    const save = el("button", "result-close", "Save");
    save.type = "submit";
    buttons.append(button("Reset", "confirm-cancel", () => void attempt(async () => {
      installed = await window.adcode.community.setOptions(plugin.manifest.id, {});
      finish();
      say(`${plugin.manifest.name} is back to its defaults`);
    }, "Could not reset it.")), save);
    form.append(buttons);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void attempt(async () => {
        installed = await window.adcode.community.setOptions(plugin.manifest.id, Object.fromEntries(read.map((get) => get())));
        finish();
        deps.track("plugin_settings_changed");
        say(`Saved. ${plugin.manifest.name} uses the new settings now`);
      }, "Could not save those settings.");
    });
    card.append(form);
    dialog.showModal();
  }

  /* ---------- Studio ---------- */

  const studio = el("div", "community-studio");
  const editor = el("textarea", "ad-textarea community-studio-editor");
  editor.spellcheck = false;
  editor.setAttribute("aria-label", "Plugin manifest (JSON)");
  const problemsBox = el("div", "community-studio-check");
  problemsBox.setAttribute("aria-live", "polite");
  const remixSelect = el("select", "ad-select community-studio-remix");
  let studioBuilt = false;
  let lastVerdict: boolean | null = null;

  function saveDraft(): void {
    try { localStorage.setItem(STUDIO_DRAFT, editor.value); } catch { /* Private storage off: the draft lives only in the box. */ }
  }

  function validate(): void {
    const result = checkPluginManifest(editor.value, deps.builtInSlash());
    if (lastVerdict !== null && lastVerdict !== result.ok) markFor(problemsBox, "flip", "true", 300);
    lastVerdict = result.ok;
    problemsBox.dataset["verdict"] = result.ok ? "ok" : "problems";
    problemsBox.replaceChildren();
    if (result.ok) {
      const ok = el("p", "community-studio-ok");
      ok.append(createIcon(ICON.check), document.createTextNode("Ready to try or publish"));
      const preview = el("div", "community-studio-preview");
      preview.append(ok, el("strong", "", `${result.manifest.name} ${result.manifest.version}`), el("p", "community-card-text", result.manifest.description), addsList(result.manifest));
      problemsBox.append(preview);
    } else {
      problemsBox.append(el("p", "community-studio-bad", `${plural(result.problems.length, "thing")} to fix`));
      const items = el("ul", "community-problems");
      for (const problem of result.problems.slice(0, 20)) items.append(el("li", "", problem));
      problemsBox.append(items);
    }
  }

  function fillRemixPicker(): void {
    if (remixSelect.options.length > 1) return;
    for (const feature of deps.features()) remixSelect.append(new Option(feature.title, feature.id));
  }

  function buildStudio(): void {
    if (studioBuilt) return;
    studioBuilt = true;
    let saved: string | null = null;
    try { saved = localStorage.getItem(STUDIO_DRAFT); } catch { saved = null; }
    editor.value = saved ?? formatManifest(blankManifest());
    editor.addEventListener("input", () => { saveDraft(); validate(); });
    editor.addEventListener("keydown", (event) => {
      if (event.key !== "Tab" || event.shiftKey) return;
      event.preventDefault();
      editor.setRangeText("  ", editor.selectionStart, editor.selectionEnd, "end");
      editor.dispatchEvent(new Event("input"));
    });

    const toolbar = el("div", "community-studio-toolbar");
    const add = el("select", "ad-select");
    add.setAttribute("aria-label", "Add a contribution");
    add.append(new Option("Add…", ""));
    for (const [kind, label] of Object.entries(CONTRIBUTION_LABELS)) add.append(new Option(label, kind));
    add.addEventListener("change", () => {
      const kind = add.value as ContributionKind;
      add.value = "";
      const next = addContribution(editor.value, kind);
      if (next === null) { say("Fix the JSON first - the draft is not valid JSON right now", "error"); return; }
      setStudio(next);
    });
    remixSelect.setAttribute("aria-label", "Start from a built-in feature");
    remixSelect.append(new Option("Customize a built-in feature…", ""));
    remixSelect.addEventListener("focus", fillRemixPicker);
    remixSelect.addEventListener("change", () => {
      const id = remixSelect.value;
      remixSelect.value = "";
      if (id) remixFeature(id);
    });
    toolbar.append(
      button("New", "ad-btn", () => void (async () => {
        if (!await askThemed({ title: "Start a new plugin?", body: "The current draft is replaced.", confirmLabel: "Start over" })) return;
        setStudio(formatManifest(blankManifest()));
      })()),
      add, remixSelect,
      button("Load adcode-plugin.json", "ad-btn", () => void attempt(async () => {
        const text = await window.adcode.community.readProjectManifest();
        if (text === null) { say("The open project has no adcode-plugin.json at its root yet"); return; }
        setStudio(text);
        say("Loaded adcode-plugin.json from the project");
      }, "Could not read the project's plugin file.")),
      button("Save to project", "ad-btn", () => void attempt(async () => {
        say(`Saved to ${await window.adcode.community.writeProjectManifest(editor.value)}`);
      }, "Open a project folder to save the plugin into it.")),
    );

    const ai = el("form", "community-studio-ai");
    const idea = el("input", "ad-input");
    idea.placeholder = "Describe a plugin: a word counter in the status bar";
    idea.setAttribute("aria-label", "Describe the plugin you want");
    const build = el("button", "ad-btn ad-btn-primary", "Build with AI");
    build.type = "submit";
    ai.append(idea, build);
    ai.addEventListener("submit", (event) => {
      event.preventDefault();
      if (idea.value.trim().length < 5) { idea.focus(); return; }
      deps.askAssistant(aiBuildPrompt(idea.value, deps.builtInSlash()));
      deps.track("studio_ai_build");
      say("The assistant is writing adcode-plugin.json in the open project. When it is done, press Load adcode-plugin.json");
    });

    const actions = el("div", "community-studio-actions");
    actions.append(
      button("Try it here", "ad-btn", () => void attempt(async () => {
        installed = await window.adcode.community.installLocal(editor.value);
        deps.track("plugin_tried");
        say("Installed on this computer only. Add-ons appear where they belong; actions are in the command palette");
      }, "Fix the problems listed first.")),
      button("Publish…", "ad-btn ad-btn-primary", () => publishDraft()),
    );

    const layout = el("div", "community-studio-layout");
    const left = el("div", "community-studio-left");
    left.append(toolbar, editor);
    const right = el("div", "community-studio-right");
    right.append(problemsBox, actions, monetizeCard());
    layout.append(left, right);
    studio.append(
      el("p", "community-section-note", "A plugin is one JSON file. Most of it is words - prompts, skills, colours, settings. Add-ons add small panels of your own HTML, which run sealed with no internet, files or account access"),
      ai, layout,
    );
    validate();
  }

  function setStudio(text: string): void {
    buildStudio();
    editor.value = text;
    saveDraft();
    validate();
  }

  function renderStudio(): void {
    const panel = shell.panel("studio");
    buildStudio();
    if (studio.parentElement !== panel) panel.replaceChildren(studio);
  }

  function publishDraft(): void {
    const result = checkPluginManifest(editor.value, deps.builtInSlash());
    if (!result.ok) { say("Fix the problems listed beside the editor first", "error"); return; }
    const { dialog, card, finish } = detailDialog("community-share", `Publish ${result.manifest.name} ${result.manifest.version}`);
    card.append(el("p", "result-summary", "It goes into the public directory under your name. People who installed an earlier version are told about the update."));
    const form = el("form", "form-dialog-form");
    const notes = el("textarea", "form-input");
    notes.rows = 3; notes.maxLength = 1000;
    notes.placeholder = "What is new in this version";
    const error = el("p", "form-notice");
    error.setAttribute("role", "alert");
    error.hidden = true;
    const buttons = el("div", "confirm-buttons");
    const submit = el("button", "result-close", "Publish");
    submit.type = "submit";
    buttons.append(button("Cancel", "confirm-cancel", finish), submit);
    form.append(field("Release notes", notes), error, buttons);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submit.disabled = true;
      void window.adcode.community.publishPlugin(editor.value, notes.value).then((detail) => {
        finish();
        deps.track("plugin_published");
        say(`${detail.name} ${detail.version} is in the directory`);
        const parsed = JSON.parse(editor.value) as Record<string, unknown>;
        setStudio(formatManifest({ ...parsed, version: nextVersion(detail.version) }));
      }, (failure: unknown) => {
        error.textContent = errorText(failure, "It could not be published.");
        error.hidden = false;
        submit.disabled = false;
      });
    });
    card.append(form);
    dialog.showModal();
    notes.focus();
  }

  /** Selling plugins is not built yet. This says so plainly and lets creators get in line. */
  function monetizeCard(): HTMLElement {
    const card = el("section", "community-monetize");
    const head = el("div", "community-monetize-head");
    head.append(el("h3", "", "Sell your plugins"), chip("Coming soon", "community-chip community-chip-soon"));
    card.append(head, el("p", "", "Set a price, keep most of every sale, and get paid monthly with your ad earnings. Free plugins stay free."));
    const status = el("p", "community-card-by");
    const form = el("form", "community-monetize-form");
    const price = el("input", "ad-input");
    price.type = "number"; price.min = "0"; price.max = "500"; price.step = "0.5";
    price.placeholder = "Your price in $";
    price.setAttribute("aria-label", "Price you would charge, in US dollars");
    const join = el("button", "ad-btn", "Join the waitlist");
    join.type = "submit";
    form.append(price, join);
    const show = (state: CommunityMe["monetization"]): void => {
      status.textContent = state.joined ? `You are #${state.position} of ${compactCount(state.waiting)} creators on the waitlist${state.price !== null ? ` at $${state.price}` : ""}. We will tell you the day it opens` : `${compactCount(state.waiting)} creators are waiting`;
      join.textContent = state.joined ? "Update" : "Join the waitlist";
    };
    if (me !== null) show(me.monetization);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void attempt(async () => {
        show(await window.adcode.community.waitlist(true, price.value.trim() === "" ? null : Number(price.value), ""));
        deps.track("waitlist_joined");
        say("You are on the waitlist for selling plugins");
      }, "Sign in to join the waitlist.");
    });
    card.append(form, status);
    return card;
  }

  function openStudio(text?: string): void {
    if (text !== undefined) setStudio(text);
    shell.showTab("studio");
  }

  function remixFeature(featureId: string): void {
    const feature = deps.features().find((one) => one.id === featureId);
    if (feature === undefined) { say("That feature has no switches, commands or prompts a plugin can change yet", "error"); return; }
    openStudio(featureDraftText(feature));
    deps.track("feature_customized");
    say(`Started a plugin from ${feature.title}. Change what you like, try it here, then publish your version`);
  }

  function focusRemixPicker(): void {
    shell.showTab("studio");
    fillRemixPicker();
    requestAnimationFrame(() => { remixSelect.focus(); try { remixSelect.showPicker(); } catch { /* Not every engine opens a select from script. */ } });
  }

  /* ---------- Your plugins ---------- */

  async function renderMine(): Promise<void> {
    const panel = shell.panel("mine");
    shell.loading(panel);
    try {
      me = await communityMe();
    } catch (error) {
      panel.replaceChildren(/sign in/i.test(errorText(error, "")) ? signedOutBox("Sign in to publish plugins and see who installed and starred them", deps.signIn) : el("p", "community-empty", "Your profile could not be loaded"));
      return;
    }
    const result = me;
    applyUnread(result);
    const rows = result.plugins.map((plugin) => {
      const row = el("li", "community-installed-row");
      const names = el("div", "community-card-names");
      names.append(
        button(plugin.name, "community-card-title", () => void attempt(async () => {
          const detail = await window.adcode.community.plugin(plugin.id);
          openStudio(formatManifest({ ...detail.manifest, version: nextVersion(detail.manifest.version) }));
          say(`Editing ${plugin.name}. Publishing saves it as version ${nextVersion(detail.manifest.version)}`);
        }, "Could not load it.")),
        el("span", "community-card-by", `v${plugin.version} · ${plural(plugin.installs, "install")} · ${plural(plugin.stars, "star")}`),
      );
      row.append(monogram(plugin.name), names, button("Unpublish", "ad-btn", () => void (async () => {
        if (!await askThemed({ title: `Unpublish ${plugin.name}?`, body: "It leaves the directory. People who installed it keep their copy, and the id stays yours.", confirmLabel: "Unpublish", danger: true })) return;
        if (await attempt(() => window.adcode.community.removePlugin(plugin.id), "Could not unpublish it.") !== null) { say(`${plugin.name} is unpublished`); shell.rerender(); }
      })()));
      return row;
    });
    panel.replaceChildren(
      profileCard(result, shell.entering()),
      section("Your plugins", "Open one to edit it and publish the next version", list(rows, "No plugins published yet"), button("Open the Studio", "ad-btn", () => shell.showTab("studio"))),
      section("Activity", "Installs, stars, remixes and badges", activityList(result.activity.filter((item) => activityFor("plugins", item)), "Nothing yet")),
      monetizeCard(),
    );
    if (result.unread > 0) void window.adcode.community.markRead().then(() => { shell.setBadge("mine", 0); deps.onUnread(0); }, () => {});
  }

  function applyUnread(result: CommunityMe): void {
    const unread = result.activity.filter((item) => !item.read && activityFor("plugins", item)).length;
    shell.setBadge("mine", unread);
    shell.setChip(`${result.profile.level.name} · ${compactCount(result.profile.points)} pts`, () => shell.showTab("mine"));
    deps.onUnread(unread);
  }

  function showAddons(): void {
    category = "add-ons";
    shell.search.value = "";
    detail = null;
    if (shell.current() === "discover") shell.rerender(); else shell.showTab("discover");
  }

  window.adcode.community.onPluginsChanged((next) => {
    installed = next;
    if (shell.visible() && (shell.current() === "installed" || detail !== null)) shell.rerender();
  });

  // Typing in the search box leaves a plugin's page for the list it searches.
  shell.search.addEventListener("input", () => { if (detail !== null) { detail = null; shell.rerender(); } });

  return {
    element: shell.element,
    shown: () => { if (!shell.visible()) deps.track("plugins_opened"); shell.shown(); },
    hidden: shell.hidden,
    showTab: (tab) => { detail = null; shell.showTab(tab); },
    openStudio,
    remixFeature,
    showAddons,
    focusRemixPicker,
    showMarketplaces() {
      detail = null;
      if (shell.current() === "discover") shell.rerender(); else shell.showTab("discover");
      // Discover draws after its sources load; focus the box once it is on the page.
      const started = Date.now();
      const wait = (): void => {
        if (marketInput.isConnected) { focusMarketplaceInput(); return; }
        if (Date.now() - started < 10_000) setTimeout(wait, 100);
      };
      wait();
    },
    installFolder,
    showMonetize() {
      shell.showTab("studio");
      requestAnimationFrame(() => shell.element.querySelector<HTMLElement>(".community-monetize")?.scrollIntoView({ block: "center" }));
    },
    async poll() {
      try { me = await communityMe(); applyUnread(me); } catch { /* Signed out or offline: no badge. */ }
    },
  };
}
