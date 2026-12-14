import {
  type HostPowerAction,
  HostPowerError,
  type HostPowerPendingAction,
  type HostPowerPendingReason,
  type HostPowerScheduleInput,
  type HostPowerState,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { windowsPowerShellPath } from "@t3tools/shared/windowsSystem";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schedule from "effect/Schedule";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as SynchronizedRef from "effect/SynchronizedRef";
import * as SqlClient from "effect/sql/SqlClient";

import * as OrchestrationEventStore from "../persistence/OrchestrationEventStore.ts";
import { forkParked } from "../serverActivation.ts";
import * as Settings from "../serverSettings.ts";

const DEFAULT_MANUAL_POWER_DELAY_SECONDS = 10;
const DEFAULT_AFTER_AGENTS_POWER_DELAY_SECONDS = 60;

const IDLE_STATE: HostPowerState = { pending: null };

// Standard Win32 SetSuspendState via Windows Forms avoids rundll32's hibernation quirk.
const WINDOWS_SLEEP_SCRIPT =
  "Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)";

interface HostPowerCommandSpec {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
}

export function isHostPowerPlatformSupported(platform: NodeJS.Platform): boolean {
  return platform === "darwin" || platform === "win32" || platform === "linux";
}

export function hostPowerCommand(
  action: HostPowerAction,
  platform: NodeJS.Platform,
  isWsl: boolean,
  env: NodeJS.ProcessEnv,
): HostPowerCommandSpec | undefined {
  if (isWsl) {
    return action === "sleep"
      ? {
          command: "powershell.exe",
          args: ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_SLEEP_SCRIPT],
        }
      : {
          command: "shutdown.exe",
          args: ["/s", "/t", "0"],
        };
  }
  switch (platform) {
    case "win32":
      return action === "sleep"
        ? {
            command: windowsPowerShellPath(env),
            args: ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_SLEEP_SCRIPT],
          }
        : {
            command: "shutdown.exe",
            args: ["/s", "/t", "0"],
          };
    case "darwin":
      return action === "sleep"
        ? { command: "pmset", args: ["sleepnow"] }
        : {
            command: "osascript",
            args: ["-e", 'tell application "System Events" to shut down'],
          };
    case "linux":
      return action === "sleep"
        ? { command: "systemctl", args: ["suspend"] }
        : { command: "systemctl", args: ["poweroff"] };
    default:
      return undefined;
  }
}

export class HostPowerControl extends Context.Service<
  HostPowerControl,
  {
    readonly state: Effect.Effect<HostPowerState>;
    readonly streamChanges: Stream.Stream<HostPowerState>;
    readonly scheduleAction: (
      input: HostPowerScheduleInput,
    ) => Effect.Effect<HostPowerState, HostPowerError>;
    readonly cancelPending: Effect.Effect<HostPowerState>;
  }
>()("adcode-studio/background/HostPowerControl") {}

interface ScheduledSlot {
  readonly token: number;
  readonly pending: HostPowerPendingAction;
  readonly fiber: Fiber.Fiber<void, never>;
}

const backoff = Schedule.exponential("5 seconds").pipe(
  Schedule.modifyDelay(({ duration }) =>
    Effect.succeed(Duration.min(duration, Duration.minutes(10))),
  ),
);

const retryWithBackoff =
  (message: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapCause((cause) => Effect.logWarning(message, { cause })),
      // oxlint-disable-next-line t3code/no-unbounded-retry -- background supervisor: the capped backoff runs until the service's fiber is interrupted
      Effect.retry(backoff),
    );

/** Whether any agent run is active, emitted again whenever a run is created or updated. */
export class ActiveRuns extends Context.Service<
  ActiveRuns,
  { readonly changes: Stream.Stream<boolean> }
>()("adcode-studio/background/HostPowerControl/ActiveRuns") {}

const makeActiveRuns = Effect.gen(function* () {
  const events = yield* OrchestrationEventStore.OrchestrationEventStore;
  const sql = yield* SqlClient.SqlClient;
  const hasActiveRun = sql<{ readonly active: number }>`
    SELECT EXISTS (
      SELECT 1 FROM orchestration_v2_projection_runs
      WHERE status IN ('preparing', 'starting', 'running')
    ) AS active
  `.pipe(
    Effect.map((rows) => rows[0]?.active === 1),
    retryWithBackoff("host-power could not read active runs"),
  );
  const changes = Stream.unwrap(
    events.latestApplicationSequence.pipe(
      retryWithBackoff("host-power could not read the event cursor"),
      Effect.map((afterSequence) =>
        Stream.concat(
          Stream.succeed(undefined),
          events
            .streamApplicationEvents({ afterSequence })
            .pipe(
              Stream.filter(
                (stored) =>
                  "event" in stored &&
                  (stored.event.type === "run.created" || stored.event.type === "run.updated"),
              ),
            ),
        ),
      ),
    ),
  ).pipe(
    Stream.mapEffect(() => hasActiveRun),
    Stream.tapCause((cause) => Effect.logWarning("host-power run event stream failed", { cause })),
    Stream.retry(backoff),
    // The retry never gives up, so only a defect gets past it.
    Stream.orDie,
  );
  return ActiveRuns.of({ changes });
});

