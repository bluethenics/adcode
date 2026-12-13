import * as Effect from "effect/Effect";

import * as ComputerUse from "../../../computer/ComputerUse.ts";
import { ComputerUseError } from "../../../computer/schemas.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { assertFullAccess, loadCaller } from "../../threadAccess.ts";
import { ComputerScreenshotToolkit, ComputerStandardToolkit, ComputerToolkit } from "./tools.ts";

/** Read on every call: the tool list an agent holds can predate the setting turning off. */
const requireComputerAccess = Effect.gen(function* () {
  const scope = yield* McpInvocationContext.McpInvocationContext;
  const thread = yield* McpInvocationContext.requireThreadScope(scope, "Computer use");
  if (scope.computerUse !== true) {
    return yield* new ComputerUseError({
      code: "computer_access_off",
      detail:
        "Computer use is off. Ask the user to turn on Agent computer access in Settings > Browser (Windows only); it applies when the agent session next starts, such as in a new thread.",
    });
  }
  return thread.thread.threadId;
});

/** Input reaches every app, so it is for threads that may already run anything. */
const requireFullAccess = loadCaller().pipe(
  Effect.flatMap((caller) =>
    assertFullAccess(
      caller,
      "Computer use controls every app as the user, so it needs a thread in Full access mode. Ask the user to switch this thread to Full access.",
    ),
  ),
);

const handlers = {
  computer_snapshot: McpToolAccess.readsAsCaller((input) =>
    Effect.gen(function* () {
      const threadId = yield* requireComputerAccess;
      const computer = yield* ComputerUse.ComputerUse;
      return yield* computer.snapshot(threadId, input);
    }),
  ),
  computer_screenshot: McpToolAccess.readsAsCaller((input) =>
    Effect.gen(function* () {
      const threadId = yield* requireComputerAccess;
      const computer = yield* ComputerUse.ComputerUse;
      return yield* computer.screenshot(threadId, input);
    }),
  ),
  computer_act: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const threadId = yield* requireComputerAccess;
      if (input.action !== "wait") yield* requireFullAccess;
      const computer = yield* ComputerUse.ComputerUse;
      return yield* computer.act(threadId, input);
    }),
  ),
  computer_apps: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const threadId = yield* requireComputerAccess;
      if (input.action === "open" || input.action === "focus" || input.action === "close") {
        yield* requireFullAccess;
      }
      const computer = yield* ComputerUse.ComputerUse;
      return yield* computer.apps(threadId, input);
    }),
  ),
} satisfies McpToolAccess.Handlers<typeof ComputerToolkit.tools>;

const { computer_screenshot, ...standardHandlers } = handlers;

export const layerStandard = McpToolAccess.toLayer(ComputerStandardToolkit, standardHandlers);

export const layerScreenshot = McpToolAccess.toLayer(ComputerScreenshotToolkit, {
  computer_screenshot,
});
