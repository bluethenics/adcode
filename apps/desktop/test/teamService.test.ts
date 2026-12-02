/**
 * Two people's ADCodes on one repository, end to end against real git: starting and joining,
 * each seeing what the other's agent is doing, one agent stopped once before a file the other
 * is changing, notes, and finished work flowing into the other's copy.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nodeGitExec } from "@adcode/git";
import { createTeamService, type TeamBellOptions, type TeamService } from "../src/main/team/teamService.ts";

let base = "";
const sh = (cwd: string, ...args: string[]): string => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
let anaRoot = "";
let boRoot = "";
let ana: TeamService;
let bo: TeamService;
let clock = 1_800_000_000_000;
const bells: TeamBellOptions[] = [];
const rings: string[] = [];

function computer(name: string): string {
  const root = join(base, name);
  sh(base, "clone", "--quiet", join(base, "github.git"), root);
  sh(root, "config", "user.name", name);
  sh(root, "config", "user.email", `${name.toLowerCase()}@x.com`);
  return root;
}

function service(name: string, keepInStep = true): TeamService {
  return createTeamService({
    exec: nodeGitExec,
    now: () => clock,
    readiness: async () => ({ state: "ready", folder: "app", repository: "owner/app", remote: "origin", message: "" }),
    keepInStep: () => keepInStep,
    changed: () => undefined,
    saveGapMs: 0,
    bell: (options) => {
      bells.push(options);
      return { ring: () => { rings.push(name); }, close: () => undefined };
    },
  });
}

beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), "adcode-team-service-"));
  sh(base, "init", "--quiet", "--bare", "--initial-branch=main", join(base, "github.git"));
  const seed = join(base, "seed");
  sh(base, "clone", "--quiet", join(base, "github.git"), seed);
  sh(seed, "config", "user.name", "Seed");
  sh(seed, "config", "user.email", "seed@x.com");
  mkdirSync(join(seed, "src"));
  writeFileSync(join(seed, "src", "app.ts"), "export const app = 1;\n");
  sh(seed, "add", "-A");
  sh(seed, "commit", "--quiet", "-m", "first");
  sh(seed, "push", "--quiet", "origin", "HEAD:main");
  anaRoot = computer("Ana");
  boRoot = computer("Bo");
  ana = service("Ana");
  bo = service("Bo");
}, 60_000);

afterAll(() => {
  ana?.dispose();
  bo?.dispose();
  if (base) rmSync(base, { recursive: true, force: true });
});

describe("Team on GitHub, two people", () => {
  it("never makes a turn in a project without a team wait on GitHub", async () => {
    const seen: string[] = [];
    const quiet = createTeamService({
      exec: { run: (args, options) => { seen.push(args[0] ?? ""); return nodeGitExec.run(args, options); } },
      now: () => clock,
      readiness: async () => ({ state: "ready", folder: "app", repository: "owner/app", remote: "origin", message: "" }),
      keepInStep: () => true,
      changed: () => undefined,
    });
    expect(await quiet.turnStarted(anaRoot, "solo-1", "Fix the header")).toBeNull();
    expect(await quiet.turnStarted(anaRoot, "solo-2", "And the footer")).toBeNull();
    expect(seen).toEqual(["for-each-ref"]);
    expect(quiet.brief(anaRoot)).toBeNull();
    quiet.dispose();
  });

  it("starts with no team, and offers to start one", async () => {
    const state = await ana.state(anaRoot);
    expect(state).toMatchObject({ state: "team", repository: "owner/app", exists: false, joined: false, me: { name: "Ana" } });
    expect(ana.brief(anaRoot)).toBeNull();
  });

  it("starts the team, and the teammate joins it", async () => {
    expect(await ana.enter(anaRoot)).toMatchObject({ exists: true, joined: true });
    expect(await bo.state(boRoot)).toMatchObject({ exists: true, joined: false });
    const joined = await bo.enter(boRoot);
    expect(joined).toMatchObject({ joined: true });
    expect(joined.state === "team" && joined.people.map((person) => person.name)).toEqual(["Bo", "Ana"]);
    // Each joins the team's doorbell room - the same one, named by the team's secret.
    expect(bells.map((bell) => bell.name)).toEqual(["Ana", "Bo"]);
    expect(bells[0]!.room).toBe(bells[1]!.room);
    expect(bells[0]!.room).toMatch(/^[a-f0-9]{64}$/);
  });

  it("shows a teammate what the other's agent is working on and changing", async () => {
    await ana.turnStarted(anaRoot, "chat-1", "Build the pricing page with three plans");
    mkdirSync(join(anaRoot, "src"), { recursive: true });
    writeFileSync(join(anaRoot, "src", "pricing.ts"), "export const plans = 3;\n");
    ana.wrote(anaRoot, "chat-1", ["src/pricing.ts"]);
    await ana.settled(anaRoot);
    expect(rings.length).toBeGreaterThan(0);
    const seen = await bo.refresh(boRoot);
    expect(seen.state === "team" && seen.people.find((person) => person.name === "Ana")).toMatchObject({
      presence: "working", doing: "Build the pricing page with three plans", files: ["src/pricing.ts"],
    });
    const brief = bo.brief(boRoot)!;
    expect(brief).toContain("you work for Bo");
    expect(brief).toContain("Ana");
    expect(brief).toContain("src/pricing.ts");
  });

  it("stops the other agent once before a file that is being changed, then lets it through", async () => {
    const warning = await bo.beforeWrite(boRoot, "chat-9", ["src/Pricing.ts"]);
    expect(warning).toContain("Ana's agent is changing src/Pricing.ts");
    expect(await bo.beforeWrite(boRoot, "chat-9", ["src/pricing.ts"])).toBeNull();
    expect(await bo.beforeWrite(boRoot, "chat-9", ["src/other.ts"])).toBeNull();
  });

  it("passes notes to the other agent", async () => {
    await ana.note(anaRoot, "Leave src/pricing.ts to me until I push", null);
    await bo.refresh(boRoot);
    expect(bo.brief(boRoot)).toContain("Leave src/pricing.ts to me until I push");
  });

  it("hears mid-turn of a file a teammate's agent started on after the turn began", async () => {
    ana.wrote(anaRoot, "chat-1", ["src/plans.ts"]);
    await ana.settled(anaRoot);
    // Bo's turn has been going a while: its picture of the team is older than a few saves.
    clock += 30_000;
    expect(await bo.beforeWrite(boRoot, "chat-9", ["src/plans.ts"])).toContain("Ana's agent is changing src/plans.ts");
  });

  it("shares finished work, which the teammate's next turn starts from", async () => {
    clock += 60_000;
    await ana.turnEnded(anaRoot, "chat-1", "finished", "Added the pricing page with three plans. It renders at /pricing.");
    expect(sh(join(base, "github.git"), "log", "-1", "--format=%s", "main")).toBe("Added the pricing page with three plans.");
    const said = await bo.turnStarted(boRoot, "chat-2", "Link the pricing page from the header");
    expect(said).toBe("Brought in 1 change your teammates pushed.");
    expect(existsSync(join(boRoot, "src", "pricing.ts"))).toBe(true);
    const state = await bo.refresh(boRoot);
    expect(state.state === "team" && state.feed.slice(0, 3).map((item) => `${item.who} ${item.kind}`)).toEqual(["Ana shared", "Ana done", "Ana note"]);
    expect(state.state === "team" && state.people.find((person) => person.name === "Ana")?.presence).toBe("here");
    expect(bo.brief(boRoot)).toContain("Recently finished by teammates");
    await bo.turnEnded(boRoot, "chat-2", "finished", "Nothing to change.");
  });

  it("leaves the team without touching anyone else's file", async () => {
    const left = await bo.leave(boRoot);
    expect(left).toMatchObject({ joined: false });
    expect(left.state === "team" && left.people.map((person) => person.name)).toEqual(["Ana"]);
    expect(bo.brief(boRoot)).toBeNull();
    expect(await bo.beforeWrite(boRoot, "chat-3", ["src/pricing.ts"])).toBeNull();
  });
}, 180_000);
