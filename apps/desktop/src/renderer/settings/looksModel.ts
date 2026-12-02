/**
 * Looks: how ADCode looks, saved under a name, switched between, shared, and reset.
 *
 * A look is every Appearance setting that differs from its default (theme, density, fonts,
 * zoom, text size, motion, the assistant's face and reply style...) plus the colours of the mod
 * theme that was on, if one was - the colours a person had the chat make with
 * `customize_adcode`. Using a look sets every Appearance setting (the ones it does not name go
 * back to their defaults) and turns that mod theme on, so a look comes back exactly as it was
 * saved. Reset to original is the empty look: defaults, and no mod theme.
 *
 * A share code is the look as text (`ADLOOK1:` and base64 JSON), so it travels in a chat
 * message or an email. Reading one back is strict - only Appearance settings, only values
 * their setting accepts, only the theme tokens and hex colours a plugin theme may use - since
 * a code from somebody else is somebody else's data.
 *
 * Pure: no DOM, no storage. looksCard.ts draws it; the tests read it.
 */
import { THEME_TOKENS } from "@adcode/community";
import { SETTINGS_SCHEMA, isValidSettingValue, type Setting, type SettingValue } from "@adcode/settings";

export const LOOK_CODE_PREFIX = "ADLOOK1:";
/** The id of the mod theme a look installs; one, reused, so looks never pile up as plugins. */
export const LOOK_THEME_ID = "mod-saved-look";
export const MAX_LOOKS = 24;
const NAME_MAX = 40;
const HEX = /^#[0-9a-f]{3,8}$/i;

export interface LookTheme {
  readonly name: string;
  readonly tokens: Readonly<Record<string, string>>;
}

export interface Look {
  readonly id: string;
  readonly name: string;
  readonly savedAt: number;
  /** Appearance settings that differ from their defaults. */
  readonly settings: Readonly<Record<string, SettingValue>>;
  readonly theme: LookTheme | null;
}

export class LookCodeError extends Error {}

/** Every Appearance setting a look sets - available ones only, as Settings shows them. */
export function lookSettings(): readonly Setting[] {
  return SETTINGS_SCHEMA.filter((setting) => setting.group === "appearance" && setting.available);
}

export function cleanLookName(raw: string): string {
  return raw.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}

function cleanTheme(raw: unknown): LookTheme | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as { name?: unknown; tokens?: unknown };
  if (typeof record.tokens !== "object" || record.tokens === null) return null;
  const tokens: Record<string, string> = {};
  for (const [token, value] of Object.entries(record.tokens as Record<string, unknown>)) {
    if ((THEME_TOKENS as readonly string[]).includes(token) && typeof value === "string" && HEX.test(value)) tokens[token] = value.toLowerCase();
  }
  if (Object.keys(tokens).length === 0) return null;
  const name = typeof record.name === "string" ? cleanLookName(record.name) : "";
  return { name: name.length >= 2 ? name : "Saved colours", tokens };
}

function cleanSettings(raw: unknown): Record<string, SettingValue> {
  const out: Record<string, SettingValue> = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const setting of lookSettings()) {
    const value = (raw as Record<string, unknown>)[setting.id];
    if (value !== undefined && isValidSettingValue(setting, value) && value !== setting.default) out[setting.id] = value;
  }
  return out;
}

/** The look on screen now: the settings' values and the mod theme that is on (or none). */
export function captureLook(name: string, values: Readonly<Record<string, SettingValue>>, theme: LookTheme | null, now: number, id = `look-${now.toString(36)}`): Look {
  return { id, name: cleanLookName(name) || "My look", savedAt: now, settings: cleanSettings(values), theme: cleanTheme(theme) };
}

/** What using a look writes: a value for every Appearance setting - the look's, else the default. */
export function lookValues(look: Pick<Look, "settings">): Record<string, SettingValue> {
  const out: Record<string, SettingValue> = {};
  for (const setting of lookSettings()) out[setting.id] = look.settings[setting.id] ?? setting.default;
  return out;
}

/** Whether the screen shows this look now: same settings, same colours. */
export function sameLook(a: Pick<Look, "settings" | "theme">, b: Pick<Look, "settings" | "theme">): boolean {
  const settings = (look: Pick<Look, "settings">): string => JSON.stringify(Object.entries(lookValues(look)).sort(([x], [y]) => x.localeCompare(y)));
  const colours = (look: Pick<Look, "theme">): string => JSON.stringify(Object.entries(look.theme?.tokens ?? {}).sort(([x], [y]) => x.localeCompare(y)));
  return settings(a) === settings(b) && colours(a) === colours(b);
}

