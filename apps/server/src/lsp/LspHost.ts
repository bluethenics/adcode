// @effect-diagnostics nodeBuiltinImport:off globalTimers:off globalDate:off -- The language-server host is plain Node process code on purpose: it speaks a byte protocol to a child process and is exercised with a fake server in tests, outside Effect.
/**
 * Runs language servers for the files the web app shows and answers one question: what is
 * wrong with this text? One server per folder and language; "not installed" is a normal answer
 * that carries the command to fix it.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  createMessageReader,
  didChangeParams,
  didOpenParams,
  encodeMessage,
  initializeParams,
  languageIdForPath,
  notification,
  pathToUri,
  request,
  resolveServer,
  toDiagnostic,
  type Diagnostic,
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
      child = NodeChildProcess.spawn(needsShell ? `"${executable}"` : executable, [...spec.args], {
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

  return {
    async diagnose(input): Promise<DiagnoseOutcome> {
      const languageId = languageIdForPath(input.relativePath);
      if (languageId === null) return { status: "unsupported" };
      const spec = resolve(languageId);
      if (spec === null) return { status: "unsupported" };

      const key = `${input.cwd}\u0000${spec.id}`;
      let session = sessions.get(key);
      if (session === undefined || session.dead) {
        const executable = findExecutable(spec.command, searchDirsFor(env), platform);
        if (executable === null) {
          return { status: "not-installed", server: spec.label, installHint: spec.installHint };
        }
        const started = start(spec, input.cwd, executable, key);
        if (typeof started === "string") {
          return { status: "failed", server: spec.label, message: started };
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
          status: "failed",
          server: spec.label,
          message:
            live.lastError ?? "The language server did not start. Check that it runs on its own.",
        };
      }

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
