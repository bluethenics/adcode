/**
 * The one seam between ADCode's account, credits and ads runtime and ADCode's desktop layers.
 *
 * Everything else lives in `runtime.ts`, which knows nothing about Effect. This layer starts it
 * once Electron is ready, registers the `adcode:call` channel, fans events out to windows and
 * reports what only the desktop shell sees. A failure here costs the ad features, never the app.
 */
import { ADCODE_CALL_CHANNEL, ADCODE_EVENT_CHANNEL, type AdcodeEvent } from "@adcode/ads/bridge";
import { utcDay } from "@adcode/ads/engagement";
import type { DesktopUpdateState } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { isUsageSharingDisabled } from "@t3tools/shared/otelEnvironment";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as Electron from "electron";

import * as DesktopConfig from "../app/DesktopConfig.ts";
import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import * as DesktopManagedPolicy from "../app/DesktopManagedPolicy.ts";
import * as PreviewManager from "../preview/Manager.ts";
import * as DesktopAppSettings from "../settings/DesktopAppSettings.ts";
import * as DesktopUpdates from "../updates/DesktopUpdates.ts";
import { createLegacyImport, resolveLegacyDir } from "./legacyImport.ts";
import { createAdcodeRuntime, focusedWindow, type AdcodeRuntime } from "./runtime.ts";

/** A card goes only to the live focused window so it can actually paint and earn a view. */
function emit(event: AdcodeEvent): void {
  if (event.type === "toast") {
    focusedWindow()?.webContents.send(ADCODE_EVENT_CHANNEL, event);
    return;
  }
  for (const window of Electron.BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(ADCODE_EVENT_CHANNEL, event);
  }
}

const LOCAL_HOST = /^(?:localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|\[::1\]|[\w-]+\.localhost)$/;

/** A page served from this machine or a file: something being built, not a site browsed to. */
function isLocalPage(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "file:" || LOCAL_HOST.test(parsed.hostname);
  } catch {
    return false;
  }
}

/** The stage an update failed at, once per failure: every start of a check or download clears it. */
function updateFailure(
  previous: DesktopUpdateState["errorContext"],
  next: DesktopUpdateState["errorContext"],
): DesktopUpdateState["errorContext"] {
  return previous === null ? next : null;
}

