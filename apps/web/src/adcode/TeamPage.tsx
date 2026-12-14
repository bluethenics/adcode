import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentId,
  ProjectId,
  ProjectTeamFeedItem,
  ProjectTeamInput,
  ProjectTeamPerson,
  ProjectTeamResult,
} from "@t3tools/contracts";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { T, useGT, Var } from "gt-react";
import {
  ArrowUpRightIcon,
  CheckIcon,
  CircleStopIcon,
  CopyIcon,
  GitBranchIcon,
  MessageSquareIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
  UserPlusIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useSettingsScope } from "~/components/settings/SettingsScopeContext";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useShownThreadRouteTarget } from "~/hooks/useShownThreadRouteTarget";
import { cn } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useQuietThreadShell } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import {
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "../components/settings/settingsLayout";
import { agoFromMs } from "./relativeTime";

/** While Team is on screen it reads GitHub again this often; hidden, it waits. */
const REFRESH_MS = 45_000;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0]}${parts.at(-1)![0]}` : name.slice(0, 2);
  return letters.toUpperCase();
}

function Avatar({ person }: { readonly person: ProjectTeamPerson }) {
  return (
    <span className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border/70 bg-muted text-2xs font-medium text-muted-foreground">
      {initials(person.name)}
      <span
        aria-hidden
        className={cn(
          "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-background",
          person.presence === "working"
            ? "bg-primary"
            : person.presence === "here"
              ? "bg-success"
              : "bg-muted-foreground/40",
        )}
      />
    </span>
  );
}

function FileChips({ files }: { readonly files: readonly string[] }) {
  if (files.length === 0) return null;
  const shown = files.slice(0, 3);
  const more = files.length - shown.length;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {shown.map((file) => (
        <SharedTooltipTrigger
          key={file}
          label={file}
          variant="path"
          render={
            <span className="max-w-56 truncate rounded-sm border border-border/60 px-1.5 py-px font-mono text-2xs text-muted-foreground" />
          }
        >
          {file}
        </SharedTooltipTrigger>
      ))}
      {more > 0 ? (
        <SharedTooltipTrigger
          label={files.slice(3).join("\n")}
          variant="path"
          render={<span className="px-1 py-px text-2xs text-muted-foreground" />}
        >
          +{more}
        </SharedTooltipTrigger>
      ) : null}
    </span>
  );
}

function PersonRow({ person }: { readonly person: ProjectTeamPerson }) {
  const gt = useGT();
  const doing = person.doing;
  const last = person.last;
  const status =
    person.presence === "working"
      ? person.since === undefined
        ? doing === ""
          ? gt`Working`
          : gt`Working on “${doing}”`
        : doing === ""
          ? gt`Working, started ${agoFromMs(person.since)}`
          : gt`Working on “${doing}”, started ${agoFromMs(person.since)}`
      : person.stale
        ? gt`Stopped answering mid-task, ${agoFromMs(person.at)}`
        : person.presence === "here"
          ? last === ""
            ? gt`Here`
            : gt`Here · last finished “${last}”`
          : last === ""
            ? gt`Away · seen ${agoFromMs(person.at)}`
            : gt`Away · seen ${agoFromMs(person.at)} · last finished “${last}”`;
  return (
    <div className="flex items-start gap-3 px-3 py-3 sm:px-4">
      <Avatar person={person} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{person.name}</span>
          {person.me ? (
            <span className="text-xs font-normal text-muted-foreground">
              <T>you</T>
            </span>
          ) : null}
          {person.branch === "" ? null : (
            <span className="ml-auto flex min-w-0 items-center gap-1 text-xs font-normal text-muted-foreground">
              <GitBranchIcon className="size-3 shrink-0" />
              <span className="truncate font-mono">{person.branch}</span>
            </span>
          )}
        </p>
        <p
          className={cn(
            "text-xs",
            person.presence === "working" ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {status}
        </p>
        {person.presence === "working" ? <FileChips files={person.files} /> : null}
      </div>
    </div>
  );
}

function FeedIcon({ kind }: { readonly kind: ProjectTeamFeedItem["kind"] }) {
  const className = "size-3.5 shrink-0 translate-y-0.5 text-muted-foreground";
  if (kind === "done") return <CheckIcon className={className} />;
  if (kind === "note") return <MessageSquareIcon className={className} />;
  if (kind === "joined") return <UserPlusIcon className={className} />;
  if (kind === "stopped") return <CircleStopIcon className={className} />;
  return <GitBranchIcon className={className} />;
}

function ActionLabel({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <span className="grid place-items-center">
      <span className={cn("col-start-1 row-start-1", pending && "opacity-0")}>{children}</span>
      {pending ? <Spinner className="col-start-1 row-start-1" /> : null}
    </span>
  );
}

type SyncTarget = { branch: string; repository: string };
const ACTION_COLUMN =
  "grid w-full min-w-0 auto-rows-fr grid-cols-1 gap-2 pointer-coarse:auto-rows-[minmax(2.75rem,1fr)] @min-[32rem]/settings-row:w-48";

/** One project's team: who is here, what their agents are doing, and what they finished. */
function TeamPanel({
  environmentId,
  projectId,
  cwd,
  worktreePath,
}: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly cwd: string;
  readonly worktreePath: string | null;
}) {
  const gt = useGT();
  const unreachable = gt`The team could not be reached.`;
  const allowed = useAtomValue(projectEnvironment.team.permissionAtom(environmentId));
  const canEnable = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  const enabled = useAtomValue(serverEnvironment.settingsValueAtom(environmentId))?.teamEnabled;
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings);
  const openThread = useNewThreadHandler();
  const [result, setResult] = useState<ProjectTeamResult | null>(null);
  const [readAt, setReadAt] = useState<number | null>(null);
  const [pendingAction, setPendingAction] = useState<ProjectTeamInput["action"] | "enable" | null>(
    null,
  );
  const busy = pendingAction !== null;
  const [syncTarget, setSyncTarget] = useState<SyncTarget | null>(null);
  const [lastSync, setLastSync] = useState<
    | (SyncTarget & {
        outcome: NonNullable<ProjectTeamResult["sync"]> | string;
      })
    | null
  >(null);
  const [note, setNote] = useState("");
  const [to, setTo] = useState<string>("everyone");
  const [problem, setProblem] = useState<string | null>(null);
  const [copyProblem, setCopyProblem] = useState<string | null>(null);
  const invite = useCopyToClipboard({
    onCopy: () => setCopyProblem(null),
    onError: (error) => setCopyProblem(error.message),
  });
  const details = useCopyToClipboard({ onError: (error) => setProblem(error.message) });
  const busyRef = useRef(false);
  const request = useRef(0);

  const run = async (input: Omit<ProjectTeamInput, "cwd">) => {
    if (busyRef.current) return;
    request.current++;
    busyRef.current = true;
    setPendingAction(input.action);
    if (input.action === "sync" || input.action === "leave") setLastSync(null);
    setProblem(null);
    const outcome = await runAtomCommand(appAtomRegistry, projectEnvironment.team, {
      environmentId,
      input: { cwd, ...input },
    });
    busyRef.current = false;
    setPendingAction(null);
    const next = outcome._tag === "Success" ? outcome.value : null;
    if (input.action === "sync" && input.expectedRepository && input.expectedBranch) {
      setLastSync({
        branch: input.expectedBranch,
        repository: input.expectedRepository,
        outcome: next?.sync ?? next?.message ?? unreachable,
      });
      if (!next?.sync) return;
    }
    if (next === null || (next.status === "failed" && result?.status === "team")) {
      setProblem(next?.message ?? unreachable);
      return;
    }
    setResult(next);
    setReadAt(Date.now());
    if (input.action === "note" && next.status === "team") setNote("");
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Reads the team from GitHub through the server while Team is on screen, and again whenever it comes back into view; the team lives on GitHub, not in an atom.
  useEffect(() => {
    if (!allowed || !enabled) return;
    let live = true;
    let pending = false;
    const read = () => {
      if (pending || busyRef.current || document.visibilityState !== "visible") return;
      const started = request.current;
      pending = true;
      void runAtomCommand(appAtomRegistry, projectEnvironment.team, {
        environmentId,
        input: { cwd, action: "status", seen: true },
      }).then((outcome) => {
        pending = false;
        if (!live || started !== request.current) return;
        if (outcome._tag !== "Success") setProblem(unreachable);
        else {
          setProblem(null);
          setResult(outcome.value);
          setReadAt(Date.now());
        }
      });
    };
    read();
    const timer = window.setInterval(read, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") read();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [allowed, enabled, environmentId, cwd, unreachable]);

  if (!allowed) {
    return <SettingsRow title={<T>Team requires write access to this project.</T>} />;
  }

  if (enabled === false || result?.status === "off") {
    return (
      <SettingsRow
        title={<T>Team on GitHub is off on this computer</T>}
        description={
          <T>Turning this on resumes sharing for teams you already joined on this computer.</T>
        }
        control={
          <Button
            size="sm"
            disabled={busy || !canEnable}
            onClick={async () => {
              setPendingAction("enable");
              const saved = await updateSettings({
                environmentId,
                input: { patch: { teamEnabled: true } },
              });
              setPendingAction(null);
              if (saved._tag === "Success" && result?.status === "off") {
                await run({ action: "status", seen: true });
              }
            }}
          >
            <ActionLabel pending={busy}>
              <T>Turn on Team</T>
            </ActionLabel>
          </Button>
        }
      />
    );
  }

  if (result === null) {
    return problem === null ? (
      <Skeleton className="m-3 h-24 sm:m-4" />
    ) : (
      <SettingsRow
        title={<T>Team</T>}
        description={problem}
        control={
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run({ action: "status", seen: true })}
          >
            <ActionLabel pending={pendingAction === "status"}>
              <T>Check again</T>
            </ActionLabel>
          </Button>
        }
      />
    );
  }

  if (result.status !== "team") {
    return (
      <SettingsRow
        title={
          result.status === "no-identity" ? <T>Git needs your name</T> : <T>Team is not ready</T>
        }
        description={
          result.status === "no-identity" ? (
            <>
              {result.message}{" "}
              <T>
                Set it once with <code>git config --global user.name</code> and{" "}
                <code>git config --global user.email</code>.
              </T>
            </>
          ) : (
            (result.message ?? gt`Something went wrong.`)
          )
        }
        control={
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void run({ action: "status", seen: true })}
          >
            <ActionLabel pending={pendingAction === "status"}>
              <T>Check again</T>
            </ActionLabel>
          </Button>
        }
      />
    );
  }

  const repository = result.repository ?? "";
  const branch = result.branch;
  const teammates = result.people.filter((person) => !person.me);
  const recipient = teammates.find((person) => person.id === to);
  const missingRecipient = to !== "everyone" && !recipient;
  const active = result.people.filter((person) => person.presence === "working");
  const working = active.length;
  const files = new Set<string>();
  const overlaps = new Set<string>();
  for (const person of active) {
    for (const file of new Set(person.files)) {
      if (files.has(file)) overlaps.add(file);
      files.add(file);
    }
  }
  const here = result.people.filter((person) => person.presence === "here").length;
  const away = result.people.length - working - here;
  const feedKindLabel = (kind: string): string =>
    kind === "joined"
      ? gt`Joined the team`
      : kind === "stopped"
        ? gt`Stopped working`
        : kind === "done"
          ? gt`Finished a task`
          : kind === "shared"
            ? gt`Shared code`
            : gt`Left a note`;
  const syncOutcome =
    lastSync?.branch === branch && lastSync.repository === repository
      ? lastSync.outcome
      : undefined;
  const sync = typeof syncOutcome === "string" ? undefined : syncOutcome;
  const leftNames = sync === undefined ? "" : sync.left.join(", ");
  const conflictNames = sync === undefined ? "" : sync.files.join(", ");
  const pulled = sync?.pulled ?? 0;
  const pushed = sync?.pushed ?? 0;
  const syncText =
    typeof syncOutcome === "string"
      ? syncOutcome
      : sync === undefined
        ? null
        : sync.kind === "blocked"
          ? sync.message
          : sync.kind === "conflict"
            ? gt`You and a teammate changed the same lines in ${conflictNames}. Nothing was lost and nothing was pushed. Ask your agent to combine them, then Sync again.`
            : [
                pulled === 0 && pushed === 0
                  ? gt`Already in step.`
                  : gt`Brought in ${pulled}, sent ${pushed}.`,
                leftNames === "" ? "" : gt`Left out because they look like secrets: ${leftNames}.`,
              ]
                .filter((part) => part !== "")
                .join(" ");
  const problems = result.problems ?? [];
  const copyInstructions = () => {
    const url = `https://github.com/${repository}`;
    invite.copyToClipboard(
      gt`Open ${{ url }} in ADCode, select Team and choose Join team. You need push access on GitHub.`,
    );
  };
  const copyProblems = () => {
    const text = [
      `Team on GitHub - ${repository}`,
      ...problems.map(
        (item) => `${new Date(item.at).toISOString()} ${item.action} ${item.code}: ${item.message}`,
      ),
    ].join("\n");
    details.copyToClipboard(text);
  };

  return (
    <>
      {result.warning === undefined ? null : (
        <p role="status" className="px-3 pt-3 text-xs text-muted-foreground sm:px-4">
          {result.warning}
        </p>
      )}
      {problem === null ? null : (
        <p role="alert" className="px-3 pt-3 text-sm text-destructive-foreground sm:px-4">
          {problem}
        </p>
      )}
      {result.message !== undefined ? (
        <p role="alert" className="px-3 pt-3 text-sm text-destructive-foreground sm:px-4">
          {result.message}
        </p>
      ) : null}

      <SettingsRow
        title={
          <a
            href={`https://github.com/${repository}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-full items-center gap-1 hover:underline"
          >
            <span className="truncate">{repository}</span>
            <ArrowUpRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
          </a>
        }
        description={
          !result.exists ? (
            <T>Nobody has started a team on this repository yet.</T>
          ) : !result.joined ? (
            <T>This repository has a team. Join it so teammates can see you.</T>
          ) : (
            <>
              {[
                working > 0 ? gt`${working} working` : "",
                here > 0 ? gt`${here} here` : "",
                away > 0 ? gt`${away} away` : "",
              ]
                .filter((part) => part !== "")
                .join(" · ")}
              {readAt === null ? null : (
                <span className="text-muted-foreground/70"> · {agoFromMs(readAt)}</span>
              )}
            </>
          )
        }
        control={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label={gt`Refresh the team`}
              disabled={busy}
              onClick={() => void run({ action: "status", seen: true })}
            >
              {pendingAction === "status" ? <Spinner /> : <RefreshCwIcon />}
            </Button>
            {result.joined ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void run({ action: "leave" })}
              >
                <ActionLabel pending={pendingAction === "leave"}>
                  <T>Leave</T>
                </ActionLabel>
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => void run({ action: "join" })}>
                <ActionLabel pending={pendingAction === "join"}>
                  {result.exists ? <T>Join team</T> : <T>Start team</T>}
                </ActionLabel>
              </Button>
            )}
          </div>
        }
      />

      {result.people.length === 0 ? null : (
        <div className="divide-y divide-border/60 border-t border-border/60">
          {result.people.map((person) => (
            <PersonRow key={person.id} person={person} />
          ))}
        </div>
      )}

      {overlaps.size > 0 ? (
        <div
          role="status"
          className="flex items-start gap-2 border-t border-border/60 px-3 py-2 text-xs sm:px-4"
        >
          <TriangleAlertIcon className="size-4 shrink-0 text-warning" />
          <div className="min-w-0">
            <T>Multiple agents are editing these files.</T>
            <FileChips files={[...overlaps]} />
          </div>
        </div>
      ) : null}
      {result.joined ? (
        <SettingsRow
          className="border-t border-border/60"
          title={<T>Invite your teammates</T>}
          description={<T>Anyone with push access can join. Manage access on GitHub.</T>}
          status={
            copyProblem ? (
              <span role="alert" className="wrap-anywhere text-destructive-foreground">
                {copyProblem}
              </span>
            ) : null
          }
          control={
            <div className={ACTION_COLUMN}>
              <Button size="multiline" variant="outline" onClick={copyInstructions}>
                <span className="grid min-w-0 place-items-center wrap-anywhere" role="status">
                  <span
                    className={cn(
                      "col-start-1 row-start-1 flex min-w-0 items-center gap-2",
                      invite.isCopied && "invisible",
                    )}
                  >
                    <CopyIcon />
                    <span>
                      <T>Copy instructions</T>
                    </span>
                  </span>
                  {invite.isCopied ? (
                    <span className="col-start-1 row-start-1 flex items-center gap-2">
                      <CheckIcon className="text-success" />
                      <span>
                        <T>Copied</T>
                      </span>
                    </span>
                  ) : null}
                </span>
              </Button>
              <Button
                size="multiline"
                variant="outline"
                render={
                  <a
                    href={`https://github.com/${repository}/settings/access`}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <ArrowUpRightIcon />
                <span className="min-w-0 wrap-anywhere">
                  <T>Invite on GitHub</T>
                </span>
              </Button>
            </div>
          }
        />
      ) : null}

      {result.joined ? (
        <SettingsRow
          className="border-t border-border/60"
          title={
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                <T>Sync code</T>
              </span>
              {branch ? (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-normal text-muted-foreground">
                  <GitBranchIcon className="size-3 shrink-0" />
                  <span className="wrap-anywhere">{branch}</span>
                </span>
              ) : null}
            </span>
          }
          description={
            <T>
              Commits your changes, pulls your team’s updates and pushes this branch. Skips files
              that look like secrets.
            </T>
          }
          status={
            syncText === null ? null : (
              <span
                role={sync?.kind === "done" ? "status" : "alert"}
                className={cn(
                  "flex min-w-0 items-start gap-1.5",
                  sync?.kind === "done" ? "text-foreground" : "text-destructive-foreground",
                )}
              >
                {sync?.kind === "done" ? (
                  <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-success" />
                ) : (
                  <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                )}
                <span className="wrap-anywhere">{syncText}</span>
              </span>
            )
          }
          control={
            <div className={ACTION_COLUMN}>
              <Button
                size="multiline"
                variant="outline"
                disabled={busy || !branch || !repository}
                onClick={() => setSyncTarget({ branch, repository })}
              >
                {pendingAction === "sync" ? <Spinner /> : <RefreshCwIcon />}
                <span className="min-w-0 wrap-anywhere">
                  <T>Sync branch</T>
                </span>
              </Button>
            </div>
          }
        />
      ) : null}

      <AlertDialog
        open={syncTarget !== null}
        onOpenChange={(open) => {
          if (!open) setSyncTarget(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {syncTarget
                ? gt`Sync ${{ branch: syncTarget.branch }} in ${{ repository: syncTarget.repository }}?`
                : null}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <T>ADCode will commit local changes, pull updates and push this branch.</T>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              <T>Cancel</T>
            </AlertDialogClose>
            <Button
              disabled={
                busy ||
                !result.joined ||
                syncTarget?.branch !== branch ||
                syncTarget.repository !== repository
              }
              onClick={() => {
                if (!syncTarget) return;
                setSyncTarget(null);
                void run({
                  action: "sync",
                  expectedBranch: syncTarget.branch,
                  expectedRepository: syncTarget.repository,
                });
              }}
            >
              <T>Sync branch</T>
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {result.joined ? (
        <form
          className="grid gap-2 border-t border-border/60 px-3 py-3 sm:px-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim() === "" || missingRecipient || busy) return;
            void run({ action: "note", text: note, ...(to === "everyone" ? {} : { to }) });
          }}
        >
          <Textarea
            value={note}
            readOnly={busy}
            onChange={(event) => setNote(event.target.value)}
            placeholder={gt`Tell the team what you are taking on, or what they should know`}
            aria-label={gt`Note for the team`}
            maxLength={600}
            rows={2}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Select
              disabled={busy}
              value={missingRecipient ? null : to}
              onValueChange={(value) => value !== null && setTo(value)}
            >
              <SelectTrigger
                aria-label={gt`Who the note is for`}
                className="w-auto min-w-40 max-w-full"
                size="xs"
              >
                <SelectValue placeholder={gt`Choose a recipient`}>
                  {to === "everyone" ? gt`Everyone` : recipient?.name}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="everyone">
                  <T>Everyone</T>
                </SelectItem>
                {teammates.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Button
              type="submit"
              size="sm"
              disabled={busy || missingRecipient || note.trim() === ""}
            >
              <ActionLabel pending={pendingAction === "note"}>
                <T>Post note</T>
              </ActionLabel>
            </Button>
          </div>
        </form>
      ) : null}

      {result.feed.length === 0 ? null : (
        <div className="border-t border-border/60">
          <p className="px-3 pt-3 text-xs font-medium text-muted-foreground sm:px-4">
            <T>Activity</T>
          </p>
          <div className="divide-y divide-border/40">
            {result.feed.slice(0, 25).map((item) => (
              <div
                key={`${item.whoId}:${item.at}:${item.kind}`}
                className="flex gap-2.5 px-3 py-2.5 sm:px-4"
              >
                <FeedIcon kind={item.kind} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-medium">{item.who}</span>
                    {item.toName === undefined ? null : (
                      <span className="text-muted-foreground">
                        {" "}
                        <T>to</T> {item.toMe ? gt`you` : item.toName}
                      </span>
                    )}
                    <span className="text-muted-foreground"> · {agoFromMs(item.at)}</span>
                  </p>
                  <p className="text-sm wrap-anywhere text-muted-foreground">
                    {item.text !== "" ? item.text : feedKindLabel(item.kind)}
                  </p>
                  {item.kind === "done" ? <FileChips files={item.files} /> : null}
                  {item.kind === "note" && item.text.trim() !== "" && result.joined ? (
                    <Button
                      size="xs"
                      variant="ghost-muted"
                      onClick={() => {
                        void openThread(scopeProjectRef(environmentId, projectId), {
                          prompt: item.text,
                          ...(worktreePath ? { worktreePath, branch, envMode: "worktree" } : {}),
                        }).catch(() => setProblem(gt`ADCode could not open a new thread.`));
                      }}
                    >
                      <T>Open as draft</T>
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {problems.length === 0 ? null : (
        <div className="border-t border-border/60">
          <Collapsible>
            <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs text-muted-foreground hover:text-foreground sm:px-4">
              <TriangleAlertIcon className="size-3.5 text-warning" />
              <T>
                Recent problems (<Var>{problems.length}</Var>)
              </T>
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <div className="grid gap-1.5 px-3 pb-3 sm:px-4">
                {problems.map((item) => (
                  <p key={`${item.at}:${item.action}`} className="text-xs text-muted-foreground">
                    <span className="text-foreground">{item.action}</span> · {agoFromMs(item.at)}
                    {item.message === "" ? null : <> · {item.message}</>}
                  </p>
                ))}
                <div>
                  <Button size="xs" variant="outline" onClick={copyProblems}>
                    {details.isCopied ? <CheckIcon /> : <CopyIcon />}
                    {details.isCopied ? <T>Copied</T> : <T>Copy details</T>}
                  </Button>
                </div>
              </div>
            </CollapsiblePanel>
          </Collapsible>
        </div>
      )}
    </>
  );
}

/** Settings > Team: pick a project and see the people building it with you. */
export function TeamPage() {
  const gt = useGT();
  const { groups, scope } = useSettingsScope();
  const { shownTarget } = useShownThreadRouteTarget();
  const shell = useQuietThreadShell(shownTarget?.kind === "server" ? shownTarget.threadRef : null);
  const draft = useComposerDraftStore((store) =>
    shownTarget?.kind === "draft" ? store.getDraftSession(shownTarget.draftId) : null,
  );
  const thread = shell ?? draft;
  const choices = groups.flatMap((group) =>
    group.memberProjects.flatMap((member) => {
      const active =
        member.id === thread?.projectId && member.environmentId === thread.environmentId;
      const worktree = active ? thread.worktreePath : null;
      const label = [group.displayName, member.environmentLabel].filter(Boolean).join(" · ");
      const project = {
        key: member.physicalProjectKey,
        label:
          group.memberProjects.length > 1 || worktree
            ? `${label} · ${member.workspaceRoot}`
            : label,
        environmentId: member.environmentId,
        projectId: member.id,
        cwd: member.workspaceRoot,
        worktreePath: null,
        active: active && !worktree,
      };
      return worktree
        ? [
            {
              ...project,
              key: JSON.stringify([project.key, worktree]),
              label: `${label} · ${worktree}`,
              cwd: worktree,
              worktreePath: worktree,
              active: true,
            },
            project,
          ]
        : [project];
    }),
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const scoped =
    scope.kind === "checkout" || (scope.kind === "project" && scope.members.length === 1)
      ? scope.members[0]?.physicalProjectKey
      : null;
  const key = chosen ?? scoped;
  const selected = key
    ? choices.find((choice) => choice.key === key)
    : choices.find(
        (choice) =>
          choice.active &&
          scope.kind !== "unavailable" &&
          (scope.kind === "all" ||
            (scope.kind === "environment"
              ? scope.environmentId === choice.environmentId
              : scope.members.some(
                  (member) =>
                    member.environmentId === choice.environmentId && member.id === choice.projectId,
                ))),
      );

  return (
    <SettingsPageContainer>
      <SettingsSection id="adcode-team" title={gt`Team on GitHub`}>
        <SettingsRow
          title={<T>Build one project together</T>}
          description={
            <T>
              Anyone who can read this repository can see the first line of each request, task
              summaries, file names and notes, including notes to one person.
            </T>
          }
          control={
            choices.length === 0 ? null : (
              <Select
                value={selected?.key ?? null}
                onValueChange={(value) => value !== null && setChosen(value)}
              >
                <SelectTrigger aria-label={gt`Project`} className="w-full max-w-72" size="sm">
                  <SelectValue placeholder={gt`Choose a project`}>{selected?.label}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {choices.map((choice) => (
                    <SelectItem key={choice.key} value={choice.key}>
                      <span className="wrap-anywhere">{choice.label}</span>
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            )
          }
        />
        {choices.length === 0 ? (
          <SettingsRow
            title={<T>No projects yet</T>}
            description={<T>Add a project that is on GitHub, then come back.</T>}
          />
        ) : selected ? (
          <TeamPanel
            key={selected.key}
            environmentId={selected.environmentId}
            projectId={selected.projectId}
            cwd={selected.cwd}
            worktreePath={selected.worktreePath}
          />
        ) : null}
      </SettingsSection>
    </SettingsPageContainer>
  );
}
