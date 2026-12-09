import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ProjectService.ProjectService,
  ],
};

export const TeamToolkit = Toolkit.make(
  Tool.make("adcode_team_status", {
    ...shared,
    description:
      "Who else is working in this repository, on which files and branch, what they finished lately, and notes left for this person. Read it before starting work that could overlap a teammate's. Says so plainly when the person has no teammates yet.",
    success: Schema.Struct({ team: Schema.String }),
  })
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
  Tool.make("adcode_team_note", {
    ...shared,
    description:
      "Leave a short note for the team, shown to every teammate and their agents: what you are taking on, what you finished, or what they should know. Optionally for one teammate, by the id adcode_team_status gave. The person must already be on the team.",
    parameters: Schema.Struct({
      text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(600)),
      to: Schema.optional(Schema.String.check(Schema.isMaxLength(120))),
    }),
    success: Schema.Struct({ posted: Schema.Boolean }),
  })
    .annotate(Tool.Readonly, false)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
);
