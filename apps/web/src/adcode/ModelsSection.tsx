import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  AuthProvidersManageScope,
  isManagedDriverAllowed,
  isProviderAvailable,
  ProviderDriverKind,
  ProviderInstanceId,
  type EnvironmentId,
} from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { toastManager } from "~/components/ui/toast";
import {
  useEnvironmentSettings,
  usePersistEnvironmentProviderInstanceMutation,
} from "~/hooks/useSettings";
import { isLocalEnvironmentDisabled } from "~/localEnvironment";
import { getOnboardingProviderState } from "~/onboarding/providerReadiness.logic";
import { isInstallRunning } from "~/onboarding/welcomeSetup.logic";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useManagedPolicy } from "~/state/managedPolicy";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { useEnvironmentScope } from "~/state/session";
import { SettingsRow, SettingsSection } from "../components/settings/settingsLayout";
import { adcode } from "./client";
import { refreshGateway, useAdcodeStore } from "./store";

const OPENCODE_DRIVER = ProviderDriverKind.make("opencode");
const INSTANCE_ID = ProviderInstanceId.make("adcode-models");
const CONFIG_VARIABLE = "OPENCODE_CONFIG_CONTENT";
const FINGERPRINT_VARIABLE = "ADCODE_GATEWAY_FINGERPRINT";

type Phase = "idle" | "working";

const OFFLINE_CONFIG = {
  json: JSON.stringify({
    $schema: "https://opencode.ai/config.json",
    enabled_providers: ["opencode"],
  }),
  fingerprint: "offline",
} as const;

/** The cloud labels paid models in their names; the groups below already say so. */
const plainName = (name: string): string => name.replace(/\s*·\s*Paid credits$/i, "");

function ModelGroup({
  label,
  models,
  variant,
}: {
  readonly label: ReactNode;
  readonly models: readonly { readonly id: string; readonly name: string }[];
  readonly variant: "success" | "outline";
}) {
  if (models.length === 0) return null;
  return (
    <div className="grid gap-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {models.map((model) => (
          <Badge key={model.id} variant={variant}>
            {plainName(model.name)}
          </Badge>
        ))}
      </div>
    </div>
  );
}

