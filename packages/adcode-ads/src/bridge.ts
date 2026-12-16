/**
 * The contract between ADCode's desktop main process and the web UI.
 *
 * Types and tiny pure helpers only, so the browser bundle can import it without pulling in the
 * ad client. Money always crosses as a string of micros or as a label the ledger already
 * formatted; the UI never does arithmetic on it.
 */

export type AdcodeAccountState =
  | { readonly state: "unavailable" }
  | { readonly state: "anonymous"; readonly uid?: string }
  | {
      readonly state: "linked";
      readonly email: string | null;
      readonly displayName: string | null;
      readonly photoUrl: string | null;
      readonly providers: readonly string[];
      readonly uid?: string;
    };

export type AdcodeLinkOutcome =
  | { readonly ok: true; readonly state: AdcodeAccountState }
  | {
      readonly ok: false;
      readonly decide: "sign-in-instead";
      readonly message: string;
      readonly unclaimed: string;
    }
  | { readonly ok: false; readonly message: string };

export interface AdcodeDeviceCode {
  readonly userCode: string;
  readonly verificationUri: string;
}

export interface AdcodeEarningsPreset {
  readonly preset: string;
  readonly active: boolean;
  readonly minIntervalMs: number;
  readonly dailyCap: number;
  readonly projectionLabel: string | null;
}

export interface AdcodeEarnings {
  readonly availableLabel: string;
  readonly lifetimeLabel: string;
  readonly hasServerBalance: boolean;
  readonly enabled: boolean;
  readonly pendingReceipts: number;
  readonly suppressedReason: string | null;
  readonly presets: readonly AdcodeEarningsPreset[];
  readonly cardRateLabel: string | null;
}

export interface AdcodeToast {
  readonly creativeId: string;
  readonly advertiser: string;
  readonly headline: string;
  readonly body: string;
  readonly logoDataUrl: string | null;
  readonly autoDismissMs: number;
}

export type AdcodeFrequency = "off" | "light" | "standard" | "max";

export interface AdcodeAdSettings {
  readonly enabled: boolean;
  readonly frequency: AdcodeFrequency;
  readonly matchProject: boolean;
}

import type { AccountBanState } from "./accountBan.ts";
import type { AdcodeAnnouncement, AdcodeNotice, ReportDraft } from "./engagement.ts";
export type { AccountBanState };
export type {
  AdcodeAnnouncement,
  AdcodeNotice,
  ReportDraft,
  ReportKind,
  ReportOutcome,
} from "./engagement.ts";

/** The server's answer to a deletion request, as it came; `parseDeletionPreview` reads it. */
export interface AdcodeDeletionAnswer {
  readonly status: number;
  readonly body: unknown;
}

export type AdcodeReauthOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

/** Every method the renderer may call. Names are the wire contract. */
export interface AdcodeCalls {
  "account.status": () => unknown;
  "account.link": (provider: "google" | "github") => unknown;
  "account.linkEmail": (email: string, password: string) => unknown;
  "account.signInInstead": () => unknown;
  "account.signOut": () => unknown;
  "account.cancelLink": () => unknown;
  "account.ban": (recheck: boolean) => unknown;
  "account.deletionPreview": () => unknown;
  "account.reauth": (method: "google" | "github" | { email: string; password: string }) => unknown;
  "account.delete": (confirm: string) => unknown;
  "earnings.get": () => unknown;
  "earnings.refresh": () => unknown;
  "credits.quote": () => unknown;
  "credits.convert": (request: { requestId: string; amountMicros: string }) => unknown;
  "ads.painted": (creativeId: string) => unknown;
  "ads.dismissed": (creativeId: string) => unknown;
  "ads.clicked": (creativeId: string) => unknown;
  "ads.ready": (ready: boolean, projectRoot: string | null) => unknown;
  "ads.theme": (kind: "dark" | "light") => unknown;
  "ads.settings": () => unknown;
  "ads.configure": (patch: Partial<AdcodeAdSettings>) => unknown;
  "web.open": (path: string) => unknown;
  "referrals.get": () => unknown;
  "referrals.claim": (text: string) => unknown;
  "referrals.setShowName": (show: boolean) => unknown;
  "referrals.share": (target: "x" | "threads" | "email") => unknown;
  "gateway.status": () => unknown;
  "gateway.allowance": () => unknown;
  "gateway.openCodeConfig": (forceRefresh?: boolean) => unknown;
  "support.report": (draft: ReportDraft) => unknown;
  "notices.list": () => unknown;
  "notices.dismiss": (noticeId: string) => unknown;
  "notices.open": (noticeId: string, button: number) => unknown;
  "announcement.dismiss": (version: string) => unknown;
  "insights.settings": () => unknown;
  "insights.configure": (patch: Partial<AdcodeInsightSettings>) => unknown;
  "insights.event": (name: string) => unknown;
  "community.request": (request: unknown) => unknown;
  "legacyImport.get": () => unknown;
  "legacyImport.dismiss": () => unknown;
}

