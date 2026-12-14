import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import * as Struct from "effect/Struct";
import { RepositoryIdentity, ThreadEnvMode } from "./environment.ts";
import { ModelSelection } from "./modelSelection.ts";
import {
  CommandId,
  ForwardCompatibleUnion,
  isUnknownUnionMember,
  IsoDateTime,
  NonBlankString,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
  TrimmedString,
  type UnknownUnionMember,
} from "./baseSchemas.ts";

const PROJECT_SEARCH_ENTRIES_MAX_LIMIT = 200;
const PROJECT_SEARCH_CONTENTS_MAX_LIMIT = 500;
export const PROJECT_SEARCH_CONTENTS_QUERY_MAX_LENGTH = 256;
const PROJECT_FILE_PATH_MAX_LENGTH = 4096;

export const ProjectScriptIcon = Schema.Literals([
  "play",
  "test",
  "lint",
  "configure",
  "build",
  "debug",
]);
export type ProjectScriptIcon = typeof ProjectScriptIcon.Type;

export const ProjectScript = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  command: TrimmedNonEmptyString,
  icon: ProjectScriptIcon,
  runOnWorktreeCreate: Schema.Boolean,
  runOnSettle: Schema.optional(Schema.Boolean),
  stopOnSettle: Schema.optional(Schema.Boolean),
  async: Schema.optional(Schema.Boolean),
  previewUrl: Schema.optional(TrimmedNonEmptyString),
  autoOpenPreview: Schema.optional(Schema.Boolean),
});
export type ProjectScript = typeof ProjectScript.Type;

export const PROJECT_TRACKED_FOLDERS_MAX = 128;

/**
 * A folder the project works in besides its home folder. Paths are absolute and only mean
 * something on the project's own environment. Git folders get their own history and review.
 */
export const ProjectTrackedFolder = Schema.Struct({
  path: NonBlankString,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(128)),
  /**
   * The server found this repository inside the project folder and keeps the entry in step with
   * the disk. Absent on a folder someone added.
   */
  discovered: Schema.optional(Schema.Boolean),
});
export type ProjectTrackedFolder = typeof ProjectTrackedFolder.Type;

/** The folders a caller adds to a project. Which repositories sit inside it is the server's to say. */
export const ProjectAddedFolders = Schema.Array(
  ProjectTrackedFolder.mapFields(Struct.omit(["discovered"])),
).check(Schema.isMaxLength(PROJECT_TRACKED_FOLDERS_MAX));

export const ProjectTrackedFolders = Schema.Array(ProjectTrackedFolder).check(
  Schema.isMaxLength(PROJECT_TRACKED_FOLDERS_MAX),
);

export const ProjectIconColor = Schema.Literals([
  "gray",
  "red",
  "orange",
  "amber",
  "yellow",
  "lime",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose",
]);
export type ProjectIconColor = typeof ProjectIconColor.Type;

const ProjectLucideIconName = TrimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
);

const ProjectEmoji = TrimmedNonEmptyString.check(Schema.isMaxLength(32));

// Grapheme-count validation belongs to the server command boundary, not snapshot decoding.
export const ProjectMonogramText = TrimmedNonEmptyString.check(
  Schema.isMaxLength(32),
  Schema.isPattern(/^[\p{L}\p{N}][\p{L}\p{N}\p{M}\u200c\u200d]*$/u),
);

const ProjectLucideIcon = Schema.Struct({
  kind: Schema.Literal("lucide"),
  name: ProjectLucideIconName,
  color: ProjectIconColor,
});
const ProjectEmojiIcon = Schema.Struct({
  kind: Schema.Literal("emoji"),
  emoji: ProjectEmoji,
});
const ProjectMonogramIcon = Schema.Struct({
  kind: Schema.Literal("monogram"),
  text: ProjectMonogramText,
  color: ProjectIconColor,
});
export const ProjectFaviconPath = NonBlankString.check(
  Schema.isMaxLength(1024),
  Schema.isPattern(/\.(?:avif|gif|icns|ico|jpe?g|png|svg|webp)$/i),
);
export type ProjectFaviconPath = typeof ProjectFaviconPath.Type;

