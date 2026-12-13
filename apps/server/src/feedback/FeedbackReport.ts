import { AgentFeedbackKind, AgentFeedbackTrace } from "@t3tools/contracts";
import { resolveT3McpToolId } from "@t3tools/shared/t3McpToolPresentation";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

// Code points, as the scrubber caps them, so a valid input stays a valid report after redaction.
const FeedbackText = Schema.String.check(Schema.isMaxCodePoints(300));

/** Turns the outline of a requested report covers at least. */
export const FEEDBACK_TRACE_TURNS = 5;

const reportFields = {
  kind: AgentFeedbackKind,
  subject: Schema.String.annotate({
    description: "ADCode tool name, `adcode-studio` command, or `general`.",
  }),
  expected: FeedbackText,
  actual: FeedbackText,
  workaround: FeedbackText.annotate({ description: "What you did instead, or empty." }),
  // Annotate before the default: an annotation after it never reaches the JSON schema.
  userRequested: Schema.Boolean.annotate({ description: "The user asked for this report." }).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(false)),
  ),
};

export const FeedbackInput = Schema.Struct({
  ...reportFields,
  turns: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
    .annotate({
      description: "How many recent turns, counting this one, the problem spans.",
    })
    .pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
});

export const FeedbackTrace = AgentFeedbackTrace;
export type FeedbackTrace = AgentFeedbackTrace;

const storedFields = {
  id: Schema.String,
  threadId: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  source: Schema.Literals(["mcp", "cli"]),
  sent: Schema.Boolean,
};

export const FeedbackReport = Schema.Struct({
  ...reportFields,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace),
});

/** What `t3_feedback` answers: the report, with only the size of what its trace attached. */
export const FeedbackSubmitResult = Schema.Struct({
  ...reportFields,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace.mapFields(Struct.omit(["entries"]))),
});

export const FEEDBACK_AWAITING_APPROVAL_NOTE =
  "The user sees this report in a card and chooses there whether to send it and whether to include the conversation. Nothing is sent until they do, and you will not learn their choice. Do not wait for it or send it another way. Call again only if the user asks to change it; that shows a new card.";

/** What `t3_feedback` answers for a requested report: shown to the user, not yet sent. */
export const FeedbackAwaitingApproval = Schema.Struct({
  status: Schema.Literal("awaiting_approval"),
  note: Schema.String,
});
export type FeedbackAwaitingApproval = typeof FeedbackAwaitingApproval.Type;

export const FEEDBACK_OFF_MESSAGE =
  "Agent feedback is off. Turn it on in ADCode under Settings > Labs, then try again.";

export class FeedbackOffError extends Schema.TaggedError<FeedbackOffError>()(
  "FeedbackOffError",
  {},
) {
  override get message() {
    return FEEDBACK_OFF_MESSAGE;
  }
}

export type FeedbackSource = "mcp" | "cli";

// Requested reports count when their card is shown, unprompted ones when stored.
export const MAX_REPORTS_PER_TURN = 3;
// Reports from no turn, such as `adcode-studio feedback`, have no turn to count in.
export const MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR = 10;

// One machine sends a problem (a subject and the failed call it follows) once in this long, so a
// day's reports of a problem count machines. Repeats are kept here and not sent.
export const REPEAT_REPORT_WINDOW_HOURS = 24;

export class FeedbackLimitError extends Schema.TaggedError<FeedbackLimitError>()(
  "FeedbackLimitError",
  { scope: Schema.Literals(["turn", "hour", "cards"]) },
) {
  override get message() {
    switch (this.scope) {
      case "turn":
        return `This turn already sent ${MAX_REPORTS_PER_TURN} agent feedback reports; nothing was sent.`;
      case "cards":
        return `This turn already showed the user ${MAX_REPORTS_PER_TURN} agent feedback reports to approve; nothing was shown.`;
      case "hour":
        return `This machine already sent ${MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR} agent feedback reports outside a turn in the last hour; nothing was sent.`;
    }
  }
}

export class FeedbackNotRequestedError extends Schema.TaggedError<FeedbackNotRequestedError>()(
  "FeedbackNotRequestedError",
  { source: Schema.Literals(["mcp", "cli"]) },
) {
  override get message() {
    return this.source === "cli"
      ? "Agent feedback is set to When I ask: ask your agent in a thread to send it, so you can approve what is sent."
      : "Agent feedback is set to When I ask: send a report only when the user asks for one.";
  }
}

export class FeedbackStorageError extends Schema.TaggedError<FeedbackStorageError>()(
  "FeedbackStorageError",
  { cause: Schema.Defect() },
) {
  override get message() {
    return "Could not save agent feedback.";
  }
}

