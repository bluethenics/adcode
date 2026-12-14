import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  backgroundCompactionDescription,
  managedCapabilityDenial,
} from "@t3tools/client-runtime/contract-labels";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useAuth } from "@clerk/react";
import { Link } from "@tanstack/react-router";
import {
  AgentFeedbackMode,
  DEFAULT_WORKFLOW_SKIPPED_RUNS_KEPT,
  type EnvironmentId,
  type HostPowerAction,
  HostPowerAfterAgentsAction,
  MAX_WORKFLOW_SKIPPED_RUNS_KEPT,
} from "@t3tools/contracts";
import { msg, T, useGT, useMessages } from "gt-react";
import { MoonIcon, PowerIcon } from "lucide-react";
import { useState } from "react";

import { hasCloudPublicConfig } from "~/cloud/publicConfig";
import { m } from "~/i18n/messages";
import { environmentHostPowerAtom } from "~/state/presentation";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { useT3ConnectAuthPrompt } from "../clerk/useT3ConnectAuthPrompt";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { NumberField, NumberFieldGroup, NumberFieldInput } from "../ui/number-field";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { commitNumberFieldOnEnter } from "./commitNumberFieldOnEnter";
import { ScopedSwitch } from "./ScopedSwitch";
import {
  SettingResetButton,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";
import { useOptionalSettingsScope, useSettingsScope } from "./SettingsScopeContext";
import { firstManagedDenial, usePrimaryManagedPolicy } from "~/state/managedPolicy";
import { threadPopoutsSupported } from "~/threadPopoutStore";

/** Features still settling in. */
export function LabsSettingsPanel() {
  const gt = useGT();
  return (
    <SettingsPageContainer>
      <SettingsSection id="beta" title={gt`Beta`}>
        <BoringSidebarRow />
        <ThreadGroupsRow />
        {threadPopoutsSupported ? <ThreadPopoutWindowsRow /> : null}
        {/* Clerk is only mounted when this build has ADCode Connect. */}
        {hasCloudPublicConfig() ? <GuestLinksRowWithSignIn /> : <GuestLinksRow />}
        <WorkflowsRow />
        <WorkflowSkippedRunsRow />
        <BackgroundCompactionRow />
        <McpGatewayRow />
        <TeamRow />
        <SimlockHostsRow />
        <FastWorktreeCheckoutRow />
        <AgentFeedbackRow />
      </SettingsSection>
      <PowerAndBackgroundSection />
    </SettingsPageContainer>
  );
}

function BoringSidebarRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      {...searchableSetting("boring-sidebar")}
      devicePreference
      description={gt`Group sidebar threads into project folders. Pinned threads stay on top, and Snoozed and Settled stay below the folders.`}
      control={
        <Switch
          checked={settings.boringSidebarEnabled}
          onCheckedChange={(checked) => updateSettings({ boringSidebarEnabled: Boolean(checked) })}
          aria-label={gt`Boring sidebar (group by project)`}
        />
      }
    >
      {settings.boringSidebarEnabled ? (
        <div className="mt-2 mb-2 border-l-2 border-border/60 ps-3">
          <BoringSidebarMultilineRow />
        </div>
      ) : null}
    </SettingsRow>
  );
}

function ThreadGroupsRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("thread-groups")}
      settingKeys={["threadGroupsEnabled"]}
      description={gt`Keep this machine's related threads together in the sidebar, with threads from other projects and machines. Its agents can read and change groups. Turn it on for each machine. While off, its threads keep their groups but nothing shows them.`}
      control={
        <ScopedSwitch
          settingKeys={["threadGroupsEnabled"]}
          checked={settings.threadGroupsEnabled}
          onCheckedChange={(checked) => updateSettings({ threadGroupsEnabled: Boolean(checked) })}
          aria-label={gt`Thread groups`}
        />
      }
    />
  );
}

function BoringSidebarMultilineRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      {...searchableSetting("boring-sidebar-multiline")}
      devicePreference
      className="px-0 py-2 sm:px-0"
      description={gt`Show folder threads on two lines: the title, then the items you place on the sidebar thread card in Appearance.`}
      control={
        <Switch
          checked={settings.boringSidebarMultilineRows}
          onCheckedChange={(checked) =>
            updateSettings({ boringSidebarMultilineRows: Boolean(checked) })
          }
          aria-label={gt`Two-line folder rows`}
        />
      }
    />
  );
}

function ThreadPopoutWindowsRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      {...searchableSetting("thread-popout-windows")}
      devicePreference
      description={gt`Open a thread in its own window, from its title or right-click menu.`}
      control={
        <Switch
          checked={settings.threadPopoutWindowsEnabled}
          onCheckedChange={(checked) =>
            updateSettings({ threadPopoutWindowsEnabled: Boolean(checked) })
          }
          aria-label={gt`Thread pop-out windows`}
        />
      }
    />
  );
}

/** Signed out of ADCode Connect, the row offers to sign in instead of its switch. */
function GuestLinksRowWithSignIn() {
  const searchableSetting = useSearchableSetting();
  const gt = useGT();
  const { isSignedIn } = useAuth();
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  // `isSignedIn` is undefined until Clerk loads.
  if (isSignedIn !== false) return <GuestLinksRow />;
  return (
    <SettingsRow
      {...searchableSetting("guest-links")}
      description={gt`Share a thread with a guest who watches it live in a browser and sends messages you approve. Sign in to ADCode Connect to use guest links.`}
      control={
        <Button size="sm" variant="outline" onClick={openAuthPrompt}>
          <T>Sign in</T>
        </Button>
      }
    />
  );
}

function GuestLinksRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  const messages = useMessages();
  const scope = useOptionalSettingsScope();
  const primaryPolicy = usePrimaryManagedPolicy();
  // Guests arrive through ADCode Connect, so a policy that turns Connect off turns this off too.
  const connectDenial = firstManagedDenial(
    scope
      ? scope.connectedEnvironments.map((environment) => environment.serverConfig?.managedPolicy)
      : [primaryPolicy],
    (policy) => managedCapabilityDenial(policy, "connect", messages),
  );
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("guest-links")}
      settingKeys={["guestSharingEnabled"]}
      // Turning guest links off still works without ADCode Connect.
      managed={settings.guestSharingEnabled ? undefined : connectDenial}
      description={
        <T>
          Share a thread with a guest who watches it live in a browser and sends messages you
          approve. Needs ADCode Connect; link this machine in{" "}
          <Link to="/settings/access" className="underline underline-offset-2">
            Sharing & access
          </Link>
          . Turning it off stops every guest link.
        </T>
      }
      control={
        <ScopedSwitch
          settingKeys={["guestSharingEnabled"]}
          checked={settings.guestSharingEnabled}
          onCheckedChange={(checked) => updateSettings({ guestSharingEnabled: Boolean(checked) })}
          aria-label={gt`Guest links`}
        />
      }
    />
  );
}

function WorkflowsRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("workflows-beta")}
      settingKeys={["workflowsEnabled"]}
      description={gt`Run multi-step workflows from files in the workflows folder of this server's ADCode home. Open them from the command palette. While off, nothing in that folder runs; runs wait until it is on again.`}
      control={
        <ScopedSwitch
          settingKeys={["workflowsEnabled"]}
          checked={settings.workflowsEnabled}
          onCheckedChange={(checked) => updateSettings({ workflowsEnabled: Boolean(checked) })}
          aria-label={gt`Workflows`}
        />
      }
    />
  );
}

const NO_GROUPING: Intl.NumberFormatOptions = { useGrouping: false };

function WorkflowSkippedRunsRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const mixed = useScopedSettingsMixed(["workflowSkippedRunsKept"]);
  const gt = useGT();
  if (!settings.workflowsEnabled) return null;
  const kept = settings.workflowSkippedRunsKept;
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("workflow-skipped-runs")}
      settingKeys={["workflowSkippedRunsKept"]}
      description={gt`How many skipped runs each workflow keeps in its history. Older skipped runs are deleted; runs that did something are always kept.`}
      resetAction={
        mixed || kept !== DEFAULT_WORKFLOW_SKIPPED_RUNS_KEPT ? (
          <SettingResetButton
            ariaLabel={gt`Reset skipped runs kept to default`}
            onClick={() =>
              updateSettings({ workflowSkippedRunsKept: DEFAULT_WORKFLOW_SKIPPED_RUNS_KEPT })
            }
          />
        ) : null
      }
      control={
        <div className="w-24">
          <NumberField
            value={mixed ? null : kept}
            min={0}
            max={MAX_WORKFLOW_SKIPPED_RUNS_KEPT}
            format={NO_GROUPING}
            size="sm"
            onValueCommitted={(value) => {
              if (value === null || !Number.isInteger(value) || (!mixed && value === kept)) return;
              updateSettings({ workflowSkippedRunsKept: value });
            }}
          >
            <NumberFieldGroup>
              <NumberFieldInput
                aria-label={gt`Skipped runs kept`}
                placeholder={mixed ? gt`Mixed` : undefined}
                onKeyDown={commitNumberFieldOnEnter}
              />
            </NumberFieldGroup>
          </NumberField>
        </div>
      }
    />
  );
}

function BackgroundCompactionRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  const m = useMessages();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("background-compaction-beta")}
      settingKeys={["backgroundCompactionEnabled"]}
      description={m(backgroundCompactionDescription)}
      control={
        <ScopedSwitch
          settingKeys={["backgroundCompactionEnabled"]}
          checked={settings.backgroundCompactionEnabled}
          onCheckedChange={(checked) =>
            updateSettings({ backgroundCompactionEnabled: Boolean(checked) })
          }
          aria-label={gt`Background compaction`}
        />
      }
    />
  );
}

function McpGatewayRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("mcp-gateway-beta")}
      settingKeys={["mcpGatewayEnabled"]}
      description={gt`Agents reach HTTP MCP servers through ADCode, which signs them in and keeps the sign-in out of the agent's config. Servers signed in elsewhere sign in again here. Open threads switch over when their agent restarts.`}
      control={
        <ScopedSwitch
          settingKeys={["mcpGatewayEnabled"]}
          checked={settings.mcpGatewayEnabled}
          onCheckedChange={(checked) => updateSettings({ mcpGatewayEnabled: Boolean(checked) })}
          aria-label={gt`MCP gateway`}
        />
      }
    />
  );
}

function TeamRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("team-beta")}
      settingKeys={["teamEnabled"]}
      description={gt`Build one GitHub project with other people. Everyone sees who is here, what each person's agent is working on and what they finished, and agents steer clear of files a teammate is changing. In a team you joined, the first line of each request, a line about what it finished and the changed file names go to the project's adcode-team branch on GitHub. Turning it off stops sharing; your teams stay on GitHub.`}
      control={
        <div className="flex items-center gap-2">
          {settings.teamEnabled ? (
            <Button size="sm" variant="outline" render={<Link to="/settings/team" />}>
              <T>Open Team</T>
            </Button>
          ) : null}
          <ScopedSwitch
            settingKeys={["teamEnabled"]}
            checked={settings.teamEnabled}
            onCheckedChange={(checked) => updateSettings({ teamEnabled: Boolean(checked) })}
            aria-label={gt`Team on GitHub`}
          />
        </div>
      }
    />
  );
}

function SimlockHostsRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("simlock-hosts")}
      settingKeys={["simlockDeviceHostsEnabled"]}
      description={
        <T>
          Let the Device panel lease simulators and emulators from your own{" "}
          <a
            href="https://incubator.callstack.com/simlock/"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            Simlock
          </a>{" "}
          pool, added in{" "}
          <Link to="/settings/devices" className="underline underline-offset-2">
            Devices
          </Link>
          . An alpha that may change or break. ADCode never installs Simlock.
        </T>
      }
      control={
        <ScopedSwitch
          settingKeys={["simlockDeviceHostsEnabled"]}
          checked={settings.simlockDeviceHostsEnabled}
          onCheckedChange={(checked) =>
            updateSettings({ simlockDeviceHostsEnabled: Boolean(checked) })
          }
          aria-label={gt`Simlock device hosts`}
        />
      }
    />
  );
}

/** Shows only when every machine in scope is a Mac, since only macOS servers honor it. */
function FastWorktreeCheckoutRow() {
  const searchableSetting = useSearchableSetting();
  const { scope, connectedEnvironments } = useSettingsScope();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  if (
    scope.kind === "project" ||
    scope.kind === "checkout" ||
    connectedEnvironments.length === 0 ||
    connectedEnvironments.some(
      (environment) =>
        environment.serverConfig?.environment.capabilities.fastWorktreeCheckout !== true,
    )
  )
    return null;
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("worktree-fast-checkout")}
      settingKeys={["fastWorktreeCheckout"]}
      description={gt`On a Mac, clone new worktrees from a checkout cached in the ADCode home folder instead of writing every file. Uses Git’s normal checkout when it can’t. Turning it off deletes the cache.`}
      control={
        <ScopedSwitch
          settingKeys={["fastWorktreeCheckout"]}
          checked={settings.fastWorktreeCheckout}
          onCheckedChange={(checked) => updateSettings({ fastWorktreeCheckout: Boolean(checked) })}
          aria-label={gt`Fast worktree checkout`}
        />
      }
    />
  );
}

