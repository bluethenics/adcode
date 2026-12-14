import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { derivePendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ProviderApprovalDecision,
  type RuntimeRequestId,
  type ThreadId,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowUpIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  GitBranchIcon,
  OctagonAlertIcon,
  ShieldAlertIcon,
  SquareIcon,
  TerminalIcon,
  WrenchIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ApprovalText } from "~/components/chat/ApprovalText";
import { ComposerPendingApprovalActions } from "~/components/chat/ComposerPendingApprovalActions";
import { useForceStopThread } from "~/components/chat/useForceStopThread";
import { Spinner } from "~/components/ui/spinner";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { cn, newMessageId } from "~/lib/utils";
import { trackFeatureUsage, trackModelUsage } from "~/lib/usageTracker";
import { derivePendingApprovals } from "~/session-logic";
import {
  useProject,
  useThreadProjection,
  useThreadShell,
  useThreadVisibleTurnItems,
} from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { DEFAULT_INTERACTION_MODE } from "~/types";

function isRunningStatus(status: string): boolean {
  return (
    status === "preparing" || status === "queued" || status === "starting" || status === "running"
  );
}

export function RemoteThreadSheet(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly onBack: () => void;
}) {
  const gt = useGT();
  const resolveMessage = useMessages();
  const navigate = useNavigate();
  const threadRef = scopeThreadRef(props.environmentId, props.threadId);
  const shell = useThreadShell(threadRef);
  const projectionResult = useThreadProjection(threadRef);
  const projection = projectionResult?.projection ?? null;
  const visibleItems = useThreadVisibleTurnItems(threadRef);
  const project = useProject(
    shell ? { environmentId: props.environmentId, projectId: shell.projectId } : null,
  );

  const canOperate = useEnvironmentScope(props.environmentId, AuthOrchestrationOperateScope);
  const { canForceStop, forceStopThread } = useForceStopThread(props.environmentId);

  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, {
    label: "remote pwa send message",
    reportFailure: false,
  });
  const interruptTurn = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    label: "remote pwa stop turn",
    reportFailure: false,
  });
  const respondToApproval = useOrchestrationCommand(threadEnvironment.respondToApproval, {
    label: "remote pwa respond approval",
    reportFailure: false,
  });

  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [respondingRequestId, setRespondingRequestId] = useState<RuntimeRequestId | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const pendingRequests = projection ? derivePendingThreadRequests(projection) : null;
  const pendingApprovals =
    pendingRequests && pendingRequests.approvals.length > 0
      ? derivePendingApprovals(pendingRequests.approvals)
      : [];

  const isRunning =
    shell !== null &&
    (isRunningStatus(shell.runtime?.status ?? "idle") || shell.runtime?.activeRunId !== null);
  const stopRequested = shell?.source.latestRunStopRequested === true;

  const itemCount = visibleItems.length;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the remote thread feed to the latest message when items arrive
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || itemCount === 0) return;
    el.scrollTop = el.scrollHeight;
  }, [itemCount]);

  const handleSend = async () => {
    const text = prompt.trim();
    if (!text || !canOperate || sending) return;
    trackFeatureUsage("remote.send_message", "remote");
    if (shell) {
      trackModelUsage(
        shell.modelSelection.model,
        shell.runtime?.providerName ?? shell.providerInstanceId,
      );
    }
    setSending(true);
    const result = await startTurn({
      environmentId: props.environmentId,
      input: {
        threadId: props.threadId,
        message: {
          messageId: newMessageId(),
          role: "user",
          text,
          attachments: [],
        },
        runtimeMode: shell?.runtimeMode ?? "full-access",
        interactionMode: shell?.interactionMode ?? DEFAULT_INTERACTION_MODE,
        dispatchMode: "queue",
      },
    });
    setSending(false);
    if (result._tag === "Success") {
      setPrompt("");
      return;
    }
    if (!isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not send message`,
          description: thrownErrorMessage(error, resolveMessage) ?? String(error),
        }),
      );
    }
  };

  const handleStop = async () => {
    if (!canOperate || stopping) return;
    setStopping(true);
    if (stopRequested && canForceStop) {
      await forceStopThread(props.threadId, shell?.runtime?.activeRunId ?? undefined);
      setStopping(false);
      return;
    }
    const result = await interruptTurn({
      environmentId: props.environmentId,
      input: { threadId: props.threadId },
    });
    setStopping(false);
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

  const handleApproval = async (
    requestId: RuntimeRequestId,
    decision: ProviderApprovalDecision,
  ) => {
    if (!canOperate || respondingRequestId !== null) return;
    trackFeatureUsage("remote.approval_respond", "remote");
    setRespondingRequestId(requestId);
    const result = await respondToApproval({
      environmentId: props.environmentId,
      input: { threadId: props.threadId, requestId, decision },
    });
    setRespondingRequestId(null);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not submit approval`,
          description: thrownErrorMessage(error, resolveMessage) ?? String(error),
        }),
      );
    }
    return result;
  };

  const recentItems = visibleItems.slice(-60);

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 flex shrink-0 flex-col border-b border-border/70 bg-background/90 pt-safe backdrop-blur-xl">
        <div className="flex items-center gap-2 px-3 py-3">
          <button
            type="button"
            onClick={props.onBack}
            aria-label={gt`Back to threads`}
            className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border/60 bg-card/80 text-foreground transition-transform duration-150 active:scale-[0.95]"
          >
            <ArrowLeftIcon aria-hidden className="size-4.5" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  pendingApprovals.length > 0
                    ? "bg-warning"
                    : isRunning
                      ? "bg-success"
                      : "bg-muted-foreground/40",
                )}
              />
              <h1 className="truncate text-sm font-semibold text-foreground">
                {shell?.title.trim() || gt`Untitled thread`}
              </h1>
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-2xs text-muted-foreground">
              {project ? <span className="truncate">{project.title}</span> : null}
              {shell?.branch ? (
                <span className="inline-flex items-center gap-1 truncate font-mono">
                  <GitBranchIcon aria-hidden className="size-3 shrink-0" />
                  {shell.branch}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isRunning && canOperate ? (
              <button
                type="button"
                disabled={stopping}
                onClick={() => void handleStop()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/12 px-3 text-xs font-semibold text-destructive transition-transform duration-150 active:scale-[0.96] disabled:opacity-60"
              >
                {stopping ? (
                  <Spinner aria-hidden size="xs" />
                ) : stopRequested && canForceStop ? (
                  <OctagonAlertIcon aria-hidden className="size-3.5" />
                ) : (
                  <SquareIcon aria-hidden className="size-3 fill-current" />
                )}
                {stopRequested && canForceStop ? <T>Force stop</T> : <T>Stop</T>}
              </button>
            ) : null}

            <button
              type="button"
              aria-label={gt`Open in full desktop workspace`}
              onClick={() =>
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: buildThreadRouteParams(threadRef),
                })
              }
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border/60 bg-card/80 text-muted-foreground transition-transform duration-150 hover:text-foreground active:scale-[0.95]"
            >
              <ExternalLinkIcon aria-hidden className="size-4" />
            </button>
          </div>
        </div>
      </header>

      {pendingApprovals.length > 0 ? (
        <div className="shrink-0 space-y-2 border-b border-warning/25 bg-warning-surface px-3 py-3">
          {pendingApprovals.map((approval) => (
            <section
              key={approval.requestId}
              aria-label={gt`Approval required`}
              className="rounded-2xl border border-warning/35 bg-card p-3.5 shadow-xs"
            >
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-warning-foreground">
                <ShieldAlertIcon aria-hidden className="size-4 shrink-0 text-warning" />
                <span>
                  <T>Approval required</T>
                </span>
              </div>
              <div className="text-xs text-foreground/90">
                <ApprovalText text={approval.detail || approval.requestKind} />
              </div>
              {approval.reason ? (
                <p className="mt-1.5 text-2xs text-muted-foreground">{approval.reason}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <ComposerPendingApprovalActions
                  requestId={approval.requestId}
                  isResponding={respondingRequestId === approval.requestId}
                  canRespond={approval.responseCapability === "live"}
                  disabled={!canOperate}
                  options={approval.options}
                  onRespondToApproval={handleApproval}
                />
              </div>
            </section>
          ))}
        </div>
      ) : null}

      <div
        ref={scrollContainerRef}
        className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-3.5 py-4 [overscroll-behavior-y:contain]"
      >
        {recentItems.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center text-sm text-muted-foreground">
            <CheckCircle2Icon aria-hidden className="size-6 opacity-50" />
            <p>
              <T>Send a prompt below to steer or start work on this thread.</T>
            </p>
          </div>
        ) : (
          <div className="mx-auto flex max-w-xl flex-col gap-3">
            {recentItems.map((entry) => {
              const { item } = entry;
              if (item.type === "user_message") {
                const text = item.text.trim();
                if (!text) return null;
                return (
                  <div key={entry.sourceItemId} className="flex justify-end">
                    <div className="max-w-[86%] rounded-2xl rounded-br-md bg-foreground px-3.5 py-2.5 text-sm leading-relaxed text-background whitespace-pre-wrap break-words">
                      {text}
                    </div>
                  </div>
                );
              }
              if (item.type === "assistant_message") {
                const text = item.text.trim();
                if (!text) return null;
                return (
                  <div key={entry.sourceItemId} className="flex justify-start">
                    <div className="max-w-[94%] rounded-2xl rounded-bl-md border border-border/60 bg-card/85 px-3.5 py-2.5 text-sm leading-relaxed text-foreground whitespace-pre-wrap break-words">
                      {text}
                    </div>
                  </div>
                );
              }
              if (item.type === "command_execution") {
                return (
                  <div
                    key={entry.sourceItemId}
                    className="flex items-center gap-2 rounded-xl border border-border/50 bg-muted/35 px-3 py-2 text-xs text-muted-foreground"
                  >
                    <TerminalIcon aria-hidden className="size-3.5 shrink-0 text-info" />
                    <span className="min-w-0 flex-1 truncate font-mono text-2xs text-foreground/80">
                      {item.input || gt`Command`}
                    </span>
                    <span className="shrink-0 text-3xs font-medium uppercase tracking-wide">
                      {item.status}
                    </span>
                  </div>
                );
              }
              if (item.type === "file_change") {
                return (
                  <div
                    key={entry.sourceItemId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/45 bg-muted/25 px-3 py-1.5 text-xs text-muted-foreground"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <WrenchIcon aria-hidden className="size-3.5 shrink-0 opacity-70" />
                      <span className="truncate font-mono text-2xs text-foreground/80">
                        {item.fileName}
                      </span>
                    </span>
                    {item.additions !== undefined || item.deletions !== undefined ? (
                      <span className="shrink-0 font-mono text-2xs tabular-nums">
                        <span className="text-diff-addition-foreground">
                          +{item.additions ?? 0}
                        </span>{" "}
                        <span className="text-diff-deletion-foreground">
                          -{item.deletions ?? 0}
                        </span>
                      </span>
                    ) : null}
                  </div>
                );
              }
              if (item.type === "file_search" || item.type === "web_search") {
                const detail =
                  item.type === "file_search"
                    ? (item.pattern ?? gt`File search`)
                    : (item.patterns?.join(", ") ?? gt`Web search`);
                return (
                  <div
                    key={entry.sourceItemId}
                    className="flex items-center gap-2 rounded-xl border border-border/45 bg-muted/25 px-3 py-1.5 text-xs text-muted-foreground"
                  >
                    <WrenchIcon aria-hidden className="size-3.5 shrink-0 opacity-70" />
                    <span className="min-w-0 flex-1 truncate">{detail}</span>
                  </div>
                );
              }
              if (item.type === "error") {
                return (
                  <div
                    key={entry.sourceItemId}
                    className="rounded-xl border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  >
                    {item.failure.message}
                  </div>
                );
              }
              return null;
            })}

            {isRunning ? (
              <div className="flex items-center gap-2 px-1 py-1 text-xs text-muted-foreground">
                <Spinner aria-hidden size="xs" />
                <span>
                  {stopRequested ? <T>Stopping current turn…</T> : <T>Agent is working…</T>}
                </span>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSend();
        }}
        className="shrink-0 border-t border-border/70 bg-background/95 pb-safe backdrop-blur-xl"
      >
        <div className="px-3 py-2.5">
          <div className="mx-auto flex max-w-xl items-end gap-2 rounded-2xl border border-border/80 bg-card/90 p-1.5 shadow-xs focus-within:border-foreground/30">
            <textarea
              rows={1}
              value={prompt}
              disabled={!canOperate || sending}
              onChange={(event) => setPrompt(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                isRunning ? gt`Queue a follow-up or steer the agent…` : gt`Message this thread…`
              }
              className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-base leading-5 text-foreground placeholder:text-muted-foreground outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={!canOperate || sending || prompt.trim().length === 0}
              aria-label={gt`Send message`}
              className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-foreground text-background transition-transform duration-150 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-35"
            >
              {sending ? (
                <Spinner aria-hidden size="xs" />
              ) : (
                <ArrowUpIcon aria-hidden className="size-4.5" />
              )}
            </button>
          </div>
          {!canOperate ? (
            <p className="mt-1.5 text-center text-2xs text-muted-foreground">
              <T>
                This session has read-only access on <Var>{props.environmentId}</Var>.
              </T>
            </p>
          ) : null}
        </div>
      </form>
    </div>
  );
}
