/**
 * The sandbox `run_code` scripts run in (code mode, packages/ai/src/codeMode.ts).
 *
 * QuickJS compiled to WebAssembly: a whole JavaScript engine with its own heap and nothing of
 * the host inside it. A script there has no `require`, no `process`, no `fetch`, no filesystem,
 * no timers - only `console`, `tools.<name>()` and `api`, which this file puts there. Node's own
 * `vm` module was not an option: it is not a security boundary, and any host object handed in
 * leads back to `process` in one line.
 *
 * Every script gets a fresh engine - its own WebAssembly memory - so nothing one script leaves
 * behind reaches the next, and a script that blows its memory limit cannot hurt the next one.
 * The limits: a memory cap on the engine's heap, a wall-clock deadline checked both inside the
 * engine (an interrupt handler, for busy loops) and outside it (a timer, for a script waiting on
 * a slow tool), and the agent's cap on tool calls.
 *
 * TypeScript is accepted: Node's built-in type stripper turns it into JavaScript first, keeping
 * line numbers, and plain JavaScript passes through unchanged.
 */
import * as nodeModule from "node:module";
import type { CodeJob, CodeRunOutcome, CodeSandbox, ToolRunResult } from "@adcode/ai";
import type { QuickJSContext, QuickJSHandle, QuickJSRuntime, QuickJSSyncVariant, QuickJSWASMModule } from "quickjs-emscripten-core";

/** Most printed characters kept from one script; what comes back is clipped far below this. */
const MAX_COLLECTED = 1_000_000;

/** The engine's own stack, so deep recursion fails as an error rather than a crash. */
const STACK_BYTES = 1024 * 1024;

type Strip = (code: string) => string;

/** Node's type stripper, when this runtime has one: strip first, transform for enums and the like. */
function nodeStripper(): Strip | null {
  const strip = (nodeModule as unknown as { stripTypeScriptTypes?: (code: string, options?: { mode?: string; sourceMap?: boolean }) => string }).stripTypeScriptTypes;
  if (typeof strip !== "function") return null;
  return (code) => {
    try {
      return strip(code, { mode: "strip" });
    } catch (first) {
      try {
        return strip(code, { mode: "transform", sourceMap: false });
      } catch {
        throw first;
      }
    }
  };
}

const PAGE = 64 * 1024;
/** The engine's own starting heap: its data and stack, before any script allocates. */
const BASE_PAGES = 256;

/**
 * A fresh engine for each script, on a WebAssembly memory that cannot grow past the script's
 * limit. The single-file build carries its WebAssembly inline, so it bundles.
 *
 * The memory cap is the real limit. QuickJS's own `setMemoryLimit` is recorded but never
 * reached in this build - it counts allocations with malloc_usable_size, which WebAssembly
 * does not have, so a script measured past 300 MB under an 8 MB limit. A capped memory fails
 * the allocation instead, which QuickJS reports to the script as an out-of-memory error.
 */
async function freshModule(memoryBytes: number): Promise<QuickJSWASMModule> {
  const [{ newQuickJSWASMModuleFromVariant, newVariant }, variant] = await Promise.all([
    import("quickjs-emscripten-core"),
    import("@jitl/quickjs-singlefile-cjs-release-sync"),
  ]);
  const base = ((variant as { default?: unknown }).default ?? variant) as QuickJSSyncVariant;
  const wasmMemory = new WebAssembly.Memory({ initial: BASE_PAGES, maximum: BASE_PAGES + Math.ceil(memoryBytes / PAGE) });
  return newQuickJSWASMModuleFromVariant(newVariant(base, { wasmMemory }));
}

/**
 * What runs inside the engine before the script: console, the tools, the API, and the error a
 * failed tool throws. The host functions it starts from are taken off the global object, so a
 * script reaches the host only through these.
 */
