/**
 * The settings screen.
 *
 * Brief §3: "Settings are inset-grouped lists of switches, organized by the six feature
 * groups in §4, with a search field at the top. Every toggle in §4 appears here. This
 * screen is where the 'turn anything off' promise is actually kept, so it deserves real
 * design attention rather than a generated form."
 *
 * Controls follow §3's vocabulary: an iOS switch for booleans, a segmented control for
 * two-to-four exclusive choices, inset-grouped lists throughout, and a sheet for the
 * screen itself.
 *
 * Rows whose feature is not built yet render disabled with a "Soon" pill rather than
 * being hidden. Hiding them would misrepresent the roster; showing them live would
 * misrepresent the build. Neither is worth doing to avoid an honest third state.
 */
import { helpForSetting, searchSettingRows } from "@adcode/help";
import type { McpConnectionInfo, SettingsFileOutcome } from "../../shared/api.ts";
import { MCP_NODE_REQUIREMENT, mcpNodeNote } from "../../shared/mcpNode.ts";
import { copyText } from "../clipboard.ts";
import {
  GROUPS,
  settingSummary,
  settingsForGroup,
  type Setting,
  type SettingGroupId,
  type SettingValue,
} from "@adcode/settings";
import { Braces, ChartColumn, CircleArrowDown, Compass, GitBranch, Megaphone, Network, Palette, PenLine, RotateCcw, Sparkles, WandSparkles, type IconNode } from "lucide";
import { createIcon } from "../workbench/icons.ts";
import { createHelpButton, createHelpPopover } from "../help/helpPopover.ts";
import { themePicker } from "./themePicker.ts";
import { createLooksCard, type LooksCard, type LooksDeps } from "./looksCard.ts";
import { searchSettingsLinks, type SettingsLink } from "./settingsLinks.ts";

export interface SettingsView {
  readonly element: HTMLElement;
  shown(): void;
  hidden(): void;
  /**
   * Open scrolled to one row, with it briefly marked.
   *
   * The guide's "Open its setting" button is the caller. Landing on the settings screen
   * and then having to find the row you just read about is the gap this closes - and on a
   * screen with fifty-five rows, "it is in Editing somewhere" is not good enough.
   */
  openAt(settingId: string): void;
  isOpen(): boolean;
  /** Settings > Appearance > Your looks, with the name box open (Appearance: Save This Look). */
  saveLook(): void;
  /** Every Appearance setting back to its default and mod colours off, asked first. */
  resetLook(): Promise<boolean>;
}

export interface SettingsViewDeps {
  /** Legacy construction option; modal Settings keeps its popover in its own subtree. */
  readonly overlayHost?: HTMLElement;
  /** The coordinator owns shell dismissal and focus restoration. */
  readonly onRequestClose: () => void;
  readonly read: () => Promise<Record<string, SettingValue>>;
  readonly write: (
    id: string,
    value: SettingValue,
  ) => Promise<Record<string, SettingValue>>;
  readonly reset: () => Promise<Record<string, SettingValue>>;
  /** How to connect an external agent to the shared memory (§5.2). */
  readonly mcpConnection?: () => Promise<McpConnectionInfo>;
  /** Back to defaults for one section's rows. */
  readonly resetMany?: (ids: readonly string[]) => Promise<Record<string, SettingValue>>;
  readonly exportToFile?: () => Promise<SettingsFileOutcome>;
  readonly importFromFile?: () => Promise<SettingsFileOutcome>;
  /** Runs a registered command - the link rows (shortcuts, agent rules) use it. */
  readonly runCommand?: (command: string) => void;
  /** The web version: link rows that need this computer, and Export and Import, are left out. */
  readonly web?: boolean;
  /** Saved looks at the top of Appearance: mod colours, the clipboard and a confirm dialog. */
  readonly looks?: Pick<LooksDeps, "community" | "copy" | "confirm">;
}

