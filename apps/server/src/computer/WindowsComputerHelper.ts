// @effect-diagnostics nodeBuiltinImport:off -- A long-lived child speaking a line protocol; requests outlive fiber interruption.
// @effect-diagnostics globalTimers:off -- Request deadlines and idle shutdown belong to the child they stop.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";

import { windowsPowerShellPath } from "@t3tools/shared/windowsSystem";
import * as Schema from "effect/Schema";

import { WINDOWS_HELPER_SOURCE } from "./windowsHelperSource.ts";

/** How to start a helper. Tests start a fake one that speaks the same protocol. */
export interface HelperLaunch {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly env?: NodeJS.ProcessEnv;
}

export type HelperReply =
  | { readonly ok: true; readonly result: unknown }
  | { readonly ok: false; readonly code: string; readonly message: string };

export interface HelperHello {
  readonly version: string;
  readonly pid: number;
}

/** A failure of the helper process itself, as opposed to an operation it refused. */
export class HelperProcessError extends Schema.TaggedError<HelperProcessError>()(
  "HelperProcessError",
  {
    code: Schema.Literals(["helper_unavailable", "timeout", "helper_error"]),
    detail: Schema.String,
    /** What the helper wrote to stderr, for the local log only. */
    diagnostics: Schema.optional(Schema.String),
  },
) {
  override get message(): string {
    return this.detail;
  }
}

const isHelperProcessError = Schema.is(HelperProcessError);

export interface Protection {
  readonly protectedPids: ReadonlyArray<number>;
  readonly protectedPaths: ReadonlyArray<string>;
}

const STDERR_KEPT = 4_000;

interface Pending {
  readonly resolve: (reply: HelperReply) => void;
  readonly reject: (error: HelperProcessError) => void;
}

/** One running helper. It answers one request at a time, each on its own stdout line. */
export class HelperConnection {
  readonly #child: NodeChildProcess.ChildProcessWithoutNullStreams;
  readonly #pending = new Map<number, Pending>();
  #nextId = 1;
  #stderr = "";
  #exited = false;
  #exitListeners: Array<() => void> = [];
  hello: HelperHello | undefined;

  private constructor(child: NodeChildProcess.ChildProcessWithoutNullStreams) {
    this.#child = child;
  }

  get alive(): boolean {
    return !this.#exited;
  }

