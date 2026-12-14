import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Electron from "electron";
import { msg } from "gt-i18n";

import * as DesktopAssets from "../app/DesktopAssets.ts";
import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import { makeComponentLogger } from "../app/DesktopObservability.ts";
import * as ElectronApp from "../electron/ElectronApp.ts";
import { m } from "../i18n/messages.ts";
import * as DesktopAppSettings from "../settings/DesktopAppSettings.ts";
import * as DesktopWindow from "./DesktopWindow.ts";

class DesktopTrayCreateError extends Schema.TaggedError<DesktopTrayCreateError>()(
  "DesktopTrayCreateError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not create the system tray icon.";
  }
}

export class DesktopTray extends Context.Service<
  DesktopTray,
  {
    readonly configure: Effect.Effect<void>;
    readonly sync: (enabled: boolean) => Effect.Effect<void>;
    readonly destroy: Effect.Effect<void>;
  }
>()("@t3tools/desktop/window/DesktopTray") {}

const { logWarning: logTrayWarning } = makeComponentLogger("desktop-tray");

function resolveTrayIconPath(
  iconPaths: DesktopAssets.DesktopIconPaths,
  platform: NodeJS.Platform,
): Option.Option<string> {
  if (platform === "win32") {
    return Option.orElse(iconPaths.ico, () => iconPaths.png);
  }
  return Option.orElse(iconPaths.png, () => iconPaths.ico);
}

const make = Effect.gen(function* () {
  const assets = yield* DesktopAssets.DesktopAssets;
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const desktopWindow = yield* DesktopWindow.DesktopWindow;
  const electronApp = yield* ElectronApp.ElectronApp;
  const appSettings = yield* DesktopAppSettings.DesktopAppSettings;
  const context = yield* Effect.context<never>();
  const runFork = Effect.runForkWith(context);
  const trayRef = yield* Ref.make<Option.Option<Electron.Tray>>(Option.none());

  const destroy = Effect.gen(function* () {
    const existing = yield* Ref.getAndSet(trayRef, Option.none());
    if (Option.isSome(existing) && !existing.value.isDestroyed()) {
      yield* Effect.sync(() => {
        existing.value.destroy();
      });
    }
  }).pipe(Effect.withSpan("desktop.tray.destroy"));

  const sync = Effect.fn("desktop.tray.sync")(function* (enabled: boolean) {
    if (!enabled) {
      yield* destroy;
      return;
    }
    const existing = yield* Ref.get(trayRef);
    if (Option.isSome(existing) && !existing.value.isDestroyed()) {
      return;
    }

    const iconPaths = yield* assets.iconPaths;
    const iconPath = resolveTrayIconPath(iconPaths, environment.platform);
    const created = yield* Effect.try({
      try: () => {
        const rawImage = Option.isSome(iconPath)
          ? Electron.nativeImage.createFromPath(iconPath.value)
          : Electron.nativeImage.createEmpty();
        const size = environment.platform === "darwin" ? 18 : 16;
        const image = rawImage.isEmpty()
          ? rawImage
          : rawImage.resize({ width: size, height: size });
        const tray = new Electron.Tray(image);
        tray.setToolTip(environment.displayName);
        const menu = Electron.Menu.buildFromTemplate([
          {
            label: m(msg("Show ADCode")),
            click: () => {
              runFork(desktopWindow.activate.pipe(Effect.ignoreCause));
            },
          },
          { type: "separator" },
          {
            label: m(msg("Quit ADCode")),
            click: () => {
              runFork(electronApp.quit.pipe(Effect.ignoreCause));
            },
          },
        ]);
        tray.setContextMenu(menu);
        if (environment.platform !== "darwin") {
          tray.on("click", () => {
            runFork(desktopWindow.activate.pipe(Effect.ignoreCause));
          });
        }
        tray.on("double-click", () => {
          runFork(desktopWindow.activate.pipe(Effect.ignoreCause));
        });
        return Option.some(tray);
      },
      catch: (cause) => new DesktopTrayCreateError({ cause }),
    }).pipe(
      Effect.catch((cause) =>
        logTrayWarning("failed to create system tray icon", { cause }).pipe(
          Effect.as(Option.none()),
        ),
      ),
    );
    yield* Ref.set(trayRef, created);
  });

  const configure = Effect.gen(function* () {
    const settings = yield* appSettings.get;
    yield* sync(settings.runInBackground);
  }).pipe(Effect.withSpan("desktop.tray.configure"));

  yield* Effect.addFinalizer(() => destroy);

  return DesktopTray.of({
    configure,
    sync,
    destroy,
  });
});

export const layer = Layer.effect(DesktopTray, make);
