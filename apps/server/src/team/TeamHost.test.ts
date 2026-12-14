// oxlint-disable effecttsgo/node-builtin-import -- Each test builds real temporary repositories and runs real git.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { withTeamActivity } from "@adcode/team";

import { teamAction, updateMyTeamFile } from "./TeamHost.ts";
import { TeamPublisher } from "./TeamPublisher.ts";
import { recordTeam } from "./TeamTelemetry.ts";
import { myChangedFiles } from "./TeamTurnBrief.ts";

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
/** A fixed time ahead of any clock, so the status always reads as fresh. */
const SOON = Date.UTC(2100, 0, 1);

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

  it("shows teammates what someone's agent is working on, then what it finished", async () => {
    const publisher = new TeamPublisher({
      update: updateMyTeamFile,
      changedFiles: myChangedFiles,
      record: recordTeam,
      now: () => SOON,
    });
    NodeFS.writeFileSync(NodePath.join(ana, "login.ts"), lines("export const login = 1;"));
    publisher.started(ana, "run-1", "Add the login page\nwith a remember-me box");
    await publisher.idle();

    const during = await teamAction({ cwd: bo, action: "status" });
    expect(during.people.find((person) => person.name === "ana")).toMatchObject({
      presence: "working",
      doing: "Add the login page",
      files: ["login.ts"],
    });
    expect(during.people.find((person) => person.name === "ana")?.since).toBeTypeOf("number");

    publisher.ended(ana, "run-1", true, "Added the login form with validation. Then more.");
    await publisher.idle();
    const after = await teamAction({ cwd: bo, action: "status" });
    expect(after.people.find((person) => person.name === "ana")).toMatchObject({
      presence: "here",
      last: "Added the login form with validation.",
    });
    expect(after.feed[0]).toMatchObject({ kind: "done", who: "ana", files: ["login.ts"] });
    NodeFS.rmSync(NodePath.join(ana, "login.ts"));
  });

  it("does not revive stale agent work when someone opens Team", async () => {
    await updateMyTeamFile(
      ana,
      (mine, branch) =>
        withTeamActivity(mine, [{ doing: "Old task", files: ["old.ts"], since: 1 }], branch, 1),
      () => "Ana is working",
    );
    const seen = await teamAction({ cwd: ana, action: "status", seen: true });
    expect(seen.people.find((person) => person.me)).toMatchObject({
      presence: "here",
      doing: "",
      files: [],
    });
  });

  it("keeps a note and a simultaneous agent update from the same person", async () => {
    const other = computer("laptop", "ana@example.com");
    sh(other, "config", "user.name", "ana");
    await Promise.all([
      teamAction({ cwd: ana, action: "note", text: "I am updating the parser." }),
      updateMyTeamFile(
        other,
        (mine, branch) =>
          withTeamActivity(
            mine,
            [{ doing: "Parser", files: ["parser.ts"], since: SOON }],
            branch,
            SOON,
          ),
        () => "Ana is working",
      ),
    ]);
    const after = await teamAction({ cwd: bo, action: "status" });
    expect(after.people.find((person) => person.name === "ana")).toMatchObject({
      doing: "Parser",
      at: SOON,
    });
    expect(after.feed.some((entry) => entry.text === "I am updating the parser.")).toBe(true);
  });

  it("publishes nothing for someone who is not on the team", async () => {
    const stranger = computer("dee", "dee@example.com");
    const outcome = await updateMyTeamFile(
      stranger,
      (mine) => mine,
      () => "x",
    );
    expect(outcome).toBe("skipped");
  });

  it("refuses an empty note and a note from someone who has not joined", async () => {
    const empty = await teamAction({ cwd: ana, action: "note", text: "   " });
    expect(empty.status).toBe("failed");
    const stranger = computer("cy", "cy@example.com");
    const outsider = await teamAction({ cwd: stranger, action: "note", text: "hi" });
    expect(outsider.status).toBe("failed");
    expect(outsider.message).toContain("Join the team");
    expect(outsider.problems?.[0]).toMatchObject({ action: "note", code: "not-joined" });
  });

  it("removes only the person who leaves", async () => {
    const left = await teamAction({ cwd: bo, action: "leave" });
    expect(left.joined).toBe(false);
    expect(left.people.map((person) => person.name)).toEqual(["ana"]);
    const text = "For Bo only";
    const result = await teamAction({ cwd: ana, action: "note", text, to: left.me!.id });
    expect(result.status).toBe("failed");
    const after = await teamAction({ cwd: ana, action: "status" });
    expect(after.feed.some((item) => item.text === text)).toBe(false);
  });

  it("sync sends one person's work and brings it to the other, leaving secrets behind", async () => {
    NodeFS.writeFileSync(NodePath.join(ana, "feature.ts"), lines("export const feature = 1;"));
    const sync = {
      cwd: ana,
      action: "sync",
      expectedRepository: "ada/engine",
      expectedBranch: "main",
    } as const;
    const wrongRepo = await teamAction({ ...sync, expectedRepository: "ada/another" });
    expect(wrongRepo.status).toBe("failed");
    const wrongBranch = await teamAction({ ...sync, expectedBranch: "another" });
    expect(wrongBranch.sync?.kind).toBe("blocked");
    expect(sh(ana, "status", "--porcelain", "--", "feature.ts")).toBe("?? feature.ts");
    NodeFS.writeFileSync(NodePath.join(ana, ".env"), lines("TOKEN=secret"));
    const sent = await teamAction(sync);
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