export const ProjectIconOverride = Schema.Union([
  ProjectLucideIcon,
  ProjectEmojiIcon,
  ProjectMonogramIcon,
]);
export type ProjectIconOverride = typeof ProjectIconOverride.Type;

const ProjectLucideIconWithLegacyMonogram = Schema.Struct({
  ...ProjectLucideIcon.fields,
  monogramText: Schema.optional(ProjectMonogramText),
  monogram: Schema.optional(ProjectMonogramText),
});
const projectIconMembers = [
  ProjectLucideIconWithLegacyMonogram,
  ProjectEmojiIcon,
  ProjectMonogramIcon,
] as const;
type ProjectIconMember = (typeof projectIconMembers)[number]["Type"];

const fromLegacyMonogram = (icon: ProjectIconMember): ProjectIconOverride => {
  if (icon.kind !== "lucide") return icon;
  const text = icon.monogramText ?? icon.monogram;
  return text === undefined
    ? { kind: "lucide", name: icon.name, color: icon.color }
    : { kind: "monogram", text, color: icon.color };
};

export const StoredProjectIcon = Schema.Union(projectIconMembers).pipe(
  Schema.decodeTo(
    Schema.toType(ProjectIconOverride),
    SchemaTransformation.transform<ProjectIconOverride, ProjectIconMember>({
      decode: fromLegacyMonogram,
      encode: (icon) => icon,
    }),
  ),
);

export const ReceivedProjectIcon = ForwardCompatibleUnion(projectIconMembers, "kind").pipe(
  Schema.decodeTo(
    Schema.NullOr(Schema.toType(ProjectIconOverride)),
    SchemaTransformation.transform<
      ProjectIconOverride | null,
      ProjectIconMember | UnknownUnionMember<"kind">
    >({
      decode: (icon) => (isUnknownUnionMember(icon) ? null : fromLegacyMonogram(icon)),
      encode: (icon) => icon as ProjectIconMember,
    }),
  ),
);

export const Project = Schema.Struct({
  id: ProjectId,
  title: TrimmedNonEmptyString,
  workspaceRoot: TrimmedNonEmptyString,
  repositoryIdentity: Schema.optional(Schema.NullOr(RepositoryIdentity)),
  faviconPath: Schema.optional(Schema.NullOr(NonBlankString)),
  projectIcon: Schema.optional(Schema.NullOr(ReceivedProjectIcon)),
  defaultModelSelection: Schema.NullOr(ModelSelection),
  defaultThreadEnvMode: Schema.optional(Schema.NullOr(ThreadEnvMode)),
  // Opt-in because background sync performs network I/O and may move the checkout.
  autoPull: Schema.optional(Schema.Boolean),
  scripts: Schema.Array(ProjectScript),
  // Absent from older servers; that means a single-folder project.
  trackedFolders: Schema.optional(ProjectTrackedFolders),
  pinnedAt: Schema.optional(Schema.NullOr(IsoDateTime)),
  archivedAt: Schema.optional(Schema.NullOr(IsoDateTime)),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
  deletedAt: Schema.NullOr(IsoDateTime),
});
export type Project = typeof Project.Type;

export const ProjectSnapshot = Schema.Struct({
  projects: Schema.Array(Project),
  updatedAt: IsoDateTime,
});
export type ProjectSnapshot = typeof ProjectSnapshot.Type;

export const ProjectCreatePayload = Schema.Struct({
  title: TrimmedNonEmptyString,
  workspaceRoot: TrimmedNonEmptyString,
  createWorkspaceRootIfMissing: Schema.optional(Schema.Boolean),
  defaultModelSelection: Schema.optional(Schema.NullOr(ModelSelection)),
  scripts: Schema.optional(Schema.Array(ProjectScript)),
  trackedFolders: Schema.optional(ProjectAddedFolders),
});
export type ProjectCreatePayload = typeof ProjectCreatePayload.Type;

