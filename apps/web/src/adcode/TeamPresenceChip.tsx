import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectTeamResult } from "@t3tools/contracts";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, Var } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useActiveProjectTarget } from "~/hooks/useActiveProjectTarget";
import { cn } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { serverEnvironment } from "~/state/server";

/** The chip reads the team at most this often, and only while the window is visible. */
const REFRESH_MS = 60_000;

function useTeam(environmentId: EnvironmentId, cwd: string) {
  const on = useAtomValue(serverEnvironment.settingsValueAtom(environmentId))?.teamEnabled === true;
  const [result, setResult] = useState<ProjectTeamResult | null>(null);
  const [readFor, setReadFor] = useState<string | null>(null);
  const key = on ? `${environmentId}:${cwd}` : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Polls the team on GitHub through the server while the window is visible; the team lives on GitHub, not in an atom.
  useEffect(() => {
    if (key === null) return;
    let live = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      void runAtomCommand(appAtomRegistry, projectEnvironment.team, {
        environmentId,
        input: { cwd, action: "status" },
      }).then((outcome) => {
        if (!live || outcome._tag !== "Success") return;
        setResult(outcome.value);
        setReadFor(key);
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
  }, [key, environmentId, cwd]);

  return readFor === key ? result : null;
}

/**
 * The active project's teammates at a glance: who is working and who is here, one click from
 * Team. Shown only with Labs → Team on GitHub on and after joining the project's team.
 */
export function TeamPresenceChip() {
  const target = useActiveProjectTarget();
  if (target === null) return null;
  return (
    <TeamPresenceFor
      key={`${target.environmentId}:${target.cwd}`}
      environmentId={target.environmentId}
      cwd={target.cwd}
    />
  );
}

function TeamPresenceFor({
  environmentId,
  cwd,
}: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const result = useTeam(environmentId, cwd);

  if (result === null || result.status !== "team" || !result.joined) return null;
  const others = result.people.filter((person) => !person.me);
  if (others.length === 0) return null;
  const working = others.filter((person) => person.presence === "working");
  const here = others.filter((person) => person.presence === "here");
  const shown = [...working, ...here, ...others].filter(
    (person, index, all) => all.findIndex((one) => one.id === person.id) === index,
  );
  const first = working[0];

  return (
    <button
      type="button"
      aria-label={
        first === undefined
          ? gt`Team`
          : first.doing === ""
            ? gt`${first.name} is working`
            : gt`${first.name} is working on “${first.doing}”`
      }
      onClick={() => void navigate({ to: "/settings/team" })}
      className={cn(
        "group flex h-9 w-full items-center gap-2.5 rounded-lg border border-border/70 bg-card/50 px-2.5 text-left outline-none",
        "transition-[background-color,border-color] duration-150 hover:border-border hover:bg-accent/60",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      )}
    >
      <span className="flex -space-x-1.5">
        {shown.slice(0, 3).map((person) => (
          <span
            key={person.id}
            className={cn(
              "inline-flex size-5 items-center justify-center rounded-full border text-3xs font-medium ring-2 ring-background",
              person.presence === "working"
                ? "border-primary/60 bg-primary/15 text-foreground"
                : person.presence === "here"
                  ? "border-success/60 bg-muted text-foreground"
                  : "border-border bg-muted text-muted-foreground",
            )}
          >
            {person.name.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground group-hover:text-foreground">
        {working.length === 1 && first !== undefined ? (
          <T>
            <Var>{first.name}</Var> is working
          </T>
        ) : working.length > 0 ? (
          <T>
            <Var>{working.length}</Var> working
          </T>
        ) : here.length > 0 ? (
          <T>
            <Var>{here.length}</Var> here
          </T>
        ) : (
          <T>Team is away</T>
        )}
      </span>
      <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
    </button>
  );
}
