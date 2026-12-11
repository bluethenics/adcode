import {
  HARDWARE_DESIGN_EXTENSION,
  HardwareDesign,
  HardwareLabError,
  type HardwareCreateFromTemplateInput,
  type HardwareDesignBundle,
  type HardwareDesignListItem,
  type HardwareExportInput,
  type HardwareExportResult,
  type HardwareListInput,
  type HardwareListResult,
  type HardwarePatchInput,
  type HardwareReadInput,
  type HardwareSaveInput,
  type HardwareVerifyInput,
  type HardwareVerificationReport,
} from "@t3tools/contracts";
import {
  HARDWARE_TEMPLATE_SUMMARIES,
  applyHardwarePatch,
  createDesignFromTemplate,
  exportHardwareDesign,
  verifyHardwareDesign,
} from "@t3tools/shared/hardware";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerSettings from "../serverSettings.ts";

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".t3",
  "dist",
  "build",
  "target",
  ".next",
  ".turbo",
  ".cache",
]);

const MAX_SCAN_DEPTH = 4;
const MAX_DESIGNS = 64;

const designJsonCodec = Schema.fromJsonString(HardwareDesign, { space: 2 });
const decodeDesignJson = Schema.decodeUnknownEffect(designJsonCodec);
const encodeDesignJson = Schema.encodeEffect(designJsonCodec);

const toPosixRelative = (pathApi: Path.Path, root: string, absolutePath: string): string =>
  pathApi.relative(root, absolutePath).replaceAll("\\", "/");

const isWithinRoot = (pathApi: Path.Path, root: string, target: string): boolean => {
  const rel = pathApi.relative(root, target);
  return rel !== "" && !rel.startsWith("..") && !pathApi.isAbsolute(rel);
};

const slugifyName = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "hardware-build";

export class HardwareLabService extends Context.Service<
  HardwareLabService,
  {
    readonly list: (
      input: HardwareListInput,
    ) => Effect.Effect<HardwareListResult, HardwareLabError>;
    readonly read: (
      input: HardwareReadInput,
    ) => Effect.Effect<HardwareDesignBundle, HardwareLabError>;
    readonly save: (
      input: HardwareSaveInput,
    ) => Effect.Effect<HardwareDesignBundle, HardwareLabError>;
    readonly patch: (
      input: HardwarePatchInput,
    ) => Effect.Effect<HardwareDesignBundle, HardwareLabError>;
    readonly createFromTemplate: (
      input: HardwareCreateFromTemplateInput,
    ) => Effect.Effect<HardwareDesignBundle, HardwareLabError>;
    readonly verify: (
      input: HardwareVerifyInput,
    ) => Effect.Effect<HardwareVerificationReport, HardwareLabError>;
    readonly exportDesign: (
      input: HardwareExportInput,
    ) => Effect.Effect<HardwareExportResult, HardwareLabError>;
  }
