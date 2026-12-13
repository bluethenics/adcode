import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import {
  ComputerUseError,
  type ComputerActInput,
  type ComputerActResult,
  type ComputerAppsInput,
  type ComputerAppsResult,
  type ComputerScreenshotInput,
  type ComputerScreenshotResult,
  type ComputerSnapshotInput,
  type ComputerSnapshotResult,
  type ComputerUseFailureCode,
  type ComputerWindowSummary,
  toFailureCode,
} from "./schemas.ts";
import {
  type HelperLaunch,
  HelperProcessError,
  type HelperReply,
  HelperSupervisor,
  type Protection,
  windowsHelperLaunch,
} from "./WindowsComputerHelper.ts";

/** Computer use drives the Windows desktop through a helper; other hosts have no driver yet. */
export const isSupportedPlatform = (platform: NodeJS.Platform) => platform === "win32";

/** One thread drives the desktop at a time; its hold lapses this long after its last action. */
const LEASE_MS = 60_000;
const IDLE_SHUTDOWN_MS = 10 * 60_000;
const START_TIMEOUT_MS = 30_000;
const MAX_WAIT_MS = 10_000;
const MAX_VIEWS = 64;
const MAX_TITLE = 120;
const INDICATOR_TEXT = "ADCode is using this computer · use your mouse or keyboard to take over";

const TIMEOUTS = {
  indicator: 5_000,
  windows: 10_000,
  describe: 10_000,
  tree: 25_000,
  screenshot: 15_000,
  act: 60_000,
  focus: 10_000,
  close: 10_000,
  launch: 35_000,
  apps: 15_000,
} as const;

/** Codes that are part of normal work, such as the user moving the mouse; the rest are warnings. */
const EXPECTED_CODES: ReadonlySet<ComputerUseFailureCode> = new Set([
  "user_active",
  "user_took_over",
  "stale_ref",
  "desktop_in_use",
  "own_window",
  "bad_request",
  "element_disabled",
  "element_readonly",
  "element_not_found",
  "window_not_found",
  "no_screenshot",
  "app_not_found",
]);

/** ADCode's own windows: the desktop app's main process owns them and its executable starts it. */
export const adcodeProtection = (
  env: NodeJS.ProcessEnv,
  runtime: { readonly pid: number; readonly ppid: number; readonly execPath: string },
): Protection => {
  const desktop = env.ELECTRON_RUN_AS_NODE === "1";
  return {
    protectedPids: desktop && runtime.ppid > 0 ? [runtime.pid, runtime.ppid] : [runtime.pid],
    protectedPaths: desktop ? [runtime.execPath] : [],
  };
};

/** Where a screenshot's pixels sit on the screen, so x and y in that image can be clicked. */
interface View {
  readonly x: number;
  readonly y: number;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly width: number;
  readonly height: number;
}

type Fields = Readonly<Record<string, unknown>>;
const asFields = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {};

const cut = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

export const summarizeWindow = (value: unknown): ComputerWindowSummary | undefined => {
  const window = asFields(value);
  if (typeof window.id !== "number") return undefined;
  return {
    id: window.id,
    app: cut(typeof window.app === "string" ? window.app : "", MAX_TITLE),
    title: cut(typeof window.title === "string" ? window.title : "", MAX_TITLE),
    ...(window.foreground === true ? { foreground: true } : {}),
    ...(window.minimized === true ? { minimized: true } : {}),
    ...(window.elevated === true ? { elevated: true } : {}),
    ...(window.adcode === true ? { adcode: true } : {}),
  };
};

const refused = (reply: Extract<HelperReply, { ok: false }>) =>
  new ComputerUseError({
    code: toFailureCode(reply.code),
    detail: reply.message.length > 0 ? reply.message : "The computer could not do that.",
  });

const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

const isHelperProcessError = Schema.is(HelperProcessError);

const logged = <A, R>(
  operation: string,
  effect: Effect.Effect<A, ComputerUseError, R>,
): Effect.Effect<A, ComputerUseError, R> =>
  effect.pipe(
    Effect.tapError((error) =>
      EXPECTED_CODES.has(error.code)
        ? Effect.logDebug("computer use refused", { operation, code: error.code })
        : Effect.logWarning("computer use failed", { operation, code: error.code }),
    ),
  );

