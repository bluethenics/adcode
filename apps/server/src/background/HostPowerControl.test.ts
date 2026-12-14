import { describe, expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import * as OrchestrationEventStore from "../persistence/OrchestrationEventStore.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as HostPowerControl from "./HostPowerControl.ts";

interface SpawnRecord {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
}

function makeHarness(options?: {
  readonly platform?: NodeJS.Platform;
  readonly enabled?: boolean;
  readonly afterFinish?: "none" | "sleep" | "shutdown";
  readonly initialActive?: boolean;
}) {
  return Effect.gen(function* () {
    const spawned: SpawnRecord[] = [];
    let activeRun = options?.initialActive ?? false;
    const runEvents = yield* Queue.unbounded<unknown>();

    const layerSpawner = Layer.succeed(
      ChildProcessSpawner.ChildProcessSpawner,
      ChildProcessSpawner.make((command) =>
        Effect.sync(() => {
          if (command._tag === "StandardCommand") {
            spawned.push({ command: command.command, args: command.args });
          }
          return {
            pid: ChildProcessSpawner.ProcessId(42),
            exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(0)),
            isRunning: Effect.succeed(false),
            kill: () => Effect.void,
            stdin: Stream.empty as never,
            stdout: Stream.empty,
            stderr: Stream.empty,
            all: Stream.empty,
            getInputFd: () => Stream.empty as never,
            getOutputFd: () => Stream.empty,
          } as unknown as ChildProcessSpawner.ChildProcessHandle;
        }),
      ),
    );

    const layerSql = Layer.succeed(
      SqlClient.SqlClient,
      ((() => Effect.sync(() => [{ active: activeRun ? 1 : 0 }])) as unknown) as SqlClient.SqlClient,
    );

    const layerEvents = Layer.mock(OrchestrationEventStore.OrchestrationEventStore)({
      latestApplicationSequence: Effect.succeed(0),
      streamApplicationEvents: () => Stream.fromQueue(runEvents) as never,
    });

    const layerFs = Layer.mock(FileSystem.FileSystem)({
      readFileString: () => Effect.succeed("6.8.0-generic"),
    });

    const layerSettings = ServerSettings.layerTest({
      hostPowerControlEnabled: options?.enabled ?? false,
      hostPowerAfterAgentsFinish: options?.afterFinish ?? "none",
    });

    const layerHost = Layer.mergeAll(
      Layer.succeed(HostProcess.Platform, options?.platform ?? "win32"),
      Layer.succeed(HostProcess.Environment, {}),
    );

    const layer = HostPowerControl.layer.pipe(
      Layer.provideMerge(layerSettings),
      Layer.provide(
        Layer.mergeAll(layerSpawner, layerSql, layerEvents, layerFs, layerHost),
      ),
    );

    return {
      layer,
      spawned,
      setActive: (next: boolean) =>
        Effect.sync(() => {
          activeRun = next;
        }).pipe(
          Effect.andThen(
            Queue.offer(runEvents, {
              sequence: 1,
              event: { type: "run.updated" },
            }),
          ),
        ),
    };
  });
}

describe("HostPowerControl.hostPowerCommand", () => {
  it("resolves OS-specific sleep and shutdown commands across platforms", () => {
    const winSleep = HostPowerControl.hostPowerCommand("sleep", "win32", false, {});
    expect(winSleep?.args.join(" ")).toContain("SetSuspendState");
    expect(HostPowerControl.hostPowerCommand("shutdown", "win32", false, {})).toEqual({
      command: "shutdown.exe",
      args: ["/s", "/t", "0"],
    });

    expect(HostPowerControl.hostPowerCommand("sleep", "darwin", false, {})).toEqual({
      command: "pmset",
      args: ["sleepnow"],
    });
    expect(HostPowerControl.hostPowerCommand("shutdown", "darwin", false, {})?.command).toBe(
      "osascript",
    );

    expect(HostPowerControl.hostPowerCommand("sleep", "linux", false, {})).toEqual({
      command: "systemctl",
      args: ["suspend"],
    });
    expect(HostPowerControl.hostPowerCommand("shutdown", "linux", false, {})).toEqual({
      command: "systemctl",
      args: ["poweroff"],
    });
    expect(HostPowerControl.hostPowerCommand("sleep", "linux", true, {})?.command).toBe(
      "powershell.exe",
    );
    expect(HostPowerControl.hostPowerCommand("sleep", "freebsd", false, {})).toBeUndefined();
  });
});

