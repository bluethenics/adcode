/**
 * "Your looks", at the top of Settings > Appearance (looksModel.ts holds the rules).
 *
 * Each saved look is a tile with its colours as a swatch: Use puts it on, Share copies a code
 * anyone can paste into their own ADCode, the bin removes it. Under the tiles: Save this look
 * (a name, then Enter), Add a shared look (paste a code), and Reset to original - every
 * Appearance setting back to its default and any mod colours off, asked first.
 *
 * The list lives in this window's local storage, shared by every window of this ADCode. Mod
 * colours go through the plugin installer (`community`), the same door customize_adcode uses;
 * where that door is missing (an older bridge), looks still carry their settings.
 */
import { Check, Copy, Palette, Plus, RotateCcw, Trash2 } from "lucide";
import type { SettingValue } from "@adcode/settings";
import type { CommunityApi } from "../../shared/community.ts";
import { activeTheme } from "../community/communityModel.ts";
import { createIcon } from "../workbench/icons.ts";
import {
  LOOK_THEME_ID,
  LookCodeError,
  captureLook,
  cleanLookName,
  lookCode,
  lookSettings,
  lookSwatch,
  lookThemeManifest,
  readLookCode,
  readSavedLooks,
  sameLook,
  withLook,
  type Look,
  type LookTheme,
} from "./looksModel.ts";

export const LOOKS_STORAGE_KEY = "adcode.looks.v1";

export interface LooksDeps {
  /** The settings as they are now. */
  readonly values: () => Readonly<Record<string, SettingValue>>;
  readonly write: (id: string, value: SettingValue) => Promise<Record<string, SettingValue>>;
  readonly resetMany: (ids: readonly string[]) => Promise<Record<string, SettingValue>>;
  /** Settings changed here: the view redraws its rows. */
  readonly changed: (values: Record<string, SettingValue>) => void;
  readonly community: Pick<CommunityApi, "installed" | "installLocal" | "setEnabled"> | null;
  readonly copy: (text: string) => Promise<void>;
  readonly confirm: (title: string, body: string, confirmLabel: string) => Promise<boolean>;
  readonly storage?: Pick<Storage, "getItem" | "setItem">;
  readonly now?: () => number;
}

export interface LooksCard {
  readonly element: HTMLElement;
  /** Redraw which look is on, after settings changed elsewhere. */
  refresh(): void;
  /** Open the name box (the palette's Appearance: Save This Look). */
  startSave(): void;
  /** Every Appearance setting back to its default and mod colours off - asked first. */
  resetToOriginal(): Promise<boolean>;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, className: string, icon?: Parameters<typeof createIcon>[0]): HTMLButtonElement {
  const node = el("button", className);
  node.type = "button";
  if (icon !== undefined) node.append(createIcon(icon));
  node.append(el("span", "", label));
  return node;
}

/** One theme mod on at a time: which one, with its colours. */
async function currentTheme(community: LooksDeps["community"]): Promise<LookTheme | null> {
  if (community === null) return null;
  const theme = activeTheme(await community.installed().catch(() => []));
  return theme === null ? null : { name: theme.name, tokens: theme.tokens };
}

