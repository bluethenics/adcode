import type {
  EnvironmentId,
  ProjectTeamFeedItem,
  ProjectTeamPerson,
  ProjectTeamResult,
} from "@t3tools/contracts";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { Link } from "@tanstack/react-router";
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
import { useEffect, useRef, useState } from "react";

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
        <span
          key={file}
          className="max-w-56 truncate rounded-sm border border-border/60 px-1.5 py-px font-mono text-2xs text-muted-foreground"
        >
          {file}
        </span>
      ))}
      {more > 0 ? <span className="px-1 py-px text-2xs text-muted-foreground">+{more}</span> : null}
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

/** One project's team: who is here, what their agents are doing, and what they finished. */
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
  const [readAt, setReadAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [to, setTo] = useState<string>("everyone");
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const busyRef = useRef(false);

  const call = async (
    action: Action,
    extra?: { readonly text?: string; readonly to?: string; readonly seen?: boolean },
  ) => {
    const outcome = await runAtomCommand(appAtomRegistry, projectEnvironment.team, {
      environmentId,
      input: { cwd, action, ...extra },
    });
    return outcome._tag === "Success" ? outcome.value : null;
  };

  const run = async (action: Action, extra?: { readonly text: string; readonly to?: string }) => {
    busyRef.current = true;
    setBusy(true);
    setProblem(null);
    const next = await call(action, action === "status" ? { seen: true } : extra);
    busyRef.current = false;
    setBusy(false);
    if (next === null) {
      setProblem(unreachable);
      return;
    }
    setResult(next);
    setReadAt(Date.now());
    if (action === "note" && next.status === "team") setNote("");
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Reads the team from GitHub through the server while Team is on screen, and again whenever it comes back into view; the team lives on GitHub, not in an atom.
  useEffect(() => {
    let live = true;
    const read = () => {
      if (busyRef.current || document.visibilityState !== "visible") return;
      void runAtomCommand(appAtomRegistry, projectEnvironment.team, {
        environmentId,
        input: { cwd, action: "status", seen: true },
      }).then((outcome) => {
        if (!live) return;
        if (outcome._tag !== "Success") setProblem(unreachable);
        else {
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
  }, [environmentId, cwd, unreachable]);

  if (result === null) {
    return problem === null ? (
      <Skeleton className="m-3 h-24 sm:m-4" />
    ) : (
      <SettingsRow title={<T>Team</T>} description={problem} />
    );
  }

  if (result.status === "off") {
    return (
      <SettingsRow
        title={<T>Team on GitHub is off on this computer</T>}
        description={<T>It is a Labs feature. Turn it on in Labs, then come back.</T>}
        control={
          <Button size="sm" variant="outline" render={<Link to="/settings/labs" />}>
            <T>Open Labs</T>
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
          <Button variant="outline" disabled={busy} onClick={() => void run("status")}>
            <T>Check again</T>
          </Button>
        }
      />
    );
  }

  const repository = result.repository ?? "";
  const teammates = result.people.filter((person) => !person.me);
  const working = result.people.filter((person) => person.presence === "working").length;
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
  const problems = result.problems ?? [];
  const copyProblems = () => {
    const text = [
      `Team on GitHub - ${repository}`,
      ...problems.map(
        (item) => `${new Date(item.at).toISOString()} ${item.action} ${item.code}: ${item.message}`,
      ),
    ].join("\n");
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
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
            className="inline-flex items-center gap-1 hover:underline"
          >
            {repository}
            <ArrowUpRightIcon className="size-3.5 text-muted-foreground" />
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
              onClick={() => void run("status")}
            >
              <RefreshCwIcon className={cn(busy && "animate-spin")} />
            </Button>
            {result.joined ? (
              <Button variant="outline" disabled={busy} onClick={() => void run("leave")}>
                <T>Leave</T>
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => void run("join")}>
                {result.exists ? <T>Join team</T> : <T>Start team</T>}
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

      {result.joined && teammates.length === 0 ? (
        <SettingsRow
          className="border-t border-border/60"
          title={<T>Invite your teammates</T>}
          description={
            <T>
              Anyone who can push to the repository can join. Add them as collaborators on GitHub;
              they open this project in ADCode, turn on Labs › Team on GitHub and press Join team.
            </T>
          }
          control={
            <Button
              size="sm"
              variant="outline"
              render={
                <a
                  href={`https://github.com/${repository}/settings/access`}
                  target="_blank"
                  rel="noreferrer"
                />
              }
            >
              <T>Invite on GitHub</T>
            </Button>
          }
        />
      ) : null}

      {result.joined ? (
        <SettingsRow
          className="border-t border-border/60"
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
      ) : null}

      {result.joined ? (
        <form
          className="grid gap-2 border-t border-border/60 px-3 py-3 sm:px-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim() === "") return;
            void run("note", { text: note, ...(to === "everyone" ? {} : { to }) });
          }}
        >
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={gt`Tell the team what you are taking on, or what they should know`}
            aria-label={gt`Note for the team`}
            maxLength={600}
            rows={2}
          />
          <div className="flex items-center justify-between gap-2">
            <Select value={to} onValueChange={(value) => value !== null && setTo(value)}>
              <SelectTrigger
                aria-label={gt`Who the note is for`}
                className="w-auto min-w-40"
                size="xs"
              >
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
            <Button type="submit" size="sm" disabled={busy || note.trim() === ""}>
              <T>Post note</T>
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
                  <p className="text-sm text-muted-foreground">
                    {item.text !== "" ? item.text : feedKindLabel(item.kind)}
                  </p>
                  {item.kind === "done" ? <FileChips files={item.files} /> : null}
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
                    {copied ? <CheckIcon /> : <CopyIcon />}
                    {copied ? <T>Copied</T> : <T>Copy details</T>}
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
              See who is here and what each person's agent is working on, right now. Everything
              lives on an adcode-team branch of the GitHub repository; your checkout is never
              touched.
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
