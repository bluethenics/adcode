import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  canAddProviderAccount,
  createProviderAccount,
  editableProviderAccount,
  isNamedProviderAccount,
  providerAccountDraft,
  providerAccountName,
} from "@t3tools/client-runtime/provider-accounts";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthProvidersManageScope,
  isManagedDriverAllowed,
  isManagedSettingPath,
  PROVIDER_DISPLAY_NAMES,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ProviderInstanceMutation,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Equal from "effect/Equal";
import { msg } from "gt-i18n";
import { useRef, useState, type ReactNode } from "react";
import { Text, TextInput, View } from "nitro-ui-renderer";

import { useMessages } from "../../i18n/messages.ts";
import { randomUUID } from "../../platform/native.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { readEnvironmentScope, serverEnvironment } from "../../state/server.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";
import { showAlert } from "../../ui/uikit.ts";
import { ProviderIcon } from "../modelPicker/ProviderIcon.tsx";
import { EllipsisMenu } from "./EllipsisMenu.tsx";
import {
  CLAUDE_DRIVER,
  claudeConfigDir,
  DEFAULT_CLAUDE_INSTANCE_ID,
  planClaudeAccountSave,
  type ClaudeAccountDraft,
} from "./claudeAccounts.ts";
import { settingsTargetsAtom, type SettingsTarget } from "./EnvironmentPicker.tsx";

function useProviderInstanceMutation(environment: SettingsTarget, driver: ProviderDriverKind) {
  const m = useMessages();
  const provider = PROVIDER_DISPLAY_NAMES[driver] ?? driver;
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(providerInstanceMutation: ProviderInstanceMutation) {
    if (pendingRef.current) return false;
    const latest = appAtomRegistry
      .get(settingsTargetsAtom)
      .find((target) => target.environmentId === environment.environmentId)?.serverConfig;
    const { instanceId, operation } = providerInstanceMutation;
    const current = latest?.settings.providerInstances[instanceId];
    const failed = m(msg`Could not save the ${{ provider }} account.`);
    if (
      !latest ||
      !readEnvironmentScope(environment.environmentId, AuthProvidersManageScope) ||
      !isManagedDriverAllowed(latest.managedPolicy, driver) ||
      isManagedSettingPath(latest.managedPolicy, `providerInstances.${instanceId}`) ||
      !Equal.equals(current, environment.serverConfig.settings.providerInstances[instanceId]) ||
      (operation === "create" && !canAddProviderAccount(driver, latest.managedPolicy)) ||
      (operation !== "create" &&
        instanceId !== DEFAULT_CLAUDE_INSTANCE_ID &&
        editableProviderAccount(instanceId, latest.settings.providerInstances, latest.managedPolicy)
          ?.driver !== driver)
    ) {
      setError(failed);
      return false;
    }
    pendingRef.current = true;
    setPending(true);
    setError(null);
    const result = await runAtomCommand(
      appAtomRegistry,
      serverEnvironment.mutateProviderInstance,
      { environmentId: environment.environmentId, input: { patch: {}, providerInstanceMutation } },
      { reportFailure: false, reportDefect: false },
    );
    pendingRef.current = false;
    setPending(false);
    if (result._tag === "Success") return true;
    if (!isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(
        failure instanceof Error ? (errorDisplayMessage(failure, m) ?? failure.message) : failed,
      );
    }
    return false;
  }
  return { run, pending, error, setError };
}