export function createLooksCard(deps: LooksDeps): LooksCard {
  const storage = deps.storage ?? window.localStorage;
  const now = deps.now ?? Date.now;
  const read = (): Look[] => {
    try { return readSavedLooks(storage.getItem(LOOKS_STORAGE_KEY)); } catch { return []; }
  };
  const store = (looks: readonly Look[]): void => {
    try { storage.setItem(LOOKS_STORAGE_KEY, JSON.stringify(looks)); } catch { /* full or blocked: the list stays as drawn */ }
  };

  const card = el("section", "looks-card");
  card.setAttribute("aria-labelledby", "looks-title");
  const head = el("div", "looks-head");
  const title = el("h3", "looks-title", "Your looks");
  title.id = "looks-title";
  head.append(title, el("p", "looks-caption", "Save how ADCode looks now - theme, fonts, sizes, the assistant's face and any colours you made with the chat - switch between looks, or share one."));

  const list = el("div", "looks-list");
  list.setAttribute("role", "list");
  const empty = el("p", "looks-empty", "No saved looks yet. Set things up below, then Save this look.");

  const actions = el("div", "looks-actions");
  const save = button("Save this look", "looks-action looks-save", Plus);
  const add = button("Add a shared look", "looks-action looks-add", Palette);
  const reset = button("Reset to original", "looks-action looks-reset", RotateCcw);
  reset.title = "Every Appearance setting back to its default, and colours from mods off";
  actions.append(save, add, reset);

  const saveForm = el("form", "looks-form looks-save-form");
  saveForm.hidden = true;
  const nameInput = el("input", "ad-field looks-input");
  nameInput.placeholder = "Name this look - e.g. Late night";
  nameInput.maxLength = 40;
  nameInput.setAttribute("aria-label", "Look name");
  const saveGo = button("Save", "looks-action looks-primary");
  saveGo.type = "submit";
  const saveCancel = button("Cancel", "looks-action");
  saveForm.append(nameInput, saveGo, saveCancel);

  const addForm = el("form", "looks-form looks-add-form");
  addForm.hidden = true;
  const codeInput = el("input", "ad-field looks-input");
  codeInput.placeholder = "Paste a share code - ADLOOK1:…";
  codeInput.setAttribute("aria-label", "Share code");
  codeInput.spellcheck = false;
  const addGo = button("Add", "looks-action looks-primary");
  addGo.type = "submit";
  const addCancel = button("Cancel", "looks-action");
  addForm.append(codeInput, addGo, addCancel);

  const status = el("p", "looks-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  card.append(head, list, empty, actions, saveForm, addForm, status);

  let theme: LookTheme | null = null;
  let busy = false;
  let statusTimer: ReturnType<typeof setTimeout> | undefined;

  function say(text: string, tone: "info" | "error" = "info"): void {
    clearTimeout(statusTimer);
    status.textContent = text;
    status.dataset["tone"] = tone;
    if (text !== "") statusTimer = setTimeout(() => { status.textContent = ""; }, 6000);
  }

  function showForm(which: "save" | "add" | null): void {
    saveForm.hidden = which !== "save";
    addForm.hidden = which !== "add";
    save.setAttribute("aria-expanded", String(which === "save"));
    add.setAttribute("aria-expanded", String(which === "add"));
    if (which === "save") { nameInput.value = ""; nameInput.focus(); }
    if (which === "add") { codeInput.value = ""; codeInput.focus(); }
  }

  const onScreen = (): Look => captureLook("", deps.values(), theme, now());

  function paint(): void {
    const looks = read();
    const current = onScreen();
    list.replaceChildren(...looks.map((look) => tile(look, sameLook(look, current))));
    empty.hidden = looks.length > 0;
    list.hidden = looks.length === 0;
  }

  function tile(look: Look, on: boolean): HTMLElement {
    const item = el("div", "looks-tile");
    item.setAttribute("role", "listitem");
    item.dataset["current"] = String(on);
    const swatch = el("span", "looks-swatch");
    const colours = lookSwatch(look);
    swatch.style.setProperty("--look-bg", colours.background);
    swatch.style.setProperty("--look-accent", colours.accent);
    swatch.style.setProperty("--look-text", colours.text);
    swatch.setAttribute("aria-hidden", "true");
    const words = el("div", "looks-words");
    words.append(el("span", "looks-name", look.name), el("span", "looks-meta", on ? "On now" : `${String(Object.keys(look.settings).length)} setting${Object.keys(look.settings).length === 1 ? "" : "s"}${look.theme === null ? "" : " · own colours"}`));
    const use = button(on ? "On" : "Use", "looks-action looks-use", on ? Check : undefined);
    use.disabled = on;
    use.setAttribute("aria-label", on ? `${look.name} is on` : `Use ${look.name}`);
    use.addEventListener("click", () => void apply(look));
    const share = el("button", "looks-icon");
    share.type = "button";
    share.title = "Copy a share code";
    share.setAttribute("aria-label", `Copy ${look.name}'s share code`);
    share.append(createIcon(Copy));
    share.addEventListener("click", () => {
      void deps.copy(lookCode(look)).then(
        () => { share.dataset["copied"] = "true"; setTimeout(() => delete share.dataset["copied"], 1400); say(`Copied ${look.name}'s share code. Anyone can paste it into Add a shared look.`); },
        () => say("The share code could not be copied.", "error"),
      );
    });
    const remove = el("button", "looks-icon looks-remove");
    remove.type = "button";
    remove.title = "Delete this look";
    remove.setAttribute("aria-label", `Delete ${look.name}`);
    remove.append(createIcon(Trash2));
    remove.addEventListener("click", () => {
      store(read().filter((one) => one.id !== look.id));
      paint();
      say(`Deleted ${look.name}. What is on screen did not change.`);
    });
    item.append(swatch, words, use, share, remove);
    return item;
  }

  /** The mod colours: other theme mods off, and this look's colours on (or none). */
  async function applyTheme(next: LookTheme | null, name: string): Promise<void> {
    const community = deps.community;
    if (community === null) return;
    const installed = await community.installed();
    for (const one of installed) {
      if (one.enabled && one.manifest.contributes.theme !== null && one.manifest.id !== LOOK_THEME_ID) await community.setEnabled(one.manifest.id, false);
    }
    const manifest = lookThemeManifest({ name, theme: next });
    if (manifest !== null) {
      await community.installLocal(manifest);
      await community.setEnabled(LOOK_THEME_ID, true);
    } else if (installed.some((one) => one.manifest.id === LOOK_THEME_ID && one.enabled)) {
      await community.setEnabled(LOOK_THEME_ID, false);
    }
    theme = next;
  }

  /** Every Appearance setting to the look's value or its default, then its colours. */
  async function applySettings(look: Pick<Look, "settings">): Promise<void> {
    const named = new Set(Object.keys(look.settings));
    let values = await deps.resetMany(lookSettings().map((setting) => setting.id).filter((id) => !named.has(id)));
    for (const [id, value] of Object.entries(look.settings)) values = await deps.write(id, value);
    deps.changed(values);
  }

  async function apply(look: Look): Promise<void> {
    if (busy) return;
    busy = true;
    card.dataset["busy"] = "true";
    try {
      await applySettings(look);
      await applyTheme(look.theme, look.name).catch(() => { say(`${look.name}'s settings are on; its colours could not be turned on here.`, "error"); });
      paint();
      if (status.dataset["tone"] !== "error") say(`${look.name} is on.`);
    } catch (error) {
      say(error instanceof Error ? error.message : "That look could not be put on.", "error");
    } finally {
      busy = false;
      delete card.dataset["busy"];
    }
  }

  saveForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = cleanLookName(nameInput.value);
    if (name === "") { say("Give the look a name first.", "error"); nameInput.focus(); return; }
    void currentTheme(deps.community).then((now_) => {
      theme = now_;
      const replaced = read().some((one) => one.name.toLowerCase() === name.toLowerCase());
      store(withLook(read(), captureLook(name, deps.values(), now_, now())));
      showForm(null);
      paint();
      say(replaced ? `Updated ${name} to what is on screen now.` : `Saved ${name}. Change anything you like - Use brings it back.`);
    });
  });
  saveCancel.addEventListener("click", () => showForm(null));

  addForm.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const look = readLookCode(codeInput.value, now());
      store(withLook(read(), look));
      showForm(null);
      paint();
      say(`Added ${look.name}. Press Use to put it on.`);
    } catch (error) {
      say(error instanceof LookCodeError ? error.message : "That code could not be read.", "error");
      codeInput.focus();
    }
  });
  addCancel.addEventListener("click", () => showForm(null));
  for (const form of [saveForm, addForm]) {
    form.addEventListener("keydown", (event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); showForm(null); } });
  }

  save.addEventListener("click", () => showForm(saveForm.hidden ? "save" : null));
  add.addEventListener("click", () => showForm(addForm.hidden ? "add" : null));

  async function resetToOriginal(): Promise<boolean> {
    const sure = await deps.confirm(
      "Reset how ADCode looks?",
      "Every Appearance setting goes back to its default, and colours from mods are turned off (the mods stay installed). Your saved looks stay here - Use brings any of them back.",
      "Reset to original",
    );
    if (!sure) return false;
    await applySettings({ settings: {} });
    await applyTheme(null, "").catch(() => undefined);
    paint();
    say("ADCode looks as it did when you installed it.");
    return true;
  }
  reset.addEventListener("click", () => void resetToOriginal());

  void currentTheme(deps.community).then((now_) => { theme = now_; paint(); });
  paint();

  return {
    element: card,
    refresh() {
      void currentTheme(deps.community).then((now_) => { theme = now_; paint(); });
    },
    startSave() {
      showForm("save");
      card.scrollIntoView({ block: "nearest" });
    },
    resetToOriginal,
  };
}
