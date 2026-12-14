import {
  AuthAccessReadScope,
  EMPTY_REMOTE_TUNNEL_SNAPSHOT,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  ActivityIcon,
  BotIcon,
  CalendarClockIcon,
  ChevronDownIcon,
  GlobeIcon,
  OctagonAlertIcon,
  QrCodeIcon,
  SmartphoneIcon,
  SquareIcon,
  TerminalIcon,
} from "lucide-react";

import { openRemotePwaLauncher } from "~/components/remote/RemotePwaLauncherHost";
import {
  type BackgroundProcessItem,
  type BackgroundProcessesScope,
  useBackgroundProcesses,
} from "~/hooks/useBackgroundProcesses";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { trackFeatureUsage } from "~/lib/usageTracker";
import { cn, isMacPlatform } from "~/lib/utils";
import { authEnvironment } from "~/state/auth";
import { useEnvironmentQuery } from "~/state/query";
import { useEnvironmentScope } from "~/state/session";
import { Collapsible, CollapsiblePanel } from "../ui/collapsible";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { TooltipProvider } from "../ui/tooltip";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { THREAD_DETAILS_PANEL_ICON_CLASS } from "./threadDetailsPanelStyles";

const SCOPE_STORAGE_KEY = "t3code:bg-processes-scope:v1";
const COLLAPSED_STORAGE_KEY = "t3code:bg-processes-collapsed:v1";

const ScopeSchema = Schema.Literals(["all", "thread"]);
const CollapsedSchema = Schema.Boolean;

interface ThreadBackgroundProcessesCardProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly isDraft?: boolean;
}

