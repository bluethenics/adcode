// oxlint-disable effecttsgo/node-builtin-import -- Each test builds real temporary repositories and runs real git.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import {
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type OrchestrationV2ThreadShell,
  type Project as ProjectRecord,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Project from "../../../project/ProjectService.ts";
import { teamAction } from "../../../team/TeamHost.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import * as TeamHandlers from "./handlers.ts";
import { TeamToolkit } from "./tools.ts";

const projectId = ProjectId.make("project:team");
const threadId = ThreadId.make("thread:team");
const GITHUB_URL = "https://github.com/ada/engine.git";

const sh = (cwd: string, ...args: string[]): string =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

const harness = (workspaceRoot: string, team = true) => {
  const shell = {
    id: threadId,
    projectId,
    deletedAt: null,
    archivedAt: null,
    activeRunId: "run:team",
    pendingBackgroundTasks: [],
    providerInstanceId: ProviderInstanceId.make("claudeAgent"),
    runtimeMode: "full-access",
    interactionMode: "default",
    modelSelection: { instanceId: ProviderInstanceId.make("claudeAgent"), model: "claude-opus" },
  } as unknown as OrchestrationV2ThreadShell;
  return Layer.mergeAll(
    Layer.succeed(McpInvocationContext.McpInvocationContext, {
      environmentId: EnvironmentId.make("environment"),
      requestNamespace: "team:session",
      team,
      thread: {
        threadId,
        providerSessionId: "provider-session",
        providerInstanceId: ProviderInstanceId.make("claudeAgent"),
      },
      client: { sessionId: "session-1", label: "Claude Code", access: "full-access" },
      issuedAt: 0,
      capabilities: new Set(["orchestration" as const]),
    }),
    Layer.mock(ThreadManagement.ThreadManagementService)({
      getThreadShell: () => Effect.succeed(shell),
    }),
    Layer.mock(Project.ProjectService)({
      getById: (id) =>
        Effect.succeed(
          id === projectId
            ? Option.some({ id, workspaceRoot } as unknown as ProjectRecord)
            : Option.none(),
        ),
    }),
  );
};

const callTool = Effect.fn("teamTest.call")(function* (
  dependencies: ReturnType<typeof harness>,
  name: "adcode_team_status" | "adcode_team_note",
  input: Record<string, unknown>,
) {
  const toolkit = yield* TeamToolkit.pipe(
    Effect.provide(
      McpToolAccess.HandlersLayer.layer(TeamHandlers.layer).pipe(Layer.provide(dependencies)),
    ),
  );
  const results = yield* toolkit
    .handle(name, input as never)
    .pipe(Stream.unwrap, Stream.runCollect, Effect.provide(dependencies));
  return results.at(-1)?.result as unknown;
});

const withTeamRepos = <A, E, R>(
  use: (computers: { ana: string; bo: string }) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const base = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-teamtool-"));
      const bare = NodePath.join(base, "github.git");
      sh(base, "init", "--quiet", "--bare", "--initial-branch=main", bare);
      const seed = NodePath.join(base, "seed");
      sh(base, "clone", "--quiet", bare, seed);
      sh(seed, "config", "user.name", "Seed");
      sh(seed, "config", "user.email", "seed@example.com");
      NodeFS.writeFileSync(NodePath.join(seed, "app.ts"), "export const app = 1;\n");
      sh(seed, "add", "app.ts");
      sh(seed, "commit", "--quiet", "-m", "first");
      sh(seed, "push", "--quiet", "origin", "HEAD:main");
      const computer = (name: string) => {
        const root = NodePath.join(base, name);
        sh(base, "clone", "--quiet", bare, root);
        sh(root, "config", "user.name", name);
        sh(root, "config", "user.email", `${name}@example.com`);
        sh(root, "remote", "set-url", "origin", GITHUB_URL);
        sh(root, "config", `url.${bare.replaceAll("\\", "/")}.insteadOf`, GITHUB_URL);
        return root;
      };
      return { base, ana: computer("ana"), bo: computer("bo") };
    }),
    ({ ana, bo }) => use({ ana, bo }),
    ({ base }) => Effect.promise(() => NodeFSP.rm(base, { recursive: true, force: true })),
  );

it.effect("an agent on a team reads its teammates and leaves a note they can read", () =>
  withTeamRepos(({ ana, bo }) =>
    Effect.gen(function* () {
      const agent = harness(ana);

      const before = (yield* callTool(agent, "adcode_team_status", {})) as { team: string };
      expect(before.team).toContain("not joined");

      yield* Effect.promise(() => teamAction({ cwd: bo, action: "join" }));
      yield* Effect.promise(() => teamAction({ cwd: ana, action: "join" }));

      const brief = (yield* callTool(agent, "adcode_team_status", {})) as { team: string };
      expect(brief.team).toContain("bo");
      expect(brief.team).toContain("you work for ana");

      const posted = yield* callTool(agent, "adcode_team_note", { text: "Taking the login page." });
      expect(posted).toEqual({ posted: true });

      const seenByBo = yield* Effect.promise(() => teamAction({ cwd: bo, action: "status" }));
      expect(seenByBo.feed.map((item) => item.text)).toContain("Taking the login page.");
    }),
  ),
);

it.effect("a note from someone who has not joined is refused, not dropped", () =>
  withTeamRepos(({ ana }) =>
    Effect.gen(function* () {
      const result = yield* callTool(harness(ana), "adcode_team_note", { text: "hello" });
      expect(result).toMatchObject({ code: "invalid_request" });
      expect(JSON.stringify(result)).toContain("Join the team");
    }),
  ),
);

it.effect("the team tools refuse while Labs > Team on GitHub is off", () =>
  withTeamRepos(({ ana }) =>
    Effect.gen(function* () {
      const result = yield* callTool(harness(ana, false), "adcode_team_status", {});
      expect(JSON.stringify(result)).toContain("Settings > Labs");
    }),
  ),
);
