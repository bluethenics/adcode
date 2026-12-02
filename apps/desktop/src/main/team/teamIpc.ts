/**
 * Team on GitHub's door into the app: one service for every window, IPC for the Team page,
 * and the hooks the chat calls around each agent turn (ai.ts).
 *
 * The machine-specific parts - git, cloning, the doorbell - come from teamHost.ts, which the
 * web version's browser host swaps for its GitHub-API answer; everything here runs on both.
 */
import { BrowserWindow, ipcMain } from "electron";
import { CHANNELS } from "../../shared/api.ts";
import type { TeamSnapshot } from "../../shared/team.ts";
import { appendOutputEvent } from "../output.ts";
import { currentSettings } from "../settings.ts";
import { currentWorkspace } from "../workspace.ts";
import { teamHost } from "./teamHost.ts";
import { createTeamService, type TeamService } from "./teamService.ts";

export const TEAM_KEEP_IN_STEP_SETTING = "adcode.team.keepInStep";

let service: TeamService | null = null;

/** The one team service. Built on first use, so a person who never opens a team project never runs it. */
export function teamService(): TeamService {
  service ??= createTeamService({
    exec: teamHost.exec,
    ...(teamHost.backend === undefined ? {} : { backend: teamHost.backend }),
    now: Date.now,
    readiness: (root) => teamHost.readiness(root),
    keepInStep: () => currentSettings()[TEAM_KEEP_IN_STEP_SETTING] !== false,
    changed: (root) => {
      for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send(CHANNELS.teamChanged, root);
    },
    ...(teamHost.bell === undefined ? {} : { bell: teamHost.bell }),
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
  const before = await teamService().refresh(open);
  if (before.state === "not-github" && ["no-folder", "no-git", "not-repo", "untrusted"].includes(before.readiness.state)) throw new Error(before.readiness.message);
  await teamHost.connectGitHub(open, pasted);
  return teamService().refresh(open);
}

/** Join from another computer (or tab): copy the team's repository and say the folder. */
async function clone(address: unknown): Promise<string | null> {
  return teamHost.clone(text(address, 500, "Paste the team's GitHub address."));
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