  static start(launch: HelperLaunch, startTimeoutMs: number): Promise<HelperConnection> {
    return new Promise((resolve, reject) => {
      let child: NodeChildProcess.ChildProcessWithoutNullStreams;
      try {
        child = NodeChildProcess.spawn(launch.command, [...launch.args], {
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
          ...(launch.env === undefined ? {} : { env: launch.env }),
        });
      } catch (cause) {
        reject(
          new HelperProcessError({
            code: "helper_unavailable",
            detail: "ADCode could not start its computer-use helper.",
            diagnostics: String(cause),
          }),
        );
        return;
      }
      const connection = new HelperConnection(child);
      let settled = false;
      const fail = (error: HelperProcessError) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      };
      const timer = setTimeout(() => {
        fail(
          new HelperProcessError({
            code: "helper_unavailable",
            detail: "ADCode's computer-use helper did not start in time.",
            diagnostics: connection.#stderr,
          }),
        );
        connection.kill();
      }, startTimeoutMs);
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        connection.#stderr = (connection.#stderr + chunk).slice(-STDERR_KEPT);
      });
      child.stdin.on("error", () => {});
      child.on("error", (cause) => {
        connection.#markExited(`spawn error: ${cause.message}`);
        fail(
          new HelperProcessError({
            code: "helper_unavailable",
            detail: "ADCode could not start its computer-use helper.",
            diagnostics: cause.message,
          }),
        );
      });
      child.on("exit", (code, signal) => {
        connection.#markExited(`exit ${code ?? signal ?? "unknown"}`);
        fail(
          new HelperProcessError({
            code: "helper_unavailable",
            detail: startFailure(connection.#stderr),
            diagnostics: connection.#stderr,
          }),
        );
      });
      NodeReadline.createInterface({ input: child.stdout, crlfDelay: Infinity }).on(
        "line",
        (line) => {
          if (!line.startsWith("{")) return;
          let message: Readonly<Record<string, unknown>>;
          try {
            message = JSON.parse(line) as Readonly<Record<string, unknown>>;
          } catch {
            return;
          }
          if (message.id === null || message.id === undefined) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            connection.hello = readHello(message.result);
            resolve(connection);
            return;
          }
          const id = Number(message.id);
          const pending = connection.#pending.get(id);
          if (pending === undefined) return;
          connection.#pending.delete(id);
          pending.resolve(
            message.ok === true
              ? { ok: true, result: message.result }
              : {
                  ok: false,
                  code: typeof message.code === "string" ? message.code : "helper_error",
                  message: typeof message.message === "string" ? message.message : "",
                },
          );
        },
      );
    });
  }

  request(
    op: string,
    args: Readonly<Record<string, unknown>>,
    timeoutMs: number,
  ): Promise<HelperReply> {
    if (this.#exited) {
      return Promise.reject(
        new HelperProcessError({
          code: "helper_error",
          detail: "The computer-use helper stopped.",
        }),
      );
    }
    const id = this.#nextId++;
    return new Promise<HelperReply>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.#pending.delete(id)) return;
        // A helper stuck in an accessibility call cannot be interrupted; a new one starts next time.
        this.kill();
        reject(
          new HelperProcessError({
            code: "timeout",
            detail: `The computer did not answer within ${Math.round(timeoutMs / 1000)} seconds. The app may be busy or showing a dialog.`,
          }),
        );
      }, timeoutMs);
      this.#pending.set(id, {
        resolve: (reply) => {
          clearTimeout(timer);
          resolve(reply);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.#child.stdin.write(`${JSON.stringify({ id, op, args })}\n`);
    });
  }

  onExit(listener: () => void): void {
    if (this.#exited) listener();
    else this.#exitListeners.push(listener);
  }

  /** Asks the helper to finish; it is killed if it has not after a moment. */
  stop(): void {
    if (this.#exited) return;
    this.#child.stdin.write(`${JSON.stringify({ id: 0, op: "exit" })}\n`);
    this.#child.stdin.end();
    setTimeout(() => this.kill(), 2_000).unref();
  }

  /** Gone at once for callers, so the next request starts a new helper instead of waiting on this one's exit. */
  kill(): void {
    if (this.#exited) return;
    this.#child.kill();
    this.#markExited("stopped by ADCode");
  }

  #markExited(detail: string): void {
    if (this.#exited) return;
    this.#exited = true;
    const error = new HelperProcessError({
      code: "helper_error",
      detail: "The computer-use helper stopped unexpectedly. It starts again on the next call.",
      diagnostics: `${detail}\n${this.#stderr}`,
    });
    for (const pending of this.#pending.values()) pending.reject(error);
    this.#pending.clear();
    for (const listener of this.#exitListeners) listener();
    this.#exitListeners = [];
  }
}

function readHello(value: unknown): HelperHello {
  const hello =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return {
    version: typeof hello.version === "string" ? hello.version : "",
    pid: typeof hello.pid === "number" ? hello.pid : 0,
  };
}

/** The agent-facing reason a helper never said hello, from what it wrote to stderr. */
function startFailure(stderr: string): string {
  if (/language mode/iu.test(stderr)) {
    return "Windows PowerShell is restricted on this computer (Constrained Language Mode), so ADCode cannot start its computer-use helper. Tell the user; their administrator controls this.";
  }
  if (/virus|malicious|antivirus|ScriptContainedMaliciousContent/iu.test(stderr)) {
    return "Security software on this computer blocked ADCode's computer-use helper. Tell the user, who can allow it.";
  }
  return "ADCode's computer-use helper could not start on this computer. Tell the user.";
}

/**
 * Starts the helper on first use, sends it one request at a time, and starts a new one after it
 * stops or hangs. A new helper first lets go of keys and buttons a stopped one may have held.
 */
export class HelperSupervisor {
  readonly #launch: () => Promise<HelperLaunch>;
  readonly #protection: Protection;
  readonly #idleMs: number;
  readonly #startTimeoutMs: number;
  #connection: HelperConnection | undefined;
  #queue: Promise<unknown> = Promise.resolve();
  #idleTimer: ReturnType<typeof setTimeout> | undefined;
  #needsRelease = false;
  #closed = false;

  constructor(options: {
    readonly launch: () => Promise<HelperLaunch>;
    readonly protection: Protection;
    readonly idleMs: number;
    readonly startTimeoutMs: number;
  }) {
    this.#launch = options.launch;
    this.#protection = options.protection;
    this.#idleMs = options.idleMs;
    this.#startTimeoutMs = options.startTimeoutMs;
  }

  call(
    op: string,
    args: Readonly<Record<string, unknown>>,
    timeoutMs: number,
  ): Promise<HelperReply> {
    const run = this.#queue.then(() => this.#run(op, args, timeoutMs));
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /** Whether a helper is running; anything it showed went away with the last one. */
  get running(): boolean {
    return this.#connection?.alive === true;
  }

  shutdown(): void {
    this.#closed = true;
    if (this.#idleTimer !== undefined) clearTimeout(this.#idleTimer);
    this.#connection?.stop();
    this.#connection = undefined;
  }

  async #run(
    op: string,
    args: Readonly<Record<string, unknown>>,
    timeoutMs: number,
  ): Promise<HelperReply> {
    if (this.#closed) {
      throw new HelperProcessError({
        code: "helper_unavailable",
        detail: "ADCode is shutting down.",
      });
    }
    const connection = await this.#ensure();
    this.#scheduleIdle();
    try {
      return await connection.request(op, args, timeoutMs);
    } catch (error) {
      if (isHelperProcessError(error) && error.code !== "helper_unavailable") {
        this.#needsRelease = true;
      }
      throw error;
    }
  }

  async #ensure(): Promise<HelperConnection> {
    if (this.#connection?.alive) return this.#connection;
    this.#connection = undefined;
    const connection = await HelperConnection.start(await this.#launch(), this.#startTimeoutMs);
    connection.onExit(() => {
      if (this.#connection === connection) this.#connection = undefined;
    });
    const helperPid = connection.hello?.pid ?? 0;
    const configured = await connection.request(
      "configure",
      {
        protectedPids: [...this.#protection.protectedPids, ...(helperPid > 0 ? [helperPid] : [])],
        protectedPaths: this.#protection.protectedPaths,
      },
      10_000,
    );
    if (!configured.ok) {
      connection.kill();
      throw new HelperProcessError({
        code: "helper_unavailable",
        detail: "ADCode's computer-use helper refused its setup.",
        diagnostics: configured.message,
      });
    }
    if (this.#needsRelease) {
      this.#needsRelease = false;
      await connection.request("release", {}, 5_000).catch(() => undefined);
    }
    this.#connection = connection;
    return connection;
  }

  #scheduleIdle(): void {
    if (this.#idleTimer !== undefined) clearTimeout(this.#idleTimer);
    this.#idleTimer = setTimeout(() => {
      this.#idleTimer = undefined;
      // Queued, so it never stops a helper in the middle of a request.
      this.#queue = this.#queue.then(() => {
        this.#connection?.stop();
        this.#connection = undefined;
      });
    }, this.#idleMs);
    this.#idleTimer.unref?.();
  }
}

/** Single quotes inside a PowerShell single-quoted string. */
const powerShellLiteral = (value: string) => `'${value.replaceAll("'", "''")}'`;

const REFERENCED_ASSEMBLIES = [
  "System.Drawing",
  "System.Windows.Forms",
  "UIAutomationClient",
  "UIAutomationTypes",
  "WindowsBase",
  "System.Web.Extensions",
  "Microsoft.CSharp",
  "System.Core",
];

export const helperSourceHash = () =>
  NodeCrypto.createHash("sha256").update(WINDOWS_HELPER_SOURCE).digest("hex").slice(0, 16);

/**
 * Writes this version's source beside its compiled copy, then returns the PowerShell command that
 * compiles it on first use (Add-Type, a second or two) and runs it. Older versions are removed.
 */
export async function windowsHelperLaunch(
  directory: string,
  env: NodeJS.ProcessEnv,
): Promise<HelperLaunch> {
  const hash = helperSourceHash();
  const source = NodePath.join(directory, `AdcodeComputer-${hash}.cs`);
  const library = NodePath.join(directory, `AdcodeComputer-${hash}.dll`);
  await NodeFSP.mkdir(directory, { recursive: true });
  const existing = await NodeFSP.readFile(source, "utf8").catch(() => undefined);
  if (existing !== WINDOWS_HELPER_SOURCE)
    await NodeFSP.writeFile(source, WINDOWS_HELPER_SOURCE, "utf8");
  for (const name of await NodeFSP.readdir(directory).catch(() => [])) {
    if (name.startsWith("AdcodeComputer-") && !name.includes(hash)) {
      // A running helper keeps its library open; it goes next time.
      await NodeFSP.rm(NodePath.join(directory, name), { force: true }).catch(() => {});
    }
  }
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$ProgressPreference = 'SilentlyContinue'",
    `$dll = ${powerShellLiteral(library)}`,
    "if (-not (Test-Path -LiteralPath $dll)) {",
    `  $src = [IO.File]::ReadAllText(${powerShellLiteral(source)})`,
    "  $tmp = $dll + '.' + $PID + '.tmp'",
    `  Add-Type -TypeDefinition $src -Language CSharp -ReferencedAssemblies @(${REFERENCED_ASSEMBLIES.map(powerShellLiteral).join(",")}) -OutputAssembly $tmp -OutputType Library`,
    "  try { Move-Item -LiteralPath $tmp -Destination $dll -ErrorAction Stop } catch { if (-not (Test-Path -LiteralPath $dll)) { throw } }",
    "}",
    "Add-Type -LiteralPath $dll",
    "[AdcodeComputer.Host]::Run()",
  ].join("\n");
  return {
    command: windowsPowerShellPath(env),
    args: ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
  };
}
