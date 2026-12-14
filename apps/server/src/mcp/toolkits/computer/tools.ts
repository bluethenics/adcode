import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as ComputerUse from "../../../computer/ComputerUse.ts";
import {
  ComputerActInput,
  ComputerActResult,
  ComputerAppsInput,
  ComputerAppsResult,
  ComputerScreenshotInput,
  ComputerScreenshotResult,
  ComputerSnapshotInput,
  ComputerSnapshotResult,
  ComputerUseError,
} from "../../../computer/schemas.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  ComputerUse.ComputerUse,
];

const ComputerToolFailure = Schema.Union([ComputerUseError, OrchestratorMcpFailure]);

const computerTool = <T extends Tool.Any>(tool: T): T =>
  tool
    .annotate(Tool.OpenWorld, true)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWhileComputerUseOff) as T;

const ComputerSnapshotTool = computerTool(
  Tool.make("computer_snapshot", {
    description:
      "Read a desktop app's window on the user's computer as text: its controls with refs (e1, e2…) for computer_act, and the open windows. Default: the window in front. For desktop apps and the user's own browser; pages you build or test go in the preview browser. Refs change with each snapshot.",
    parameters: ComputerSnapshotInput,
    success: ComputerSnapshotResult,
    failure: ComputerToolFailure,
    dependencies,
  })
    .annotate(Tool.Title, "Read computer window")
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(Tool.Idempotent, true),
);

export const ComputerScreenshotTool = computerTool(
  Tool.make("computer_screenshot", {
    description:
      "See the user's screen as an image. x and y in computer_act are pixels in your latest screenshot. Pass window to crop to one app for detail. Use it when a snapshot shows few controls, to check how things look, or to click what has no ref.",
    parameters: ComputerScreenshotInput,
    success: ComputerScreenshotResult,
    failure: ComputerToolFailure,
    dependencies,
  })
    .annotate(Tool.Title, "Screenshot computer")
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(Tool.Idempotent, true),
);

const ComputerActTool = computerTool(
  Tool.make("computer_act", {
    description:
      "Use a desktop app as the user would. Target a ref from computer_snapshot, or x and y from computer_screenshot. Actions: click, double_click, triple_click, right_click, middle_click, hover, drag (to toRef or toX/toY), scroll, type, key, focus, set_value, select, wait. Look again after acting. On user_active or user_took_over the user is using the computer: wait, look again, and never fight them for it. Ask the user before buying, sending, deleting or signing in.",
    parameters: ComputerActInput,
    success: ComputerActResult,
    failure: ComputerToolFailure,
    dependencies,
  })
    .annotate(Tool.Title, "Use computer")
    .annotate(Tool.Readonly, false)
    .annotate(Tool.Destructive, true)
    .annotate(Tool.Idempotent, false),
);

const ComputerAppsTool = computerTool(
  Tool.make("computer_apps", {
    description:
      "Apps on the user's computer. windows: list open windows. installed: find installed apps by query. open: start an app by name, or open a file, folder or URL. focus: bring a window to the front. close: close a window (it may ask to save).",
    parameters: ComputerAppsInput,
    success: ComputerAppsResult,
    failure: ComputerToolFailure,
    dependencies,
  })
    .annotate(Tool.Title, "Manage computer apps")
    .annotate(Tool.Readonly, false)
    .annotate(Tool.Destructive, true)
    .annotate(Tool.Idempotent, false),
);

export const ComputerStandardToolkit = Toolkit.make(
  ComputerSnapshotTool,
  ComputerActTool,
  ComputerAppsTool,
);

export const ComputerScreenshotToolkit = Toolkit.make(ComputerScreenshotTool);

export const ComputerToolkit = Toolkit.make(
  ComputerSnapshotTool,
  ComputerScreenshotTool,
  ComputerActTool,
  ComputerAppsTool,
);
