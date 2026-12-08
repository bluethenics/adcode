import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const MemoryKind = Schema.Literals(["decision", "convention", "preference", "session"]);

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ProjectService.ProjectService,
  ],
};

export const MemoryToolkit = Toolkit.make(
  Tool.make("adcode_memory_context", {
    ...shared,
    description:
      "The digest of what this project's shared memory already knows (decisions, conventions, preferences, recent sessions). Read it first, before asking the user something an earlier agent may have recorded.",
    success: Schema.Struct({ context: Schema.String }),
  })
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
  Tool.make("adcode_memory_search", {
    ...shared,
    description:
      "Full-text search of the project's shared memory. Every agent in this project reads it.",
    parameters: Schema.Struct({
      query: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(300)),
      kind: Schema.optional(MemoryKind),
      limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
    }),
    success: Schema.Struct({
      hits: Schema.Array(
        Schema.Struct({
          name: Schema.String,
          type: MemoryKind,
          description: Schema.String,
          snippet: Schema.String,
        }),
      ),
    }),
  })
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
  Tool.make("adcode_memory_read", {
    ...shared,
    description: "Read one memory in full by name.",
    parameters: Schema.Struct({ name: Schema.String.check(Schema.isMinLength(1)) }),
    success: Schema.Struct({
      name: Schema.String,
      type: MemoryKind,
      description: Schema.String,
      created: Schema.String,
      agents: Schema.Array(Schema.String),
      body: Schema.String,
    }),
  })
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
  Tool.make("adcode_memory_write", {
    ...shared,
    description:
      "Record one fact worth keeping for every agent that works here next: a decision and why, a convention, a preference. One fact per memory, short kebab-case name; an existing name is replaced. Use type `session` to log what you just did so the next agent skips your dead ends. Never store secrets.",
    parameters: Schema.Struct({
      name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
      description: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(300)),
      type: MemoryKind,
      body: Schema.String.check(Schema.isMaxLength(20_000)),
    }),
    success: Schema.Struct({ name: Schema.String, type: MemoryKind }),
  })
    .annotate(Tool.Readonly, false)
    .annotate(Tool.Destructive, false)
    .annotate(Tool.Idempotent, true)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
);
