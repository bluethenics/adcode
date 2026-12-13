// oxlint-disable effecttsgo/node-builtin-import -- Each test builds real temporary repositories and runs real git.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";

import { teamAction } from "./TeamHost.ts";

let base = "";
const sh = (cwd: string, ...args: string[]): string =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

/** A one-line file, newline-terminated. */
const lines = (text: string): string => [text, ""].join(String.fromCharCode(10));

const GITHUB_URL = "https://github.com/ada/engine.git";

/** A clone whose remote reads as github.com but is served from the local bare repository. */
function computer(name: string, email: string): string {
  const root = NodePath.join(base, name);
  sh(base, "clone", "--quiet", NodePath.join(base, "github.git"), root);
  sh(root, "config", "user.name", name);
  sh(root, "config", "user.email", email);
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
  base = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-teamhost-"));
  sh(base, "init", "--quiet", "--bare", "--initial-branch=main", NodePath.join(base, "github.git"));
  const seed = NodePath.join(base, "seed");
  sh(base, "clone", "--quiet", NodePath.join(base, "github.git"), seed);
  sh(seed, "config", "user.name", "Seed");
  sh(seed, "config", "user.email", "seed@example.com");
  NodeFS.writeFileSync(NodePath.join(seed, "app.ts"), "export const app = 1;\n");
  sh(seed, "add", "app.ts");
  sh(seed, "commit", "--quiet", "-m", "first");
  sh(seed, "push", "--quiet", "origin", "HEAD:main");
  ana = computer("ana", "ana@example.com");
  bo = computer("bo", "bo@example.com");
});

afterAll(() => {
  NodeFS.rmSync(base, { recursive: true, force: true });
});

describe("teamAction", () => {
  it("says a folder with no github.com remote is not ready, and why", async () => {
    const plain = NodeFS.mkdtempSync(NodePath.join(base, "plain-"));
    sh(plain, "init", "--quiet");
    const result = await teamAction({ cwd: plain, action: "status" });
    expect(result.status).toBe("not-github");
    expect(result.message).toContain("GitHub");
  });

  it("says there is no team yet in a repository that has none", async () => {
    const result = await teamAction({ cwd: ana, action: "status" });
    expect(result).toMatchObject({ status: "team", exists: false, joined: false });
    expect(result.repository).toBe("ada/engine");
  });

  it("starts the team for the first person and lets a second join it", async () => {
    const started = await teamAction({ cwd: ana, action: "join" });
    expect(started).toMatchObject({ status: "team", exists: true, joined: true });
    expect(started.people.map((person) => person.name)).toEqual(["ana"]);

    const joined = await teamAction({ cwd: bo, action: "join" });
    expect(joined.joined).toBe(true);
    expect(joined.people.map((person) => person.name).sort()).toEqual(["ana", "bo"]);
    expect(joined.people.find((person) => person.me)?.name).toBe("bo");
  });

  it("delivers a note to the teammate it is for", async () => {
    const asBo = await teamAction({ cwd: bo, action: "status" });
    const anaId = asBo.people.find((person) => person.name === "ana")?.id;
    await teamAction({ cwd: ana, action: "note", text: "Taking the login page.", to: asBo.me?.id });
    const after = await teamAction({ cwd: bo, action: "status" });
    const note = after.feed.find((item) => item.text === "Taking the login page.");
    expect(note).toMatchObject({ kind: "note", who: "ana", toMe: true });
    expect(anaId).toBeDefined();
  });

  it("refuses an empty note and a note from someone who has not joined", async () => {
    const empty = await teamAction({ cwd: ana, action: "note", text: "   " });
    expect(empty.status).toBe("failed");
    const stranger = computer("cy", "cy@example.com");
    const outsider = await teamAction({ cwd: stranger, action: "note", text: "hi" });
    expect(outsider.status).toBe("failed");
    expect(outsider.message).toContain("Join the team");
  });

  it("removes only the person who leaves", async () => {
    const left = await teamAction({ cwd: bo, action: "leave" });
    expect(left.joined).toBe(false);
    expect(left.people.map((person) => person.name)).toEqual(["ana"]);
  });

  it("sync sends one person's work and brings it to the other, leaving secrets behind", async () => {
    NodeFS.writeFileSync(NodePath.join(ana, "feature.ts"), lines("export const feature = 1;"));
    NodeFS.writeFileSync(NodePath.join(ana, ".env"), lines("TOKEN=secret"));
    const sent = await teamAction({ cwd: ana, action: "sync" });
    expect(sent.sync).toMatchObject({ kind: "done", pushed: 1, left: [".env"] });

    const got = await teamAction({ cwd: bo, action: "sync" });
    expect(got.sync).toMatchObject({ kind: "done", pulled: 1 });
    expect(NodeFS.readFileSync(NodePath.join(bo, "feature.ts"), "utf8")).toContain("feature");
    expect(NodeFS.existsSync(NodePath.join(bo, ".env"))).toBe(false);
  });

  it("sync names the files when both people changed the same lines, and loses nothing", async () => {
    NodeFS.writeFileSync(NodePath.join(ana, "app.ts"), lines("export const app = 'ana';"));
    await teamAction({ cwd: ana, action: "sync" });
    NodeFS.writeFileSync(NodePath.join(bo, "app.ts"), lines("export const app = 'bo';"));
    const clash = await teamAction({ cwd: bo, action: "sync" });
    expect(clash.sync).toMatchObject({ kind: "conflict", files: ["app.ts"], pushed: 0 });
    expect(sh(bo, "status", "--porcelain")).toBe("");
    expect(sh(bo, "log", "--format=%s", "-1")).toContain("Team changes from bo");
  });

  it("never touches the checkout beyond what sync was asked to share", () => {
    // The only thing left is the .env that sync refused to carry to GitHub.
    expect(sh(ana, "status", "--porcelain")).toBe("?? .env");
    expect(sh(ana, "branch", "--show-current")).toBe("main");
  });
});
