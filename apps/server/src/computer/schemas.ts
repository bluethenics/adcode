import * as Schema from "effect/Schema";

import * as ToolFailures from "../mcp/ToolFailures.ts";

/** Every code a computer use failure reports; analytics counts these and nothing else. */
export const COMPUTER_USE_FAILURE_CODES = [
  "bad_request",
  "desktop_locked",
  "no_interactive_desktop",
  "own_window",
  "elevated_window",
  "user_active",
  "user_took_over",
  "stale_ref",
  "element_offscreen",
  "element_disabled",
  "element_readonly",
  "element_not_found",
  "pattern_unsupported",
  "window_not_found",
  "focus_failed",
  "app_not_found",
  "launch_failed",
  "timeout",
  "input_blocked",
  "capture_failed",
  "helper_error",
  "helper_unavailable",
  "unsupported_platform",
  "desktop_in_use",
  "computer_access_off",
  "no_screenshot",
] as const;
export const ComputerUseFailureCode = Schema.Literals(COMPUTER_USE_FAILURE_CODES);
export type ComputerUseFailureCode = typeof ComputerUseFailureCode.Type;

/** The helper's code if it is one of ours; anything else counts as a helper error. */
export const toFailureCode = (value: string): ComputerUseFailureCode =>
  COMPUTER_USE_FAILURE_CODES.find((code) => code === value) ?? "helper_error";

export class ComputerUseError extends Schema.TaggedError<ComputerUseError>()("ComputerUseError", {
  code: ComputerUseFailureCode,
  detail: Schema.String,
}) {
  override get message(): string {
    return this.detail;
  }

  get [ToolFailures.FailureCode](): string {
    return toFailureCode(this.code);
  }
}

const WindowId = Schema.Number.annotate({
  description: "A window id from computer_snapshot or computer_apps.",
});

export const ComputerWindowSummary = Schema.Struct({
  id: Schema.Number,
  app: Schema.String,
  title: Schema.String,
  foreground: Schema.optional(Schema.Boolean),
  minimized: Schema.optional(Schema.Boolean),
  elevated: Schema.optional(Schema.Boolean),
  adcode: Schema.optional(Schema.Boolean),
});
export type ComputerWindowSummary = typeof ComputerWindowSummary.Type;

export const ComputerSnapshotInput = Schema.Struct({
  window: Schema.optional(
    WindowId.annotate({ description: "Window to read. Default: the one in front." }),
  ),
});
export type ComputerSnapshotInput = typeof ComputerSnapshotInput.Type;

export const ComputerSnapshotResult = Schema.Struct({
  window: Schema.optional(ComputerWindowSummary),
  tree: Schema.optional(Schema.String),
  refs: Schema.optional(Schema.Number),
  truncated: Schema.optional(Schema.Boolean),
  focused: Schema.optional(Schema.String),
  windows: Schema.Array(ComputerWindowSummary),
  note: Schema.optional(Schema.String),
});
export type ComputerSnapshotResult = typeof ComputerSnapshotResult.Type;

export const ComputerScreenshotInput = Schema.Struct({
  window: Schema.optional(
    WindowId.annotate({ description: "Crop to this window for more detail." }),
  ),
  display: Schema.optional(
    Schema.Int.annotate({
      description: "Display index. Default: the one with the window in front.",
    }),
  ),
});
export type ComputerScreenshotInput = typeof ComputerScreenshotInput.Type;

export const ComputerScreenshotResult = Schema.Struct({
  screenshot: Schema.Struct({
    mimeType: Schema.Literals(["image/jpeg", "image/png"]),
    data: Schema.String,
    width: Schema.Int,
    height: Schema.Int,
  }),
  display: Schema.Int,
  window: Schema.optional(ComputerWindowSummary),
});
export type ComputerScreenshotResult = typeof ComputerScreenshotResult.Type;

export const COMPUTER_ACT_ACTIONS = [
  "click",
  "double_click",
  "triple_click",
  "right_click",
  "middle_click",
  "hover",
  "drag",
  "scroll",
  "type",
  "key",
  "focus",
  "set_value",
  "select",
  "wait",
] as const;
export const ComputerActAction = Schema.Literals(COMPUTER_ACT_ACTIONS);

const Pixel = Schema.Number.annotate({ description: "Pixel in the latest computer_screenshot." });

export const ComputerActInput = Schema.Struct({
  action: ComputerActAction,
  ref: Schema.optional(
    Schema.String.annotate({
      description: "Element ref from the latest computer_snapshot, e.g. e12.",
    }),
  ),
  x: Schema.optional(Pixel),
  y: Schema.optional(Pixel),
  toRef: Schema.optional(Schema.String.annotate({ description: "drag: end element." })),
  toX: Schema.optional(Pixel),
  toY: Schema.optional(Pixel),
  text: Schema.optional(
    Schema.String.check(Schema.isMaxLength(20_000)).annotate({
      description: "type, set_value: the text. select: the option's name.",
    }),
  ),
  keys: Schema.optional(
    Schema.String.check(Schema.isMaxLength(200)).annotate({
      description: "key: a combo like ctrl+s, or several separated by spaces: 'ctrl+a delete'.",
    }),
  ),
  clear: Schema.optional(
    Schema.Boolean.annotate({ description: "type: replace the field's text." }),
  ),
  submit: Schema.optional(Schema.Boolean.annotate({ description: "type: press Enter after." })),
  direction: Schema.optional(Schema.Literals(["up", "down", "left", "right"])),
  amount: Schema.optional(Schema.Int.annotate({ description: "scroll: notches, default 3." })),
  window: Schema.optional(
    WindowId.annotate({
      description: "key, type without ref: bring this window to the front first.",
    }),
  ),
  input: Schema.optional(
    Schema.Literals(["auto", "mouse", "keyboard", "pattern"]).annotate({
      description: "auto (default) uses accessibility where it is safe, else real input.",
    }),
  ),
  ms: Schema.optional(Schema.Int.annotate({ description: "wait: milliseconds, up to 10000." })),
});
export type ComputerActInput = typeof ComputerActInput.Type;

export const ComputerActResult = Schema.Struct({
  method: Schema.String,
  target: Schema.optional(Schema.String),
  foreground: Schema.optional(ComputerWindowSummary),
});
export type ComputerActResult = typeof ComputerActResult.Type;

export const COMPUTER_APPS_ACTIONS = ["windows", "installed", "open", "focus", "close"] as const;

export const ComputerAppsInput = Schema.Struct({
  action: Schema.Literals(COMPUTER_APPS_ACTIONS),
  target: Schema.optional(
    Schema.String.check(Schema.isMaxLength(2_000)).annotate({
      description: "open: an installed app's name, a file or folder path, or a URL.",
    }),
  ),
  arguments: Schema.optional(Schema.String.check(Schema.isMaxLength(2_000))),
  window: Schema.optional(WindowId.annotate({ description: "focus, close: the window." })),
  query: Schema.optional(
    Schema.String.check(Schema.isMaxLength(200)).annotate({
      description: "installed: part of an app's name.",
    }),
  ),
});
export type ComputerAppsInput = typeof ComputerAppsInput.Type;

export const ComputerAppsResult = Schema.Struct({
  windows: Schema.optional(Schema.Array(ComputerWindowSummary)),
  apps: Schema.optional(Schema.Array(Schema.String)),
  total: Schema.optional(Schema.Number),
  window: Schema.optional(ComputerWindowSummary),
  app: Schema.optional(Schema.String),
  closed: Schema.optional(Schema.Boolean),
  note: Schema.optional(Schema.String),
});
export type ComputerAppsResult = typeof ComputerAppsResult.Type;
