// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers -- The language-server host is plain Node process code on purpose: it speaks a byte protocol to a child process and is exercised with a fake server in tests, outside Effect.
/**
 * Runs language servers for the files the web app shows and answers one question: what is
 * wrong with this text? One server per folder and language; "not installed" is a normal answer
 * that carries the command to fix it.
 */
import { windowsBatchCommand } from "@t3tools/shared/shell";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  createMessageReader,
  didChangeParams,
  didOpenParams,
  encodeMessage,
  formattingParams,
  initializeParams,
  languageIdForPath,
  notification,
  pathToUri,
  positionParams,
  request,
  resolveServer,
  toCompletions,
  toDiagnostic,
  toEditorEdits,
  toEditorLocations,
  toHoverText,
  toOrganizeEdits,
  toSymbols,
  wordBeforePosition,
  type Diagnostic,
  type EditorCompletion,
  type EditorLocation,
  type EditorSymbol,
  type EditorTextEdit,
  type LspDiagnostic,
  type ServerSpec,
  uriKey,
} from "@adcode/lsp";

export type DiagnoseOutcome =
  | { readonly status: "ok"; readonly server: string; readonly diagnostics: readonly Diagnostic[] }
  | { readonly status: "unsupported" }
  | {
      readonly status: "not-installed";
      readonly server: string;
      readonly installHint: string;
    }
  | { readonly status: "failed"; readonly server: string; readonly message: string };

export interface DiagnoseRequest {
  readonly cwd: string;
  /** Workspace-relative, forward slashes. */
  readonly relativePath: string;
  readonly contents: string;
}

export interface LanguageRequest extends DiagnoseRequest {
  readonly kind:
    | "hover"
    | "definition"
    | "completion"
    | "format"
    | "symbols"
    | "references"
    | "organize";
  /** One-based, as the editor shows them. */
  readonly line: number;
  readonly column: number;
  readonly tabSize: number;
  readonly insertSpaces: boolean;
}

export type LanguageOutcome =
  | {
      readonly status: "ok";
      readonly server: string;
      readonly hover?: string;
      readonly definitions: readonly EditorLocation[];
      readonly completions: readonly EditorCompletion[];
      readonly edits: readonly EditorTextEdit[];
      readonly symbols: readonly EditorSymbol[];
    }
  | { readonly status: "unsupported" }
  | {
      readonly status: "not-installed";
      readonly server: string;
      readonly installHint: string;
    }
  | { readonly status: "failed"; readonly server: string; readonly message: string };

/** How long one hover, definition, completion or format request may take. */
const QUERY_TIMEOUT_MS = 8_000;
const INITIALIZE_TIMEOUT_MS = 20_000;
/** How long to wait for the first diagnostics after a change. */
const DIAGNOSTICS_TIMEOUT_MS = 6_000;
/** After diagnostics arrive, a server often follows with a second, fuller set. */
const SETTLE_MS = 250;
const IDLE_STOP_MS = 5 * 60_000;

interface Session {
  readonly key: string;
  readonly spec: ServerSpec;
  readonly child: NodeChildProcess.ChildProcessWithoutNullStreams;
  readonly versions: Map<string, number>;
  readonly latest: Map<string, { seq: number; list: LspDiagnostic[] }>;
  readonly waiters: Set<() => void>;
  readonly pending: Map<number, (result: unknown) => void>;
  ready: Promise<boolean>;
  /** The server's own words for why a request failed, shown instead of a guess. */
  lastError: string | null;
  nextId: number;
  seq: number;
  idle: ReturnType<typeof setTimeout> | null;
  dead: boolean;
}

