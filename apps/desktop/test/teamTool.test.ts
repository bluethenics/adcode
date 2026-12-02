/**
 * The chat agent's side of Team on GitHub: the adcode_team tool, and the runner that reports
 * which files the agent writes and stops it once before a teammate's file.
 */
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ToolCallBlock, ToolRunner } from "@adcode/ai";
import { TEAM_TOOL, withTeam, writtenPaths, type TeamHooks } from "../src/main/team/teamTool.ts";

const call = (name: string, input: Record<string, unknown>): ToolCallBlock => ({ type: "tool-call", id: "c1", name, input });

function setup(warnFor: readonly string[] = []) {
  const ran: string[] = [];
  const wrote: string[][] = [];
  const notes: { text: string; to: string | null }[] = [];
  const warned = new Set<string>();
  const hooks: TeamHooks = {
    beforeWrite: async (_root, _session, paths) => {
      const hit = paths.find((path) => warnFor.includes(path) && !warned.has(path));
      if (hit === undefined) return null;
      warned.add(hit);
      return `Ana's agent is changing ${hit} right now.`;
    },
    wrote: (_root, _session, paths) => { wrote.push([...paths]); },
    status: async () => "Ana is working on the pricing page.",
    note: async (_root, text, to) => { notes.push({ text, to }); },
  };
  const inner: ToolRunner = { run: async (one) => { ran.push(one.name); return { content: "ok", isError: one.input["fail"] === true }; } };
  const runner = withTeam(inner, { hooks, root: () => "C:\\work\\shop", sessionId: () => "chat-1" });
  return { runner, ran, wrote, notes };
}

const signal = new AbortController().signal;

describe("writtenPaths", () => {
  it("knows the tools that write, and makes paths project-relative", () => {
    expect(writtenPaths({ name: "edit_file", input: { path: "src/app.ts" } }, null)).toEqual(["src/app.ts"]);
    expect(writtenPaths({ name: "move_file", input: { from: "a.ts", to: "b.ts" } }, null)).toEqual(["a.ts", "b.ts"]);
    expect(writtenPaths({ name: "delete_file", input: { path: "./old.ts" } }, null)).toEqual(["old.ts"]);
    expect(writtenPaths({ name: "read_file", input: { path: "src/app.ts" } }, null)).toBeNull();
    // An absolute path in this platform's own form (a C:\ root only exists on Windows).
    const shop = resolve("/work/shop");
    expect(writtenPaths({ name: "edit_file", input: { path: join(shop, "src", "app.ts") } }, shop)).toEqual(["src/app.ts"]);
  });
});

describe("withTeam", () => {
  it("tells the team which files the agent wrote, and only the ones that were written", async () => {
    const { runner, wrote } = setup();
    await runner.run(call("edit_file", { path: "src/app.ts" }), signal);
    await runner.run(call("edit_file", { path: "src/broken.ts", fail: true }), signal);
    await runner.run(call("read_file", { path: "src/app.ts" }), signal);
    expect(wrote).toEqual([["src/app.ts"]]);
  });

  it("stops the agent once before a teammate's file without writing it, then lets it through", async () => {
    const { runner, ran } = setup(["src/pricing.tsx"]);
    const first = await runner.run(call("edit_file", { path: "src/pricing.tsx" }), signal);
    expect(first).toEqual({ content: "Ana's agent is changing src/pricing.tsx right now.", isError: true });
    expect(ran).toEqual([]);
    expect((await runner.run(call("edit_file", { path: "src/pricing.tsx" }), signal)).isError).toBe(false);
    expect(ran).toEqual(["edit_file"]);
  });

  it("answers the adcode_team tool: status, and notes for everyone or one person", async () => {
    const { runner, notes, ran } = setup();
    expect((await runner.run(call("adcode_team", { action: "status" }), signal)).content).toContain("pricing page");
    expect((await runner.run(call("adcode_team", { action: "note", text: "Login API is done: POST /api/session" }), signal)).content).toContain("whole team");
    await runner.run(call("adcode_team", { action: "note", text: "Can you rename Button?", to: "ana-1a2b3c4d" }), signal);
    expect(notes).toEqual([{ text: "Login API is done: POST /api/session", to: null }, { text: "Can you rename Button?", to: "ana-1a2b3c4d" }]);
    expect((await runner.run(call("adcode_team", { action: "note" }), signal)).isError).toBe(true);
    expect((await runner.run(call("adcode_team", { action: "dance" }), signal)).isError).toBe(true);
    expect(ran).toEqual([]);
  });

  it("is a deferred, mutating tool with two actions", () => {
    expect(TEAM_TOOL.mutating).toBe(true);
    expect((TEAM_TOOL.inputSchema["properties"] as { action: { enum: string[] } }).action.enum).toEqual(["status", "note"]);
  });
});