describe("HostPowerControl", () => {
  it.effect("rejects power actions while Labs hostPowerControlEnabled is off", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ enabled: false });
      yield* Effect.gen(function* () {
        const control = yield* HostPowerControl.HostPowerControl;
        const error = yield* control.scheduleAction({ action: "sleep" }).pipe(Effect.flip);
        expect(error._tag).toBe("HostPowerError");
        expect(error.reason).toBe("disabled");
      }).pipe(Effect.provide(harness.layer));
      expect(harness.spawned).toHaveLength(0);
    }),
  );

  it.effect("cancels a pending countdown without running the OS power command", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ enabled: true, platform: "linux" });
      yield* Effect.gen(function* () {
        const control = yield* HostPowerControl.HostPowerControl;
        const scheduled = yield* control.scheduleAction({ action: "sleep", delaySeconds: 10 });
        expect(scheduled.pending?.action).toBe("sleep");
        expect(scheduled.pending?.reason).toBe("manual");

        yield* TestClock.adjust("5 seconds");
        const cancelled = yield* control.cancelPending;
        expect(cancelled.pending).toBeNull();

        yield* TestClock.adjust("30 seconds");
        expect(harness.spawned).toHaveLength(0);
      }).pipe(Effect.provide(harness.layer));
    }),
  );

  it.effect("runs the OS power command once the countdown completes", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ enabled: true, platform: "darwin" });
      yield* Effect.gen(function* () {
        const control = yield* HostPowerControl.HostPowerControl;
        yield* control.scheduleAction({ action: "sleep", delaySeconds: 10 });
        yield* TestClock.adjust("10 seconds");
        const state = yield* control.state;
        expect(state.pending).toBeNull();
        expect(harness.spawned).toEqual([{ command: "pmset", args: ["sleepnow"] }]);
      }).pipe(Effect.provide(harness.layer));
    }),
  );

  it.effect(
    "schedules after-agents-finish on active->idle, cancels if another run starts, and resets after executing",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeHarness({
          enabled: true,
          afterFinish: "shutdown",
          initialActive: true,
          platform: "linux",
        });
        yield* Effect.gen(function* () {
          const control = yield* HostPowerControl.HostPowerControl;
          const settings = yield* ServerSettings.ServerSettingsService;
          const waitForPending = (expected: "shutdown" | null) =>
            control.streamChanges.pipe(
              Stream.filter((state) => (state.pending?.action ?? null) === expected),
              Stream.runHead,
            );

          // Agents finish -> 60s countdown starts.
          yield* harness.setActive(false);
          yield* waitForPending("shutdown");
          const scheduled = yield* control.state;
          expect(scheduled.pending?.action).toBe("shutdown");
          expect(scheduled.pending?.reason).toBe("after-agents-finish");

          // A new run starts mid-countdown -> automatically cancels.
          yield* TestClock.adjust("20 seconds");
          yield* harness.setActive(true);
          yield* waitForPending(null);
          expect((yield* control.state).pending).toBeNull();
          yield* TestClock.adjust("60 seconds");
          expect(harness.spawned).toHaveLength(0);

          // Agents finish again -> countdown completes, setting resets to "none", command executes.
          yield* harness.setActive(false);
          yield* waitForPending("shutdown");
          yield* TestClock.adjust("60 seconds");
          yield* waitForPending(null);
          expect(harness.spawned).toEqual([{ command: "systemctl", args: ["poweroff"] }]);
          expect((yield* settings.getSettings).hostPowerAfterAgentsFinish).toBe("none");
        }).pipe(Effect.provide(harness.layer));
      }),
  );
});