/** `PATHEXT`-style lookup without a shell, so "not installed" is told apart from "failed". */
export function findExecutable(
  command: string,
  searchDirs: readonly string[],
  platform: NodeJS.Platform,
): string | null {
  const suffixes = platform === "win32" ? [".cmd", ".exe", ".bat", ""] : [""];
  for (const dir of searchDirs) {
    for (const suffix of suffixes) {
      const candidate = NodePath.join(dir, command + suffix);
      try {
        if (NodeFS.statSync(candidate).isFile()) return candidate;
      } catch {
        // Not here.
      }
    }
  }
  return null;
}

/**
 * Only PATH is searched, never the project's own node_modules/.bin: a project you have just
 * cloned must not get to choose which program ADCode starts on your behalf.
 */
const searchDirsFor = (env: NodeJS.ProcessEnv): string[] =>
  (env["PATH"] ?? env["Path"] ?? "").split(NodePath.delimiter).filter((dir) => dir.length > 0);

export interface LspHostOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  /** Replaces the built-in server table (tests use a fake). */
  readonly resolve?: (languageId: string) => ServerSpec | null;
  readonly idleStopMs?: number;
}

export interface LspHost {
  diagnose(input: DiagnoseRequest): Promise<DiagnoseOutcome>;
  query(input: LanguageRequest): Promise<LanguageOutcome>;
  dispose(): void;
}

