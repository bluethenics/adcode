import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopAppSettings from "../../settings/DesktopAppSettings.ts";
import * as DesktopTray from "../../window/DesktopTray.ts";
import * as IpcChannels from "../channels.ts";
import { makeIpcMethod, makeSyncIpcMethod } from "../DesktopIpc.ts";

export const getRunInBackgroundEnabled = makeSyncIpcMethod({
  channel: IpcChannels.GET_RUN_IN_BACKGROUND_ENABLED_CHANNEL,
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.runInBackground.getEnabled")(function* () {
    const appSettings = yield* DesktopAppSettings.DesktopAppSettings;
    return (yield* appSettings.get).runInBackground;
  }),
});

export const setRunInBackgroundEnabled = makeIpcMethod({
  channel: IpcChannels.SET_RUN_IN_BACKGROUND_ENABLED_CHANNEL,
  payload: Schema.Boolean,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.runInBackground.setEnabled")(function* (enabled) {
    const appSettings = yield* DesktopAppSettings.DesktopAppSettings;
    const tray = yield* DesktopTray.DesktopTray;
    yield* appSettings.setRunInBackground(enabled);
    yield* tray.sync(enabled);
  }),
});