>()("adcode-studio/hardware/HardwareLabService") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const pathApi = yield* Path.Path;
  const serverSettings = yield* ServerSettings.ServerSettingsService;

  const assertEnabled = Effect.fnUntraced(function* () {
    const settings = yield* serverSettings.getSettings.pipe(
      Effect.mapError(
        (cause) =>
          new HardwareLabError({
            code: "io_error",
            message: "Could not read server settings for 3D Hardware Lab.",
            cause,
          }),
      ),
    );
    if (!settings.hardwareLabEnabled) {
      return yield* new HardwareLabError({
        code: "disabled",
        message: "3D Hardware Lab is turned off. Enable it in Settings → Labs → 3D Hardware Lab.",
      });
    }
  });

  const resolveContainedPath = Effect.fnUntraced(function* (
    cwd: string,
    relativePath: string,
    requireDesignExt: boolean,
  ) {
    const normalizedRoot = pathApi.resolve(cwd);
    const trimmed = relativePath.trim().replaceAll("\\", "/");
    if (trimmed.length === 0 || pathApi.isAbsolute(trimmed)) {
      return yield* new HardwareLabError({
        code: "invalid_path",
        message: `Path "${relativePath}" must be relative to the workspace root.`,
      });
    }
    if (requireDesignExt && !trimmed.toLowerCase().endsWith(HARDWARE_DESIGN_EXTENSION)) {
      return yield* new HardwareLabError({
        code: "invalid_path",
        message: `Hardware design paths must end with "${HARDWARE_DESIGN_EXTENSION}".`,
      });
    }
    const target = pathApi.resolve(normalizedRoot, trimmed);
    if (!isWithinRoot(pathApi, normalizedRoot, target)) {
      return yield* new HardwareLabError({
        code: "invalid_path",
        message: `Path "${relativePath}" escapes the workspace root.`,
      });
    }
    return {
      root: normalizedRoot,
      absolutePath: target,
      relativePath: toPosixRelative(pathApi, normalizedRoot, target),
    };
  });

  const readDesignFile = Effect.fnUntraced(function* (absolutePath: string, relativePath: string) {
    const exists = yield* fs.exists(absolutePath).pipe(
      Effect.mapError(
        (cause) =>
          new HardwareLabError({
            code: "io_error",
            message: `Failed checking "${relativePath}".`,
            cause,
          }),
      ),
    );
    if (!exists) {
      return yield* new HardwareLabError({
        code: "not_found",
        message: `Hardware design "${relativePath}" was not found.`,
      });
    }
    const raw = yield* fs.readFileString(absolutePath).pipe(
      Effect.mapError(
        (cause) =>
          new HardwareLabError({
            code: "io_error",
            message: `Failed reading "${relativePath}".`,
            cause,
          }),
      ),
    );
    return yield* decodeDesignJson(raw).pipe(
      Effect.mapError(
        (cause) =>
          new HardwareLabError({
            code: "invalid_design",
            message: `Hardware design "${relativePath}" is not valid ADHW JSON.`,
            cause,
          }),
      ),
    );
  });

  const writeDesignFile = Effect.fnUntraced(function* (
    absolutePath: string,
    relativePath: string,
    design: HardwareDesign,
  ) {
    const dir = pathApi.dirname(absolutePath);
    yield* fs.makeDirectory(dir, { recursive: true }).pipe(
      Effect.mapError(
        (cause) =>
          new HardwareLabError({
            code: "io_error",
            message: `Failed creating directory for "${relativePath}".`,
            cause,
          }),
      ),
    );
    const encoded = yield* encodeDesignJson(design).pipe(
      Effect.mapError(
        (cause) =>
          new HardwareLabError({
            code: "invalid_design",
            message: `Failed encoding "${relativePath}".`,
            cause,
          }),
      ),
    );
    const serialized = `${encoded}\n`;
    yield* fs.writeFileString(absolutePath, serialized).pipe(
      Effect.mapError(
        (cause) =>
          new HardwareLabError({
            code: "io_error",
            message: `Failed writing "${relativePath}".`,
            cause,
          }),
      ),
    );
    const report = verifyHardwareDesign(design);
    return {
      relativePath,
      design,
      report,
    } satisfies HardwareDesignBundle;
  });

  const list = Effect.fn("HardwareLabService.list")(function* (input: HardwareListInput) {
    yield* assertEnabled();
    const root = pathApi.resolve(input.cwd);
    const found: HardwareDesignListItem[] = [];

    const scanDir = Effect.fnUntraced(function* (
      dir: string,
      depth: number,
    ): Effect.fn.Return<void, never> {
      if (depth > MAX_SCAN_DEPTH || found.length >= MAX_DESIGNS) return;
      const entries = yield* fs.readDirectory(dir).pipe(Effect.orElseSucceed(() => []));
      for (const name of entries) {
        if (found.length >= MAX_DESIGNS) break;
        if (IGNORED_DIRS.has(name)) continue;
        const full = pathApi.join(dir, name);
        const stat = yield* fs.stat(full).pipe(Effect.orElseSucceed(() => null));
        if (!stat) continue;
        if (stat.type === "Directory") {
          if (!name.startsWith(".") || name === ".adcode") {
            yield* scanDir(full, depth + 1);
          }
        } else if (stat.type === "File" && name.toLowerCase().endsWith(HARDWARE_DESIGN_EXTENSION)) {
          const raw = yield* fs.readFileString(full).pipe(Effect.orElseSucceed(() => null));
          if (raw === null) continue;
          const parsed = yield* decodeDesignJson(raw).pipe(Effect.option);
          if (Option.isNone(parsed)) continue;
          const design = parsed.value;
          const updatedAtMs = Option.isSome(stat.mtime)
            ? stat.mtime.value.getTime()
            : yield* Clock.currentTimeMillis;
          found.push({
            relativePath: toPosixRelative(pathApi, root, full),
            name: design.name,
            ...(design.description !== undefined ? { description: design.description } : {}),
            partCount: design.parts.length,
            connectionCount: design.connections.length,
            updatedAtMs,
          });
        }
      }
    });

    yield* scanDir(root, 0);
    found.sort(
      (a, b) => b.updatedAtMs - a.updatedAtMs || a.relativePath.localeCompare(b.relativePath),
    );

    return {
      designs: found,
      templates: HARDWARE_TEMPLATE_SUMMARIES,
    } satisfies HardwareListResult;
  });

  const read = Effect.fn("HardwareLabService.read")(function* (input: HardwareReadInput) {
    yield* assertEnabled();
    const resolved = yield* resolveContainedPath(input.cwd, input.relativePath, true);
    const design = yield* readDesignFile(resolved.absolutePath, resolved.relativePath);
    const report = verifyHardwareDesign(design);
    return {
      relativePath: resolved.relativePath,
      design,
      report,
    } satisfies HardwareDesignBundle;
  });

  const save = Effect.fn("HardwareLabService.save")(function* (input: HardwareSaveInput) {
    yield* assertEnabled();
    const resolved = yield* resolveContainedPath(input.cwd, input.relativePath, true);
    return yield* writeDesignFile(resolved.absolutePath, resolved.relativePath, input.design);
  });

  const patch = Effect.fn("HardwareLabService.patch")(function* (input: HardwarePatchInput) {
    yield* assertEnabled();
    const resolved = yield* resolveContainedPath(input.cwd, input.relativePath, true);
    const existing = yield* readDesignFile(resolved.absolutePath, resolved.relativePath);
    const updated = applyHardwarePatch(existing, input.ops);
    return yield* writeDesignFile(resolved.absolutePath, resolved.relativePath, updated);
  });

  const createFromTemplate = Effect.fn("HardwareLabService.createFromTemplate")(function* (
    input: HardwareCreateFromTemplateInput,
  ) {
    yield* assertEnabled();
    const design = createDesignFromTemplate(input.templateId, input.name);
    let relPath = input.relativePath;
    if (!relPath) {
      const baseSlug = slugifyName(input.name ?? design.name);
      const root = pathApi.resolve(input.cwd);
      let candidate = `hardware/${baseSlug}${HARDWARE_DESIGN_EXTENSION}`;
      for (let suffix = 2; suffix < 100; suffix++) {
        const exists = yield* fs
          .exists(pathApi.resolve(root, candidate))
          .pipe(Effect.orElseSucceed(() => false));
        if (!exists) break;
        candidate = `hardware/${baseSlug}-${suffix}${HARDWARE_DESIGN_EXTENSION}`;
      }
      relPath = candidate;
    }
    const resolved = yield* resolveContainedPath(input.cwd, relPath, true);
    return yield* writeDesignFile(resolved.absolutePath, resolved.relativePath, design);
  });

  const verify = Effect.fn("HardwareLabService.verify")(function* (input: HardwareVerifyInput) {
    yield* assertEnabled();
    const resolved = yield* resolveContainedPath(input.cwd, input.relativePath, true);
    const design = yield* readDesignFile(resolved.absolutePath, resolved.relativePath);
    return verifyHardwareDesign(design, input.stimulus);
  });

  const exportDesign = Effect.fn("HardwareLabService.exportDesign")(function* (
    input: HardwareExportInput,
  ) {
    yield* assertEnabled();
    const resolved = yield* resolveContainedPath(input.cwd, input.relativePath, true);
    const design = yield* readDesignFile(resolved.absolutePath, resolved.relativePath);
    const exported = exportHardwareDesign(design, input.format);

    if (input.writeToRelativePath) {
      const outResolved = yield* resolveContainedPath(input.cwd, input.writeToRelativePath, false);
      yield* fs.makeDirectory(pathApi.dirname(outResolved.absolutePath), { recursive: true }).pipe(
        Effect.mapError(
          (cause) =>
            new HardwareLabError({
              code: "io_error",
              message: `Failed creating directory for export "${outResolved.relativePath}".`,
              cause,
            }),
        ),
      );
      yield* fs.writeFileString(outResolved.absolutePath, exported.content).pipe(
        Effect.mapError(
          (cause) =>
            new HardwareLabError({
              code: "io_error",
              message: `Failed writing export "${outResolved.relativePath}".`,
              cause,
            }),
        ),
      );
      return {
        ...exported,
        writtenPath: outResolved.relativePath,
      } satisfies HardwareExportResult;
    }

    return exported;
  });

  return HardwareLabService.of({
    list,
    read,
    save,
    patch,
    createFromTemplate,
    verify,
    exportDesign,
  });
});

export const layer = Layer.effect(HardwareLabService, make);