export function createLspHost(options: LspHostOptions = {}): LspHost {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const resolve = options.resolve ?? ((languageId: string) => resolveServer(languageId, []));
  const idleStopMs = options.idleStopMs ?? IDLE_STOP_MS;
  const sessions = new Map<string, Session>();

  const send = (session: Session, payload: unknown): void => {
    if (session.child.stdin.destroyed) return;
    try {
      session.child.stdin.write(encodeMessage(payload));
    } catch {
      // The pipe closed; the exit handler cleans up.
    }
  };

  const ask = (session: Session, method: string, params: unknown, timeoutMs: number) => {
    const id = session.nextId;
    session.nextId += 1;
    return new Promise<unknown>((settle) => {
      const timer = setTimeout(() => {
        session.pending.delete(id);
        settle(undefined);
      }, timeoutMs);
      session.pending.set(id, (result) => {
        clearTimeout(timer);
        settle(result);
      });
      send(session, request(id, method, params));
    });
  };

  const stop = (session: Session, immediate = false): void => {
    if (session.dead) return;
    session.dead = true;
    if (session.idle !== null) clearTimeout(session.idle);
    sessions.delete(session.key);
    try {
      send(session, request(session.nextId, "shutdown", null));
      send(session, notification("exit", null));
    } catch {
      // Already gone.
    }
    // A server that ignores `exit` still has to stop: it holds an index of the project and, on
    // Windows, file handles that block a rename.
    if (immediate) {
      session.child.kill();
      return;
    }
    setTimeout(() => {
      if (!session.child.killed) session.child.kill();
    }, 1_000).unref();
  };

  const handleMessage = (session: Session, body: string): void => {
    let message: {
      id?: number;
      method?: string;
      params?: unknown;
      result?: unknown;
      error?: unknown;
    };
    try {
      message = JSON.parse(body) as typeof message;
    } catch {
      return;
    }
    if (typeof message.id === "number" && message.method === undefined) {
      if (message.error !== undefined) {
        const reason = (message.error as { message?: unknown }).message;
        if (typeof reason === "string") session.lastError = reason;
      }
      const settle = session.pending.get(message.id);
      session.pending.delete(message.id);
      settle?.(message.error === undefined ? (message.result ?? null) : undefined);
      return;
    }
    if (message.method === "textDocument/publishDiagnostics") {
      const params = message.params as { uri?: string; diagnostics?: LspDiagnostic[] } | undefined;
      if (params?.uri === undefined) return;
      session.seq += 1;
      session.latest.set(uriKey(params.uri), { seq: session.seq, list: params.diagnostics ?? [] });
      for (const wake of session.waiters) wake();
      return;
    }
    // A server request we do not implement still needs an answer: several block on
    // `client/registerCapability`, which looks like a hang partway through startup.
    if (typeof message.id === "number" && message.method !== undefined) {
      send(session, { jsonrpc: "2.0", id: message.id, result: null });
    }
  };

  const start = (
    spec: ServerSpec,
    cwd: string,
    executable: string,
    key: string,
  ): Session | string => {
    let child: NodeChildProcess.ChildProcessWithoutNullStreams;
    try {
      const needsShell = platform === "win32" && /\.(cmd|bat)$/i.test(executable);
      const command = needsShell ? windowsBatchCommand(executable, spec.args) : executable;
      child = NodeChildProcess.spawn(command, needsShell ? [] : [...spec.args], {
        cwd,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
        shell: needsShell,
      });
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    const session: Session = {
      key,
      spec,
      child,
      versions: new Map(),
      latest: new Map(),
      waiters: new Set(),
      pending: new Map(),
      ready: Promise.resolve(false),
      lastError: null,
      nextId: 1,
      seq: 0,
      idle: null,
      dead: false,
    };
    const reader = createMessageReader();
    child.stdout.on("data", (chunk: Buffer) => {
      for (const body of reader.push(new Uint8Array(chunk))) handleMessage(session, body);
    });
    // A write to a server that has just exited reports EPIPE as an event; unhandled it would crash
    // the whole process.
    child.stdin.on("error", () => undefined);
    // Drained: a full stderr pipe blocks the child, which looks like a server that hangs.
    child.stderr.on("data", () => undefined);
    child.on("error", () => {
      session.dead = true;
      sessions.delete(key);
    });
    child.on("exit", () => {
      session.dead = true;
      sessions.delete(key);
      for (const settle of session.pending.values()) settle(undefined);
      session.pending.clear();
      for (const wake of session.waiters) wake();
    });
    session.ready = (async () => {
      const answer = await ask(
        session,
        "initialize",
        initializeParams(cwd, process.pid),
        INITIALIZE_TIMEOUT_MS,
      );
      if (answer === undefined) return false;
      send(session, notification("initialized", {}));
      return true;
    })();
    return session;
  };

  const waitForDiagnostics = (session: Session, uri: string, after: number): Promise<void> =>
    new Promise((done) => {
      let settleTimer: ReturnType<typeof setTimeout> | null = null;
      const finish = (): void => {
        clearTimeout(deadline);
        if (settleTimer !== null) clearTimeout(settleTimer);
        session.waiters.delete(wake);
        done();
      };
      const deadline = setTimeout(finish, DIAGNOSTICS_TIMEOUT_MS);
      const wake = (): void => {
        if (session.dead) return finish();
        const seen = session.latest.get(uriKey(uri));
        if (seen === undefined || seen.seq <= after) return;
        // Wait a beat: the first publish is often partial, and a second one follows.
        if (settleTimer !== null) clearTimeout(settleTimer);
        settleTimer = setTimeout(finish, SETTLE_MS);
      };
      session.waiters.add(wake);
      wake();
    });

  type Acquired =
    | {
        readonly ok: true;
        readonly session: Session;
        readonly spec: ServerSpec;
        readonly languageId: string;
      }
    | { readonly ok: false; readonly outcome: Exclude<DiagnoseOutcome, { status: "ok" }> };

  /** The running server for this file's language and folder, started if need be. */
  const acquire = async (input: DiagnoseRequest): Promise<Acquired> => {
    const languageId = languageIdForPath(input.relativePath);
    if (languageId === null) return { ok: false, outcome: { status: "unsupported" } };
    const spec = resolve(languageId);
    if (spec === null) return { ok: false, outcome: { status: "unsupported" } };

    const key = `${input.cwd}\u0000${spec.id}`;
    let session = sessions.get(key);
    if (session === undefined || session.dead) {
      const executable = findExecutable(spec.command, searchDirsFor(env), platform);
      if (executable === null) {
        return {
          ok: false,
          outcome: { status: "not-installed", server: spec.label, installHint: spec.installHint },
        };
      }
      const started = start(spec, input.cwd, executable, key);
      if (typeof started === "string") {
        return { ok: false, outcome: { status: "failed", server: spec.label, message: started } };
      }
      session = started;
      sessions.set(key, session);
    }
    const live = session;
    if (live.idle !== null) clearTimeout(live.idle);
    live.idle = setTimeout(() => stop(live), idleStopMs);
    live.idle.unref();

    if (!(await live.ready)) {
      stop(live);
      return {
        ok: false,
        outcome: {
          status: "failed",
          server: spec.label,
          message:
            live.lastError ?? "The language server did not start. Check that it runs on its own.",
        },
      };
    }
    return { ok: true, session: live, spec, languageId };
  };

  /** Tell the server what the editor holds right now; returns the document's URI. */
  const sync = (
    live: Session,
    languageId: string,
    input: DiagnoseRequest,
  ): { readonly uri: string; readonly before: number } => {
    const absolute = NodePath.join(input.cwd, ...input.relativePath.split("/"));
    const uri = pathToUri(absolute);
    const before = live.seq;
    const version = (live.versions.get(uri) ?? 0) + 1;
    live.versions.set(uri, version);
    send(
      live,
      version === 1
        ? notification(
            "textDocument/didOpen",
            didOpenParams(uri, languageId, version, input.contents),
          )
        : notification("textDocument/didChange", didChangeParams(uri, version, input.contents)),
    );
    return { uri, before };
  };

  return {
    async diagnose(input): Promise<DiagnoseOutcome> {
      const got = await acquire(input);
      if (!got.ok) return got.outcome;
      const { session: live, spec, languageId } = got;
      const { uri, before } = sync(live, languageId, input);
      await waitForDiagnostics(live, uri, before);
      if (live.dead) {
        return { status: "failed", server: spec.label, message: "The language server stopped." };
      }
      const list = live.latest.get(uriKey(uri))?.list ?? [];
      return {
        status: "ok",
        server: spec.label,
        diagnostics: list.map((item) => toDiagnostic(item, input.relativePath, spec.id)),
      };
    },
    async query(input): Promise<LanguageOutcome> {
      const got = await acquire(input);
      if (!got.ok) return got.outcome;
      const { session: live, spec, languageId } = got;
      const { uri } = sync(live, languageId, input);
      const empty = { definitions: [], completions: [], edits: [], symbols: [] } as const;

      const method =
        input.kind === "hover"
          ? "textDocument/hover"
          : input.kind === "definition"
            ? "textDocument/definition"
            : input.kind === "completion"
              ? "textDocument/completion"
              : input.kind === "symbols"
                ? "textDocument/documentSymbol"
                : input.kind === "references"
                  ? "textDocument/references"
                  : input.kind === "organize"
                    ? "textDocument/codeAction"
                    : "textDocument/formatting";
      const params =
        input.kind === "format"
          ? formattingParams(uri, { tabSize: input.tabSize, insertSpaces: input.insertSpaces })
          : input.kind === "symbols"
            ? { textDocument: { uri } }
            : input.kind === "references"
              ? {
                  ...(positionParams(uri, input.line, input.column) as object),
                  context: { includeDeclaration: true },
                }
              : input.kind === "organize"
                ? {
                    textDocument: { uri },
                    range: wholeDocument(input.contents),
                    context: { diagnostics: [], only: ["source.organizeImports"] },
                  }
                : positionParams(uri, input.line, input.column);

      live.lastError = null;
      const reply = await ask(live, method, params, QUERY_TIMEOUT_MS);
      if (live.dead) {
        return { status: "failed", server: spec.label, message: "The language server stopped." };
      }
      if (reply === undefined && live.lastError !== null) {
        return { status: "failed", server: spec.label, message: live.lastError };
      }

      switch (input.kind) {
        case "hover": {
          const hover = toHoverText(reply);
          return {
            status: "ok",
            server: spec.label,
            ...empty,
            ...(hover === null ? {} : { hover }),
          };
        }
        case "definition":
          return {
            status: "ok",
            server: spec.label,
            ...empty,
            definitions: toEditorLocations(reply) ?? [],
          };
        case "completion":
          return {
            status: "ok",
            server: spec.label,
            ...empty,
            completions:
              toCompletions(reply, wordBeforePosition(input.contents, input.line, input.column)) ??
              [],
          };
        case "references":
          return {
            status: "ok",
            server: spec.label,
            ...empty,
            definitions: toEditorLocations(reply) ?? [],
          };
        case "organize":
          return {
            status: "ok",
            server: spec.label,
            ...empty,
            edits: toOrganizeEdits(reply, uri) ?? [],
          };
        case "symbols":
          return { status: "ok", server: spec.label, ...empty, symbols: toSymbols(reply) ?? [] };
        case "format":
          return { status: "ok", server: spec.label, ...empty, edits: toEditorEdits(reply) ?? [] };
      }
    },
    dispose(): void {
      for (const session of Array.from(sessions.values())) stop(session, true);
    },
  };
}

let shared: LspHost | null = null;

/** The one host for this server process; its language servers stop when the process does. */
export function lspHost(): LspHost {
  if (shared === null) {
    const host = createLspHost();
    process.once("exit", () => host.dispose());
    shared = host;
  }
  return shared;
}

/** The range covering all of the text, zero-based, as a code-action request wants it. */
function wholeDocument(text: string) {
  const lines = text.split("\n");
  return {
    start: { line: 0, character: 0 },
    end: { line: lines.length - 1, character: (lines[lines.length - 1] ?? "").length },
  };
}

/** An outcome in the shape the RPC returns: positions only, the file is the caller's own. */
export function diagnoseResult(outcome: DiagnoseOutcome) {
  const none = [] as const;
  switch (outcome.status) {
    case "ok":
      return {
        status: "ok" as const,
        server: outcome.server,
        diagnostics: outcome.diagnostics.map(({ file: _file, ...rest }) => rest),
      };
    case "unsupported":
      return { status: "unsupported" as const, diagnostics: none };
    case "not-installed":
      return {
        status: "not-installed" as const,
        server: outcome.server,
        installHint: outcome.installHint,
        diagnostics: none,
      };
    case "failed":
      return {
        status: "failed" as const,
        server: outcome.server,
        message: outcome.message,
        diagnostics: none,
      };
  }
}

/**
 * An outcome in the shape the RPC returns. A definition inside the project carries its
 * workspace-relative path so the app can open it; one outside (a library) carries the absolute path only.
 */
export function languageResult(outcome: LanguageOutcome, cwd: string) {
  const none = { definitions: [], completions: [], edits: [], symbols: [] } as const;
  switch (outcome.status) {
    case "ok": {
      const root = NodePath.resolve(cwd);
      return {
        status: "ok" as const,
        server: outcome.server,
        ...(outcome.hover === undefined ? {} : { hover: outcome.hover }),
        definitions: outcome.definitions.map((one) => {
          const relative = NodePath.relative(root, one.path);
          const inside =
            relative.length > 0 && !relative.startsWith("..") && !NodePath.isAbsolute(relative);
          return {
            path: one.path,
            ...(inside ? { relativePath: relative.split(NodePath.sep).join("/") } : {}),
            line: one.line,
            column: one.column,
          };
        }),
        completions: outcome.completions,
        edits: outcome.edits,
        symbols: outcome.symbols,
      };
    }
    case "unsupported":
      return { status: "unsupported" as const, ...none };
    case "not-installed":
      return {
        status: "not-installed" as const,
        server: outcome.server,
        installHint: outcome.installHint,
        ...none,
      };
    case "failed":
      return {
        status: "failed" as const,
        server: outcome.server,
        message: outcome.message,
        ...none,
      };
  }
}
