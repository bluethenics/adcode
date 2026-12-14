import { useSyncExternalStore } from "react";

export type TrackedFeatureCategory =
  | "remote"
  | "processes"
  | "composer"
  | "navigation"
  | "git"
  | "terminal"
  | "preview"
  | "agents"
  | "workflows";

export interface TrackedModelEntry {
  readonly id: string;
  readonly provider: string;
  readonly count: number;
  readonly lastUsedAt: number;
}

export interface TrackedCliEntry {
  readonly id: string;
  readonly count: number;
  readonly lastUsedAt: number;
}

export interface TrackedFeatureEntry {
  readonly id: string;
  readonly category: TrackedFeatureCategory;
  readonly count: number;
  readonly lastUsedAt: number;
}

export interface ProductUsageTrackerSnapshot {
  readonly version: 1;
  readonly startedAt: number;
  readonly models: Readonly<Record<string, TrackedModelEntry>>;
  readonly clis: Readonly<Record<string, TrackedCliEntry>>;
  readonly features: Readonly<Record<string, TrackedFeatureEntry>>;
}

const STORAGE_KEY = "adcode:product-usage-tracker:v1";
const UPDATE_EVENT = "adcode:product-usage-tracker:updated";
const MAX_ENTRIES_PER_BUCKET = 250;

const EMPTY_SNAPSHOT: ProductUsageTrackerSnapshot = Object.freeze({
  version: 1,
  startedAt: 0,
  models: {},
  clis: {},
  features: {},
});

let cachedRaw: string | null = null;
let cachedSnapshot: ProductUsageTrackerSnapshot = EMPTY_SNAPSHOT;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeId(raw: string): string {
  return raw.trim().slice(0, 120);
}

function pruneBucket<T extends { readonly count: number; readonly lastUsedAt: number }>(
  bucket: Record<string, T>,
): Record<string, T> {
  const entries = Object.entries(bucket);
  if (entries.length <= MAX_ENTRIES_PER_BUCKET) return bucket;
  entries.sort(([, a], [, b]) => b.count - a.count || b.lastUsedAt - a.lastUsedAt);
  return Object.fromEntries(entries.slice(0, MAX_ENTRIES_PER_BUCKET));
}

function parseSnapshot(raw: string | null): ProductUsageTrackerSnapshot {
  if (!raw) return EMPTY_SNAPSHOT;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) return EMPTY_SNAPSHOT;
    return {
      version: 1,
      startedAt: typeof parsed.startedAt === "number" ? parsed.startedAt : Date.now(),
      models: isRecord(parsed.models) ? (parsed.models as Record<string, TrackedModelEntry>) : {},
      clis: isRecord(parsed.clis) ? (parsed.clis as Record<string, TrackedCliEntry>) : {},
      features: isRecord(parsed.features)
        ? (parsed.features as Record<string, TrackedFeatureEntry>)
        : {},
    };
  } catch {
    return EMPTY_SNAPSHOT;
  }
}

export function readProductUsageTracker(): ProductUsageTrackerSnapshot {
  if (typeof window === "undefined") return EMPTY_SNAPSHOT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    cachedSnapshot = parseSnapshot(raw);
    return cachedSnapshot;
  } catch {
    return EMPTY_SNAPSHOT;
  }
}

function writeSnapshot(next: ProductUsageTrackerSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedSnapshot = next;
    window.dispatchEvent(new Event(UPDATE_EVENT));
  } catch {
    // Ignore quota or private-mode storage errors; analytics must never disrupt UX.
  }
}

export function trackCliUsage(provider: string): void {
  const normalizedProvider = normalizeId(provider).toLowerCase();
  if (!normalizedProvider) return;
  const now = Date.now();
  const current = readProductUsageTracker();
  const existing = current.clis[normalizedProvider];
  const clis = pruneBucket({
    ...current.clis,
    [normalizedProvider]: {
      id: normalizedProvider,
      count: (existing?.count ?? 0) + 1,
      lastUsedAt: now,
    },
  });
  writeSnapshot({
    version: 1,
    startedAt: current.startedAt || now,
    models: current.models,
    clis,
    features: current.features,
  });
}

export function trackModelUsage(model: string, provider: string): void {
  const normalizedModel = normalizeId(model);
  const normalizedProvider = normalizeId(provider).toLowerCase() || "unknown";
  if (!normalizedModel) return;
  const now = Date.now();
  const current = readProductUsageTracker();
  const key = `${normalizedProvider}:${normalizedModel}`;
  const existingModel = current.models[key];
  const existingCli = current.clis[normalizedProvider];
  const models = pruneBucket({
    ...current.models,
    [key]: {
      id: normalizedModel,
      provider: normalizedProvider,
      count: (existingModel?.count ?? 0) + 1,
      lastUsedAt: now,
    },
  });
  const clis = pruneBucket({
    ...current.clis,
    [normalizedProvider]: {
      id: normalizedProvider,
      count: (existingCli?.count ?? 0) + 1,
      lastUsedAt: now,
    },
  });
  writeSnapshot({
    version: 1,
    startedAt: current.startedAt || now,
    models,
    clis,
    features: current.features,
  });
}

export function trackFeatureUsage(featureId: string, category: TrackedFeatureCategory): void {
  const normalizedId = normalizeId(featureId);
  if (!normalizedId) return;
  const now = Date.now();
  const current = readProductUsageTracker();
  const existing = current.features[normalizedId];
  const features = pruneBucket({
    ...current.features,
    [normalizedId]: {
      id: normalizedId,
      category,
      count: (existing?.count ?? 0) + 1,
      lastUsedAt: now,
    },
  });
  writeSnapshot({
    version: 1,
    startedAt: current.startedAt || now,
    models: current.models,
    clis: current.clis,
    features,
  });
}

export function resetProductUsageTracker(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    cachedRaw = null;
    cachedSnapshot = EMPTY_SNAPSHOT;
    window.dispatchEvent(new Event(UPDATE_EVENT));
  } catch {
    // Ignore storage removal errors.
  }
}

function subscribeTracker(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) onChange();
  };
  window.addEventListener(UPDATE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(UPDATE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useProductUsageTracker(): ProductUsageTrackerSnapshot {
  return useSyncExternalStore(subscribeTracker, readProductUsageTracker, () => EMPTY_SNAPSHOT);
}