const make = Effect.gen(function* () {
  const scope = yield* Scope.Scope;
  const platform = yield* HostProcess.Platform;
  const env = yield* HostProcess.Environment;
  const fileSystem = yield* FileSystem.FileSystem;
  const settings = yield* Settings.ServerSettingsService;
  const activeRuns = yield* ActiveRuns;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const isWsl =
    platform === "linux" &&
    (yield* fileSystem.readFileString("/proc/sys/kernel/osrelease").pipe(
      Effect.map((release) => release.toLowerCase().includes("microsoft")),
      Effect.orElseSucceed(() => false),
    ));

  const stateRef = yield* SubscriptionRef.make<HostPowerState>(IDLE_STATE);
  const slotRef = yield* SynchronizedRef.make<ScheduledSlot | null>(null);
  let nextToken = 0;

  const runPowerCommand = Effect.fn("HostPowerControl.execute")(function* (
    action: HostPowerAction,
  ) {
    const spec = hostPowerCommand(action, platform, isWsl, env);
    if (spec === undefined) {
      return yield* new HostPowerError({ reason: "unsupported", action });
    }
    yield* Effect.logInfo("Executing host power action", { action });
    const exitCode = yield* Effect.scoped(
      Effect.gen(function* () {
        const child = yield* spawner.spawn(
          ChildProcess.make(spec.command, spec.args, {
            detached: false,
            shell: false,
            stdin: "ignore",
            stdout: "ignore",
            stderr: "pipe",
          }),
        );
        const stderrFiber = yield* child.stderr.pipe(
          Stream.decodeText(),
          Stream.mkString,
          Effect.forkScoped,
        );
        const code = yield* child.exitCode;
        if (Number(code) !== 0) {
          const stderr = (yield* Fiber.join(stderrFiber)).trim();
          yield* Effect.logWarning("Host power command exited non-zero", {
            action,
            exitCode: Number(code),
            stderrLength: stderr.length,
          });
        }
        return Number(code);
      }),
    ).pipe(
      Effect.mapError((cause) => new HostPowerError({ reason: "execution-failed", action, cause })),
    );
    if (exitCode !== 0) {
      return yield* new HostPowerError({ reason: "execution-failed", action });
    }
  });

  const cancelSlotIf = Effect.fn("HostPowerControl.cancelSlotIf")(function* (
    predicate: (slot: ScheduledSlot) => boolean,
  ) {
    const cancelled = yield* SynchronizedRef.modifyEffect(slotRef, (current) => {
      if (current === null || !predicate(current)) {
        return Effect.succeed([null, current] as const);
      }
      return SubscriptionRef.set(stateRef, IDLE_STATE).pipe(Effect.as([current, null] as const));
    });
    if (cancelled !== null) {
      yield* Fiber.interrupt(cancelled.fiber);
      yield* Effect.logInfo("Cancelled pending host power action", {
        action: cancelled.pending.action,
        reason: cancelled.pending.reason,
      });
    }
    return yield* SubscriptionRef.get(stateRef);
  });

  const scheduleInternal = Effect.fn("HostPowerControl.scheduleInternal")(function* (input: {
    readonly action: HostPowerAction;
    readonly reason: HostPowerPendingReason;
    readonly delaySeconds: number;
  }) {
    const currentSettings = yield* settings.getSettings.pipe(
      Effect.mapError(
        (cause) => new HostPowerError({ reason: "disabled", action: input.action, cause }),
      ),
    );
    if (!currentSettings.hostPowerControlEnabled) {
      return yield* new HostPowerError({ reason: "disabled", action: input.action });
    }
    if (hostPowerCommand(input.action, platform, isWsl, env) === undefined) {
      return yield* new HostPowerError({ reason: "unsupported", action: input.action });
    }

    const nowMs = yield* Clock.currentTimeMillis;
    const delayMs = input.delaySeconds * 1_000;
    const pending: HostPowerPendingAction = {
      action: input.action,
      reason: input.reason,
      scheduledAt: DateTime.formatIso(DateTime.makeUnsafe(nowMs)),
      executeAt: DateTime.formatIso(DateTime.makeUnsafe(nowMs + delayMs)),
    };
    const nextState: HostPowerState = { pending };

    const previous = yield* SynchronizedRef.modifyEffect(slotRef, (current) =>
      Effect.gen(function* () {
        const token = ++nextToken;
        const countdown = Effect.gen(function* () {
          if (delayMs > 0) {
            yield* Effect.sleep(Duration.millis(delayMs));
          } else {
            yield* Effect.yieldNow;
          }
          const claimed = yield* SynchronizedRef.modifyEffect(slotRef, (slot) => {
            if (slot === null || slot.token !== token) {
              return Effect.succeed([false, slot] as const);
            }
            return SubscriptionRef.set(stateRef, IDLE_STATE).pipe(Effect.as([true, null] as const));
          });
          if (!claimed) return;

          // Re-check Labs opt-in right before executing in case it was turned off mid-countdown.
          const latestSettings = yield* settings.getSettings.pipe(Effect.orElseSucceed(() => null));
          if (latestSettings === null || !latestSettings.hostPowerControlEnabled) {
            return;
          }
          if (input.reason === "after-agents-finish") {
            // Reset to "none" before sleeping/shutting down so waking up will not loop.
            yield* settings
              .updateSettings({ hostPowerAfterAgentsFinish: "none" })
              .pipe(
                Effect.catchCause((cause) =>
                  Effect.logWarning("Failed to reset hostPowerAfterAgentsFinish", { cause }),
                ),
              );
          }
          yield* runPowerCommand(input.action).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("Scheduled host power action failed", {
                action: input.action,
                cause,
              }),
            ),
          );
        });
        const fiber = yield* Effect.forkIn(countdown, scope);
        yield* SubscriptionRef.set(stateRef, nextState);
        return [current, { token, pending, fiber }] as const;
      }),
    );

    if (previous !== null) {
      yield* Fiber.interrupt(previous.fiber);
    }

    yield* Effect.logInfo("Scheduled host power action", {
      action: input.action,
      reason: input.reason,
      delaySeconds: input.delaySeconds,
    });
    return nextState;
  });

  const scheduleAction: HostPowerControl["Service"]["scheduleAction"] = Effect.fn(
    "HostPowerControl.scheduleAction",
  )(function* (input) {
    return yield* scheduleInternal({
      action: input.action,
      reason: "manual",
      delaySeconds: input.delaySeconds ?? DEFAULT_MANUAL_POWER_DELAY_SECONDS,
    });
  });

  const cancelPending: HostPowerControl["Service"]["cancelPending"] = cancelSlotIf(() => true);

  // Watch active agent runs and settings for `hostPowerAfterAgentsFinish`.
  const activeStream = activeRuns.changes.pipe(Stream.changes);

  const settingsStream = Stream.unwrap(
    Effect.gen(function* () {
      const changes = yield* settings.subscribeChanges;
      const current = yield* settings.getSettings.pipe(
        Effect.map((value) => ({
          enabled: value.hostPowerControlEnabled,
          afterFinish: value.hostPowerAfterAgentsFinish,
        })),
        Effect.orElseSucceed(() => ({
          enabled: false,
          afterFinish: "none" as const,
        })),
      );
      return Stream.concat(
        Stream.succeed(current),
        Stream.map(changes, (value) => ({
          enabled: value.hostPowerControlEnabled,
          afterFinish: value.hostPowerAfterAgentsFinish,
        })),
      );
    }),
  ).pipe(
    Stream.changesWith(
      (left, right) => left.enabled === right.enabled && left.afterFinish === right.afterFinish,
    ),
  );

  let previousBusy = false;
  yield* forkParked(
    Stream.zipLatestWith(settingsStream, activeStream, (s, busy) => ({ ...s, busy })).pipe(
      Stream.runForEach(
        Effect.fnUntraced(function* (entry) {
          const wasBusy = previousBusy;
          previousBusy = entry.busy;

          if (!entry.enabled) {
            yield* cancelSlotIf(() => true);
            return;
          }
          if (entry.afterFinish === "none" || entry.busy) {
            yield* cancelSlotIf((slot) => slot.pending.reason === "after-agents-finish");
            return;
          }
          if (wasBusy && !entry.busy) {
            yield* scheduleInternal({
              action: entry.afterFinish,
              reason: "after-agents-finish",
              delaySeconds: DEFAULT_AFTER_AGENTS_POWER_DELAY_SECONDS,
            }).pipe(
              Effect.catchCause((cause) =>
                Effect.logWarning("Failed to schedule after-agents power action", { cause }),
              ),
            );
          }
        }),
      ),
      Effect.catchCause((cause) => Effect.logWarning("host-power watcher stopped", { cause })),
    ),
  );

  return HostPowerControl.of({
    state: SubscriptionRef.get(stateRef),
    streamChanges: SubscriptionRef.changes(stateRef),
    scheduleAction,
    cancelPending,
  });
});

/** HostPowerControl over a supplied run-activity signal; `layer` reads it from the event store. */
export const layerWithActiveRuns = Layer.effect(HostPowerControl, make);

export const layer = layerWithActiveRuns.pipe(
  Layer.provide(Layer.effect(ActiveRuns, makeActiveRuns)),
);
