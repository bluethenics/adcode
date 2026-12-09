// @effect-diagnostics nodeBuiltinImport:off globalDate:off -- Plain Node: a cache with a deadline around the team read; no Effect needed.
import { teamBrief } from "@adcode/team";

import { teamAction } from "./TeamHost.ts";

const TEAM_TTL_MS = 60_000;
const ALONE_TTL_MS = 5 * 60_000;
const DEADLINE_MS = 4_000;

type Entry = { readonly at: number; readonly ttl: number; readonly text: string };
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<string>>();

async function read(cwd: string): Promise<{ text: string; ttl: number }> {
  const result = await teamAction({ cwd, action: "status" });
  if (result.status !== "team" || !result.joined) return { text: "", ttl: ALONE_TTL_MS };
  const brief = teamBrief(
    {
      people: result.people,
      feed: result.feed.map(({ toName, ...item }) => ({
        ...item,
        ...(toName === undefined ? {} : { toName }),
      })),
    },
    result.repository ?? "",
    Date.now(),
  );
  return brief === null ? { text: "", ttl: ALONE_TTL_MS } : { text: brief, ttl: TEAM_TTL_MS };
}

/**
 * What the agent should know about teammates before it answers: empty unless the person joined
 * this repository's team and somebody else is on it. A turn never waits long for it and never
 * fails because of it; a slow or failed read gives the last text, or nothing.
 */
export async function teamTurnBrief(cwd: string): Promise<string> {
  const cached = cache.get(cwd);
  if (cached !== undefined && Date.now() - cached.at < cached.ttl) return cached.text;
  let running = pending.get(cwd);
  if (running === undefined) {
    running = read(cwd)
      .then(({ text, ttl }) => {
        cache.set(cwd, { at: Date.now(), ttl, text });
        return text;
      })
      .catch(() => {
        cache.set(cwd, { at: Date.now(), ttl: TEAM_TTL_MS, text: cached?.text ?? "" });
        return cached?.text ?? "";
      })
      .finally(() => pending.delete(cwd));
    pending.set(cwd, running);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve(cached?.text ?? ""), DEADLINE_MS);
  });
  try {
    return await Promise.race([running, late]);
  } finally {
    clearTimeout(timer);
  }
}
