import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  AuthProvidersManageScope,
  ProviderDriverKind,
  ProviderInstanceId,
  type EnvironmentId,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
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
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentScope } from "~/state/session";
import { SettingsRow } from "../components/settings/settingsLayout";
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
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const [phase, setPhase] = useState<Phase>("idle");

  const instance = settings.providerInstances?.[INSTANCE_ID];
  const installed = instance !== undefined && instance.driver === OPENCODE_DRIVER;
  const installedFingerprint =
    instance?.environment?.find((variable) => variable.name === FINGERPRINT_VARIABLE)?.value ??
    null;

  const stale =
    installed &&
    fingerprint !== null &&
    typeof installedFingerprint === "string" &&
    installedFingerprint !== fingerprint;

  const fail = (description: string) =>
    toastManager.add({
      type: "error",
      title: gt`Couldn't update the OpenCode models`,
      description,
    });

  const install = async () => {
    setPhase("working");
    // Offline, the ADCode list can't be fetched; OpenCode's own free models still work.
    const config = (await adcode.openCodeConfig()) ?? OFFLINE_CONFIG;
    // An in-place update leaves the running OpenCode server on its old model list (seen with
    // 2.4.1), so an existing instance is replaced rather than patched.
    if (installed) await persist({ operation: "remove", instanceId: INSTANCE_ID });
    const result = await persist({
      operation: "upsert",
      instanceId: INSTANCE_ID,
      instance: {
        driver: OPENCODE_DRIVER,
        displayName: "OpenCode",
        enabled: true,
        environment: [
          { name: CONFIG_VARIABLE, value: config.json, sensitive: true },
          { name: FINGERPRINT_VARIABLE, value: config.fingerprint, sensitive: false },
        ],
      },
    });
    setPhase("idle");
    void refreshGateway();
    if (result._tag === "Failure") {
      const error = squashAtomCommandFailure(result);
      return fail(error instanceof Error ? error.message : gt`The settings update failed.`);
    }
    toastManager.add({ type: "success", title: gt`OpenCode is ready with free models` });
  };

  const remove = async () => {
    setPhase("working");
    const result = await persist({ operation: "remove", instanceId: INSTANCE_ID });
    setPhase("idle");
    if (result._tag === "Failure") fail(gt`The settings update failed.`);
  };

  const models = status?.models ?? [];
  const free = models.filter((model) => !model.paid);
  const paid = models.filter((model) => model.paid);

  return (
    <>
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
            {installed ? (
              <Button variant="ghost-muted" disabled={phase === "working"} onClick={remove}>
                <T>Remove</T>
              </Button>
            ) : null}
            <Button disabled={phase === "working" || !canManage} onClick={install}>
              {phase === "working" ? <Spinner className="size-3.5" /> : null}
              {installed ? stale ? <T>Update</T> : <T>Reinstall</T> : <T>Add to OpenCode</T>}
            </Button>
          </div>
        }
      />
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
            {installed ? (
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
    </>
  );
}

export function ModelsRows() {
  const environmentId = usePrimaryEnvironmentId();
  if (environmentId === null) {
    return (
      <SettingsRow
        title={<T>OpenCode models</T>}
        description={<T>Connect to a workspace to add these to OpenCode.</T>}
      />
    );
  }
  return <ModelsForEnvironment environmentId={environmentId} />;
}
