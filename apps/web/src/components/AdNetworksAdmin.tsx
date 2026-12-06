"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "./AuthProvider";
import { adNetworkReadiness, HOUSE_DEFAULT_VIEW_PAYOUT_MICROS, HOUSE_MAX_VIEW_PAYOUT_MICROS, CARD_MAX_PAID_PER_DAY, CARD_MAX_PAY_MICROS, CARD_PLACES, cardPay, MAX_SHARE, networkMix, parseAdNetworkConfig, type AdNetworkConfig, type AdNetworkProvider, type CardPlace, type HttpAdNetworkConfig, type NetworkMix } from "@adcode/api/src/adNetworkConfig.ts";
import type { ServedCreative } from "@adcode/api/src/contract.ts";
import { CountryPayEditor } from "./CountryPayEditor";
import { fromDrafts, toDraft, type CountryPayDraft } from "../lib/countryCardPay";
import "./adNetworksAdmin.css";

/** keyMode: which Imprezia or Zeekend environment the saved key belongs to, read on the server. The key itself never comes back. */
export interface AdNetworkView extends AdNetworkConfig { keyConfigured: boolean; readiness: string; keyMode?: "sandbox" | "beta" | "live" }
/** Each partner's cards counted in the last day and week, by network ("zeekend", "imprezia"); null when they cannot be read. */
export type ShownByNetwork = Readonly<Record<string, { last1d: number; last7d: number }>> | null;
/** ADtention as the server reports it (services/api adtentionAds.ts): live or test, the secret set, subjects honoured. */
export interface AdtentionView { live: boolean; configured: boolean; subjectIsolation: boolean }
/** Gravity as the server reports it (services/api gravityAds.ts): live or test, the key set. */
export interface GravityView { on?: boolean; live: boolean; configured: boolean }
/** clicked: each network's card clicks in the last day and week (networkClicks.ts); null before migration 20261129120000. */
interface NetworksView { networks: AdNetworkView[]; credentialsManageable: boolean; shown?: ShownByNetwork; clicked?: ShownByNetwork; adtention?: AdtentionView; gravity?: GravityView }
interface TestView { sandbox?: boolean; sdk?: { endpoint: string; placementId: string }; zeekend?: { placementId: string; keyMode: "sandbox" | "live"; validKey: boolean }; creative?: ServedCreative | null; advertisements?: { id: string; name: string; headline: string; text: string; description: string }[] }
const ImpreziaSdkPreview = dynamic(() => import("./ImpreziaSdkPreview"), { ssr: false, loading: () => <p role="status">Loading Imprezia&apos;s SDK…</p> });
type Request = <T>(path: string, method?: "GET" | "PUT" | "POST", body?: unknown) => Promise<T>;

const providerName = (provider: AdNetworkProvider): string => ({ "http-json": "Generic JSON API", imprezia: "Imprezia", beehiiv: "beehiiv", zeekend: "Zeekend", house: "House ad" })[provider];
const readinessLabel: Record<string, string> = { ready: "Ready", disabled: "Disabled", "key-required": "API key needed", "documentation-required": "API documentation needed", "inventory-required": "Approved inventory needed", "exchange-test-only": "Exchange test preview only", "newsletter-preview-only": "Newsletter preview only" };

export function payoutMicros(usd: string): string | null {
  if (!/^(?:0|[1-9]\d?)(?:\.\d{1,6})?$/.test(usd)) return null;
  const [whole, fraction = ""] = usd.split(".");
  const value = BigInt(whole!) * 1_000_000n + BigInt(fraction.padEnd(6, "0"));
  return value <= 10_000_000n ? String(value) : null;
}
const usd = (micros: string): string => String(Number(micros) / 1_000_000);

/** What users earn on, as the admin chose it: views, clicks, or both. */
export type PayoutBasis = "view" | "click" | "both";
export function payoutBasis(config: Pick<AdNetworkConfig, "viewPayoutMicros" | "clickPayoutMicros">): PayoutBasis {
  const views = config.viewPayoutMicros !== "0", clicks = config.clickPayoutMicros !== "0";
  return views && clicks ? "both" : clicks ? "click" : "view";
}
/** Turn the chosen basis and amounts into the two stored rates; the unchosen one pays nothing. */
export function payoutRates(basis: PayoutBasis, viewUsd: string, clickUsd: string): { viewPayoutMicros: string; clickPayoutMicros: string } | null {
  const views = basis === "click" ? "0" : payoutMicros(viewUsd), clicks = basis === "view" ? "0" : payoutMicros(clickUsd);
  return views === null || clicks === null ? null : { viewPayoutMicros: views, clickPayoutMicros: clicks };
}
const isChat = (config: AdNetworkConfig): boolean => config.provider === "zeekend" || config.provider === "imprezia" && config.imprezia?.kind === "chat";
const pays = (config: AdNetworkConfig): boolean => config.provider === "http-json";
const canDeliver = (config: AdNetworkConfig): boolean => pays(config) || isChat(config) || config.provider === "house";
export function payoutSummary(config: Pick<AdNetworkConfig, "viewPayoutMicros" | "clickPayoutMicros">): string {
  const basis = payoutBasis(config);
  if (basis === "view" && config.viewPayoutMicros === "0") return "Nothing yet";
  const view = `$${usd(config.viewPayoutMicros)} per view`, click = `$${usd(config.clickPayoutMicros)} per click`;
  return basis === "both" ? `${view} + ${click}` : basis === "click" ? click : view;
}

/** What one person earns from a partner's cards: the rate, the daily cap, the most a day pays, and how many countries have their own rate. */
export function cardPaySummary(config: Pick<AdNetworkConfig, "zeekend" | "imprezia">): string {
  const { payMicros, perDay } = cardPay(config);
  const countries = config.zeekend?.countryPay?.length ?? 0;
  const byCountry = countries === 0 ? "" : `; ${countries} ${countries === 1 ? "country has its" : "countries have their"} own rate`;
  if (payMicros === 0 || perDay === 0) return `Nothing: paused${countries === 0 ? "" : ` by default${byCountry}`}`;
  return `$${usd(String(payMicros))} per card, up to ${perDay.toLocaleString("en-US")} a day ($${(payMicros * perDay / 1_000_000).toFixed(2)})${byCountry}`;
}
/** The name cardPaySummary had while Zeekend was the only partner. */
export const zeekendPaySummary = cardPaySummary;

/** The admin's rate and daily cap as the stored pay fields, or an error to show. */
export function cardPayFields(cardUsd: string, cardsPerDay: string): { payPerCardMicros: string; paidCardsPerDay: number } | string {
  const pay = payoutMicros(cardUsd.trim());
  if (pay === null || Number(pay) > CARD_MAX_PAY_MICROS) return `Pay per card must be from $0 to $${usd(String(CARD_MAX_PAY_MICROS))}, with at most six decimal places.`;
  const perDay = Number(cardsPerDay.trim());
  if (!/^\d{1,4}$/.test(cardsPerDay.trim()) || perDay > CARD_MAX_PAID_PER_DAY) return `Paid cards a day must be a whole number from 0 to ${CARD_MAX_PAID_PER_DAY.toLocaleString("en-US")}.`;
  return { payPerCardMicros: pay, paidCardsPerDay: perDay };
}
/** The name cardPayFields had while Zeekend was the only partner. */
export const zeekendPayFields = cardPayFields;

/** Where a partner's cards can appear, in the words the desktop app uses for them. */
export const PLACE_LABELS: Record<CardPlace, string> = { banner: "Ad box above the chat", notification: "Sponsored notifications", reply: "Under AI replies" };
/**
 * Places the app does not ask partners for at the moment (2026-11-25: notifications ask none).
 * Their box stays, so a partner's choice survives if they come back, but no warning counts them.
 */
const PAUSED_PLACES: Partial<Record<CardPlace, string>> = { notification: "The app asks no partner for these since 25 Nov." };

/**
 * What share of the slots each network is asked first for: its share over the live networks'
 * total, rounded to whole percents. Off networks get none; if every live share is 0, none.
 */
export function slotPercents(rows: readonly { id: string; live: boolean; share: number }[]): Record<string, number> {
  const total = rows.reduce((sum, row) => sum + (row.live ? row.share : 0), 0);
  return Object.fromEntries(rows.map((row) => [row.id, total === 0 || !row.live ? 0 : Math.round((row.share / total) * 100)]));
}

/** A share as typed: a whole number from 0 to 100, or null. */
export function parseShare(text: string): number | null {
  const value = Number(text.trim());
  return /^\d{1,3}$/.test(text.trim()) && value <= MAX_SHARE ? value : null;
}