/** The MCP client label `adcode-studio feedback` signs in with, so its reports count as `cli`. */
export const FEEDBACK_CLI_CLIENT_LABEL = "adcode-studio feedback cli";

/** Listed `adcode-studio` command paths a report may name. */
const T3_CLI_COMMANDS: ReadonlyArray<string> = [
  "adcode-studio",
  "adcode-studio help",
  "adcode-studio serve",
  "adcode-studio app",
  "adcode-studio pair",
  "adcode-studio auth",
  "adcode-studio auth connect-device",
  "adcode-studio auth connect-device approve",
  "adcode-studio auth connect-device list",
  "adcode-studio auth connect-device revoke",
  "adcode-studio auth pairing",
  "adcode-studio auth pairing create",
  "adcode-studio auth pairing list",
  "adcode-studio auth pairing revoke",
  "adcode-studio auth session",
  "adcode-studio auth session issue",
  "adcode-studio auth session list",
  "adcode-studio auth session revoke",
  "adcode-studio environment",
  "adcode-studio environment name",
  "adcode-studio environment link",
  "adcode-studio environment list",
  "adcode-studio environment unlink",
  "adcode-studio browser",
  "adcode-studio browser setup",
  "adcode-studio project",
  "adcode-studio project add",
  "adcode-studio project remove",
  "adcode-studio project rename",
  "adcode-studio thread",
  "adcode-studio thread list",
  "adcode-studio thread start",
  "adcode-studio thread send",
  "adcode-studio thread show",
  "adcode-studio thread configure",
  "adcode-studio feedback",
  "adcode-studio feedback list",
  "adcode-studio workflow",
  "adcode-studio workflow start",
  "adcode-studio workflow list",
  "adcode-studio workflow show",
  "adcode-studio workflow resume",
  "adcode-studio workflow cancel",
  "adcode-studio workflow signal",
  "adcode-studio workflow withdraw",
  "adcode-studio workflow questions",
  "adcode-studio workflow hooks",
  "adcode-studio workflow store",
  "adcode-studio workflow store list",
  "adcode-studio workflow store set",
  "adcode-studio workflow store delete",
  "adcode-studio up",
  "adcode-studio status",
  "adcode-studio service",
  "adcode-studio service install",
  "adcode-studio service restart",
  "adcode-studio service uninstall",
  "adcode-studio service status",
  "adcode-studio service protect",
  "adcode-studio update",
  "adcode-studio install",
  "adcode-studio uninstall",
  "adcode-studio theme",
  "adcode-studio theme set",
  "adcode-studio theme clear",
  "adcode-studio theme show",
  "adcode-studio trace",
  "adcode-studio trace summary",
  "adcode-studio doctor",
  "adcode-studio policy",
  "adcode-studio policy show",
  "adcode-studio policy check",
  "adcode-studio policy templates",
  "adcode-studio policy settings",
  "adcode-studio triage",
  "adcode-studio connect",
  "adcode-studio connect link",
  "adcode-studio connect login",
  "adcode-studio connect logout",
  "adcode-studio connect publish",
  "adcode-studio connect request",
  "adcode-studio connect request status",
  "adcode-studio connect request cancel",
  "adcode-studio connect status",
  "adcode-studio connect unlink",
];

export type FeedbackInput = typeof FeedbackInput.Type;
export type FeedbackReport = typeof FeedbackReport.Type;

// The shared resolver knows the presented tools; the prefix covers the rest, such as these.
// Codex also registers `t3-code-direct` for ADCode tools it keeps out of Code Mode.
const T3_PREFIX = /^(?:mcp[-_]{1,2})?t3[-_]?code(?:[-_]direct)?(?:_{1,2}|[.:/])/iu;

/** The bare name of a registered ADCode tool however a provider prefixed it, else undefined. */
export const resolveT3ToolName = (name: string, toolNames: ReadonlyArray<string>) => {
  const tool = resolveT3McpToolId(name) ?? name.replace(T3_PREFIX, "");
  if (toolNames.includes(tool)) return tool;
  // OpenCode 2 prefixes tools with `t3-code-<thread>_`, underscores and all: the longest name wins.
  if (!/^t3-code-/iu.test(name)) return undefined;
  return toolNames
    .filter((candidate) => name.endsWith(`_${candidate}`))
    .toSorted((a, b) => b.length - a.length)[0];
};

/**
 * The stored subject: an ADCode tool, a `adcode-studio` command, or `general` for anything else. An agent names
 * what it had trouble with, such as a bundled CLI; refusing that loses the report, and storing it
 * would send its free text.
 */
export const resolveFeedbackSubject = (value: string, toolNames: ReadonlyArray<string>) => {
  const subject = value.trim();
  if (T3_CLI_COMMANDS.includes(subject)) return subject;
  return resolveT3ToolName(subject, toolNames) ?? "general";
};