const start = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const policy = yield* (yield* DesktopManagedPolicy.DesktopManagedPolicy).read.pipe(
    Effect.map((managed) => ({
      usageAllowed: managed?.document.limits?.telemetry !== false,
      publicUpdates: managed?.document.limits?.updates === undefined,
    })),
    Effect.orElseSucceed(() => ({ usageAllowed: false, publicUpdates: false })),
  );
  const settings = yield* DesktopAppSettings.DesktopAppSettings;
  const config = yield* DesktopConfig.DesktopConfig;
  const updateVia = environment.externalUpdateVia;
  const runSync = Effect.runSyncWith(yield* Effect.context<never>());
  // Before the runtime loads its store and before the server reads its settings file.
  const legacyImport = createLegacyImport(
    {
      legacyDir: resolveLegacyDir(environment.appDataDirectory),
      adcodeDir: environment.path.join(Electron.app.getPath("userData"), "adcode"),
      serverSettingsPath: environment.serverSettingsPath,
    },
    (message) => runSync(Effect.logWarning(message)),
  );
  legacyImport.importFiles();
  // The backend shares the desktop's state directory, so its files are found here.
  const runtime: AdcodeRuntime = createAdcodeRuntime(emit, {
    usageAllowed: policy.usageAllowed && !isUsageSharingDisabled(yield* HostProcess.Environment),
    externalUpdates: () =>
      updateVia &&
      policy.publicUpdates &&
      !config.disableAutoUpdate &&
      runSync(settings.get).automaticUpdates !== false
        ? updateVia
        : undefined,
    platform: `${environment.platform}-${environment.processArch}`,
    agentActionsDir: environment.path.join(environment.stateDir, "agent-actions"),
    legacyImport,
    serverEventsDir: environment.path.join(environment.stateDir, "retention-events"),
  });

  const cardHosts = new WeakMap<Electron.WebContents, string | null>();
  const selectCardHost = (window: Electron.BrowserWindow) => {
    const root = cardHosts.get(window.webContents);
    runtime.setCardHost(root === undefined ? null : window.webContents.id, root ?? null);
  };

  Electron.ipcMain.removeHandler(ADCODE_CALL_CHANNEL);
  Electron.ipcMain.handle(ADCODE_CALL_CHANNEL, (event, method: unknown, args: unknown) => {
    if (typeof method !== "string" || !Array.isArray(args)) throw new Error("Invalid ADCode call.");
    if (method === "community.request" && event.senderFrame !== event.sender.mainFrame) return null;
    if (method === "ads.ready") {
      if (event.senderFrame !== event.sender.mainFrame) return null;
      if (args[0] === true) {
        cardHosts.set(
          event.sender,
          typeof args[1] === "string" && args[1].length <= 4096 ? args[1] : null,
        );
      } else cardHosts.delete(event.sender);
      const active = Electron.BrowserWindow.getFocusedWindow();
      if (active?.webContents === event.sender) selectCardHost(active);
      return null;
    }
    return runtime.handle(method, args);
  });

  const onFocus = (_event: Electron.Event, window: Electron.BrowserWindow): void => {
    selectCardHost(window);
    runtime.windowFocus(true);
  };
  const onBlur = (): void => {
    // A switch between two ADCode windows changes the card host without ending active time.
    setImmediate(() => {
      if (Electron.BrowserWindow.getFocusedWindow() === null) runtime.windowFocus(false);
    });
  };
  // Only ADCode's own windows: a site crashing in the built-in browser is not the app crashing.
  const onRendererGone = (
    _event: Electron.Event,
    contents: Electron.WebContents,
    details: Electron.RenderProcessGoneDetails,
  ): void => {
    if (details.reason !== "clean-exit" && contents.getType() === "window")
      runtime.retention("renderer_gone", details.reason);
  };
  const onChildGone = (_event: Electron.Event, details: Electron.Details): void => {
    if (details.reason === "clean-exit") return;
    if (details.type === "GPU") runtime.retention("crash", "gpu_gone");
    else if (details.type === "Utility") runtime.retention("crash", "utility_gone");
  };
  // The monitor only observes: it leaves Electron's own handling of the exception as it was.
  const onException = (): void => runtime.retention("crash", "main_exception");
  // Quit can outrun layer finalizers, and a launch not stopped reads as unclean at the next one.
  const onWillQuit = (): void => runtime.stop();
  Electron.app.on("browser-window-focus", onFocus);
  Electron.app.on("browser-window-blur", onBlur);
  Electron.app.on("render-process-gone", onRendererGone);
  Electron.app.on("child-process-gone", onChildGone);
  process.on("uncaughtExceptionMonitor", onException);
  Electron.app.on("will-quit", onWillQuit);

  void Electron.app.whenReady().then(() => runtime.start());
  return { runtime, onFocus, onBlur, onRendererGone, onChildGone, onException, onWillQuit };
});

const watchUpdates = Effect.fn("AdcodeHost.watchUpdates")(function* (runtime: AdcodeRuntime) {
  const updates = yield* DesktopUpdates.DesktopUpdates;
  const { latest, changes } = yield* updates.subscribe;
  let previous = latest.errorContext;
  yield* changes.pipe(
    Stream.runForEach((state) =>
      Effect.sync(() => {
        const failed = updateFailure(previous, state.errorContext);
        previous = state.errorContext;
        if (failed !== null) runtime.retention("update_failed", failed);
      }),
    ),
    Effect.forkScoped,
  );
});

const watchPreviews = Effect.fn("AdcodeHost.watchPreviews")(function* (runtime: AdcodeRuntime) {
  const previews = yield* PreviewManager.PreviewManager;
  let reportedDay = "";
  yield* previews.subscribeStateChanges((_tabId, state) =>
    Effect.gen(function* () {
      if (state.navStatus.kind !== "Success" || !isLocalPage(state.navStatus.url)) return;
      const day = utcDay(yield* Clock.currentTimeMillis);
      if (day === reportedDay) return;
      reportedDay = day;
      runtime.retention("preview_opened");
    }),
  );
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { runtime } = yield* Effect.acquireRelease(
      start,
      ({ runtime, onFocus, onBlur, onRendererGone, onChildGone, onException, onWillQuit }) =>
        Effect.sync(() => {
          Electron.app.removeListener("browser-window-focus", onFocus);
          Electron.app.removeListener("browser-window-blur", onBlur);
          Electron.app.removeListener("render-process-gone", onRendererGone);
          Electron.app.removeListener("child-process-gone", onChildGone);
          process.removeListener("uncaughtExceptionMonitor", onException);
          Electron.app.removeListener("will-quit", onWillQuit);
          Electron.ipcMain.removeHandler(ADCODE_CALL_CHANNEL);
          runtime.stop();
        }),
    );
    yield* watchUpdates(runtime);
    yield* watchPreviews(runtime);
  }),
);
