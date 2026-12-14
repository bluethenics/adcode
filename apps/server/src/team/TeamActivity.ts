// oxlint-disable effecttsgo/global-date -- The publisher runs outside Effect; its status times are wall-clock times teammates read.
import {
  isDelegatedAppThread,
  type OrchestrationV2DomainEvent,
  type RunId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { increment, teamOperationsTotal } from "../observability/Metrics.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { forkParked } from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import { updateMyTeamFile } from "./TeamHost.ts";
import { TeamPublisher } from "./TeamPublisher.ts";
import { configureTeamLog, recordTeam, type TeamRecord } from "./TeamTelemetry.ts";
import { myChangedFiles } from "./TeamTurnBrief.ts";

/** While a turn runs, its status is written again this often, well inside the stale window. */
const REFRESH_EVERY = Duration.minutes(10);
/** Agent replies kept per run until it ends, for the "finished" line. */
const ANSWERS_LIMIT = 200;

/**
 * Labs > Team on GitHub: turns this person's own turns into the team status teammates see.
 * Only turns a person asked for count (no subagents, delegated tasks or scheduled runs), and
 * only while the Labs switch is on and they joined the folder's team.
 */
export class TeamActivity extends Context.Service<
  TeamActivity,
  {
    readonly start: () => Effect.Effect<void, never, Scope.Scope>;
    readonly handle: (event: OrchestrationV2DomainEvent) => Effect.Effect<void>;
  }
>()("adcode-studio/team/TeamActivity") {}

const make = Effect.gen(function* () {
  const engine = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const projects = yield* ProjectService.ProjectService;
  const settings = yield* ServerSettings.ServerSettingsService;
  const config = yield* ServerConfig.ServerConfig;
  configureTeamLog(config.logsDir);

  const since = yield* DateTime.now;
  const context = yield* Effect.context<never>();
  const runFork = Effect.runForkWith(context);
  const runPromise = Effect.runPromiseWith(context);
  const record = (entry: TeamRecord) => {
    recordTeam(entry);
    runFork(increment(teamOperationsTotal, { operation: entry.op, outcome: entry.outcome }));
  };
  const enabled = settings.getSettings.pipe(
    Effect.map((current) => current.teamEnabled),
    Effect.orElseSucceed(() => false),
  );
  const publisher = new TeamPublisher({
    update: async (...args) =>
      (await runPromise(enabled)) ? updateMyTeamFile(...args) : "skipped",
    changedFiles: myChangedFiles,
    record,
    now: () => Date.now(),
  });
  /** The folder each tracked run works in. */
  const tracked = new Map<RunId, string>();
  const answers = new Map<RunId, string>();

  const handle: TeamActivity["Service"]["handle"] = Effect.fnUntraced(
    function* (event) {
      switch (event.type) {
        case "run.updated": {
          const run = event.payload;
          const root = tracked.get(run.id);
          if (root !== undefined) {
            if (run.completedAt === null) return;
            tracked.delete(run.id);
            const answer = answers.get(run.id) ?? "";
            answers.delete(run.id);
            publisher.ended(root, run.id, run.status === "completed", answer);
            return;
          }
          if (run.startedAt === null || run.completedAt !== null) return;
          if (!DateTime.isGreaterThanOrEqualTo(run.startedAt, since)) return;
          if (!(yield* enabled)) return;
          const thread = yield* projections.getThread(event.threadId);
          if (isDelegatedAppThread(thread) || thread.workflowRun !== undefined) return;
          const messages = yield* projections.getMessagesById(event.threadId, [run.userMessageId]);
          const message = messages.get(run.userMessageId);
          if (
            message === undefined ||
            message.createdBy !== "user" ||
            message.scheduledTaskId !== undefined
          ) {
            return;
          }
          const folder =
            thread.worktreePath ??
            (yield* projects
              .getById(thread.projectId, { includeDeleted: true })
              .pipe(Effect.map((project) => Option.getOrUndefined(project)?.workspaceRoot)));
          if (folder === undefined) return;
          tracked.set(run.id, folder);
          publisher.started(folder, run.id, message.text);
          return;
        }
        case "message.updated": {
          const message = event.payload;
          if (message.role !== "assistant" || message.streaming || message.runId === null) return;
          if (!tracked.has(message.runId) || message.text.trim() === "") return;
          if (answers.size >= ANSWERS_LIMIT && !answers.has(message.runId)) return;
          answers.set(message.runId, message.text);
          return;
        }
        default:
          return;
      }
    },
    (effect, event) =>
      effect.pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("team activity could not read a turn", {
            threadId: event.threadId,
            cause,
          }),
        ),
      ),
  );

  const start: TeamActivity["Service"]["start"] = Effect.fn("TeamActivity.start")(function* () {
    yield* forkParked(
      Stream.runForEach(engine.streamDomainEvents, handle).pipe(
        Effect.catchCause((cause) => Effect.logWarning("team activity stream failed", { cause })),
      ),
    );
    yield* forkParked(
      Effect.sync(() => publisher.refresh()).pipe(
        Effect.repeat(Schedule.spaced(REFRESH_EVERY)),
        Effect.delay(REFRESH_EVERY),
      ),
    );
  });

  return TeamActivity.of({ start, handle });
});

export const layer = Layer.effect(TeamActivity, make);