/** What the footer says after Export or Import. Null when there is nothing to say (cancelled). */
export function settingsFileMessage(kind: "export" | "import", outcome: SettingsFileOutcome): string | null {
  if (!outcome.ok) return outcome.canceled ? null : outcome.message;
  const name = outcome.path.split(/[\\/]/).at(-1) ?? outcome.path;
  const count = `${String(outcome.count)} setting${outcome.count === 1 ? "" : "s"}`;
  if (kind === "export") {
    return outcome.count === 0
      ? `Saved ${name}. Every setting is at its default, so it holds none.`
      : `Saved the ${count} you changed to ${name}.`;
  }
  const skipped = outcome.skipped.length === 0
    ? ""
    : ` Skipped ${String(outcome.skipped.length)} this version cannot use or that stay on one computer.`;
  return `Imported ${count} from ${name}.${skipped}`;
}

/**
 * The MCP connection card.
 *
 * §5.2: "Write the connection instructions into the IDE's own onboarding - a user who
 * has to figure out MCP configuration by themselves will not do it, and the entire
 * feature dies there." So the exact command is shown, ready to copy, rather than
 * described in documentation the user would have to go and find.
 *
 * The command is only half of it. It runs on the user's own Node.js, which ADCode cannot
 * supply (`shared/mcpNode.ts`), so the card says so up front - a command that `claude mcp
 * add` accepts and then cannot start is exactly the dead end §5.2 warns about.
 */
function connectionCard(load: () => Promise<McpConnectionInfo>): HTMLElement {
  const card = document.createElement("div");
  card.className = "connection-card";

  const heading = document.createElement("div");
  heading.className = "settings-row-label";
  heading.textContent = "Connect an external agent";

  const explanation = document.createElement("p");
  explanation.className = "settings-row-description";
  explanation.textContent =
    "Claude Code, Codex, and anything else that speaks MCP can read and write this project's memory. Run this once, from the project folder.";

  const code = document.createElement("code");
  code.className = "connection-command";
  code.textContent = "Loading…";

  const actions = document.createElement("div");
  actions.className = "connection-actions";

  const copy = document.createElement("button");
  copy.className = "ghost-button";
  copy.textContent = "Copy";
  copy.addEventListener("click", () => {
    copy.disabled = true;
    void copyText(code.textContent ?? "").then((ok) => {
      copy.textContent = ok ? "Copied" : "Copy failed";
      window.setTimeout(() => {
        copy.textContent = "Copy";
        copy.disabled = false;
      }, 1400);
    });
  });

  const requirement = document.createElement("p");
  requirement.className = "settings-row-description";
  requirement.textContent = MCP_NODE_REQUIREMENT;

  // Why there is no command, or what is wrong with the Node.js it would run. A sentence, so
  // it wraps - the command block keeps everything on one line, which suits only a command.
  const problem = document.createElement("p");
  problem.className = "connection-problem";
  problem.setAttribute("role", "status");
  problem.hidden = true;

  const location = document.createElement("p");
  location.className = "settings-row-description";

  actions.append(copy);
  card.append(heading, explanation, requirement, code, actions, problem, location);

  void load().then((info) => {
    const note = info.available ? mcpNodeNote(info.node) : info.command;
    code.textContent = info.available ? info.command : "";
    code.hidden = !info.available;
    actions.hidden = !info.available;
    copy.disabled = !info.available;
    problem.textContent = note ?? "";
    problem.hidden = note === null;
    location.textContent =
      info.storePath === null
        ? ""
        : `Memories are stored as markdown in ${info.storePath}`;
  });

  return card;
}

function iosSwitch(
  checked: boolean,
  disabled: boolean,
  onChange: (next: boolean) => void,
): HTMLElement {
  const label = document.createElement("label");
  label.className = "ios-switch";

  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.disabled = disabled;
  input.addEventListener("change", () => onChange(input.checked));

  const track = document.createElement("span");
  track.className = "ios-switch-track";
  const knob = document.createElement("span");
  knob.className = "ios-switch-knob";
  track.append(knob);

  label.append(input, track);
  return label;
}