/**
 * What came over from ADCode 2.9, for a one-time card. `kept`: this app already had an account
 * of its own, so 2.9's earnings stay on the account used there.
 */
export interface AdcodeLegacyImport {
  readonly account: "carried" | "kept" | null;
  readonly receipts: number;
  readonly adSettings: boolean;
  readonly usageStatsOff: boolean;
}

/** The effective setting covers all account-linked usage reports. */
export interface AdcodeInsightSettings {
  readonly helpImprove: boolean;
  readonly locked?: boolean;
}

export type AdcodeCallName = keyof AdcodeCalls;

export type AdcodeEvent =
  | { readonly type: "account"; readonly payload: AdcodeAccountState }
  | { readonly type: "deviceCode"; readonly payload: AdcodeDeviceCode }
  | { readonly type: "ban"; readonly payload: AccountBanState }
  | { readonly type: "earnings"; readonly payload: AdcodeEarnings }
  | { readonly type: "toast"; readonly payload: AdcodeToast }
  | { readonly type: "toastClear"; readonly payload: { readonly creativeId: string } }
  | { readonly type: "notices"; readonly payload: readonly AdcodeNotice[] }
  | { readonly type: "announcement"; readonly payload: AdcodeAnnouncement | null }
  | { readonly type: "legacyImport"; readonly payload: AdcodeLegacyImport | null };

export const ADCODE_CALL_CHANNEL = "adcode:call";
export const ADCODE_EVENT_CHANNEL = "adcode:event";

/** What the preload exposes as `window.adcode`. */
export interface AdcodeBridge {
  call(method: string, ...args: readonly unknown[]): Promise<unknown>;
  on(listener: (event: AdcodeEvent) => void): () => void;
}

export const ADCODE_SITE = "https://adcode.bluethenics.com";

/** Where a path on the ADCode site opens. Only paths, so a caller cannot choose another host. */
export function adcodeSiteUrl(path: string): string | null {
  if (!/^\/[A-Za-z0-9/_#?=&.-]{0,200}$/.test(path)) return null;
  return `${ADCODE_SITE}${path}`;
}

export type {
  CreditConversionQuote,
  CreditConversionQuoteResult,
  CreditConversionRequest,
  CreditConversionResult,
} from "./creditConversion.ts";

export interface AdcodeGatewayModel {
  readonly id: string;
  readonly name: string;
  readonly contextWindow: number;
  readonly maxOutput: number;
  /** Free to use, or paid from AI credits. */
  readonly paid: boolean;
  /** Credits per 1,000 output tokens, as the server quoted it. Zero for a free model. */
  readonly outputCreditsPer1k: number;
}

export interface AdcodeGatewayStatus {
  /** False when the cloud is unreachable or the gateway is switched off. */
  readonly available: boolean;
  readonly defaultModel: string;
  readonly models: readonly AdcodeGatewayModel[];
  /** Whether the local bridge OpenCode talks to is listening. */
  readonly listening: boolean;
  readonly port: number | null;
}

export interface AdcodeGatewayAllowance {
  readonly requestsToday: number;
  readonly dailyRequests: number;
  readonly unlimited: boolean;
  readonly blocked: boolean;
}

/** The inline OpenCode config that offers the gateway's models, or null when it is not ready. */
export interface AdcodeOpenCodeConfig {
  readonly json: string;
  /** Changes whenever the generated configuration changes, including key rotation. */
  readonly fingerprint: string;
}
