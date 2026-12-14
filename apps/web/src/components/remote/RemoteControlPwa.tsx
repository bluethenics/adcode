import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthOrchestrationOperateScope,
  AuthTerminalOperateScope,
  EMPTY_REMOTE_TUNNEL_SNAPSHOT,
  type EnvironmentId,
  type HostResourcesSnapshot,
  type ProjectScript,
  type ThreadId,
} from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { AsyncResult, Atom } from "effect/reactivity";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  ActivityIcon,
  AlertTriangleIcon,
  BotIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  CpuIcon,
  DownloadIcon,
  ExternalLinkIcon,
  GitBranchIcon,
  GlobeIcon,
  HardDriveIcon,
  InboxIcon,
  LayersIcon,
  MemoryStickIcon,
  MonitorIcon,
  OctagonAlertIcon,
  PlayIcon,
  QrCodeIcon,
  RadioIcon,
  RefreshCwIcon,
  SearchIcon,
  ServerIcon,
  ShareIcon,
  ShieldAlertIcon,
  SmartphoneIcon,
  SquareIcon,
  TerminalIcon,
  WifiOffIcon,
  XIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { percentOf, summarizeHostStorage } from "~/components/chat/ThreadDetailsMachineLoad.logic";
import { useForceStopThread } from "~/components/chat/useForceStopThread";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Spinner } from "~/components/ui/spinner";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import {
  type BackgroundProcessItem,
  hasActiveThreadRun,
  useBackgroundProcesses,
} from "~/hooks/useBackgroundProcesses";
import { usePwaInstall } from "~/hooks/usePwaInstall";
import { formatBytes } from "~/lib/formatBytes";
import { trackFeatureUsage } from "~/lib/usageTracker";
import { cn } from "~/lib/utils";
import { requestConfirmDialog } from "~/confirmDialog";
import { authEnvironment } from "~/state/auth";
import { useProjects, useThreadShells } from "~/state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope } from "~/state/session";
import { terminalEnvironment } from "~/state/terminal";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { RemotePwaLauncherDialog } from "./RemotePwaLauncherDialog";
import { RemoteTerminalPeekDialog } from "./RemoteTerminalPeekDialog";
import { RemoteThreadSheet } from "./RemoteThreadSheet";

export type RemoteTab = "threads" | "processes" | "inbox" | "host";

const IDLE_HOST_RESOURCES_ATOM = Atom.make(
  AsyncResult.initial<HostResourcesSnapshot, never>(),
).pipe(Atom.withLabel("remote-pwa:host-resources:idle"));

function connectionDotClass(phase: string | undefined): string {
  if (phase === "connected") return "bg-success";
  if (phase === "connecting" || phase === "reconnecting") return "bg-warning";
  return "bg-destructive";
}