/** The mod theme manifest that puts a look's colours on, for `community.installLocal`. */
export function lookThemeManifest(look: Pick<Look, "name" | "theme">): string | null {
  if (look.theme === null) return null;
  return JSON.stringify({
    format: 1,
    id: LOOK_THEME_ID,
    name: `Look: ${look.name}`.slice(0, 60),
    version: "1.0.0",
    description: `The colours of your saved look "${look.name}". Settings > Appearance > Your looks switches it.`.slice(0, 300),
    icon: "🎨",
    category: "themes",
    tags: ["look"],
    contributes: { theme: { name: (look.theme.name.length >= 2 ? look.theme.name : "Saved colours").slice(0, 40), tokens: look.theme.tokens } },
  });
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64(code: string): string {
  const padded = code.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(code.length / 4) * 4, "=");
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)));
}

/** A look as text to send someone. */
export function lookCode(look: Pick<Look, "name" | "settings" | "theme">): string {
  return LOOK_CODE_PREFIX + toBase64(JSON.stringify({ format: 1, name: look.name, settings: look.settings, theme: look.theme }));
}

/** A pasted share code as a look of this person's, or a LookCodeError saying what is wrong with it. */
export function readLookCode(text: string, now: number): Look {
  const code = text.trim().split(/\s+/).find((part) => part.startsWith(LOOK_CODE_PREFIX));
  if (code === undefined) throw new LookCodeError(`That is not a look's share code. Codes start with ${LOOK_CODE_PREFIX}`);
  if (code.length > 20_000) throw new LookCodeError("That code is too long to be a look.");
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64(code.slice(LOOK_CODE_PREFIX.length)));
  } catch {
    throw new LookCodeError("That code is damaged - copy all of it, from ADLOOK1: to the end.");
  }
  if (typeof raw !== "object" || raw === null || (raw as { format?: unknown }).format !== 1) throw new LookCodeError("That look was made by a newer ADCode. Update ADCode, then paste it again.");
  const record = raw as { name?: unknown; settings?: unknown; theme?: unknown };
  return captureLook(typeof record.name === "string" ? record.name : "Shared look", lookValues({ settings: cleanSettings(record.settings) }), cleanTheme(record.theme), now);
}

/** The saved list as stored, read back defensively: a bad entry is dropped, not fatal. */
export function readSavedLooks(raw: string | null): Look[] {
  if (raw === null) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const looks: Look[] = [];
  for (const entry of parsed.slice(0, MAX_LOOKS)) {
    if (typeof entry !== "object" || entry === null) continue;
    const one = entry as Partial<Look>;
    if (typeof one.id !== "string" || typeof one.name !== "string" || typeof one.savedAt !== "number") continue;
    looks.push({ id: one.id, name: cleanLookName(one.name) || "My look", savedAt: one.savedAt, settings: cleanSettings(one.settings), theme: cleanTheme(one.theme) });
  }
  return looks;
}

/** A look added to the list: newest first, a same-named one replaced, never more than MAX_LOOKS. */
export function withLook(looks: readonly Look[], look: Look): Look[] {
  return [look, ...looks.filter((one) => one.name.toLowerCase() !== look.name.toLowerCase() && one.id !== look.id)].slice(0, MAX_LOOKS);
}

/** Two colours for a look's swatch: its background and accent, from its colours or its theme setting. */
export function lookSwatch(look: Pick<Look, "settings" | "theme">): { readonly background: string; readonly accent: string; readonly text: string } {
  const theme = String(look.settings["adcode.appearance.theme"] ?? "dark");
  const base = theme === "light" ? { background: "#f4f2ee", accent: "#26241f", text: "#1d1c1a" }
    : theme === "midnight" ? { background: "#000000", accent: "#f1f3f3", text: "#f1f3f3" }
      : { background: "#161616", accent: "#ededed", text: "#ededed" };
  const tokens = look.theme?.tokens ?? {};
  return {
    background: tokens["--bg-app"] ?? tokens["--bg-workbench"] ?? base.background,
    accent: tokens["--accent"] ?? base.accent,
    text: tokens["--text-primary"] ?? base.text,
  };
}
