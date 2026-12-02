/**
 * Where Team's git work happens: the one seam between the team service and a git.
 *
 * On a computer every call runs the git program (teamStore.ts for the team branch,
 * teamCode.ts for the code). The web version has no git program: its projects are copies of a
 * GitHub commit in the tab, so the browser host passes a backend that does the same through
 * GitHub's API (browserHost/teamGitHub.ts). The service above it - who is working on what,
 * the brief, the overlap pause, Keep in step - is the same code on both.
 */
import type { GitExec } from "@adcode/git";
import { TEAM_BRANCH, type TeamPerson } from "@adcode/collab";
import { catchUp, shareCode, type CodeSync } from "./teamCode.ts";
import { fetchTeam, readTeam, saveTeam, type TeamContents, type TeamFetch, type TeamRepo, type TeamSave } from "./teamStore.ts";

export interface TeamBackend {
  /** Who this person is to the team: the name on their row and the email their id is made from. */
  identity(repo: TeamRepo): Promise<{ readonly name: string; readonly email: string } | null>;
  /** The branch this copy is on ("" when none). */
  branch(repo: TeamRepo): Promise<string>;
  /**
   * Whether this copy has ever seen a team branch, answered without the network: most
   * projects have no team, and their turns must not wait on GitHub to learn that.
   */
  seenTeam(root: string): Promise<boolean>;
  fetchTeam(repo: TeamRepo): Promise<TeamFetch>;
  readTeam(repo: TeamRepo, head: string, cache: Map<string, TeamPerson | null>): Promise<TeamContents>;
  saveTeam(repo: TeamRepo, save: TeamSave): Promise<string>;
  /** Before a turn: teammates' pushed work, when nothing of the person's is in the way. */
  catchUp(repo: TeamRepo): Promise<CodeSync>;
  /** Sync: send this copy's changes and bring in teammates', never forced. */
  shareCode(repo: TeamRepo, message: string): Promise<CodeSync>;
}

/** The desktop's backend: the git program, through `exec`. */
export function gitTeamBackend(exec: GitExec): TeamBackend {
  async function git(repo: TeamRepo, args: readonly string[]): Promise<string | null> {
    const result = await repo.exec.run(args, { cwd: repo.root });
    return result.code === 0 ? result.stdout.trim() : null;
  }
  return {
    async identity(repo) {
      const [name, email] = await Promise.all([git(repo, ["config", "user.name"]), git(repo, ["config", "user.email"])]);
      return name && email ? { name, email } : null;
    },
    async branch(repo) {
      return (await git(repo, ["symbolic-ref", "--quiet", "--short", "HEAD"])) ?? "";
    },
    async seenTeam(root) {
      const local = await exec.run(["for-each-ref", "--count=1", "--format=%(refname)", `refs/remotes/*/${TEAM_BRANCH}`], { cwd: root }).catch(() => null);
      return local !== null && local.code === 0 && local.stdout.trim() !== "";
    },
    fetchTeam,
    readTeam,
    saveTeam: (repo, save) => saveTeam(repo, save),
    catchUp,
    shareCode,
  };
}