export const ProjectUpdatePayload = Schema.Struct({
  title: Schema.optional(TrimmedNonEmptyString),
  workspaceRoot: Schema.optional(TrimmedNonEmptyString),
  defaultModelSelection: Schema.optional(Schema.NullOr(ModelSelection)),
  autoPull: Schema.optional(Schema.Boolean),
  projectIcon: Schema.optional(Schema.NullOr(ProjectIconOverride)),
  faviconPath: Schema.optional(Schema.NullOr(NonBlankString)),
  defaultThreadEnvMode: Schema.optional(Schema.NullOr(ThreadEnvMode)),
  scripts: Schema.optional(Schema.Array(ProjectScript)),
  trackedFolders: Schema.optional(
    ProjectAddedFolders.annotate({
      description: "Extra folders by absolute path. Replaces the whole list.",
    }),
  ),
  pinned: Schema.optional(Schema.Boolean),
  archived: Schema.optional(
    Schema.Boolean.annotate({
      description: "Threads and files are kept.",
    }),
  ),
});
export type ProjectUpdatePayload = typeof ProjectUpdatePayload.Type;

export const ProjectMutation = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("project.create"),
    commandId: CommandId,
    projectId: ProjectId,
    ...ProjectCreatePayload.fields,
  }),
  Schema.Struct({
    type: Schema.Literal("project.update"),
    commandId: CommandId,
    projectId: ProjectId,
    ...ProjectUpdatePayload.fields,
    // Applied to the list as the server has it, so two clients' edits do not undo each other.
    trackFolders: Schema.optional(ProjectAddedFolders),
    untrackFolders: Schema.optional(Schema.Array(NonBlankString)),
  }),
  Schema.Struct({
    type: Schema.Literal("project.delete"),
    commandId: CommandId,
    projectId: ProjectId,
    force: Schema.optional(Schema.Boolean),
  }),
]);
export type ProjectMutation = typeof ProjectMutation.Type;

export class ProjectMutationError extends Schema.TaggedError<ProjectMutationError>()(
  "ProjectMutationError",
  {
    commandId: CommandId,
    message: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

export const ProjectEntryKind = Schema.Literals(["file", "directory"]);
export type ProjectEntryKind = typeof ProjectEntryKind.Type;

export const ProjectSearchEntriesInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  query: TrimmedString.check(Schema.isMaxLength(256)),
  limit: PositiveInt.check(Schema.isLessThanOrEqualTo(PROJECT_SEARCH_ENTRIES_MAX_LIMIT)),
  kind: Schema.optional(ProjectEntryKind),
  imageOnly: Schema.optional(Schema.Boolean),
});
export type ProjectSearchEntriesInput = typeof ProjectSearchEntriesInput.Type;

// Paths keep the spaces a file name has, as in the file read and write results.
export const ProjectEntry = Schema.Struct({
  path: Schema.NonEmptyString,
  kind: ProjectEntryKind,
  ignored: Schema.optional(Schema.Boolean),
});
export type ProjectEntry = typeof ProjectEntry.Type;

export const ProjectSearchEntriesResult = Schema.Struct({
  entries: Schema.Array(ProjectEntry),
  truncated: Schema.Boolean,
});
export type ProjectSearchEntriesResult = typeof ProjectSearchEntriesResult.Type;

export const ProjectSearchContentsInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  // Preserve whitespace because it is significant in content queries.
  query: Schema.String.check(
    Schema.isNonEmpty(),
    Schema.isMaxLength(PROJECT_SEARCH_CONTENTS_QUERY_MAX_LENGTH),
  ),
  limit: PositiveInt.check(Schema.isLessThanOrEqualTo(PROJECT_SEARCH_CONTENTS_MAX_LIMIT)),
  caseSensitive: Schema.Boolean,
  wholeWord: Schema.Boolean,
  useRegex: Schema.Boolean,
});
export type ProjectSearchContentsInput = typeof ProjectSearchContentsInput.Type;

export const ProjectContentMatchRange = Schema.Struct({
  start: NonNegativeInt,
  end: NonNegativeInt,
});
export type ProjectContentMatchRange = typeof ProjectContentMatchRange.Type;

export const ProjectContentMatch = Schema.Struct({
  path: Schema.NonEmptyString,
  lineNumber: PositiveInt,
  lineContent: Schema.String,
  matchRanges: Schema.Array(ProjectContentMatchRange),
});
export type ProjectContentMatch = typeof ProjectContentMatch.Type;

export const ProjectSearchContentsResult = Schema.Struct({
  matches: Schema.Array(ProjectContentMatch),
  truncated: Schema.Boolean,
  regexFallbackError: Schema.optional(Schema.String),
});
export type ProjectSearchContentsResult = typeof ProjectSearchContentsResult.Type;