const PRELUDE = `(() => {
  const print = globalThis.__print, call = globalThis.__call, list = globalThis.__list, describe = globalThis.__describe;
  const names = new Set(JSON.parse(globalThis.__names));
  for (const key of ["__print", "__call", "__list", "__describe", "__names"]) delete globalThis[key];
  const fmt = (value) => {
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.name + ": " + value.message;
    if (value === undefined) return "undefined";
    if (typeof value === "function") return "[function]";
    try { const text = JSON.stringify(value, null, 2); return text === undefined ? String(value) : text; } catch { return String(value); }
  };
  const line = (prefix) => (...values) => print(prefix + values.map(fmt).join(" "));
  globalThis.console = Object.freeze({ log: line(""), info: line(""), debug: line(""), warn: line("[warn] "), error: line("[error] ") });
  class ToolError extends Error {
    constructor(tool, message) { super(message); this.name = "ToolError"; this.tool = tool; }
  }
  globalThis.ToolError = ToolError;
  const invoke = async (name, input) => {
    const reply = JSON.parse(await call(name, JSON.stringify(input === undefined ? {} : input)));
    if (reply.isError) throw new ToolError(name, reply.content);
    return reply.content;
  };
  const tool = (name) => (input) => invoke(name, input);
  globalThis.tools = new Proxy(Object.freeze({}), {
    get: (_, name) => (typeof name === "string" ? tool(name) : undefined),
    has: (_, name) => names.has(name),
    ownKeys: () => [...names],
    getOwnPropertyDescriptor: (_, name) => (names.has(name) ? { enumerable: true, configurable: true, value: tool(name) } : undefined),
  });
  globalThis.api = Object.freeze({ list: (query = "") => list(String(query)), describe: (name) => describe(String(name)) });
})();`;

/** An engine error as one readable line, with the script line it came from when known. */
function describeError(value: unknown): string {
  if (typeof value === "object" && value !== null) {
    const error = value as { name?: unknown; message?: unknown; stack?: unknown };
    const head = `${typeof error.name === "string" ? error.name : "Error"}: ${typeof error.message === "string" ? error.message : JSON.stringify(value)}`;
    const where = typeof error.stack === "string" ? /script\.ts:(\d+)/.exec(error.stack)?.[1] : undefined;
    return where === undefined ? head : `${head} (line ${where})`;
  }
  return String(value);
}

