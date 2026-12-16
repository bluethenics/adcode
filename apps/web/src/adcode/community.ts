import type { PromptPack } from "./promptLibrary";
import type { AdcodeCommunityRequest, AdcodeCommunityResponse } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useRef, useState } from "react";
import { adcode } from "./client";

export type ProjectDetails = AdcodeCommunityResponse<"project">;
export type SharedFile = AdcodeCommunityResponse<"copy">["files"][number];
export type CommunityProfile = AdcodeCommunityResponse<"profile">;
export type ProjectRoom = AdcodeCommunityResponse<"room">;
type Plugin = AdcodeCommunityResponse<"install">["manifest"];
export type SharedProject = { id: string; key?: string };

export function promptPack(manifest: Plugin): PromptPack {
  const parts = manifest.contributes;
  return {
    title: manifest.name,
    version: manifest.version,
    id: manifest.id,
    plugin: true,
    prompts: [
      ...parts.actions
        .filter((item) => item.uses === "nothing")
        .map((item) => ({ title: item.title, text: item.prompt, slot: "action/" + item.id })),
      ...parts.slashCommands
        .filter((item) => item.kind === "prompt")
        .map((item) => ({ title: "/" + item.id, text: item.prompt, slot: "command/" + item.id })),
      ...parts.skills.map((item) => ({
        title: item.name,
        text: item.body,
        slot: "skill/" + item.name,
      })),
    ].filter((item) => item.text.trim().length > 0),
  };
}

export function inviteProject(value: string) {
  const match = /(?:^|\s)(?:adartifact:)?([a-z0-9]{12,40}):([a-f0-9]{32,64})(?=$|[\s.,!])/i.exec(
    value.trim(),
  );
  return match?.[1] && match[2]
    ? { id: match[1].toLowerCase(), key: match[2].toLowerCase() }
    : null;
}

export function activeMembers(room: ProjectRoom) {
  // A suspended or closed client can miss leave. Compare relay timestamps to avoid clock skew.
  const newest = room.members.reduce((latest, member) => Math.max(latest, member.lastSeen), 0);
  return room.members.filter((member) => member.present && newest - member.lastSeen < 45_000);
}

export function roomPreview(room: ProjectRoom) {
  const members = activeMembers(room).map((person) =>
    [person.name, person.lane.status, person.lane.task].filter(Boolean).join(" · "),
  );
  const plan = room.plan.map((step) => {
    const owner = room.members.find((person) => person.uid === step.ownerUid);
    return [step.status, step.title, owner?.name].filter(Boolean).join(" · ");
  });
  const messages = room.messages.slice(-10).map((item) => item.name + " · " + item.text);
  return [room.title, room.task, members.join("\n"), plan.join("\n"), messages.join("\n")]
    .filter(Boolean)
    .join("\n\n");
}

export async function requestCommunity<const R extends AdcodeCommunityRequest>(request: R) {
  const reply = await adcode.community(request);
  if (!reply || typeof reply !== "object") throw new Error("unavailable");
  if ("error" in reply && typeof reply.error === "string") throw new Error(reply.error);
  if (!("value" in reply)) throw new Error("unavailable");
  return reply.value as AdcodeCommunityResponse<R["action"]>;
}

export function useCommunityCall() {
  const gt = useGT();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const active = useRef(false);
  async function run(work: () => Promise<string | void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      setNotice((await work()) ?? null);
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : "";
      setFailure(
        error === "login"
          ? gt`Sign in to your ADCode account and try again.`
          : error === "access"
            ? gt`This item is unavailable or the invite has expired.`
            : error === "conflict"
              ? gt`This item has changed. Refresh it before trying again.`
              : error === "invalid"
                ? gt`Review the names, content and file sizes before trying again.`
                : error === "limit"
                  ? gt`Too many requests. Try again later.`
                  : error === "storage"
                    ? gt`Could not save changes on this device.`
                    : error === "changed"
                      ? gt`The draft changed or is busy. Reopen the library from your chat.`
                      : gt`Could not reach ADCode Community. Try again later.`,
      );
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return {
    busy,
    notice,
    failure,
    run,
    clear: () => {
      setNotice(null);
      setFailure(null);
    },
  };
}

export type CommunityCall = ReturnType<typeof useCommunityCall>;
