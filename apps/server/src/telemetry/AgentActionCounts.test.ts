import * as NodeServices from "@effect/platform-node/NodeServices";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";
import * as ServerConfig from "../config.ts";
import * as AgentActionCounts from "./AgentActionCounts.ts";

// services/api/src/appUsage.ts: the service refuses the whole day for one name that fails this.
const APP_USAGE_NAME = /^(?:cmd|page|event|addon):[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;

describe("AgentActionCounts", () => {
  it("names a call from fixed lists, never from what the agent sent", () => {
    const names = [
      AgentActionCounts.agentActionName("computer_act", { action: "click" }, "ok"),
      AgentActionCounts.agentActionName(
        "computer_act",
        { action: "type ~/.ssh" },
        "user_took_over",
      ),
      AgentActionCounts.agentActionName(
        "preview_act",
        { action: "upload" },
        "PreviewAutomationRecordingDesktopUpdateRequiredError",
      ),
      AgentActionCounts.agentActionName("computer_snapshot", {}, "the window said hello"),
      AgentActionCounts.agentActionName("preview_recording_start", {}, "Long".repeat(16)),
    ];
    assert.deepStrictEqual(names, [
      "event:computer_act.click.ok",
      "event:computer_act.other.user_took_over",
      "event:preview_act.upload.PreviewAutomationRecordingDesktopUpdateRequiredError",
      "event:computer_snapshot.other",
      "event:preview_recording_start.other",
    ]);
    for (const name of names) assert.match(name ?? "", APP_USAGE_NAME);
    assert.isUndefined(AgentActionCounts.agentActionName("t3_thread_send", {}, "ok"));
  });

  it.effect(
    "counts into the day's file, a restart adds to it, and DO_NOT_TRACK counts nothing",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.UTC(2026, 11, 13, 12));
        const countTwo = (env: NodeJS.ProcessEnv) =>
          Effect.gen(function* () {
            const counts = yield* AgentActionCounts.AgentActionCounts;
            yield* counts.count("computer_act", { action: "click" }, "ok");
            yield* counts.count("computer_act", { action: "click" }, "no_target");
          }).pipe(
            Effect.provide(AgentActionCounts.layer),
            Effect.provideService(HostProcess.Environment, env),
          );
        yield* countTwo({ DO_NOT_TRACK: "1" });
        yield* countTwo({ ADCODE_TELEMETRY_ENABLED: "false" });
        yield* countTwo({});
        yield* countTwo({});

        const { stateDir } = yield* ServerConfig.ServerConfig;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const saved: unknown = JSON.parse(
          yield* fs.readFileString(path.join(stateDir, "agent-actions", "2026-12-13.json")),
        );
        assert.deepStrictEqual(saved, {
          day: "2026-12-13",
          counts: { "event:computer_act.click.ok": 2, "event:computer_act.click.no_target": 2 },
        });
      }).pipe(
        Effect.provide(
          ServerConfig.layerTest(process.cwd(), { prefix: "t3-agent-actions-test-" }).pipe(
            Layer.provideMerge(NodeServices.layer),
          ),
        ),
      ),
  );
});
