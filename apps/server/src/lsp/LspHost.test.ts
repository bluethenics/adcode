// oxlint-disable effecttsgo/node-builtin-import -- Each test uses a real temporary folder and a real child process.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { afterEach, describe, expect, it } from "@effect/vitest";

import { createLspHost, findExecutable, type LspHost } from "./LspHost.ts";

const FAKE = NodeURL.fileURLToPath(new URL("./fixtures/fakeLanguageServer.mjs", import.meta.url));

const hosts: LspHost[] = [];
const folders: string[] = [];
afterEach(() => {
  for (const host of hosts.splice(0)) host.dispose();
  for (const folder of folders.splice(0)) {
    // Windows keeps a folder busy for a moment after its child process is killed.
    NodeFS.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

const project = (): string => {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "lsp-host-"));
  folders.push(folder);
  return folder;
};

const fakeHost = (): LspHost => {
  const host = createLspHost({
    env: { PATH: NodePath.dirname(process.execPath) },
    resolve: (languageId) =>
      languageId === "typescript"
        ? {
            id: "fake",
            label: "Fake server",
            languages: ["typescript"],
            command: NodePath.basename(process.execPath).replace(/\.exe$/i, ""),
            args: [FAKE],
            installHint: "n/a",
          }
        : null,
  });
  hosts.push(host);
  return host;
};

describe("language queries", () => {
  const ask = (
    host: LspHost,
    cwd: string,
    kind: "hover" | "definition" | "completion" | "format" | "symbols" | "references" | "organize",
    contents = "const a = 1;\n",
  ) =>
    host.query({
      cwd,
      relativePath: "src/a.ts",
      contents,
      kind,
      line: 2,
      column: 5,
      tabSize: 2,
      insertSpaces: true,
    });

  it("hover sends the caret as a zero-based position and returns the server's text", async () => {
    const outcome = await ask(fakeHost(), project(), "hover");
    expect(outcome).toMatchObject({ status: "ok", hover: "at 1:4" });
  });

  it("definition comes back in one-based editor coordinates", async () => {
    const outcome = await ask(fakeHost(), project(), "definition");
    if (outcome.status !== "ok") throw new Error(outcome.status);
    expect(outcome.definitions).toHaveLength(1);
    expect(outcome.definitions[0]).toMatchObject({ line: 1, column: 1 });
  });

  it("completion returns a checked, ordered list", async () => {
    const outcome = await ask(fakeHost(), project(), "completion");
    if (outcome.status !== "ok") throw new Error(outcome.status);
    expect(outcome.completions.map((item) => item.label)).toEqual(["alpha", "beta"]);
    expect(outcome.completions[0]?.kind).toBe("function");
  });

  it("format returns the edits for the text it was handed, not what is on disk", async () => {
    const outcome = await ask(fakeHost(), project(), "format", "const a = 1;   \n");
    if (outcome.status !== "ok") throw new Error(outcome.status);
    expect(outcome.edits).toEqual([
      { startLine: 1, startColumn: 13, endLine: 1, endColumn: 16, text: "" },
    ]);
  });

  it("outline returns a flat, nested-aware list in editor coordinates", async () => {
    const outcome = await ask(fakeHost(), project(), "symbols");
    if (outcome.status !== "ok") throw new Error(outcome.status);
    expect(outcome.symbols).toEqual([
      { name: "Greeter", kind: "class", depth: 0, line: 1, column: 7 },
      { name: "hello", kind: "method", depth: 1, line: 2, column: 3 },
    ]);
  });

  it("references come back as one-based locations", async () => {
    const outcome = await ask(fakeHost(), project(), "references");
    if (outcome.status !== "ok") throw new Error(outcome.status);
    expect(outcome.definitions.map((one) => one.line)).toEqual([1, 5]);
  });

  it("organize imports returns the edits the server's code action makes", async () => {
    const outcome = await ask(fakeHost(), project(), "organize");
    if (outcome.status !== "ok") throw new Error(outcome.status);
    expect(outcome.edits).toEqual([
      { startLine: 1, startColumn: 1, endLine: 1, endColumn: 2, text: "// sorted\n" },
    ]);
  });

  it("says plainly when no server covers the file", async () => {
    const outcome = await fakeHost().query({
      cwd: project(),
      relativePath: "notes.txt",
      contents: "",
      kind: "hover",
      line: 1,
      column: 1,
      tabSize: 2,
      insertSpaces: true,
    });
    expect(outcome).toEqual({ status: "unsupported" });
  });
});

describe("the language-server host", () => {
  it("reports what the server finds in the text it was given, with one-based positions", async () => {
    const cwd = project();
    const outcome = await fakeHost().diagnose({
      cwd,
      relativePath: "src/a.ts",
      contents: "const a = 1;\n  // PROBLEM later\n",
    });
    expect(outcome).toMatchObject({ status: "ok", server: "Fake server" });
    if (outcome.status !== "ok") return;
    expect(outcome.diagnostics).toEqual([
      {
        file: "src/a.ts",
        line: 2,
        column: 6,
        endLine: 2,
        endColumn: 11,
        severity: "warning",
        source: "fake",
        code: "fixme",
        message: "Resolve this PROBLEM",
      },
    ]);
  });

  it("follows edits: the same file again gets fresh diagnostics", async () => {
    const cwd = project();
    const host = fakeHost();
    const first = await host.diagnose({ cwd, relativePath: "a.ts", contents: "// PROBLEM\n" });
    const second = await host.diagnose({
      cwd,
      relativePath: "a.ts",
      contents: "const fine = 1;\n",
    });
    expect(first.status === "ok" && first.diagnostics.length).toBe(1);
    expect(second.status === "ok" && second.diagnostics.length).toBe(0);
  });

  it("says a file type nobody serves is unsupported", async () => {
    const outcome = await fakeHost().diagnose({
      cwd: project(),
      relativePath: "notes.txt",
      contents: "x",
    });
    expect(outcome).toEqual({ status: "unsupported" });
  });

  it("says not installed, with the command that fixes it, when the server is missing", async () => {
    const host = createLspHost({ env: { PATH: "" } });
    hosts.push(host);
    const outcome = await host.diagnose({ cwd: project(), relativePath: "a.ts", contents: "x" });
    expect(outcome).toMatchObject({ status: "not-installed" });
    if (outcome.status === "not-installed") expect(outcome.installHint).toContain("npm install");
  });

  it("looks for a server on PATH only, never in the project's own folders", async () => {
    const cwd = project();
    const bin = NodePath.join(cwd, "node_modules", ".bin");
    NodeFS.mkdirSync(bin, { recursive: true });
    NodeFS.writeFileSync(NodePath.join(bin, "typescript-language-server.cmd"), "");
    NodeFS.writeFileSync(NodePath.join(bin, "typescript-language-server"), "");
    const host = createLspHost({ env: { PATH: "" } });
    hosts.push(host);
    const outcome = await host.diagnose({ cwd, relativePath: "a.ts", contents: "x" });
    expect(outcome.status).toBe("not-installed");
  });

  it("finds an executable in a directory, trying Windows suffixes only on Windows", () => {
    const dir = project();
    NodeFS.writeFileSync(NodePath.join(dir, "tool.cmd"), "");
    expect(findExecutable("tool", [dir], "win32")).toBe(NodePath.join(dir, "tool.cmd"));
    expect(findExecutable("tool", [dir], "linux")).toBeNull();
  });
});