export const ProjectListEntriesInput = Schema.Struct({
  cwd: NonBlankString,
  directoryPath: Schema.optional(Schema.String),
});
export type ProjectListEntriesInput = typeof ProjectListEntriesInput.Type;

export const ProjectListEntriesResult = Schema.Struct({
  entries: Schema.Array(ProjectEntry),
  truncated: Schema.Boolean,
});
export type ProjectListEntriesResult = typeof ProjectListEntriesResult.Type;

// Untracked files git ignores. Wholly ignored folders such as `node_modules`
// are left out, so the list stays small enough to pick from.
export const ProjectListIgnoredFilesInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  /** Case-insensitive path substring, applied before the listing cap. */
  query: Schema.optionalKey(TrimmedString.check(Schema.isMaxLength(256))),
});
export type ProjectListIgnoredFilesInput = typeof ProjectListIgnoredFilesInput.Type;

export const ProjectIgnoredFile = Schema.Struct({
  path: Schema.NonEmptyString,
  byteLength: NonNegativeInt,
});
export type ProjectIgnoredFile = typeof ProjectIgnoredFile.Type;

export const ProjectListIgnoredFilesResult = Schema.Struct({
  files: Schema.Array(ProjectIgnoredFile),
  truncated: Schema.Boolean,
});
export type ProjectListIgnoredFilesResult = typeof ProjectListIgnoredFilesResult.Type;

export const ProjectEntriesFailure = Schema.Literals([
  "workspace_root_not_found",
  "workspace_root_create_failed",
  "workspace_root_stat_failed",
  "workspace_root_not_directory",
  "search_index_create_failed",
  "search_index_scan_timed_out",
  "search_index_search_failed",
  "directory_list_failed",
]);
export type ProjectEntriesFailure = typeof ProjectEntriesFailure.Type;

type ProjectEntriesFailureContext = {
  readonly failure: ProjectEntriesFailure;
  readonly normalizedCwd?: string;
  readonly timeout?: string;
  readonly detail?: string;
  readonly cause?: unknown;
};

function decodedProjectErrorMessage(props: object): string | undefined {
  if (!("message" in props)) return undefined;
  return typeof props.message === "string" ? props.message : undefined;
}

