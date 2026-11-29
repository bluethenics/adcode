import { describe, expect, it } from "vitest";
import {
  CODE_LIMITS,
  RUN_CODE_NAME,
  clipText,
  codeApi,
  codeModeOn,
  declarationFor,
  describeCalls,
  formatCodeResult,
  runCodeDefinition,
  schemaType,
  scriptTimeout,
  scriptableTools,
} from "../src/codeMode.ts";
import { BUILT_IN_TOOLS, READ_FILE, SEARCH } from "../src/tools.ts";

describe("code mode: the typed API", () => {
  it("writes a tool's JSON Schema as a TypeScript signature", () => {
    const text = declarationFor(READ_FILE);
    expect(text).toContain("tools.read_file(input: {");
    expect(text).toMatch(/path: string;/);
    expect(text).toMatch(/offset\?: number;/);
    expect(text).toMatch(/line_numbers\?: boolean;/);
    expect(text).toContain("Promise<string>");
  });

  it("types enums, arrays and nested objects", () => {
    expect(schemaType({ type: "string", enum: ["a", "b"] })).toBe('"a" | "b"');
    expect(schemaType({ type: "array", items: { type: "string" } })).toBe("string[]");
    expect(schemaType({ type: "array", items: { type: "object", properties: { x: { type: "integer" } }, required: ["x"] } })).toMatch(/^Array<\{\n\s+x: number;\n\}>$/);
    expect(schemaType({ type: "object" })).toBe("Record<string, unknown>");
  });

  it("lists and describes tools on demand, so their schemas are not sent up front", () => {
    const api = codeApi([READ_FILE, SEARCH]);
    expect(api.list("").split("\n").map((line) => line.split(":")[0])).toEqual(["read_file", "search"]);
    expect(api.list("")).toContain("read_file: Read a file from the open workspace");
    expect(api.list("regular expression")).toMatch(/^search:/);
    expect(api.list("nothing-like-this")).toMatch(/No tool matches/);
    expect(api.describe("search")).toContain("tools.search(input: {");
    expect(api.describe("read")).toMatch(/Did you mean read_file/);
  });

  it("keeps the loop's own and the person-facing tools out of scripts", () => {
    const names = scriptableTools(BUILT_IN_TOOLS).map((tool) => tool.name);
    expect(names).toContain("read_file");
    expect(names).toContain("edit_file");
    expect(names).not.toContain("ask_user");
    expect(names).not.toContain("update_plan");
    expect(names).not.toContain(RUN_CODE_NAME);
  });

  it("keeps run_code's definition short: it rides on every request", () => {
    const tool = runCodeDefinition(scriptableTools(BUILT_IN_TOOLS));
    expect(tool.name).toBe(RUN_CODE_NAME);
    expect(tool.description).toMatch(/api\.list/);
    // Measured in docs/code-mode-2026-11-30.md; a longer one costs every conversation.
    expect(JSON.stringify(tool).length).toBeLessThan(700);
    expect(tool.inputSchema["required"]).toEqual(["code"]);
    expect(tool.mutating).toBe(true);
  });
});

describe("code mode: what comes back", () => {
  it("leaves short output alone and clips long output to the limit, start and end kept", () => {
    expect(clipText("short", 100)).toBe("short");
    const long = `${"a".repeat(5000)}MIDDLE${"z".repeat(5000)}`;
    const clipped = clipText(long, 1000);
    expect(clipped.length).toBeLessThanOrEqual(1000);
    expect(clipped.startsWith("aaa")).toBe(true);
    expect(clipped.endsWith("zzz")).toBe(true);
    expect(clipped).not.toContain("MIDDLE");
    expect(clipped).toMatch(/characters cut/);
  });

  it("clips the whole result, and keeps the line counting tool calls whole", () => {
    const result = formatCodeResult({ output: "x".repeat(50_000) }, [{ name: "read_file", isError: false }]);
    expect(result.content.length).toBeLessThan(CODE_LIMITS.outputChars + 200);
    expect(result.content.endsWith("Tool calls: read_file x1.")).toBe(true);
    expect(result.isError).toBe(false);
  });

  it("reports printed output, the returned value and errors", () => {
    const result = formatCodeResult({ output: "found 3\n", value: "[1,2,3]", error: "ToolError: no such file" }, [
      { name: "read_file", isError: false },
      { name: "read_file", isError: true },
      { name: "search", isError: false },
    ]);
    expect(result.content).toBe("found 3\nReturned: [1,2,3]\nError: ToolError: no such file\nTool calls: read_file x2, search x1 (1 failed).");
    expect(result.isError).toBe(true);
  });

  it("says so when a script printed nothing", () => {
    expect(formatCodeResult({ output: "" }, []).content).toMatch(/printed nothing/);
    expect(describeCalls([])).toBe("Tool calls: none.");
  });

  it("keeps a requested timeout inside the limit", () => {
    expect(scriptTimeout({})).toBe(CODE_LIMITS.timeoutMs);
    expect(scriptTimeout({ timeout_seconds: 5 })).toBe(5000);
    expect(scriptTimeout({ timeout_seconds: 10_000 })).toBe(CODE_LIMITS.maxTimeoutMs);
    expect(scriptTimeout({ timeout_seconds: -1 })).toBe(CODE_LIMITS.timeoutMs);
  });

  it("is on unless the setting says off", () => {
    expect(codeModeOn(undefined)).toBe(true);
    expect(codeModeOn(false)).toBe(false);
    expect(codeModeOn(true)).toBe(true);
  });
});