export function newAdNetwork(provider: AdNetworkProvider): AdNetworkConfig {
  const config: AdNetworkConfig = { id: "", name: provider === "http-json" ? "" : providerName(provider), provider, enabled: false, priority: 50, viewPayoutMicros: "0", clickPayoutMicros: "0" };
  if (provider === "beehiiv") return { ...config, beehiiv: { publicationId: "", offerId: "" } };
  if (provider === "imprezia") return { ...config, imprezia: { kind: "chat", id: "" } };
  // The id the go-live panel and the server's defaults use for Zeekend.
  if (provider === "zeekend") return { ...config, id: "zeekend", priority: 5, zeekend: { placementId: "chat-main" } };
  // A house ad starts written, at the default tiny rate: the owner edits the words and saves.
  if (provider === "house") return { ...config, id: "", name: "", priority: 90, viewPayoutMicros: String(HOUSE_DEFAULT_VIEW_PAYOUT_MICROS), house: { advertiser: "ADCode", headline: "", body: "", clickUrl: "https://adcode.bluethenics.com/", logoLight: "https://adcode.bluethenics.com/images/adcode-house.png", logoDark: "https://adcode.bluethenics.com/images/adcode-house.png" } };
  return { ...config, http: { serveUrl: "", verifyUrl: "", method: "POST", authHeader: "authorization", authPrefix: "Bearer ", requestTemplate: {}, creativePath: "", fields: { id: "", advertiser: "", headline: "", body: "", clickUrl: "", logoLight: "", logoDark: "" }, verifyTemplate: {}, verifiedPath: "", eventIdPath: "" } };
}

export function ProviderReadiness({ provider, chat = false }: { provider: AdNetworkProvider; chat?: boolean }) {
  if (provider === "house") return <p className="notice">A house ad is ADCode&apos;s own card, written here. It shows only where no advertiser and no other network has a card, so it never takes a paid slot. Each view pays the person the small rate below, from ADCode&apos;s side, once per card, within their daily view cap; clicks pay nothing, and nothing is paid to an account held in the earnings review. No API key is needed.</p>;
  if (provider === "zeekend") return <p className="notice">Zeekend&apos;s SDK shows sponsored product placements in the ad box above the chat and under AI replies. It gets the share of slots you set under Traffic split, and fills any slot Imprezia has no card for. People must switch sponsored cards on in Settings. Zeekend&apos;s publisher key is public by design (its SDK sends it from the browser), but it is still saved encrypted here. Paste the <code>pub_live_…</code> key Zeekend sent you; <code>pub_test</code> serves test placements that earn nothing. Ask Zeekend to allow <code>adcode.bluethenics.com</code> as the key&apos;s origin. How often placements appear (first turn, turns between, per conversation) is set in Zeekend&apos;s dashboard. Each card a signed-in person is shown credits their ADCode earnings at the rate you set under User pay, once per card, up to the daily cap.</p>;
  if (provider === "imprezia" && chat) return <p className="notice">Imprezia&apos;s SDK shows a 320x50 banner in the ad box above the chat, and a chat card under AI replies. It gets the share of slots you set under Traffic split, and fills any slot Zeekend has no card for. People must switch sponsored cards on in Settings; their message and reply then go through this site&apos;s relay. The publisher key stays encrypted on the server. The SDK handles ad requests, rendering, clicks and view measurement. Test previews the selected saved connection through the same SDK, even while delivery is off. A sandbox key (<code>api_pub_sandbox_…</code>) delivers test ads and never pays users. Each card a signed-in person is shown credits their ADCode earnings at the rate you set under User pay, once per card, up to the daily cap; Imprezia pays ADCode separately, in its own reports.</p>;
  if (provider === "imprezia") return <p className="notice">Use an Exchange-enabled serving key and the app bundle or domain provisioned by Imprezia. Test requests a non-billable Native ad preview. No win, billing or tracking notices are sent. Delivery stays disabled. Live desktop delivery requires approved inventory, privacy and tracking support, and an agreed billing and reconciliation process; a notice acknowledgement does not confirm revenue.</p>;
  if (provider === "beehiiv") return <p className="notice">beehiiv provides newsletter advertisement content. Test fetches a content preview for your publication and offer. These creatives aren&apos;t delivered to the desktop, and this connection can&apos;t be enabled for desktop payouts.</p>;
  return <p className="row-sub">Connect a documented JSON ad API. Serve and event verification URLs must share an HTTPS origin. User payouts are credited only after the provider verifies each view or click.</p>;
}

/** A view row back to the config the server stores: the key and readiness are the server's to say. */
export function configOf(network: AdNetworkView): AdNetworkConfig {
  const { keyConfigured: _key, readiness: _readiness, ...config } = network;
  return config;
}

/**
 * One row per provider, with the three things an operator actually comes here to do on the
 * row itself: change its key, turn it on or off, and test it. Everything else is in Edit.
 */
export function AdNetworkTable({ networks, selected, busy, onEdit, onKey, onToggle, onTest }: { networks: readonly AdNetworkView[]; selected: string | null; busy: string | null; onEdit: (network: AdNetworkView) => void; onKey: (network: AdNetworkView) => void; onToggle: (network: AdNetworkView) => void; onTest: (network: AdNetworkView) => void }) {
  if (networks.length === 0) return <div className="ad-network-empty"><h4>No ad networks yet</h4><p className="row-sub">Add Zeekend and Imprezia Chat Ads for sponsored cards, or connect a documented JSON ad API.</p></div>;
  return <div className="admin-models-scroll" role="region" aria-label="Ad network connections" tabIndex={0}><table className="admin-models-table ad-network-table">
    <thead><tr><th scope="col">Network</th><th scope="col">Status</th><th scope="col">API key</th><th scope="col">Users paid</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
    <tbody>{networks.map((network) => <tr key={network.id} aria-selected={selected === network.id}>
      <td><strong>{network.name}</strong><small>{providerName(network.provider)}{isChat(network) ? " Chat Ads" : ""} / {network.id}</small></td>
      <td><span className="ad-network-state" data-state={network.readiness}>{readinessLabel[network.readiness] ?? "Unknown"}</span>{network.keyMode !== undefined && <small className="ad-network-mode" data-mode={network.keyMode}>{network.keyMode === "live" ? "Production key" : network.keyMode === "sandbox" ? "Sandbox key: test ads" : "Beta key"}</small>}</td>
      <td>{network.provider === "house" ? <span className="row-sub">Not needed</span> : <button type="button" className="ad-network-key" data-set={network.keyConfigured} onClick={() => onKey(network)} aria-label={`${network.keyConfigured ? "Change" : "Add"} the API key for ${network.name}`}>{network.keyConfigured ? "Set · Change" : "Add key"}</button>}</td>
      <td>{pays(network) ? payoutSummary(network) : isChat(network) ? cardPaySummary(network) : network.provider === "house" ? `${usd(network.viewPayoutMicros)} a view` : "Preview only"}</td>
      <td><div className="ad-network-actions">
        {canDeliver(network) && <button type="button" className="btn btn-small" data-on={network.enabled} disabled={busy !== null || (!network.enabled && !network.keyConfigured && network.provider !== "house")} title={!network.enabled && !network.keyConfigured && network.provider !== "house" ? "Add an API key first" : undefined} onClick={() => onToggle(network)}>{busy === `toggle:${network.id}` ? "Saving…" : network.enabled ? "Turn off" : "Turn on"}</button>}
        <button type="button" className="btn btn-small" disabled={busy !== null || (!network.keyConfigured && network.provider !== "house") || ["documentation-required", "inventory-required"].includes(network.readiness)} onClick={() => onTest(network)}>{busy === network.id ? "Testing…" : "Test"}</button>
        <button type="button" className="btn btn-small" onClick={() => onEdit(network)}>Edit</button>
      </div></td>
    </tr>)}</tbody>
  </table></div>;
}

