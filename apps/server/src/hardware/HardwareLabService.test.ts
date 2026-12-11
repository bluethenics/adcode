import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { DEFAULT_SERVER_SETTINGS, type ServerSettings } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ServerSettingsModule from "../serverSettings.ts";
import * as HardwareLabService from "./HardwareLabService.ts";

const makeTestLayer = (hardwareLabEnabled: boolean) => {
  const settings: ServerSettings = {
    ...DEFAULT_SERVER_SETTINGS,
    hardwareLabEnabled,
  };
  return HardwareLabService.layer.pipe(
    Layer.provide(
      Layer.mock(ServerSettingsModule.ServerSettingsService)({
        getSettings: Effect.succeed(settings),
      }),
    ),
    Layer.provideMerge(NodeServices.layer),
  );
};

it.effect("refuses operations while Labs 3D Hardware Lab is turned off", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "adcode-hw-disabled-" });
    const service = yield* HardwareLabService.HardwareLabService;
    const error = yield* service.list({ cwd }).pipe(Effect.flip);
    expect(error._tag).toBe("HardwareLabError");
    expect(error.code).toBe("disabled");
  }).pipe(Effect.provide(makeTestLayer(false))),
);

it.effect("creates, patches, verifies, exports, and blocks path traversal when enabled", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "adcode-hw-enabled-" });
    const service = yield* HardwareLabService.HardwareLabService;

    const created = yield* service.createFromTemplate({
      cwd,
      templateId: "iot-weather-station",
      name: "Lab Test Node",
    });
    expect(created.relativePath).toBe("hardware/lab-test-node.adhw.json");
    expect(created.report.passed).toBe(true);

    const listed = yield* service.list({ cwd });
    expect(listed.designs.map((d) => d.relativePath)).toEqual(["hardware/lab-test-node.adhw.json"]);
    expect(listed.templates.length).toBeGreaterThanOrEqual(5);

    const patched = yield* service.patch({
      cwd,
      relativePath: created.relativePath,
      ops: [
        {
          op: "add_parts",
          parts: [
            {
              id: "led_warn",
              type: "led",
              color: "#f59e0b",
              mount: { on: "carrier_pcb", face: "top", offset: [-22, 0, 18] },
            },
          ],
        },
        {
          op: "add_connections",
          connections: [
            {
              id: "c_warn_a",
              from: "esp32.PWM0",
              to: "led_warn.A",
              net: "WARN_LED",
              signal: "pwm",
              voltage: 3.3,
            },
            {
              id: "c_warn_k",
              from: "led_warn.K",
              to: "esp32.GND",
              net: "GND",
              signal: "ground",
              voltage: 0,
            },
          ],
        },
      ],
    });
    expect(patched.design.parts.some((p) => p.id === "led_warn")).toBe(true);
    expect(patched.report.passed).toBe(true);

    const exported = yield* service.exportDesign({
      cwd,
      relativePath: created.relativePath,
      format: "stl",
      writeToRelativePath: "hardware/exports/node.stl",
    });
    expect(exported.writtenPath).toBe("hardware/exports/node.stl");
    expect(exported.content).toContain("facet normal");

    const traversalError = yield* service
      .read({ cwd, relativePath: "../outside.adhw.json" })
      .pipe(Effect.flip);
    expect(traversalError.code).toBe("invalid_path");
  }).pipe(Effect.provide(makeTestLayer(true))),
);