function ModelsForEnvironment({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const gateway = useAdcodeStore((state) => state.gateway);
  const status = gateway?.status ?? null;
  const allowance = gateway?.allowance ?? null;
  const fingerprint = gateway?.fingerprint ?? null;
  const loaded = gateway !== null;
  const signedIn = useAdcodeStore((state) => state.account?.state === "linked");
  const settings = useEnvironmentSettings(environmentId);
  const persist = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const instance = settings.providerInstances?.[INSTANCE_ID];
  const configured = instance?.driver === OPENCODE_DRIVER;
  const config = instance?.config;
  const customRuntime =
    config !== null &&
    typeof config === "object" &&
    (("serverUrl" in config && typeof config.serverUrl === "string" && !!config.serverUrl.trim()) ||
      ("binaryPath" in config &&
        typeof config.binaryPath === "string" &&
        !["", "opencode"].includes(config.binaryPath.trim())));
  const allowed = isManagedDriverAllowed(useManagedPolicy(environmentId), OPENCODE_DRIVER);
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const canInstall = useAtomValue(
    serverEnvironment.startProviderInstall.permissionAtom(environmentId),
  );
  const canCancel = useAtomValue(
    serverEnvironment.cancelProviderInstall.permissionAtom(environmentId),
  );
  const provider = useAtomValue(serverEnvironment.providersValueAtom(environmentId), (providers) =>
    providers?.find(
      (entry) => entry.instanceId === INSTANCE_ID && entry.driver === OPENCODE_DRIVER,
    ),
  );
  const target = { environmentId, input: { instanceId: INSTANCE_ID } };
  const installation = useEnvironmentQuery(
    configured && allowed && !customRuntime ? serverEnvironment.providerInstallState(target) : null,
    useMessages(),
  );
  const startInstall = useAtomCommand(serverEnvironment.startProviderInstall);
  const cancelInstall = useAtomCommand(serverEnvironment.cancelProviderInstall);
  const refresh = useAtomCommand(serverEnvironment.refreshProviders);
  const [phase, setPhase] = useState<Phase>("idle");
  const [preInstallCheck, setPreInstallCheck] = useState<string | null>(null);
  const progress = installation.data;
  const installing = isInstallRunning(progress);
  const busy = phase === "working" || installing;
  const waitingForCheck =
    progress?.phase === "succeeded" && provider?.checkedAt === preInstallCheck;
  const providerState = waitingForCheck ? "checking" : getOnboardingProviderState(provider);
  const ready =
    providerState === "ready" &&
    provider &&
    isProviderAvailable(provider) &&
    provider.models.length > 0 &&
    !provider.modelsRetained;
  const installedFingerprint =
    instance?.environment?.find((variable) => variable.name === FINGERPRINT_VARIABLE)?.value ??
    null;
  const stale = configured && fingerprint !== null && installedFingerprint !== fingerprint;
  const fail = (description: string) =>
    toastManager.add({
      type: "error",
      title: gt`Couldn't update the OpenCode models`,
      description,
    });

  const configure = async () => {
    setPhase("working");
    try {
      const online = await adcode.openCodeConfig(configured);
      // A failed refresh must not clear an existing model list or its gateway credential.
      if (!online && configured && installedFingerprint !== "offline") {
        return fail(gt`The model list couldn't be loaded. Check your connection.`);
      }
      const config = online ?? OFFLINE_CONFIG;
      const otherVariables = instance?.environment?.filter(
        (variable) => variable.name !== CONFIG_VARIABLE && variable.name !== FINGERPRINT_VARIABLE,
      );
      const result = await persist({
        operation: "upsert",
        instanceId: INSTANCE_ID,
        instance: {
          ...instance,
          driver: OPENCODE_DRIVER,
          displayName: instance?.displayName ?? "ADCode models",
          enabled: true,
          environment: [
            ...(otherVariables ?? []),
            { name: CONFIG_VARIABLE, value: config.json, sensitive: true },
            { name: FINGERPRINT_VARIABLE, value: config.fingerprint, sensitive: false },
          ],
        },
      });
      if (result._tag === "Failure") {
        const error = squashAtomCommandFailure(result);
        return fail(error instanceof Error ? error.message : gt`The settings update failed.`);
      }
      void refreshGateway();
      void refresh(target);
    } finally {
      setPhase("idle");
    }
  };

  const remove = async () => {
    setPhase("working");
    try {
      const result = await persist({ operation: "remove", instanceId: INSTANCE_ID });
      if (result._tag === "Failure") fail(gt`The settings update failed.`);
    } finally {
      setPhase("idle");
    }
  };

  if (!allowed) return null;
  if (instance && (!configured || customRuntime || !installedFingerprint)) {
    return (
      <SettingsSection title={gt`OpenCode models`}>
        <SettingsRow title="OpenCode" description={gt`Check this agent in Settings → Providers.`} />
      </SettingsSection>
    );
  }
  const name = "OpenCode";
  const needsInstall = providerState === "install" && provider && isProviderAvailable(provider);
  const setupStatus =
    progress?.phase === "downloading"
      ? progress.totalBytes === null
        ? gt`Downloading ${{ downloaded: (progress.downloadedBytes / 1_000_000).toFixed(1) }} MB.`
        : gt`Downloading ${{ downloaded: (progress.downloadedBytes / 1_000_000).toFixed(1) }} MB of ${{ total: (progress.totalBytes / 1_000_000).toFixed(1) }} MB.`
      : progress?.phase === "extracting"
        ? gt`Extracting ${{ name }}.`
        : progress?.phase === "verifying" || providerState === "checking"
          ? gt`Checking ${{ name }}.`
          : ready
            ? gt`Ready`
            : progress?.phase === "failed"
              ? (progress.message ?? gt`Provider setup failed. Try again.`)
              : needsInstall
                ? gt`Download OpenCode 2 for ADCode only. It can upgrade an older OpenCode database on first use.`
                : (provider?.unavailableReason ??
                  provider?.message ??
                  gt`Check this agent in Settings → Providers.`);

  const setupAction = () => {
    const operationId = progress?.operationId;
    if (installing && operationId) {
      return (
        <Button
          size="sm"
          variant="outline"
          disabled={!canCancel}
          onClick={() =>
            void cancelInstall({ environmentId, input: { instanceId: INSTANCE_ID, operationId } })
          }
        >
          <T>Cancel installation</T>
        </Button>
      );
    }
    if (needsInstall) {
      return (
        <Button
          size="sm"
          disabled={busy || !canInstall || !!installation.error}
          onClick={() => {
            setPreInstallCheck(provider.checkedAt);
            void startInstall(target);
          }}
        >
          {gt`Install ${{ name }}`}
        </Button>
      );
    }
    if (ready) return <Badge variant="success">{provider.version ?? name}</Badge>;
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={busy || !canManage}
        onClick={() => void refresh(target)}
      >
        <T>Refresh provider status</T>
      </Button>
    );
  };

  const models = status?.models ?? [];
  const free = models.filter((model) => !model.paid);
  const paid = models.filter((model) => model.paid);

  return (
    <SettingsSection title={gt`OpenCode models`}>
      <SettingsRow
        title={<T>Set up OpenCode with free models</T>}
        description={
          <T>
            Gives OpenCode its own free models, no key needed, plus the models on your ADCode
            account. Free ones cost nothing; paid ones draw down your credits.
          </T>
        }
        control={
          <div className="flex items-center gap-2">
            {configured ? (
              <Button variant="ghost-muted" disabled={busy || !canManage} onClick={remove}>
                <T>Remove</T>
              </Button>
            ) : null}
            <Button disabled={busy || !canManage} onClick={configure}>
              {phase === "working" ? <Spinner className="size-3.5" /> : null}
              {configured ? <T>Update</T> : <T>Add to OpenCode</T>}
            </Button>
          </div>
        }
      />
      {configured ? (
        <SettingsRow
          title={name}
          description={<span role="status">{installation.error ?? setupStatus}</span>}
          control={setupAction()}
        />
      ) : null}
      {signedIn ? null : (
        <p className="px-3 pb-3 text-xs text-muted-foreground sm:px-4">
          <T>
            OpenCode's own free models work without an account. Sign in above to add the ADCode
            ones.
          </T>
        </p>
      )}
      {stale ? (
        <p className="px-3 pb-3 text-xs text-warning-foreground sm:px-4">
          <T>The model list or port changed. Update to keep OpenCode in step.</T>
        </p>
      ) : null}
      <div className="grid gap-2 px-3 py-3.5 sm:px-4">
        {!loaded ? (
          <div className="grid gap-2" aria-busy>
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        ) : status?.available !== true ? (
          <p className="text-sm text-muted-foreground">
            <T>The model list couldn't be loaded. Check your connection.</T>
          </p>
        ) : (
          <>
            <ModelGroup
              label={<T>ADCode models that are free</T>}
              models={free}
              variant="success"
            />
            <ModelGroup
              label={<T>ADCode models that use credits</T>}
              models={paid}
              variant="outline"
            />
            {configured ? (
              <p className="text-xs text-muted-foreground">
                <T>OpenCode's own free models are in the same list, with no account needed.</T>
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {allowance === null ? (
                <T>Sign in to see today's allowance.</T>
              ) : allowance.unlimited || allowance.dailyRequests >= 100_000 ? (
                <T>No daily limit on your plan.</T>
              ) : (
                gt`${allowance.requestsToday.toLocaleString()} of ${allowance.dailyRequests.toLocaleString()} requests used today.`
              )}
            </p>
          </>
        )}
      </div>
    </SettingsSection>
  );
}

export function ModelsSection() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  if (environmentId === null || isLocalEnvironmentDisabled()) {
    return (
      <SettingsSection title={gt`OpenCode models`}>
        <SettingsRow
          title="OpenCode"
          description={<T>Connect to a workspace to add these to OpenCode.</T>}
        />
      </SettingsSection>
    );
  }
  return <ModelsForEnvironment environmentId={environmentId} />;
}
