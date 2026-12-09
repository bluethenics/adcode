import { OrchestratorMcpFailure } from "@t3tools/contracts";
import { openTransientMemory, renderProjectContext, type NodeMemory } from "@adcode/memory";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ProjectService from "../../../project/ProjectService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { unavailable } from "../../threadAccess.ts";
import { MemoryToolkit } from "./tools.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";

/** "Claude Code" becomes claude-code: the store names agents like it names memories. */
const agentSlug = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "agent";

const invalid = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

/** The memory lives in the project folder, shared by every worktree and every agent. */
export const workspaceOfCaller = Effect.gen(function* () {
  const scope = yield* McpInvocationContext.McpInvocationContext;
  if (scope.thread === undefined) {
    return yield* invalid("Project memory is available to agents running in a thread.");
  }
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const shell = yield* threads
    .getThreadShell(scope.thread.threadId)
    .pipe(Effect.mapError(unavailable));
  if (shell === null) return yield* invalid("The calling thread was not found.");
  const projects = yield* ProjectService.ProjectService;
  const project = yield* projects.getById(shell.projectId).pipe(Effect.mapError(unavailable));
  if (Option.isNone(project)) return yield* invalid("The project was not found.");
  return {
    root: project.value.workspaceRoot,
    agent: agentSlug(scope.client?.label ?? "thread-agent"),
  };
});

/** Opens the store for one call. The markdown is the truth; the index is rebuilt from it. */
const withMemory = <A>(use: (memory: NodeMemory, agent: string) => Promise<A>) =>
  workspaceOfCaller.pipe(
    Effect.flatMap(({ root, agent }) =>
      Effect.tryPromise({
        try: async () => {
          const memory = openTransientMemory(root);
          try {
            await memory.reindex();
            return await use(memory, agent);
          } finally {
            memory.close();
          }
        },
        catch: () => unavailable(),
      }),
    ),
  );

const handlers = {
  adcode_memory_context: McpToolAccess.readsAsCaller(() =>
    withMemory(async (memory) => {
      return { context: renderProjectContext(await memory.store.all()) };
    }),
  ),
  adcode_memory_search: McpToolAccess.readsAsCaller((input) =>
    withMemory(async (memory) => ({
      hits: memory.index.search(input.query, input.kind, input.limit).map((hit) => ({
        name: hit.name,
        type: hit.type,
        description: hit.description,
        snippet: hit.snippet,
      })),
    })),
  ),
  adcode_memory_read: McpToolAccess.readsAsCaller((input) =>
    withMemory(async (memory) => {
      const record = await memory.store.read(input.name);
      return record === null ? null : record;
    }).pipe(
      Effect.flatMap((record) =>
        record === null
          ? Effect.fail(invalid(`No memory named "${input.name}".`))
          : Effect.succeed({
              name: record.name,
              type: record.type,
              description: record.description,
              created: record.created,
              agents: [...record.agents],
              body: record.body,
            }),
      ),
    ),
  ),
  adcode_memory_write: McpToolAccess.actsAsCaller((input) =>
    withMemory(async (memory, agent) =>
      input.type === "session"
        ? memory.store.appendSession(agent, `${input.description}\n\n${input.body}`.trim())
        : memory.store.write({
            name: input.name,
            description: input.description,
            type: input.type,
            body: input.body,
            agent,
          }),
    ).pipe(
      Effect.flatMap((written) =>
        written === null
          ? Effect.fail(
              invalid(
                "Could not write that memory. Names use lowercase letters, digits and hyphens.",
              ),
            )
          : Effect.succeed({ name: written.name, type: written.type }),
      ),
    ),
  ),
} satisfies McpToolAccess.Handlers<typeof MemoryToolkit.tools>;

export const layer = McpToolAccess.toLayer(MemoryToolkit, handlers);
