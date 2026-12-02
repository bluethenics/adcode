/**
 * What Team needs from the machine it runs on - the web version's answer (2 Dec 2026).
 *
 * vite.browserHost.config.ts puts this module in place of main/team/teamHost.ts. A web
 * project is a GitHub repository copied into the tab, so it is ready to be a team project the
 * moment it is open; one made in the browser is not on GitHub and is told how to get there.
 * Joining a teammate is opening their repository from GitHub. The git work goes through
 * GitHub's API (teamGitHub.ts). There is no doorbell here yet: the Team page reads GitHub
 * every few seconds while it is open, and before each AI turn.
 */
import type { GitExec } from "@adcode/git";
import type { TeamHost } from "../main/team/teamHost.ts";
import { gitHubApi } from "./git.ts";
import { importRepository, projectMeta } from "./githubProjects.ts";
import { createWebTeamBackend } from "./teamGitHub.ts";

const PROJECTS_HOME = process.env["ADCODE_PROJECTS_HOME"] ?? "/home/adcode/projects";

/** Nothing runs git on the web; the backend never asks it to. */
const noGit: GitExec = {
  run: async () => ({ code: 127, stdout: "", stderr: "Git is not available in the web version." }),
};

const folderName = (root: string): string => root.replace(/\\/g, "/").split("/").filter(Boolean).pop() ?? root;

export const teamHost: TeamHost = {
  exec: noGit,
  backend: createWebTeamBackend({ api: gitHubApi }),
  async readiness(root) {
    const project = projectMeta(root);
    if (project === null) {
      return {
        state: "no-remote",
        folder: folderName(root),
        message: "On the web, a team works on a GitHub repository. Open this project from GitHub (or push it there from the desktop app), then come back to Team.",
      };
    }
    return { state: "ready", folder: folderName(root), repository: project.repo, remote: "origin", message: `github.com/${project.repo}` };
  },
  async connectGitHub() {
    throw new Error("On the web, open the repository with Open from GitHub instead - it arrives connected.");
  },
  async clone(pasted) {
    return importRepository(gitHubApi(), PROJECTS_HOME, pasted);
  },
};