function HostTelemetryBar(props: {
  readonly label: string;
  readonly value: string;
  readonly percent: number | null;
  readonly icon: React.ReactNode;
}) {
  const clamped = props.percent === null ? 0 : Math.max(0, Math.min(100, props.percent));
  const toneClass = clamped >= 90 ? "bg-destructive" : clamped >= 75 ? "bg-warning" : "bg-success";
  return (
    <div className="rounded-2xl border border-border/65 bg-card/85 p-3.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
          {props.icon}
          {props.label}
        </span>
        <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
          {props.value}
        </span>
      </div>
      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.08] dark:bg-white/[0.08]">
        <div
          className={cn("h-full rounded-full transition-[width] duration-300 ease-out", toneClass)}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function RemoteControlPwa(props: {
  readonly initialTab?: RemoteTab;
  readonly onTabChange?: (tab: RemoteTab) => void;
}) {
  const gt = useGT();
  const resolveMessage = useMessages();
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();

  const [selectedEnvironmentId, setSelectedEnvironmentId] = useState<EnvironmentId | null>(null);
  const [activeTab, setActiveTab] = useState<RemoteTab>(props.initialTab ?? "threads");
  const [threadFilter, setThreadFilter] = useState<"active" | "all">("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeThreadId, setActiveThreadId] = useState<ThreadId | null>(null);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [envPickerOpen, setEnvPickerOpen] = useState(false);
  const [peekTerminal, setPeekTerminal] = useState<{
    readonly threadId: ThreadId;
    readonly terminalId: string;
    readonly title: string;
    readonly pid: number | null;
  } | null>(null);
  const [launchingScriptKey, setLaunchingScriptKey] = useState<string | null>(null);
  const [stoppingThreadId, setStoppingThreadId] = useState<ThreadId | null>(null);

  const pwa = usePwaInstall({
    manifestHref: "/remote-manifest.webmanifest",
    // oxlint-disable-next-line t3code/no-untranslated-copy -- product name stays English
    appTitle: "ADCode Remote",
  });

  const activeEnvironment =
    environments.find((env) => env.environmentId === selectedEnvironmentId) ??
    environments.find((env) => env.environmentId === primaryEnvironmentId) ??
    environments[0] ??
    null;

  const environmentId = activeEnvironment?.environmentId ?? null;

  const hostResourcesResult = useAtomValue(
    environmentId !== null
      ? serverEnvironment.liveHostResources({ environmentId, input: {} })
      : IDLE_HOST_RESOURCES_ATOM,
  );
  const hostSnapshot = AsyncResult.isSuccess(hostResourcesResult)
    ? hostResourcesResult.value
    : null;

  const allThreads = useThreadShells();
  const allProjects = useProjects();

  const envProjects = environmentId
    ? allProjects.filter((project) => project.environmentId === environmentId)
    : [];
  const projectById = new Map(envProjects.map((project) => [project.id, project]));

  const envThreads = environmentId
    ? allThreads
        .filter((thread) => thread.environmentId === environmentId && thread.archivedAt === null)
        .toSorted((left, right) => {
          const leftNeedsAttention = left.hasPendingApprovals || left.hasPendingUserInput;
          const leftWorking = hasActiveThreadRun(left.runtime);
          const leftPriority = leftNeedsAttention ? 0 : leftWorking ? 1 : 2;
          const rightNeedsAttention = right.hasPendingApprovals || right.hasPendingUserInput;
          const rightWorking = hasActiveThreadRun(right.runtime);
          const rightPriority = rightNeedsAttention ? 0 : rightWorking ? 1 : 2;
          if (leftPriority !== rightPriority) return leftPriority - rightPriority;
          return Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
        })
    : [];

  const activeThreads = envThreads.filter(
    (thread) =>
      hasActiveThreadRun(thread.runtime) ||
      thread.hasPendingApprovals ||
      thread.hasPendingUserInput ||
      (thread.pendingBackgroundTasks?.length ?? 0) > 0,
  );

  const inboxThreads = envThreads.filter(
    (thread) =>
      thread.hasPendingApprovals ||
      thread.hasPendingUserInput ||
      thread.hasActionableProposedPlan ||
      Boolean(thread.runtime?.lastError && thread.runtime.lastError.length > 0),
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const baseThreads = threadFilter === "active" ? activeThreads : envThreads;
  const filteredThreads =
    normalizedQuery.length === 0
      ? baseThreads
      : baseThreads.filter((thread) => {
          const projectTitle = projectById.get(thread.projectId)?.title ?? "";
          return (
            thread.title.toLowerCase().includes(normalizedQuery) ||
            projectTitle.toLowerCase().includes(normalizedQuery) ||
            (thread.branch?.toLowerCase().includes(normalizedQuery) ?? false)
          );
        });

  const canOperateOrchestration = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const canOperateTerminal = useEnvironmentScope(environmentId, AuthTerminalOperateScope);
  const interruptTurn = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    label: "remote pwa quick stop",
    reportFailure: false,
  });
  const openTerminalCommand = useAtomCommand(terminalEnvironment.open, {
    label: "remote pwa run script open",
    reportFailure: false,
  });
  const writeTerminalCommand = useAtomCommand(terminalEnvironment.write, {
    label: "remote pwa run script write",
    reportFailure: false,
  });

  const selectTab = (tab: RemoteTab) => {
    trackFeatureUsage(`remote.tab.${tab}`, "remote");
    setActiveTab(tab);
    props.onTabChange?.(tab);
  };

  const handleQuickStopThread = async (threadId: ThreadId) => {
    if (!environmentId || !canOperateOrchestration || stoppingThreadId !== null) return;
    trackFeatureUsage("remote.quick_stop_agent", "remote");
    setStoppingThreadId(threadId);
    const result = await interruptTurn({
      environmentId,
      input: { threadId },
    });
    setStoppingThreadId(null);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not stop agent`,
          description: thrownErrorMessage(error, resolveMessage) ?? String(error),
        }),
      );
    }
  };

  const handleRunProjectScript = async (projectId: string, cwd: string, script: ProjectScript) => {
    if (!environmentId || !canOperateTerminal || launchingScriptKey !== null) return;
    const targetThread =
      envThreads.find((thread) => thread.projectId === projectId) ?? envThreads[0];
    if (!targetThread) {
      toastManager.add(
        stackedThreadToast({
          type: "info",
          title: gt`Start a thread in this project first to run scripts remotely`,
        }),
      );
      return;
    }
    const key = `${projectId}:${script.id}`;
    trackFeatureUsage("remote.run_script", "remote");
    setLaunchingScriptKey(key);
    const terminalId = `remote-${script.id}-${Date.now().toString(36)}`;
    const openResult = await openTerminalCommand({
      environmentId,
      input: {
        threadId: targetThread.id,
        terminalId,
        cwd,
      },
    });
    if (openResult._tag === "Failure") {
      setLaunchingScriptKey(null);
      if (!isAtomCommandInterrupted(openResult)) {
        const error = squashAtomCommandFailure(openResult);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Could not launch script`,
            description: thrownErrorMessage(error, resolveMessage) ?? String(error),
          }),
        );
      }
      return;
    }
    await writeTerminalCommand({
      environmentId,
      input: {
        threadId: targetThread.id,
        terminalId,
        data: `${script.command}\r`,
      },
    });
    setLaunchingScriptKey(null);
    toastManager.add(
      stackedThreadToast({
        type: "success",
        title: gt`Started ${{ name: script.name }}`,
      }),
    );
  };

  if (environmentId !== null && activeThreadId !== null) {
    return (
      <RemoteThreadSheet
        environmentId={environmentId}
        threadId={activeThreadId}
        onBack={() => setActiveThreadId(null)}
      />
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 shrink-0 border-b border-border/65 bg-background/88 pt-safe backdrop-blur-xl">
        <div className="scrollbar-gutter-both overflow-hidden px-3.5 py-3">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => environments.length > 1 && setEnvPickerOpen((open) => !open)}
              className={cn(
                "inline-flex min-w-0 items-center gap-2 rounded-xl border border-border/70 bg-card/85 px-3 py-2 text-left transition-transform duration-150",
                environments.length > 1 && "cursor-pointer active:scale-[0.97]",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  connectionDotClass(activeEnvironment?.connection.phase),
                )}
              />
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold leading-tight text-foreground">
                  {activeEnvironment?.label ?? gt`ADCode Remote`}
                </span>
                <span className="block truncate text-3xs leading-tight text-muted-foreground">
                  {activeEnvironment?.connection.phase === "connected"
                    ? gt`Connected`
                    : activeEnvironment?.connection.phase === "connecting" ||
                        activeEnvironment?.connection.phase === "reconnecting"
                      ? gt`Reconnecting…`
                      : gt`Offline`}
                </span>
              </span>
            </button>

            <div className="flex shrink-0 items-center gap-1.5">
              {pwa.canInstall ? (
                <button
                  type="button"
                  disabled={pwa.installing}
                  onClick={() => void pwa.promptInstall()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-foreground px-3 text-xs font-semibold text-background transition-transform duration-150 active:scale-[0.96]"
                >
                  <DownloadIcon aria-hidden className="size-3.5" />
                  <T>Install</T>
                </button>
              ) : null}

              <button
                type="button"
                aria-label={gt`Pair phone or share QR code`}
                onClick={() => setLauncherOpen(true)}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-xl border border-border/70 bg-card/85 text-foreground/85 transition-transform duration-150 hover:text-foreground active:scale-[0.95]"
              >
                <QrCodeIcon aria-hidden className="size-4" />
              </button>

              <Link
                to="/"
                aria-label={gt`Open desktop workspace`}
                className="inline-flex size-9 items-center justify-center rounded-xl border border-border/70 bg-card/85 text-foreground/85 transition-transform duration-150 hover:text-foreground active:scale-[0.95]"
              >
                <MonitorIcon aria-hidden className="size-4" />
              </Link>
            </div>
          </div>

          {envPickerOpen && environments.length > 1 ? (
            <div className="mx-auto mt-2.5 flex max-w-2xl flex-wrap gap-1.5">
              {environments.map((env) => (
                <button
                  key={env.environmentId}
                  type="button"
                  onClick={() => {
                    setSelectedEnvironmentId(env.environmentId);
                    setEnvPickerOpen(false);
                  }}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-transform duration-150 active:scale-[0.97]",
                    env.environmentId === environmentId
                      ? "border-foreground/30 bg-foreground text-background"
                      : "border-border/65 bg-card/75 text-foreground/85",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-full",
                      connectionDotClass(env.connection.phase),
                    )}
                  />
                  <span>{env.label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </header>

      <main className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-3.5 pt-3.5 pb-24 [overscroll-behavior-y:contain]">
        <div className="mx-auto flex max-w-2xl flex-col gap-3 sm:gap-4">
          {activeEnvironment && activeEnvironment.connection.phase !== "connected" ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning-surface px-3.5 py-2.5 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <WifiOffIcon aria-hidden className="size-4 shrink-0 text-warning" />
                <span className="truncate font-medium text-warning-foreground">
                  {activeEnvironment.connection.phase === "connecting" ||
                  activeEnvironment.connection.phase === "reconnecting" ? (
                    <T>Reconnecting to your computer…</T>
                  ) : (
                    <T>Disconnected from host. Make sure your computer is awake.</T>
                  )}
                </span>
              </div>
              <Button size="xs" variant="outline" onClick={() => window.location.reload()}>
                <RefreshCwIcon aria-hidden className="size-3" />
                <T>Reconnect</T>
              </Button>
            </div>
          ) : null}
          {environmentId === null ? (
            <section className="rounded-2xl border border-border/65 bg-card/85 p-6 text-center">
              <RadioIcon aria-hidden className="mx-auto size-7 text-muted-foreground opacity-60" />
              <h2 className="mt-3 text-base font-semibold">
                <T>No host connected</T>
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                <T>Connect an ADCode environment to monitor agents and background processes.</T>
              </p>
              <div className="mt-4 flex justify-center">
                <Button size="sm" render={<Link to="/settings/access" />}>
                  <T>Manage connections</T>
                </Button>
              </div>
            </section>
          ) : (
            <RemoteEnvironmentBody
              environmentId={environmentId}
              activeTab={activeTab}
              onSelectTab={selectTab}
              hostSnapshot={hostSnapshot}
              envThreads={envThreads}
              activeThreads={activeThreads}
              inboxThreads={inboxThreads}
              filteredThreads={filteredThreads}
              projectById={projectById}
              envProjects={envProjects}
              threadFilter={threadFilter}
              onThreadFilterChange={setThreadFilter}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onOpenThread={setActiveThreadId}
              canOperateOrchestration={canOperateOrchestration}
              canOperateTerminal={canOperateTerminal}
              stoppingThreadId={stoppingThreadId}
              onQuickStopThread={handleQuickStopThread}
              launchingScriptKey={launchingScriptKey}
              onRunProjectScript={handleRunProjectScript}
              peekTerminal={peekTerminal}
              onPeekTerminal={setPeekTerminal}
              environments={environments}
              onSelectEnvironment={setSelectedEnvironmentId}
              pwa={pwa}
              onOpenLauncher={() => setLauncherOpen(true)}
            />
          )}
        </div>
      </main>

      <nav
        aria-label={gt`Remote control navigation`}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-background/92 pb-safe backdrop-blur-xl"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1 px-2 py-1.5">
          <BottomTabButton
            active={activeTab === "threads"}
            icon={<LayersIcon aria-hidden className="size-4.5" />}
            label={gt`Control`}
            badge={activeThreads.length > 0 ? activeThreads.length : null}
            badgeTone="emerald"
            onClick={() => selectTab("threads")}
          />
          {environmentId !== null ? (
            <ProcessesTabButton
              environmentId={environmentId}
              active={activeTab === "processes"}
              onClick={() => selectTab("processes")}
            />
          ) : (
            <BottomTabButton
              active={activeTab === "processes"}
              icon={<ActivityIcon aria-hidden className="size-4.5" />}
              label={gt`Processes`}
              badge={null}
              onClick={() => selectTab("processes")}
            />
          )}
          <BottomTabButton
            active={activeTab === "inbox"}
            icon={<InboxIcon aria-hidden className="size-4.5" />}
            label={gt`Inbox`}
            badge={inboxThreads.length > 0 ? inboxThreads.length : null}
            badgeTone="amber"
            onClick={() => selectTab("inbox")}
          />
          <BottomTabButton
            active={activeTab === "host"}
            icon={<ServerIcon aria-hidden className="size-4.5" />}
            label={gt`Host`}
            badge={null}
            onClick={() => selectTab("host")}
          />
        </div>
      </nav>

      <RemotePwaLauncherDialog
        open={launcherOpen}
        onOpenChange={setLauncherOpen}
        environmentId={environmentId}
      />
    </div>
  );
}

function ProcessesTabButton(props: {
  readonly environmentId: EnvironmentId;
  readonly active: boolean;
  readonly onClick: () => void;
}) {
  const gt = useGT();
  const { counts } = useBackgroundProcesses({
    environmentId: props.environmentId,
    threadId: null,
    scope: "all",
  });
  return (
    <BottomTabButton
      active={props.active}
      icon={<ActivityIcon aria-hidden className="size-4.5" />}
      label={gt`Processes`}
      badge={counts.all > 0 ? counts.all : null}
      badgeTone="emerald"
      onClick={props.onClick}
    />
  );
}

function BottomTabButton(props: {
  readonly active: boolean;
  readonly icon: React.ReactNode;
  readonly label: string;
  readonly badge: number | null;
  readonly badgeTone?: "emerald" | "amber";
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={props.active ? "page" : undefined}
      onClick={props.onClick}
      className={cn(
        "relative flex h-13 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl transition-all duration-150 active:scale-[0.95]",
        props.active
          ? "bg-foreground/[0.08] text-foreground dark:bg-white/[0.11]"
          : "text-muted-foreground hover:text-foreground/85",
      )}
    >
      <span className="relative">
        {props.icon}
        {props.badge !== null ? (
          <span
            className={cn(
              "absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-3xs font-bold leading-none tabular-nums",
              props.badgeTone === "amber"
                ? "bg-warning text-primary-foreground"
                : "bg-success text-primary-foreground",
            )}
          >
            {props.badge > 99 ? "99+" : props.badge}
          </span>
        ) : null}
      </span>
      <span className="text-3xs font-semibold tracking-tight">{props.label}</span>
    </button>
  );
}

function RemoteSummaryButton(props: {
  readonly label: React.ReactNode;
  readonly value: number | string;
  readonly selected: boolean;
  readonly tone?: "warning" | "success" | undefined;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onClick}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col items-start justify-between gap-1 rounded-xl border px-1.5 py-2.5 text-start outline-none hover:border-foreground/25 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-safe:transition-[background-color,border-color,scale] motion-safe:duration-150 motion-safe:active:scale-[0.97] min-[375px]:px-2.5 sm:px-3",
        props.tone === "warning"
          ? "border-warning/40 bg-warning-surface"
          : props.selected
            ? "border-foreground/35 bg-secondary"
            : "border-border/80 bg-card/85",
        props.selected && "ring-1 ring-inset ring-foreground/10",
      )}
    >
      <span
        className={cn(
          "max-w-full text-3xs font-medium wrap-anywhere min-[350px]:text-2xs",
          !props.selected && "text-muted-foreground",
        )}
      >
        {props.label}
      </span>
      <span
        className={cn(
          "text-lg font-semibold leading-none tabular-nums",
          props.tone === "warning" && "text-warning-foreground",
          props.tone === "success" && "text-success-foreground",
        )}
      >
        {props.value}
      </span>
    </button>
  );
}

