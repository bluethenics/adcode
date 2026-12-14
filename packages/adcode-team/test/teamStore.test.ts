// oxlint-disable effecttsgo/node-builtin-import -- Real temporary repositories and real git.
/**
 * The team branch, against real git: a bare repository plays GitHub and two clones play two
 * people's computers. What matters is that nobody's checkout is touched, that two people
 * saving at once both survive, and that the branch never grows without bound.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { nodeGitExec } from "../src/gitExec.ts";
import {
  newTeamPerson,
  teamPersonId,
  withTeamActivity,
  withTeamLog,
  TEAM_BRANCH,
} from "../src/teamOnGitHub.ts";
import {
  fetchTeam,
  parseLsTree,
  pushHelp,
  readTeam,
  saveTeam,
  type TeamRepo,
} from "../src/teamStore.ts";

let base = "";
const sh = (cwd: string, ...args: string[]): string =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

function computer(name: string, email: string): TeamRepo {
  const root = NodePath.join(base, name);
  sh(base, "clone", "--quiet", NodePath.join(base, "github.git"), root);
  sh(root, "config", "user.name", name);
  sh(root, "config", "user.email", email);
  return { exec: nodeGitExec, root, remote: "origin" };
}

const config = { format: 1 as const, createdAt: 1, createdBy: "Ana", bell: "b".repeat(32) };

let ana: TeamRepo;
let bo: TeamRepo;

beforeAll(() => {
  base = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-team-"));
  sh(base, "init", "--quiet", "--bare", "--initial-branch=main", NodePath.join(base, "github.git"));
  const seed = NodePath.join(base, "seed");
  sh(base, "clone", "--quiet", NodePath.join(base, "github.git"), seed);
  sh(seed, "config", "user.name", "Seed");
  sh(seed, "config", "user.email", "seed@x.com");
  NodeFS.writeFileSync(NodePath.join(seed, "app.ts"), "export const app = 1;\n");
  sh(seed, "add", "app.ts");
  sh(seed, "commit", "--quiet", "-m", "first");
  sh(seed, "push", "--quiet", "origin", "HEAD:main");
  ana = computer("ana", "ana@x.com");
  bo = computer("bo", "bo@x.com");
});

afterAll(() => {
  if (base) NodeFS.rmSync(base, { recursive: true, force: true });
});

const anaId = teamPersonId("Ana", "ana@x.com");
const boId = teamPersonId("Bo", "bo@x.com");

describe("the team branch", () => {
  it("is absent until someone starts the team", async () => {
    expect(await fetchTeam(ana)).toEqual({ kind: "none" });
    await expect(
      saveTeam(ana, { person: newTeamPerson(anaId, "Ana", "main", 1), message: "x" }),
    ).rejects.toThrow(/team has ended/);
  });

  it("starts with the person's file, the team's settings and a README - and leaves the checkout alone", async () => {
    const before = sh(ana.root, "status", "--porcelain=v1", "--branch");
    await saveTeam(ana, {
      person: newTeamPerson(anaId, "Ana", "main", 1),
      config,
      message: "Ana started the team",
    });
    expect(sh(ana.root, "status", "--porcelain=v1", "--branch")).toBe(before);
    expect(sh(ana.root, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    const files = sh(
      NodePath.join(base, "github.git"),
      "ls-tree",
      "-r",
      "--name-only",
      TEAM_BRANCH,
    ).split("\n");
    expect(files.sort()).toEqual(["README.md", `people/${anaId}.json`, "team.json"]);
  });

  it("is read by a teammate's computer", async () => {
    const fetched = await fetchTeam(bo);
    expect(fetched.kind).toBe("team");
    const team = await readTeam(bo, (fetched as { head: string }).head);
    expect(team.config?.bell).toBe(config.bell);
    expect(team.people.map((person) => person.name)).toEqual(["Ana"]);
  });

  it("keeps both people's files when they save at the same moment", async () => {
    const working = withTeamActivity(
      newTeamPerson(anaId, "Ana", "main", 2),
      [{ doing: "Pricing page", files: ["src/pricing.tsx"], since: 2 }],
      "main",
      2,
    );
    await Promise.all([
      saveTeam(ana, { person: working, message: "Ana: Pricing page" }),
      saveTeam(bo, { person: newTeamPerson(boId, "Bo", "main", 3), message: "Bo joined" }),
    ]);
    const fetched = await fetchTeam(ana);
    const team = await readTeam(ana, (fetched as { head: string }).head);
    expect(team.people.map((person) => person.name).sort()).toEqual(["Ana", "Bo"]);
    expect(team.people.find((person) => person.name === "Ana")).toMatchObject({
      working: true,
      doing: "Pricing page",
    });
    // Starting again does not replace the team's settings.
    const nested = NodePath.join(bo.root, "nested");
    NodeFS.mkdirSync(nested);
    await saveTeam(
      { ...bo, root: nested },
      {
        person: newTeamPerson(boId, "Bo", "main", 4),
        config: { ...config, bell: "c".repeat(32) },
        message: "again",
      },
    );
    expect(
      (await readTeam(bo, ((await fetchTeam(bo)) as { head: string }).head)).config?.bell,
    ).toBe(config.bell);
  });

  it("folds a long branch back to one commit, keeping every file", async () => {
    let person = newTeamPerson(boId, "Bo", "main", 5);
    for (let index = 0; index < 4; index += 1) {
      person = withTeamLog(person, { kind: "note", text: `note ${String(index)}` }, 10 + index);
      await saveTeam(bo, { person, message: `note ${String(index)}` }, 3);
    }
    const length = Number(
      sh(NodePath.join(base, "github.git"), "rev-list", "--count", TEAM_BRANCH),
    );
    expect(length).toBeLessThanOrEqual(3);
    const team = await readTeam(ana, ((await fetchTeam(ana)) as { head: string }).head);
    expect(team.people.map((one) => one.name).sort()).toEqual(["Ana", "Bo"]);
    expect(team.people.find((one) => one.name === "Bo")?.log.at(-1)?.text).toBe("note 3");
  });

  it("removes a person who leaves", async () => {
    await saveTeam(bo, { person: { remove: boId }, message: "Bo left" });
    await expect(
      saveTeam(bo, {
        person: {
          id: boId,
          update: (current) => withTeamLog(current, { kind: "done", text: "Finished" }, 20),
        },
        message: "Late update",
      }),
    ).rejects.toThrow(/Join the team/);
    const team = await readTeam(ana, ((await fetchTeam(ana)) as { head: string }).head);
    expect(team.people.map((one) => one.name)).toEqual(["Ana"]);
  });

  it("ignores files that are not a person's, and files that lie about whose they are", async () => {
    // Someone pushes junk to the branch by hand.
    const hand = NodePath.join(base, "hand");
    sh(base, "clone", "--quiet", "--branch", TEAM_BRANCH, NodePath.join(base, "github.git"), hand);
    sh(hand, "config", "user.name", "Hand");
    sh(hand, "config", "user.email", "hand@x.com");
    NodeFS.writeFileSync(NodePath.join(hand, "people", "not an id.json"), "{}");
    NodeFS.writeFileSync(
      NodePath.join(hand, "people", `${boId}.json`),
      NodeFS.readFileSync(NodePath.join(hand, "people", `${anaId}.json`), "utf8"),
    );
    sh(hand, "add", "-A");
    sh(hand, "commit", "--quiet", "-m", "junk");
    sh(hand, "push", "--quiet", "origin", TEAM_BRANCH);
    const team = await readTeam(ana, ((await fetchTeam(ana)) as { head: string }).head);
    expect(team.people.map((one) => one.id)).toEqual([anaId]);
  });

  it("ends when the branch is deleted on GitHub, here too", async () => {
    sh(NodePath.join(base, "github.git"), "branch", "-D", TEAM_BRANCH);
    expect(await fetchTeam(ana)).toEqual({ kind: "none" });
    expect(() =>
      sh(ana.root, "rev-parse", "--verify", `refs/remotes/origin/${TEAM_BRANCH}`),
    ).toThrow();
  });

  it("says when GitHub cannot be reached, keeping the last copy", async () => {
    const lost: TeamRepo = { ...ana, remote: "nowhere" };
    sh(ana.root, "remote", "add", "nowhere", NodePath.join(base, "missing.git"));
    const fetched = await fetchTeam(lost);
    expect(fetched.kind).toBe("offline");
  });
});

describe("parseLsTree and pushHelp", () => {
  it("reads ls-tree -z records, names with spaces included", () => {
    const sha = "a".repeat(40);
    expect(
      parseLsTree(`100644 blob ${sha}\tpeople/a b.json\u0000040000 tree ${sha}\tpeople\u0000`),
    ).toEqual([
      { mode: "100644", type: "blob", sha, name: "people/a b.json" },
      { mode: "040000", type: "tree", sha, name: "people" },
    ]);
  });

  it("turns GitHub's refusals into the step that fixes them", () => {
    expect(
      pushHelp("remote: Permission to o/r.git denied to sam.\nfatal: unable to access"),
    ).toMatch(/write access/);
    expect(pushHelp("remote: error: GH006: Protected branch update failed")).toMatch(
      /Settings > Rules/,
    );
  });
});
