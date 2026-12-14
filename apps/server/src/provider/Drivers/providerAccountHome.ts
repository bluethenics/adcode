import {
  providerAccountHomePath,
  type ProviderDriverKind,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { ProviderDriverError } from "../Errors.ts";

export const prepareProviderAccount = Effect.fn("prepareProviderAccount")(function* (
  driver: ProviderDriverKind,
  instanceId: ProviderInstanceId,
  homePath: string,
  enabled: boolean,
) {
  const host = yield* HostProcess.Environment;
  if (homePath !== providerAccountHomePath(instanceId)) return host;
  // An inherited gateway can report a fresh account as signed in. Instance settings still win.
  const overrides =
    driver === "codex"
      ? ["OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL"]
      : [
          "ANTHROPIC_API_KEY",
          "ANTHROPIC_AUTH_TOKEN",
          "CLAUDE_CODE_OAUTH_TOKEN",
          "ANTHROPIC_BASE_URL",
          "CLAUDE_CODE_USE_BEDROCK",
          "CLAUDE_CODE_USE_VERTEX",
          "CLAUDE_CODE_USE_FOUNDRY",
        ];
  const environment = { ...host };
  for (const name of Object.keys(environment)) {
    if (overrides.includes(name.toUpperCase())) delete environment[name];
  }
  if (!enabled) return environment;
  // The CLI may require its home to exist even for sign-in.
  const fs = yield* FileSystem.FileSystem;
  const home = yield* HostProcess.HomeDirectory;
  yield* fs.makeDirectory(expandHomePath(homePath, home), { recursive: true, mode: 0o700 }).pipe(
    Effect.mapError(
      (cause) =>
        new ProviderDriverError({
          driver,
          instanceId,
          detail: "Could not create the folder for this account.",
          cause,
        }),
    ),
  );
  return environment;
});
