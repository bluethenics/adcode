import type { EnvironmentId, ProjectTeamResult } from "@t3tools/contracts";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { T, useGT } from "gt-react";
import { RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Textarea } from "~/components/ui/textarea";
import { cn } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { useSettingsProjectGroups } from "../components/settings/useSettingsProjectGroups";
import {
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "../components/settings/settingsLayout";
import { agoFromMs } from "./relativeTime";

type Action = "status" | "join" | "leave" | "note" | "sync";

/** One project's team: who is here, what they are doing, and a note to leave for them. */
function TeamPanel({
  environmentId,
  cwd,
}: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}) {
  const gt = useGT();
  const unreachable = gt`The team could not be reached.`;
  const [result, setResult] = useState<ProjectTeamResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [to, setTo] = useState<string>("everyone");
  const [problem, setProblem] = useState<string | null>(null);

  const call = async (action: Action, extra?: { readonly text: string; readonly to?: string }) => {
    const outcome = await runAtomCommand(appAtomRegistry, projectEnvironment.team, {
      environmentId,
      input: { cwd, action, ...extra },
    });
    return outcome._tag === "Success" ? outcome.value : null;
  };

  const run = async (action: Action, extra?: { readonly text: string; readonly to?: string }) => {
    setBusy(true);
    setProblem(null);
    const next = await call(action, extra);
    setBusy(false);
    if (next === null) {
      setProblem(unreachable);
      return;
    }
    setResult(next);
    if (action === "note" && next.status === "team") setNote("");
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Reads the team from GitHub through the server when the panel opens for a project; the team lives there, not in an atom.
  useEffect(() => {
    let live = true;
    void runAtomCommand(appAtomRegistry, projectEnvironment.team, {
      environmentId,
      input: { cwd, action: "status" },
    }).then((outcome) => {
      if (!live) return;
      if (outcome._tag === "Success") setResult(outcome.value);
      else setProblem(unreachable);
    });
    return () => {
      live = false;
    };
  }, [environmentId, cwd, unreachable]);

  if (result === null) {
    return problem === null ? (
      <Skeleton className="m-3 h-24 sm:m-4" />
    ) : (
      <SettingsRow title={<T>Team</T>} description={problem} />
    );
  }

  if (result.status !== "team") {
    return (
      <SettingsRow
        title={
          result.status === "no-identity" ? <T>Git needs your name</T> : <T>Team is not ready</T>
        }
        description={result.message ?? gt`Something went wrong.`}
        control={
          <Button variant="outline" disabled={busy} onClick={() => void run("status")}>
            <T>Check again</T>
          </Button>
        }
      />
    );
  }

  const teammates = result.people.filter((person) => !person.me);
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
  const sync = result.sync;
  const leftNames = sync === undefined ? "" : sync.left.join(", ");
  const conflictNames = sync === undefined ? "" : sync.files.join(", ");
  const pulled = sync?.pulled ?? 0;
  const pushed = sync?.pushed ?? 0;
  const syncText =
    sync === undefined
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
  const presenceLabel = (presence: "working" | "here" | "away"): string =>
    presence === "working" ? gt`Working` : presence === "here" ? gt`Here` : gt`Away`;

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
      {result.status === "team" && result.message !== undefined ? (
        <p role="alert" className="px-3 pt-3 text-sm text-destructive-foreground sm:px-4">
          {result.message}
        </p>
      ) : null}

      <SettingsRow
        title={result.repository ?? ""}
        description={
          !result.exists ? (
            <T>Nobody has started a team on this repository yet.</T>
          ) : result.joined ? (
            <T>You are on this team. Teammates see your name and the notes you leave.</T>
          ) : (
            <T>This repository has a team. Join it so teammates can see you.</T>
          )
        }
        control={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label={gt`Refresh the team`}
              disabled={busy}
              onClick={() => void run("status")}
            >
              <RefreshCwIcon className={cn(busy && "animate-spin")} />
            </Button>
            {result.joined ? (
              <Button variant="outline" disabled={busy} onClick={() => void run("leave")}>
                <T>Leave team</T>
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => void run("join")}>
                {result.exists ? <T>Join team</T> : <T>Start team</T>}
              </Button>
            )}
          </div>
        }
      />

      <SettingsRow
        title={<T>Sync code</T>}
        description={
          <>
            <T>
              Commits your changes (files that look like secrets are left out), brings in what
              teammates pushed, and pushes your branch. It never forces anything.
            </T>
            {syncText === null ? null : (
              <span role="status" className="mt-1 block text-foreground">
                {syncText}
              </span>
            )}
          </>
        }
        control={
          <Button variant="outline" disabled={busy} onClick={() => void run("sync")}>
            <T>Sync</T>
          </Button>
        }
      />

      {result.people.length === 0 ? null : (
        <div className="divide-y divide-border/60 border-t border-border/60">
          {result.people.map((person) => (
            <div key={person.id} className="flex items-baseline gap-3 px-3 py-2.5 sm:px-4">
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 translate-y-px rounded-full",
                  person.presence === "working"
                    ? "bg-primary"
                    : person.presence === "here"
                      ? "bg-success"
                      : "bg-muted-foreground/40",
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {person.name}
                  {person.me ? <T> (you)</T> : null}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {person.doing !== ""
                    ? person.doing
                    : person.last !== ""
                      ? person.last
                      : presenceLabel(person.presence)}
                  {person.files.length > 0 ? ` · ${person.files.slice(0, 3).join(", ")}` : ""}
                </p>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">
                {presenceLabel(person.presence)}, {agoFromMs(person.at)}
              </span>
            </div>
          ))}
        </div>
      )}

      {result.joined ? (
        <form
          className="grid gap-2 border-t border-border/60 px-3 py-3 sm:px-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim() === "") return;
            void run("note", { text: note, ...(to === "everyone" ? {} : { to }) });
          }}
        >
          <p className="text-sm font-medium">
            <T>Leave a note</T>
          </p>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={gt`What are you working on, or what should teammates know?`}
            aria-label={gt`Note for the team`}
            maxLength={600}
            rows={2}
          />
          <div className="flex items-center justify-between gap-2">
            <Select value={to} onValueChange={(value) => value !== null && setTo(value)}>
              <SelectTrigger aria-label={gt`Who the note is for`} className="min-w-40" size="xs">
                <SelectValue>
                  {to === "everyone"
                    ? gt`Everyone`
                    : (teammates.find((person) => person.id === to)?.name ?? gt`Everyone`)}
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
            <Button type="submit" disabled={busy || note.trim() === ""}>
              <T>Post note</T>
            </Button>
          </div>
        </form>
      ) : null}

      {result.feed.length === 0 ? null : (
        <div className="divide-y divide-border/60 border-t border-border/60">
          {result.feed.slice(0, 20).map((item) => (
            <div key={`${item.whoId}:${item.at}:${item.kind}`} className="px-3 py-2.5 sm:px-4">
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
              <p className="text-sm text-muted-foreground">
                {item.text !== "" ? item.text : feedKindLabel(item.kind)}
              </p>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Settings > Team: pick a project and see the people building it with you. */
export function TeamPage() {
  const gt = useGT();
  const groups = useSettingsProjectGroups();
  const choices = groups.flatMap((group) => {
    const member = group.memberProjects[0];
    return member === undefined
      ? []
      : [
          {
            key: group.projectKey,
            label: group.displayName,
            environmentId: member.environmentId,
            cwd: member.workspaceRoot,
          },
        ];
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const selected = choices.find((choice) => choice.key === chosen) ?? choices[0] ?? null;

  return (
    <SettingsPageContainer>
      <SettingsSection title={gt`Team on GitHub`}>
        <SettingsRow
          title={<T>Build one project together</T>}
          description={
            <T>
              The team is whoever can push to the repository. Status lives on an adcode-team branch
              of the repository itself, so nothing else is needed. Your checkout is never touched.
            </T>
          }
          control={
            selected === null ? null : (
              <Select
                value={selected.key}
                onValueChange={(value) => value !== null && setChosen(value)}
              >
                <SelectTrigger aria-label={gt`Project`} className="min-w-48" size="xs">
                  <SelectValue>{selected.label}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {choices.map((choice) => (
                    <SelectItem key={choice.key} value={choice.key}>
                      {choice.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            )
          }
        />
        {selected === null ? (
          <SettingsRow
            title={<T>No projects yet</T>}
            description={<T>Add a project that is on GitHub, then come back.</T>}
          />
        ) : (
          <TeamPanel
            key={`${selected.environmentId}:${selected.cwd}`}
            environmentId={selected.environmentId}
            cwd={selected.cwd}
          />
        )}
      </SettingsSection>
    </SettingsPageContainer>
  );
}
