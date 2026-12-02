import { join, basename } from "node:path";
import { homedir } from "node:os";
import { app } from "electron";
import { nodeGitExec } from "@adcode/git";
import type { SharedProjectSnapshot, TeamGitHubReadiness } from "../shared/api.ts";
import { githubRepositoryName } from "../shared/githubRepository.ts";
import { teamGitHubReadiness } from "./teamGitHub.ts";
import { backendAccount } from "./backend.ts";
import { DiskFileStore, FetchHttpTransport, SystemClock } from "./adPorts.ts";
import { gitForWorkspace } from "./sourceControl.ts";
import { currentWorkspace } from "./workspace.ts";

export const projectServiceOrigin = () => process.env["ADCODE_COLLAB_ORIGIN"] ?? "https://projects.bluethenics.com";
function account() { return backendAccount({ clock: new SystemClock(), http: new FetchHttpTransport([]), store: new DiskFileStore(join(app.getPath("userData"),"ads")) }); }
export async function projectToken(): Promise<string> { const result = await account()?.getToken(); if (!result?.ok) throw new Error("Sign in to use shared projects."); return result.value; }
export async function projectRequest<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(projectServiceOrigin()+path,{ method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${await projectToken()}`, "content-type":"application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20_000) });
  let result: T & { error?: string; upgrade?: boolean };
  try { result = await response.json() as typeof result; } catch { throw new Error("The shared-project service needs an update. Please try again shortly."); }
  if (!response.ok) throw new Error(result.error ?? "The shared project could not connect.");
  return result;
}
/** The open project's github.com repository as `owner/repo`, read the same way Source Control reads it. */
export async function currentRepository(): Promise<string | null> {
  for (const remote of await gitForWorkspace()?.remotes() ?? []) {
    const repository = githubRepositoryName(remote.url);
    if (repository !== null) return repository;
  }
  return null;
}
/** Whether the open project can be shared, and the next step when it cannot (teamGitHub.ts). */
export function teamGitHub(): Promise<TeamGitHubReadiness> {
  const git = gitForWorkspace();
  return teamGitHubReadiness({
    root: git === null ? null : currentWorkspace()?.root ?? null,
    repoState: () => git?.repoState() ?? Promise.resolve("none"),
    remotes: () => git?.remotes() ?? Promise.resolve([]),
    gitInstalled: async () => (await nodeGitExec.run(["--version"], { cwd: homedir() }).catch(() => ({ code: 1 }))).code === 0,
  });
}
async function displayName() { const profile = await account()?.profile(); return profile?.ok && profile.value ? profile.value.displayName ?? profile.value.email?.split("@")[0] ?? "Teammate" : "Teammate"; }
export async function createSharedProject(name?: string, chosenName?: string): Promise<SharedProjectSnapshot> {
  const readiness = await teamGitHub(); if (readiness.state !== "ready") throw new Error(readiness.message);
  const repository = readiness.repository;
  return projectRequest("/projects/create",{ name: name ?? basename(currentWorkspace()?.root ?? repository), repository, displayName: chosenName ?? await displayName() });
}
