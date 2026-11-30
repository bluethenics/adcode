/**
 * Search for the Settings screen.
 *
 * `searchSettings` in `@adcode/settings` matches a row's own id, label and description - so
 * "tabs", "telemetry" or "hooks" found nothing, although the help entry and the feature
 * catalogue for those rows use exactly those words. A row is found here by anything a
 * person might remember about it: its label and options, the section it sits in, the help
 * entry that explains it, and the feature it belongs to (title and keywords).
 *
 * Every word of the query has to match, so adding a word narrows the list instead of
 * widening it - the behaviour of every search box people already know.
 */
import { GROUPS, SETTINGS_SCHEMA, type Setting } from "@adcode/settings";
import { HELP_ENTRIES } from "./entries/index.ts";
import { featureFor } from "./features.ts";
import type { HelpEntry } from "./types.ts";

const STOP_WORDS = new Set(["a", "an", "and", "the", "to", "of", "for", "in", "on", "my", "i", "how", "do", "can"]);

/** The words of a query, lower case, without filler. */
export function queryWords(query: string): readonly string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9+#./\\-]+/)
    .map((word) => word.replace(/^[.\-]+|[.\-]+$/g, ""))
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word));
}

/** A plural finds its singular: "tabs" finds "tab size", "hooks" finds "hook". */
function variants(word: string): readonly string[] {
  if (word.length > 4 && word.endsWith("es")) return [word, word.slice(0, -2), word.slice(0, -1)];
  if (word.length > 3 && word.endsWith("s")) return [word, word.slice(0, -1)];
  return [word];
}

/** Whether every word of the query appears in `haystack` (already lower case or not). */
export function textMatches(haystack: string, query: string): boolean {
  const words = queryWords(query);
  if (words.length === 0) return query.trim().length === 0;
  const text = haystack.toLowerCase();
  return words.every((word) => variants(word).some((form) => text.includes(form)));
}

const ENTRY_FOR_SETTING = ((): ReadonlyMap<string, HelpEntry> => {
  const map = new Map<string, HelpEntry>();
  for (const entry of HELP_ENTRIES) for (const id of entry.settingIds) if (!map.has(id)) map.set(id, entry);
  return map;
})();

/** Everything a row can be found by. */
export function settingSearchText(setting: Setting): string {
  const entry = ENTRY_FOR_SETTING.get(setting.id);
  const feature = entry === undefined ? undefined : featureFor(entry.id);
  return [
    setting.id,
    setting.label,
    setting.description,
    ...(setting.kind === "enum" ? setting.options.flatMap((option) => [option.label, option.detail ?? ""]) : []),
    GROUPS.find((group) => group.id === setting.group)?.title ?? "",
    entry?.title ?? "",
    entry?.plain ?? "",
    entry?.why ?? "",
    entry?.how ?? "",
    ...(feature?.keywords ?? []),
  ]
    .join(" ")
    .toLowerCase();
}

const TEXT = new Map<string, string>();
const textFor = (setting: Setting): string => {
  let text = TEXT.get(setting.id);
  if (text === undefined) {
    text = settingSearchText(setting);
    TEXT.set(setting.id, text);
  }
  return text;
};

/** The Settings rows a query finds, in schema order. An empty query finds every row. */
export function searchSettingRows(query: string): readonly Setting[] {
  if (query.trim().length === 0) return SETTINGS_SCHEMA;
  return SETTINGS_SCHEMA.filter((setting) => textMatches(textFor(setting), query));
}
