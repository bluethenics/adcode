/**
 * The one seam between ADCode's account, credits and ads runtime and ADCode's desktop layers.
 *
 * Everything else lives in `runtime.ts`, which knows nothing about Effect. This layer only
 * starts it once Electron is ready, registers the single `adcode:call` channel, and fans
 * events out to windows. A failure here costs the ad features, never the app.
 */
import { ADCODE_CALL_CHANNEL, ADCODE_EVENT_CHANNEL, type AdcodeEvent } from "@adcode/ads/bridge";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Electron from "electron";

import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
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

const start = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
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
  // The backend shares the desktop's state directory, so its day files are found here.
  const runtime: AdcodeRuntime = createAdcodeRuntime(emit, {
    platform: `${environment.platform}-${environment.processArch}`,
    agentActionsDir: environment.path.join(environment.stateDir, "agent-actions"),
    legacyImport,
  });

  Electron.ipcMain.removeHandler(ADCODE_CALL_CHANNEL);
  Electron.ipcMain.handle(ADCODE_CALL_CHANNEL, (_event, method: unknown, args: unknown) => {
    if (typeof method !== "string" || !Array.isArray(args)) throw new Error("Invalid ADCode call.");
    return runtime.handle(method, args);
  });

  const onFocus = (): void => runtime.windowFocus(true);
  const onBlur = (): void => {
    // Switching between two ADCode windows fires blur right before focus on the next window.
    // Check on the next turn so internal window switches do not cancel an active card's view.
    setImmediate(() => {
      if (Electron.BrowserWindow.getFocusedWindow() === null) runtime.windowFocus(false);
    });
  };
  Electron.app.on("browser-window-focus", onFocus);
  Electron.app.on("browser-window-blur", onBlur);

  void Electron.app.whenReady().then(() => runtime.start());
  return { runtime, onFocus, onBlur };
});

export const layer = Layer.effectDiscard(
  Effect.acquireRelease(start, ({ runtime, onFocus, onBlur }) =>
    Effect.sync(() => {
      Electron.app.removeListener("browser-window-focus", onFocus);
      Electron.app.removeListener("browser-window-blur", onBlur);
      Electron.ipcMain.removeHandler(ADCODE_CALL_CHANNEL);
      runtime.stop();
    }),
  ),
);
