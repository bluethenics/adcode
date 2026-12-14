import { backgroundCompactionDescription } from "@t3tools/client-runtime/contract-labels";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentServerConfig } from "@t3tools/client-runtime/connection";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import {
  type AgentFeedbackMode,
  AuthEnvironmentMaintainScope,
  AuthSettingsWriteScope,
  type EnvironmentId,
  type HostPowerAfterAgentsAction,
  isManagedSettingPath,
  type ServerSettingsPatch,
} from "@t3tools/contracts";
import { msg } from "gt-i18n";

import { useMessages } from "../../i18n/messages.ts";
import { environmentPresentations } from "../../state/environments.ts";
import { preferencesAtom, savePreferences } from "../../state/preferences.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { serverEnvironment, useEnvironmentScope } from "../../state/server.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { ChoiceRow, ConfirmRow, Note, SettingsPage, ToggleRow } from "./controls.tsx";

interface LabsEnvironment {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly config: EnvironmentServerConfig;
}

type MachineBetaSetting =
  | "fastWorktreeCheckout"
  | "threadGroupsEnabled"
  | "backgroundCompactionEnabled"
  | "keepAwakeInBackground";

const HOST_POWER_AFTER_AGENTS_CHOICES: ReadonlyArray<{
  readonly action: HostPowerAfterAgentsAction;
  readonly title: string;
}> = [
  { action: "none", title: msg("Off") },
  { action: "sleep", title: msg("Sleep PC") },
  { action: "shutdown", title: msg("Shut down PC") },
];

const AGENT_FEEDBACK_CHOICES: ReadonlyArray<{
  readonly mode: AgentFeedbackMode;
  readonly title: string;
  readonly description: string;
}> = [
  {
    mode: "off",
    title: msg("Off"),
    description: msg("Agents send no feedback to the ADCode team."),
  },
  {
    mode: "on-request",
    title: msg("When I ask"),
    description: msg("When you ask, you see a short report and send it if you approve."),
  },
  {
    mode: "auto",
    title: msg("Automatic"),
    description: msg("Agents also report ADCode Studio problems they hit on their own."),
  },
];

const updateSettings = (environmentId: EnvironmentId, patch: ServerSettingsPatch) =>
  void runAtomCommand(appAtomRegistry, serverEnvironment.updateSettings, {
    environmentId,
    input: { patch },
  });

function useConnectedEnvironments(): ReadonlyArray<LabsEnvironment> {
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const environments: LabsEnvironment[] = [];
  for (const [environmentId, presentation] of presentations) {
    if (presentation.connection.phase !== "connected" || presentation.serverConfig === null) {
      continue;
    }
    environments.push({
      environmentId,
      label: presentation.entry.target.label,
      config: presentation.serverConfig,
    });
  }
  return environments;
}

