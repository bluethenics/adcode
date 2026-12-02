/**
 * Team on GitHub's door into the app: one service for every window, IPC for the Team page,
 * and the hooks the chat calls around each agent turn (ai.ts).
 */
import { basename, join } from "node:path";
import { homedir } from "node:os";
import { BrowserWindow, ipcMain } from "electron";
import { createGit, nodeGitExec } from "@adcode/git";
import { CHANNELS } from "../../shared/api.ts";
import { githubRepositoryName } from "../../shared/githubRepository.ts";
import type { TeamSnapshot } from "../../shared/team.ts";
import { appendOutputEvent } from "../output.ts";
import { currentSettings } from "../settings.ts";
import { projectServiceOrigin, projectToken } from "../sharedProjects.ts";
import { teamGitHubReadiness, teamGitHubRemotePlan } from "../teamGitHub.ts";
import { currentWorkspace, pickFolder } from "../workspace.ts";
import { connectTeamBell } from "./teamBell.ts";
import { createTeamService, type TeamService } from "./teamService.ts";

export const TEAM_KEEP_IN_STEP_SETTING = "adcode.team.keepInStep";

let service: TeamService | null = null;

/** The one team service. Built on first use, so a person who never opens a team project never runs it. */
export function teamService(): TeamService {
  service ??= createTeamService({
    exec: nodeGitExec,
    now: Date.now,
    readiness: (root) => {
      const git = createGit({ exec: nodeGitExec, root });
      return teamGitHubReadiness({
        root,
        repoState: () => git.repoState(),
        remotes: () => git.remotes(),
        gitInstalled: async () => (await nodeGitExec.run(["--version"], { cwd: homedir() }).catch(() => ({ code: 1 }))).code === 0,
      });
    },
    keepInStep: () => currentSettings()[TEAM_KEEP_IN_STEP_SETTING] !== false,
    changed: (root) => {
      for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send(CHANNELS.teamChanged, root);
    },
    bell: (options) => connectTeamBell({
      origin: projectServiceOrigin,
      token: () => projectToken().catch(() => null),
      log: (message) => appendOutputEvent("git", message),
    }, options),
    log: (message) => appendOutputEvent("git", message),
  });
  return service;
}

function root(): string | null {
  return currentWorkspace()?.root ?? null;
}

async function state(): Promise<TeamSnapshot> {
  const open = root();
  return open === null ? { state: "no-folder" } : teamService().state(open);
}

function text(value: unknown, max: number, what: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(what);
  return value.trim();
}

/** Adds a pasted GitHub address as the open folder's remote (Team's Connect to GitHub step). */
async function connectGitHub(address: unknown): Promise<TeamSnapshot> {
  const open = root();
  if (open === null) return { state: "no-folder" };
  const pasted = text(address, 500, "Paste the repository's address from GitHub.");
  const git = createGit({ exec: nodeGitExec, root: open });
  const before = await teamService().refresh(open);
  if (before.state === "not-github" && ["no-folder", "no-git", "not-repo", "untrusted"].includes(before.readiness.state)) throw new Error(before.readiness.message);
  const plan = teamGitHubRemotePlan(pasted, await git.remotes());
  if (!plan.ok) throw new Error(plan.message);
  const added = await git.addRemote(plan.name, plan.url);
  if (!added.ok) throw new Error(`Git couldn't add the GitHub address: ${added.message}`);
  return teamService().refresh(open);
}

/** Join from another computer: pick where, clone the team's repository there, and say the folder. */
async function clone(address: unknown): Promise<string | null> {
  const pasted = text(address, 500, "Paste the team's GitHub address.");
  const repository = githubRepositoryName(pasted.includes("://") || pasted.startsWith("git@") ? pasted : `https://github.com/${pasted.replace(/^github\.com\//i, "")}`);
  if (repository === null) throw new Error("That isn't a github.com repository address. Ask your teammate for the address their Team page shows, like github.com/owner/project.");
  const parent = await pickFolder();
  if (parent === null) return null;
  const target = join(parent, basename(repository));
  const cloned = await createGit({ exec: nodeGitExec, root: parent }).clone(`https://github.com/${repository}.git`, target);
  if (!cloned.ok) throw new Error(`Git couldn't copy github.com/${repository}: ${cloned.message}. If it is private, its owner has to add you on GitHub first.`);
  return target;
}

export function registerTeamIpc(): void {
  ipcMain.handle(CHANNELS.teamState, () => state());
  ipcMain.handle(CHANNELS.teamRefresh, () => { const open = root(); return open === null ? state() : teamService().refresh(open); });
  ipcMain.handle(CHANNELS.teamEnter, () => { const open = root(); return open === null ? state() : teamService().enter(open); });
  ipcMain.handle(CHANNELS.teamLeave, () => { const open = root(); return open === null ? state() : teamService().leave(open); });
  ipcMain.handle(CHANNELS.teamNote, (_event, note: unknown, to: unknown) => {
    const open = root();
    if (open === null) return state();
    return teamService().note(open, text(note, 600, "Write a note under 600 characters."), typeof to === "string" && to.length <= 40 ? to : null);
  });
  ipcMain.handle(CHANNELS.teamSync, () => { const open = root(); return open === null ? state() : teamService().sync(open); });
  ipcMain.handle(CHANNELS.teamConnectGitHub, (_event, address: unknown) => connectGitHub(address));
  ipcMain.handle(CHANNELS.teamClone, (_event, address: unknown) => clone(address));
}

export function disposeTeam(): void {
  service?.dispose();
}
