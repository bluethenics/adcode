/**
 * The places in the desktop app a due sponsored card may appear (2026-12-06): new chat, the
 * Running now box, the Vibe sidebar footer, and after a long terminal command. The corner
 * notification is not one of them and has no switch here.
 *
 * Two things for the administrator:
 *
 *  - A switch per place (`ad_safety_settings.places_off`, edited in Admin > Ads > Safety).
 *    Apps read it from `GET /v1/ads/places`, a route of its own: the desktop's `/v1/config`
 *    parser refuses unknown keys, so a new field there would break every released app. An
 *    app from before this route gets a 404 and keeps every place on, as it always did.
 *  - What each place showed (`ad_place_views`): the app adds `placement` to a receipt for a
 *    card drawn in a place, and the receipts route records it here after settlement, outside
 *    the money path. These are what the app reported, counted per receipt it sent, so a
 *    receipt the server refused still counts as shown; the admin card says so.
 */

export const AD_PLACES = ["new-chat", "running-now", "sidebar", "terminal"] as const;
export type AdPlace = (typeof AD_PLACES)[number];

export const AD_PLACE_LABEL: Readonly<Record<AdPlace, string>> = {
  "new-chat": "New chat",
  "running-now": "Running now box",
  sidebar: "Vibe sidebar footer",
  terminal: "After a long terminal command",
};

export const isAdPlace = (value: unknown): value is AdPlace => typeof value === "string" && (AD_PLACES as readonly string[]).includes(value);

/** The places an administrator turned off, or null when the list holds anything else. */
export function parsePlacesOff(raw: unknown): AdPlace[] | null {
  if (!Array.isArray(raw) || raw.length > AD_PLACES.length) return null;
  if (!raw.every(isAdPlace)) return null;
  return AD_PLACES.filter((place) => raw.includes(place));
}

/** What `GET /v1/ads/places` answers. */
export interface AdPlacesAnswer { readonly off: readonly AdPlace[] }

export interface AdPlaceViewRow {
  readonly uid: string;
  /** The app's own receipt id: one row per receipt, so a retried upload counts once. */
  readonly receiptId: string;
  readonly placement: AdPlace;
  readonly outcome: "impression" | "click";
  readonly at: number;
}

export interface AdPlaceFigures {
  readonly placement: AdPlace;
  readonly views1d: number;
  readonly views7d: number;
  readonly clicks7d: number;
  readonly accounts7d: number;
}

export interface AdPlaceSummary {
  readonly places: readonly AdPlaceFigures[];
  readonly countedAt: number;
}

export interface AdPlaceViewStore {
  record(rows: readonly AdPlaceViewRow[]): Promise<void>;
  summary(now: number): Promise<AdPlaceSummary>;
}

/** The rows a receipts upload carries: placed receipts that were a view or a click. */
export function placeViewRows(uid: string, receipts: readonly { receiptId: string; outcome: string; placement?: AdPlace | undefined }[], now: number): AdPlaceViewRow[] {
  const rows: AdPlaceViewRow[] = [];
  for (const receipt of receipts) {
    if (receipt.placement === undefined) continue;
    if (receipt.outcome !== "impression" && receipt.outcome !== "click") continue;
    rows.push({ uid, receiptId: receipt.receiptId, placement: receipt.placement, outcome: receipt.outcome, at: now });
  }
  return rows;
}

const DAY_MS = 86_400_000;

/** Every place, in the order the admin card shows them, from whatever rows there are. */
export function summarizePlaceViews(rows: readonly AdPlaceViewRow[], now: number): AdPlaceSummary {
  const places = AD_PLACES.map((placement): AdPlaceFigures => {
    const week = rows.filter((row) => row.placement === placement && row.at > now - 7 * DAY_MS && row.at <= now);
    return {
      placement,
      views1d: week.filter((row) => row.outcome === "impression" && row.at > now - DAY_MS).length,
      views7d: week.filter((row) => row.outcome === "impression").length,
      clicks7d: week.filter((row) => row.outcome === "click").length,
      accounts7d: new Set(week.map((row) => row.uid)).size,
    };
  });
  return { places, countedAt: now };
}

export function createMemoryAdPlaceViewStore(): AdPlaceViewStore & { readonly rows: () => readonly AdPlaceViewRow[] } {
  const rows = new Map<string, AdPlaceViewRow>();
  return {
    async record(next) { for (const row of next) { const key = `${row.uid}\u0000${row.receiptId}`; if (!rows.has(key)) rows.set(key, row); } },
    async summary(now) { return summarizePlaceViews([...rows.values()], now); },
    rows: () => [...rows.values()],
  };
}