/** apps/mobile's Labs page: per-machine betas, each machine's own setting deciding. */
export function LabsScreen() {
  const m = useMessages();
  const boringSidebarEnabled = useAtomValue(preferencesAtom, (prefs) => prefs.boringSidebarEnabled);
  const environments = useConnectedEnvironments();
  const threadGroups = environments.filter(
    (entry) => entry.config.environment.capabilities.threadGroups,
  );
  const fastCheckout = environments.filter(
    (entry) => entry.config.environment.capabilities.fastWorktreeCheckout === true,
  );
  const feedback = environments.filter(
    (entry) => entry.config.environment.capabilities.agentFeedback === true,
  );
  const powerControl = environments.filter(
    (entry) => entry.config.environment.capabilities.hostPowerControl === true,
  );
  return (
    <SettingsPage>
      <GroupedSection
        key="sidebar"
        title={m(msg("Sidebar"))}
        footer={m(
          msg(
            "Group sidebar threads into project folders. Pinned threads stay on top, and Snoozed and Settled stay below the folders.",
          ),
        )}
      >
        <ToggleRow
          title={m(msg("Boring sidebar (group by project)"))}
          value={boringSidebarEnabled}
          onChange={(value) => void savePreferences({ boringSidebarEnabled: value })}
        />
      </GroupedSection>
      {threadGroups.length === 0 ? null : (
        <GroupedSection
          key="groups"
          title={m(msg`Beta: ${{ feature: m(msg("Thread groups")) }}`)}
          footer={m(
            msg(
              "Keep a machine's related threads together in the thread list, with threads from other projects and machines. Its agents can read and change groups. Turn it on for each machine. Create and edit groups on web or desktop.",
            ),
          )}
        >
          {threadGroups.map((entry) => (
            <MachineBetaRow
              key={entry.environmentId}
              environment={entry}
              setting="threadGroupsEnabled"
            />
          ))}
        </GroupedSection>
      )}
      {fastCheckout.length === 0 ? null : (
        <GroupedSection
          key="checkout"
          title={m(msg`Beta: ${{ feature: m(msg("Fast worktree checkout")) }}`)}
          footer={m(
            msg(
              "On a Mac, clone new worktrees from a checkout cached in the ADCode home folder instead of writing every file. Uses Git’s normal checkout when it can’t. Turning it off deletes the cache.",
            ),
          )}
        >
          {fastCheckout.map((entry) => (
            <MachineBetaRow
              key={entry.environmentId}
              environment={entry}
              setting="fastWorktreeCheckout"
            />
          ))}
        </GroupedSection>
      )}
      {environments.length === 0 ? null : (
        <GroupedSection
          key="compaction"
          title={m(msg`Beta: ${{ feature: m(msg("Background compaction")) }}`)}
          footer={m(backgroundCompactionDescription)}
        >
          {environments.map((entry) => (
            <MachineBetaRow
              key={entry.environmentId}
              environment={entry}
              setting="backgroundCompactionEnabled"
            />
          ))}
        </GroupedSection>
      )}
      {powerControl.length === 0 ? null : (
        <GroupedSection
          key="keep-awake-background"
          title={m(msg`Beta: ${{ feature: m(msg("Keep working in the background")) }}`)}
          footer={m(
            msg(
              "Keep each machine awake continuously while ADCode is running, even with the screen off or locked, and override lock and battery background pauses. OS sleep freezes all apps, so this prevents sleep instead.",
            ),
          )}
        >
          {powerControl.map((entry) => (
            <MachineBetaRow
              key={entry.environmentId}
              environment={entry}
              setting="keepAwakeInBackground"
            />
          ))}
        </GroupedSection>
      )}
      {powerControl.map((entry) => (
        <HostPowerSection
          key={`power:${entry.environmentId}`}
          environment={entry}
          single={powerControl.length === 1}
        />
      ))}
      {feedback.map((entry) => (
        <AgentFeedbackSection
          key={`feedback:${entry.environmentId}`}
          environment={entry}
          single={feedback.length === 1}
        />
      ))}
      {feedback.length === 0 ? null : (
        <Note key="feedback-note">
          {m(
            msg(
              "Reports go to the ADCode team. A report you ask for is shown to you first in a card, with an outline of recent turns. Turn on Include the conversation there to add the messages of the turns the report is about.",
            ),
          )}
        </Note>
      )}
      {environments.length === 0 ? (
        <Note key="empty">{m(msg("Connect an environment to try its betas."))}</Note>
      ) : null}
    </SettingsPage>
  );
}

function MachineBetaRow(props: {
  readonly environment: LabsEnvironment;
  readonly setting: MachineBetaSetting;
}) {
  const { environment, setting } = props;
  const m = useMessages();
  const writable = useEnvironmentScope(environment.environmentId, AuthSettingsWriteScope);
  const policy = environment.config.managedPolicy;
  const managed = isManagedSettingPath(policy, setting);
  return (
    <ToggleRow
      title={environment.label}
      {...(managed
        ? {
            description: m(msg`Managed by ${{ organization: policy?.organization }}.`),
          }
        : {})}
      value={environment.config.settings[setting] === true}
      disabled={managed || !writable}
      onChange={(value) => updateSettings(environment.environmentId, { [setting]: value })}
    />
  );
}