/** The script's return value as text: strings as they are, anything else as JSON. */
function describeValue(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

export interface CodeSandboxOptions {
  /** TypeScript to JavaScript; defaults to Node's own stripper, or none. */
  readonly strip?: Strip | null;
  /** Where engines come from, given the script's memory limit. */
  readonly loadModule?: (memoryBytes: number) => Promise<QuickJSWASMModule>;
}

export function createCodeSandbox(options: CodeSandboxOptions = {}): CodeSandbox {
  const strip = options.strip === undefined ? nodeStripper() : options.strip;
  const loadModule = options.loadModule ?? freshModule;

  return {
    async run(job: CodeJob): Promise<CodeRunOutcome> {
      if (job.signal.aborted) return { output: "", error: "Stopped before the script started." };
      const wrapped = `(async () => {${job.code}\n})()`;
      let source = wrapped;
      if (strip !== null) {
        try {
          source = strip(wrapped);
        } catch {
          // Not valid TypeScript: let the engine say what is wrong with it as JavaScript.
          source = wrapped;
        }
      }

      const module = await loadModule(job.memoryBytes);
      const runtime: QuickJSRuntime = module.newRuntime();
      runtime.setMemoryLimit(job.memoryBytes);
      runtime.setMaxStackSize(STACK_BYTES);
      const deadline = Date.now() + job.timeoutMs;
      let stopped: "timeout" | "stopped" | null = null;
      runtime.setInterruptHandler(() => {
        if (job.signal.aborted) stopped ??= "stopped";
        else if (Date.now() > deadline) stopped ??= "timeout";
        return stopped !== null;
      });
      const vm: QuickJSContext = runtime.newContext();

      // Tool calls still running when the script ends, times out or is stopped get this abort.
      const own = new AbortController();
      const abortOwn = (): void => own.abort();
      job.signal.addEventListener("abort", abortOwn, { once: true });
      let alive = true;
      let output = "";
      let calls = 0;

      /** Why the host side gave up on the script, and how it wakes the wait below. */
      let broken: string | null = null;
      let breakOut: () => void = () => undefined;
      const explain = (text: string): string => /out of memory/i.test(text)
        ? `${text.replace(/^InternalError: /, "")} - the script passed its ${Math.round(job.memoryBytes / 1024 / 1024)} MB memory limit. Keep less in memory: summarise each result before reading the next.`
        : text;

      const pump = (): void => {
        if (!alive) return;
        const result = runtime.executePendingJobs() as unknown as { error?: QuickJSHandle; dispose?: () => void };
        result.error?.dispose();
      };
      const host = (name: string, fn: (...args: QuickJSHandle[]) => QuickJSHandle | undefined): void => {
        const handle = vm.newFunction(name, fn);
        vm.setProp(vm.global, name, handle);
        handle.dispose();
      };

      host("__print", (text) => {
        if (output.length < MAX_COLLECTED) {
          output += `${vm.getString(text!)}\n`;
          if (output.length >= MAX_COLLECTED) output += "... [output stopped here: the script printed more than a million characters]\n";
        }
        return undefined;
      });
      host("__list", (query) => vm.newString(job.api.list(vm.getString(query!))));
      host("__describe", (name) => vm.newString(job.api.describe(vm.getString(name!))));
      host("__call", (nameHandle, inputHandle) => {
        const name = vm.getString(nameHandle!);
        const raw = vm.getString(inputHandle!);
        const deferred = vm.newPromise();
        const settle = (result: ToolRunResult): void => {
          if (!alive) return;
          try {
            const reply = vm.newString(JSON.stringify({ content: result.content, isError: result.isError }));
            deferred.resolve(reply);
            reply.dispose();
            pump();
          } catch (error) {
            // No room left for the tool's answer (or the engine failed): end the script here.
            broken ??= error instanceof Error ? error.message : String(error);
            breakOut();
          }
        };
        calls += 1;
        let input: unknown = null;
        try {
          input = JSON.parse(raw);
        } catch {
          input = null;
        }
        const answer: Promise<ToolRunResult> = calls > job.maxCalls
          ? Promise.resolve({ content: `Not run: one script may make at most ${job.maxCalls} tool calls.`, isError: true })
          : typeof input !== "object" || input === null || Array.isArray(input)
            ? Promise.resolve({ content: `Pass ${name}'s input as an object, e.g. tools.${name}({ ... }).`, isError: true })
            : job.call(name, input as Record<string, unknown>, own.signal).catch((error: unknown) => ({ content: error instanceof Error ? error.message : "the tool failed", isError: true }));
        void answer.then(settle);
        return deferred.handle;
      });
      vm.setProp(vm.global, "__names", vm.newString(JSON.stringify(job.tools)));

      const finish = (outcome: CodeRunOutcome): CodeRunOutcome => {
        alive = false;
        own.abort();
        job.signal.removeEventListener("abort", abortOwn);
        // The engine and its memory go with this closure. Not disposed by hand: a handle a
        // half-run script still held would make QuickJS's leak assertion abort the module.
        return outcome;
      };
      const stoppedOutcome = (): CodeRunOutcome => stopped === "stopped"
        ? { output, error: "Stopped." }
        : { output, error: `The script ran past its ${Math.round(job.timeoutMs / 1000)}-second limit and was stopped. Do less per script, or pass timeout_seconds.`, timedOut: true };

      try {
        const prelude = vm.evalCode(PRELUDE, "prelude.js");
        if (prelude.error !== undefined) return finish({ output, error: `The sandbox failed to start: ${describeError(vm.dump(prelude.error))}` });
        prelude.value.dispose();

        const evaluated = vm.evalCode(source, "script.ts");
        if (evaluated.error !== undefined) {
          const error = vm.dump(evaluated.error);
          evaluated.error.dispose();
          return finish(stopped !== null ? stoppedOutcome() : { output, error: explain(describeError(error)) });
        }
        const settled = vm.resolvePromise(evaluated.value);
        evaluated.value.dispose();

        let timer: ReturnType<typeof setTimeout> | undefined;
        const limit = new Promise<"limit">((resolve) => {
          breakOut = () => resolve("limit");
          timer = setTimeout(() => {
            stopped ??= "timeout";
            resolve("limit");
          }, Math.max(0, deadline - Date.now()));
          own.signal.addEventListener("abort", () => {
            stopped ??= "stopped";
            resolve("limit");
          }, { once: true });
        });
        pump();
        const result = await Promise.race([settled, limit]);
        clearTimeout(timer);
        if (broken !== null) return finish({ output, error: explain(broken) });
        if (result === "limit" || stopped !== null) return finish(stoppedOutcome());

        if (result.error !== undefined) {
          const error = vm.dump(result.error);
          result.error.dispose();
          // Out of memory surfaces as an InternalError; say which limit it was.
          return finish({ output, error: explain(describeError(error)) });
        }
        const value = vm.dump(result.value);
        result.value.dispose();
        const shown = describeValue(value);
        return finish(shown === undefined ? { output } : { output, value: shown });
      } catch (error) {
        return finish(stopped !== null ? stoppedOutcome() : { output, error: error instanceof Error ? error.message : String(error) });
      }
    },
  };
}
