import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  MessageId,
  NodeId,
  ProviderDriverKind,
  ProviderThreadId,
  ProviderTurnId,
  ThreadId,
  TurnItemId,
  type OrchestrationV2ProviderFailureClass,
} from "@t3tools/contracts";
import type { ProviderAdapterV2Event } from "@t3tools/provider-core/server/ProviderAdapter";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { assert, describe, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";
import * as ServerConfig from "../config.ts";
import * as RetentionEvents from "./RetentionEvents.ts";

const START = Date.UTC(2026, 11, 14, 12);
const threadId = ThreadId.make("thread-retention");
const providerThreadId = ProviderThreadId.make("provider-thread-retention");
const turnId = ProviderTurnId.make("provider-turn-retention");
const driver = ProviderDriverKind.make("claudeAgent");

const turnRunning = (inThread?: ThreadId): ProviderAdapterV2Event => ({
  type: "provider_turn.updated",
  driver,
  ...(inThread === undefined ? {} : { threadId: inThread }),
  providerTurn: {
    id: turnId,
    providerThreadId,
    nodeId: NodeId.make("node-retention"),
    runAttemptId: null,
    nativeTurnRef: null,
    ordinal: 1,
    status: "running",
    startedAt: DateTime.makeUnsafe(START),
    completedAt: null,
  },
});

const answered: ProviderAdapterV2Event = {
  type: "turn_item.updated",
  driver,
  turnItem: {
    id: TurnItemId.make("turn-item-retention"),
    threadId,
    runId: null,
    nodeId: null,
    providerThreadId,
    providerTurnId: turnId,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 1,
    status: "running",
    title: null,
    startedAt: null,
    completedAt: null,
    updatedAt: DateTime.makeUnsafe(START),
    type: "assistant_message",
    messageId: MessageId.make("message-retention"),
    text: "",
    streaming: true,
  },
};

const failed = (
  failureClass: OrchestrationV2ProviderFailureClass,
  retried = false,
): ProviderAdapterV2Event => ({
  type: "turn.terminal",
  driver,
  providerThreadId,
  providerTurnId: turnId,
  runOrdinal: 1,
  failureItemOrdinal: 1,
  status: "failed",
  failure: { class: failureClass, message: "It stopped.", code: null, retryable: null },
  ...(retried ? { retry: { attempt: 1, maxAttempts: 3, retryDelayMs: 1_000 } } : {}),
  threadDisposition: "reusable",
});

describe("RetentionEvents", () => {
  it("names a slow first answer, a usage limit and a CLI failure, never a retry or a subagent", () => {
    const open = new Map<string, number | null>();
    const see = (event: ProviderAdapterV2Event, now = START) =>
      RetentionEvents.retentionOfProviderEvent(open, event, threadId, now);

    see(turnRunning());
    assert.deepStrictEqual(see(answered, START + 25_000), {
      name: "slow_first_answer",
      at: START + 25_000,
      ms: 25_000,
    });
    assert.isUndefined(see(answered, START + 60_000));
    assert.isUndefined(see(failed("usage_limit", true)));
    assert.deepStrictEqual(see(failed("usage_limit")), { name: "limit_reached", at: START });
    assert.deepStrictEqual(see(failed("transport_error")), {
      name: "cli_failed",
      at: START,
      code: "claude.failed",
    });

    see(turnRunning());
    assert.isUndefined(see(answered, START + 5_000));
    see(turnRunning(ThreadId.make("thread-subagent")));
    assert.isUndefined(see(answered, START + 25_000));
  });

  it.effect("leaves a batch file for the desktop, and nothing under DO_NOT_TRACK", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const recordOne = (env: NodeJS.ProcessEnv) =>
        Effect.gen(function* () {
          const retention = yield* RetentionEvents.RetentionEvents;
          yield* retention.record({ name: "edit_applied", code: "automatic" });
        }).pipe(
          Effect.provide(RetentionEvents.layer),
          Effect.provideService(HostProcess.Environment, env),
        );
      const { stateDir } = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = path.join(stateDir, "retention-events");
      const listed = fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []));

      yield* recordOne({ DO_NOT_TRACK: "1" });
      yield* recordOne({ ADCODE_TELEMETRY_ENABLED: "0" });
      assert.deepStrictEqual(yield* listed, []);

      yield* recordOne({});
      assert.deepStrictEqual(yield* listed, [`${START}-1.json`]);
      const saved: unknown = JSON.parse(
        yield* fs.readFileString(path.join(directory, `${START}-1.json`)),
      );
      assert.deepStrictEqual(saved, [{ name: "edit_applied", code: "automatic", at: START }]);
    }).pipe(
      Effect.provide(
        ServerConfig.layerTest(process.cwd(), { prefix: "t3-retention-events-test-" }).pipe(
          Layer.provideMerge(NodeServices.layer),
        ),
      ),
    ),
  );
});
