// oxlint-disable effecttsgo/node-builtin-import -- Each test keeps its memory in a real temporary folder.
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
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import * as MemoryHandlers from "./handlers.ts";
import { MemoryToolkit } from "./tools.ts";

const projectId = ProjectId.make("project:memory");
const threadId = ThreadId.make("thread:memory");

const harness = (workspaceRoot: string, withThread: boolean) => {
  const shell = {
    id: threadId,
    projectId,
    deletedAt: null,
    archivedAt: null,
    activeRunId: "run:memory",
    pendingBackgroundTasks: [],
    providerInstanceId: ProviderInstanceId.make("claudeAgent"),
    runtimeMode: "full-access",
    interactionMode: "default",
    modelSelection: { instanceId: ProviderInstanceId.make("claudeAgent"), model: "claude-opus" },
  } as unknown as OrchestrationV2ThreadShell;
  return Layer.mergeAll(
    Layer.succeed(McpInvocationContext.McpInvocationContext, {
      environmentId: EnvironmentId.make("environment"),
      requestNamespace: "memory:session",
      thread: withThread
        ? {
            threadId,
            providerSessionId: "provider-session",
            providerInstanceId: ProviderInstanceId.make("claudeAgent"),
          }
        : undefined,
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

const callTool = Effect.fn("memoryTest.call")(function* (
  dependencies: ReturnType<typeof harness>,
  name:
    | "adcode_memory_context"
    | "adcode_memory_search"
    | "adcode_memory_read"
    | "adcode_memory_write",
  input: Record<string, unknown>,
) {
  const toolkit = yield* MemoryToolkit.pipe(
    Effect.provide(
      McpToolAccess.HandlersLayer.layer(MemoryHandlers.layer).pipe(Layer.provide(dependencies)),
    ),
  );
  const results = yield* toolkit
    .handle(name, input as never)
    .pipe(Stream.unwrap, Stream.runCollect, Effect.provide(dependencies));
  return results.at(-1)?.result as unknown;
});

const withFolder = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.promise(() => NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "adcode-memory-"))),
    use,
    (folder) => Effect.promise(() => NodeFSP.rm(folder, { recursive: true, force: true })),
  );

it.effect("an agent records a decision and the next agent finds it", () =>
  withFolder((folder) =>
    Effect.gen(function* () {
      const dependencies = harness(folder, true);
      const written = yield* callTool(dependencies, "adcode_memory_write", {
        name: "chose-sqlite",
        description: "Use SQLite, not Postgres",
        type: "decision",
        body: "One file, no server to run. See [[local-first]].",
      });
      expect(written).toEqual({ name: "chose-sqlite", type: "decision" });

      const context = (yield* callTool(dependencies, "adcode_memory_context", {})) as {
        context: string;
      };
      expect(context.context).toContain("chose-sqlite");

      const found = (yield* callTool(dependencies, "adcode_memory_search", {
        query: "postgres",
      })) as {
        hits: { name: string }[];
      };
      expect(found.hits.map((hit) => hit.name)).toEqual(["chose-sqlite"]);

      const read = (yield* callTool(dependencies, "adcode_memory_read", {
        name: "chose-sqlite",
      })) as {
        agents: string[];
        body: string;
      };
      expect(read.agents).toEqual(["claude-code"]);
      expect(read.body).toContain("no server to run");

      // The markdown is where the user and git can see it.
      const onDisk = yield* Effect.promise(() =>
        NodeFSP.readFile(
          NodePath.join(folder, ".adcode", "memory", "decisions", "chose-sqlite.md"),
          "utf8",
        ),
      );
      expect(onDisk).toContain("Use SQLite, not Postgres");
    }),
  ),
);

it.effect("a session note logs what an agent did", () =>
  withFolder((folder) =>
    Effect.gen(function* () {
      const dependencies = harness(folder, true);
      const logged = yield* callTool(dependencies, "adcode_memory_write", {
        name: "ignored",
        description: "Fixed the flaky test",
        type: "session",
        body: "It raced the clock.",
      });
      expect(logged).toMatchObject({ type: "session" });
      const context = (yield* callTool(dependencies, "adcode_memory_context", {})) as {
        context: string;
      };
      expect(context.context).toContain("Recent sessions");
      expect(context.context).toContain("claude-code");
    }),
  ),
);

it.effect("a bad name is refused and a missing memory says so", () =>
  withFolder((folder) =>
    Effect.gen(function* () {
      const dependencies = harness(folder, true);
      const bad = yield* callTool(dependencies, "adcode_memory_write", {
        name: "../escape",
        description: "x",
        type: "decision",
        body: "x",
      });
      expect(bad).toMatchObject({ code: "invalid_request" });
      const missing = yield* callTool(dependencies, "adcode_memory_read", { name: "nope" });
      expect(missing).toMatchObject({ code: "invalid_request" });
    }),
  ),
);

it.effect("a caller outside any thread is turned away", () =>
  withFolder((folder) =>
    Effect.gen(function* () {
      const refused = yield* callTool(harness(folder, false), "adcode_memory_context", {});
      expect(refused).toMatchObject({ code: expect.any(String) });
    }),
  ),
);

it.effect("reading an empty project leaves nothing in it", () =>
  withFolder((folder) =>
    Effect.gen(function* () {
      const dependencies = harness(folder, true);
      const context = (yield* callTool(dependencies, "adcode_memory_context", {})) as {
        context: string;
      };
      expect(context.context).toContain("No memories");
      yield* callTool(dependencies, "adcode_memory_search", { query: "anything" });
      const entries = yield* Effect.promise(() => NodeFSP.readdir(folder));
      expect(entries).toEqual([]);
    }),
  ),
);

it.effect("a write leaves markdown only, with no search index to commit", () =>
  withFolder((folder) =>
    Effect.gen(function* () {
      const dependencies = harness(folder, true);
      yield* callTool(dependencies, "adcode_memory_write", {
        name: "use-pnpm",
        description: "Use pnpm",
        type: "convention",
        body: "Not npm.",
      });
      const files = yield* Effect.promise(() =>
        NodeFSP.readdir(NodePath.join(folder, ".adcode", "memory"), { recursive: true }),
      );
      expect(files.some((file) => file.endsWith(".sqlite"))).toBe(false);
      expect(files.map((file) => file.replaceAll("\\", "/"))).toContain("conventions/use-pnpm.md");
    }),
  ),
);
