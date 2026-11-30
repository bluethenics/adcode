/**
 * Clicks on partner cards, per network, for the admin (2026-11-29).
 *
 * Until now ADCode counted the cards each partner showed ("Seen, 24 h") but never the clicks:
 * those lived only in each partner's own dashboard, so nobody here could tell which partner or
 * which placement people actually acted on. The sponsored page now reports a click when a
 * person clicks a card's link - a real, trusted click, once per card (apps/web
 * /sponsored/chat) - and the desktop app reports a click on an ADtention line the same way.
 *
 * Counts only, never money: nobody is credited or charged from them, and they decide nothing
 * automatically. The report has no sign-in (the sponsored page has none), so it is rate limited
 * per address, takes a card id of a known shape, and counts each card once.
 */
import { NETWORK_LAYOUTS, type NetworkLayout } from "./networkImpressions.ts";

/** Every network whose clicks are counted: the card partners, Gravity's card and ADtention's line. */
export const CLICK_NETWORKS = ["zeekend", "imprezia", "gravity", "adtention"] as const;
export type ClickNetwork = (typeof CLICK_NETWORKS)[number];

export interface NetworkClick {
  /** One id per card shown: the page's own random id for that card, or ADtention's impression id. */
  readonly cardId: string;
  readonly network: ClickNetwork;
  readonly layout: NetworkLayout;
}

export interface NetworkClicked { readonly last1d: number; readonly last7d: number }

export interface NetworkClickStore {
  /** False when the card's click was already counted. */
  record(click: NetworkClick, at: number): Promise<boolean>;
  /** Each network's clicks in the last day and week. */
  summary(now: number): Promise<Readonly<Record<string, NetworkClicked>>>;
}

/** Clicks per address per minute: a person clicks a handful of cards an hour, not a minute. */
export const SPONSORED_CLICKS_PER_MINUTE = 10;

const CARD_ID = /^[A-Za-z0-9_-]{8,80}$/;

/** The page's report, or null when it is not one. */
export function parseNetworkClick(raw: unknown): NetworkClick | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const cardId = value["cardId"];
  const network = value["network"];
  const layout = value["layout"];
  if (typeof cardId !== "string" || !CARD_ID.test(cardId)) return null;
  if (!(CLICK_NETWORKS as readonly unknown[]).includes(network)) return null;
  return {
    cardId,
    network: network as ClickNetwork,
    layout: (NETWORK_LAYOUTS as readonly unknown[]).includes(layout) ? (layout as NetworkLayout) : "reply",
  };
}

/** Clicks as a share of cards seen, as the admin reads it: null when nothing was seen. */
export function clickThroughRate(clicks: number, seen: number): number | null {
  return seen > 0 ? clicks / seen : null;
}

const DAY_MS = 86_400_000;

/** In memory, for tests and the local server. */
export function createMemoryNetworkClickStore(): NetworkClickStore {
  const rows = new Map<string, { network: ClickNetwork; at: number }>();
  return {
    async record(click, at) {
      const key = `${click.network}:${click.cardId}`;
      if (rows.has(key)) return false;
      rows.set(key, { network: click.network, at });
      return true;
    },
    async summary(now) {
      const out: Record<string, NetworkClicked> = {};
      for (const row of rows.values()) {
        if (row.at <= now - 7 * DAY_MS) continue;
        const clicked = out[row.network] ?? { last1d: 0, last7d: 0 };
        out[row.network] = { last1d: clicked.last1d + (row.at > now - DAY_MS ? 1 : 0), last7d: clicked.last7d + 1 };
      }
      return out;
    },
  };
}