export class ProjectSearchEntriesError extends Schema.TaggedError<ProjectSearchEntriesError>()(
  "ProjectSearchEntriesError",
  {
    cwd: Schema.optional(TrimmedNonEmptyString),
    queryLength: Schema.optional(NonNegativeInt),
    limit: Schema.optional(PositiveInt),
    failure: Schema.optional(ProjectEntriesFailure),
    normalizedCwd: Schema.optional(TrimmedNonEmptyString),
    timeout: Schema.optional(TrimmedNonEmptyString),
    detail: Schema.optional(TrimmedNonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  // oxlint-disable-next-line effecttsgo/overridden-schema-constructor -- derives `message` from the other fields so callers do not pass it
  constructor(
    props: ProjectEntriesFailureContext & {
      readonly cwd: string;
      readonly queryLength: number;
      readonly limit: number;
    },
  ) {
    super({
      ...props,
      message:
        decodedProjectErrorMessage(props) ??
        `Failed to search workspace entries in '${props.cwd}'.`,
    } as any);
  }
}

export class ProjectSearchContentsError extends Schema.TaggedError<ProjectSearchContentsError>()(
  "ProjectSearchContentsError",
  {
    cwd: Schema.optional(TrimmedNonEmptyString),
    queryLength: Schema.optional(NonNegativeInt),
    limit: Schema.optional(PositiveInt),
    failure: Schema.optional(ProjectEntriesFailure),
    normalizedCwd: Schema.optional(TrimmedNonEmptyString),
    timeout: Schema.optional(TrimmedNonEmptyString),
    detail: Schema.optional(TrimmedNonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  // oxlint-disable-next-line effecttsgo/overridden-schema-constructor -- derives `message` from the other fields so callers do not pass it
  constructor(
    props: ProjectEntriesFailureContext & {
      readonly cwd: string;
      readonly queryLength: number;
      readonly limit: number;
    },
  ) {
    super({
      ...props,
      message:
        decodedProjectErrorMessage(props) ??
        `Failed to search workspace contents in '${props.cwd}'.`,
    } as any);
  }
}

export class ProjectListEntriesError extends Schema.TaggedError<ProjectListEntriesError>()(
  "ProjectListEntriesError",
  {
    cwd: Schema.optional(NonBlankString),
    failure: Schema.optional(ProjectEntriesFailure),
    normalizedCwd: Schema.optional(NonBlankString),
    timeout: Schema.optional(TrimmedNonEmptyString),
    detail: Schema.optional(TrimmedNonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  // oxlint-disable-next-line effecttsgo/overridden-schema-constructor -- derives `message` from the other fields so callers do not pass it
  constructor(props: ProjectEntriesFailureContext & { readonly cwd: string }) {
    super({
      ...props,
      message:
        decodedProjectErrorMessage(props) ?? `Failed to list workspace entries in '${props.cwd}'.`,
    } as any);
  }
}

export const ProjectReadFileInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  // Workspace-relative or absolute host path; only workspace-relative paths are writable.
  relativePath: Schema.NonEmptyString.check(Schema.isMaxLength(PROJECT_FILE_PATH_MAX_LENGTH)),
  // Optional files can be absent without failing the read.
  allowMissing: Schema.optional(Schema.Boolean),
});
export type ProjectReadFileInput = typeof ProjectReadFileInput.Type;

export const ProjectReadFileResult = Schema.Struct({
  relativePath: Schema.NonEmptyString,
  contents: Schema.String,
  byteLength: NonNegativeInt,
  truncated: Schema.Boolean,
  // Omitted by older servers; false only for an absent optional file.
  exists: Schema.optional(Schema.Boolean),
  // True when a link takes a workspace path outside the root, where writes are refused.
  readOnly: Schema.optional(Schema.Boolean),
});
export type ProjectReadFileResult = typeof ProjectReadFileResult.Type;

export const ProjectFileFailure = Schema.Literals([
  "workspace_path_outside_root",
  "resolved_path_outside_root",
  "path_not_file",
  "binary_file",
  "operation_failed",
]);
export type ProjectFileFailure = typeof ProjectFileFailure.Type;

export const ProjectFileOperation = Schema.Literals([
  "realpath-workspace-root",
  "realpath-target",
  "open",
  "stat",
  "read",
  "close",
  "make-directory",
  "write-file",
]);
export type ProjectFileOperation = typeof ProjectFileOperation.Type;

type ProjectFileFailureContext = {
  readonly cwd: string;
  readonly relativePath: string;
  readonly failure: ProjectFileFailure;
  readonly resolvedPath?: string;
  readonly resolvedWorkspaceRoot?: string;
  readonly operation?: ProjectFileOperation;
  readonly operationPath?: string;
  readonly cause?: unknown;
};

export class ProjectReadFileError extends Schema.TaggedError<ProjectReadFileError>()(
  "ProjectReadFileError",
  {
    cwd: Schema.optional(TrimmedNonEmptyString),
    relativePath: Schema.optional(Schema.NonEmptyString),
    failure: Schema.optional(ProjectFileFailure),
    resolvedPath: Schema.optional(Schema.NonEmptyString),
    resolvedWorkspaceRoot: Schema.optional(TrimmedNonEmptyString),
    operation: Schema.optional(ProjectFileOperation),
    operationPath: Schema.optional(Schema.NonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  // oxlint-disable-next-line effecttsgo/overridden-schema-constructor -- derives `message` from the other fields so callers do not pass it
  constructor(props: ProjectFileFailureContext) {
    super({
      ...props,
      message:
        decodedProjectErrorMessage(props) ??
        `Failed to read workspace file '${props.relativePath}' in '${props.cwd}'.`,
    } as any);
  }
}

// Language-server diagnostics for the text in an editor, which may differ from what is on disk.
export const ProjectDiagnoseInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: Schema.NonEmptyString.check(Schema.isMaxLength(PROJECT_FILE_PATH_MAX_LENGTH)),
  contents: Schema.String.check(Schema.isMaxLength(4_000_000)),
});
export type ProjectDiagnoseInput = typeof ProjectDiagnoseInput.Type;

export const ProjectDiagnostic = Schema.Struct({
  line: PositiveInt,
  column: PositiveInt,
  endLine: PositiveInt,
  endColumn: PositiveInt,
  severity: Schema.Literals(["error", "warning", "info"]),
  source: Schema.String,
  code: Schema.String,
  message: Schema.String,
});
export type ProjectDiagnostic = typeof ProjectDiagnostic.Type;

export const ProjectDiagnoseResult = Schema.Struct({
  // "unsupported": no server speaks this file type. "not-installed": there is one, and
  // installHint is the command that adds it. "failed": it did not start or died.
  status: Schema.Literals(["ok", "unsupported", "not-installed", "failed"]),
  server: Schema.optional(Schema.String),
  installHint: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
  diagnostics: Schema.Array(ProjectDiagnostic),
});
export type ProjectDiagnoseResult = typeof ProjectDiagnoseResult.Type;

export class ProjectDiagnoseError extends Schema.TaggedError<ProjectDiagnoseError>()(
  "ProjectDiagnoseError",
  {
    cwd: Schema.optional(TrimmedNonEmptyString),
    relativePath: Schema.optional(Schema.NonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

// One question to the language server about the text in an editor: what is under the cursor,
// where is it defined, what could go here, or how should this file be laid out.
export const ProjectLanguageQueryInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: Schema.NonEmptyString.check(Schema.isMaxLength(PROJECT_FILE_PATH_MAX_LENGTH)),
  contents: Schema.String.check(Schema.isMaxLength(4_000_000)),
  kind: Schema.Literals([
    "hover",
    "definition",
    "completion",
    "format",
    "symbols",
    "references",
    "organize",
  ]),
  // One-based, as the editor shows them.
  line: PositiveInt,
  column: PositiveInt,
  tabSize: PositiveInt,
  insertSpaces: Schema.Boolean,
});
export type ProjectLanguageQueryInput = typeof ProjectLanguageQueryInput.Type;

export const ProjectLanguageCompletion = Schema.Struct({
  label: Schema.String,
  kind: Schema.String,
  detail: Schema.optional(Schema.String),
  insertText: Schema.String,
  replace: Schema.optional(
    Schema.Struct({
      startLine: PositiveInt,
      startColumn: PositiveInt,
      endLine: PositiveInt,
      endColumn: PositiveInt,
    }),
  ),
});
export type ProjectLanguageCompletion = typeof ProjectLanguageCompletion.Type;

export const ProjectLanguageLocation = Schema.Struct({
  // Absolute, as the server reported it.
  path: Schema.String,
  // Set only when the location is inside the project, so the app can open it.
  relativePath: Schema.optional(Schema.String),
  line: PositiveInt,
  column: PositiveInt,
});
export type ProjectLanguageLocation = typeof ProjectLanguageLocation.Type;

export const ProjectLanguageEdit = Schema.Struct({
  startLine: PositiveInt,
  startColumn: PositiveInt,
  endLine: PositiveInt,
  endColumn: PositiveInt,
  text: Schema.String,
});
export type ProjectLanguageEdit = typeof ProjectLanguageEdit.Type;

export const ProjectLanguageSymbol = Schema.Struct({
  name: Schema.String,
  kind: Schema.String,
  detail: Schema.optional(Schema.String),
  depth: Schema.Number,
  line: PositiveInt,
  column: PositiveInt,
});
export type ProjectLanguageSymbol = typeof ProjectLanguageSymbol.Type;

export const ProjectLanguageResult = Schema.Struct({
  status: Schema.Literals(["ok", "unsupported", "not-installed", "failed"]),
  server: Schema.optional(Schema.String),
  installHint: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
  hover: Schema.optional(Schema.String),
  definitions: Schema.Array(ProjectLanguageLocation),
  completions: Schema.Array(ProjectLanguageCompletion),
  edits: Schema.Array(ProjectLanguageEdit),
  symbols: Schema.Array(ProjectLanguageSymbol),
});
export type ProjectLanguageResult = typeof ProjectLanguageResult.Type;

export class ProjectLanguageError extends Schema.TaggedError<ProjectLanguageError>()(
  "ProjectLanguageError",
  {
    cwd: Schema.optional(TrimmedNonEmptyString),
    relativePath: Schema.optional(Schema.NonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

// What git knows about one file: the commits that changed it and who last touched a line.
export const ProjectFileHistoryInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: Schema.NonEmptyString.check(Schema.isMaxLength(PROJECT_FILE_PATH_MAX_LENGTH)),
  // One-based. When given, the answer also names the commit that last changed that line.
  line: Schema.optional(PositiveInt),
});
export type ProjectFileHistoryInput = typeof ProjectFileHistoryInput.Type;

export const ProjectFileCommit = Schema.Struct({
  hash: Schema.String,
  shortHash: Schema.String,
  author: Schema.String,
  // ISO 8601.
  date: Schema.String,
  subject: Schema.String,
});
export type ProjectFileCommit = typeof ProjectFileCommit.Type;

export const ProjectFileHistoryResult = Schema.Struct({
  // "no-git": git is not installed or this is not a repository. "untracked": git has never seen
  // the file. "failed": git answered with an error.
  status: Schema.Literals(["ok", "no-git", "untracked", "failed"]),
  message: Schema.optional(Schema.String),
  commits: Schema.Array(ProjectFileCommit),
  // The commit behind the requested line. Absent when no line was asked for or the line is not
  // committed yet.
  blame: Schema.optional(ProjectFileCommit),
  // True when the requested line has changes that are not committed.
  uncommitted: Schema.Boolean,
});
export type ProjectFileHistoryResult = typeof ProjectFileHistoryResult.Type;

export class ProjectFileHistoryError extends Schema.TaggedError<ProjectFileHistoryError>()(
  "ProjectFileHistoryError",
  {
    cwd: Schema.optional(TrimmedNonEmptyString),
    relativePath: Schema.optional(Schema.NonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

// Team on GitHub: several people, and their agents, working on one repository. The status
// lives on an adcode-team branch of the repository itself, so the only service is GitHub.
export const ProjectTeamInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  action: Schema.Literals(["status", "join", "leave", "note", "sync"]),
  // A checkout can change between showing the sync confirmation and receiving the click.
  expectedRepository: Schema.optional(TrimmedNonEmptyString),
  expectedBranch: Schema.optional(TrimmedNonEmptyString),
  // For "note": what to say, and optionally the id of the one teammate it is for.
  text: Schema.optional(Schema.String.check(Schema.isMaxLength(600))),
  to: Schema.optional(Schema.String.check(Schema.isMaxLength(120))),
  // The person has Team open: a status read then also tells teammates they are here.
  seen: Schema.optional(Schema.Boolean),
});
export type ProjectTeamInput = typeof ProjectTeamInput.Type;

export const ProjectTeamPerson = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  me: Schema.Boolean,
  presence: Schema.Literals(["working", "here", "away"]),
  stale: Schema.Boolean,
  doing: Schema.String,
  branch: Schema.String,
  files: Schema.Array(Schema.String),
  at: Schema.Number,
  // When the work going on now started; absent unless working.
  since: Schema.optionalKey(Schema.Number),
  last: Schema.String,
});
export type ProjectTeamPerson = typeof ProjectTeamPerson.Type;

export const ProjectTeamFeedItem = Schema.Struct({
  at: Schema.Number,
  kind: Schema.Literals(["joined", "done", "stopped", "note", "shared"]),
  who: Schema.String,
  whoId: Schema.String,
  text: Schema.String,
  files: Schema.Array(Schema.String),
  toName: Schema.optional(Schema.String),
  toMe: Schema.Boolean,
});
export type ProjectTeamFeedItem = typeof ProjectTeamFeedItem.Type;

// What Sync did: "done" (pulled and pushed counts, secrets left out), "conflict" (nothing lost,
// nothing pushed; the files named) or "blocked" (the message says why).
export const ProjectTeamSync = Schema.Struct({
  kind: Schema.Literals(["done", "conflict", "blocked"]),
  branch: Schema.String,
  pulled: Schema.Number,
  pushed: Schema.Number,
  left: Schema.Array(Schema.String),
  files: Schema.Array(Schema.String),
  message: Schema.String,
});
export type ProjectTeamSync = typeof ProjectTeamSync.Type;

// Something that went wrong with Team on this computer lately, newest first. No note text,
// prompts or file names: only what was tried, a fixed code and git's or GitHub's first line.
export const ProjectTeamProblem = Schema.Struct({
  at: Schema.Number,
  action: Schema.String,
  code: Schema.String,
  message: Schema.String,
});
export type ProjectTeamProblem = typeof ProjectTeamProblem.Type;

export const ProjectTeamResult = Schema.Struct({
  // "not-github": the folder has no github.com remote (message says the next step).
  // "no-identity": git does not know the person's name and email.
  // "team": the answer below. "failed": git or GitHub refused (message says why).
  // "off": Labs > Team on GitHub is off on this server.
  status: Schema.Literals(["team", "not-github", "no-identity", "failed", "off"]),
  message: Schema.optional(Schema.String),
  repository: Schema.optional(Schema.String),
  // The repository has an adcode-team branch.
  exists: Schema.Boolean,
  // This person has a file in it.
  joined: Schema.Boolean,
  me: Schema.optional(Schema.Struct({ id: Schema.String, name: Schema.String })),
  people: Schema.Array(ProjectTeamPerson),
  feed: Schema.Array(ProjectTeamFeedItem),
  branch: Schema.String,
  // Set when GitHub could not be reached and this is the team as last seen.
  warning: Schema.optional(Schema.String),
  // Present after a "sync" action.
  sync: Schema.optional(ProjectTeamSync),
  problems: Schema.optional(Schema.Array(ProjectTeamProblem)),
});
export type ProjectTeamResult = typeof ProjectTeamResult.Type;

export class ProjectTeamError extends Schema.TaggedError<ProjectTeamError>()("ProjectTeamError", {
  cwd: Schema.optional(TrimmedNonEmptyString),
  message: TrimmedNonEmptyString,
  cause: Schema.optional(Schema.Defect()),
}) {}

export const ProjectWriteFileInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: Schema.NonEmptyString.check(Schema.isMaxLength(PROJECT_FILE_PATH_MAX_LENGTH)),
  contents: Schema.String,
});
export type ProjectWriteFileInput = typeof ProjectWriteFileInput.Type;

export const ProjectWriteFileResult = Schema.Struct({
  relativePath: Schema.NonEmptyString,
});
export type ProjectWriteFileResult = typeof ProjectWriteFileResult.Type;

export const ProjectEnsureScratchResult = Schema.Struct({
  projectId: ProjectId,
});
export type ProjectEnsureScratchResult = typeof ProjectEnsureScratchResult.Type;

export const ProjectCreateNewInput = Schema.Struct({
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
});
export type ProjectCreateNewInput = typeof ProjectCreateNewInput.Type;

export const ProjectCreateNewResult = Schema.Struct({
  projectId: ProjectId,
  workspaceRoot: TrimmedNonEmptyString,
  /** The project and its files exist either way. */
  commitError: Schema.optionalKey(TrimmedNonEmptyString),
});
export type ProjectCreateNewResult = typeof ProjectCreateNewResult.Type;

export const ProjectCreateFromThreadInput = Schema.Struct({
  threadId: ThreadId,
});
export type ProjectCreateFromThreadInput = typeof ProjectCreateFromThreadInput.Type;

export const ProjectCreateFromThreadResult = Schema.Struct({
  projectId: ProjectId,
});
export type ProjectCreateFromThreadResult = typeof ProjectCreateFromThreadResult.Type;

export class ProjectWriteFileError extends Schema.TaggedError<ProjectWriteFileError>()(
  "ProjectWriteFileError",
  {
    cwd: Schema.optional(TrimmedNonEmptyString),
    relativePath: Schema.optional(Schema.NonEmptyString),
    failure: Schema.optional(ProjectFileFailure),
    resolvedPath: Schema.optional(Schema.NonEmptyString),
    resolvedWorkspaceRoot: Schema.optional(TrimmedNonEmptyString),
    operation: Schema.optional(ProjectFileOperation),
    operationPath: Schema.optional(Schema.NonEmptyString),
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  // oxlint-disable-next-line effecttsgo/overridden-schema-constructor -- derives `message` from the other fields so callers do not pass it
  constructor(props: ProjectFileFailureContext) {
    super({
      ...props,
      message:
        decodedProjectErrorMessage(props) ??
        `Failed to write workspace file '${props.relativePath}' in '${props.cwd}'.`,
    } as any);
  }
}
