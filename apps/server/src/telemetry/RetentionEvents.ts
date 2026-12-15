// Retention moments only the server sees, as batch files in `<stateDir>/retention-events` that are
// never rewritten, so the desktop reads and deletes them without racing this writer. It sends them
// while Help improve ADCode is on and deletes them unread when it is off. Under DO_NOT_TRACK or a
// policy denying telemetry, nothing is written.
import type { ThreadId } from "@t3tools/contracts";
import type { ProviderAdapterV2Event } from "@t3tools/provider-core/server/ProviderAdapter";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { isUsageSharingDisabled } from "@t3tools/shared/otelEnvironment";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";
import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { forkParked } from "../serverActivation.ts";

export interface RetentionMoment {
  readonly name: "edit_applied" | "cli_failed" | "limit_reached" | "slow_first_answer";
  readonly at: number;
  readonly code?: string;
  readonly ms?: number;
}

/** 2.9's threshold: a first answer slower than this is friction worth naming. */
const SLOW_FIRST_ANSWER_MS = 20_000;
/** The CLI agents 2.9's `cli_failed` codes name; any other driver has no code to send. */
const CLI_OF_DRIVER: ReadonlyMap<string, string> = new Map([
  ["claudeAgent", "claude"],
  ["codex", "codex"],
  ["opencode", "opencode"],
]);
/** Text, thinking or tool work: what 2.9 counted as a turn's first answer. */
const OUTPUT_ITEMS: ReadonlySet<string> = new Set([
  "assistant_message",
  "reasoning",
  "file_change",
  "command_execution",
  "file_search",
  "web_search",
  "dynamic_tool",
  "subagent",
  "todo_list",
  "proposed_plan",
]);
const MAX_OPEN_TURNS = 200;
// A server no desktop drains (`t3` on its own) stops adding files here.
const MAX_FILES = 500;
const KEEP_MS = 7 * 86_400_000;
const BATCH_FILE = /^(\d{13})-\d{1,6}\.json$/;

const batchJson = (batch: readonly RetentionMoment[]) => JSON.stringify(batch);

/**
 * What one provider event means for retention, given when each open root turn started (a number)
 * or that its first answer was already seen (null). Updates `open` in place.
 */
export function retentionOfProviderEvent(
  open: Map<string, number | null>,
  event: ProviderAdapterV2Event,
  threadId: ThreadId,
  now: number,
): RetentionMoment | undefined {
  switch (event.type) {
    case "provider_turn.updated": {
      const turn = event.providerTurn;
      // A subagent's turn belongs to its own thread and is not the answer the person waits for.
      if (event.threadId !== undefined && event.threadId !== threadId) return undefined;
      if (turn.status !== "pending" && turn.status !== "running") open.delete(turn.id);
      else if (turn.status === "running" && turn.startedAt !== null && !open.has(turn.id)) {
        if (open.size >= MAX_OPEN_TURNS) open.delete(open.keys().next().value ?? "");
        open.set(turn.id, DateTime.toEpochMillis(turn.startedAt));
      }
      return undefined;
    }
    case "turn_item.updated": {
      const turnId = event.turnItem.providerTurnId;
      if (turnId === null || !OUTPUT_ITEMS.has(event.turnItem.type)) return undefined;
      const startedAt = open.get(turnId);
      if (startedAt === undefined || startedAt === null) return undefined;
      open.set(turnId, null);
      const ms = now - startedAt;
      return ms > SLOW_FIRST_ANSWER_MS ? { name: "slow_first_answer", at: now, ms } : undefined;
    }
    case "turn.terminal": {
      open.delete(event.providerTurnId);
      // A failure the provider retries by itself is not where the turn ended.
      if (event.status !== "failed" || event.retry !== undefined) return undefined;
      if (event.failure.class === "usage_limit") return { name: "limit_reached", at: now };
      const cli = CLI_OF_DRIVER.get(event.driver);
      return cli === undefined ? undefined : { name: "cli_failed", at: now, code: `${cli}.failed` };
    }
    default:
      return undefined;
  }
}

/** Records nothing without `layer`. */
export const RetentionEvents = Context.Reference<{
  readonly record: (moment: Omit<RetentionMoment, "at">) => Effect.Effect<void>;
  readonly observeProviderEvent: (
    event: ProviderAdapterV2Event,
    threadId: ThreadId,
  ) => Effect.Effect<void>;
}>("adcode-studio/telemetry/RetentionEvents", {
  defaultValue: () => ({ record: () => Effect.void, observeProviderEvent: () => Effect.void }),
});

export const layer = Layer.effect(
  RetentionEvents,
  Effect.gen(function* () {
    const policy = yield* Effect.serviceOption(ManagedPolicy.ManagedPolicy);
    if (
      isUsageSharingDisabled(yield* HostProcess.Environment) ||
      Option.exists(policy, (managed) => ManagedPolicy.deniedBy(managed, "telemetry") !== undefined)
    ) {
      return { record: () => Effect.void, observeProviderEvent: () => Effect.void };
    }
    const config = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = path.join(config.stateDir, "retention-events");
    const open = new Map<string, number | null>();
    let pending: RetentionMoment[] = [];
    let written = 0;

    const listed = yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []));
    const oldest = (yield* Clock.currentTimeMillis) - KEEP_MS;
    let files = 0;
    for (const entry of listed) {
      const stamp = BATCH_FILE.exec(entry)?.[1];
      if (stamp === undefined) continue;
      if (Number(stamp) < oldest) yield* fs.remove(path.join(directory, entry)).pipe(Effect.ignore);
      else files += 1;
    }

    const flush = Effect.gen(function* () {
      if (pending.length === 0) return;
      const batch = pending;
      pending = [];
      if (files >= MAX_FILES) return;
      written += 1;
      const name = `${yield* Clock.currentTimeMillis}-${written}.json`;
      yield* writeFileStringAtomically({
        filePath: path.join(directory, name),
        contents: batchJson(batch),
      }).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, path),
        Effect.tap(() => Effect.sync(() => (files += 1))),
        Effect.catch((cause) => Effect.logWarning("Could not save retention events", { cause })),
      );
    });

    yield* Effect.addFinalizer(() => flush);
    yield* forkParked(flush.pipe(Effect.repeat(Schedule.spaced("30 seconds"))));

    const add = (moment: RetentionMoment) =>
      Effect.sync(() => {
        if (pending.length < 100) pending.push(moment);
      });

    return {
      // Untraced: both run inside an operation that owns the span.
      record: Effect.fnUntraced(function* (moment: Omit<RetentionMoment, "at">) {
        yield* add({ ...moment, at: yield* Clock.currentTimeMillis });
      }),
      observeProviderEvent: Effect.fnUntraced(function* (
        event: ProviderAdapterV2Event,
        threadId: ThreadId,
      ) {
        const moment = retentionOfProviderEvent(
          open,
          event,
          threadId,
          yield* Clock.currentTimeMillis,
        );
        if (moment !== undefined) yield* add(moment);
      }),
    };
  }),
);
