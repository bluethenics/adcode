import {
  HardwareDesign,
  HardwareExportFormat,
  HardwarePartCategory,
  HardwarePatchOp,
  HardwareSimulationStimulus,
  HardwareTemplateId,
  OrchestratorMcpFailure,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as HardwareLabService from "../../../hardware/HardwareLabService.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

export const HARDWARE_READ_ACTIONS = ["catalog", "list", "read", "verify"] as const;

const HardwareStudioTool = Tool.make("hw_studio", {
  description:
    "Token-efficient 3D Hardware & CAD/PCB builder + verifier for *.adhw.json files. Use instead of raw Three.js/OpenSCAD scripts. Actions: catalog (compact parts/pins list; filter with category/query), list (workspace builds + starter templates), create (new build from template or inline design), read (compact ~150-token summary; full:true for JSON), patch (incremental add_parts/update_parts/remove_parts/add_connections/remove_connections/connect_bus/auto_enclose/add_tests + automatic ERC/3D collision/test verification), verify (run ERC, 3D clearances, power budget, and stimulus tests), export (stl, obj, bom_csv, kicad_net, svg_schematic).",
  parameters: Schema.Struct({
    action: Schema.Literals([...HARDWARE_READ_ACTIONS, "create", "patch", "export"]),
    file: Schema.optional(TrimmedNonEmptyString),
    template: Schema.optional(HardwareTemplateId),
    name: Schema.optional(TrimmedNonEmptyString),
    design: Schema.optional(HardwareDesign),
    ops: Schema.optional(Schema.Array(HardwarePatchOp)),
    stimulus: Schema.optional(HardwareSimulationStimulus),
    format: Schema.optional(HardwareExportFormat),
    outFile: Schema.optional(TrimmedNonEmptyString),
    category: Schema.optional(HardwarePartCategory),
    query: Schema.optional(Schema.String),
    full: Schema.optional(Schema.Boolean),
  }),
  success: Schema.Struct({
    file: Schema.optional(Schema.String),
    summary: Schema.String,
    passed: Schema.optional(Schema.Boolean),
    score: Schema.optional(Schema.Int),
    errors: Schema.optional(Schema.Int),
    warnings: Schema.optional(Schema.Int),
    design: Schema.optional(HardwareDesign),
    writtenPath: Schema.optional(Schema.String),
    bytes: Schema.optional(Schema.Int),
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    HardwareLabService.HardwareLabService,
    ThreadManagementService.ThreadManagementService,
    ProjectService.ProjectService,
  ],
})
  .annotate(Tool.Title, "3D Hardware Lab")
  .annotate(Tool.Destructive, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenWhileHardwareLabOff);

export const HardwareToolkit = Toolkit.make(HardwareStudioTool);
