import { OrchestratorMcpFailure, type HardwareLabError } from "@t3tools/contracts";
import { formatCompactCatalog, formatCompactDesignSummary } from "@t3tools/shared/hardware";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as HardwareLabService from "../../../hardware/HardwareLabService.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller } from "../../threadAccess.ts";
import { HARDWARE_READ_ACTIONS, HardwareToolkit } from "./tools.ts";

const invalid = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

const toMcpFailure = (error: HardwareLabError) =>
  new OrchestratorMcpFailure({
    code:
      error.code === "disabled"
        ? "capability_denied"
        : error.code === "io_error"
          ? "orchestration_error"
          : "invalid_request",
    message: error.message,
  });

const isReadAction = (action: string): action is (typeof HARDWARE_READ_ACTIONS)[number] =>
  (HARDWARE_READ_ACTIONS as ReadonlyArray<string>).includes(action);

const resolveCallerCwd = Effect.fn("HardwareToolkit.resolveCallerCwd")(function* () {
  const { caller } = yield* loadCaller();
  if (!caller) {
    return yield* new OrchestratorMcpFailure({
      code: "thread_credential_required",
      message: "hw_studio needs an active thread workspace.",
    });
  }
  if (caller.worktreePath) {
    return caller.worktreePath;
  }
  const projects = yield* ProjectService.ProjectService;
  const projectOption = yield* projects.getById(caller.projectId).pipe(
    Effect.mapError(
      () =>
        new OrchestratorMcpFailure({
          code: "orchestration_error",
          message: "Could not resolve the thread's project workspace.",
        }),
    ),
  );
  if (Option.isNone(projectOption)) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "The thread's project was not found.",
    });
  }
  return projectOption.value.workspaceRoot;
});

export const layer = McpToolAccess.toLayer(HardwareToolkit, {
  hw_studio: McpToolAccess.either(
    (input) => isReadAction(input.action),
    McpToolAccess.readsAsCaller((input) =>
      Effect.gen(function* () {
        if (input.action === "catalog") {
          return {
            summary: formatCompactCatalog({
              category: input.category,
              query: input.query,
            }),
          };
        }
        const cwd = yield* resolveCallerCwd();
        const service = yield* HardwareLabService.HardwareLabService;

        if (input.action === "list") {
          const listing = yield* service.list({ cwd }).pipe(Effect.mapError(toMcpFailure));
          const designLines =
            listing.designs.length > 0
              ? listing.designs.map(
                  (d) =>
                    `  ${d.relativePath}: ${d.name} (${d.partCount} parts, ${d.connectionCount} nets)`,
                )
              : ["  (none yet: call create with template or design)"];
          const templateLines = listing.templates.map(
            (t) => `  ${t.id}: ${t.name} [${t.category}] (${t.partCount} parts)`,
          );
          return {
            summary: ["Workspace builds:", ...designLines, "Templates:", ...templateLines].join(
              "\n",
            ),
          };
        }

        if (!input.file) {
          return yield* invalid(
            `Action "${input.action}" requires \`file\` (e.g. "hardware/device.adhw.json").`,
          );
        }

        if (input.action === "read") {
          const bundle = yield* service
            .read({ cwd, relativePath: input.file })
            .pipe(Effect.mapError(toMcpFailure));
          return {
            file: bundle.relativePath,
            summary: formatCompactDesignSummary(bundle.design, bundle.report),
            passed: bundle.report.passed,
            score: bundle.report.score,
            errors: bundle.report.errors,
            warnings: bundle.report.warnings,
            ...(input.full ? { design: bundle.design } : {}),
          };
        }

        const report = yield* service
          .verify({
            cwd,
            relativePath: input.file,
            ...(input.stimulus !== undefined ? { stimulus: input.stimulus } : {}),
          })
          .pipe(Effect.mapError(toMcpFailure));
        const issueLines = report.issues.map(
          (i) =>
            `  [${i.severity.toUpperCase()} ${i.code}] ${i.message}${i.suggestedFix ? ` -> ${i.suggestedFix}` : ""}`,
        );
        const testLines = report.testResults.map(
          (t) => `  [${t.passed ? "PASS" : "FAIL"}] ${t.name}: ${t.details.join("; ")}`,
        );
        return {
          file: input.file,
          summary: [
            report.summary,
            ...(issueLines.length > 0 ? ["Issues:", ...issueLines] : ["Issues: none"]),
            ...(testLines.length > 0 ? ["Tests:", ...testLines] : []),
          ].join("\n"),
          passed: report.passed,
          score: report.score,
          errors: report.errors,
          warnings: report.warnings,
        };
      }),
    ),
    McpToolAccess.actsAsCaller((input) =>
      Effect.gen(function* () {
        const cwd = yield* resolveCallerCwd();
        const service = yield* HardwareLabService.HardwareLabService;

        if (input.action === "create") {
          if (input.design) {
            const targetFile = input.file ?? "hardware/build.adhw.json";
            const bundle = yield* service
              .save({ cwd, relativePath: targetFile, design: input.design })
              .pipe(Effect.mapError(toMcpFailure));
            return {
              file: bundle.relativePath,
              summary: formatCompactDesignSummary(bundle.design, bundle.report),
              passed: bundle.report.passed,
              score: bundle.report.score,
              errors: bundle.report.errors,
              warnings: bundle.report.warnings,
            };
          }
          const bundle = yield* service
            .createFromTemplate({
              cwd,
              templateId: input.template ?? "blank-pcb",
              ...(input.file !== undefined ? { relativePath: input.file } : {}),
              ...(input.name !== undefined ? { name: input.name } : {}),
            })
            .pipe(Effect.mapError(toMcpFailure));
          return {
            file: bundle.relativePath,
            summary: formatCompactDesignSummary(bundle.design, bundle.report),
            passed: bundle.report.passed,
            score: bundle.report.score,
            errors: bundle.report.errors,
            warnings: bundle.report.warnings,
          };
        }

        if (input.action === "patch") {
          if (!input.file) {
            return yield* invalid('Action "patch" requires `file`.');
          }
          if (!input.ops || input.ops.length === 0) {
            return yield* invalid('Action "patch" requires a non-empty `ops` array.');
          }
          const bundle = yield* service
            .patch({ cwd, relativePath: input.file, ops: input.ops })
            .pipe(Effect.mapError(toMcpFailure));
          return {
            file: bundle.relativePath,
            summary: formatCompactDesignSummary(bundle.design, bundle.report),
            passed: bundle.report.passed,
            score: bundle.report.score,
            errors: bundle.report.errors,
            warnings: bundle.report.warnings,
          };
        }

        if (!input.file) {
          return yield* invalid('Action "export" requires `file`.');
        }
        if (!input.format) {
          return yield* invalid(
            'Action "export" requires `format` (stl, obj, bom_csv, kicad_net, svg_schematic).',
          );
        }
        const exported = yield* service
          .exportDesign({
            cwd,
            relativePath: input.file,
            format: input.format,
            writeToRelativePath:
              input.outFile ??
              `hardware/exports/${input.format === "bom_csv" ? "bom.csv" : input.format === "kicad_net" ? "netlist.net" : input.format === "svg_schematic" ? "schematic.svg" : `model.${input.format}`}`,
          })
          .pipe(Effect.mapError(toMcpFailure));
        return {
          file: input.file,
          writtenPath: exported.writtenPath,
          bytes: exported.bytes,
          summary: `Exported ${exported.format} (${exported.bytes} bytes) to ${exported.writtenPath ?? exported.filename}`,
        };
      }),
    ),
  ),
});
