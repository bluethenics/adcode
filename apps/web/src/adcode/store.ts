import type {
  AdcodeAccountState,
  AdcodeAdSettings,
  AdcodeDeviceCode,
  AdcodeEarnings,
  AdcodeToast,
} from "@adcode/ads/bridge";
import { create } from "zustand";

import { adcode, hasAdcodeBridge } from "./client";

interface AdcodeState {
  readonly available: boolean;
  readonly account: AdcodeAccountState | null;
  readonly earnings: AdcodeEarnings | null;
  readonly adSettings: AdcodeAdSettings | null;
  readonly toast: AdcodeToast | null;
  readonly deviceCode: AdcodeDeviceCode | null;
}

export const useAdcodeStore = create<AdcodeState>(() => ({
  available: hasAdcodeBridge(),
  account: null,
  earnings: null,
  adSettings: null,
  toast: null,
  deviceCode: null,
}));

let started = false;

/** Subscribe once and fetch the first answers. Safe to call more than once. */
export function startAdcodeStore(): void {
  if (started || !hasAdcodeBridge()) return;
  started = true;
  adcode.subscribe((event) => {
    switch (event.type) {
      case "account":
        useAdcodeStore.setState({ account: event.payload, deviceCode: null });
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
  void adcode.earnings().then((earnings) => earnings && useAdcodeStore.setState({ earnings }));
  void adcode
    .adSettings()
    .then((adSettings) => adSettings && useAdcodeStore.setState({ adSettings }));
}

// Subscribing at import means no component has to remember to start it, and a hot reload restarts it.
startAdcodeStore();

if (import.meta.env.DEV)
  (globalThis as { __adcodeStore?: typeof useAdcodeStore }).__adcodeStore = useAdcodeStore;
