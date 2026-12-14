import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  AuthPreviewOperateScope,
  AuthTerminalOperateScope,
  type DiscoveredLocalServer,
  type EnvironmentId,
  type RunId,
  type ScheduledTask,
  type ThreadId,
} from "@t3tools/contracts";
import { isLoopbackHost } from "@t3tools/shared/preview";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { type MouseEvent, useState } from "react";

import {
  resolveExternalServerUrl,
  tunnelsEnvironmentLoopback,
} from "~/browser/browserTargetResolver";
import { openDiscoveredPort } from "~/components/preview/openDiscoveredPort";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { useForceStopThread } from "~/components/chat/useForceStopThread";
import { m } from "~/i18n/messages";
import { trackFeatureUsage } from "~/lib/usageTracker";
import { readLocalApi } from "~/localApi";
import { useDiscoveredPortsState } from "~/portDiscoveryState";
import { useThreadShells } from "~/state/entities";
import { useEnvironment } from "~/state/environments";
import {
  canForwardPorts,
  forwardPort,
  forwardedUrl,
  useForwardLocality,
} from "~/state/portForwards";
import { previewEnvironment } from "~/state/preview";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope } from "~/state/session";
import { terminalEnvironment } from "~/state/terminal";
import { useKnownTerminalSessions } from "~/state/terminalSessions";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { useTerminalUiStateStore } from "~/terminalUiStateStore";
import { buildThreadRouteParams } from "~/threadRoutes";

export type BackgroundProcessesScope = "all" | "thread";

export type BackgroundProcessItem =
  | {
      readonly kind: "server";
      readonly id: string;
      readonly title: string;
      readonly processName: string | null;
      readonly origin: "agent" | "terminal";
      readonly port: number;
      readonly pid: number | null;
      readonly url: string;
      readonly threadId: ThreadId | null;
      readonly threadTitle: string | null;
      readonly terminalId: string | null;
      readonly server: DiscoveredLocalServer;
      readonly stoppable: boolean;
    }
  | {
      readonly kind: "terminal";
      readonly id: string;
      readonly title: string;
      readonly terminalId: string;
      readonly threadId: ThreadId;
      readonly threadTitle: string | null;
      readonly pid: number | null;
      readonly cwd: string | null;
      readonly status: "running" | "starting";
      readonly stoppable: boolean;
    }
  | {
      readonly kind: "agent";
      readonly id: string;
      readonly title: string;
      readonly threadId: ThreadId;
      readonly status: string;
      readonly activeRunId: RunId | null;
      readonly stopRequested: boolean;
      readonly waitingForApproval: boolean;
      readonly pendingBackgroundTaskCount: number;
      readonly runningSubagentCount: number;
      readonly stoppable: boolean;
    }
  | {
      readonly kind: "automation";
      readonly id: string;
      readonly title: string;
      readonly taskId: string;
      readonly threadId: ThreadId | null;
      readonly task: ScheduledTask;
      readonly stoppable: false;
    };

function isActiveThreadStatus(status: string): boolean {
  return (
    status === "preparing" || status === "queued" || status === "starting" || status === "running"
  );
}

