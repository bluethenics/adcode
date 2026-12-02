/**
 * What Team needs from the machine it runs on - the desktop's answer.
 *
 * The git program, whether a folder is ready to be a team project, adding a GitHub address,
 * cloning a teammate's repository into a folder the person picks, and the doorbell. The web
 * version's browser host swaps this module for browserHost/teamHost.ts
 * (vite.browserHost.config.ts), which answers the same from GitHub's API; teamIpc.ts and the
 * service above it are the same code on both.
 */
import { basename, join } from "node:path";
import { homedir } from "node:os";
import { createGit, nodeGitExec, type GitExec } from "@adcode/git";
import { githubRepositoryName } from "../../shared/githubRepository.ts";
import type { TeamGitHubReadiness } from "../../shared/team.ts";
import { appendOutputEvent } from "../output.ts";
import { projectServiceOrigin, projectToken } from "../sharedProjects.ts";
import { teamGitHubReadiness, teamGitHubRemotePlan } from "../teamGitHub.ts";
import { pickFolder } from "../workspace.ts";
import type { TeamBackend } from "./teamBackend.ts";
import { connectTeamBell } from "./teamBell.ts";
import type { TeamServiceDeps } from "./teamService.ts";

export interface TeamHost {
  readonly exec: GitExec;
  /** Omitted: the git program through `exec`. */
  readonly backend?: TeamBackend;
  readiness(root: string): Promise<TeamGitHubReadiness>;
  readonly bell?: TeamServiceDeps["bell"];
  /** Adds a pasted GitHub address as the folder's remote; throws with the words to show. */
  connectGitHub(root: string, pasted: string): Promise<void>;
  /** A teammate's repository in a new folder of this person's; null when they cancelled. */
  clone(pasted: string): Promise<string | null>;
}

export const teamHost: TeamHost = {
  exec: nodeGitExec,
  readiness: (root) => {
    const git = createGit({ exec: nodeGitExec, root });
    return teamGitHubReadiness({
      root,
      repoState: () => git.repoState(),
      remotes: () => git.remotes(),
      gitInstalled: async () => (await nodeGitExec.run(["--version"], { cwd: homedir() }).catch(() => ({ code: 1 }))).code === 0,
    });
  },
  bell: (options) => connectTeamBell({
    origin: projectServiceOrigin,
    token: () => projectToken().catch(() => null),
    log: (message) => appendOutputEvent("git", message),
  }, options),
  async connectGitHub(root, pasted) {
    const git = createGit({ exec: nodeGitExec, root });
    const plan = teamGitHubRemotePlan(pasted, await git.remotes());
    if (!plan.ok) throw new Error(plan.message);
    const added = await git.addRemote(plan.name, plan.url);
    if (!added.ok) throw new Error(`Git couldn't add the GitHub address: ${added.message}`);
  },
  async clone(pasted) {
    const repository = githubRepositoryName(pasted.includes("://") || pasted.startsWith("git@") ? pasted : `https://github.com/${pasted.replace(/^github\.com\//i, "")}`);
    if (repository === null) throw new Error("That isn't a github.com repository address. Ask your teammate for the address their Team page shows, like github.com/owner/project.");
    const parent = await pickFolder();
    if (parent === null) return null;
    const target = join(parent, basename(repository));
    const cloned = await createGit({ exec: nodeGitExec, root: parent }).clone(`https://github.com/${repository}.git`, target);
    if (!cloned.ok) throw new Error(`Git couldn't copy github.com/${repository}: ${cloned.message}. If it is private, its owner has to add you on GitHub first.`);
    return target;
  },
};
