import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import packageJson from "../../package.json" with { type: "json" };
import { posixLauncherScript } from "../cloud/pinnedRuntime.ts";
import {
  resolveHostCliCommand,
  resolveRootCliCommand,
  resolveServerInstallation,
} from "./invocation.ts";

const windowsHost = HostProcess.Platform.defaultValue() === "win32";

it.layer(NodeServices.layer)("root CLI commands", (it) => {
  const rootCommand = (input: {
    readonly node: string;
    readonly entry: string;
    readonly path?: string;
    readonly env?: Record<string, string>;
    readonly executable?: boolean;
    readonly args?: ReadonlyArray<string>;
  }) =>
    resolveRootCliCommand("browser setup", input.args).pipe(
      Effect.provideService(HostProcess.ExecutablePath, input.node),
      Effect.provideService(HostProcess.Arguments, [input.node, input.entry]),
      Effect.provideService(HostProcess.IsExecutable, input.executable ?? false),
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provideService(HostProcess.Environment, { PATH: input.path ?? "", ...input.env }),
    );

  const pathWithCli = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const bin = yield* fs.makeTempDirectoryScoped();
    yield* fs.writeFileString(path.join(bin, "adcode-studio"), "#!/bin/sh\n", { mode: 0o755 });
    return bin;
  });

  it.effect("quotes the desktop command for PowerShell when it is outside PATH", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped();
      const shim = path.join(home, "ADCode Studio", "adcode-studio.cmd");
      yield* fs.makeDirectory(path.dirname(shim), { recursive: true });
      yield* fs.writeFileString(shim, "@echo off\r\n");
      const result = yield* resolveHostCliCommand("pair").pipe(
        Effect.provideService(HostProcess.Arguments, [
          "ADCode",
          "resources/app.asar/apps/server/dist/bin.mjs",
        ]),
        Effect.provideService(HostProcess.IsExecutable, false),
        Effect.provideService(HostProcess.Platform, "win32"),
        Effect.provideService(HostProcess.Environment, { PATH: "", ADCODE_CLI_PATH: shim }),
      );
      expect(result).toEqual({ command: `& "${shim}" pair`, launcher: true });
    }),
  );

  it.effect("keeps a user-installed Node reachable when the command runs under sudo", () =>
    Effect.gen(function* () {
      const npx = "/home/theo/.npm/_npx/abc/node_modules/adcode-studio/dist/bin.mjs";
      expect(yield* rootCommand({ node: "/usr/bin/node", entry: npx })).toBe(
        "sudo npx adcode-studio browser setup",
      );
      expect(
        yield* rootCommand({ node: "/home/theo/.nvm/versions/node/v24/bin/node", entry: npx }),
      ).toBe('sudo env "PATH=$PATH" npx adcode-studio browser setup');
      expect(
        yield* rootCommand({
          node: "/home/theo/.local/node/bin/node",
          entry: "/home/theo/.local/lib/node_modules/adcode-studio/dist/bin.mjs",
          path: "/home/theo/.local/bin",
        }),
      ).toBe('sudo env "PATH=$PATH" adcode-studio browser setup');
    }),
  );

  it.effect.skipIf(windowsHost)(
    "names this install's launcher when adcode-studio is not on PATH",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = yield* fs.makeTempDirectoryScoped();
        const shim = path.join(home, ".local bin", "adcode-studio");
        yield* fs.makeDirectory(path.dirname(shim), { recursive: true });
        yield* fs.writeFileString(shim, "#!/bin/sh\n", { mode: 0o755 });
        const desktop = {
          node: "/tmp/.mount_T3abc/t3code",
          entry: "/tmp/.mount_T3abc/resources/app.asar/apps/server/dist/bin.mjs",
          env: { ADCODE_CLI_PATH: shim },
        };

        expect(yield* rootCommand(desktop)).toBe(`sudo '${shim}' browser setup`);

        // An unrelated `adcode-studio` on PATH, such as an older npm global, is another install's CLI.
        expect(yield* rootCommand({ ...desktop, path: yield* pathWithCli })).toBe(
          `sudo '${shim}' browser setup`,
        );

        // The link the app installs onto PATH leads to its own launcher, so plain `adcode-studio` is right.
        const linked = yield* fs.makeTempDirectoryScoped();
        yield* fs.symlink(shim, path.join(linked, "adcode-studio"));
        expect(yield* rootCommand({ ...desktop, path: linked })).toBe(
          'sudo env "PATH=$PATH" adcode-studio browser setup',
        );

        expect(
          yield* rootCommand({
            node: "/opt/t3/adcode-studio",
            entry: "/opt/t3/adcode-studio",
            executable: true,
          }),
        ).toBe("sudo /opt/t3/adcode-studio browser setup");

        // A standalone executable started directly (systemd, no launcher) is still this install.
        expect(
          yield* rootCommand({
            node: "/opt/t3/adcode-studio",
            entry: "/opt/t3/adcode-studio",
            executable: true,
            path: yield* pathWithCli,
          }),
        ).toBe("sudo /opt/t3/adcode-studio browser setup");

        // A global npm launcher runs the downloaded executable; PATH's `adcode-studio` is that launcher.
        const prefix = path.join(home, "npm");
        const npmLauncher = path.join(prefix, "lib/node_modules/adcode-studio/bin/t3.mjs");
        yield* fs.makeDirectory(path.dirname(npmLauncher), { recursive: true });
        yield* fs.makeDirectory(path.join(prefix, "bin"));
        yield* fs.writeFileString(npmLauncher, "", { mode: 0o755 });
        yield* fs.writeFileString(
          path.join(prefix, "lib/node_modules/adcode-studio/package.json"),
          `{"name":"adcode-studio","version":"${packageJson.version}"}`,
        );
        yield* fs.symlink(npmLauncher, path.join(prefix, "bin/adcode-studio"));
        expect(
          yield* rootCommand({
            node: "/home/theo/.adcode-studio/runtime/versions/1.0.0/adcode-studio",
            entry: "/home/theo/.adcode-studio/runtime/versions/1.0.0/adcode-studio",
            executable: true,
            path: path.join(prefix, "bin"),
            env: { ADCODE_NPM_LAUNCHER_PATH: npmLauncher },
          }),
        ).toBe('sudo env "PATH=$PATH" adcode-studio browser setup');

        expect(
          yield* rootCommand({ ...desktop, env: { ADCODE_CLI_PATH: path.join(home, "gone") } }),
        ).toBe('sudo env "PATH=$PATH" adcode-studio browser setup');
      }),
  );
});