export function ThreadBackgroundProcessesCard(props: ThreadBackgroundProcessesCardProps) {
  const gt = useGT();
  const messages = useMessages();
  const [scope, setScope] = useLocalStorage<BackgroundProcessesScope, BackgroundProcessesScope>(
    SCOPE_STORAGE_KEY,
    "all",
    ScopeSchema,
  );
  const [collapsed, setCollapsed] = useLocalStorage<boolean, boolean>(
    COLLAPSED_STORAGE_KEY,
    false,
    CollapsedSchema,
  );

  const canReadAccess = useEnvironmentScope(props.environmentId, AuthAccessReadScope);
  const accessChanges = useEnvironmentQuery(
    canReadAccess
      ? authEnvironment.accessChanges({
          environmentId: props.environmentId,
          input: null,
        })
      : null,
    messages,
  );
  const clientSessions =
    accessChanges.data?.type === "snapshot" ? accessChanges.data.payload.clientSessions : [];
  const connectedDeviceCount = clientSessions.filter(
    (session) => session.connected && !session.current,
  ).length;
  const remoteTunnelQuery = useEnvironmentQuery(
    canReadAccess
      ? authEnvironment.remoteTunnel({
          environmentId: props.environmentId,
          input: null,
        })
      : null,
    messages,
  );
  const remoteTunnel = remoteTunnelQuery.data ?? EMPTY_REMOTE_TUNNEL_SNAPSHOT;
  const isAnywhereTunnelLive =
    remoteTunnel.status === "running" && remoteTunnel.publicUrl !== null;
  const isAnywhereTunnelStarting =
    remoteTunnel.status === "installing" || remoteTunnel.status === "starting";

  const effectiveThreadId = props.isDraft ? null : props.threadId;
  const effectiveScope: BackgroundProcessesScope = effectiveThreadId === null ? "all" : scope;

  const {
    items,
    counts,
    busyId,
    stoppingAll,
    canOpenPreview,
    canOperateTerminal,
    canForceStop,
    openServer,
    openTerminal,
    openThread,
    stopItem,
    interruptTerminal,
    stopAll,
  } = useBackgroundProcesses({
    environmentId: props.environmentId,
    threadId: effectiveThreadId,
    scope: effectiveScope,
  });

  const stoppableCount = items.filter((item) => item.stoppable).length;
  const hasRunning = items.length > 0;
  const externalClickLabel = isMacPlatform(navigator.platform) ? "⌘-click" : "Ctrl-click";

  const handleToggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      trackFeatureUsage(next ? "processes.collapse" : "processes.expand", "processes");
      return next;
    });
  };

  const handleSelectScope = (nextScope: BackgroundProcessesScope) => {
    setScope(nextScope);
    trackFeatureUsage(`processes.scope_${nextScope}`, "processes");
  };

  const handleOpenConnectDevice = () => {
    trackFeatureUsage("processes.connect_device", "remote");
    openRemotePwaLauncher(props.environmentId);
  };

  const describeItemMeta = (item: BackgroundProcessItem): string => {
    const showThreadName =
      effectiveScope === "all" && item.threadId !== null && item.threadId !== effectiveThreadId;
    if (item.kind === "server") {
      return [
        item.processName,
        item.pid !== null ? `PID ${item.pid}` : null,
        item.origin === "agent"
          ? gt({ context: "who started a dev server" })`Agent`
          : gt({ context: "who started a dev server" })`Terminal`,
        showThreadName ? item.threadTitle : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (item.kind === "terminal") {
      return [
        item.status === "starting"
          ? gt({ context: "background process state" })`Starting`
          : gt({ context: "background process state" })`Running`,
        item.pid !== null ? `PID ${item.pid}` : null,
        showThreadName ? item.threadTitle : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (item.kind === "agent") {
      const stateLabel = item.stopRequested
        ? gt({ context: "agent turn state" })`Stopping`
        : item.waitingForApproval
          ? gt({ context: "agent turn state" })`Needs approval`
          : item.status === "queued"
            ? gt({ context: "agent turn state" })`Queued`
            : gt({ context: "agent turn state" })`Working`;
      return [
        stateLabel,
        item.runningSubagentCount > 0
          ? gt`${{ count: item.runningSubagentCount }} subagents`
          : null,
        item.pendingBackgroundTaskCount > 0
          ? gt`${{ count: item.pendingBackgroundTaskCount }} bg tasks`
          : null,
        item.threadId === effectiveThreadId
          ? gt({ context: "current thread label" })`Current`
          : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    return gt({ context: "automation state" })`Running automation`;
  };

  return (
    <TooltipProvider>
      <section
        aria-label={gt`Background processes`}
        data-thread-background-processes-card
        className="dropdown-glass isolate contain-paint flex shrink-0 flex-col overflow-hidden rounded-2xl"
      >
        <Collapsible open={!collapsed} onOpenChange={(open) => setCollapsed(!open)}>
          <div className="flex min-h-10 items-center justify-between gap-2 px-3 py-1.5">
            <button
              type="button"
              aria-expanded={!collapsed}
              onClick={handleToggleCollapsed}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md py-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span
                aria-hidden
                className={cn(
                  "size-1.5 shrink-0 rounded-full transition-colors duration-150",
                  hasRunning ? "bg-success" : "bg-muted-foreground/35",
                )}
              />
              <span className="truncate text-xs font-medium text-foreground/85 select-none">
                <T>Processes</T>
              </span>
              {items.length > 0 ? (
                <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-success/15 px-1 text-3xs font-semibold leading-none text-success-foreground tabular-nums">
                  {items.length}
                </span>
              ) : null}
            </button>

            <div className="flex shrink-0 items-center gap-1">
              {effectiveThreadId !== null ? (
                <div
                  role="group"
                  aria-label={gt`Process scope`}
                  className="flex items-center rounded-lg border border-border/50 bg-foreground/[0.035] p-0.5 dark:bg-white/[0.04]"
                >
                  <button
                    type="button"
                    aria-pressed={effectiveScope === "thread"}
                    onClick={() => handleSelectScope("thread")}
                    className={cn(
                      "h-5 cursor-pointer rounded-md px-1.5 text-2xs font-medium leading-none transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      effectiveScope === "thread"
                        ? "bg-background text-foreground shadow-2xs dark:bg-white/[0.12]"
                        : "text-muted-foreground hover:text-foreground/80",
                    )}
                  >
                    <T context="background process filter scope">Thread</T>
                  </button>
                  <button
                    type="button"
                    aria-pressed={effectiveScope === "all"}
                    onClick={() => handleSelectScope("all")}
                    className={cn(
                      "h-5 cursor-pointer rounded-md px-1.5 text-2xs font-medium leading-none transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring tabular-nums",
                      effectiveScope === "all"
                        ? "bg-background text-foreground shadow-2xs dark:bg-white/[0.12]"
                        : "text-muted-foreground hover:text-foreground/80",
                    )}
                  >
                    {counts.all > 0 && effectiveScope === "thread" ? (
                      <T context="background process filter scope with count">
                        All (<Var>{counts.all}</Var>)
                      </T>
                    ) : (
                      <T context="background process filter scope">All</T>
                    )}
                  </button>
                </div>
              ) : null}

              {stoppableCount > 1 && !collapsed ? (
                <SharedTooltipTrigger
                  render={
                    <ThreadDetailsControl
                      size="icon-xs"
                      variant="ghost"
                      part="icon"
                      tone="destructive"
                      aria-label={gt`Stop all running processes`}
                      disabled={stoppingAll || busyId !== null}
                      onClick={() => void stopAll()}
                    />
                  }
                  label={gt`Stop all (${{ count: stoppableCount }})`}
                  side="left"
                >
                  {stoppingAll ? (
                    <Spinner aria-hidden size="xs" />
                  ) : (
                    <SquareIcon aria-hidden className="size-3 fill-current" />
                  )}
                </SharedTooltipTrigger>
              ) : null}

              <ThreadDetailsControl
                size="icon-xs"
                variant="ghost"
                part="icon"
                tone="muted"
                aria-expanded={!collapsed}
                aria-label={collapsed ? gt`Expand processes` : gt`Collapse processes`}
                onClick={handleToggleCollapsed}
              >
                <ChevronDownIcon
                  aria-hidden
                  className={cn(
                    "size-3.5 transition-transform duration-200 ease-out motion-reduce:transition-none",
                    !collapsed && "rotate-180",
                  )}
                />
              </ThreadDetailsControl>
            </div>
          </div>

          <CollapsiblePanel>
            <div className="border-t border-border/50">
              {items.length === 0 ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs text-muted-foreground">
                  <div className="flex min-w-0 items-center gap-2">
                    <ActivityIcon aria-hidden className="size-3.5 shrink-0 opacity-60" />
                    <span className="truncate">
                      {effectiveScope === "thread" && counts.all > 0 ? (
                        <T>None in this thread</T>
                      ) : (
                        <T>No background processes running</T>
                      )}
                    </span>
                  </div>
                  {effectiveScope === "thread" && counts.all > 0 ? (
                    <button
                      type="button"
                      onClick={() => handleSelectScope("all")}
                      className="shrink-0 cursor-pointer rounded-md px-1.5 py-0.5 text-2xs font-medium text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <T>
                        Show all (<Var>{counts.all}</Var>)
                      </T>
                    </button>
                  ) : null}
                </div>
              ) : (
                <ScrollArea scrollFade className="max-h-56 min-h-0">
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-2">
                    {items.map((item) => {
                      const isBusy = busyId === item.id || stoppingAll;
                      const showInterrupt = item.kind === "terminal" && canOperateTerminal;
                      const actionCount = Number(showInterrupt) + Number(item.stoppable);
                      const forceAgent =
                        item.kind === "agent" && item.stopRequested && canForceStop;

                      const icon =
                        item.kind === "server" ? (
                          <GlobeIcon
                            aria-hidden
                            className={cn(THREAD_DETAILS_PANEL_ICON_CLASS, "text-success")}
                          />
                        ) : item.kind === "terminal" ? (
                          <TerminalIcon
                            aria-hidden
                            className={cn(THREAD_DETAILS_PANEL_ICON_CLASS, "text-info")}
                          />
                        ) : item.kind === "agent" ? (
                          <BotIcon
                            aria-hidden
                            className={cn(THREAD_DETAILS_PANEL_ICON_CLASS, "text-warning")}
                          />
                        ) : (
                          <CalendarClockIcon
                            aria-hidden
                            className={cn(THREAD_DETAILS_PANEL_ICON_CLASS, "text-primary")}
                          />
                        );

                      const rowTooltip =
                        item.kind === "server"
                          ? gt`Open in browser panel (${{ shortcut: externalClickLabel }} for browser)`
                          : item.kind === "terminal"
                            ? gt`Open terminal`
                            : item.kind === "agent"
                              ? gt`Open thread`
                              : gt`Running scheduled task`;

                      return (
                        <li key={item.id} className="group relative flex items-center rounded-lg">
                          <SharedTooltipTrigger
                            render={
                              <ThreadDetailsControl
                                size="sm"
                                variant="ghost"
                                part="row"
                                multiline
                                disabled={item.kind === "server" && !canOpenPreview}
                                onClick={(event) => {
                                  if (item.kind === "server") {
                                    void openServer(item.server, event);
                                  } else if (item.kind === "terminal") {
                                    openTerminal(item.threadId, item.terminalId);
                                  } else if (item.kind === "agent") {
                                    openThread(item.threadId);
                                  } else if (item.threadId) {
                                    openThread(item.threadId);
                                  }
                                }}
                                onAuxClick={(event) => {
                                  if (item.kind === "server") {
                                    void openServer(item.server, event);
                                  }
                                }}
                              />
                            }
                            label={rowTooltip}
                            side="left"
                          >
                            {icon}
                            <span
                              className={cn(
                                "flex min-w-0 flex-1 flex-col gap-0.5",
                                actionCount === 1 && "pe-6",
                                actionCount === 2 && "pe-13",
                              )}
                            >
                              <span className="truncate text-sm font-medium leading-4 text-foreground/85">
                                {item.title}
                              </span>
                              <span className="truncate text-2xs font-normal leading-4 text-muted-foreground tabular-nums">
                                {describeItemMeta(item)}
                              </span>
                            </span>
                          </SharedTooltipTrigger>

                          {actionCount > 0 ? (
                            <div
                              className={cn(
                                "absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5",
                                !isBusy &&
                                  "pointer-events-none opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
                              )}
                            >
                              {showInterrupt ? (
                                <SharedTooltipTrigger
                                  render={
                                    <ThreadDetailsControl
                                      size="icon-xs"
                                      variant="ghost"
                                      part="icon"
                                      tone="muted"
                                      aria-label={gt`Send Ctrl+C to ${{ name: item.title }}`}
                                      disabled={isBusy || busyId !== null}
                                      onClick={() => void interruptTerminal(item)}
                                    />
                                  }
                                  label={gt`Interrupt (Ctrl+C)`}
                                  side="left"
                                >
                                  <span className="font-mono text-3xs font-semibold leading-none">
                                    ^C
                                  </span>
                                </SharedTooltipTrigger>
                              ) : null}

                              {item.stoppable ? (
                                <SharedTooltipTrigger
                                  render={
                                    <ThreadDetailsControl
                                      size="icon-xs"
                                      variant="ghost"
                                      part="icon"
                                      tone="destructive"
                                      aria-label={
                                        forceAgent
                                          ? gt`Force stop ${{ name: item.title }}`
                                          : gt`Stop ${{ name: item.title }}`
                                      }
                                      disabled={isBusy || busyId !== null}
                                      onClick={() => void stopItem(item)}
                                    />
                                  }
                                  label={
                                    forceAgent
                                      ? gt`Force stop agent`
                                      : item.kind === "terminal"
                                        ? gt`Close terminal`
                                        : item.kind === "server"
                                          ? gt`Stop server`
                                          : gt`Stop agent`
                                  }
                                  side="left"
                                >
                                  {isBusy ? (
                                    <Spinner aria-hidden size="xs" />
                                  ) : forceAgent ? (
                                    <OctagonAlertIcon aria-hidden className="size-3.5" />
                                  ) : (
                                    <SquareIcon aria-hidden className="size-3 fill-current" />
                                  )}
                                </SharedTooltipTrigger>
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </ScrollArea>
              )}

              <div className="border-t border-border/50 p-1.5">
                <SharedTooltipTrigger
                  render={
                    <ThreadDetailsControl
                      size="sm"
                      variant="ghost"
                      part="row"
                      onClick={handleOpenConnectDevice}
                    />
                  }
                  label={gt`Pair phone or open Remote Control PWA (/remote)`}
                  side="left"
                >
                  <SmartphoneIcon
                    aria-hidden
                    className={cn(
                      THREAD_DETAILS_PANEL_ICON_CLASS,
                      (connectedDeviceCount > 0 || isAnywhereTunnelLive) && "text-success",
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <T>Connect device</T>
                  </span>
                  {isAnywhereTunnelStarting ? (
                    <Spinner aria-hidden size="xs" />
                  ) : connectedDeviceCount > 0 || isAnywhereTunnelLive ? (
                    <span className="inline-flex h-4 shrink-0 items-center rounded-full bg-success/15 px-1.5 text-3xs font-semibold leading-none text-success-foreground tabular-nums">
                      {isAnywhereTunnelLive && connectedDeviceCount > 0 ? (
                        <T>
                          Anywhere · <Var>{connectedDeviceCount}</Var> online
                        </T>
                      ) : isAnywhereTunnelLive ? (
                        <T>Anywhere live</T>
                      ) : (
                        <T>
                          <Var>{connectedDeviceCount}</Var> online
                        </T>
                      )}
                    </span>
                  ) : (
                    <QrCodeIcon
                      aria-hidden
                      className="size-3.5 shrink-0 text-muted-foreground/80"
                    />
                  )}
                </SharedTooltipTrigger>
              </div>
            </div>
          </CollapsiblePanel>
        </Collapsible>
      </section>
    </TooltipProvider>
  );
}
