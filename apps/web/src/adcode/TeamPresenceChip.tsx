import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectTeamResult } from "@t3tools/contracts";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { useNavigate } from "@tanstack/react-router";
import { T, Var } from "gt-react";
import { ChevronRightIcon, UsersIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useSidebarMobile } from "~/components/ui/sidebar";
import { useActiveProjectTarget } from "~/hooks/useActiveProjectTarget";
import { cn } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { serverEnvironment } from "~/state/server";

/** The chip reads the team at most this often, and only while the window is visible. */
const REFRESH_MS = 60_000;

function useTeam(environmentId: EnvironmentId, cwd: string) {
  const on = useAtomValue(serverEnvironment.settingsValueAtom(environmentId))?.teamEnabled === true;
  const allowed = useAtomValue(projectEnvironment.team.permissionAtom(environmentId));
  const [result, setResult] = useState<ProjectTeamResult | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Polls the team on GitHub through the server while the window is visible; the team lives on GitHub, not in an atom.
  useEffect(() => {
    if (!on || !allowed) return;
    let live = true;
    let pending = false;
    const read = () => {
      if (pending || document.visibilityState !== "visible") return;
      pending = true;
      void runAtomCommand(appAtomRegistry, projectEnvironment.team, {
        environmentId,
        input: { cwd, action: "status" },
      }).then((outcome) => {
        pending = false;
        if (live) setResult(outcome._tag === "Success" ? outcome.value : null);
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
  }, [on, allowed, environmentId, cwd]);

  return on && allowed ? result : null;
}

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
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const result = useTeam(environmentId, cwd);

  const others =
    result?.status === "team" && result.joined && !result.warning
      ? result.people.filter((person) => !person.me)
      : [];
  const working = others.filter((person) => person.presence === "working");
  const here = others.filter((person) => person.presence === "here");
  const first = working[0];

  return (
    <button
      type="button"
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        void navigate({ to: "/settings/team" });
      }}
      className={cn(
        "group flex h-9 w-full items-center gap-2.5 rounded-lg border border-border/70 bg-card/50 px-2.5 text-left outline-none",
        "transition-[background-color,border-color] duration-150 hover:border-border hover:bg-accent/60 motion-reduce:transition-none",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      )}
    >
      <span aria-hidden className="flex -space-x-1.5">
        {others.length === 0 ? <UsersIcon className="size-4 text-muted-foreground" /> : null}
        {others.slice(0, 3).map((person) => (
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
      <span className="text-xs font-medium">
        <T>Team</T>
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
        ) : others.length > 0 ? (
          <T>Team is away</T>
        ) : null}
      </span>
      <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
    </button>
  );
}