function RemoteEnvironmentBody(props: {
  readonly environmentId: EnvironmentId;
  readonly activeTab: RemoteTab;
  readonly onSelectTab: (tab: RemoteTab) => void;
  readonly hostSnapshot: HostResourcesSnapshot | null;
  readonly envThreads: ReturnType<typeof useThreadShells>;
  readonly activeThreads: ReturnType<typeof useThreadShells>;
  readonly inboxThreads: ReturnType<typeof useThreadShells>;
  readonly filteredThreads: ReturnType<typeof useThreadShells>;
  readonly projectById: ReadonlyMap<string, ReturnType<typeof useProjects>[number]>;
  readonly envProjects: ReturnType<typeof useProjects>;
  readonly threadFilter: "active" | "all";
  readonly onThreadFilterChange: (filter: "active" | "all") => void;
  readonly searchQuery: string;
  readonly onSearchQueryChange: (query: string) => void;
  readonly onOpenThread: (threadId: ThreadId) => void;
  readonly canOperateOrchestration: boolean;
  readonly canOperateTerminal: boolean;
  readonly stoppingThreadId: ThreadId | null;
  readonly onQuickStopThread: (threadId: ThreadId) => Promise<void>;
  readonly launchingScriptKey: string | null;
  readonly onRunProjectScript: (
    projectId: string,
    cwd: string,
    script: ProjectScript,
  ) => Promise<void>;
  readonly peekTerminal: {
    readonly threadId: ThreadId;
    readonly terminalId: string;
    readonly title: string;
    readonly pid: number | null;
  } | null;
  readonly onPeekTerminal: (
    terminal: {
      readonly threadId: ThreadId;
      readonly terminalId: string;
      readonly title: string;
      readonly pid: number | null;
    } | null,
  ) => void;
  readonly environments: ReturnType<typeof useEnvironments>["environments"];
  readonly onSelectEnvironment: (environmentId: EnvironmentId) => void;
  readonly pwa: ReturnType<typeof usePwaInstall>;
  readonly onOpenLauncher: () => void;
}) {
  const gt = useGT();
  const resolveMessage = useMessages();
  const canReadAccess = useEnvironmentScope(props.environmentId, AuthAccessReadScope);
  const canWriteAccess = useEnvironmentScope(props.environmentId, AuthAccessWriteScope);
  const remoteTunnelQuery = useEnvironmentQuery(
    props.activeTab === "host" && canReadAccess
      ? authEnvironment.remoteTunnel({
          environmentId: props.environmentId,
          input: null,
        })
      : null,
    resolveMessage,
  );
  const accessChangesQuery = useEnvironmentQuery(
    props.activeTab === "host" && canReadAccess
      ? authEnvironment.accessChanges({
          environmentId: props.environmentId,
          input: null,
        })
      : null,
    resolveMessage,
  );
  const stopRemoteTunnel = useAtomCommand(authEnvironment.stopRemoteTunnel, {
    reportFailure: false,
  });
  const [stoppingTunnel, setStoppingTunnel] = useState(false);

  const remoteTunnel = remoteTunnelQuery.data ?? EMPTY_REMOTE_TUNNEL_SNAPSHOT;
  const isTunnelLive = remoteTunnel.status === "running" && remoteTunnel.publicUrl !== null;
  const onlineDeviceCount =
    accessChangesQuery.data?.type === "snapshot"
      ? accessChangesQuery.data.payload.clientSessions.filter((entry) => entry.connected).length
      : null;

  const currentRouteLabel = (() => {
    if (typeof window === "undefined") return gt`Remote`;
    const host = window.location.hostname.toLowerCase();
    if (host === "adcode.bluethenics.com" || host.endsWith(".adcode.bluethenics.com")) {
      return gt`ADCode Remote (HTTPS)`;
    }
    if (host.endsWith(".trycloudflare.com")) return gt`Anywhere HTTPS tunnel`;
    if (host.endsWith(".ts.net")) return gt`Tailscale HTTPS`;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") return gt`Localhost`;
    return window.location.protocol === "https:" ? gt`HTTPS remote` : gt`Local Wi-Fi`;
  })();

  const handleStopTunnelFromPhone = async () => {
    if (!canWriteAccess || stoppingTunnel) return;
    const confirmed = await requestConfirmDialog(
      gt`Turn off the Anywhere HTTPS tunnel on this computer? If you are connected through it right now, this phone will disconnect until you turn it back on at your desk.`,
      { variant: "destructive" },
    );
    if (confirmed !== true) return;
    setStoppingTunnel(true);
    trackFeatureUsage("remote.tunnel_disable_from_phone", "remote");
    const result = await stopRemoteTunnel({
      environmentId: props.environmentId,
      input: {},
    });
    setStoppingTunnel(false);
    if (result._tag === "Success") {
      toastManager.add(
        stackedThreadToast({
          type: "info",
          title: gt`Anywhere HTTPS tunnel turned off`,
        }),
      );
      return;
    }
    if (!isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not stop tunnel`,
          description: thrownErrorMessage(error, resolveMessage) ?? String(error),
        }),
      );
    }
  };

  const processes = useBackgroundProcesses({
    environmentId: props.environmentId,
    threadId: null,
    scope: "all",
  });
  const { canForceStop } = useForceStopThread(props.environmentId);

  const cpuPercent =
    props.hostSnapshot?.cpuUtilization != null
      ? percentOf(props.hostSnapshot.cpuUtilization)
      : null;
  const usedMemory = props.hostSnapshot
    ? props.hostSnapshot.totalMemoryBytes - props.hostSnapshot.availableMemoryBytes
    : 0;
  const memoryPercent =
    props.hostSnapshot && props.hostSnapshot.totalMemoryBytes > 0
      ? percentOf(usedMemory / props.hostSnapshot.totalMemoryBytes)
      : null;
  const storage = props.hostSnapshot ? summarizeHostStorage(props.hostSnapshot) : null;

  const stoppableProcessCount = processes.items.filter((item) => item.stoppable).length;

  const projectScripts = props.envProjects.flatMap((project) =>
    project.scripts.map((script) => ({
      projectId: project.id,
      projectTitle: project.title,
      cwd: project.workspaceRoot,
      script,
    })),
  );

  const renderProcessActionMeta = (item: BackgroundProcessItem) => {
    if (item.kind === "server") {
      return [
        item.processName,
        item.pid !== null ? `PID ${item.pid}` : null,
        item.origin === "agent" ? gt`Agent` : gt`Terminal`,
        item.threadTitle,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (item.kind === "terminal") {
      return [
        item.status === "starting" ? gt`Starting` : gt`Running`,
        item.pid !== null ? `PID ${item.pid}` : null,
        item.threadTitle,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (item.kind === "agent") {
      return [
        item.stopRequested
          ? gt`Stopping`
          : item.waitingForApproval
            ? gt`Waiting for approval`
            : gt`Working`,
        item.runningSubagentCount > 0
          ? gt`${{ count: item.runningSubagentCount }} subagents`
          : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    return gt`Scheduled automation`;
  };

  const searchRef = useRef<HTMLInputElement>(null);
  const hasQuery = props.searchQuery.trim().length > 0;
  const clearSearch = () => {
    props.onSearchQueryChange("");
    searchRef.current?.focus();
  };

  return (
    <>
      <section
        aria-label={gt`Live status summary`}
        className="grid grid-cols-4 gap-1.5 min-[350px]:gap-2"
      >
        <RemoteSummaryButton
          label={<T>Working</T>}
          value={props.activeThreads.length}
          selected={props.activeTab === "threads" && props.threadFilter === "active"}
          onClick={() => {
            props.onThreadFilterChange("active");
            props.onSearchQueryChange("");
            props.onSelectTab("threads");
          }}
        />
        <RemoteSummaryButton
          label={<T>Processes</T>}
          value={processes.counts.all}
          selected={props.activeTab === "processes"}
          tone={processes.counts.all > 0 ? "success" : undefined}
          onClick={() => props.onSelectTab("processes")}
        />
        <RemoteSummaryButton
          label={<T>Inbox</T>}
          value={props.inboxThreads.length}
          selected={props.activeTab === "inbox"}
          tone={props.inboxThreads.length > 0 ? "warning" : undefined}
          onClick={() => props.onSelectTab("inbox")}
        />
        <RemoteSummaryButton
          label={<T>CPU</T>}
          value={cpuPercent !== null ? `${cpuPercent}%` : "-"}
          selected={props.activeTab === "host"}
          onClick={() => props.onSelectTab("host")}
        />
      </section>

      {props.activeTab === "threads" ? (
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-border/80 bg-card/80 p-0.5 sm:shrink-0">
              {(["active", "all"] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={props.threadFilter === filter}
                  onClick={() => props.onThreadFilterChange(filter)}
                  className="min-h-10 cursor-pointer rounded-lg px-3 py-1 text-sm font-medium text-muted-foreground tabular-nums outline-none aria-pressed:bg-foreground aria-pressed:text-background hover:not-aria-pressed:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-safe:transition-colors motion-safe:duration-150 sm:min-h-8 sm:text-xs"
                >
                  {filter === "active" ? (
                    <T>
                      Active (<Var>{props.activeThreads.length}</Var>)
                    </T>
                  ) : (
                    <T>
                      All (<Var>{props.envThreads.length}</Var>)
                    </T>
                  )}
                </button>
              ))}
            </div>
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon aria-hidden className="text-muted-foreground" />
              </InputGroupAddon>
              <InputGroupInput
                ref={searchRef}
                type="search"
                size="lg"
                value={props.searchQuery}
                onChange={(event) => props.onSearchQueryChange(event.currentTarget.value)}
                aria-label={gt`Filter threads…`}
                placeholder={gt`Filter threads…`}
              />
              {props.searchQuery.length > 0 ? (
                <InputGroupAddon align="inline-end">
                  <Button
                    size="icon-sm"
                    variant="ghost-muted"
                    aria-label={gt`Clear thread search`}
                    onClick={clearSearch}
                  >
                    <XIcon />
                  </Button>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
          </div>

          {props.filteredThreads.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-border/80 bg-card/65 px-4 py-5 text-center">
              {hasQuery ? (
                <SearchIcon aria-hidden className="size-6 text-muted-foreground" />
              ) : (
                <CheckCircle2Icon aria-hidden className="size-6 text-success" />
              )}
              <p role="status" className="text-sm font-medium text-foreground">
                {hasQuery ? <T>No matching threads</T> : <T>No active threads right now</T>}
              </p>
              {hasQuery ? (
                <Button variant="outline" onClick={clearSearch}>
                  <T>Clear search</T>
                </Button>
              ) : props.envThreads.length > 0 && props.threadFilter === "active" ? (
                <Button variant="outline" onClick={() => props.onThreadFilterChange("all")}>
                  <T>Show all threads</T>
                  <ChevronRightIcon />
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {props.filteredThreads.map((thread) => {
                const isWorking = hasActiveThreadRun(thread.runtime);
                const needsApproval = thread.hasPendingApprovals || thread.hasPendingUserInput;
                const project = props.projectById.get(thread.projectId);
                const latestText = thread.source.latestVisibleMessage?.text.trim() ?? "";
                const isStoppingThis = props.stoppingThreadId === thread.id;

                return (
                  <li
                    key={thread.id}
                    className={cn(
                      "overflow-hidden rounded-2xl border bg-card/85 transition-transform duration-150",
                      needsApproval ? "border-warning/45" : "border-border/65",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => props.onOpenThread(thread.id)}
                      className="flex w-full cursor-pointer flex-col gap-1.5 p-3.5 text-left active:bg-foreground/[0.03]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden
                            className={cn(
                              "size-2 shrink-0 rounded-full",
                              needsApproval
                                ? "bg-warning"
                                : isWorking
                                  ? "bg-success"
                                  : "bg-muted-foreground/35",
                            )}
                          />
                          <span className="truncate text-sm font-semibold text-foreground">
                            {thread.title.trim() || gt`Untitled thread`}
                          </span>
                        </div>
                        <ChevronRightIcon
                          aria-hidden
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
                        {project ? (
                          <span className="rounded-md bg-foreground/[0.05] px-1.5 py-0.5 font-medium dark:bg-white/[0.07]">
                            {project.title}
                          </span>
                        ) : null}
                        {thread.branch ? (
                          <span className="inline-flex items-center gap-1 font-mono text-2xs">
                            <GitBranchIcon aria-hidden className="size-3" />
                            {thread.branch}
                          </span>
                        ) : null}
                      </div>

                      {latestText.length > 0 ? (
                        <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {latestText}
                        </p>
                      ) : null}
                    </button>

                    {needsApproval || isWorking ? (
                      <div className="flex items-center justify-between gap-2 border-t border-border/50 bg-foreground/[0.02] px-3.5 py-2 dark:bg-white/[0.02]">
                        <span className="inline-flex items-center gap-1.5 text-2xs font-medium">
                          {needsApproval ? (
                            <>
                              <ShieldAlertIcon aria-hidden className="size-3.5 text-warning" />
                              <span className="text-warning-foreground">
                                <T>Waiting for your approval</T>
                              </span>
                            </>
                          ) : (
                            <>
                              <Spinner aria-hidden size="xs" />
                              <span className="text-success-foreground">
                                {thread.source.latestRunStopRequested ? (
                                  <T>Stopping…</T>
                                ) : (
                                  <T>Agent running</T>
                                )}
                              </span>
                            </>
                          )}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {needsApproval ? (
                            <button
                              type="button"
                              onClick={() => props.onOpenThread(thread.id)}
                              className="inline-flex h-7 cursor-pointer items-center rounded-lg bg-warning px-2.5 text-2xs font-semibold text-primary-foreground transition-transform duration-150 active:scale-[0.96]"
                            >
                              <T>Review</T>
                            </button>
                          ) : null}
                          {isWorking && props.canOperateOrchestration ? (
                            <button
                              type="button"
                              disabled={isStoppingThis}
                              onClick={() => void props.onQuickStopThread(thread.id)}
                              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 text-2xs font-semibold text-destructive transition-transform duration-150 active:scale-[0.96] disabled:opacity-50"
                            >
                              {isStoppingThis ? (
                                <Spinner aria-hidden size="xs" />
                              ) : (
                                <SquareIcon aria-hidden className="size-2.5 fill-current" />
                              )}
                              <T>Stop</T>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {props.activeTab === "processes" ? (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                <T>Running background processes</T>
              </h2>
              <p className="text-xs text-muted-foreground">
                <T>
                  <Var>{processes.counts.servers}</Var> servers ·{" "}
                  <Var>{processes.counts.terminals}</Var> terminals ·{" "}
                  <Var>{processes.counts.agents}</Var> agents
                </T>
              </p>
            </div>

            {stoppableProcessCount > 1 ? (
              <Button
                size="xs"
                variant="destructive-outline"
                disabled={processes.stoppingAll || processes.busyId !== null}
                onClick={() => void processes.stopAll()}
              >
                {processes.stoppingAll ? (
                  <Spinner aria-hidden size="xs" />
                ) : (
                  <SquareIcon aria-hidden className="size-3 fill-current" />
                )}
                <T>Stop all</T>
              </Button>
            ) : null}
          </div>

          {processes.items.length === 0 ? (
            <div className="rounded-2xl border border-border/60 bg-card/65 px-5 py-9 text-center">
              <ActivityIcon
                aria-hidden
                className="mx-auto size-7 text-muted-foreground opacity-50"
              />
              <p className="mt-2.5 text-sm font-medium text-foreground">
                <T>No background processes running</T>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                <T>Dev servers, running project scripts, and active agents appear here live.</T>
              </p>
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {processes.items.map((item) => {
                const isBusy = processes.busyId === item.id || processes.stoppingAll;
                const forceAgent = item.kind === "agent" && item.stopRequested && canForceStop;

                return (
                  <li
                    key={item.id}
                    className="rounded-2xl border border-border/65 bg-card/85 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.05] dark:bg-white/[0.06]">
                          {item.kind === "server" ? (
                            <GlobeIcon aria-hidden className="size-4 text-success" />
                          ) : item.kind === "terminal" ? (
                            <TerminalIcon aria-hidden className="size-4 text-info" />
                          ) : item.kind === "agent" ? (
                            <BotIcon aria-hidden className="size-4 text-warning" />
                          ) : (
                            <CalendarClockIcon aria-hidden className="size-4 text-primary" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {item.title}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">
                            {renderProcessActionMeta(item)}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {item.kind === "server" ? (
                        <button
                          type="button"
                          onClick={() => void processes.openServer(item.server)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-border/70 bg-background/80 px-3 text-xs font-medium text-foreground transition-transform duration-150 active:scale-[0.96]"
                        >
                          <ExternalLinkIcon aria-hidden className="size-3.5" />
                          <T>Open</T>
                        </button>
                      ) : null}

                      {item.kind === "terminal" ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              props.onPeekTerminal({
                                threadId: item.threadId,
                                terminalId: item.terminalId,
                                title: item.title,
                                pid: item.pid,
                              })
                            }
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-border/70 bg-background/80 px-3 text-xs font-medium text-foreground transition-transform duration-150 active:scale-[0.96]"
                          >
                            <TerminalIcon aria-hidden className="size-3.5" />
                            <T>Logs</T>
                          </button>

                          {props.canOperateTerminal ? (
                            <button
                              type="button"
                              disabled={isBusy || processes.busyId !== null}
                              onClick={() => void processes.interruptTerminal(item)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-border/70 bg-background/80 px-2.5 text-xs font-medium text-foreground transition-transform duration-150 active:scale-[0.96] disabled:opacity-50"
                            >
                              <span className="font-mono text-2xs font-semibold">^C</span>
                              <T>Interrupt</T>
                            </button>
                          ) : null}
                        </>
                      ) : null}

                      {item.kind === "agent" ? (
                        <button
                          type="button"
                          onClick={() => props.onOpenThread(item.threadId)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-border/70 bg-background/80 px-3 text-xs font-medium text-foreground transition-transform duration-150 active:scale-[0.96]"
                        >
                          <T>Open thread</T>
                        </button>
                      ) : null}

                      {item.stoppable ? (
                        <button
                          type="button"
                          disabled={isBusy || processes.busyId !== null}
                          onClick={() => void processes.stopItem(item)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 text-xs font-semibold text-destructive transition-transform duration-150 active:scale-[0.96] disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Spinner aria-hidden size="xs" />
                          ) : forceAgent ? (
                            <OctagonAlertIcon aria-hidden className="size-3.5" />
                          ) : (
                            <SquareIcon aria-hidden className="size-3 fill-current" />
                          )}
                          {forceAgent ? <T>Force stop</T> : <T>Stop</T>}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {projectScripts.length > 0 && props.canOperateTerminal ? (
            <div className="flex flex-col gap-2 pt-1">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                <T>Quick launch project scripts</T>
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {projectScripts.slice(0, 8).map((entry) => {
                  const key = `${entry.projectId}:${entry.script.id}`;
                  const launching = props.launchingScriptKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={props.launchingScriptKey !== null}
                      onClick={() =>
                        void props.onRunProjectScript(entry.projectId, entry.cwd, entry.script)
                      }
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-border/65 bg-card/80 px-3.5 py-3 text-left transition-transform duration-150 active:scale-[0.97] disabled:opacity-50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-foreground">
                          {entry.script.name}
                        </span>
                        <span className="block truncate font-mono text-2xs text-muted-foreground">
                          {entry.projectTitle} · {entry.script.command}
                        </span>
                      </span>
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.06] text-foreground dark:bg-white/[0.08]">
                        {launching ? (
                          <Spinner aria-hidden size="xs" />
                        ) : (
                          <PlayIcon aria-hidden className="size-3.5 fill-current" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {props.activeTab === "inbox" ? (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              <T>Needs your attention</T>
            </h2>
            <p className="text-xs text-muted-foreground">
              <T>Pending approvals, proposed plans, and failed turns across this host.</T>
            </p>
          </div>

          {props.inboxThreads.length === 0 ? (
            <div className="rounded-2xl border border-border/60 bg-card/65 px-5 py-10 text-center">
              <CheckCircle2Icon aria-hidden className="mx-auto size-7 text-success opacity-75" />
              <p className="mt-2.5 text-sm font-medium text-foreground">
                <T>All clear</T>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                <T>No agents are blocked waiting for approval or input right now.</T>
              </p>
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {props.inboxThreads.map((thread) => {
                const project = props.projectById.get(thread.projectId);
                const needsApproval = thread.hasPendingApprovals || thread.hasPendingUserInput;
                const lastError = thread.runtime?.lastError ?? null;
                const hasError = Boolean(lastError && lastError.length > 0);

                return (
                  <li key={thread.id}>
                    <button
                      type="button"
                      onClick={() => props.onOpenThread(thread.id)}
                      className={cn(
                        "flex w-full cursor-pointer flex-col gap-2 rounded-2xl border p-4 text-left transition-transform duration-150 active:scale-[0.98]",
                        needsApproval
                          ? "border-warning/45 bg-warning-surface"
                          : hasError
                            ? "border-destructive/35 bg-destructive/[0.05]"
                            : "border-border/65 bg-card/85",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          {needsApproval ? (
                            <>
                              <ShieldAlertIcon aria-hidden className="size-4 text-warning" />
                              <span className="text-warning-foreground">
                                <T>Approval needed</T>
                              </span>
                            </>
                          ) : hasError ? (
                            <>
                              <AlertTriangleIcon aria-hidden className="size-4 text-destructive" />
                              <span className="text-destructive">
                                <T>Turn error</T>
                              </span>
                            </>
                          ) : (
                            <span className="text-foreground">
                              <T>Plan ready for review</T>
                            </span>
                          )}
                        </span>
                        <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
                      </div>

                      <p className="truncate text-sm font-semibold text-foreground">
                        {thread.title.trim() || gt`Untitled thread`}
                      </p>

                      {hasError && lastError ? (
                        <p className="line-clamp-2 text-xs text-destructive/90">{lastError}</p>
                      ) : project ? (
                        <p className="text-xs text-muted-foreground">{project.title}</p>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {props.activeTab === "host" ? (
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              <T>Machine telemetry</T>
            </h2>
            {props.hostSnapshot ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <HostTelemetryBar
                  label={gt`CPU`}
                  value={cpuPercent !== null ? `${cpuPercent}%` : gt`Unavailable`}
                  percent={cpuPercent}
                  icon={<CpuIcon aria-hidden className="size-3.5" />}
                />
                <HostTelemetryBar
                  label={gt`Memory`}
                  value={`${formatBytes(usedMemory)} / ${formatBytes(props.hostSnapshot.totalMemoryBytes)}`}
                  percent={memoryPercent}
                  icon={<MemoryStickIcon aria-hidden className="size-3.5" />}
                />
                {storage !== null ? (
                  <HostTelemetryBar
                    label={gt`Disk`}
                    value={`${formatBytes(storage.primary.freeBytes)} free`}
                    percent={storage.primary.usedPercent}
                    icon={<HardDriveIcon aria-hidden className="size-3.5" />}
                  />
                ) : null}
              </div>
            ) : (
              <div className="rounded-2xl border border-border/60 bg-card/70 p-4 text-xs text-muted-foreground">
                <T>Waiting for host telemetry sample…</T>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              <T>Remote connection</T>
            </h2>
            <div className="rounded-2xl border border-border/65 bg-card/85 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GlobeIcon
                    aria-hidden
                    className={cn(
                      "size-4 shrink-0",
                      isTunnelLive ? "text-success" : "text-muted-foreground",
                    )}
                  />
                  <span className="text-sm font-semibold text-foreground">{currentRouteLabel}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {isTunnelLive ? (
                    <Badge variant="success" size="sm">
                      <T>Anywhere live</T>
                    </Badge>
                  ) : null}
                  {onlineDeviceCount !== null ? (
                    <Badge variant="outline" size="sm">
                      <T>
                        <Var>{onlineDeviceCount}</Var> online
                      </T>
                    </Badge>
                  ) : null}
                </div>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {isTunnelLive ? (
                  <T>
                    Your computer is reachable over mobile data (4G/5G) and any Wi-Fi while awake.
                  </T>
                ) : (
                  <T>Keep your computer awake while you are away so your phone stays connected.</T>
                )}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={props.onOpenLauncher}>
                  <QrCodeIcon aria-hidden className="size-3.5" />
                  <T>Manage phone access</T>
                </Button>
                {isTunnelLive && canWriteAccess ? (
                  <Button
                    size="sm"
                    variant="destructive-outline"
                    disabled={stoppingTunnel}
                    onClick={() => void handleStopTunnelFromPhone()}
                  >
                    {stoppingTunnel ? <Spinner aria-hidden size="xs" /> : null}
                    <T>Turn off Anywhere tunnel</T>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              <T>Installable Remote App (PWA)</T>
            </h2>
            <div className="rounded-2xl border border-border/65 bg-card/85 p-4">
              <div className="flex items-start gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-foreground/[0.06] dark:bg-white/[0.08]">
                  <SmartphoneIcon aria-hidden className="size-5 text-foreground" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product name stays English */}
                    <p className="text-sm font-semibold text-foreground">ADCode Remote</p>
                    {props.pwa.isInstalled ? (
                      <Badge variant="success" size="sm">
                        <T>Installed</T>
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {props.pwa.isInstalled ? (
                      <T>Running as an installed standalone app on this device.</T>
                    ) : props.pwa.isIosSafari ? (
                      <T>
                        Tap Share in Safari, then choose &quot;Add to Home Screen&quot; for a
                        full-screen remote control app.
                      </T>
                    ) : (
                      <T>
                        Install ADCode Remote on your phone or tablet for instant Home Screen access
                        and offline recovery.
                      </T>
                    )}
                  </p>
                </div>
              </div>

              <div className="mt-3.5 flex flex-wrap gap-2">
                {props.pwa.canInstall ? (
                  <Button
                    size="sm"
                    disabled={props.pwa.installing}
                    onClick={() => void props.pwa.promptInstall()}
                  >
                    <DownloadIcon aria-hidden className="size-3.5" />
                    <T>Install app now</T>
                  </Button>
                ) : null}

                {props.pwa.isIosSafari ? (
                  <Badge variant="outline" size="default">
                    <ShareIcon aria-hidden className="size-3.5" />
                    <T>Share → Add to Home Screen</T>
                  </Badge>
                ) : null}

                <Button size="sm" variant="outline" onClick={props.onOpenLauncher}>
                  <QrCodeIcon aria-hidden className="size-3.5" />
                  <T>Pair another phone (QR)</T>
                </Button>

                <Button size="sm" variant="ghost" render={<Link to="/" />}>
                  <MonitorIcon aria-hidden className="size-3.5" />
                  <T>Full workspace</T>
                </Button>
              </div>
            </div>
          </div>

          {props.environments.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                <T>Environments</T>
              </h2>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {props.environments.map((env) => (
                  <li key={env.environmentId}>
                    <button
                      type="button"
                      onClick={() => props.onSelectEnvironment(env.environmentId)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-transform duration-150 active:scale-[0.98]",
                        env.environmentId === props.environmentId
                          ? "border-foreground/30 bg-card"
                          : "border-border/60 bg-card/65",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            connectionDotClass(env.connection.phase),
                          )}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {env.label}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {env.displayUrl ?? env.connection.phase}
                          </p>
                        </div>
                      </div>
                      {env.environmentId === props.environmentId ? (
                        <Badge variant="success" size="sm">
                          <T>Active</T>
                        </Badge>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {props.peekTerminal ? (
        <RemoteTerminalPeekDialog
          open
          onOpenChange={(open) => {
            if (!open) props.onPeekTerminal(null);
          }}
          environmentId={props.environmentId}
          threadId={props.peekTerminal.threadId}
          terminalId={props.peekTerminal.terminalId}
          title={props.peekTerminal.title}
          pid={props.peekTerminal.pid}
          canOperate={props.canOperateTerminal}
          busy={
            processes.busyId ===
            `terminal:${props.peekTerminal.threadId}:${props.peekTerminal.terminalId}`
          }
          onInterrupt={() => {
            const match = processes.items.find(
              (candidate): candidate is Extract<BackgroundProcessItem, { kind: "terminal" }> =>
                candidate.kind === "terminal" &&
                candidate.threadId === props.peekTerminal?.threadId &&
                candidate.terminalId === props.peekTerminal?.terminalId,
            );
            if (match) void processes.interruptTerminal(match);
          }}
          onCloseTerminal={() => {
            const match = processes.items.find(
              (candidate): candidate is Extract<BackgroundProcessItem, { kind: "terminal" }> =>
                candidate.kind === "terminal" &&
                candidate.threadId === props.peekTerminal?.threadId &&
                candidate.terminalId === props.peekTerminal?.terminalId,
            );
            if (match) {
              void processes.closeTerminal(match).then(() => props.onPeekTerminal(null));
            }
          }}
        />
      ) : null}
    </>
  );
}