it.layer(NodeServices.layer)("manual server installation ownership", (it) => {
  it.effect("recognizes runner caches for script packages and the npm launcher", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const executable = path.join(root, ".adcode-studio/runtime/versions/1.0.0/adcode-studio");
      yield* fs.makeDirectory(path.dirname(executable), { recursive: true });
      yield* fs.writeFileString(executable, "");
      for (const [relative, kind] of [
        ["npm/_npx/hash/node_modules/adcode-studio/dist/bin.mjs", "npx"],
        ["npm/_npx/hash/node_modules/adcode-studio/bin/t3.mjs", "npx"],
        ["pnpm/dlx/hash/node_modules/adcode-studio/dist/bin.mjs", "pnpm-dlx"],
        [".bun/install/cache/t3/dist/bin.mjs", "bunx"],
      ] as const) {
        const entry = path.join(root, relative);
        yield* fs.makeDirectory(path.dirname(entry), { recursive: true });
        yield* fs.writeFileString(entry, "");
        yield* fs.writeFileString(
          path.join(path.dirname(entry), "../package.json"),
          `{"name":"adcode-studio","version":"${packageJson.version}","bin":{"adcode-studio":"./bin/t3.mjs"}}`,
        );
        const launchedBy = entry.endsWith("t3.mjs");
        const installation = yield* resolveServerInstallation.pipe(
          Effect.provideService(HostProcess.Arguments, [launchedBy ? executable : "node", entry]),
          Effect.provideService(HostProcess.ExecutablePath, executable),
          Effect.provideService(HostProcess.IsExecutable, launchedBy),
          Effect.provideService(
            HostProcess.Environment,
            launchedBy ? { ADCODE_NPM_LAUNCHER_PATH: entry } : {},
          ),
        );
        expect(installation).toEqual({ kind });
      }
    }),
  );

  it.effect.skipIf(windowsHost)(
    "requires the npm prefix's bin to point to the running package",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const root = yield* fs.makeTempDirectoryScoped();
        const prefix = path.join(root, "bunx-tools");
        const packageRoot = path.join(prefix, "lib/node_modules/adcode-studio");
        const entry = path.join(packageRoot, "dist/bin.mjs");
        const globalBin = path.join(prefix, "bin/adcode-studio");
        yield* fs.makeDirectory(path.dirname(entry), { recursive: true });
        yield* fs.makeDirectory(path.dirname(globalBin), { recursive: true });
        yield* fs.writeFileString(entry, "");
        yield* fs.writeFileString(
          path.join(packageRoot, "package.json"),
          '{"name":"adcode-studio","version":"0.0.45","bin":{"adcode-studio":"./dist/bin.mjs"}}',
        );
        const resolve = resolveServerInstallation.pipe(
          Effect.provideService(HostProcess.Arguments, ["node", entry]),
          Effect.provideService(HostProcess.IsExecutable, false),
          Effect.provideService(HostProcess.Platform, "linux"),
        );
        expect(yield* resolve).toBeNull();
        yield* fs.symlink(entry, globalBin);
        expect(yield* resolve).toEqual({ kind: "npm-global", prefix });
        yield* fs.remove(globalBin);
        yield* fs.writeFileString(globalBin, "an unrelated adcode-studio command");
        expect(yield* resolve).toBeNull();
        expect(
          yield* resolve.pipe(Effect.provideService(HostProcess.Platform, "win32")),
        ).toBeNull();
      }),
  );

  it.effect.skipIf(windowsHost)("names the launcher that started a downloaded runtime", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      // The install script's launcher names ~/.adcode-studio, which here links to a home elsewhere.
      const executable = path.join(root, "data/t3/runtime/versions/1.0.0/adcode-studio");
      const launcher = path.join(root, "bin/adcode-studio");
      const copy = path.join(root, "bin/adcode-studio-copy");
      yield* fs.makeDirectory(path.dirname(executable), { recursive: true });
      yield* fs.makeDirectory(path.dirname(launcher), { recursive: true });
      yield* fs.writeFileString(executable, "", { mode: 0o755 });
      yield* fs.writeFileString(copy, "", { mode: 0o755 });
      yield* fs.symlink(path.join(root, "data/t3"), path.join(root, ".adcode-studio"));
      yield* fs.symlink(
        path.join(root, ".adcode-studio/runtime/versions/1.0.0/adcode-studio"),
        launcher,
      );
      // Earlier PATH entries hold a directory and a non-executable file named adcode-studio.
      yield* fs.makeDirectory(path.join(root, "shadow-dir/adcode-studio"), { recursive: true });
      yield* fs.makeDirectory(path.join(root, "shadow-file"));
      yield* fs.writeFileString(path.join(root, "shadow-file/adcode-studio"), "");
      const resolve = (invokedAs: string, PATH = "shadow-dir:shadow-file:bin") =>
        resolveServerInstallation.pipe(
          Effect.provideService(HostProcess.ExecutablePath, executable),
          Effect.provideService(HostProcess.IsExecutable, true),
          Effect.provideService(HostProcess.InvokedAs, invokedAs),
          Effect.provideService(HostProcess.WorkingDirectory, root),
          Effect.provideService(HostProcess.Environment, { PATH }),
          Effect.provideService(HostProcess.HomeDirectory, root),
          Effect.provideService(HostProcess.Platform, "linux"),
        );
      const baseDir = path.join(root, ".adcode-studio");

      expect(yield* resolve("adcode-studio")).toEqual({ kind: "t3-launcher", launcher, baseDir });
      expect(yield* resolve(launcher)).toEqual({ kind: "t3-launcher", launcher, baseDir });
      expect(yield* resolve(executable)).toBeNull();
      expect(yield* resolve(copy)).toBeNull();

      // The script launcher execs the runtime by absolute path, so argv0 names the runtime.
      yield* fs.remove(launcher);
      yield* fs.writeFileString(
        launcher,
        posixLauncherScript(path.join(root, ".adcode-studio/runtime/versions/1.0.0/adcode-studio")),
        { mode: 0o755 },
      );
      expect(yield* resolve(executable, path.join(root, "bin"))).toEqual({
        kind: "t3-launcher",
        launcher,
        baseDir,
      });
    }),
  );
});
