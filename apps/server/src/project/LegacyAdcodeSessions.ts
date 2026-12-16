import { type AgentSessionImportInput, ThreadId } from "@t3tools/contracts";
import { normalizeProjectPathForComparison } from "@t3tools/shared/path";
import * as Digest from "effect/crypto/Digest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

const MAX_PROJECTS = 500;
const MAX_CHATS = 200;
const MAX_CHAT_BYTES = 32 * 1024 * 1024;
const MAX_INDEX_BYTES = 2 * 1024 * 1024;
const timestamp = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 253402300799999 }));
const decodeIndex = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.Unknown)));
const decodeProject = Schema.decodeUnknownOption(
  Schema.Struct({
    path: Schema.String,
    openedAt: Schema.optional(timestamp),
  }),
);
const decodeChat = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.String,
      title: Schema.optional(Schema.String),
      createdAt: timestamp,
      updatedAt: timestamp,
      messages: Schema.Array(Schema.Unknown).check(Schema.isMaxLength(10_000)),
      side: Schema.optional(Schema.Boolean),
      team: Schema.optional(Schema.Unknown),
    }),
  ),
);
const decodeMessage = Schema.decodeUnknownOption(
  Schema.Struct({
    role: Schema.Literals(["user", "assistant"]),
    text: Schema.String,
    at: Schema.optional(timestamp),
    author: Schema.optional(Schema.Unknown),
  }),
);
const decodeAuthor = Schema.decodeUnknownOption(Schema.Struct({ name: Schema.String }));
const iso = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));

export interface SavedChat {
  readonly threadId: ThreadId;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: ReadonlyArray<{
    readonly role: "user" | "assistant";
    readonly text: string;
    readonly createdAt: string;
  }>;
}

interface Project {
  readonly cwd: string;
  readonly lastActiveAtMs: number | null;
  readonly threadCount: number;
  readonly source: "adcode";
}

