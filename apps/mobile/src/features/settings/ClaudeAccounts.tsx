import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  createProviderAccount,
  editableProviderAccount,
  isNamedProviderAccount,
  providerAccountName,
  canAddProviderAccount,
  providerAccountDraft,
} from "@t3tools/client-runtime/provider-accounts";
import { useGT } from "gt-react-native";
import type { MenuAction } from "@react-native-menu/menu";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  isManagedSettingPath,
  PROVIDER_DISPLAY_NAMES,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ProviderInstanceMutation,
  type ServerProvider,
} from "@t3tools/contracts";
import { useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { m } from "../../i18n/messages";
import { uuidv4 } from "../../lib/uuid";
import { SymbolView } from "../../components/ui/AppSymbol";

import * as Dialog from "../../components/ui/Dialog";
import { ProviderIcon } from "../../components/ProviderIcon";
import { AppText as Text } from "../../components/ui/AppText";
import { ControlPill } from "../../components/ui/ControlPill";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { Menu } from "../../components/ui/Menu";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import {
  CLAUDE_DRIVER,
  claudeConfigDir,
  DEFAULT_CLAUDE_INSTANCE_ID,
  planClaudeAccountSave,
  type ClaudeAccountDraft,
} from "./claude-accounts";
import type { SettingsTarget } from "./settings-environment-filter";

function useProviderInstanceMutation(environment: SettingsTarget, provider = "Claude") {
  const gt = useGT();
  const mutate = useAtomCommand(serverEnvironment.mutateProviderInstance, {
    reportFailure: false,
    reportDefect: false,
  });
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(providerInstanceMutation: ProviderInstanceMutation) {
    if (pendingRef.current) return false;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    const result = await mutate({
      environmentId: environment.environmentId,
      input: { patch: {}, providerInstanceMutation },
    });
    pendingRef.current = false;
    setPending(false);
    if (result._tag === "Success") return true;
    if (!isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(
        failure instanceof Error
          ? (errorDisplayMessage(failure, m) ?? failure.message)
          : gt`Could not save the ${{ provider }} account.`,
      );
    }
    return false;
  }
  return { run, pending, error, setError };
}

export function OfflineProviderAccount({
  environment,
  provider,
  divider,
}: {
  readonly environment: SettingsTarget;
  readonly provider: ServerProvider;
  readonly divider: boolean;
}) {
  const gt = useGT();
  const [editing, setEditing] = useState(false);
  const kind = PROVIDER_DISPLAY_NAMES[provider.driver] ?? provider.driver;
  const { run, pending, error } = useProviderInstanceMutation(environment, kind);
  const { settings, managedPolicy } = environment.serverConfig;
  const instance = settings.providerInstances[provider.instanceId];
  const named = isNamedProviderAccount(provider.instanceId, instance);
  const configDir = claudeConfigDir(instance);
  const name = instance?.displayName ?? provider.displayName ?? kind;
  const status = !provider.enabled
    ? gt`Turned off`
    : provider.auth.status === "authenticated"
      ? gt`Signed in`
      : provider.auth.status === "unauthenticated"
        ? gt`Not signed in`
        : !provider.installed
          ? gt`Not installed`
          : null;
  const editable = named
    ? editableProviderAccount(provider.instanceId, settings.providerInstances, managedPolicy)
        ?.driver === provider.driver
    : provider.driver === CLAUDE_DRIVER &&
      canAddProviderAccount(CLAUDE_DRIVER, managedPolicy) &&
      (provider.instanceId === DEFAULT_CLAUDE_INSTANCE_ID || instance?.driver === CLAUDE_DRIVER) &&
      !isManagedSettingPath(managedPolicy, `providerInstances.${provider.instanceId}`);
  const removable = editable && provider.instanceId !== DEFAULT_CLAUDE_INSTANCE_ID;
  const actions: MenuAction[] = [
    { id: "edit", title: gt`Edit`, image: "pencil" },
    ...(removable
      ? [
          {
            id: "remove",
            title: gt`Remove`,
            image: "trash",
            attributes: { destructive: true },
          } satisfies MenuAction,
        ]
      : []),
  ];
  function remove() {
    Dialog.alert(
      gt`Remove ${{ account: name }}?`,
      gt`It leaves the model picker on ${{ environment: environment.label }}. The config folder and its sign-in stay on the server.`,
      [
        { text: gt`Cancel`, style: "cancel" },
        {
          text: gt`Remove`,
          style: "destructive",
          onPress: () => {
            void run({ operation: "remove", instanceId: provider.instanceId });
          },
        },
      ],
    );
  }
  return (
    <View className={divider ? "border-t border-border-subtle" : undefined}>
      <View className="min-h-16 flex-row items-center gap-3 px-4 py-3">
        <ProviderIcon provider={provider.driver} size={22} />
        <View className="min-w-0 shrink grow gap-0.5">
          <Text textRole="body" className="text-foreground" numberOfLines={1}>
            {name}
          </Text>
          <Text textRole="footnote" className="text-foreground-muted" numberOfLines={2}>
            {[
              name === kind || name.startsWith(`${kind} · `) ? null : kind,
              status,
              named ? null : configDir || gt`Default config folder`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        {editing || !editable ? null : (
          <Menu
            accessible
            accessibilityRole="button"
            accessibilityLabel={gt`${{ account: name }} options`}
            title={name}
            actions={actions}
            onPressAction={({ nativeEvent }) => {
              if (pending) return;
              if (nativeEvent.event === "edit") setEditing(true);
              else if (nativeEvent.event === "remove") remove();
            }}
          >
            <ControlPill
              icon="ellipsis"
              accessibilityLabel={gt`${{ account: name }} options`}
              disabled={pending}
            />
          </Menu>
        )}
      </View>
      {editing && editable ? (
        <ProviderAccountForm
          environment={environment}
          instanceId={provider.instanceId}
          driver={named ? provider.driver : undefined}
          initial={{
            name: named
              ? providerAccountName(provider.driver, name)
              : (instance?.displayName ?? ""),
            configDir,
          }}
          onDone={() => setEditing(false)}
        />
      ) : error ? (
        <Text accessibilityRole="alert" className="px-4 pb-3 text-danger-foreground">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function AddProviderAccount({
  environment,
  driver,
}: {
  readonly environment: SettingsTarget;
  readonly driver?: ProviderDriverKind;
}) {
  const gt = useGT();
  const provider = driver ? (PROVIDER_DISPLAY_NAMES[driver] ?? driver) : "Claude";
  const [adding, setAdding] = useState(false);
  return (
    <View className="border-t border-border-subtle">
      {adding ? (
        <ProviderAccountForm
          environment={environment}
          instanceId={null}
          driver={driver}
          initial={{ name: "", configDir: "" }}
          onDone={() => setAdding(false)}
        />
      ) : (
        <ListActionRow
          icon="plus"
          label={gt`Add ${{ provider }} account`}
          description={
            driver
              ? undefined
              : gt`Use a ${{ provider: "Claude" }} config folder that is already signed in on this server.`
          }
          onPress={() => setAdding(true)}
        />
      )}
    </View>
  );
}

export function ProviderAccountForm({
  environment,
  driver,
  instanceId,
  initial,
  onDone,
}: {
  readonly environment: SettingsTarget;
  readonly driver?: ProviderDriverKind | undefined;
  readonly instanceId: ProviderInstanceId | null;
  readonly initial: ClaudeAccountDraft;
  readonly onDone: () => void;
}) {
  const gt = useGT();
  const [draft, setDraft] = useState(initial);
  const [useFolder, setUseFolder] = useState(!driver);
  const provider = driver ? (PROVIDER_DISPLAY_NAMES[driver] ?? driver) : "Claude";
  const { run, pending, error, setError } = useProviderInstanceMutation(environment, provider);
  const instances = environment.serverConfig.settings.providerInstances;
  const account =
    driver && !useFolder
      ? providerAccountDraft(driver, draft.name, instances, instanceId ?? undefined)
      : null;
  const duplicate =
    account?.duplicate ??
    (!!draft.name.trim() &&
      Object.entries(instances).some(
        ([id, instance]) =>
          id !== instanceId &&
          instance.driver === CLAUDE_DRIVER &&
          instance.displayName?.trim().toLowerCase() === draft.name.trim().toLowerCase(),
      ));
  const disabled =
    pending ||
    duplicate ||
    ((instanceId === null || account !== null) && !draft.name.trim()) ||
    (instanceId !== DEFAULT_CLAUDE_INSTANCE_ID && useFolder && !draft.configDir.trim());
  function submit(mutation: ProviderInstanceMutation) {
    void run(mutation).then((saved) => {
      if (saved) onDone();
    });
  }
  function save() {
    if (disabled) return;
    if (driver && account) {
      if (instanceId === null) {
        submit(createProviderAccount(driver, account.displayName, uuidv4()));
      } else {
        const current = editableProviderAccount(
          instanceId,
          instances,
          environment.serverConfig.managedPolicy,
        );
        if (!current || current.driver !== driver) return;
        submit({
          operation: "upsert",
          instanceId,
          instance: { ...current, displayName: account.displayName },
        });
      }
      return;
    }
    const plan = planClaudeAccountSave({
      providerInstances: environment.serverConfig.settings.providerInstances,
      policy: environment.serverConfig.managedPolicy,
      instanceId,
      draft,
    });
    if ("error" in plan) {
      setError(plan.error);
      return;
    }
    submit(plan.mutation);
  }
  function field(key: keyof ClaudeAccountDraft, label: string, placeholder: string) {
    return (
      <TextInput
        accessibilityLabel={label}
        className="rounded-lg border border-border-subtle px-3 py-2 text-base text-foreground"
        placeholderTextColorClassName="accent-foreground-muted"
        placeholder={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!pending}
        value={draft[key]}
        onChangeText={(value) => {
          setError(null);
          setDraft((current) => ({ ...current, [key]: value }));
        }}
      />
    );
  }
  return (
    <View className="gap-3 px-4 py-4">
      {driver ? (
        <Text textRole="body" className="text-foreground">
          {instanceId ? gt`Account name` : gt`Add ${{ provider }} account`}
        </Text>
      ) : null}
      <Text textRole="footnote" className="text-foreground-muted">
        {useFolder
          ? gt`Point at a ${{ variable: "CLAUDE_CONFIG_DIR" }} folder on ${{ environment: environment.label }} where ${{ product: "Claude Code" }} is already signed in. Sign in there with the ${{ cli: "Claude CLI" }} first.`
          : gt`Use a separate sign-in on this server. Choose the account in the model picker.`}
      </Text>
      {field("name", gt`Account name`, gt`Name, e.g. Work`)}
      {driver === CLAUDE_DRIVER && instanceId === null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: useFolder, disabled: pending }}
          className="min-h-11 flex-row items-center gap-2"
          disabled={pending}
          onPress={() => {
            setError(null);
            setUseFolder(!useFolder);
          }}
        >
          <SymbolView
            name={useFolder ? "chevron.down" : "chevron.right"}
            size={14}
            tintColorClassName="accent-foreground-muted"
          />
          <Text className="min-w-0 flex-1 text-sm text-foreground">{gt`Use an existing config folder`}</Text>
        </Pressable>
      ) : null}
      {useFolder
        ? field(
            "configDir",
            gt`${{ provider: "Claude" }} config folder`,
            gt`Config folder, e.g. ${{ path: "~/.claude-work" }}`,
          )
        : null}
      {duplicate || error ? (
        <Text accessibilityRole="alert" className="text-danger-foreground">
          {duplicate ? gt`Choose a different account name.` : error}
        </Text>
      ) : null}
      <View className="flex-row justify-end gap-2">
        <ControlPill variant="pill" label={gt`Cancel`} disabled={pending} onPress={onDone} />
        <ControlPill
          variant="primary"
          label={instanceId === null ? gt`Add` : gt`Save`}
          disabled={disabled}
          onPress={save}
        />
      </View>
    </View>
  );
}