export function AccountRow(props: {
  readonly environment: SettingsTarget;
  readonly provider: ServerProvider;
  readonly children?: ReactNode;
  readonly disabled?: boolean;
}) {
  const { environment, provider } = props;
  const m = useMessages();
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const { run, pending, error, setError } = useProviderInstanceMutation(
    environment,
    provider.driver,
  );
  const { settings, managedPolicy } = environment.serverConfig;
  const instance = settings.providerInstances[provider.instanceId];
  const named = isNamedProviderAccount(provider.instanceId, instance);
  const editable =
    editableProviderAccount(provider.instanceId, settings.providerInstances, managedPolicy)
      ?.driver === provider.driver ||
    (!props.children &&
      provider.driver === CLAUDE_DRIVER &&
      provider.instanceId === DEFAULT_CLAUDE_INSTANCE_ID &&
      canAddProviderAccount(CLAUDE_DRIVER, managedPolicy) &&
      !isManagedSettingPath(managedPolicy, `providerInstances.${provider.instanceId}`));
  if (props.children && !editable) return props.children;
  const configDir = claudeConfigDir(instance);
  const providerName = PROVIDER_DISPLAY_NAMES[provider.driver] ?? provider.driver;
  const name = instance?.displayName ?? provider.displayName ?? providerName;
  const status = !provider.enabled
    ? m(msg("Turned off"))
    : provider.auth.status === "authenticated"
      ? m(msg("Signed in"))
      : provider.auth.status === "unauthenticated"
        ? m(msg("Not signed in"))
        : !provider.installed
          ? m(msg("Not installed"))
          : null;
  const removable = editable && provider.instanceId !== DEFAULT_CLAUDE_INSTANCE_ID;
  const remove = async () => {
    const choice = await showAlert(
      m(msg`Remove ${{ account: name }}?`),
      m(
        msg`It leaves the model picker on ${{ environment: environment.label }}. The config folder and its sign-in stay on the server.`,
      ),
      [
        { title: m(msg("Cancel")), style: "cancel" },
        { title: m(msg("Remove")), style: "destructive" },
      ],
    );
    if (choice === 1 && removable)
      void run({ operation: "remove", instanceId: provider.instanceId });
  };
  return (
    <View>
      <View
        layout={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: 64,
          paddingRight: 18,
        }}
      >
        {props.children ? (
          <View layout={{ flex: 1 }}>{props.children}</View>
        ) : (
          <View
            layout={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingLeft: 18,
              paddingRight: 12,
              paddingTop: 12,
              paddingBottom: 12,
            }}
          >
            <ProviderIcon driver={provider.driver} size={22} />
            <View layout={{ flex: 1, gap: 2 }}>
              <Text fontSize={17} color={theme.foreground} numberOfLines={1} iosRenderer="label">
                {name}
              </Text>
              <Text fontSize={14} color={theme.secondary} numberOfLines={2}>
                {[
                  name === providerName || providerAccountName(provider.driver, name) !== name
                    ? null
                    : providerName,
                  status,
                  named ? null : configDir || m(msg("Default config folder")),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
          </View>
        )}
        {editing || !editable ? null : (
          <EllipsisMenu
            pill
            accessibilityTitle={m(msg`${{ account: name }} options`)}
            disabled={pending || props.disabled === true}
            items={[
              { id: "edit", title: m(msg("Edit")), systemImage: "pencil" },
              ...(removable
                ? [
                    {
                      id: "remove",
                      title: m(msg("Remove")),
                      systemImage: "trash",
                      destructive: true,
                    },
                  ]
                : []),
            ]}
            onSelect={(id) => {
              if (pending || props.disabled) return;
              if (id === "edit") {
                setError(null);
                setEditing(true);
              } else if (id === "remove") void remove();
            }}
          />
        )}
      </View>
      {editing && editable ? (
        <ProviderAccountForm
          key={name}
          environment={environment}
          driver={named ? provider.driver : undefined}
          instanceId={provider.instanceId}
          initial={{
            name: named
              ? providerAccountName(provider.driver, name)
              : (instance?.displayName ?? ""),
            configDir,
          }}
          onDone={() => setEditing(false)}
        />
      ) : error !== null ? (
        <Text
          fontSize={15}
          color={theme.danger}
          numberOfLines={0}
          layout={{ paddingLeft: 18, paddingRight: 18, paddingBottom: 12 }}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function AddProviderAccount(props: {
  readonly environment: SettingsTarget;
  readonly driver?: ProviderDriverKind;
}) {
  const m = useMessages();
  const theme = useTheme();
  const [adding, setAdding] = useState(false);
  const provider = props.driver ? (PROVIDER_DISPLAY_NAMES[props.driver] ?? props.driver) : "Claude";
  if (adding) {
    return (
      <ProviderAccountForm
        environment={props.environment}
        driver={props.driver}
        instanceId={null}
        initial={{ name: "", configDir: "" }}
        onDone={() => setAdding(false)}
      />
    );
  }
  // apps/mobile's ListActionRow: an icon and label with a description under it.
  return (
    <Pressable
      onPress={() => setAdding(true)}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        minHeight: 56,
        paddingLeft: 18,
        paddingRight: 18,
        paddingTop: 10,
        paddingBottom: 10,
      }}
    >
      <Icon name="plus" size={22} color={theme.icon} />
      <View layout={{ flex: 1, gap: 2 }}>
        <Text fontSize={17} color={theme.foreground} numberOfLines={0}>
          {m(msg`Add ${{ provider }} account`)}
        </Text>
        {props.driver ? null : (
          <Text fontSize={14} color={theme.muted} numberOfLines={0}>
            {m(
              msg`Use a ${{ provider: "Claude" }} config folder that is already signed in on this server.`,
            )}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

function AccountField(props: {
  readonly placeholder: string;
  readonly defaultValue: string;
  readonly editable: boolean;
  readonly onChange: (text: string) => void;
}) {
  const theme = useTheme();
  return (
    <TextInput
      placeholder={props.placeholder}
      defaultValue={props.defaultValue}
      onTextChanged={(change) => props.onChange(change.text)}
      onBeforeTextChange={(edit) => (props.editable ? edit.proposedText : edit.text)}
      layout={{ height: 44, paddingLeft: 12, paddingRight: 12, borderWidth: 1 }}
      style={{ cornerRadius: 10, borderColor: theme.borderSubtle }}
    />
  );
}

function ProviderAccountForm(props: {
  readonly environment: SettingsTarget;
  readonly driver?: ProviderDriverKind | undefined;
  readonly instanceId: ProviderInstanceId | null;
  readonly initial: ClaudeAccountDraft;
  readonly onDone: () => void;
}) {
  const { environment, driver, instanceId, onDone } = props;
  const m = useMessages();
  const theme = useTheme();
  const [draft, setDraft] = useState(props.initial);
  const [useFolder, setUseFolder] = useState(!driver);
  const provider = driver ? (PROVIDER_DISPLAY_NAMES[driver] ?? driver) : "Claude";
  const { run, pending, error, setError } = useProviderInstanceMutation(
    environment,
    driver ?? CLAUDE_DRIVER,
  );
  const { settings, managedPolicy } = environment.serverConfig;
  const instances = settings.providerInstances;
  const account =
    driver && !useFolder
      ? providerAccountDraft(driver, draft.name, instances, instanceId ?? undefined)
      : null;
  const duplicate =
    account?.duplicate ??
    (!!draft.name.trim() &&
      Object.entries(instances).some(
        ([id, entry]) =>
          id !== instanceId &&
          entry.driver === CLAUDE_DRIVER &&
          entry.displayName?.trim().toLowerCase() === draft.name.trim().toLowerCase(),
      ));
  const disabled =
    pending ||
    duplicate ||
    ((instanceId === null || account !== null) && !draft.name.trim()) ||
    (useFolder && instanceId !== DEFAULT_CLAUDE_INSTANCE_ID && !draft.configDir.trim());
  const message = duplicate ? m(msg("Choose a different account name.")) : error;
  const submit = (mutation: ProviderInstanceMutation) => {
    void run(mutation).then((saved) => {
      if (saved) onDone();
    });
  };
  const save = () => {
    if (disabled) return;
    if (driver && account) {
      if (instanceId === null) {
        submit(createProviderAccount(driver, account.displayName, randomUUID()));
      } else {
        const current = editableProviderAccount(instanceId, instances, managedPolicy);
        if (!current || current.driver !== driver) return;
        submit({
          operation: "upsert",
          instanceId,
          instance: { ...current, displayName: account.displayName },
        });
      }
      return;
    }
    const plan = planClaudeAccountSave(
      {
        providerInstances: instances,
        policy: managedPolicy,
        instanceId,
        draft,
      },
      m,
    );
    if ("error" in plan) {
      setError(plan.error);
      return;
    }
    submit(plan.mutation);
  };
  return (
    <View layout={{ gap: 8, paddingLeft: 18, paddingRight: 18, paddingTop: 12, paddingBottom: 12 }}>
      {driver ? (
        <Text fontSize={17} color={theme.foreground} numberOfLines={0}>
          {instanceId === null ? m(msg`Add ${{ provider }} account`) : m(msg("Account name"))}
        </Text>
      ) : null}
      <Text fontSize={14} color={theme.secondary} numberOfLines={0}>
        {useFolder
          ? m(
              msg`Point at a ${{ variable: "CLAUDE_CONFIG_DIR" }} folder on ${{ environment: environment.label }} where ${{ product: "Claude Code" }} is already signed in. Sign in there with the ${{ cli: "Claude CLI" }} first.`,
            )
          : m(
              msg("Use a separate sign-in on this server. Choose the account in the model picker."),
            )}
      </Text>
      <AccountField
        placeholder={m(msg("Name, e.g. Work"))}
        defaultValue={draft.name}
        editable={!pending}
        onChange={(name) => {
          setError(null);
          setDraft((current) => ({ ...current, name }));
        }}
      />
      {driver === CLAUDE_DRIVER && instanceId === null ? (
        <Pressable
          layout={{ flexDirection: "row", alignItems: "center", minHeight: 44, gap: 8 }}
          onPress={() => {
            if (pending) return;
            setError(null);
            setUseFolder(!useFolder);
          }}
        >
          <Icon
            name={useFolder ? "chevron.down" : "chevron.right"}
            size={14}
            color={theme.secondary}
          />
          <Text fontSize={15} color={theme.foreground} numberOfLines={0} layout={{ flex: 1 }}>
            {m(msg("Use an existing config folder"))}
          </Text>
        </Pressable>
      ) : null}
      {useFolder ? (
        <AccountField
          placeholder={m(msg`Config folder, e.g. ${{ path: "~/.claude-work" }}`)}
          defaultValue={draft.configDir}
          editable={!pending}
          onChange={(configDir) => {
            setError(null);
            setDraft((current) => ({ ...current, configDir }));
          }}
        />
      ) : null}
      {message !== null ? (
        <Text fontSize={15} color={theme.danger} numberOfLines={0}>
          {message}
        </Text>
      ) : null}
      <View layout={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        <Button label={m(msg("Cancel"))} compact disabled={pending} onPress={onDone} />
        <Button
          label={instanceId === null ? m(msg("Add")) : m(msg("Save"))}
          tone="primary"
          compact
          disabled={disabled}
          onPress={save}
        />
      </View>
    </View>
  );
}
