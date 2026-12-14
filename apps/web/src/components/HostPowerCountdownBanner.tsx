import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { EnvironmentId, HostPowerPendingAction } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { MoonIcon, PowerIcon, XIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { m } from "~/i18n/messages";
import { useEnvironments } from "~/state/environments";
import { environmentHostPowerAtom } from "~/state/presentation";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "./ui/button";
import { toastManager } from "./ui/toast";

function useCountdownNow(active: boolean): number {
  const subscribe = (onChange: () => void) => {
    if (!active) return () => {};
    const timer = setInterval(onChange, 1_000);
    return () => clearInterval(timer);
  };
  return useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 1_000) * 1_000);
}

function secondsUntil(executeAt: string, nowMs: number): number {
  const targetMs = Date.parse(executeAt);
  if (!Number.isFinite(targetMs)) return 0;
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1_000));
}

function PendingPowerRow(props: {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly pending: HostPowerPendingAction;
  readonly nowMs: number;
}) {
  const gt = useGT();
  const canCancel = useAtomValue(
    serverEnvironment.cancelHostPowerAction.permissionAtom(props.environmentId),
  );
  const cancelAction = useAtomCommand(serverEnvironment.cancelHostPowerAction);
  const [cancelling, setCancelling] = useState(false);

  const remaining = secondsUntil(props.pending.executeAt, props.nowMs);
  const isShutdown = props.pending.action === "shutdown";
  const afterAgents = props.pending.reason === "after-agents-finish";

  const onCancel = async () => {
    setCancelling(true);
    const result = await cancelAction({ environmentId: props.environmentId, input: {} });
    setCancelling(false);
    if (result._tag === "Success") {
      toastManager.add({
        type: "info",
        title: isShutdown
          ? gt`Cancelled shut down on ${{ environment: props.label }}`
          : gt`Cancelled sleep on ${{ environment: props.label }}`,
      });
      return;
    }
    if (isAtomCommandInterrupted(result)) return;
    const error = squashAtomCommandFailure(result);
    toastManager.add({
      type: "error",
      title: gt`Could not cancel scheduled power action`,
      description:
        error instanceof Error
          ? (thrownErrorMessage(error, m) ?? error.message)
          : gt`An error occurred.`,
    });
  };

  return (
    <div
      role="alert"
      className="pointer-events-auto flex items-center gap-3 rounded-xl border border-warning/40 bg-card/95 px-3.5 py-2.5 shadow-lg backdrop-blur-md"
    >
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-lg bg-warning/15 text-warning-foreground"
      >
        {isShutdown ? <PowerIcon className="size-4" /> : <MoonIcon className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">
          {isShutdown
            ? gt`${{ environment: props.label }} will shut down in ${{ seconds: remaining }}s`
            : gt`${{ environment: props.label }} will sleep in ${{ seconds: remaining }}s`}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {afterAgents
            ? gt`Scheduled automatically after active agents finished.`
            : gt`Triggered from PC power controls.`}
        </p>
      </div>
      {canCancel ? (
        <Button
          size="sm"
          variant="outline"
          disabled={cancelling}
          onClick={() => void onCancel()}
        >
          <XIcon />
          <T>Cancel</T>
        </Button>
      ) : null}
    </div>
  );
}

export function HostPowerCountdownBanner() {
  const hostPowerByEnv = useAtomValue(environmentHostPowerAtom);
  const { environments } = useEnvironments();

  const entries: Array<{
    readonly environmentId: EnvironmentId;
    readonly label: string;
    readonly pending: HostPowerPendingAction;
  }> = [];

  for (const [environmentId, state] of hostPowerByEnv) {
    if (state.pending === null) continue;
    const env = environments.find((item) => item.environmentId === environmentId);
    entries.push({
      environmentId,
      label: env?.label ?? environmentId,
      pending: state.pending,
    });
  }

  const nowMs = useCountdownNow(entries.length > 0);
  if (entries.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 mx-auto flex w-full max-w-lg flex-col gap-2 px-4">
      {entries.map((entry) => (
        <PendingPowerRow
          key={entry.environmentId}
          environmentId={entry.environmentId}
          label={entry.label}
          pending={entry.pending}
          nowMs={nowMs}
        />
      ))}
    </div>
  );
}
