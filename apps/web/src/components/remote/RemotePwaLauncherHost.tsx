import type { EnvironmentId } from "@t3tools/contracts";
import { create } from "zustand";

import { RemotePwaLauncherDialog } from "./RemotePwaLauncherDialog";

interface RemotePwaLauncherState {
  readonly open: boolean;
  readonly environmentId: EnvironmentId | null;
  readonly openLauncher: (environmentId?: EnvironmentId | null) => void;
  readonly closeLauncher: () => void;
}

const useRemotePwaLauncherStore = create<RemotePwaLauncherState>((set) => ({
  open: false,
  environmentId: null,
  openLauncher: (environmentId = null) => set({ open: true, environmentId }),
  closeLauncher: () => set({ open: false }),
}));

export function openRemotePwaLauncher(environmentId?: EnvironmentId | null): void {
  useRemotePwaLauncherStore.getState().openLauncher(environmentId ?? null);
}

export function RemotePwaLauncherHost() {
  const open = useRemotePwaLauncherStore((state) => state.open);
  const environmentId = useRemotePwaLauncherStore((state) => state.environmentId);
  const closeLauncher = useRemotePwaLauncherStore((state) => state.closeLauncher);

  return (
    <RemotePwaLauncherDialog
      open={open}
      environmentId={environmentId}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) closeLauncher();
      }}
    />
  );
}
