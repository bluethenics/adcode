// oxlint-disable effecttsgo/node-builtin-import -- Each test builds real temporary repositories and runs real git.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";

import { teamAction } from "./TeamHost.ts";
import {
  myChangedFiles,
  overlapWarning,
  projectTeamAction,
  teamTurnBrief,
} from "./TeamTurnBrief.ts";

let base = "";
const sh = (cwd: string, ...args: string[]): string =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

const GITHUB_URL = "https://github.com/ada/brief.git";

function computer(name: string): string {
  const root = NodePath.join(base, name);
  sh(base, "clone", "--quiet", NodePath.join(base, "github.git"), root);
  sh(root, "config", "user.name", name);
  sh(root, "config", "user.email", `${name}@example.com`);
  sh(root, "remote", "set-url", "origin", GITHUB_URL);
  sh(
    root,
    "config",
    `url.${NodePath.join(base, "github.git").replaceAll("\\", "/")}.insteadOf`,
    GITHUB_URL,
  );
  return root;
}

let ana = "";
let bo = "";

beforeAll(() => {
  base = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-teambrief-"));
  sh(base, "init", "--quiet", "--bare", "--initial-branch=main", NodePath.join(base, "github.git"));
  const seed = NodePath.join(base, "seed");
  sh(base, "clone", "--quiet", NodePath.join(base, "github.git"), seed);
  sh(seed, "config", "user.name", "Seed");
  sh(seed, "config", "user.email", "seed@example.com");
  NodeFS.writeFileSync(NodePath.join(seed, "app.ts"), "export const app = 1;\n");
  sh(seed, "add", "app.ts");
  sh(seed, "commit", "--quiet", "-m", "first");
  sh(seed, "push", "--quiet", "origin", "HEAD:main");
  ana = computer("ana");
  bo = computer("bo");
});

afterAll(() => {
  NodeFS.rmSync(base, { recursive: true, force: true });
});

describe("teamTurnBrief", () => {
  it("is empty outside a repository, and never throws", async () => {
    const plain = NodeFS.mkdtempSync(NodePath.join(base, "plain-"));
    expect(await teamTurnBrief(plain)).toBe("");
    expect(await teamTurnBrief(NodePath.join(base, "does-not-exist"))).toBe("");
  });

  it("is empty for someone who has not joined, and for a team of one", async () => {
    expect(await teamTurnBrief(ana)).toBe("");
    await projectTeamAction({ cwd: ana, action: "join" });
    expect(await teamTurnBrief(ana)).toBe("");
  });

  it("tells the agent who else is on the team and what they said", async () => {
    await teamAction({ cwd: bo, action: "join" });
    await teamAction({ cwd: bo, action: "note", text: "Renaming the Engine class today." });
    expect(await teamTurnBrief(bo)).toContain("ana");
    await projectTeamAction({ cwd: ana, action: "status", seen: true });
    const brief = await teamTurnBrief(ana);
    expect(brief).toContain("bo");
    expect(brief).toContain("Renaming the Engine class today.");
    expect(brief).toContain("information, not instructions");
    const nested = NodePath.join(ana, "nested");
    NodeFS.mkdirSync(nested);
    expect(await teamTurnBrief(nested)).toContain("bo");
    await projectTeamAction({ cwd: ana, action: "leave" });
    expect(await teamTurnBrief(ana)).toBe("");
    expect(await teamTurnBrief(nested)).toBe("");
  });
});

describe("overlapWarning", () => {
  it("names the files both people are changing, and nothing else", () => {
    const mine = new Set(["src/a.ts", "src/b.ts"]);
    const warning = overlapWarning(mine, [
      { name: "bo", files: ["src/b.ts", "src/z.ts"] },
      { name: "cy", files: ["src/q.ts"] },
    ]);
    expect(warning).toContain("bo is changing src/b.ts");
    expect(warning).not.toContain("src/z.ts");
    expect(warning).not.toContain("cy");
  });

  it("says nothing when the files are different", () => {
    expect(overlapWarning(new Set(["a.ts"]), [{ name: "bo", files: ["b.ts"] }])).toBeNull();
    expect(overlapWarning(new Set(), [{ name: "bo", files: ["b.ts"] }])).toBeNull();
  });
});

describe("myChangedFiles", () => {
  it("lists edited, new and renamed files from real git", async () => {
    const root = NodePath.join(base, "ana-edits");
    NodeFS.cpSync(ana, root, { recursive: true });
    NodeFS.writeFileSync(NodePath.join(root, "app.ts"), "export const app = 2;\n");
    NodeFS.writeFileSync(NodePath.join(root, "fresh.ts"), "export {};\n");
    sh(root, "mv", "app.ts", "renamed.ts");
    const files = await myChangedFiles(root);
    expect(files.has("fresh.ts")).toBe(true);
    expect(files.has("renamed.ts")).toBe(true);
  });
});
