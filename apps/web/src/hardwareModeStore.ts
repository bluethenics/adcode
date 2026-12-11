import type { EnvironmentId } from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";
import { useServerConfigs } from "./state/entities";

export type AppWorkspaceMode = "code" | "hardware";

interface HardwareModeStoreState {
  workspaceMode: AppWorkspaceMode;
  activeDesignPathByWorkspace: Record<string, string>;
  setWorkspaceMode: (mode: AppWorkspaceMode) => void;
  setActiveDesignPath: (workspaceRoot: string, relativePath: string) => void;
}

const STORAGE_KEY = "adcode:hardware-mode:v1";

export const useHardwareModeStore = create<HardwareModeStoreState>()(
  persist(
    (set) => ({
      workspaceMode: "code",
      activeDesignPathByWorkspace: {},
      setWorkspaceMode: (workspaceMode) => set({ workspaceMode }),
      setActiveDesignPath: (workspaceRoot, relativePath) =>
        set((state) => ({
          activeDesignPathByWorkspace: {
            ...state.activeDesignPathByWorkspace,
            [workspaceRoot]: relativePath,
          },
        })),
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() =>
        resolveStorage(
          typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage,
        ),
      ),
    },
  ),
);

export function useHardwareLabEnabled(environmentId?: EnvironmentId | null): boolean {
  const configs = useServerConfigs();
  if (environmentId) {
    return configs.get(environmentId)?.settings.hardwareLabEnabled === true;
  }
  for (const config of configs.values()) {
    if (config.settings.hardwareLabEnabled === true) return true;
  }
  return false;
}