function segmented(
  options: readonly {
    value: string;
    label: string;
    detail?: string | undefined;
  }[],
  current: string,
  disabled: boolean,
  onChange: (next: string) => void,
): HTMLElement {
  const group = document.createElement("div");
  group.className = "segmented";
  group.setAttribute("role", "radiogroup");
  /*
   * One thumb under the options that slides to the one picked (2 Dec 2026), instead of the
   * old background jumping from button to button: the eye follows the choice. Equal columns,
   * so its position is just the option's index (settings.css).
   */
  const thumb = document.createElement("span");
  thumb.className = "segmented-thumb";
  thumb.setAttribute("aria-hidden", "true");
  group.append(thumb);
  group.style.setProperty("--segment-count", String(options.length));
  const place = (index: number): void => {
    group.style.setProperty("--segment-index", String(Math.max(0, index)));
    thumb.hidden = index < 0;
  };
  place(options.findIndex((option) => option.value === current));
  const buttons: HTMLButtonElement[] = [];

  for (const [index, option] of options.entries()) {
    const button = document.createElement("button");
    button.className = "segment";
    button.type = "button";
    button.setAttribute("role", "radio");
    button.ariaChecked = String(option.value === current);
    button.disabled = disabled;

    const label = document.createElement("span");
    label.className = "segment-label";
    label.textContent = option.label;
    button.append(label);

    if (option.detail !== undefined) {
      const detail = document.createElement("span");
      detail.className = "segment-detail";
      detail.textContent = option.detail;
      button.append(detail);
    }

    button.addEventListener("click", () => {
      if (button.ariaChecked === "true") return;
      // Moves at once under the pointer; the row is redrawn from the saved value afterwards.
      for (const other of buttons) other.ariaChecked = String(other === button);
      group.dataset["moved"] = "true";
      place(index);
      onChange(option.value);
    });
    buttons.push(button);
    group.append(button);
  }

  return group;
}

export interface SettingsTargetLifecycle {
  shown(read: () => Promise<void>): void;
  openAt(settingId: string): void;
  hidden(): void;
}

export function createSettingsTargetLifecycle(deps: {
  readonly render: () => void;
  readonly reveal: (settingId: string) => void;
}): SettingsTargetLifecycle {
  let active = false;
  let pendingTarget: string | null = null;
  let readGeneration = 0;

  const revealPendingTarget = (): void => {
    if (pendingTarget !== null) deps.reveal(pendingTarget);
  };

  return {
    shown(read): void {
      active = true;
      const generation = ++readGeneration;
      deps.render();
      revealPendingTarget();
      void read().then(() => {
        if (!active || generation !== readGeneration) return;
        deps.render();
        revealPendingTarget();
      });
    },
    openAt(settingId): void {
      pendingTarget = settingId;
      deps.render();
      revealPendingTarget();
    },
    hidden(): void {
      active = false;
      pendingTarget = null;
      readGeneration += 1;
    },
  };
}

/** One icon per section, from the same library as the rest of the app. */
const GROUP_ICONS: Record<SettingGroupId, IconNode> = {
  ads: Megaphone, appearance: Palette, editing: PenLine, formatting: WandSparkles, git: GitBranch,
  navigation: Compass, structure: Network, language: Braces, session: RotateCcw, updates: CircleArrowDown, ai: Sparkles, privacy: ChartColumn,
};
const LAST_GROUP = "adcode.settings.section";

/**
 * Which section the screen opens on: the one somebody last used, else the first.
 *
 * Reported 2026-10-27: one sheet of sixty-odd rows was "a huge scroll". Sections now sit in a
 * sidebar and one shows at a time; search still looks through every section at once.
 */
