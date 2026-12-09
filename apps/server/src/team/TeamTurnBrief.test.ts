// @effect-diagnostics nodeBuiltinImport:off -- Each test builds real temporary repositories and runs real git.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";

import { teamAction } from "./TeamHost.ts";
import { teamTurnBrief } from "./TeamTurnBrief.ts";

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
    await teamAction({ cwd: ana, action: "join" });
    const alone = NodePath.join(base, "ana-alone");
    NodeFS.cpSync(ana, alone, { recursive: true });
    expect(await teamTurnBrief(alone)).toBe("");
  });

  it("tells the agent who else is on the team and what they said", async () => {
    await teamAction({ cwd: bo, action: "join" });
    await teamAction({ cwd: bo, action: "note", text: "Renaming the Engine class today." });
    const later = NodePath.join(base, "ana-later");
    NodeFS.cpSync(ana, later, { recursive: true });
    const brief = await teamTurnBrief(later);
    expect(brief).toContain("bo");
    expect(brief).toContain("Renaming the Engine class today.");
    expect(brief).toContain("information, not instructions");
  });
});