export function useBackgroundProcesses(input: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly scope: BackgroundProcessesScope;
}) {
  const gt = useGT();
  const messages = useMessages();
  const navigate = useNavigate();

  const environment = useEnvironment(input.environmentId);
  const { servers } = useDiscoveredPortsState(input.environmentId);
  const terminalSessions = useKnownTerminalSessions({
    environmentId: input.environmentId,
    threadId: null,
  });
  const allThreadShells = useThreadShells();
  const scheduledTasksQuery = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId: input.environmentId, input: {} }),
    messages,
  );

  const canOpenPreview = useEnvironmentScope(input.environmentId, AuthPreviewOperateScope);
  const canStopServerPermitted = useAtomValue(
    previewEnvironment.stopLocalServer.permissionAtom(input.environmentId),
  );
  const supportsServerStop =
    environment?.serverConfig?.environment.capabilities.localServerStop === true;
  const canStopServer = canStopServerPermitted && supportsServerStop;
  const canOperateTerminal = useEnvironmentScope(input.environmentId, AuthTerminalOperateScope);
  const canOperateOrchestration = useEnvironmentScope(
    input.environmentId,
    AuthOrchestrationOperateScope,
  );
  const { canForceStop, forceStopThread } = useForceStopThread(input.environmentId);

  const forwardable =
    canOperateTerminal &&
    environment?.connection.phase === "connected" &&
    canForwardPorts(environment);
  const locality = useForwardLocality(forwardable ? input.environmentId : null);

  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  const stopServerCommand = useAtomCommand(previewEnvironment.stopLocalServer, {
    label: "background process server stop",
    reportFailure: false,
  });
  const writeTerminalCommand = useAtomCommand(terminalEnvironment.write, {
    label: "background process terminal interrupt",
    reportFailure: false,
  });
  const closeTerminalCommand = useAtomCommand(terminalEnvironment.close, {
    label: "background process terminal close",
    reportFailure: false,
  });
  const interruptTurnCommand = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    label: "background process agent stop",
    reportFailure: false,
  });

  const [busyId, setBusyId] = useState<string | null>(null);
  const [stoppingAll, setStoppingAll] = useState(false);

  const envThreads = allThreadShells.filter(
    (thread) => thread.environmentId === input.environmentId,
  );
  const threadTitleById = new Map<string, string>();
  for (const thread of envThreads) {
    if (thread.title.trim().length > 0) {
      threadTitleById.set(thread.id, thread.title.trim());
    }
  }

  const allItems: BackgroundProcessItem[] = [];

  for (const server of servers) {
    const ownerThreadId = server.terminal?.threadId ?? server.agent?.threadId ?? null;
    allItems.push({
      kind: "server",
      id: `server:${server.pid ?? "none"}:${server.port}`,
      title: `localhost:${server.port}`,
      processName: server.processName,
      origin: server.terminal === null ? "agent" : "terminal",
      port: server.port,
      pid: server.pid,
      url: server.url,
      threadId: ownerThreadId,
      threadTitle: ownerThreadId ? (threadTitleById.get(ownerThreadId) ?? null) : null,
      terminalId: server.terminal?.terminalId ?? null,
      server,
      stoppable: canStopServer && server.pid !== null,
    });
  }

  for (const session of terminalSessions ?? []) {
    const isRunningProcess =
      session.state.status === "starting" ||
      (session.state.status === "running" && session.state.hasRunningSubprocess);
    if (!isRunningProcess) continue;
    const summary = session.state.summary;
    const label = summary?.label.trim() || session.target.terminalId;
    allItems.push({
      kind: "terminal",
      id: `terminal:${session.target.threadId}:${session.target.terminalId}`,
      title: label,
      terminalId: session.target.terminalId,
      threadId: session.target.threadId,
      threadTitle: threadTitleById.get(session.target.threadId) ?? null,
      pid: session.state.pid ?? summary?.pid ?? null,
      cwd: summary?.cwd ?? null,
      status: session.state.status === "starting" ? "starting" : "running",
      stoppable: canOperateTerminal,
    });
  }

  for (const thread of envThreads) {
    const pendingBgCount = thread.pendingBackgroundTasks?.length ?? 0;
    const subagentCount = thread.runningSubagentCount ?? 0;
    const runtimeStatus = thread.runtime?.status ?? "idle";
    const activeRunId = thread.runtime?.activeRunId ?? null;
    const runtimeActive =
      threadRuntimeIsActive(thread.runtime) ||
      isActiveThreadStatus(runtimeStatus) ||
      activeRunId !== null;
    const isWorking = runtimeActive || pendingBgCount > 0 || subagentCount > 0;
    if (!isWorking) continue;
    allItems.push({
      kind: "agent",
      id: `agent:${thread.id}`,
      title: thread.title.trim() || gt`Untitled thread`,
      threadId: thread.id,
      status: runtimeStatus,
      activeRunId,
      stopRequested: thread.source.latestRunStopRequested === true,
      waitingForApproval: thread.hasPendingApprovals || thread.hasPendingUserInput,
      pendingBackgroundTaskCount: pendingBgCount,
      runningSubagentCount: subagentCount,
      stoppable: canOperateOrchestration && runtimeActive,
    });
  }

  for (const task of scheduledTasksQuery.data?.tasks ?? []) {
    if (task.lastRunStatus !== "running") continue;
    allItems.push({
      kind: "automation",
      id: `automation:${task.id}`,
      title: task.title.trim() || gt`Scheduled task`,
      taskId: task.id,
      threadId: task.threadId,
      task,
      stoppable: false,
    });
  }

  const threadItems =
    input.threadId === null
      ? allItems
      : allItems.filter((item) => item.threadId === input.threadId);
  const items = input.scope === "thread" ? threadItems : allItems;

  const counts = {
    all: allItems.length,
    thread: threadItems.length,
    servers: items.filter((item) => item.kind === "server").length,
    terminals: items.filter((item) => item.kind === "terminal").length,
    agents: items.filter((item) => item.kind === "agent").length,
    automations: items.filter((item) => item.kind === "automation").length,
  };

  const reportFailure = (title: string, error: unknown) => {
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title,
        description: thrownErrorMessage(error, m) ?? String(error),
      }),
    );
  };

  const openServer = async (server: DiscoveredLocalServer, event?: MouseEvent<HTMLElement>) => {
    if (event && event.button > 1) return;
    trackFeatureUsage("processes.open_server", "processes");
    const ownerThreadId = server.terminal?.threadId ?? server.agent?.threadId ?? input.threadId;
    const wantsExternal = Boolean(event && (event.metaKey || event.ctrlKey || event.button === 1));
    if (wantsExternal || ownerThreadId === null) {
      event?.preventDefault();
      const forwarding = forwardable && locality !== "local";
      const url = forwarding
        ? await forwardPort(input.environmentId, server.port).then(
            (forward) => forwardedUrl(forward, server.url),
            (error: unknown) => {
              reportFailure(gt`Could not forward port ${{ port: server.port }}`, error);
              return null;
            },
          )
        : resolveExternalServerUrl(input.environmentId, server.url);
      if (url === null) return;
      if (
        !forwarding &&
        locality !== "local" &&
        tunnelsEnvironmentLoopback(environment?.entry.target) &&
        isLoopbackHost(new URL(url).hostname)
      ) {
        reportFailure(
          gt`Unable to open in browser`,
          new Error(
            gt`localhost:${{ port: server.port }} runs on another machine, and port forwarding isn't available for it right now.`,
          ),
        );
        return;
      }
      const api = readLocalApi();
      if (api) {
        await api.shell
          .openExternal(url)
          .catch((error: unknown) => reportFailure(gt`Unable to open in browser`, error));
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
      }
      return;
    }
    const threadRef = scopeThreadRef(input.environmentId, ownerThreadId);
    const result = await openDiscoveredPort({ threadRef, port: server, openPreview });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      reportFailure(gt`Unable to open preview`, squashAtomCommandFailure(result));
    }
  };

  const openTerminal = (threadId: ThreadId, terminalId: string) => {
    trackFeatureUsage("processes.open_terminal", "processes");
    const ref = scopeThreadRef(input.environmentId, threadId);
    const terminalStore = useTerminalUiStateStore.getState();
    terminalStore.setActiveTerminal(ref, terminalId);
    terminalStore.setTerminalOpen(ref, true);
    if (threadId !== input.threadId) {
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(ref),
      });
    }
  };

  const openThread = (threadId: ThreadId) => {
    trackFeatureUsage("processes.open_thread", "processes");
    const ref = scopeThreadRef(input.environmentId, threadId);
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(ref),
    });
  };

  const stopServer = async (item: Extract<BackgroundProcessItem, { kind: "server" }>) => {
    if (item.pid === null || busyId !== null) return;
    trackFeatureUsage("processes.stop_server", "processes");
    setBusyId(item.id);
    const result = await stopServerCommand({
      environmentId: input.environmentId,
      input: { pid: item.pid, port: item.port },
    });
    setBusyId(null);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      reportFailure(gt`Could not stop server`, squashAtomCommandFailure(result));
    }
  };

  const interruptTerminal = async (item: Extract<BackgroundProcessItem, { kind: "terminal" }>) => {
    if (!canOperateTerminal || busyId !== null) return;
    trackFeatureUsage("processes.interrupt_terminal", "processes");
    setBusyId(item.id);
    const result = await writeTerminalCommand({
      environmentId: input.environmentId,
      input: {
        threadId: item.threadId,
        terminalId: item.terminalId,
        data: "\x03",
      },
    });
    setBusyId(null);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      reportFailure(gt`Could not interrupt process`, squashAtomCommandFailure(result));
    }
  };

  const closeTerminal = async (item: Extract<BackgroundProcessItem, { kind: "terminal" }>) => {
    if (!canOperateTerminal || busyId !== null) return;
    trackFeatureUsage("processes.close_terminal", "processes");
    setBusyId(item.id);
    const result = await closeTerminalCommand({
      environmentId: input.environmentId,
      input: {
        threadId: item.threadId,
        terminalId: item.terminalId,
      },
    });
    setBusyId(null);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      reportFailure(gt`Could not stop terminal`, squashAtomCommandFailure(result));
    }
  };

  const stopAgent = async (item: Extract<BackgroundProcessItem, { kind: "agent" }>) => {
    if (!canOperateOrchestration || busyId !== null) return;
    trackFeatureUsage("processes.stop_agent", "processes");
    setBusyId(item.id);
    if (item.stopRequested && canForceStop) {
      await forceStopThread(item.threadId, item.activeRunId ?? undefined);
      setBusyId(null);
      return;
    }
    const result = await interruptTurnCommand({
      environmentId: input.environmentId,
      input: { threadId: item.threadId },
    });
    setBusyId(null);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      reportFailure(gt`Could not stop agent`, squashAtomCommandFailure(result));
    }
  };

  const stopItem = async (item: BackgroundProcessItem) => {
    if (item.kind === "server") {
      await stopServer(item);
      return;
    }
    if (item.kind === "terminal") {
      await closeTerminal(item);
      return;
    }
    if (item.kind === "agent") {
      await stopAgent(item);
    }
  };

  const stopAll = async () => {
    const stoppable = items.filter((item) => item.stoppable);
    if (stoppable.length === 0 || stoppingAll) return;
    trackFeatureUsage("processes.stop_all", "processes");
    setStoppingAll(true);
    for (const item of stoppable) {
      if (item.kind === "server" && item.pid !== null) {
        await stopServerCommand({
          environmentId: input.environmentId,
          input: { pid: item.pid, port: item.port },
        });
      } else if (item.kind === "terminal") {
        await closeTerminalCommand({
          environmentId: input.environmentId,
          input: { threadId: item.threadId, terminalId: item.terminalId },
        });
      } else if (item.kind === "agent") {
        await interruptTurnCommand({
          environmentId: input.environmentId,
          input: { threadId: item.threadId },
        });
      }
    }
    setStoppingAll(false);
  };

  return {
    items,
    allItems,
    counts,
    busyId,
    stoppingAll,
    canOpenPreview,
    canStopServer,
    canOperateTerminal,
    canOperateOrchestration,
    canForceStop,
    openServer,
    openTerminal,
    openThread,
    stopServer,
    interruptTerminal,
    closeTerminal,
    stopAgent,
    stopItem,
    stopAll,
  };
}
