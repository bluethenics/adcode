import type {
  AccountBanState,
  AdcodeAccountState,
  AdcodeAdSettings,
  AdcodeDeviceCode,
  AdcodeEarnings,
  AdcodeGatewayAllowance,
  AdcodeGatewayStatus,
  AdcodeToast,
} from "@adcode/ads/bridge";
import { create } from "zustand";

import { adcode, hasAdcodeBridge } from "./client";

interface AdcodeState {
  readonly available: boolean;
  readonly account: AdcodeAccountState | null;
  readonly ban: AccountBanState;
  readonly earnings: AdcodeEarnings | null;
  readonly adSettings: AdcodeAdSettings | null;
  readonly toast: AdcodeToast | null;
  readonly deviceCode: AdcodeDeviceCode | null;
  readonly gateway: GatewayView | null;
}

/** What the models section shows, fetched together so it never renders half an answer. */
export interface GatewayView {
  readonly status: AdcodeGatewayStatus | null;
  readonly allowance: AdcodeGatewayAllowance | null;
  readonly fingerprint: string | null;
}

export const useAdcodeStore = create<AdcodeState>(() => ({
  available: hasAdcodeBridge(),
  account: null,
  ban: { banned: false },
  earnings: null,
  adSettings: null,
  toast: null,
  deviceCode: null,
  gateway: null,
}));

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

/** Subscribe once and fetch the first answers. Safe to call more than once. */
export function startAdcodeStore(): void {
  if (started || !hasAdcodeBridge()) return;
  started = true;
  adcode.subscribe((event) => {
    switch (event.type) {
      case "account":
        useAdcodeStore.setState({ account: event.payload, deviceCode: null });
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
    .adSettings()
    .then((adSettings) => adSettings && useAdcodeStore.setState({ adSettings }));
}

// Subscribing at import means no component has to remember to start it, and a hot reload restarts it.
startAdcodeStore();

if (import.meta.env.DEV)
  (globalThis as { __adcodeStore?: typeof useAdcodeStore }).__adcodeStore = useAdcodeStore;
