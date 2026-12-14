import { describe, expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import * as ToolFailures from "../mcp/ToolFailures.ts";
import * as ComputerUse from "./ComputerUse.ts";
import { fakeHelper } from "./fakeHelper.testkit.ts";
import { HelperConnection, HelperSupervisor } from "./WindowsComputerHelper.ts";

const LEASE_MS = 60_000;

const start = (mode = "") =>
  Effect.gen(function* () {
    const helper = fakeHelper(mode);
    yield* Effect.addFinalizer(() => Effect.sync(helper.cleanup));
    const computer = yield* ComputerUse.make({
      launch: helper.launch,
      protection: { protectedPids: [4242], protectedPaths: [] },
      leaseMs: LEASE_MS,
    }).pipe(Effect.provideService(HostProcess.Platform, "win32"));
    return { computer, helper };
  });

describe("ComputerUse", () => {
  it.effect("reads the window in front with this thread's refs and protects ADCode", () =>
    Effect.gen(function* () {
      const { computer, helper } = yield* start();
      const snapshot = yield* computer.snapshot("thread-1", {});
      expect(snapshot.tree).toContain("[ref=e1]");
      expect(snapshot.window?.app).toBe("Notepad");
      expect(snapshot.windows.map((window) => window.id)).toEqual([1, 2]);
      const requests = helper.requests();
      const configure = requests.find((request) => request.op === "configure");
      expect(configure?.args.protectedPids).toEqual([4242, configure?.pid]);
      expect(requests.find((request) => request.op === "tree")?.args).toEqual({ key: "thread-1" });
    }),
  );

  it.effect("lists the windows instead of reading ADCode when it is in front", () =>
    Effect.gen(function* () {
      const { computer } = yield* start("adcode-front");
      const snapshot = yield* computer.snapshot("thread-1", {});
      expect(snapshot.tree).toBeUndefined();
      expect(snapshot.note).toContain("ADCode is in front");
      expect(snapshot.windows).toHaveLength(2);
    }),
  );

  it.effect("clicks where the screenshot showed, at screen scale", () =>
    Effect.gen(function* () {
      const { computer, helper } = yield* start();
      const missing = yield* computer
        .act("thread-1", { action: "click", x: 10, y: 10 })
        .pipe(Effect.flip);
      expect(missing.code).toBe("no_screenshot");

      const shot = yield* computer.screenshot("thread-1", {});
      expect(shot.screenshot).toMatchObject({ mimeType: "image/jpeg", width: 1280, height: 720 });
      yield* computer.act("thread-1", { action: "click", x: 640, y: 360 });
      const act = helper.requests().find((request) => request.op === "act");
      expect(act?.args).toMatchObject({ key: "thread-1", action: "click", x: 960, y: 540 });

      const outside = yield* computer
        .act("thread-1", { action: "click", x: 2_000, y: 10 })
        .pipe(Effect.flip);
      expect(outside.code).toBe("bad_request");
    }),
  );

  it.effect("keeps the desktop for one thread and drops the banner when its hold lapses", () =>
    Effect.gen(function* () {
      const { computer, helper } = yield* start();
      yield* computer.act("thread-1", { action: "key", keys: "ctrl+s" });
      const busy = yield* computer
        .act("thread-2", { action: "key", keys: "ctrl+s" })
        .pipe(Effect.flip);
      expect(busy.code).toBe("desktop_in_use");

      yield* TestClock.adjust(LEASE_MS);
      yield* computer.act("thread-2", { action: "key", keys: "ctrl+s" });
      const banner = helper
        .requests()
        .filter((request) => request.op === "indicator")
        .map((request) => request.args.visible);
      expect(banner).toEqual([true, false, true]);
    }),
  );

  it.effect("counts a code the helper made up as a helper error", () =>
    Effect.gen(function* () {
      const { computer } = yield* start("made-up-code");
      const error = yield* computer
        .act("thread-1", { action: "key", keys: "enter" })
        .pipe(Effect.flip);
      expect(error.code).toBe("helper_error");
      expect(error.message).toBe("Something new.");
      expect(ToolFailures.declaredFailureCode(error)).toBe("helper_error");
    }),
  );
});

describe("HelperSupervisor", () => {
  it("replaces a hung helper, and the new one lets go of held keys first", async () => {
    const helper = fakeHelper("hang-act");
    const supervisor = new HelperSupervisor({
      launch: helper.launch,
      protection: { protectedPids: [], protectedPaths: [] },
      idleMs: 60_000,
      startTimeoutMs: 10_000,
    });
    try {
      await expect(supervisor.call("act", {}, 300)).rejects.toMatchObject({ code: "timeout" });
      await expect(supervisor.call("windows", {}, 5_000)).resolves.toMatchObject({ ok: true });
      const requests = helper.requests();
      const replacement = requests.at(-1)?.pid;
      expect(requests[0]?.pid).not.toBe(replacement);
      expect(
        requests.filter((request) => request.pid === replacement).map((request) => request.op),
      ).toEqual(["configure", "release", "windows"]);
    } finally {
      supervisor.shutdown();
      helper.cleanup();
    }
  });

  it("explains a helper that exits before it starts", async () => {
    const helper = fakeHelper("no-hello");
    try {
      await expect(HelperConnection.start(await helper.launch(), 10_000)).rejects.toMatchObject({
        code: "helper_unavailable",
        detail: expect.stringContaining("Constrained Language Mode"),
        diagnostics: expect.stringContaining("language mode"),
      });
    } finally {
      helper.cleanup();
    }
  });
});
