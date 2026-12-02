import { describe, expect, it } from "vitest";
import { TEAM_BRANCH, newTeamPerson, teamPersonId } from "@adcode/collab";
import * as vfs from "../src/browserHost/shims/vfs.ts";
import { GitHubError, type CommitInput, type GitHubApi, type GitHubTree } from "../src/browserHost/githubApi.ts";
import { importRepository, projectMeta } from "../src/browserHost/githubProjects.ts";
import { createWebTeamBackend, hasConflictMarkers, refusedOnTheWeb } from "../src/browserHost/teamGitHub.ts";
import { createTeamService } from "../src/main/team/teamService.ts";
import type { TeamRepo } from "../src/main/team/teamStore.ts";

/*
 * Team on the web (browserHost/teamGitHub.ts) against a fake GitHub that keeps real branches
 * and commits, so two "tabs" - two people, each with their own copy in the tab's file
 * system - can race, catch up and merge exactly as they would through the cloud Worker.
 */

type Files = Record<string, string>;

function fakeGitHub() {
  const commits = new Map<string, Files>();
  const branches = new Map<string, string>();
  let next = 0;
  const id = (): string => (++next).toString(16).padStart(40, "0");
  const sha = (text: string): string => {
    let hash = 0;
    for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return hash.toString(16).padStart(40, "f");
  };
  const first = id();
  commits.set(first, { "README.md": "# Bakery\n", "src/app.ts": "line one\nline two\nline three\nline four\nline five\n", "src/menu.ts": "bread\n" });
  branches.set("main", first);
  const commitLog: CommitInput[] = [];

  function resolve(ref: string): string {
    const head = branches.get(ref) ?? (commits.has(ref) ? ref : undefined);
    if (head === undefined) throw new GitHubError("That repository, branch or file was not found.", "not-found", 404);
    return head;
  }

  const api = (login: string): GitHubApi => ({
    status: async () => ({ connected: true, login }),
    start: async () => ({ userCode: "", verificationUri: "", expiresAt: 0, intervalMs: 0 }),
    poll: async () => ({ state: "connected", login }),
    disconnect: async () => undefined,
    repos: async () => ({ repos: [{ fullName: "baker/bakery", defaultBranch: "main", private: false, canPush: true, htmlUrl: "" }], nextPage: null }),
    tree: async (repo, ref): Promise<GitHubTree> => {
      const commit = resolve(ref);
      const files = commits.get(commit)!;
      return { repo, ref, commit, truncated: false, files: Object.entries(files).map(([path, text]) => ({ path, sha: sha(text), size: text.length })) };
    },
    file: async (_repo, commit, path) => {
      const text = commits.get(commit)?.[path];
      if (text === undefined) throw new GitHubError("That repository, branch or file was not found.", "not-found", 404);
      return { path, sha: sha(text), content: text, bytes: text.length };
    },
    pullRequest: async () => { throw new Error("Team never opens pull requests"); },
    commit: async (input) => {
      const head = branches.get(input.branch) ?? null;
      if (head !== input.parent) throw new GitHubError("The branch moved on GitHub.", "base-moved", 409);
      const files: Files = { ...(input.parent === null ? {} : commits.get(input.parent)!) };
      for (const file of input.files) {
        if (file.content === null) delete files[file.path]; else files[file.path] = file.content;
      }
      const made = id();
      commits.set(made, files);
      branches.set(input.branch, made);
      commitLog.push(input);
      return { commit: made, branch: input.branch };
    },
  });
  const at = (branch: string): Files => commits.get(branches.get(branch)!)!;
  return { api, at, branches, commitLog };
}

let homes = 0;
async function person(github: ReturnType<typeof fakeGitHub>, login: string) {
  const api = github.api(login);
  const root = await importRepository(api, `/home/adcode/team-web-${++homes}`, "baker/bakery");
  const backend = createWebTeamBackend({ api: () => api });
  const repo: TeamRepo = { exec: { run: async () => ({ code: 127, stdout: "", stderr: "" }) }, root, remote: "origin" };
  const write = (path: string, text: string): void => {
    vfs.mkdirSync(vfs.dirnameOf(`${root}/${path}`), { recursive: true });
    vfs.writeFileSync(`${root}/${path}`, text);
  };
  const read = (path: string): string => vfs.readFileSync(`${root}/${path}`, "utf8") as string;
  return { api, root, backend, repo, write, read, id: teamPersonId(login, `${login}@users.noreply.github.com`) };
}

