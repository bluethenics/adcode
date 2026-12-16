import type {
  AdcodeAccountState,
  AdcodeAdSettings,
  AccountBanState,
  AdcodeBridge,
  AdcodeDeletionAnswer,
  AdcodeReauthOutcome,
  AdcodeEarnings,
  AdcodeAnnouncement,
  AdcodeEvent,
  AdcodeInsightSettings,
  AdcodeLegacyImport,
  AdcodeNotice,
  ReportDraft,
  ReportOutcome,
  AdcodeGatewayAllowance,
  AdcodeGatewayStatus,
  AdcodeLinkOutcome,
  AdcodeOpenCodeConfig,
  CreditConversionQuoteResult,
  CreditConversionResult,
} from "@adcode/ads/bridge";
import type { InviteClaimResult, ReferralView, ShareTarget } from "@adcode/ads/referrals";

declare global {
  interface Window {
    adcode?: AdcodeBridge;
  }
}

/** The bridge exists only inside the desktop app. A browser tab has no account runtime. */
const getAdcodeBridge = (): AdcodeBridge | null =>
  typeof window === "undefined" ? null : (window.adcode ?? null);

export const hasAdcodeBridge = (): boolean => getAdcodeBridge() !== null;

async function call<T>(method: string, ...args: readonly unknown[]): Promise<T | null> {
  const bridge = getAdcodeBridge();
  if (bridge === null) return null;
  try {
    return (await bridge.call(method, ...args)) as T;
  } catch {
    // An ad or account failure costs a feature, never the app.
    return null;
  }
}

export const adcode = {
  community: (request: import("@t3tools/contracts").AdcodeCommunityRequest) =>
    call<unknown>("community.request", request),
  accountStatus: () => call<AdcodeAccountState>("account.status"),
  link: (provider: "google" | "github") => call<AdcodeLinkOutcome>("account.link", provider),
  linkEmail: (email: string, password: string) =>
    call<AdcodeLinkOutcome>("account.linkEmail", email, password),
  signInInstead: () => call<AdcodeLinkOutcome>("account.signInInstead"),
  signOut: () => call<AdcodeAccountState>("account.signOut"),
  cancelLink: () => call<boolean>("account.cancelLink"),
  ban: (recheck: boolean) => call<AccountBanState>("account.ban", recheck),
  deletionPreview: () => call<AdcodeDeletionAnswer>("account.deletionPreview"),
  reauth: (method: "google" | "github" | { email: string; password: string }) =>
    call<AdcodeReauthOutcome>("account.reauth", method),
  deleteAccount: (confirm: string) => call<AdcodeDeletionAnswer>("account.delete", confirm),
  earnings: () => call<AdcodeEarnings>("earnings.get"),
  refreshEarnings: () => call<AdcodeEarnings>("earnings.refresh"),
  quote: () => call<CreditConversionQuoteResult>("credits.quote"),
  convert: (request: { requestId: string; amountMicros: string }) =>
    call<CreditConversionResult>("credits.convert", request),
  adSettings: () => call<AdcodeAdSettings>("ads.settings"),
  configureAds: (patch: Partial<AdcodeAdSettings>) =>
    call<AdcodeAdSettings>("ads.configure", patch),
  painted: (creativeId: string) => call<null>("ads.painted", creativeId),
  dismissed: (creativeId: string) => call<null>("ads.dismissed", creativeId),
  clicked: (creativeId: string) => call<null>("ads.clicked", creativeId),
  ready: (ready: boolean, root: string | null = null) => call<null>("ads.ready", ready, root),
  theme: (kind: "dark" | "light") => call<null>("ads.theme", kind),
  gatewayStatus: () => call<AdcodeGatewayStatus>("gateway.status"),
  gatewayAllowance: () => call<AdcodeGatewayAllowance | null>("gateway.allowance"),
  openCodeConfig: (forceRefresh = false) =>
    call<AdcodeOpenCodeConfig | null>("gateway.openCodeConfig", forceRefresh),
  openSite: (path: string) => call<boolean>("web.open", path),
  referrals: () => call<ReferralView | null>("referrals.get"),
  claimInvite: (text: string) => call<InviteClaimResult>("referrals.claim", text),
  setShowName: (show: boolean) => call<ReferralView | null>("referrals.setShowName", show),
  shareInvite: (target: ShareTarget) => call<boolean>("referrals.share", target),
  report: (draft: ReportDraft) => call<ReportOutcome>("support.report", draft),
  notices: () =>
    call<{ notices: readonly AdcodeNotice[]; announcement: AdcodeAnnouncement | null }>(
      "notices.list",
    ),
  dismissNotice: (noticeId: string) => call<null>("notices.dismiss", noticeId),
  openNotice: (noticeId: string, button: number) => call<boolean>("notices.open", noticeId, button),
  dismissAnnouncement: (version: string) => call<null>("announcement.dismiss", version),
  insightSettings: () => call<AdcodeInsightSettings>("insights.settings"),
  configureInsights: (patch: Partial<AdcodeInsightSettings>) =>
    call<AdcodeInsightSettings>("insights.configure", patch),
  event: (name: string) => call<null>("insights.event", name),
  legacyImport: () => call<AdcodeLegacyImport | null>("legacyImport.get"),
  dismissLegacyImport: () => call<null>("legacyImport.dismiss"),
  subscribe: (listener: (event: AdcodeEvent) => void): (() => void) =>
    getAdcodeBridge()?.on(listener) ?? (() => undefined),
};
