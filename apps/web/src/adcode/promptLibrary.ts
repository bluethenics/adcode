import { Schema } from "effect";
import { useSyncExternalStore } from "react";

const prompt = Schema.Struct({
  title: Schema.String,
  text: Schema.String,
  slot: Schema.optionalKey(Schema.String),
  pinned: Schema.optionalKey(Schema.Boolean),
});
const pack = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  version: Schema.String,
  plugin: Schema.Boolean,
  prompts: Schema.Array(prompt),
});
export type PromptPack = typeof pack.Type;
export type PromptText = typeof prompt.Type;
const decodePacks = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(pack)));
const storageKey = "adcode.promptLibrary.v1";

const changed = "adcode:prompts-changed";
let snapshot: readonly PromptPack[] | null | undefined;

function current() {
  if (snapshot === undefined) {
    try {
      snapshot = readPrompts();
    } catch {
      snapshot = null;
    }
  }
  return snapshot;
}

function subscribe(notify: () => void) {
  const refresh = (event: Event) => {
    if (event instanceof StorageEvent && event.key && event.key !== storageKey) return;
    snapshot = undefined;
    notify();
  };
  snapshot = undefined;
  window.addEventListener(changed, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(changed, refresh);
    window.removeEventListener("storage", refresh);
  };
}

export function usePromptLibrary() {
  return useSyncExternalStore(subscribe, current, () => null);
}

function readPrompts() {
  const raw = localStorage.getItem(storageKey);
  return raw ? decodePacks(raw) : [];
}

export function savePrompts(id: string, next?: PromptPack) {
  const packs = readPrompts().filter((pack) => pack.id !== id);
  if (next) packs.unshift(next);
  localStorage.setItem(storageKey, JSON.stringify(packs));
  window.dispatchEvent(new Event(changed));
}