describe("Team on the web: the team branch through GitHub's API", () => {
  it("starts the team on a new branch, then each person writes only their own file", async () => {
    const github = fakeGitHub();
    const sam = await person(github, "sam");
    const ada = await person(github, "ada");
    expect(await sam.backend.fetchTeam(sam.repo)).toEqual({ kind: "none" });
    expect(await sam.backend.seenTeam(sam.root)).toBe(false);

    await sam.backend.saveTeam(sam.repo, { person: newTeamPerson(sam.id, "sam", "main", 1), config: { format: 1, createdAt: 1, createdBy: "sam", bell: "a".repeat(32) }, message: "sam started the team" });
    expect(Object.keys(github.at(TEAM_BRANCH)).sort()).toEqual(["README.md", "people/" + sam.id + ".json", "team.json"]);
    expect(github.commitLog[0]?.parent).toBeNull();
    expect(await sam.backend.seenTeam(sam.root)).toBe(true);

    await ada.backend.saveTeam(ada.repo, { person: newTeamPerson(ada.id, "ada", "main", 2), message: "ada joined" });
    const fetched = await ada.backend.fetchTeam(ada.repo);
    expect(fetched.kind).toBe("team");
    const contents = await ada.backend.readTeam(ada.repo, (fetched as { head: string }).head, new Map());
    expect(contents.people.map((one) => one.name).sort()).toEqual(["ada", "sam"]);
    expect(contents.config?.createdBy).toBe("sam");
    // The code branch was never touched by status saves.
    expect(Object.keys(github.at("main"))).not.toContain("team.json");
  });

  it("goes again on top when a teammate saved first, and never starts a second branch over the first", async () => {
    const github = fakeGitHub();
    const sam = await person(github, "sam");
    const ada = await person(github, "ada");
    await sam.backend.saveTeam(sam.repo, { person: newTeamPerson(sam.id, "sam", "main", 1), config: { format: 1, createdAt: 1, createdBy: "sam", bell: "b".repeat(32) }, message: "start" });
    // Ada read the branch, then Sam saved again before Ada did.
    await ada.backend.fetchTeam(ada.repo);
    await sam.backend.saveTeam(sam.repo, { person: { ...newTeamPerson(sam.id, "sam", "main", 3), working: true, doing: "the menu" }, message: "sam: the menu" });
    await ada.backend.saveTeam(ada.repo, { person: newTeamPerson(ada.id, "ada", "main", 4), config: { format: 1, createdAt: 4, createdBy: "ada", bell: "c".repeat(32) }, message: "ada started the team" });
    const files = github.at(TEAM_BRANCH);
    expect(Object.keys(files).filter((path) => path.startsWith("people/")).length).toBe(2);
    expect(JSON.parse(files["team.json"]!).createdBy).toBe("sam");
    expect(files[`people/${sam.id}.json`]).toContain("the menu");
    // Leaving removes only their own file.
    await ada.backend.saveTeam(ada.repo, { person: { remove: ada.id }, message: "ada left" });
    expect(Object.keys(github.at(TEAM_BRANCH)).filter((path) => path.startsWith("people/"))).toEqual([`people/${sam.id}.json`]);
  });
});

