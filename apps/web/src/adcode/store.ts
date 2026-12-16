import type {
  AccountBanState,
  AdcodeAccountState,
  AdcodeAdSettings,
  AdcodeAnnouncement,
  AdcodeInsightSettings,
  AdcodeLegacyImport,
  AdcodeNotice,
  AdcodeDeviceCode,
  AdcodeEarnings,
  AdcodeGatewayAllowance,
  AdcodeGatewayStatus,
  AdcodeToast,
} from "@adcode/ads/bridge";
import { create } from "zustand";
import { useEffect } from "react";

import { adcode, hasAdcodeBridge } from "./client";

export type CommunityDraft = { insert?: (text: string) => boolean };

export function openCommunity(draft: CommunityDraft = {}) {
  useAdcodeStore.setState({ community: draft });
}

interface AdcodeState {
  readonly community: CommunityDraft | null;
  readonly available: boolean;
  readonly cardContext: { readonly root: string | null } | null;
  readonly account: AdcodeAccountState | null;
  readonly ban: AccountBanState;
  readonly earnings: AdcodeEarnings | null;
  readonly adSettings: AdcodeAdSettings | null;
  readonly toast: AdcodeToast | null;
  readonly deviceCode: AdcodeDeviceCode | null;
  readonly gateway: GatewayView | null;
  readonly notices: readonly AdcodeNotice[];
  readonly announcement: AdcodeAnnouncement | null;
  readonly legacyImport: AdcodeLegacyImport | null;
  readonly reportOpen: boolean;
  readonly insights: AdcodeInsightSettings | null;
}

/** What the models section shows, fetched together so it never renders half an answer. */
export interface GatewayView {
  readonly status: AdcodeGatewayStatus | null;
  readonly allowance: AdcodeGatewayAllowance | null;
  readonly fingerprint: string | null;
}

export const useAdcodeStore = create<AdcodeState>(() => ({
  available: hasAdcodeBridge(),
  cardContext: null,
  account: null,
  ban: { banned: false },
  earnings: null,
  adSettings: null,
  toast: null,
  deviceCode: null,
  gateway: null,
  notices: [],
  announcement: null,
  legacyImport: null,
  reportOpen: false,
  community: null,
  insights: null,
}));

export const ADCODE_ISSUES_URL = "https://github.com/bluethenics/adcode/issues/new";
export const ADCODE_SUPPORT_EMAIL = "adcode.support@gmail.com";

/**
 * Report a problem from wherever the app runs. The desktop app files it with the account, into
 * the team's Feedback inbox; a browser tab has no account runtime, so it opens a GitHub issue.
 */
export function openReportDialog(): void {
  if (hasAdcodeBridge()) {
    useAdcodeStore.setState({ reportOpen: true });
    return;
  }
  window.open(ADCODE_ISSUES_URL, "_blank", "noopener,noreferrer");
}

let gatewayLoad: Promise<void> | null = null;

/** Re-read the model list, allowance and the config fingerprint. Calls in flight are shared. */
export function refreshGateway(): Promise<void> {
  if (!hasAdcodeBridge()) return Promise.resolve();
  gatewayLoad ??= (async () => {
    const [status, allowance, config] = await Promise.all([
      adcode.gatewayStatus(),
      adcode.gatewayAllowance(),
      adcode.openCodeConfig(),
    ]);
    useAdcodeStore.setState({
      gateway: { status, allowance: allowance ?? null, fingerprint: config?.fingerprint ?? null },
    });
  })().finally(() => {
    gatewayLoad = null;
  });
  return gatewayLoad;
}

let started = false;

export function useSponsoredProject(visible: boolean, root: string | null) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- only the foreground chat supplies context to the desktop card host.
  useEffect(() => {
    if (!visible || !hasAdcodeBridge()) return;
    const cardContext = { root };
    useAdcodeStore.setState({ cardContext });
    return () => {
      if (useAdcodeStore.getState().cardContext === cardContext) {
        useAdcodeStore.setState({ cardContext: null });
      }
    };
  }, [visible, root]);
}

/** Subscribe once and fetch the first answers. Safe to call more than once. */
function startAdcodeStore(): void {
  if (started || !hasAdcodeBridge()) return;
  started = true;
  adcode.subscribe((event) => {
    switch (event.type) {
      case "account":
        useAdcodeStore.setState((state) => ({
          account: event.payload,
          deviceCode: null,
          community:
            state.account?.state === "linked" &&
            event.payload.state === "linked" &&
            state.account.uid === event.payload.uid
              ? state.community
              : null,
        }));
        void refreshGateway();
        break;
      case "ban":
        useAdcodeStore.setState({ ban: event.payload });
        break;
      case "earnings":
        useAdcodeStore.setState({ earnings: event.payload });
        break;
      case "deviceCode":
        useAdcodeStore.setState({ deviceCode: event.payload });
        break;
      case "toast":
        useAdcodeStore.setState({ toast: event.payload });
        break;
      case "notices":
        useAdcodeStore.setState({ notices: event.payload });
        break;
      case "announcement":
        useAdcodeStore.setState({ announcement: event.payload });
        break;
      case "legacyImport":
        useAdcodeStore.setState({ legacyImport: event.payload });
        break;
      case "toastClear":
        useAdcodeStore.setState((state) =>
          state.toast?.creativeId === event.payload.creativeId ? { toast: null } : state,
        );
        break;
    }
  });
  void adcode.accountStatus().then((account) => account && useAdcodeStore.setState({ account }));
  void adcode.ban(false).then((ban) => ban && useAdcodeStore.setState({ ban }));
  void adcode.earnings().then((earnings) => earnings && useAdcodeStore.setState({ earnings }));
  void refreshGateway();
  void adcode
    .notices()
    .then(
      (current) =>
        current &&
        useAdcodeStore.setState({ notices: current.notices, announcement: current.announcement }),
    );
  void adcode
    .legacyImport()
    .then((legacyImport) => legacyImport && useAdcodeStore.setState({ legacyImport }));
  void adcode
    .insightSettings()
    .then((insights) => insights && useAdcodeStore.setState({ insights }));
  void adcode
    .adSettings()
    .then((adSettings) => adSettings && useAdcodeStore.setState({ adSettings }));
}

// Subscribing at import means no component has to remember to start it, and a hot reload restarts it.
startAdcodeStore();

if (import.meta.env.DEV)
  (globalThis as { __adcodeStore?: typeof useAdcodeStore }).__adcodeStore = useAdcodeStore;
