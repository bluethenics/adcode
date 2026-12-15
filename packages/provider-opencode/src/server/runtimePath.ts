import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

/** Let an existing OpenCode win, including one the user adds after setup. */
export const openCodeRuntimePath = Effect.fnUntraced(function* (baseDir: string) {
  const path = yield* Path.Path;
  const windows = (yield* HostProcess.Platform) === "win32";
  const directory = path.join(baseDir, "runtimes", "opencode");
  return {
    directory,
    environment: (env: NodeJS.ProcessEnv) => {
      const key = windows
        ? (Object.keys(env).findLast((name) => name.toUpperCase() === "PATH") ?? "PATH")
        : "PATH";
      const value = env[key];
      return { ...env, [key]: value ? `${value}${windows ? ";" : ":"}${directory}` : directory };
    },
  };
});
