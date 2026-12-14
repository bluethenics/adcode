import {
  defaultInstanceIdForDriver,
  isManagedDriverAllowed,
  isManagedSettingPath,
  PROVIDER_DISPLAY_NAMES,
  ProviderInstanceId,
  providerAccountHomePath,
  type ManagedPolicySummary,
  ProviderDriverKind,
  type ServerProvider,
  type ProviderInstanceConfig,
  type ServerSettings,
} from "@t3tools/contracts";

const accountDrivers = [ProviderDriverKind.make("codex"), ProviderDriverKind.make("claudeAgent")];

// After removal only the saved thread's ID remains. Manual instance slugs have no driver contract.
export function unavailableNamedAccountDriver(
  instanceId: ProviderInstanceId,
  provider: Pick<ServerProvider, "driver" | "installed" | "auth"> | undefined,
) {
  if (provider?.installed && provider.auth.status !== "unauthenticated") return undefined;
  const match =
    /^(codex|claudeAgent)_[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.exec(
      instanceId,
    );
  return accountDrivers.find(
    (driver) => driver === match?.[1] && (!provider || provider.driver === driver),
  );
}

export function availableAccountDrivers(
  providers: readonly ServerProvider[],
  policy: ManagedPolicySummary | undefined,
) {
  return accountDrivers.filter(
    (driver) =>
      canAddProviderAccount(driver, policy) &&
      providers.some((provider) => provider.driver === driver && provider.setup?.canAuthenticate),
  );
}

export function canAddProviderAccount(
  driver: ProviderDriverKind,
  policy: ManagedPolicySummary | undefined,
) {
  if (!accountDrivers.includes(driver)) return false;
  if (
    !isManagedDriverAllowed(policy, driver) ||
    policy?.lockedSettings.includes("providerInstances")
  )
    return false;
  const locks = policy?.limits?.providers?.lockedInstanceFields?.[driver] ?? [];
  return !locks.some(
    (key) =>
      key === "config.homePath" || key === "config.shadowHomePath" || key === "config.setupMode",
  );
}

export function isNamedProviderAccount(
  instanceId: ProviderInstanceId,
  instance: ProviderInstanceConfig | undefined,
) {
  const config = instance?.config;
  return (
    !!instance &&
    accountDrivers.includes(instance.driver) &&
    instanceId !== defaultInstanceIdForDriver(instance.driver) &&
    typeof config === "object" &&
    config !== null &&
    "homePath" in config &&
    config.homePath === providerAccountHomePath(instanceId)
  );
}

export function isManualClaudeAccount(
  instanceId: ProviderInstanceId,
  instance: ProviderInstanceConfig | undefined,
) {
  const config = instance?.config;
  return (
    instance?.driver === "claudeAgent" &&
    instanceId !== defaultInstanceIdForDriver(instance.driver) &&
    typeof config === "object" &&
    config !== null &&
    "homePath" in config &&
    typeof config.homePath === "string" &&
    config.homePath.trim() !== "" &&
    config.homePath !== providerAccountHomePath(instanceId)
  );
}

export function providerAccountName(driver: ProviderDriverKind, displayName: string) {
  const prefix = `${PROVIDER_DISPLAY_NAMES[driver]} · `;
  return displayName.startsWith(prefix) ? displayName.slice(prefix.length) : displayName;
}

export function providerAccountDraft(
  driver: ProviderDriverKind,
  name: string,
  instances: ServerSettings["providerInstances"],
  editing?: ProviderInstanceId,
) {
  const trimmed = name.trim();
  const displayName = trimmed ? `${PROVIDER_DISPLAY_NAMES[driver]} · ${trimmed}` : "";
  const duplicate =
    !!trimmed &&
    Object.entries(instances).some(
      ([id, instance]) =>
        id !== editing &&
        instance.driver === driver &&
        instance.displayName?.trim().toLowerCase() === displayName.toLowerCase(),
    );
  return { displayName, duplicate };
}

export function createProviderAccount(
  driver: ProviderDriverKind,
  displayName: string,
  uuid: string,
) {
  // Removing an account can leave its login on disk. A reused name must never select that folder.
  const instanceId = ProviderInstanceId.make(`${driver}_${uuid}`);
  return {
    operation: "create" as const,
    instanceId,
    instance: {
      driver,
      enabled: true,
      displayName,
      config: {
        homePath: providerAccountHomePath(instanceId),
        ...(driver === "codex" ? { setupMode: "existing" } : {}),
      },
    },
  };
}

export function editableProviderAccount(
  instanceId: ProviderInstanceId,
  instances: ServerSettings["providerInstances"],
  policy: ManagedPolicySummary | undefined,
) {
  const instance = instances[instanceId];
  return instance &&
    (isNamedProviderAccount(instanceId, instance) ||
      (isManualClaudeAccount(instanceId, instance) &&
        canAddProviderAccount(instance.driver, policy))) &&
    !isManagedSettingPath(policy, `providerInstances.${instanceId}`) &&
    isManagedDriverAllowed(policy, instance.driver)
    ? instance
    : undefined;
}