export function initialSettingsGroup(stored: string | null): SettingGroupId {
  return GROUPS.find((group) => group.id === stored)?.id ?? GROUPS[0]!.id;
}

export function createSettingsView(deps: SettingsViewDeps): SettingsView {
  let values: Record<string, SettingValue> = {};
  let query = "";
  let open = false;
  let activeGroup = initialSettingsGroup((() => { try { return localStorage.getItem(LAST_GROUP); } catch { return null; } })());

  const sheet = document.createElement("div");
  sheet.className = "settings-sheet";
  sheet.setAttribute("role", "region");
  sheet.setAttribute("aria-label", "Settings");

  const panel = document.createElement("div");
  panel.className = "settings-panel";

  const header = document.createElement("header");
  header.className = "settings-header";

  const title = document.createElement("h1");
  title.className = "settings-title";
  title.textContent = "Settings";

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "settings-close";
  closeButton.textContent = "Close";
  closeButton.setAttribute("aria-label", "Close Settings");
  closeButton.title = "Close Settings";
  closeButton.addEventListener("click", () => deps.onRequestClose());

  const search = document.createElement("input");
  search.className = "settings-search";
  search.type = "search";
  search.placeholder = "Search settings, shortcuts and features";
  search.setAttribute("aria-label", "Search settings");
  search.addEventListener("input", () => {
    query = search.value;
    renderBody();
  });

  header.append(title, closeButton);

  const stickyHeader = document.createElement("div");
  stickyHeader.className = "settings-sticky-header";
  stickyHeader.append(header, search);

  const body = document.createElement("div");
  body.className = "settings-body";

  const nav = document.createElement("nav");
  nav.className = "settings-nav";
  nav.setAttribute("aria-label", "Settings sections");
  const navButtons = new Map<SettingGroupId, HTMLButtonElement>();
  for (const group of GROUPS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "settings-nav-item";
    button.dataset["group"] = group.id;
    const name = document.createElement("span");
    name.className = "settings-nav-label";
    name.textContent = group.title;
    const count = document.createElement("span");
    count.className = "settings-nav-count";
    button.append(createIcon(GROUP_ICONS[group.id]), name, count);
    button.addEventListener("click", () => showGroup(group.id));
    navButtons.set(group.id, button);
    nav.append(button);
  }
  // Up and Down walk the sections, the way a sidebar list is expected to behave.
  nav.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const order = [...navButtons.values()];
    const at = order.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    order[(at + (event.key === "ArrowDown" ? 1 : order.length - 1)) % order.length]!.focus();
  });

  const layout = document.createElement("div");
  layout.className = "settings-layout";
  layout.append(nav, body);

  function showGroup(id: SettingGroupId): void {
    activeGroup = id;
    try { localStorage.setItem(LAST_GROUP, id); } catch { /* Storage off: the section is simply not remembered. */ }
    if (query !== "") { query = ""; search.value = ""; }
    renderBody();
    body.scrollTop = 0;
  }

  const footer = document.createElement("footer");
  footer.className = "settings-footer";

  const resetButton = document.createElement("button");
  resetButton.className = "danger-button";
  resetButton.textContent = "Reset all settings";
  resetButton.addEventListener("click", () => {
    void deps.reset().then((next) => {
      values = next;
      renderBody();
    });
  });

  /*
   * The build, in the footer.
   *
   * Here as well as on the welcome screen because these are the two moments someone needs it:
   * the welcome screen is where they notice the app, and Settings is where they look when
   * something is wrong and a bug report wants a version. Asked for on open rather than at
   * construction, so it is a fact about the running build rather than a value captured before
   * the main process was necessarily listening.
   */
  const about = document.createElement("p");
  about.className = "settings-about";
  about.textContent = "";

  /*
   * Export and Import. A file the person picks with the system dialog; what happened is said
   * in the footer in words ("Imported 12 settings, skipped 1"), never a silent success.
   */
  const fileStatus = document.createElement("p");
  fileStatus.className = "settings-file-status";
  fileStatus.setAttribute("role", "status");
  const fileButton = (label: string, kind: "export" | "import", run: (() => Promise<SettingsFileOutcome>) | undefined): HTMLButtonElement | null => {
    if (run === undefined || deps.web === true) return null;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost-button settings-file-button";
    button.dataset["settingsFile"] = kind;
    button.textContent = label;
    button.addEventListener("click", () => {
      button.disabled = true;
      void run().then((outcome) => {
        fileStatus.textContent = settingsFileMessage(kind, outcome) ?? "";
        if (kind === "import" && outcome.ok) return deps.read().then((next) => { values = next; renderBody(); });
        return undefined;
      }, () => {
        fileStatus.textContent = kind === "export" ? "Could not export settings." : "Could not import settings.";
      }).finally(() => { button.disabled = false; });
    });
    return button;
  };
  const exportButton = fileButton("Export…", "export", deps.exportToFile);
  const importButton = fileButton("Import…", "import", deps.importFromFile);
  exportButton?.setAttribute("title", "Save the settings you changed to a file, to bring them to another computer");
  importButton?.setAttribute("title", "Apply settings from a file exported by ADCode");

  footer.append(resetButton, ...[exportButton, importButton].filter((button): button is HTMLButtonElement => button !== null), fileStatus, about);
  panel.append(stickyHeader, layout, footer);

  // One popover for the whole screen, not one per row. It remains a descendant of the
  // modal dialog so the browser does not make it inert when promoting it to the top layer.
  const popover = createHelpPopover(panel);

  async function showVersion(): Promise<void> {
    if (about.textContent !== "") return;

    try {
      const info = await window.adcode.app.info();
      about.textContent = `ADCode ${info.version}`;
      // The runtime versions matter to whoever reads a bug report, and to nobody else - so
      // they are on the tooltip rather than taking a line of the footer.
      about.title = `Electron ${info.electron} · Chromium ${info.chrome} · Node ${info.node} · ${info.platform}`;
    } catch {
      // A version that cannot be read costs the line, never the settings screen.
      about.textContent = "";
    }
  }
  sheet.append(panel);

  /*
   * Every change says whether it took. A write used to be fire-and-forget: a switch that
   * flipped but failed to save looked exactly like one that saved. The row now shows
   * "Saving…", then "Saved" for a moment, or "Not saved" until the next try.
   */
  const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  function markSave(settingId: string, state: "saving" | "saved" | "failed"): void {
    const row = panel.querySelector<HTMLElement>(`.settings-row[data-setting-id="${CSS.escape(settingId)}"]`);
    const text = row?.querySelector<HTMLElement>(".settings-row-text");
    if (!row || !text) return;
    let badge = text.querySelector<HTMLElement>(".settings-save-state");
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "settings-save-state";
      badge.setAttribute("role", "status");
      text.append(badge);
    }
    badge.dataset["state"] = state;
    badge.textContent = state === "saving" ? "Saving…" : state === "saved" ? "Saved" : "Not saved - try again";
    clearTimeout(saveTimers.get(settingId));
    if (state === "saved") saveTimers.set(settingId, setTimeout(() => badge?.remove(), 1600));
  }
  function save(settingId: string, value: SettingValue, rerender: boolean | "after-motion" = false): void {
    markSave(settingId, "saving");
    const asked = Date.now();
    deps.write(settingId, value).then((updated) => {
      values = updated;
      if (rerender === "after-motion") {
        // A segmented control's thumb is still sliding: redraw once it has arrived (240 ms).
        const wait = Math.max(0, 260 - (Date.now() - asked));
        window.setTimeout(() => { renderBody(); markSave(settingId, "saved"); }, wait);
        return;
      }
      if (rerender) renderBody();
      markSave(settingId, "saved");
    }, () => {
      // The control moved because it was clicked, not because the value was stored. Rebuild
      // from what is actually on disk, then say it did not save - a switch that stays flipped
      // after a failed write claims something that is not true.
      renderBody();
      markSave(settingId, "failed");
    });
  }

  /*
   * One short line on every row, with More for the rest.
   *
   * A few descriptions are the whole manual, and three of those fill the screen. The first
   * sentence answers "what is this"; More shows the rest word for word, and the `?` beside
   * the label still has the full plain-English entry.
   */
  function describe(text: string): HTMLElement {
    const description = document.createElement("div");
    description.className = "settings-row-description";
    const { summary, more } = settingSummary(text);
    const lead = document.createElement("span");
    lead.className = "settings-row-summary";
    lead.textContent = summary;
    description.append(lead);
    if (more === null) return description;

    const rest = document.createElement("span");
    rest.className = "settings-row-more-text";
    rest.textContent = ` ${more}`;
    rest.hidden = true;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "settings-row-more";
    toggle.textContent = "More";
    toggle.setAttribute("aria-expanded", "false");
    toggle.addEventListener("click", () => {
      const open = rest.hidden;
      rest.hidden = !open;
      // A cut-off summary ends in an ellipsis; opened, the sentence reads through without it.
      lead.textContent = open && summary.endsWith("…") ? summary.slice(0, -1) : summary;
      toggle.textContent = open ? "Less" : "More";
      toggle.setAttribute("aria-expanded", String(open));
    });
    description.append(rest, " ", toggle);
    return description;
  }

  function linkRowFor(link: SettingsLink): HTMLElement {
    const row = document.createElement("div");
    row.className = "settings-row settings-link-row";
    row.dataset["settingsLink"] = link.id;
    const text = document.createElement("div");
    text.className = "settings-row-text";
    const label = document.createElement("div");
    label.className = "settings-row-label";
    label.textContent = link.label;
    text.append(label, describe(link.description));
    const open = document.createElement("button");
    open.type = "button";
    open.className = "ghost-button";
    open.textContent = link.button;
    open.addEventListener("click", () => {
      // Settings closes first: the shortcuts dialog and the rules file both want the window.
      deps.onRequestClose();
      deps.runCommand?.(link.command);
    });
    row.append(text, open);
    return row;
  }

  /*
   * "Reset this section", asked twice. The first press says how many rows it will put back;
   * the second does it. One click that silently undoes a section is too easy to hit.
   */
  function sectionReset(group: SettingGroupId): HTMLElement | null {
    if (deps.resetMany === undefined) return null;
    const resetMany = deps.resetMany;
    const rows = settingsForGroup(group).filter((setting) => setting.available);
    const ids = rows.map((setting) => setting.id);
    const changed = rows.filter((setting) => (values[setting.id] ?? setting.default) !== setting.default);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost-button settings-section-reset";
    button.dataset["resetGroup"] = group;
    button.disabled = changed.length === 0;
    button.textContent = "Reset this section";
    button.title = changed.length === 0 ? "Every setting here is at its default" : "Put this section's settings back to their defaults";
    let armed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    button.addEventListener("click", () => {
      if (!armed) {
        armed = true;
        button.dataset["armed"] = "true";
        button.textContent = `Reset ${String(changed.length)} setting${changed.length === 1 ? "" : "s"}?`;
        timer = setTimeout(() => { armed = false; delete button.dataset["armed"]; button.textContent = "Reset this section"; }, 4000);
        return;
      }
      clearTimeout(timer);
      button.disabled = true;
      void resetMany(ids).then((next) => { values = next; renderBody(); }, () => renderBody());
    });
    return button;
  }

  function rowFor(setting: Setting): HTMLElement {
    const row = document.createElement("div");
    row.className = "settings-row";
    row.dataset["settingId"] = setting.id;
    if (!setting.available) row.dataset["unavailable"] = "true";

    const text = document.createElement("div");
    text.className = "settings-row-text";

    const label = document.createElement("div");
    label.className = "settings-row-label";
    label.textContent = setting.label;

    if (!setting.available) {
      const pill = document.createElement("span");
      pill.className = "soon-pill";
      pill.textContent = "Soon";
      pill.title = "This feature is not built yet";
      label.append(pill);
    }

    /*
     * The `?`.
     *
     * Beside the label rather than at the end of the row, because at the end of the row is
     * where the control is, and a question mark next to a switch reads as a question about
     * whether to flip it. `@adcode/help` has an entry for every setting - a test fails the
     * build otherwise - so the `undefined` branch is unreachable in practice and is here
     * because a missing explanation must cost the button, never the row.
     */
    const help = helpForSetting(setting.id);
    if (help !== undefined) label.append(createHelpButton(help, popover));

    text.append(label, describe(setting.description));
    row.append(text);

    const current = values[setting.id] ?? setting.default;

    if (setting.kind === "boolean") {
      row.append(
        iosSwitch(current === true, !setting.available, (next) => {
          save(setting.id, next);
        }),
      );
    } else if (setting.kind === "text") {
      const field = document.createElement("textarea");
      field.className = "settings-text";
      field.rows = setting.multiline ? 3 : 1;
      field.placeholder = setting.placeholder;
      field.maxLength = setting.maxLength;
      field.disabled = !setting.available;
      field.value = String(current);
      field.setAttribute("aria-label", setting.label);

      /*
       * Written on blur rather than on input.
       *
       * Every keystroke here would be a disk write and, for the language-server row, a
       * round of stopping and starting subprocesses - so typing `zig: zls` would try to
       * launch `z`, then `zi`, then `zig`. Blur is when the user has finished saying it.
       */
      field.addEventListener("blur", () => {
        if (field.value === String(values[setting.id] ?? setting.default))
          return;

        save(setting.id, field.value);
      });

      row.classList.add("settings-row-stacked");
      row.append(field);
    } else if (setting.id === "adcode.appearance.theme") {
      /*
       * The one enum that is shown rather than listed.
       *
       * "Light" and "Dark" are guessable; "Midnight" is not, and neither is what
       * "System" resolves to on this machine. Four words in a segmented control ask
       * somebody to click each one to find out - which is fine once and irritating
       * every time after. Each card draws the window it produces instead.
       */
      row.classList.add("settings-row-stacked");
      row.append(
        themePicker(
          setting.options,
          String(current),
          !setting.available,
          (next) => {
            save(setting.id, next, true);
          },
        ),
      );
    } else {
      row.classList.add("settings-row-stacked");
      row.append(
        segmented(setting.options, String(current), !setting.available, (next) => {
          save(setting.id, next, "after-motion");
        }),
      );
    }

    return row;
  }

  let looksCard: LooksCard | null = null;
  function looks(): LooksCard | null {
    if (deps.looks === undefined || deps.resetMany === undefined) return null;
    const resetMany = deps.resetMany;
    looksCard ??= createLooksCard({
      ...deps.looks,
      values: () => values,
      write: (id, value) => deps.write(id, value),
      resetMany,
      changed: (next) => { values = next; renderBody(); },
    });
    return looksCard;
  }

  function renderBody(): void {
    body.replaceChildren();

    // Found by label, by the help entry that explains a row, and by its feature's keywords.
    const found = searchSettingRows(query);
    const matches = new Set(found.map((setting) => setting.id));
    const links = searchSettingsLinks(query, deps.web === true);
    const searching = query.trim().length > 0;
    let shown = 0;
    layout.dataset["searching"] = String(searching);
    // The sidebar says where the matches are while searching, and which section is open otherwise.
    for (const [id, button] of navButtons) {
      const hits = found.filter((setting) => setting.group === id).length + links.filter((link) => link.group === id).length;
      const count = button.querySelector<HTMLElement>(".settings-nav-count")!;
      count.textContent = searching && hits > 0 ? String(hits) : "";
      button.dataset["empty"] = String(searching && hits === 0);
      if (!searching && id === activeGroup) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }

    for (const group of GROUPS) {
      if (!searching && group.id !== activeGroup) continue;
      const inGroup = found.filter(
        (setting) => setting.group === group.id,
      );
      const linksHere = links.filter((link) => link.group === group.id);
      if (inGroup.length === 0 && linksHere.length === 0) continue;

      const section = document.createElement("section");
      section.className = "settings-group";
      section.dataset["group"] = group.id;

      const heading = document.createElement("h2");
      heading.className = "settings-group-title";
      heading.textContent = group.title;

      // Reset this section, beside the heading - not while searching, when a section shows
      // only some of its rows and "this section" would reset rows nobody can see.
      const reset = searching ? null : sectionReset(group.id);
      const head = document.createElement("div");
      head.className = "settings-group-head";
      head.append(heading);
      if (reset !== null) head.append(reset);

      const caption = document.createElement("p");
      caption.className = "settings-group-caption";
      caption.textContent = group.caption;

      const list = document.createElement("div");
      list.className = "inset-list";

      for (const setting of inGroup) {
        if (!matches.has(setting.id)) continue;
        list.append(rowFor(setting));
        shown += 1;
      }
      for (const link of linksHere) {
        list.append(linkRowFor(link));
        shown += 1;
      }

      section.append(head, caption);
      // Saved looks lead Appearance: the whole section, kept under a name.
      const card = group.id === "appearance" && !searching ? looks() : null;
      if (card !== null) { card.refresh(); section.append(card.element); }
      section.append(list);

      // The AI group carries the onboarding §5.2 requires, but only when the user is not
      // filtering - a search for "minimap" should not surface MCP setup.
      if (
        group.id === "ai" &&
        deps.mcpConnection !== undefined &&
        query.trim().length === 0
      ) {
        section.append(connectionCard(deps.mcpConnection));
      }

      body.append(section);
    }

    if (shown === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-hint";
      empty.textContent = `Nothing matches “${query}”.`;
      body.append(empty);
    }
  }

  const targetLifecycle = createSettingsTargetLifecycle({
    render: renderBody,
    reveal(settingId): void {
      const row = body.querySelector(
        `[data-setting-id="${CSS.escape(settingId)}"]`,
      );
      if (!(row instanceof HTMLElement)) return;

      row.scrollIntoView({
        block: "center",
        behavior:
          document.documentElement.dataset["reducedMotion"] === "true"
            ? "auto"
            : "smooth",
      });
      row.dataset["highlight"] = "true";
      row.tabIndex = -1;
      row.focus({ preventScroll: true });
      window.setTimeout(() => delete row.dataset["highlight"], 1600);
    },
  });

  const api: SettingsView = {
    element: sheet,
    shown(): void {
      if (open) return;
      open = true;

      void showVersion();
      targetLifecycle.shown(async () => {
        values = await deps.read();
      });

      sheet.dataset["state"] = "open";
      search.focus({ preventScroll: true });
    },

    openAt(settingId: string): void {
      // Clearing any search first, or the row being jumped to may be filtered out - and a
      // jump that lands nowhere is worse than not offering one.
      query = "";
      search.value = "";
      const group = searchSettingRows("").find((setting) => setting.id === settingId)?.group;
      if (group !== undefined) activeGroup = group;
      targetLifecycle.openAt(settingId);
    },

    hidden(): void {
      open = false;
      targetLifecycle.hidden();
      popover.close();
      delete sheet.dataset["state"];
    },

    isOpen: () => open,

    saveLook(): void {
      query = "";
      search.value = "";
      activeGroup = "appearance";
      renderBody();
      looks()?.startSave();
    },

    resetLook(): Promise<boolean> {
      return looks()?.resetToOriginal() ?? Promise.resolve(false);
    },
  };

  return api;
}