export class ComputerUse extends Context.Service<
  ComputerUse,
  {
    readonly snapshot: (
      threadId: string,
      input: ComputerSnapshotInput,
    ) => Effect.Effect<ComputerSnapshotResult, ComputerUseError>;
    readonly screenshot: (
      threadId: string,
      input: ComputerScreenshotInput,
    ) => Effect.Effect<ComputerScreenshotResult, ComputerUseError>;
    readonly act: (
      threadId: string,
      input: ComputerActInput,
    ) => Effect.Effect<ComputerActResult, ComputerUseError>;
    readonly apps: (
      threadId: string,
      input: ComputerAppsInput,
    ) => Effect.Effect<ComputerAppsResult, ComputerUseError>;
  }
>()("adcode-studio/computer/ComputerUse") {}

export const make = Effect.fn("ComputerUse.make")(function* (options: {
  readonly launch: () => Promise<HelperLaunch>;
  readonly protection: Protection;
  readonly leaseMs?: number;
  readonly idleMs?: number;
}) {
  const leaseMs = options.leaseMs ?? LEASE_MS;
  const platform = yield* HostProcess.Platform;
  const supervisor = new HelperSupervisor({
    launch: options.launch,
    protection: options.protection,
    idleMs: options.idleMs ?? IDLE_SHUTDOWN_MS,
    startTimeoutMs: START_TIMEOUT_MS,
  });
  yield* Effect.addFinalizer(() => Effect.sync(() => supervisor.shutdown()));
  const scope = yield* Effect.scope;

  const views = new Map<string, View>();
  let lease: { readonly threadId: string; readonly until: number } | undefined;
  let hideIndicator: Fiber.Fiber<void> | undefined;

  const call = (op: keyof typeof TIMEOUTS, args: Fields = {}) =>
    Effect.tryPromise({
      try: () => supervisor.call(op, args, TIMEOUTS[op]),
      catch: (cause) =>
        isHelperProcessError(cause)
          ? cause
          : new HelperProcessError({
              code: "helper_error",
              detail: "The computer-use helper failed. Try again.",
              diagnostics: String(cause),
            }),
    }).pipe(
      Effect.tapError((error) =>
        error.diagnostics === undefined
          ? Effect.void
          : Effect.logWarning("computer use helper stopped", {
              operation: op,
              code: error.code,
              diagnostics: error.diagnostics.slice(-2_000),
            }),
      ),
      Effect.mapError((error) => new ComputerUseError({ code: error.code, detail: error.detail })),
      Effect.flatMap((reply) =>
        reply.ok ? Effect.succeed(asFields(reply.result)) : Effect.fail(refused(reply)),
      ),
    );

  const requireSupported = isSupportedPlatform(platform)
    ? Effect.void
    : Effect.fail(
        new ComputerUseError({
          code: "unsupported_platform",
          detail: `Computer use works on Windows for now, and this ADCode server runs on ${platform}.`,
        }),
      );

  /** The banner goes once the hold lapses; each action pushes that back. */
  const scheduleHide = Effect.fnUntraced(function* () {
    if (hideIndicator !== undefined) yield* Fiber.interrupt(hideIndicator);
    hideIndicator = yield* Effect.sleep(Duration.millis(leaseMs)).pipe(
      Effect.andThen(
        Effect.suspend(() => {
          hideIndicator = undefined;
          lease = undefined;
          if (!supervisor.indicatorShown) return Effect.void;
          supervisor.indicatorShown = false;
          return call("indicator", { visible: false }).pipe(Effect.ignore);
        }),
      ),
      Effect.forkIn(scope),
    );
  });

  /** Actions need the desktop to themselves: another thread's recent hold refuses them. */
  const takeDesktop = Effect.fnUntraced(function* (threadId: string) {
    const at = yield* Clock.currentTimeMillis;
    if (lease !== undefined && lease.threadId !== threadId && lease.until > at) {
      return yield* new ComputerUseError({
        code: "desktop_in_use",
        detail:
          "Another ADCode thread is using the computer right now. Wait a minute and try again, or tell the user.",
      });
    }
    lease = { threadId, until: at + leaseMs };
    yield* scheduleHide();
    if (!supervisor.indicatorShown) {
      supervisor.indicatorShown = true;
      // The banner is a courtesy; an action never fails because it could not show.
      yield* call("indicator", { visible: true, text: base64(INDICATOR_TEXT) }).pipe(Effect.ignore);
    }
  });

  const remember = (threadId: string, view: View) => {
    views.delete(threadId);
    views.set(threadId, view);
    if (views.size > MAX_VIEWS) views.delete(views.keys().next().value!);
  };

  const toScreen = (threadId: string, x: number, y: number) => {
    const view = views.get(threadId);
    if (view === undefined) {
      return Effect.fail(
        new ComputerUseError({
          code: "no_screenshot",
          detail:
            "x and y are pixels in a screenshot. Call computer_screenshot first, or use a ref from computer_snapshot.",
        }),
      );
    }
    if (x < 0 || y < 0 || x > view.width || y > view.height) {
      return Effect.fail(
        new ComputerUseError({
          code: "bad_request",
          detail: `That point is outside the last screenshot, which is ${view.width}x${view.height}.`,
        }),
      );
    }
    return Effect.succeed({
      x: Math.round(view.x + (x * view.sourceWidth) / view.width),
      y: Math.round(view.y + (y * view.sourceHeight) / view.height),
    });
  };

  const listWindows = Effect.fnUntraced(function* (limit: number) {
    const result = yield* call("windows", { limit });
    const windows = Array.isArray(result.windows) ? result.windows : [];
    return windows.flatMap((window) => summarizeWindow(window) ?? []);
  });

  const snapshot = Effect.fn("ComputerUse.snapshot")(
    function* (threadId: string, input: ComputerSnapshotInput) {
      yield* requireSupported;
      const windows = yield* listWindows(15);
      const read = yield* call("tree", {
        key: threadId,
        ...(input.window === undefined ? {} : { window: input.window }),
      }).pipe(
        Effect.map((tree) => ({ tree })),
        // Unasked, the window in front is ADCode itself or nothing: the list says what else is open.
        Effect.catchIf(
          (error) =>
            input.window === undefined &&
            (error.code === "own_window" || error.code === "window_not_found"),
          (error) => Effect.succeed({ refusedWith: error.code }),
        ),
      );
      if ("refusedWith" in read) {
        return {
          windows,
          note:
            read.refusedWith === "own_window"
              ? "ADCode is in front, and agents may not use it. Pass window with an id from windows, or open an app with computer_apps."
              : "No window is in front. Pass window with an id from windows, or open an app with computer_apps.",
        } satisfies ComputerSnapshotResult;
      }
      const window = summarizeWindow(read.tree.window);
      const refs = typeof read.tree.refs === "number" ? read.tree.refs : 0;
      return {
        ...(window === undefined ? {} : { window }),
        tree: typeof read.tree.tree === "string" ? read.tree.tree : "",
        refs,
        ...(read.tree.truncated === true ? { truncated: true } : {}),
        ...(typeof read.tree.focused === "string" ? { focused: read.tree.focused } : {}),
        windows,
        ...(window?.minimized === true
          ? { note: "That window is minimized. Bring it back with computer_apps focus first." }
          : refs < 3
            ? {
                note: "This window shows few controls to accessibility. Use computer_screenshot and act with x and y.",
              }
            : {}),
      } satisfies ComputerSnapshotResult;
    },
    (effect) => logged("snapshot", effect),
  );

  const screenshot = Effect.fn("ComputerUse.screenshot")(
    function* (threadId: string, input: ComputerScreenshotInput) {
      yield* requireSupported;
      let window: ComputerWindowSummary | undefined;
      let region: Fields = {};
      if (input.window !== undefined) {
        const match = asFields((yield* call("describe", { window: input.window })).window);
        if (match.minimized === true) {
          return yield* new ComputerUseError({
            code: "bad_request",
            detail: "That window is minimized. Bring it back with computer_apps focus first.",
          });
        }
        window = summarizeWindow(match);
        region = {
          regionX: match.x,
          regionY: match.y,
          regionWidth: match.width,
          regionHeight: match.height,
        };
      }
      const shot = yield* call("screenshot", {
        format: "jpeg",
        quality: 80,
        maxWidth: 1280,
        maxHeight: 800,
        ...(input.display === undefined ? {} : { display: input.display }),
        ...region,
      });
      const width = Number(shot.width);
      const height = Number(shot.height);
      remember(threadId, {
        x: Number(shot.x),
        y: Number(shot.y),
        sourceWidth: Number(shot.sourceWidth),
        sourceHeight: Number(shot.sourceHeight),
        width,
        height,
      });
      const display = asFields(shot.display);
      return {
        screenshot: {
          mimeType:
            shot.mimeType === "image/png" ? ("image/png" as const) : ("image/jpeg" as const),
          data: typeof shot.data === "string" ? shot.data : "",
          width,
          height,
        },
        display: typeof display.index === "number" ? display.index : 0,
        ...(window === undefined ? {} : { window }),
      } satisfies ComputerScreenshotResult;
    },
    (effect) => logged("screenshot", effect),
  );

  const act = Effect.fn("ComputerUse.act")(
    function* (threadId: string, input: ComputerActInput) {
      yield* requireSupported;
      if (input.action === "wait") {
        yield* Effect.sleep(Duration.millis(Math.max(0, Math.min(MAX_WAIT_MS, input.ms ?? 1_000))));
        return { method: "wait" } satisfies ComputerActResult;
      }
      yield* takeDesktop(threadId);
      const point =
        input.x !== undefined && input.y !== undefined
          ? yield* toScreen(threadId, input.x, input.y)
          : undefined;
      const end =
        input.toX !== undefined && input.toY !== undefined
          ? yield* toScreen(threadId, input.toX, input.toY)
          : undefined;
      const result = yield* call("act", {
        key: threadId,
        action: input.action,
        ...(input.ref === undefined ? {} : { ref: input.ref }),
        ...(point === undefined ? {} : point),
        ...(input.toRef === undefined ? {} : { toRef: input.toRef }),
        ...(end === undefined ? {} : { toX: end.x, toY: end.y }),
        ...(input.text === undefined ? {} : { text: base64(input.text) }),
        ...(input.keys === undefined ? {} : { keys: input.keys }),
        ...(input.clear === undefined ? {} : { clear: input.clear }),
        ...(input.submit === undefined ? {} : { submit: input.submit }),
        ...(input.direction === undefined ? {} : { direction: input.direction }),
        ...(input.amount === undefined ? {} : { amount: input.amount }),
        ...(input.window === undefined ? {} : { window: input.window }),
        ...(input.input === undefined ? {} : { input: input.input }),
      });
      const foreground = summarizeWindow(result.foreground);
      return {
        method: typeof result.method === "string" ? result.method : "unknown",
        ...(typeof result.target === "string" ? { target: cut(result.target, MAX_TITLE) } : {}),
        ...(foreground === undefined ? {} : { foreground }),
      } satisfies ComputerActResult;
    },
    (effect, _threadId, input) => logged(`act.${input.action}`, effect),
  );

  const needsWindow = (action: string) =>
    new ComputerUseError({
      code: "bad_request",
      detail: `${action} needs window: an id from computer_snapshot or computer_apps windows.`,
    });

  const apps = Effect.fn("ComputerUse.apps")(
    function* (threadId: string, input: ComputerAppsInput) {
      yield* requireSupported;
      switch (input.action) {
        case "windows":
          return { windows: yield* listWindows(40) } satisfies ComputerAppsResult;
        case "installed": {
          const result = yield* call("apps", { query: input.query ?? "", limit: 30 });
          return {
            apps: Array.isArray(result.apps)
              ? result.apps.filter((app): app is string => typeof app === "string")
              : [],
            total: typeof result.total === "number" ? result.total : 0,
          } satisfies ComputerAppsResult;
        }
        case "open": {
          if (input.target === undefined || input.target.trim() === "") {
            return yield* new ComputerUseError({
              code: "bad_request",
              detail: "open needs target: an installed app's name, a path or a URL.",
            });
          }
          yield* takeDesktop(threadId);
          const result = yield* call("launch", {
            target: input.target,
            ...(input.arguments === undefined ? {} : { arguments: input.arguments }),
          });
          const window = summarizeWindow(result.window);
          return {
            ...(window === undefined ? {} : { window }),
            ...(typeof result.app === "string" ? { app: result.app } : {}),
            ...(typeof result.note === "string" ? { note: result.note } : {}),
          } satisfies ComputerAppsResult;
        }
        case "focus": {
          if (input.window === undefined) return yield* needsWindow("focus");
          yield* takeDesktop(threadId);
          const window = summarizeWindow((yield* call("focus", { window: input.window })).window);
          return (window === undefined ? {} : { window }) satisfies ComputerAppsResult;
        }
        case "close": {
          if (input.window === undefined) return yield* needsWindow("close");
          yield* takeDesktop(threadId);
          const result = yield* call("close", { window: input.window });
          return {
            closed: result.closed === true,
            ...(typeof result.note === "string" ? { note: result.note } : {}),
          } satisfies ComputerAppsResult;
        }
      }
    },
    (effect, _threadId, input) => logged(`apps.${input.action}`, effect),
  );

  return ComputerUse.of({ snapshot, screenshot, act, apps });
});

export const layer = Layer.effect(
  ComputerUse,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const path = yield* Path.Path;
    const env = yield* HostProcess.Environment;
    const execPath = yield* HostProcess.ExecutablePath;
    const directory = path.join(config.stateDir, "computer-use");
    return yield* make({
      launch: () => windowsHelperLaunch(directory, env),
      protection: adcodeProtection(env, { pid: process.pid, ppid: process.ppid, execPath }),
    });
  }),
);
