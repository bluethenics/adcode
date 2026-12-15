// Computer and browser tool calls per UTC day in `<stateDir>/agent-actions/<day>.json`, which the
// desktop sends as app-usage while Help improve ADCode is on. The service refuses a day for one
// unexpected name, so names come only from fixed lists. Under DO_NOT_TRACK or a managed policy that
// denies telemetry, nothing is counted.
import { PreviewAutomationActInputs } from "@t3tools/contracts";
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
import { COMPUTER_ACT_ACTIONS, COMPUTER_APPS_ACTIONS } from "../computer/schemas.ts";
import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { forkParked } from "../serverActivation.ts";

const COUNTED_TOOL = /^(?:computer|preview|t3_preview)_[a-z_]{1,32}$/;
const ACTIONS: Readonly<Record<string, ReadonlySet<string>>> = {
  computer_act: new Set(COMPUTER_ACT_ACTIONS),
  computer_apps: new Set(COMPUTER_APPS_ACTIONS),
  preview_act: new Set(Object.keys(PreviewAutomationActInputs)),
};
const OUTCOME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
/** The service's app-usage name, report and day limits. */
const NAME = /^event:[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const MAX_NAMES = 400;
const MAX_COUNT = 100_000;
const KEEP_DAYS = 7;
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

export const isCountedTool = (tool: string) => COUNTED_TOOL.test(tool);

/** `event:<tool>[.<action>].<outcome>`, or undefined for a tool that is not counted. */
export const agentActionName = (tool: string, args: unknown, outcome: string) => {
  if (!isCountedTool(tool)) return undefined;
  const actions = ACTIONS[tool];
  const action =
    typeof args === "object" && args !== null && "action" in args ? args.action : undefined;
  const stem =
    actions === undefined
      ? tool
      : `${tool}.${typeof action === "string" && actions.has(action) ? action : "other"}`;
  const name = `event:${stem}.${OUTCOME.test(outcome) ? outcome : "other"}`;
  return NAME.test(name) ? name : `event:${stem}.other`;
};

const dayOf = (at: number) => DateTime.formatIsoDateUtc(DateTime.makeUnsafe(at));

/** The app-usage report the desktop sends for the day. */
const dayFile = (day: string, counts: ReadonlyMap<string, number>) =>
  JSON.stringify({ day, counts: Object.fromEntries(counts) });

const parseCounts = (text: string) => {
  try {
    const counts: unknown = (JSON.parse(text) as { counts?: unknown } | null)?.counts;
    if (typeof counts !== "object" || counts === null) return new Map<string, number>();
    return new Map(
      Object.entries(counts).filter(
        (entry): entry is [string, number] =>
          NAME.test(entry[0]) && Number.isInteger(entry[1]) && entry[1] > 0,
      ),
    );
  } catch {
    return new Map<string, number>();
  }
};

/** Counts nothing without `layer`. */
export const AgentActionCounts = Context.Reference<{
  readonly count: (tool: string, args: unknown, outcome: string) => Effect.Effect<void>;
}>("adcode-studio/telemetry/AgentActionCounts", {
  defaultValue: () => ({ count: () => Effect.void }),
});

export const layer = Layer.effect(
  AgentActionCounts,
  Effect.gen(function* () {
    const policy = yield* Effect.serviceOption(ManagedPolicy.ManagedPolicy);
    if (
      isUsageSharingDisabled(yield* HostProcess.Environment) ||
      Option.exists(policy, (managed) => ManagedPolicy.deniedBy(managed, "telemetry") !== undefined)
    ) {
      return { count: () => Effect.void };
    }
    const config = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = path.join(config.stateDir, "agent-actions");
    const fileOf = (day: string) => path.join(directory, `${day}.json`);
    const days = new Map<string, Map<string, number>>();
    const dirty = new Set<string>();

    const today = dayOf(yield* Clock.currentTimeMillis);
    const oldest = dayOf((yield* Clock.currentTimeMillis) - KEEP_DAYS * 86_400_000);
    for (const entry of yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []))) {
      const day = DAY_FILE.exec(entry)?.[1];
      if (day !== undefined && day < oldest) {
        yield* fs.remove(path.join(directory, entry)).pipe(Effect.ignore);
      }
    }
    // A restart adds to today's counts instead of replacing them.
    const saved = yield* fs.readFileString(fileOf(today)).pipe(Effect.option);
    if (saved._tag === "Some") days.set(today, parseCounts(saved.value));

    const save = (day: string, counts: ReadonlyMap<string, number>) =>
      writeFileStringAtomically({ filePath: fileOf(day), contents: dayFile(day, counts) }).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, path),
        Effect.as(true),
        Effect.catch((cause) =>
          Effect.logWarning("Could not save agent action counts", { cause }).pipe(Effect.as(false)),
        ),
      );

    const flush = Effect.gen(function* () {
      const current = dayOf(yield* Clock.currentTimeMillis);
      // Cleared before the writes, so a call counted while they run marks its day again.
      const pending = Array.from(dirty);
      dirty.clear();
      for (const day of pending) {
        if (!(yield* save(day, days.get(day) ?? new Map<string, number>()))) dirty.add(day);
        else if (day !== current) days.delete(day);
      }
    });

    yield* Effect.addFinalizer(() => flush);
    yield* forkParked(flush.pipe(Effect.repeat(Schedule.spaced("30 seconds"))));

    return {
      // Untraced: it runs inside the tool call's span.
      count: Effect.fnUntraced(function* (tool: string, args: unknown, outcome: string) {
        const name = agentActionName(tool, args, outcome);
        if (name === undefined) return;
        const day = dayOf(yield* Clock.currentTimeMillis);
        const counts = days.get(day) ?? new Map<string, number>();
        days.set(day, counts);
        const current = counts.get(name);
        if (current === undefined && counts.size >= MAX_NAMES) return;
        counts.set(name, Math.min(MAX_COUNT, (current ?? 0) + 1));
        dirty.add(day);
      }),
    };
  }),
);
