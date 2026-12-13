// oxlint-disable effecttsgo/node-builtin-import -- Real temporary repositories and real git.
/**
 * Keeping everyone's copy in step, against real git: one bare repository is GitHub, two
 * clones are two people. Sync must never force, never lose a commit, and never carry a
 * secret to GitHub.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { nodeGitExec } from "../src/gitExec.ts";
import { catchUp, looksSecret, shareCode, type CodeRepo } from "../src/teamCode.ts";

let base = "";
const sh = (cwd: string, ...args: string[]): string =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
let ana: CodeRepo;
let bo: CodeRepo;

function computer(name: string): CodeRepo {
  const root = NodePath.join(base, name);
  sh(base, "clone", "--quiet", NodePath.join(base, "github.git"), root);
  sh(root, "config", "user.name", name);
  sh(root, "config", "user.email", `${name}@x.com`);
  return { exec: nodeGitExec, root, remote: "origin" };
}

beforeAll(() => {
  base = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-team-code-"));
  sh(base, "init", "--quiet", "--bare", "--initial-branch=main", NodePath.join(base, "github.git"));
  const seed = NodePath.join(base, "seed");
  sh(base, "clone", "--quiet", NodePath.join(base, "github.git"), seed);
  sh(seed, "config", "user.name", "Seed");
  sh(seed, "config", "user.email", "seed@x.com");
  NodeFS.writeFileSync(NodePath.join(seed, "app.ts"), "export const title = 'Shop';\n");
  NodeFS.writeFileSync(NodePath.join(seed, "style.css"), "body {}\n");
  sh(seed, "add", "-A");
  sh(seed, "commit", "--quiet", "-m", "first");
  sh(seed, "push", "--quiet", "origin", "HEAD:main");
  ana = computer("ana");
  bo = computer("bo");
});

afterAll(() => {
  if (base) NodeFS.rmSync(base, { recursive: true, force: true });
});

describe("sharing code with the team", () => {
  it("commits and pushes the person's work, leaving secrets behind", async () => {
    NodeFS.writeFileSync(NodePath.join(ana.root, "app.ts"), "export const title = 'Shop!';\n");
    NodeFS.writeFileSync(NodePath.join(ana.root, "cart.ts"), "export const cart = [];\n");
    NodeFS.writeFileSync(NodePath.join(ana.root, ".env"), "STRIPE_KEY=sk_live_secret\n");
    const result = await shareCode(ana, "Add the cart");
    expect(result).toEqual({ kind: "done", branch: "main", pulled: 0, pushed: 1, left: [".env"] });
    const onGitHub = sh(
      NodePath.join(base, "github.git"),
      "ls-tree",
      "-r",
      "--name-only",
      "main",
    ).split("\n");
    expect(onGitHub.sort()).toEqual(["app.ts", "cart.ts", "style.css"]);
    expect(sh(NodePath.join(base, "github.git"), "log", "-1", "--format=%s", "main")).toBe(
      "Add the cart",
    );
    // The secret is still on the person's disk, untouched.
    expect(NodeFS.readFileSync(NodePath.join(ana.root, ".env"), "utf8")).toContain(
      "sk_live_secret",
    );
  });

  it("brings a teammate's work into a clean copy before a turn", async () => {
    expect(await catchUp(bo)).toEqual({
      kind: "done",
      branch: "main",
      pulled: 1,
      pushed: 0,
      left: [],
    });
    expect(NodeFS.existsSync(NodePath.join(bo.root, "cart.ts"))).toBe(true);
  });

  it("does not pull over the person's own uncommitted changes", async () => {
    NodeFS.writeFileSync(NodePath.join(bo.root, "style.css"), "body { color: red; }\n");
    expect((await catchUp(bo)).kind).toBe("blocked");
    expect(NodeFS.readFileSync(NodePath.join(bo.root, "style.css"), "utf8")).toContain("red");
  });

  it("puts the person's work on top of a teammate's when both changed different files", async () => {
    NodeFS.writeFileSync(NodePath.join(ana.root, "cart.ts"), "export const cart: string[] = [];\n");
    expect((await shareCode(ana, "Type the cart")).kind).toBe("done");
    // Bo's style.css change from the last test is still waiting.
    expect(await shareCode(bo, "Red text")).toEqual({
      kind: "done",
      branch: "main",
      pulled: 1,
      pushed: 1,
      left: [],
    });
    expect(
      sh(NodePath.join(base, "github.git"), "log", "--format=%s", "main").split("\n").slice(0, 2),
    ).toEqual(["Red text", "Type the cart"]);
  });

  it("stops on a conflict without losing either side or pushing", async () => {
    await catchUp(ana);
    NodeFS.writeFileSync(NodePath.join(ana.root, "app.ts"), "export const title = 'Ana';\n");
    expect((await shareCode(ana, "Ana's title")).kind).toBe("done");
    NodeFS.writeFileSync(NodePath.join(bo.root, "app.ts"), "export const title = 'Bo';\n");
    const result = await shareCode(bo, "Bo's title");
    expect(result).toEqual({ kind: "conflict", branch: "main", files: ["app.ts"] });
    // Bo's work is committed here, the rebase is undone, and GitHub still has Ana's.
    expect(sh(bo.root, "log", "-1", "--format=%s")).toBe("Bo's title");
    expect(sh(bo.root, "status", "--porcelain")).toBe("");
    expect(NodeFS.readFileSync(NodePath.join(bo.root, "app.ts"), "utf8")).toContain("'Bo'");
    expect(sh(NodePath.join(base, "github.git"), "log", "-1", "--format=%s", "main")).toBe(
      "Ana's title",
    );
  });

  it("pushes a branch GitHub does not have yet", async () => {
    sh(ana.root, "checkout", "--quiet", "-b", "ana/pricing");
    NodeFS.writeFileSync(NodePath.join(ana.root, "pricing.ts"), "export const plans = 3;\n");
    expect(await shareCode(ana, "Pricing")).toMatchObject({
      kind: "done",
      branch: "ana/pricing",
      pushed: 1,
    });
    expect(sh(NodePath.join(base, "github.git"), "branch", "--list", "ana/pricing")).toContain(
      "ana/pricing",
    );
  });
});

describe("looksSecret", () => {
  it("knows the usual secret files and nothing else", () => {
    for (const path of [
      ".env",
      "apps/web/.env.local",
      "certs/server.pem",
      "id_rsa",
      "deploy/service-account-prod.json",
      ".npmrc",
    ])
      expect(looksSecret(path)).toBe(true);
    for (const path of [
      "env.ts",
      "src/environment.ts",
      "keys.ts",
      "README.md",
      ".envrc.example.md",
    ])
      expect(looksSecret(path)).toBe(false);
  });
});
