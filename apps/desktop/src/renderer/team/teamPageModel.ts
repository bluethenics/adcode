/**
 * The Team page's words, from a snapshot: one line per person, one per feed item, how this
 * copy stands with GitHub, and the text a person sends a teammate to bring them in. Pure, so
 * every sentence the page shows is tested without a window.
 */
import { teamAgo, type TeamFeedItem, type TeamPersonView } from "@adcode/collab";
import type { TeamSnapshot } from "../../shared/team.ts";

export type TeamOn = Extract<TeamSnapshot, { state: "team" }>;

function files(list: readonly string[], max = 3): string {
  if (list.length === 0) return "";
  return list.length <= max ? list.join(", ") : `${list.slice(0, max).join(", ")} +${String(list.length - max)}`;
}

/** What a person is doing, in the line under their name. */
export function personLine(person: TeamPersonView, now: number): string {
  if (person.presence === "working") {
    const what = person.doing ? `Working on “${person.doing}”` : "Working";
    return person.files.length > 0 ? `${what} · changing ${files(person.files)}` : what;
  }
  if (person.stale) return `Was working on “${person.doing || "something"}” - no word for ${teamAgo(now - person.at).replace(" ago", "")}`;
  const when = person.presence === "here" ? "Here" : `Away · ${teamAgo(now - person.at)}`;
  return person.last ? `${when} · last: “${person.last}”` : when;
}

export interface FeedLine {
  readonly who: string;
  readonly verb: string;
  readonly text: string;
  readonly files: string;
  readonly ago: string;
}

export function feedLine(item: TeamFeedItem, now: number): FeedLine {
  const ago = teamAgo(now - item.at);
  const base = { who: item.who, files: files(item.files), ago };
  switch (item.kind) {
    case "done": return { ...base, verb: "finished", text: item.text };
    case "stopped": return { ...base, verb: "stopped partway", text: item.text };
    case "shared": return { ...base, verb: "pushed", text: item.text.replace(/^Pushed /, "") };
    case "joined": return { ...base, verb: "joined the team", text: "" };
    case "note": return { ...base, verb: item.toMe ? "to you" : item.toName ? `to ${item.toName}` : "to everyone", text: item.text };
  }
}

/** How this copy stands with GitHub, beside the Sync button. */
export function syncLine(team: TeamOn, now: number): string {
  if (team.syncing) return "Syncing with GitHub…";
  if (team.conflict !== null) return `Waiting to combine: ${files(team.conflict.files)}`;
  const last = team.lastSync;
  if (last === null) return team.keepInStep ? "Shares after each AI turn" : "Not synced yet";
  const parts = [
    last.pushed > 0 ? `shared ${String(last.pushed)}` : "",
    last.pulled > 0 ? `brought in ${String(last.pulled)}` : "",
  ].filter((part) => part !== "");
  const what = parts.length === 0 ? "Up to date" : `${parts.join(", ").replace(/^./, (first) => first.toUpperCase())}`;
  return `${what} · ${teamAgo(now - last.at)}`;
}

/** The message a person sends a teammate: where the code is, and the one thing to press. */
export function inviteText(repository: string): string {
  return [
    `Join me on ${repository} in ADCode.`,
    `1. Make sure you can push to https://github.com/${repository} (I'll add you as a collaborator).`,
    `2. In ADCode open Team, press Join a teammate's project and paste: github.com/${repository}`,
    "Your AI and mine will see what each other is working on.",
  ].join("\n");
}

/** What the chat is asked when a Sync stopped on lines both people changed. */
export function combinePrompt(conflict: { readonly files: readonly string[]; readonly branch: string; readonly marked?: boolean }): string {
  // The web version has no git: both versions are already in the files, between conflict markers.
  if (conflict.marked === true) {
    return [
      `My teammates' changes on ${conflict.branch} and mine touch the same lines in ${conflict.files.join(", ")}.`,
      "Both versions are in those files between <<<<<<< yours, ======= and >>>>>>> your teammates' (GitHub) markers.",
      "Combine each one keeping what both sides meant, remove every marker, and check the project still works. Then tell me what you kept from each side.",
    ].join(" ");
  }
  return [
    `My teammates pushed changes to ${conflict.branch} that touch the same lines as my unshared commits, in ${conflict.files.join(", ")}.`,
    `Combine them: run \`git pull --rebase\`, resolve each conflict keeping what both sides meant (read both versions and the commit messages first), run the project's checks, and finish the rebase.`,
    "Then tell me what you kept from each side. Do not force-push.",
  ].join(" ");
}

/** The page's title line under "Team". */
export function repositoryLine(team: TeamOn): string {
  return `github.com/${team.repository}${team.branch ? ` · ${team.branch}` : ""}`;
}

/** A hue per person, the same on every computer. */
export function personHue(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) % 360;
  return hash;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word.length > 0);
  const letters = words.length >= 2 ? `${words[0]![0]!}${words.at(-1)![0]!}` : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}