export const make = Effect.fn("LegacyAdcodeSessions.make")(function* (
  profile: string | undefined,
  isWindows: boolean,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const crypto = yield* Digest.Digest;
  const hash = (value: string) =>
    crypto
      .digest(Digest.sha256, new TextEncoder().encode(value))
      .pipe(Effect.map(Hex.encode), Effect.orDie);

  const profileRoot = () =>
    profile && path.isAbsolute(profile)
      ? fs.realPath(profile).pipe(Effect.orElseSucceed(() => null))
      : Effect.succeed(null);

  const inside = Effect.fn("LegacyAdcodeSessions.inside")(function* (root: string, file: string) {
    const actual = yield* fs.realPath(file).pipe(Effect.orElseSucceed(() => null));
    return (
      actual !== null &&
      normalizeProjectPathForComparison(actual) ===
        normalizeProjectPathForComparison(path.resolve(root, file))
    );
  });

  const read = Effect.fn("LegacyAdcodeSessions.read")(function* (
    root: string,
    file: string,
    limit: number,
  ) {
    if (!(yield* inside(root, file))) return null;
    const info = yield* fs.stat(file).pipe(Effect.orElseSucceed(() => null));
    if (info?.type !== "File" || info.size > BigInt(limit)) return null;
    return yield* fs.readFileString(file).pipe(Effect.orElseSucceed(() => null));
  });

  // 2.9 filed chats under the first 16 hex digits of the workspace hash. Early
  // releases used the original spelling before normalizing drive and separators.
  const filesFor = Effect.fn("LegacyAdcodeSessions.filesFor")(function* (
    root: string,
    cwd: string,
    directories: ReadonlySet<string>,
  ) {
    const resolved = path.resolve(cwd);
    const key = isWindows ? resolved.toLowerCase() : resolved;
    const originals = [key, cwd, resolved, resolved + "/", resolved + "\\"];
    const spellings = new Set(originals);
    if (isWindows) {
      for (const value of originals) {
        for (const spelling of [value, value.replaceAll("\\", "/")]) {
          spellings.add(spelling);
          if (/^[a-z]:/iu.test(spelling)) {
            spellings.add(spelling.slice(0, 1).toUpperCase() + spelling.slice(1));
            spellings.add(spelling.slice(0, 1).toLowerCase() + spelling.slice(1));
          }
        }
      }
    }
    const files = new Map<string, string>();
    const workspace = (yield* hash(key)).slice(0, 16);
    for (const spelling of spellings) {
      const folder = spelling === key ? workspace : (yield* hash(spelling)).slice(0, 16);
      if (!directories.has(folder)) continue;
      const dir = path.join(root, "ai-sessions", folder);
      if (!(yield* inside(root, dir))) continue;
      const names = yield* fs.readDirectory(dir).pipe(Effect.orElseSucceed(() => []));
      for (const name of names) {
        if (!name.endsWith(".json") || files.has(name)) continue;
        files.set(name, path.join(dir, name));
        if (files.size > MAX_CHATS) return { workspace, files };
      }
    }
    return { workspace, files };
  });

  const sessionDirs = Effect.fn("LegacyAdcodeSessions.sessionDirs")(function* (root: string) {
    const folder = path.join(root, "ai-sessions");
    if (!(yield* inside(root, folder))) return new Set<string>();
    return yield* fs.readDirectory(folder).pipe(
      Effect.map((names) => new Set(names)),
      Effect.orElseSucceed(() => new Set<string>()),
    );
  });

  const projects = Effect.fn("LegacyAdcodeSessions.projects")(function* () {
    const root = yield* profileRoot();
    const candidates: Project[] = [];
    if (!root) return { candidates, truncated: false };
    const byPath = new Map<string, { cwd: string; openedAt: number }>();
    for (const index of ["projects.json", "recents.json"]) {
      const entries = decodeIndex(yield* read(root, path.join(root, index), MAX_INDEX_BYTES));
      if (Option.isNone(entries)) continue;
      for (const entry of entries.value) {
        const project = Option.getOrUndefined(decodeProject(entry));
        if (!project || !path.isAbsolute(project.path) || project.path.includes("\0")) continue;
        const key = normalizeProjectPathForComparison(path.resolve(project.path));
        if ((byPath.get(key)?.openedAt ?? -1) < (project.openedAt ?? 0)) {
          byPath.set(key, { cwd: project.path, openedAt: project.openedAt ?? 0 });
        }
      }
    }
    const directories = yield* sessionDirs(root);
    let truncated = byPath.size > MAX_PROJECTS;
    for (const { cwd, openedAt } of [...byPath.values()]
      .sort((a, b) => b.openedAt - a.openedAt)
      .slice(0, MAX_PROJECTS)) {
      const { files } = yield* filesFor(root, cwd, directories);
      truncated ||= files.size > MAX_CHATS;
      candidates.push({
        cwd,
        lastActiveAtMs: openedAt || null,
        threadCount: Math.min(files.size, MAX_CHATS),
        source: "adcode",
      });
    }
    return { candidates, truncated };
  });

  const threads = (cwd: string, additional: AgentSessionImportInput["additionalAdcodeChats"]) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const root = yield* profileRoot();
        if (!root) return Stream.empty;
        const { workspace, files } = yield* filesFor(root, cwd, yield* sessionDirs(root));
        return Stream.fromIterable(files.entries()).pipe(
          Stream.rechunk(1),
          Stream.mapEffect(
            Effect.fn("LegacyAdcodeSessions.readChat")(function* (
              [name, file]: [string, string],
              index: number,
            ) {
              if (index >= MAX_CHATS) return { _tag: "Skipped" } as const;
              const chat = Option.getOrUndefined(
                decodeChat(yield* read(root, file, MAX_CHAT_BYTES)),
              );
              if (!chat || !chat.id || chat.id + ".json" !== name)
                return { _tag: "Skipped" } as const;
              if (chat.side && !additional?.side) return null;
              if (chat.team && !additional?.team) return null;
              // A solo fork can still carry the messages of its shared parent.
              const messages = [];
              for (const entry of chat.messages) {
                const message = Option.getOrUndefined(decodeMessage(entry));
                if (!message) continue;
                if (message.author != null && !additional?.team) return null;
                if (!message.text.trim()) continue;
                // In 2.9 an assistant's author is the person who requested the reply.
                const author =
                  message.role === "user"
                    ? Option.getOrUndefined(decodeAuthor(message.author))
                    : undefined;
                const name = author?.name
                  .trim()
                  .replace(/\s+/gu, " ")
                  .replaceAll("`", "'")
                  .slice(0, 80);
                messages.push({
                  role: message.role,
                  text: name ? `\`${name}\`\n\n${message.text}` : message.text,
                  createdAt: iso(message.at ?? chat.createdAt),
                });
              }
              if (messages.length === 0) return null;
              const thread: SavedChat = {
                threadId: ThreadId.make(
                  "import:adcode-2.9:" + (yield* hash(workspace + "\0" + chat.id)).slice(0, 32),
                ),
                title:
                  chat.title?.trim().slice(0, 512) ||
                  messages[0]?.text.trim().slice(0, 100) ||
                  "ADCode 2.9",
                createdAt: iso(chat.createdAt),
                updatedAt: iso(Math.max(chat.createdAt, chat.updatedAt)),
                messages,
              };
              return { _tag: "SavedChat", thread } as const;
            }),
          ),
          Stream.filter((value) => value !== null),
        );
      }),
    );
  return { projects, threads };
});