/** Shows only when every machine in scope honors it; older servers drop the setting. */
const AGENT_FEEDBACK_MODES = AgentFeedbackMode.literals;
const AGENT_FEEDBACK_MODE_LABELS: Record<AgentFeedbackMode, string> = {
  off: msg("Off"),
  "on-request": msg("When I ask"),
  auto: msg("Automatic"),
};
const AGENT_FEEDBACK_MODE_DESCRIPTIONS: Record<AgentFeedbackMode, string> = {
  off: msg("Agents send no feedback to the ADCode team."),
  "on-request": msg(
    "When you ask, agents show you a short report about ADCode and send it to the ADCode team if you approve.",
  ),
  auto: msg(
    "Agents also report ADCode problems they hit on their own, such as an ADCode tool that failed.",
  ),
};

function AgentFeedbackRow() {
  const searchableSetting = useSearchableSetting();
  const { scope, connectedEnvironments } = useSettingsScope();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  const m = useMessages();
  const mixed = useScopedSettingsMixed(["agentFeedback"]);
  if (
    scope.kind === "project" ||
    scope.kind === "checkout" ||
    connectedEnvironments.length === 0 ||
    connectedEnvironments.some(
      (environment) => environment.serverConfig?.environment.capabilities.agentFeedback !== true,
    )
  )
    return null;
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("agent-feedback")}
      settingKeys={["agentFeedback"]}
      description={
        mixed
          ? gt`The selected machines use different agent feedback modes.`
          : m(AGENT_FEEDBACK_MODE_DESCRIPTIONS[settings.agentFeedback.mode])
      }
      control={
        <Select
          value={mixed ? null : settings.agentFeedback.mode}
          onValueChange={(mode) => {
            if (mode !== null) updateSettings({ agentFeedback: { mode } });
          }}
        >
          <SelectTrigger size="sm" className="w-full sm:w-40" aria-label={gt`Agent feedback`}>
            <SelectValue>
              {(mode: AgentFeedbackMode | null) =>
                mode === null ? gt`Mixed` : m(AGENT_FEEDBACK_MODE_LABELS[mode])
              }
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {AGENT_FEEDBACK_MODES.map((mode) => (
              <SelectItem key={mode} hideIndicator value={mode}>
                {m(AGENT_FEEDBACK_MODE_LABELS[mode])}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}

const HOST_POWER_AFTER_AGENTS_ACTIONS = HostPowerAfterAgentsAction.literals;
const HOST_POWER_AFTER_AGENTS_LABELS: Record<HostPowerAfterAgentsAction, string> = {
  none: msg("Off"),
  sleep: msg("Sleep PC"),
  shutdown: msg("Shut down PC"),
};

function PowerAndBackgroundSection() {
  const gt = useGT();
  const { scope, connectedEnvironments } = useSettingsScope();
  const hasDesktopTray =
    window.desktopBridge?.getRunInBackgroundEnabled !== undefined &&
    window.desktopBridge?.setRunInBackgroundEnabled !== undefined;
  const hasServerPowerControls =
    scope.kind !== "project" &&
    scope.kind !== "checkout" &&
    connectedEnvironments.length > 0 &&
    connectedEnvironments.every(
      (environment) => environment.serverConfig?.environment.capabilities.hostPowerControl === true,
    );

  if (!hasDesktopTray && !hasServerPowerControls) return null;

  return (
    <SettingsSection id="power-and-background" title={gt`Power & background`}>
      {hasDesktopTray ? <RunInBackgroundRow /> : null}
      {hasServerPowerControls ? (
        <>
          <KeepAwakeInBackgroundRow />
          <HostPowerControlRow />
        </>
      ) : null}
    </SettingsSection>
  );
}

function RunInBackgroundRow() {
  const searchableSetting = useSearchableSetting();
  const gt = useGT();
  const getEnabled = window.desktopBridge?.getRunInBackgroundEnabled;
  const setEnabled = window.desktopBridge?.setRunInBackgroundEnabled;
  const [enabled, setLocalEnabled] = useState(() => getEnabled?.() === true);
  const [saving, setSaving] = useState(false);
  if (!getEnabled || !setEnabled) return null;

  const onCheckedChange = (checked: boolean) => {
    const next = Boolean(checked);
    const previous = enabled;
    setLocalEnabled(next);
    setSaving(true);
    void setEnabled(next).then(
      () => {
        setSaving(false);
      },
      (cause: unknown) => {
        setLocalEnabled(previous);
        setSaving(false);
        toastManager.add({
          type: "error",
          title: gt`Could not update background mode`,
          description:
            cause instanceof Error
              ? (thrownErrorMessage(cause, m) ?? cause.message)
              : gt`An error occurred.`,
        });
      },
    );
  };

  return (
    <SettingsRow
      {...searchableSetting("run-in-background")}
      devicePreference
      description={gt`Hide ADCode to the system tray when you close the window so agents and remote connections keep running. Quit from the tray menu to stop completely.`}
      control={
        <Switch
          checked={enabled}
          disabled={saving}
          onCheckedChange={onCheckedChange}
          aria-label={gt`Run in background (system tray)`}
        />
      }
    />
  );
}

function KeepAwakeInBackgroundRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("keep-awake-in-background")}
      settingKeys={["keepAwakeInBackground"]}
      description={gt`Keep this computer awake continuously while ADCode is running, even with the screen off or locked, and override lock and battery background pauses. OS sleep freezes all apps, so this prevents sleep instead (lid-close sleep is inhibited where the OS permits; on Windows or a Mac on battery, closing the lid may still follow OS power settings).`}
      control={
        <ScopedSwitch
          settingKeys={["keepAwakeInBackground"]}
          checked={settings.keepAwakeInBackground}
          onCheckedChange={(checked) => updateSettings({ keepAwakeInBackground: Boolean(checked) })}
          aria-label={gt`Keep working in the background`}
        />
      }
    />
  );
}

function HostPowerControlRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("host-power-control")}
      settingKeys={["hostPowerControlEnabled"]}
      description={gt`Allow putting this computer to sleep or shutting it down from ADCode, or automatically after active agents finish working. Every action runs a cancelable countdown.`}
      control={
        <ScopedSwitch
          settingKeys={["hostPowerControlEnabled"]}
          checked={settings.hostPowerControlEnabled}
          onCheckedChange={(checked) =>
            updateSettings({ hostPowerControlEnabled: Boolean(checked) })
          }
          aria-label={gt`PC sleep & shutdown controls`}
        />
      }
    >
      {settings.hostPowerControlEnabled ? (
        <div className="mt-2 mb-2 border-l-2 border-border/60 ps-3">
          <HostPowerAfterAgentsRow />
          <HostPowerManualActionsRow />
        </div>
      ) : null}
    </SettingsRow>
  );
}

function HostPowerAfterAgentsRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const mixed = useScopedSettingsMixed(["hostPowerAfterAgentsFinish"]);
  const gt = useGT();
  const messages = useMessages();
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("host-power-after-agents-finish")}
      settingKeys={["hostPowerAfterAgentsFinish"]}
      className="px-0 py-2 sm:px-0"
      description={gt`Automatically put this computer to sleep or shut it down 60 seconds after all active agents finish. Resets to Off after running.`}
      control={
        <Select
          value={mixed ? null : settings.hostPowerAfterAgentsFinish}
          onValueChange={(action) => {
            if (action !== null) updateSettings({ hostPowerAfterAgentsFinish: action });
          }}
        >
          <SelectTrigger size="sm" className="w-full sm:w-40" aria-label={gt`After agents finish`}>
            <SelectValue>
              {(action: HostPowerAfterAgentsAction | null) =>
                action === null ? gt`Mixed` : messages(HOST_POWER_AFTER_AGENTS_LABELS[action])
              }
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {HOST_POWER_AFTER_AGENTS_ACTIONS.map((action) => (
              <SelectItem key={action} hideIndicator value={action}>
                {messages(HOST_POWER_AFTER_AGENTS_LABELS[action])}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}

function HostPowerManualActionsRow() {
  const { connectedEnvironments } = useSettingsScope();
  const gt = useGT();
  const singleEnvironment = connectedEnvironments.length === 1 ? connectedEnvironments[0]! : null;
  if (singleEnvironment === null) {
    return (
      <p className="py-2 text-xs text-muted-foreground">
        {gt`Select a single environment above to run manual sleep or shut down actions.`}
      </p>
    );
  }
  return (
    <HostPowerSingleEnvironmentActions
      environmentId={singleEnvironment.environmentId}
      label={singleEnvironment.label}
    />
  );
}

function HostPowerSingleEnvironmentActions(props: {
  readonly environmentId: EnvironmentId;
  readonly label: string;
}) {
  const gt = useGT();
  const canOperate = useAtomValue(
    serverEnvironment.hostPowerAction.permissionAtom(props.environmentId),
  );
  const hostPowerByEnv = useAtomValue(environmentHostPowerAtom);
  const pending = hostPowerByEnv.get(props.environmentId)?.pending ?? null;
  const runAction = useAtomCommand(serverEnvironment.hostPowerAction);
  const cancelAction = useAtomCommand(serverEnvironment.cancelHostPowerAction);
  const [confirmAction, setConfirmAction] = useState<HostPowerAction | null>(null);
  const [busy, setBusy] = useState(false);

  const startAction = async (action: HostPowerAction) => {
    setConfirmAction(null);
    setBusy(true);
    const result = await runAction({
      environmentId: props.environmentId,
      input: { action },
    });
    setBusy(false);
    if (result._tag === "Success") return;
    if (isAtomCommandInterrupted(result)) return;
    const error = squashAtomCommandFailure(result);
    toastManager.add({
      type: "error",
      title:
        action === "shutdown"
          ? gt`Could not schedule shut down on ${{ environment: props.label }}`
          : gt`Could not schedule sleep on ${{ environment: props.label }}`,
      description:
        error instanceof Error
          ? (thrownErrorMessage(error, m) ?? error.message)
          : gt`An error occurred.`,
    });
  };

  const onCancel = async () => {
    setBusy(true);
    const result = await cancelAction({ environmentId: props.environmentId, input: {} });
    setBusy(false);
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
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
    <>
      <SettingsRow
        title={<T>Manual power actions</T>}
        className="px-0 py-2 sm:px-0"
        description={
          pending !== null
            ? pending.action === "shutdown"
              ? gt`Shut down is scheduled on ${{ environment: props.label }}.`
              : gt`Sleep is scheduled on ${{ environment: props.label }}.`
            : gt`Put ${{ environment: props.label }} to sleep or shut it down after a 10-second cancelable countdown.`
        }
        control={
          <div className="flex flex-wrap items-center gap-2">
            {pending !== null ? (
              <Button
                size="sm"
                variant="outline"
                disabled={!canOperate || busy}
                onClick={() => void onCancel()}
              >
                <T>Cancel scheduled</T>
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canOperate || busy}
                  onClick={() => setConfirmAction("sleep")}
                >
                  <MoonIcon />
                  <T>Sleep PC</T>
                </Button>
                <Button
                  size="sm"
                  variant="destructive-outline"
                  disabled={!canOperate || busy}
                  onClick={() => setConfirmAction("shutdown")}
                >
                  <PowerIcon />
                  <T>Shut down PC</T>
                </Button>
              </>
            )}
          </div>
        }
      />
      <AlertDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction === "shutdown"
                ? gt`Shut down ${{ environment: props.label }}?`
                : gt`Put ${{ environment: props.label }} to sleep?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction === "shutdown"
                ? gt`This starts a 10-second countdown before shutting down the computer. Running agents and unsaved work on that machine will stop. You can cancel during the countdown.`
                : gt`This starts a 10-second countdown before putting the computer to sleep. You can cancel during the countdown.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              <T>Cancel</T>
            </AlertDialogClose>
            <Button
              variant={confirmAction === "shutdown" ? "destructive" : "default"}
              disabled={busy || confirmAction === null}
              onClick={() => {
                if (confirmAction !== null) void startAction(confirmAction);
              }}
            >
              {confirmAction === "shutdown" ? <T>Shut down in 10s</T> : <T>Sleep in 10s</T>}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}