/** Where Imprezia stands, in the words an operator asks it in: is it live, and if not, what one thing makes it so. */
export type ImpreziaStage = "not-set-up" | "no-key" | "sandbox" | "beta" | "off" | "live";
export function impreziaStage(network: AdNetworkView | undefined): ImpreziaStage {
  if (network === undefined) return "not-set-up";
  if (!network.keyConfigured) return "no-key";
  if (network.keyMode === "sandbox") return "sandbox";
  if (network.keyMode === "beta") return "beta";
  return network.enabled ? "live" : "off";
}
/** One partner's go-live panel: what it says at each stage, where the key goes, and which keys only test. */
interface Partner {
  id: "imprezia" | "zeekend";
  name: string;
  endpoint: string;
  placeholder: string;
  isTestKey: (key: string) => boolean;
  testKeyWarning: string;
  copy: Record<ImpreziaStage, { label: string; text: string; action: string }>;
  liveNotice: string;
  reach: readonly { lead: string; rest: string }[];
}
const IMPREZIA_PARTNER: Partner = {
  id: "imprezia", name: "Imprezia", endpoint: "/admin/ad-networks/imprezia-live", placeholder: "api_pub_…",
  isTestKey: (key) => key.startsWith("api_pub_sandbox_"),
  testKeyWarning: "That is a sandbox key: it serves test ads that earn nothing. Use the production key.",
  copy: {
    "not-set-up": { label: "Not set up", text: "Paste the production publisher key from Imprezia's API Keys page. ADCode creates the connection, encrypts the key and turns delivery on in one step.", action: "Save key and go live" },
    "no-key": { label: "No key", text: "The Imprezia connection exists but has no key. Paste the production key to start serving.", action: "Save key and go live" },
    sandbox: { label: "Sandbox: test ads", text: "The saved key is a sandbox key. Its cards are Imprezia's test ads and earn nothing. Paste the production key to replace it and go live.", action: "Replace key and go live" },
    beta: { label: "Beta key", text: "The saved key is for Imprezia's beta environment. Paste the production key to replace it and go live.", action: "Replace key and go live" },
    off: { label: "Production key, off", text: "A production key is saved but delivery is off, so nobody sees Imprezia ads. Turn it on, or paste a new key to rotate it and go live.", action: "Replace key and go live" },
    live: { label: "Live", text: "Imprezia's real ads take their share of the sponsored slots, set under Traffic split, and fill the ones Zeekend has no card for. Paste a new key here only to rotate it.", action: "Rotate key" },
  },
  liveNotice: "Imprezia is live. People with sponsored cards on start seeing its cards in their share of the slots with the next card.",
  reach: [
    { lead: "The ad box above the chat", rest: " on desktop, the web version and Phone link: Imprezia's 320x50 banner, once per finished reply, in its share of those slots." },
    { lead: "Cards under replies", rest: ": one Imprezia chat card, in its share of those slots. Sponsored notifications ask no partner." },
    { lead: "Turning Imprezia off", rest: " in the table below hands every slot to Zeekend at once; a share of 0 under Traffic split keeps it as a backup only." },
  ],
};
const ZEEKEND_PARTNER: Partner = {
  id: "zeekend", name: "Zeekend", endpoint: "/admin/ad-networks/zeekend-live", placeholder: "pub_live_…",
  isTestKey: (key) => ["pub_test", "pub_sandbox", "pub_demo"].includes(key),
  testKeyWarning: "That is a test key: its placements are tests that earn nothing. Use the pub_live_ key Zeekend sent you.",
  copy: {
    "not-set-up": { label: "Not set up", text: "Paste the pub_live_ publisher key Zeekend sent you. ADCode creates the connection, encrypts the key and turns delivery on in one step.", action: "Save key and go live" },
    "no-key": { label: "No key", text: "The Zeekend connection exists but has no key. Paste the pub_live_ key to start serving.", action: "Save key and go live" },
    sandbox: { label: "Test key: test placements", text: "The saved key is a test key (pub_test). Its placements are tests and earn nothing. Paste the pub_live_ key to replace it and go live.", action: "Replace key and go live" },
    beta: { label: "Test key", text: "The saved key is not a live key. Paste the pub_live_ key to replace it and go live.", action: "Replace key and go live" },
    off: { label: "Live key, off", text: "A pub_live_ key is saved but delivery is off, so nobody sees Zeekend ads. Turn it on, or paste a new key to rotate it and go live.", action: "Replace key and go live" },
    live: { label: "Live", text: "Zeekend's real placements take their share of the sponsored slots, set under Traffic split, and fill the ones Imprezia has no card for. Paste a new key here only to rotate it.", action: "Rotate key" },
  },
  liveNotice: "Zeekend is live. People with sponsored cards on start seeing its placements in their share of the slots with the next card.",
  reach: [
    { lead: "The ad box above the chat", rest: " and cards under replies, for people with sponsored cards on in Settings, in Zeekend's share of the slots." },
    { lead: "In Zeekend's dashboard", rest: ", allow adcode.bluethenics.com as the key's origin and set pacing (first turn, gap, per-session limit). ADCode does not set pacing in code." },
    { lead: "Turning Zeekend off", rest: " in the table below hands every slot to Imprezia at once." },
  ],
};

/**
 * The one thing this page is opened for once a partner sends the production key: paste it, press
 * one button, and ads are live. The server refuses a test key here, so "live" always means real.
 */
function PartnerGoLive({ partner, network, manageable, request, onLive, onToggle, busy }: { partner: Partner; network: AdNetworkView | undefined; manageable: boolean; request: Request; onLive: () => Promise<void>; onToggle: (network: AdNetworkView) => void; busy: boolean }) {
  const stage = impreziaStage(network);
  const copy = partner.copy[stage];
  const [secret, setSecret] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const testPasted = partner.isTestKey(secret.trim());
  const title = `${partner.id}-go-live-title`, hint = `${partner.id}-key-hint`;
  async function goLive(): Promise<void> {
    if (saving || secret.trim() === "" || testPasted) return;
    setSaving(true); setNotice(null);
    try {
      await request<{ id: string }>(partner.endpoint, "POST", { key: secret.trim() });
      setSecret(""); await onLive();
      setNotice({ text: stage === "live" ? "New key saved. The next ad uses it." : partner.liveNotice, error: false });
    } catch (error) { setNotice({ text: error instanceof Error ? error.message : "The key wasn't saved. Try again.", error: true }); }
    finally { setSaving(false); }
  }
  return <section className="admin-models-provider imprezia-go-live" data-partner={partner.id} data-stage={stage} aria-labelledby={title} aria-busy={saving}>
    <header className="admin-card-head"><h3 id={title}>{partner.name} partner ads</h3><span className="ad-network-state" data-state={stage === "live" ? "ready" : stage === "off" ? "disabled" : "key-required"}>{stage === "live" && <i className="go-live-pulse" aria-hidden="true" />}{copy.label}</span></header>
    <p className="row-sub">{copy.text}</p>
    {!manageable && <p className="notice" role="alert">Encrypted key storage isn&apos;t configured on the server. Set AD_NETWORK_ENCRYPTION_KEY before saving the key.</p>}
    <form className="imprezia-go-live-form" onSubmit={(event) => { event.preventDefault(); void goLive(); }}>
      <label className="tagflow-field"><span>{stage === "live" ? "New production key" : "Production publisher key"}</span><input className="input" type="password" required autoComplete="new-password" spellCheck={false} maxLength={8192} placeholder={partner.placeholder} disabled={saving || !manageable} value={secret} onChange={(event) => { setSecret(event.target.value); setNotice(null); }} aria-describedby={hint} aria-invalid={testPasted} /><small id={hint} data-warn={testPasted}>{testPasted ? partner.testKeyWarning : "Encrypted on the server and never shown again."}</small></label>
      <div className="ad-network-actions">
        <button className="btn btn-primary" data-loading={saving} disabled={saving || !manageable || secret.trim() === "" || testPasted}>{saving && <span className="btn-spinner" aria-hidden="true" />}{saving ? "Saving…" : copy.action}</button>
        {stage === "off" && network && <button type="button" className="btn" disabled={busy} onClick={() => onToggle(network)}>Turn on with the saved key</button>}
      </div>
    </form>
    {notice && <p className="notice go-live-notice" data-tone={notice.error ? "error" : "success"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
    <ul className="imprezia-go-live-reach" aria-label={`Who sees ${partner.name} ads`}>
      {partner.reach.map((line) => <li key={line.lead}><strong>{line.lead}</strong>{line.rest}</li>)}
    </ul>
  </section>;
}

function TextField({ label, value, onChange, required = true, hint, pattern, type = "text", disabled = false }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; hint?: string; pattern?: string; type?: string; disabled?: boolean }) {
  return <label className="tagflow-field"><span>{label}</span><input className="input" type={type} required={required} maxLength={type === "url" ? 2048 : 200} {...(type === "number" ? { min: 0, max: 10, step: "0.000001" } : {})} {...(pattern === undefined ? {} : { pattern })} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} />{hint && <small>{hint}</small>}</label>;
}