describe("Team on the web: sharing the code", () => {
  it("pushes straight to the branch, and a teammate with nothing unshared catches up", async () => {
    const github = fakeGitHub();
    const sam = await person(github, "sam");
    const ada = await person(github, "ada");
    sam.write("src/menu.ts", "bread\ncake\n");
    const shared = await sam.backend.shareCode(sam.repo, "Sam: cake");
    expect(shared).toMatchObject({ kind: "done", pushed: 1, pulled: 0 });
    expect(github.at("main")["src/menu.ts"]).toBe("bread\ncake\n");
    expect(github.commitLog.at(-1)).toMatchObject({ branch: "main", message: "Sam: cake" });
    // Sam's Changes list is empty again: the base took what was sent.
    expect(await sam.backend.shareCode(sam.repo, "nothing")).toMatchObject({ kind: "done", pushed: 0 });

    expect(await ada.backend.catchUp(ada.repo)).toMatchObject({ kind: "done", pulled: 1 });
    expect(ada.read("src/menu.ts")).toBe("bread\ncake\n");
    expect(projectMeta(ada.root)?.commit).toBe(github.branches.get("main"));
  });

  it("does not catch up over the person's own unshared work", async () => {
    const github = fakeGitHub();
    const sam = await person(github, "sam");
    const ada = await person(github, "ada");
    sam.write("src/menu.ts", "bread\ncake\n");
    await sam.backend.shareCode(sam.repo, "cake");
    ada.write("README.md", "# Bakery\n\nOpen daily.\n");
    expect(await ada.backend.catchUp(ada.repo)).toMatchObject({ kind: "blocked" });
    expect(ada.read("src/menu.ts")).toBe("bread\n");
  });

  it("brings in a teammate's other files and merges different lines of one file before pushing", async () => {
    const github = fakeGitHub();
    const sam = await person(github, "sam");
    const ada = await person(github, "ada");
    sam.write("src/menu.ts", "bread\ncake\n");
    sam.write("src/app.ts", "LINE ONE\nline two\nline three\nline four\nline five\n");
    await sam.backend.shareCode(sam.repo, "Sam's work");
    ada.write("src/app.ts", "line one\nline two\nline three\nline four\nLINE FIVE\n");
    const result = await ada.backend.shareCode(ada.repo, "Ada's work");
    expect(result).toMatchObject({ kind: "done", pushed: 1 });
    expect(ada.read("src/menu.ts")).toBe("bread\ncake\n");
    expect(github.at("main")["src/app.ts"]).toBe("LINE ONE\nline two\nline three\nline four\nLINE FIVE\n");
    expect(github.at("main")["src/menu.ts"]).toBe("bread\ncake\n");
  });

  it("marks same-line conflicts in the file, pushes nothing until they are resolved", async () => {
    const github = fakeGitHub();
    const sam = await person(github, "sam");
    const ada = await person(github, "ada");
    sam.write("src/menu.ts", "rye bread\n");
    await sam.backend.shareCode(sam.repo, "rye");
    const before = github.branches.get("main");
    ada.write("src/menu.ts", "sourdough\n");
    const result = await ada.backend.shareCode(ada.repo, "sourdough");
    expect(result).toMatchObject({ kind: "conflict", files: ["src/menu.ts"], marked: true });
    expect(hasConflictMarkers(ada.read("src/menu.ts"))).toBe(true);
    expect(ada.read("src/menu.ts")).toContain("sourdough");
    expect(ada.read("src/menu.ts")).toContain("rye bread");
    expect(github.branches.get("main")).toBe(before);
    // A second Sync with the markers still there is refused, not pushed.
    expect(await ada.backend.shareCode(ada.repo, "again")).toMatchObject({ kind: "conflict", marked: true });
    expect(github.branches.get("main")).toBe(before);
    // Resolved: it goes.
    ada.write("src/menu.ts", "rye bread\nsourdough\n");
    expect(await ada.backend.shareCode(ada.repo, "both breads")).toMatchObject({ kind: "done", pushed: 1 });
    expect(github.at("main")["src/menu.ts"]).toBe("rye bread\nsourdough\n");
  });

  it("leaves secret-looking files and workflow files out of the commit, and says which", async () => {
    const github = fakeGitHub();
    const sam = await person(github, "sam");
    sam.write(".env", "KEY=secret\n");
    sam.write(".github/workflows/ci.yml", "on: push\n");
    sam.write("src/menu.ts", "bread\nbuns\n");
    const result = await sam.backend.shareCode(sam.repo, "buns");
    expect(result).toMatchObject({ kind: "done", pushed: 1 });
    if (result.kind !== "done") throw new Error(`not shared: ${result.kind}`);
    expect([...result.left].sort()).toEqual([".env", ".github/workflows/ci.yml"]);
    expect(github.at("main")).not.toHaveProperty(".env");
    expect(refusedOnTheWeb("config/service-account-prod.json")).toBe(true);
    expect(refusedOnTheWeb("src/key.ts")).toBe(false);
  });
});

describe("Team on the web: the same service as the desktop", () => {
  it("starts, joins and briefs the agent, with every git step done through the API", async () => {
    const github = fakeGitHub();
    const sam = await person(github, "sam");
    const ada = await person(github, "ada");
    let clock = 1_000_000;
    const service = (who: typeof sam) => createTeamService({
      exec: who.repo.exec,
      backend: who.backend,
      now: () => clock,
      readiness: async (root) => ({ state: "ready", folder: "bakery", repository: projectMeta(root)!.repo, remote: "origin", message: "" }),
      keepInStep: () => true,
      changed: () => undefined,
      saveGapMs: 0,
    });
    const samTeam = service(sam);
    const adaTeam = service(ada);
    const started = await samTeam.enter(sam.root);
    expect(started).toMatchObject({ state: "team", exists: true, joined: true, me: { name: "sam" }, branch: "main" });
    await adaTeam.enter(ada.root);
    clock += 1_000;
    await adaTeam.turnStarted(ada.root, "chat-1", "Add a cake page");
    await adaTeam.wrote(ada.root, "chat-1", ["src/cake.ts"]);
    await adaTeam.settled(ada.root);
    clock += 30_000;
    await samTeam.refresh(sam.root);
    expect(samTeam.brief(sam.root)).toContain("Add a cake page");
    const warning = await samTeam.beforeWrite(sam.root, "chat-2", ["src/cake.ts"]);
    expect(warning).toContain("ada");
    // Ada's turn ends: Keep in step pushes her work straight to the branch.
    ada.write("src/cake.ts", "export const cake = true;\n");
    await adaTeam.turnEnded(ada.root, "chat-1", "finished", "Added the cake page.");
    expect(github.at("main")["src/cake.ts"]).toBe("export const cake = true;\n");
  });
});
