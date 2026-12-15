// oxlint-disable effecttsgo/node-builtin-import -- Effect has no incremental digest.
import { openCodeRuntimePath } from "@t3tools/provider-opencode/server/runtimePath";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { cliArchiveTarCommand } from "@t3tools/shared/cliRelease";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as NodeCrypto from "node:crypto";

import * as ServerConfig from "../config.ts";
import { VendorCliInstallationError, type VendorCliInstallInput } from "./VendorCliInstallation.ts";

// The platform archives on npm contain standalone executables. Pin their SHA-512 values with
// the version and use x64 baseline builds so setup does not require AVX2 or a system Node.
const VERSION = "2.5.1";
const INTEGRITY: Readonly<Record<string, string>> = {
  "windows-x64-baseline":
    "6IUqRq527XAwulrQuq7Y5/jpapSqlxDJhxW6X/6uYUibQnd+f4eg7MvquCs8rRpa7bdgVDrNa5tiWlqarXKMvA==",
  "windows-arm64":
    "jZDxsyRhuBMXEt6j3jkeiVBeqErd/DQoYCh2qDrkb7qfmSdUbnRB6YCyoCjAyzsoPYDoeCxLsXTsCjakEXi8eA==",
  "linux-x64-baseline":
    "JxxfupVb7E9XwWRkvL8XMy918o0NuBDyoZnEgaBbpjrNiOG6rx4+QNyyNb+iQbFRwuNIGNLCDVzrT6sVQ68Cvg==",
  "linux-arm64":
    "2CZ0V0Fd5be4B1K+eh9B8UISg+LxifXlwsiOMGCCgZswYeqVrPLu7XbXA0+WYk/sAAC6sydUer8YJxoEJJwMpA==",
  "darwin-arm64":
    "MrYv7MmRl4WB5o2Vo/B4JrfRMR1pvb7ModuSb0uWBngZ8nS0ZxNKMsrTgKv/mcZEtIwAOXzNq6amQILneAsxVQ==",
  "darwin-x64-baseline":
    "lgAkKIW4Mxo9zoLNflwA443XHI7E9/lGQ6DQa4fbPg0NwG+fwtK//3Ydl5V0bgCB/zf593Fq9r54jZDKbsn30A==",
  "linux-x64-baseline-musl":
    "Rt15y32wqcnSlMe5o+HJpIzGjv5wcVsu2neZR+ASFuj3wlbIUBgTLgzUDmIkC/muWLyjFzBcedNB/pgKjtCBnA==",
  "linux-arm64-musl":
    "q80TCwZ7dhlTYmCz47F0RozkH4QrhYkhdgZ3cQS7WuzGjCXFGCyYTGKRh+RediW+xUtrhOS7Qa7E6quCl8jTKw==",
};
const MAX_BYTES = 192 * 1024 * 1024;

const isInstallationError = Schema.is(VendorCliInstallationError);
const failure = (detail: string) =>
  new VendorCliInstallationError({ driver: "opencode", operation: "install", detail });

type Install = Extract<VendorCliInstallInput, { driver: "opencode" }>["install"];

export const make = Effect.fn("OpenCodeInstallation.make")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const http = yield* HttpClient.HttpClient;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const platform = yield* HostProcess.Platform;
  const arch = yield* HostProcess.Architecture;
  const base = yield* openCodeRuntimePath((yield* ServerConfig.ServerConfig).baseDir);
  const tar = cliArchiveTarCommand(platform, yield* HostProcess.Environment);
  const install: Install = Effect.fn("OpenCodeInstallation.install")(
    function* (report) {
      const os = platform === "win32" ? "windows" : platform;
      const musl = platform === "linux" && (yield* HostProcess.LinuxLibc) === "musl";
      const target = `${os}-${arch === "x64" ? "x64-baseline" : arch}${musl ? "-musl" : ""}`;
      const integrity = INTEGRITY[target];
      if (!integrity) return yield* failure("OpenCode setup does not support this system.");
      const binary = platform === "win32" ? "opencode.exe" : "opencode";
      const name = `cli-${target}`;
      const url = `https://registry.npmjs.org/@opencode/${name}/-/${name}-${VERSION}.tgz`;
      yield* fs.makeDirectory(base.directory, { recursive: true });
      const temp = yield* fs.makeTempDirectoryScoped({
        directory: base.directory,
        prefix: ".setup-",
      });
      const archive = path.join(temp, "package.tgz");
      const staging = path.join(temp, binary);
      yield* report({ version: VERSION, message: "Downloading OpenCode." });
      const response = yield* http.execute(HttpClientRequest.get(url)).pipe(
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.mapError(() =>
          failure("Could not download OpenCode. Check your connection and try again."),
        ),
      );
      const length = Number(response.headers["content-length"]);
      if (length > MAX_BYTES) return yield* failure("The OpenCode download is too large.");
      const totalBytes = Number.isSafeInteger(length) && length > 0 ? length : null;
      const hash = NodeCrypto.createHash("sha512");
      let downloadedBytes = 0;
      let lastReport = 0;
      yield* response.stream.pipe(
        Stream.tap((chunk) =>
          Effect.gen(function* () {
            downloadedBytes += chunk.byteLength;
            if (downloadedBytes > MAX_BYTES)
              return yield* failure("The OpenCode download is too large.");
            hash.update(chunk);
            const now = yield* Clock.currentTimeMillis;
            if (now - lastReport >= 250) {
              lastReport = now;
              yield* report({ downloadedBytes, totalBytes });
            }
          }),
        ),
        Stream.run(fs.sink(archive, { flag: "wx", mode: 0o600 })),
      );
      if (hash.digest("base64") !== integrity) {
        return yield* failure("The OpenCode download failed its integrity check. Try again.");
      }
      yield* report({
        phase: "extracting",
        downloadedBytes,
        totalBytes,
        message: "Extracting OpenCode.",
      });
      const extraction = yield* spawner.spawn(
        ChildProcess.make(tar, ["-xOzf", archive, `package/bin/${binary}`], {
          stdout: "pipe",
          stderr: "ignore",
          stdin: "ignore",
        }),
      );
      yield* extraction.stdout.pipe(Stream.run(fs.sink(staging, { flag: "wx", mode: 0o700 })));
      if ((yield* extraction.exitCode) !== 0 || (yield* fs.stat(staging)).size === 0n) {
        return yield* failure("Could not extract OpenCode.");
      }
      yield* fs.rename(staging, path.join(base.directory, binary));
    },
    Effect.scoped,
    Effect.timeout("10 minutes"),
    Effect.mapError((cause) =>
      isInstallationError(cause)
        ? cause
        : failure(
            "OpenCode setup failed. Check your connection, available disk space and tar installation.",
          ),
    ),
  );
  return { environment: base.environment, install };
});