function HostPowerSection(props: {
  readonly environment: LabsEnvironment;
  readonly single: boolean;
}) {
  const { environment } = props;
  const m = useMessages();
  const writable = useEnvironmentScope(environment.environmentId, AuthSettingsWriteScope);
  const maintainable = useEnvironmentScope(environment.environmentId, AuthEnvironmentMaintainScope);
  const policy = environment.config.managedPolicy;
  const managedToggle = isManagedSettingPath(policy, "hostPowerControlEnabled");
  const managedAfter = isManagedSettingPath(policy, "hostPowerAfterAgentsFinish");
  const enabled = environment.config.settings.hostPowerControlEnabled === true;
  const afterFinish = environment.config.settings.hostPowerAfterAgentsFinish;
  const pending = environment.config.hostPower?.pending ?? null;

  return (
    <GroupedSection
      title={
        props.single
          ? m(msg("Beta: PC sleep & shutdown controls"))
          : m(msg`Beta: PC sleep & shutdown · ${{ label: environment.label }}`)
      }
      footer={m(
        msg(
          "Allow putting this machine to sleep or shutting it down remotely, or automatically 60 seconds after active agents finish. Every action runs a cancelable countdown.",
        ),
      )}
    >
      <ToggleRow
        title={m(msg("Enable PC power controls"))}
        {...(managedToggle
          ? { description: m(msg`Managed by ${{ organization: policy?.organization }}.`) }
          : {})}
        value={enabled}
        disabled={managedToggle || !writable}
        onChange={(value) =>
          updateSettings(environment.environmentId, { hostPowerControlEnabled: value })
        }
      />
      {enabled
        ? HOST_POWER_AFTER_AGENTS_CHOICES.map((choice) => (
            <ChoiceRow
              key={choice.action}
              title={m(msg`After agents finish: ${{ action: m(choice.title) }}`)}
              selected={afterFinish === choice.action}
              disabled={managedAfter || !writable}
              onPress={() =>
                updateSettings(environment.environmentId, {
                  hostPowerAfterAgentsFinish: choice.action,
                })
              }
            />
          ))
        : null}
      {enabled && maintainable ? (
        pending !== null ? (
          <ConfirmRow
            icon="xmark.circle"
            title={
              pending.action === "shutdown"
                ? m(msg("Cancel scheduled shut down"))
                : m(msg("Cancel scheduled sleep"))
            }
            confirmTitle={m(msg("Tap again to cancel"))}
            onConfirm={() =>
              void runAtomCommand(appAtomRegistry, serverEnvironment.cancelHostPowerAction, {
                environmentId: environment.environmentId,
                input: {},
              })
            }
          />
        ) : (
          <>
            <ConfirmRow
              icon="moon"
              title={m(msg("Sleep PC"))}
              confirmTitle={m(msg("Tap again to sleep in 10s"))}
              onConfirm={() =>
                void runAtomCommand(appAtomRegistry, serverEnvironment.hostPowerAction, {
                  environmentId: environment.environmentId,
                  input: { action: "sleep" },
                })
              }
            />
            <ConfirmRow
              icon="stop.fill"
              title={m(msg("Shut down PC"))}
              confirmTitle={m(msg("Tap again to shut down in 10s"))}
              destructive
              onConfirm={() =>
                void runAtomCommand(appAtomRegistry, serverEnvironment.hostPowerAction, {
                  environmentId: environment.environmentId,
                  input: { action: "shutdown" },
                })
              }
            />
          </>
        )
      ) : null}
    </GroupedSection>
  );
}

function AgentFeedbackSection(props: {
  readonly environment: LabsEnvironment;
  readonly single: boolean;
}) {
  const { environment } = props;
  const m = useMessages();
  const writable = useEnvironmentScope(environment.environmentId, AuthSettingsWriteScope);
  const policy = environment.config.managedPolicy;
  const managed = isManagedSettingPath(policy, "agentFeedback");
  const mode = environment.config.settings.agentFeedback.mode;
  return (
    <GroupedSection
      title={
        props.single
          ? m(msg("Beta: Agent feedback"))
          : m(msg`Beta: Agent feedback · ${{ label: environment.label }}`)
      }
      {...(managed
        ? { footer: m(msg`Managed by ${{ organization: policy?.organization }}.`) }
        : {})}
    >
      {AGENT_FEEDBACK_CHOICES.map((choice) => (
        <ChoiceRow
          key={choice.mode}
          title={m(choice.title)}
          description={m(choice.description)}
          selected={mode === choice.mode}
          disabled={managed || !writable}
          onPress={() =>
            updateSettings(environment.environmentId, { agentFeedback: { mode: choice.mode } })
          }
        />
      ))}
    </GroupedSection>
  );
}