function SecretEditor({ network, manageable, request, onChange, focus = 0 }: { network: AdNetworkView; manageable: boolean; request: Request; onChange: (configured: boolean, keyMode?: AdNetworkView["keyMode"]) => void; focus?: number }) {
  const [secret, setSecret] = useState("");
  const field = useRef<HTMLInputElement>(null);
  // Arriving from a row's key button: the box is where the eye and the cursor already are.
  useEffect(() => { if (focus === 0) return; field.current?.scrollIntoView({ block: "center" }); field.current?.focus(); }, [focus]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  async function save(remove = false): Promise<void> {
    if (busy || (!remove && secret.trim() === "")) return;
    setBusy(true); setNotice(null);
    try {
      const result = await request<{ keyConfigured: boolean; keyMode?: AdNetworkView["keyMode"] }>(`/admin/ad-networks/${encodeURIComponent(network.id)}/key`, "PUT", { key: remove ? null : secret.trim() });
      setSecret(""); onChange(result.keyConfigured ?? !remove, result.keyMode); setNotice({ text: remove ? "API key removed. Delivery from this network stops until a new key is saved." : "New API key saved and used from the next ad. Press Test to check it.", error: false });
    } catch (error) { setNotice({ text: error instanceof Error ? error.message : "The key wasn't saved. Try again.", error: true }); }
    finally { setBusy(false); }
  }
  return <section className="ad-network-secret" aria-label="Provider API key">
    <h4>API key</h4><p className="row-sub">{network.keyConfigured ? "A key is configured. Enter a replacement to rotate it." : "No key is configured."} Keys are encrypted on the server and are never returned to this page.</p>
    {!manageable && <p className="notice" role="alert">Encrypted key storage isn&apos;t configured on the server. Configure server encryption before saving provider keys.</p>}
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label className="tagflow-field"><span>{network.keyConfigured ? "Replacement API key" : "Provider API key"}</span><input ref={field} className="input" type="password" required autoComplete="new-password" spellCheck={false} maxLength={8192} disabled={busy || !manageable} value={secret} onChange={(event) => setSecret(event.target.value)} /></label>
      <div className="ad-network-actions"><button className="btn" disabled={busy || !manageable || secret.trim() === ""}>{busy ? "Saving…" : "Save API key"}</button>{network.keyConfigured && <button type="button" className="btn" disabled={busy || !manageable} onClick={() => void save(true)}>Remove API key</button>}</div>
    </form>
    {notice && <p className="notice" data-tone={notice.error ? "error" : "success"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
  </section>;
}

function NetworkEditor({ initial, saved, onSave, onCancel }: { initial: AdNetworkConfig; saved: boolean; onSave: (config: AdNetworkConfig) => Promise<void>; onCancel: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [basis, setBasis] = useState<PayoutBasis>(payoutBasis(initial));
  const [viewPay, setViewPay] = useState(usd(initial.viewPayoutMicros));
  const [clickPay, setClickPay] = useState(usd(initial.clickPayoutMicros));
  const [cardUsd, setCardUsd] = useState(usd(String(cardPay(initial).payMicros)));
  const [cardsPerDay, setCardsPerDay] = useState(String(cardPay(initial).perDay));
  const [countryRows, setCountryRows] = useState<CountryPayDraft[]>(() => (initial.zeekend?.countryPay ?? []).map(toDraft));
  const [defaultEarn, setDefaultEarn] = useState(initial.zeekend?.defaultEarnPerCardMicros === undefined ? "" : usd(initial.zeekend.defaultEarnPerCardMicros));
  const [requestJson, setRequestJson] = useState(JSON.stringify(initial.http?.requestTemplate ?? {}, null, 2));
  const [verifyJson, setVerifyJson] = useState(JSON.stringify(initial.http?.verifyTemplate ?? {}, null, 2));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const change = (patch: Partial<AdNetworkConfig>): void => setDraft({ ...draft, ...patch });
  const http = (patch: Partial<HttpAdNetworkConfig>): void => { if (draft.http) change({ http: { ...draft.http, ...patch } }); };
  async function save(): Promise<void> {
    if (busy) return;
    setNotice(null);
    const houseRate = draft.provider === "house" ? payoutMicros(viewPay.trim() || "0") : null;
    if (draft.provider === "house" && (houseRate === null || Number(houseRate) > HOUSE_MAX_VIEW_PAYOUT_MICROS)) { setNotice({ text: `Pay per view must be from $0 to ${usd(String(HOUSE_MAX_VIEW_PAYOUT_MICROS))}.`, error: true }); return; }
    const rates = draft.provider === "house" ? { viewPayoutMicros: houseRate!, clickPayoutMicros: "0" } : pays(draft) ? payoutRates(basis, viewPay, clickPay) : isChat(draft) ? { viewPayoutMicros: initial.viewPayoutMicros, clickPayoutMicros: initial.clickPayoutMicros } : { viewPayoutMicros: "0", clickPayoutMicros: "0" };
    if (rates === null) { setNotice({ text: "Use a payout from $0 to $10, with at most six decimal places.", error: true }); return; }
    let configured = { ...draft, id: draft.id.trim(), name: draft.name.trim(), ...rates };
    if (isChat(draft)) {
      const pay = cardPayFields(cardUsd, cardsPerDay);
      if (typeof pay === "string") { setNotice({ text: pay, error: true }); return; }
      if (draft.provider === "zeekend") {
        const countryPay = fromDrafts(countryRows);
        if (typeof countryPay === "string") { setNotice({ text: countryPay, error: true }); return; }
        const earn = defaultEarn.trim() === "" ? null : payoutMicros(defaultEarn.trim());
        if (defaultEarn.trim() !== "" && (earn === null || Number(earn) > 1_000_000)) { setNotice({ text: "What a card earns elsewhere must be from $0 to $1, with at most six decimal places.", error: true }); return; }
        if (earn !== null && Number(pay.payPerCardMicros) > Number(earn)) { setNotice({ text: `The default pay ($${usd(pay.payPerCardMicros)}) is more than a card earns elsewhere ($${usd(earn)}). Lower it: ADCode never pays more than a card earns.`, error: true }); return; }
        configured = { ...configured, zeekend: { placementId: draft.zeekend?.placementId ?? "chat-main", ...pay, ...(countryPay.length === 0 ? {} : { countryPay }), ...(earn === null ? {} : { defaultEarnPerCardMicros: earn }) } };
      } else configured = { ...configured, imprezia: { kind: "chat", id: draft.imprezia?.id ?? "", ...pay } };
    }
    if (draft.http) {
      try { configured = { ...configured, http: { ...draft.http, requestTemplate: JSON.parse(requestJson), verifyTemplate: JSON.parse(verifyJson) } }; }
      catch { setNotice({ text: "The request or verification template isn't valid JSON. Check it and try again.", error: true }); return; }
    }
    const parsed = parseAdNetworkConfig(configured);
    if (parsed === null) { setNotice({ text: "Check the network ID, public HTTPS endpoints on the same origin, field mappings, and provider settings.", error: true }); return; }
    setBusy(true);
    try { await onSave(parsed); setDraft(parsed); setNotice({ text: parsed.provider === "house" ? "House ad saved. Press Test to see the card." : "Connection settings saved. Add an API key, then test the saved connection.", error: false }); }
    catch (error) { setNotice({ text: error instanceof Error ? error.message : "Settings weren't saved. Try again.", error: true }); }
    finally { setBusy(false); }
  }
  const mappingLabels: Record<keyof HttpAdNetworkConfig["fields"], string> = { id: "Creative ID", advertiser: "Advertiser name", headline: "Headline", body: "Body text (optional)", clickUrl: "Click destination URL", logoLight: "Light logo URL", logoDark: "Dark logo URL (optional)" };
  return <section className="admin-models-provider ad-network-editor">
    <header className="admin-card-head"><h3>{saved ? `Edit ${initial.name}` : `Add ${providerName(initial.provider)}`}</h3><button type="button" className="btn" disabled={busy} onClick={onCancel}>Close editor</button></header>
    <ProviderReadiness provider={draft.provider} chat={isChat(draft)} />
    <form onSubmit={(event) => { event.preventDefault(); void save(); }} aria-label="Ad network settings">
      <fieldset disabled={busy}>
        <legend>Connection</legend><div className="tagflow-fields">
          <TextField label="Network ID" value={draft.id} pattern="[a-z][a-z0-9-]{1,39}" disabled={saved} hint="2–40 lowercase letters, numbers or hyphens. Starts with a letter." onChange={(id) => change({ id })} />
          <TextField label="Display name" value={draft.name} onChange={(name) => change({ name })} />
          <label className="tagflow-field"><span>Priority</span><input className="input" type="number" required min={0} max={100} step={1} value={draft.priority} onChange={(event) => change({ priority: event.target.valueAsNumber })} /><small>Lower numbers are tried first.</small></label>
          <label className="admin-models-check"><input type="checkbox" checked={draft.enabled} disabled={!canDeliver(draft)} onChange={(event) => change({ enabled: event.target.checked })} /> {isChat(draft) ? "Enable sponsored chat cards" : "Enable desktop delivery"}</label>
        </div>
      </fieldset>
      {draft.provider === "house" && draft.house && <fieldset disabled={busy}><legend>The card</legend><div className="tagflow-fields">
        <TextField label="Advertiser name" value={draft.house.advertiser} onChange={(advertiser) => change({ house: { ...draft.house!, advertiser } })} hint="Shown as the card's sponsor. Up to 40 characters." />
        <TextField label="Headline" value={draft.house.headline} onChange={(headline) => change({ house: { ...draft.house!, headline } })} hint="Up to 80 characters." />
        <TextField label="Body (optional)" value={draft.house.body} required={false} onChange={(body) => change({ house: { ...draft.house!, body } })} hint="Up to 160 characters." />
        <TextField label="Link (HTTPS)" type="url" value={draft.house.clickUrl} onChange={(clickUrl) => change({ house: { ...draft.house!, clickUrl } })} />
        <TextField label="Logo, light (HTTPS PNG, JPEG or WebP)" type="url" value={draft.house.logoLight} onChange={(logoLight) => change({ house: { ...draft.house!, logoLight } })} />
        <TextField label="Logo, dark" type="url" value={draft.house.logoDark} onChange={(logoDark) => change({ house: { ...draft.house!, logoDark } })} />
        <TextField label="Pay per view (USD)" type="number" value={viewPay} onChange={setViewPay} hint={`What a person earns per view, from ADCode's side. At most ${usd(String(HOUSE_MAX_VIEW_PAYOUT_MICROS))}; $0 shows the card and pays nothing.`} />
      </div></fieldset>}
      {draft.provider === "http-json" && draft.http && <>
        <fieldset disabled={busy}><legend>JSON API requests</legend><div className="tagflow-fields">
          <TextField label="Serve endpoint (HTTPS)" value={draft.http.serveUrl} type="url" onChange={(serveUrl) => http({ serveUrl })} />
          <TextField label="Event verification endpoint (HTTPS)" value={draft.http.verifyUrl} type="url" hint="Must share the serve endpoint's origin." onChange={(verifyUrl) => http({ verifyUrl })} />
          <label className="tagflow-field"><span>Serve request method</span><select className="select" value={draft.http.method} onChange={(event) => http({ method: event.target.value as "GET" | "POST" })}><option value="POST">POST</option><option value="GET">GET</option></select></label>
          <TextField label="API key header" value={draft.http.authHeader} pattern="[Aa][Uu][Tt][Hh][Oo][Rr][Ii][Zz][Aa][Tt][Ii][Oo][Nn]|[Xx]-[A-Za-z0-9-]{1,60}|[Aa][Pp][Ii]-[Kk][Ee][Yy]" hint="authorization, api-key, or an x- header." onChange={(authHeader) => http({ authHeader })} />
          <TextField label="Key prefix" value={draft.http.authPrefix} required={false} hint="For example, Bearer followed by a space. Leave blank for a raw key." onChange={(authPrefix) => http({ authPrefix })} />
          <TextField label="Creative object path" value={draft.http.creativePath} required={false} hint="Dotted JSON path, such as data.ad. Leave blank for the root object." onChange={(creativePath) => http({ creativePath })} />
        </div>
        <div className="tagflow-fields">
          <label className="tagflow-field"><span>Serve request template (JSON)</span><textarea className="textarea ad-network-json" rows={6} maxLength={8000} value={requestJson} onChange={(event) => setRequestJson(event.target.value)} /></label>
          <label className="tagflow-field"><span>Verification request template (JSON)</span><textarea className="textarea ad-network-json" rows={6} maxLength={8000} value={verifyJson} onChange={(event) => setVerifyJson(event.target.value)} /></label>
        </div>
        <p className="row-sub">Use complete string values <code>{"{{tags}}"}</code>, <code>{"{{theme}}"}</code>, <code>{"{{requestId}}"}</code>, <code>{"{{providerCreativeId}}"}</code>, <code>{"{{event}}"}</code> or <code>{"{{eventId}}"}</code> where your provider expects them. Keep API keys in the encrypted key field below.</p>
        </fieldset>
        <fieldset disabled={busy}><legend>Creative response fields</legend><p className="row-sub">Dotted paths relative to the creative object. Use the exact fields in your provider&apos;s documented response.</p><div className="tagflow-fields">{(Object.keys(mappingLabels) as (keyof HttpAdNetworkConfig["fields"])[]).map((field) => <TextField key={field} label={mappingLabels[field]} value={draft.http!.fields[field]} required={field !== "body" && field !== "logoDark"} onChange={(value) => http({ fields: { ...draft.http!.fields, [field]: value } })} />)}</div></fieldset>
        <fieldset disabled={busy}><legend>Event verification response</legend><div className="tagflow-fields">
          <TextField label="Verified boolean path" value={draft.http.verifiedPath} hint="Must resolve to the JSON boolean true before a payout is credited." onChange={(verifiedPath) => http({ verifiedPath })} />
          <TextField label="Verified event ID path" value={draft.http.eventIdPath} hint="A unique provider event ID prevents duplicate payouts." onChange={(eventIdPath) => http({ eventIdPath })} />
        </div></fieldset>
      </>}
      {draft.provider === "zeekend" && <fieldset disabled={busy}><legend>Zeekend Chat Ads</legend><div className="tagflow-fields"><TextField label="Placement ID" value={draft.zeekend?.placementId ?? "chat-main"} pattern="[A-Za-z0-9_-]{1,64}" hint="The placement Zeekend reports this slot under. chat-main is what its SDK uses for a chat answer." onChange={(placementId) => change({ zeekend: { ...draft.zeekend, placementId } })} /></div></fieldset>}
      {isChat(draft) && <fieldset disabled={busy}><legend>User pay</legend><div className="tagflow-fields">
        <TextField label={draft.provider === "zeekend" ? "Default pay per card (USD)" : "Pay per card (USD)"} type="number" value={cardUsd} onChange={setCardUsd} hint={`What a person earns for each ${providerName(draft.provider)} card they are shown${draft.provider === "zeekend" ? ", in any country without its own rate below" : ", in every country"}. $0 pauses pay; at most $${usd(String(CARD_MAX_PAY_MICROS))}.`} />
        <TextField label="Paid cards a day, per person" pattern="[0-9]{1,4}" value={cardsPerDay} onChange={setCardsPerDay} hint={`Counted across every partner: once a person has been paid for this many cards in a UTC day, ${providerName(draft.provider)} cards still show but pay nothing. 0 to ${CARD_MAX_PAID_PER_DAY.toLocaleString("en-US")}.`} />
      </div><p className="row-sub" role="status">{(() => { const pay = cardPayFields(cardUsd, cardsPerDay); return typeof pay === "string" ? pay : `Most one person can earn from ${providerName(draft.provider)} in a day: ${cardPaySummary({ zeekend: { placementId: "chat-main", ...pay } })}.`; })()} A new rate applies to cards counted after you save; cards already counted keep the rate they were paid at.{draft.provider === "zeekend" ? " The country is the one Cloudflare places the viewer in, never one the app reports." : ""} {providerName(draft.provider)} pays ADCode separately, in its own reports.</p>
        {draft.provider === "zeekend" && <CountryPayEditor rows={countryRows} onChange={setCountryRows} defaultPay={cardUsd} defaultCap={cardsPerDay} defaultEarn={defaultEarn} onDefaultEarn={setDefaultEarn} />}</fieldset>}
      {draft.provider === "beehiiv" && <fieldset disabled={busy}><legend>Newsletter content preview</legend><div className="tagflow-fields"><TextField label="Publication ID" value={draft.beehiiv?.publicationId ?? ""} hint="The pub_ ID from beehiiv." onChange={(publicationId) => change({ beehiiv: { publicationId, offerId: draft.beehiiv?.offerId ?? "" } })} /><TextField label="Offer ID" value={draft.beehiiv?.offerId ?? ""} onChange={(offerId) => change({ beehiiv: { publicationId: draft.beehiiv?.publicationId ?? "", offerId } })} /></div></fieldset>}
      {draft.provider === "imprezia" && <fieldset disabled={busy}><legend>{isChat(draft) ? "Imprezia Chat Ads" : "Approved Exchange inventory"}</legend><div className="tagflow-fields"><label className="tagflow-field"><span>Integration</span><select className="select" value={draft.imprezia?.kind ?? "chat"} onChange={(event) => { const kind = event.target.value as "app" | "site" | "chat"; change({ imprezia: { kind, id: "" }, ...(kind === "chat" ? {} : { enabled: false }) }); }}><option value="chat">Chat Ads (publisher API key)</option><option value="app">Exchange preview: app bundle</option><option value="site">Exchange preview: website domain</option></select></label>{isChat(draft)
        ? <TextField label="Placement ID (optional)" value={draft.imprezia?.id ?? ""} required={false} pattern="[A-Za-z0-9_-]{1,64}" hint="A label Imprezia registered for this slot, such as editor_sponsored_card. Leave blank for the default." onChange={(id) => change({ imprezia: { kind: "chat", id } })} />
        : <TextField label={draft.imprezia?.kind === "site" ? "Approved website domain" : "Approved app bundle"} value={draft.imprezia?.id ?? ""} hint="Use the exact inventory provisioned by Imprezia. Tests never generate earnings." onChange={(id) => change({ imprezia: { kind: draft.imprezia?.kind ?? "app", id } })} />}</div></fieldset>}
      {pays(draft) && <fieldset disabled={busy}><legend>User payouts</legend><div className="tagflow-fields">
        <label className="tagflow-field"><span>Pay users per</span><select className="select" aria-label="Pay users per" value={basis} onChange={(event) => setBasis(event.target.value as PayoutBasis)}><option value="view">View</option><option value="click">Click</option><option value="both">View and click</option></select><small>Users earn only on what you choose here.</small></label>
        {basis !== "click" && <TextField label="Per view (USD)" type="number" value={viewPay} onChange={setViewPay} hint="Up to $10 per event, with at most six decimal places." />}
        {basis !== "view" && <TextField label="Per click (USD)" type="number" value={clickPay} onChange={setClickPay} hint="Up to $10 per event, with at most six decimal places." />}
      </div><p className="row-sub">{isChat(draft) ? `A view counts once the card has been on screen; a click once it is opened. ${providerName(draft.provider)} reconciles what it pays ADCode in its own reports.` : "User payouts are credited only after the provider verifies each view or click."} Payout rates are saved with each ad delivery, so a change applies to new deliveries.</p></fieldset>}
      <div className="ad-network-actions"><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save connection"}</button></div>
    </form>
    {notice && <p className="notice" data-tone={notice.error ? "error" : "success"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
  </section>;
}

export function NetworkTestPreview({ result }: { result: TestView }) {
  if (result.zeekend) return <div className="ad-network-preview"><h4>Zeekend key check</h4>{!result.zeekend.validKey ? <p className="notice" data-tone="error">The saved key isn&apos;t a Zeekend publisher key. Paste the pub_live_… key again.</p> : result.zeekend.keyMode === "sandbox" ? <p className="notice">Sandbox key: Zeekend serves test placements that earn nothing. Paste the pub_live_… key to earn.</p> : <p className="notice" data-tone="success">Live key saved. With delivery on, Zeekend gets its share of the sponsored slots for people who switched sponsored cards on.</p>}<p className="row-sub">Placement {result.zeekend.placementId}. Zeekend&apos;s SDK runs only on the sponsored page, so placements are checked in the desktop app; most turns return none by Zeekend&apos;s design.</p></div>;
  if (result.sdk) return <div className="ad-network-preview"><h4>SDK connection test</h4>{result.sandbox && <p className="notice">Sandbox key: this is an Imprezia test ad. Sandbox deliveries never pay users.</p>}<ImpreziaSdkPreview key={result.sdk.endpoint} endpoint={result.sdk.endpoint} placementId={result.sdk.placementId} /><p className="row-sub">This preview uses a sample conversation and creates no ADCode user payout. Imprezia&apos;s SDK handles its view measurement.</p></div>;
  if (result.advertisements) return <div className="ad-network-preview"><h4>Newsletter content preview</h4><p className="row-sub">Preview only. These advertisements haven&apos;t been delivered to desktop users.</p>{result.advertisements.length === 0 ? <p>No advertisements returned for this offer.</p> : result.advertisements.map((ad) => <article key={ad.id}><h5>{ad.headline || ad.name || "Untitled advertisement"}</h5><p>{ad.text || ad.description}</p></article>)}</div>;
  return <div className="ad-network-preview"><h4>Connection test</h4>{result.sandbox && <p className="notice">Sandbox key: this is an Imprezia test ad. Sandbox deliveries never pay users.</p>}{result.creative ? <article><p className="row-sub">{result.creative.advertiser}</p><h5>{result.creative.headline}</h5>{result.creative.body && <p>{result.creative.body}</p>}<p className="row-sub">{result.creative.clickUrl}</p></article> : <p>The provider connected, but returned no ad for this test.</p>}<p className="row-sub">This preview creates no user delivery or payout.</p></div>;
}

/** A partner as the split shows it: live means switched on with a key, so it can fill a slot. */
const isLive = (network: AdNetworkView): boolean => network.enabled && network.keyConfigured;
const stateLabel = (network: AdNetworkView): string => isLive(network) ? "Live" : !network.keyConfigured ? "No key" : "Off";
const count = (value: number | undefined): string => value === undefined ? "-" : value.toLocaleString("en-US");

/**
 * Traffic split (2026-11-25): how the sponsored slots are divided between the partners.
 *
 * Each slot goes to one partner by these shares, and a partner with no card hands it to the
 * next, so people see as many cards as with one partner. The admin sets each partner's share
 * and the places it may appear, and sees, beside each, how many of its cards were actually seen
 * in the last day and week, so a split that is not landing shows at a glance.
 */
export function NetworkMixPanel({ networks, shown, clicked, request, onSaved }: { networks: readonly AdNetworkView[]; shown: ShownByNetwork | undefined; clicked?: ShownByNetwork | undefined; request: Request; onSaved: (mix: readonly ({ id: string } & NetworkMix)[]) => void }) {
  const chat = networks.filter(isChat);
  const initial = (): Record<string, { share: string; places: CardPlace[] }> => Object.fromEntries(chat.map((network) => [network.id, { share: String(networkMix(network).share), places: networkMix(network).places }]));
  const [drafts, setDrafts] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  // A network added or removed elsewhere on the page joins the split as saved; edits to the others stay.
  const saved = useRef(initial);
  saved.current = initial;
  const ids = chat.map((network) => network.id).join(",");
  useEffect(() => {
    const present = ids.split(",");
    setDrafts((current) => ({ ...saved.current(), ...Object.fromEntries(Object.entries(current).filter(([id]) => present.includes(id))) }));
  }, [ids]);
  if (chat.length === 0) return null;

  const rows = chat.map((network) => {
    const draft = drafts[network.id] ?? { share: String(networkMix(network).share), places: networkMix(network).places };
    return { network, draft, share: parseShare(draft.share), live: isLive(network) };
  });
  const percents = slotPercents(rows.map((row) => ({ id: row.network.id, live: row.live, share: row.share ?? 0 })));
  const live = rows.filter((row) => row.live);
  const shownTotal = live.reduce((sum, row) => sum + (shown?.[row.network.provider]?.last1d ?? 0), 0);
  const uncovered = CARD_PLACES.filter((place) => PAUSED_PLACES[place] === undefined && live.length > 0 && !live.some((row) => row.draft.places.includes(place)));
  const changed = rows.some((row) => row.share !== networkMix(row.network).share || row.draft.places.join() !== networkMix(row.network).places.join());
  const invalid = rows.find((row) => row.share === null);
  const set = (id: string, patch: Partial<{ share: string; places: CardPlace[] }>): void => {
    setNotice(null);
    setDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? { share: "50", places: [...CARD_PLACES] }), ...patch } }));
  };
  const toggle = (id: string, place: CardPlace, on: boolean, places: readonly CardPlace[]): void => set(id, { places: CARD_PLACES.filter((one) => one === place ? on : places.includes(one)) });
  async function save(): Promise<void> {
    if (busy || invalid) return;
    setBusy(true); setNotice(null);
    try {
      const sent = rows.map((row) => ({ id: row.network.id, share: row.share ?? 0, places: row.draft.places }));
      const result = await request<{ mix?: ({ id: string } & NetworkMix)[] }>("/admin/ad-networks/mix", "PUT", { networks: sent });
      // The server's answer is what was stored; without one (the dev preview), what was sent.
      onSaved(Array.isArray(result.mix) ? result.mix : sent);
      setNotice({ text: "Split saved. New slots use it within a minute; cards already on screen finish as they are.", error: false });
    } catch (error) { setNotice({ text: error instanceof Error ? error.message : "The split wasn't saved. Try again.", error: true }); }
    finally { setBusy(false); }
  }

  return <section className="admin-models-provider network-mix" aria-labelledby="network-mix-title" aria-busy={busy}>
    <header className="admin-card-head"><h3 id="network-mix-title">Traffic split</h3><span className="ad-network-state" data-state={live.length > 0 ? "ready" : "key-required"}>{live.length === 1 ? "1 live partner" : `${live.length} live partners`}</span></header>
    <p className="row-sub">Each sponsored slot (the ad box after a finished reply, a card under a reply) goes to one partner by these shares. When that partner has no card, the next one fills the slot, so splitting never shows fewer cards than one partner would; the split only decides who is asked first. A share of 0 keeps a partner as a backup. Each finished reply is offered once, to one partner at a time.</p>
    {live.length > 1 && <div className="network-mix-bar" role="img" aria-label={live.map((row) => `${row.network.name} ${percents[row.network.id]}%`).join(", ")}>
      {live.filter((row) => (percents[row.network.id] ?? 0) > 0).map((row) => <span key={row.network.id} data-network={row.network.provider} style={{ flexGrow: percents[row.network.id] }}>{row.network.name} {percents[row.network.id]}%</span>)}
    </div>}
    <form onSubmit={(event) => { event.preventDefault(); void save(); }} aria-label="Traffic split">
      <div className="network-mix-rows">
        {rows.map(({ network, draft, share, live: on }) => <fieldset key={network.id} className="network-mix-row" data-live={on} disabled={busy}>
          <legend className="sr-only">{network.name}</legend>
          <div className="network-mix-name"><strong>{network.name}</strong><span className="ad-network-state" data-state={on ? "ready" : network.keyConfigured ? "disabled" : "key-required"}>{stateLabel(network)}</span></div>
          <label className="tagflow-field network-mix-share"><span>Share</span>
            <span className="network-mix-share-input">
              <input type="range" min={0} max={MAX_SHARE} step={1} value={share ?? 0} aria-label={`${network.name} share`} onChange={(event) => set(network.id, { share: event.target.value })} />
              <input className="input" inputMode="numeric" value={draft.share} aria-label={`${network.name} share, 0 to ${MAX_SHARE}`} aria-invalid={share === null} onChange={(event) => set(network.id, { share: event.target.value })} />
            </span>
            <small>{share === null ? `Enter a whole number from 0 to ${MAX_SHARE}.` : !on ? "Gets no slots until it is live." : share === 0 ? "Backup only: asked when the other has no card." : `Asked first for about ${percents[network.id]}% of slots.`}</small>
          </label>
          <div className="network-mix-places" role="group" aria-label={`Where ${network.name} shows`}>
            {CARD_PLACES.map((place) => <label key={place} className="admin-models-check"><input type="checkbox" checked={draft.places.includes(place)} onChange={(event) => toggle(network.id, place, event.target.checked, draft.places)} /> <span>{PLACE_LABELS[place]}{PAUSED_PLACES[place] !== undefined && <small>{PAUSED_PLACES[place]}</small>}</span></label>)}
          </div>
          <dl className="network-mix-shown">
            <div><dt>Seen, 24 h</dt><dd>{count(shown?.[network.provider]?.last1d)}{on && shownTotal > 0 ? <small>{Math.round(((shown?.[network.provider]?.last1d ?? 0) / shownTotal) * 100)}% of cards</small> : null}</dd></div>
            <div><dt>Seen, 7 days</dt><dd>{count(shown?.[network.provider]?.last7d)}</dd></div>
            <div><dt>Clicks, 7 days</dt><dd>{clicked === null ? "-" : count(clicked?.[network.provider]?.last7d)}{clickRate(clicked?.[network.provider]?.last7d, shown?.[network.provider]?.last7d)}</dd></div>
          </dl>
        </fieldset>)}
      </div>
      {shown === null && <p className="row-sub">Cards seen per partner appear once the database has migration 20261125120000.</p>}
      {clicked === null && <p className="row-sub">Clicks per partner appear once the database has migration 20261129120000.</p>}
      {live.length === 0 && <p className="notice" role="status">No partner is live, so no partner cards show. Turn one on in the table below.</p>}
      {live.length > 0 && live.every((row) => row.share === 0) && <p className="notice" role="status">Every live partner is a backup, so slots go to them in priority order.</p>}
      {uncovered.length > 0 && <p className="notice" role="status">No live partner shows in: {uncovered.map((place) => PLACE_LABELS[place]).join(", ")}. Those slots stay empty.</p>}
      {invalid && <p className="notice" data-tone="error" role="alert">Give {invalid.network.name} a whole-number share from 0 to {MAX_SHARE}.</p>}
      <div className="ad-network-actions">
        <button className="btn btn-primary" data-loading={busy} disabled={busy || !changed || invalid !== undefined}>{busy && <span className="btn-spinner" aria-hidden="true" />}{busy ? "Saving…" : "Save split"}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => { for (const row of rows) set(row.network.id, { share: String(row.live ? DEFAULT_EVEN_SHARE : row.draft.share) }); }}>Split evenly</button>
        {changed && <button type="button" className="btn" disabled={busy} onClick={() => { setDrafts(initial()); setNotice(null); }}>Undo changes</button>}
      </div>
    </form>
    {notice && <p className="notice" data-tone={notice.error ? "error" : "success"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
  </section>;
}
/** Every live partner at the same share is an even split, whatever the number. */
const DEFAULT_EVEN_SHARE = "50";

export function AdNetworksAdmin() {
  const { token } = useAuth();
  const [view, setView] = useState<NetworksView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [keyFocus, setKeyFocus] = useState(0);
  const [toggling, setToggling] = useState<string | null>(null);
  const [newNetwork, setNewNetwork] = useState<AdNetworkConfig | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [test, setTest] = useState<{ id: string; name: string; value?: TestView; error?: string } | null>(null);
  const request = useCallback(async <T,>(path: string, method: "GET" | "PUT" | "POST" = "GET", body?: unknown): Promise<T> => {
    // The admin panel's made-up data while building it (adminPreview.ts). Dead code in a production build.
    if (process.env["NODE_ENV"] === "development") {
      const preview = (await import("@/lib/adminFixtures")).previewResponse<T>(path, method);
      if (preview !== null && preview.ok) return preview.value;
    }
    const idToken = await token();
    if (!idToken) throw new Error("Your session expired. Sign in again.");
    let response: Response;
    try { response = await fetch(`/v1${path}`, { method, headers: { authorization: `Bearer ${idToken}`, ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); }
    catch { throw new Error("Couldn't reach the server. Check your connection and try again."); }
    let result: T & { error?: string | { message?: string }; message?: string };
    try { result = await response.json(); } catch { throw new Error("Couldn't read the server's reply. Please try again."); }
    if (!response.ok) {
      const errors: Record<string, string> = { "encryption-not-configured": "Encrypted key storage isn't configured. Configure server encryption before saving provider keys.", "documentation-required": "Imprezia's API documentation is needed before its connection can be tested.", "provider-unavailable": "The provider couldn't complete this test. Check its API key, endpoint and response mappings.", "bad-config": "The connection settings weren't accepted. Check the fields and try again.", "not-admin": "Administrator access is required." };
      throw new Error(typeof result.error === "string" ? result.message ?? errors[result.error] ?? "This request wasn't accepted. Check your settings and retry." : result.error?.message ?? "The request failed. Try again shortly.");
    }
    return result;
  }, [token]);
  const load = useCallback(async (): Promise<void> => {
    setLoading(true); setError("");
    try { setView(await request<NetworksView>("/admin/ad-networks")); }
    catch (error) { setError(error instanceof Error ? error.message : "Couldn't load ad networks."); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { void load(); }, [load]);
  async function save(config: AdNetworkConfig): Promise<void> {
    await request("/admin/ad-networks", "PUT", config);
    // Configuration saves are complete even if a subsequent list refresh fails.
    const existing = view?.networks.find((network) => network.id === config.id);
    const network: AdNetworkView = { ...config, keyConfigured: existing?.keyConfigured ?? false, readiness: adNetworkReadiness(config, existing?.keyConfigured ?? false) };
    setView((previous) => previous === null ? previous : { ...previous, networks: [...previous.networks.filter((network) => network.id !== config.id), network].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id)) });
    setNewNetwork(null); setSelected(config.id);
  }
  async function toggle(network: AdNetworkView): Promise<void> {
    if (toggling !== null) return;
    setToggling(network.id); setError("");
    try { await save({ ...configOf(network), enabled: !network.enabled }); setSelected(null); }
    catch (error) { setError(error instanceof Error ? error.message : "That change wasn't saved."); }
    finally { setToggling(null); }
  }
  async function testNetwork(network: AdNetworkView): Promise<void> {
    if (testing !== null) return;
    setTesting(network.id); setTest(null);
    try { setTest({ id: network.id, name: network.name, value: await request<TestView>(`/admin/ad-networks/${encodeURIComponent(network.id)}/test`, "POST", {}) }); }
    catch (error) { setTest({ id: network.id, name: network.name, error: error instanceof Error ? error.message : "The connection test failed." }); }
    finally { setTesting(null); }
  }
  const saved = selected === null ? undefined : view?.networks.find((network) => network.id === selected);
  const imprezia = view?.networks.filter((network) => isChat(network) && network.provider === "imprezia").sort((a, b) => a.priority - b.priority)[0];
  const zeekend = view?.networks.filter((network) => network.provider === "zeekend").sort((a, b) => a.priority - b.priority)[0];
  const draft = newNetwork ?? saved;
  return <div className="admin-models ad-networks-admin">
    {view !== null && <div className="partner-go-live-grid">
      <PartnerGoLive partner={ZEEKEND_PARTNER} network={zeekend} manageable={view.credentialsManageable} request={request} busy={toggling !== null} onToggle={(network) => void toggle(network)} onLive={load} />
      <PartnerGoLive partner={IMPREZIA_PARTNER} network={imprezia} manageable={view.credentialsManageable} request={request} busy={toggling !== null} onToggle={(network) => void toggle(network)} onLive={load} />
    </div>}
    {view !== null && <SponsorLinesPanel adtention={view.adtention} gravity={view.gravity} shown={view.shown} clicked={view.clicked} />}
    {view !== null && <NetworkMixPanel networks={view.networks} shown={view.shown} clicked={view.clicked} request={request} onSaved={(mix) => setView((previous) => previous === null ? previous : { ...previous, networks: previous.networks.map((network) => { const saved = mix.find((one) => one.id === network.id); return saved === undefined ? network : { ...network, mix: { share: saved.share, places: saved.places } }; }) })} />}
    <section className="admin-models-provider"><header className="admin-card-head"><h3>Ad network connections</h3><button type="button" className="btn" disabled={loading} onClick={() => void load()}>{loading ? "Loading…" : "Refresh"}</button></header>
      <p className="row-sub">Connect ad providers with encrypted API keys. Generic JSON APIs can pay users per view or click. Zeekend and Imprezia use their own SDKs for sponsored cards, dividing the slots by the traffic split above and filling each other&apos;s gaps.</p>
      {error && <p className="notice" data-tone="error" role="alert">{error} Use Refresh to retry.</p>}
      {loading && view === null ? <p role="status">Loading ad networks…</p> : view !== null && <AdNetworkTable networks={view.networks} selected={selected} busy={toggling !== null ? `toggle:${toggling}` : testing} onEdit={(network) => { setSelected(network.id); setNewNetwork(null); setKeyFocus(0); }} onKey={(network) => { setSelected(network.id); setNewNetwork(null); setKeyFocus((count) => count + 1); }} onToggle={(network) => void toggle(network)} onTest={(network) => void testNetwork(network)} />}
      {view !== null && <div className="ad-network-actions ad-network-add" aria-label="Add ad provider"><button type="button" className="btn" onClick={() => { setSelected(null); setNewNetwork(newAdNetwork("http-json")); }}>Add generic JSON API</button><button type="button" className="btn" onClick={() => { setSelected(null); setNewNetwork(newAdNetwork("zeekend")); }}>Add Zeekend Chat Ads</button><button type="button" className="btn" onClick={() => { setSelected(null); setNewNetwork(newAdNetwork("imprezia")); }}>Add Imprezia Chat Ads</button><button type="button" className="btn" onClick={() => { setSelected(null); setNewNetwork(newAdNetwork("beehiiv")); }}>Add beehiiv preview</button><button type="button" className="btn" onClick={() => { setSelected(null); setNewNetwork(newAdNetwork("house")); }}>Add house ad</button></div>}
    </section>
    {test && <section className="admin-models-provider" aria-label={`Test result for ${test.name}`}><h3>{test.name}</h3>{test.error ? <p className="notice" data-tone="error" role="alert">{test.error}</p> : test.value && <NetworkTestPreview result={test.value} />}</section>}
    {/* The key first: rotating it is the most common reason to open a network. */}
    {saved && newNetwork === null && view !== null && <section className="admin-models-provider"><SecretEditor key={saved.id} focus={keyFocus} network={saved} manageable={view.credentialsManageable} request={request} onChange={(configured, keyMode) => setView((previous) => previous === null ? previous : { ...previous, networks: previous.networks.map((network) => { if (network.id !== saved.id) return network; const { keyMode: _old, ...rest } = network; return { ...rest, keyConfigured: configured, readiness: adNetworkReadiness(network, configured), ...(configured && keyMode !== undefined ? { keyMode } : {}) }; }) })} /></section>}
    {draft && <NetworkEditor key={`${newNetwork ? "new" : "saved"}:${draft.provider}:${draft.id}`} initial={draft} saved={saved !== undefined && newNetwork === null} onSave={save} onCancel={() => { setSelected(null); setNewNetwork(null); }} />}
  </div>;
}

/** Click-through as a percentage beside a click count; nothing until something was seen. */
function clickRate(clicks: number | undefined, seen: number | undefined): ReactNode {
  if (clicks === undefined || seen === undefined || seen <= 0) return null;
  const percent = (clicks / seen) * 100;
  return <small>{percent >= 10 ? percent.toFixed(0) : percent.toFixed(1)}% click-through</small>;
}

/**
 * The sponsors set up outside the traffic split (2026-11-29): ADtention's line in the chat's
 * working row and Gravity's card under a reply. Both keys are Worker secrets, never pasted here,
 * and both go live only by a change to ADCode's code, so this panel only reports.
 */
export function SponsorLinesPanel({ adtention, gravity, shown, clicked }: { adtention: AdtentionView | undefined; gravity?: GravityView | undefined; shown: ShownByNetwork | undefined; clicked: ShownByNetwork | undefined }) {
  const state = adtention === undefined ? "Unknown" : adtention.live ? (adtention.configured ? "Live" : "Live, no publisher id") : "Test mode";
  const gravityOn = gravity !== undefined && gravity.on !== false;
  const gravityState = gravity === undefined ? "Unknown" : !gravityOn ? "Off" : gravity.live ? (gravity.configured ? "Live" : "Live, no key") : "Test mode";
  return <section className="admin-models-provider network-mix" aria-labelledby="sponsor-lines-title">
    <header className="admin-card-head"><h3 id="sponsor-lines-title">ADtention and Gravity</h3></header>
    <div className="network-mix-rows">
      <div className="network-mix-row" data-live={adtention?.live === true}>
        <div className="network-mix-name"><strong>ADtention</strong><span className="ad-network-state" data-state={adtention?.live === true && adtention.configured ? "ready" : "disabled"}>{state}</span></div>
        <p className="row-sub">One labelled line of text in the chat&apos;s working row while the assistant answers. Only a category chosen on the person&apos;s machine is sent; ADtention never sees the conversation. {adtention?.live === true ? "Administrators always see a test line, so staff never make a billable serve. " : "While in test mode ADtention is never called: administrators see a test line, everyone else nothing. "}Publisher id: {adtention?.configured === true ? "set" : "not set"} (wrangler secret put ADTENTION_PUBLISHER_ID). Lines pay users nothing.</p>
        {adtention !== undefined && !adtention.subjectIsolation && <p className="notice" role="status">ADtention has not yet approved multi-tenant mode, so every ADCode user shares one 15-second window: at most about four lines a minute earn, across everybody. Expect low fill until it does.</p>}
        <dl className="network-mix-shown">
          <div><dt>Lines served, 24 h</dt><dd>{count(shown?.["adtention"]?.last1d)}</dd></div>
          <div><dt>Lines served, 7 days</dt><dd>{count(shown?.["adtention"]?.last7d)}</dd></div>
          <div><dt>Clicks, 7 days</dt><dd>{clicked === null ? "-" : count(clicked?.["adtention"]?.last7d)}{clickRate(clicked?.["adtention"]?.last7d, shown?.["adtention"]?.last7d)}</dd></div>
        </dl>
      </div>
      <div className="network-mix-row" data-live={gravityOn && gravity?.live === true}>
        <div className="network-mix-name"><strong>Gravity</strong><span className="ad-network-state" data-state={gravityOn && gravity?.live === true && gravity.configured ? "ready" : "disabled"}>{gravityState}</span></div>
        <p className="row-sub">A card under an AI reply, asked for beside the model call. Gravity&apos;s own SDK counts its views, so only clicks are counted here. {!gravityOn && gravity !== undefined ? "Turned off: ADCode never asks Gravity, and the card goes to the other networks and ADCode's own advertisers." : gravity?.live === true ? "Administrators always get Gravity's unbilled test ads, so staff never make a billable view." : ""}</p>
        <dl className="network-mix-shown">
          <div><dt>Clicks, 24 h</dt><dd>{clicked === null ? "-" : count(clicked?.["gravity"]?.last1d)}</dd></div>
          <div><dt>Clicks, 7 days</dt><dd>{clicked === null ? "-" : count(clicked?.["gravity"]?.last7d)}</dd></div>
        </dl>
      </div>
    </div>
  </section>;
}
