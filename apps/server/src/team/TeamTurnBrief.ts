// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off -- Plain Node: a cache with a deadline around the team read; no Effect needed.
import { nodeGitExec, teamBrief } from "@adcode/team";

import { teamAction } from "./TeamHost.ts";

const TEAM_TTL_MS = 60_000;
const ALONE_TTL_MS = 5 * 60_000;
const DEADLINE_MS = 4_000;

type Teammate = { readonly name: string; readonly files: readonly string[] };
type Read = { readonly text: string; readonly others: readonly Teammate[] };
type Entry = Read & { readonly at: number; readonly ttl: number };
const NOTHING: Read = { text: "", others: [] };
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<Read>>();

async function read(cwd: string): Promise<{ read: Read; ttl: number }> {
  const result = await teamAction({ cwd, action: "status" }, "brief");
  if (result.status !== "team" || !result.joined) return { read: NOTHING, ttl: ALONE_TTL_MS };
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
  if (brief === null) return { read: NOTHING, ttl: ALONE_TTL_MS };
  const others = result.people
    .filter((person) => !person.me && person.presence === "working" && person.files.length > 0)
    .map((person) => ({ name: person.name, files: [...person.files] }));
  return { read: { text: brief, others }, ttl: TEAM_TTL_MS };
}

/** Files this person has changed and not committed, which is what a teammate could collide with. */
export async function myChangedFiles(cwd: string): Promise<ReadonlySet<string>> {
  const result = await nodeGitExec.run(["status", "--porcelain", "-z", "--untracked-files=all"], {
    cwd,
  });
  if (result.code !== 0) return new Set();
  const files = new Set<string>();
  const parts = result.stdout.split("\0");
  for (let index = 0; index < parts.length; index += 1) {
    const entry = parts[index] ?? "";
    if (entry.length < 4) continue;
    files.add(entry.slice(3));
    // A rename lists its old path as the next entry.
    if (entry[0] === "R" || entry[0] === "C") index += 1;
  }
  return files;
}

/** Names the files both this person and a teammate are changing right now. */
export function overlapWarning(
  mine: ReadonlySet<string>,
  others: readonly Teammate[],
): string | null {
  const lines = others.flatMap((person) => {
    const shared = person.files.filter((file) => mine.has(file));
    return shared.length === 0
      ? []
      : [
          `- ${person.name} is changing ${shared.slice(0, 6).join(", ")}${shared.length > 6 ? ` and ${String(shared.length - 6)} more` : ""}, and so are you.`,
        ];
  });
  return lines.length === 0
    ? null
    : [
        "Overlap: you and a teammate are changing the same files. Say so to your person before editing them further, and ask whether to wait, split the work or write a note with the adcode_team_note tool.",
        ...lines,
      ].join("\n");
}

async function cachedRead(cwd: string, cached: Entry | undefined): Promise<Read> {
  let running = pending.get(cwd);
  if (running === undefined) {
    running = read(cwd)
      .then(({ read: fresh, ttl }) => {
        cache.set(cwd, { ...fresh, at: Date.now(), ttl });
        return fresh;
      })
      .catch(() => {
        const kept = cached ?? NOTHING;
        cache.set(cwd, { ...kept, at: Date.now(), ttl: TEAM_TTL_MS });
        return kept;
      })
      .finally(() => pending.delete(cwd));
    pending.set(cwd, running);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Read>((resolve) => {
    timer = setTimeout(() => resolve(cached ?? NOTHING), DEADLINE_MS);
  });
  try {
    return await Promise.race([running, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * What the agent should know about teammates before it answers: empty unless the person joined
 * this repository's team and somebody else is on it. A turn never waits long for it and never
 * fails because of it; a slow or failed read gives the last text, or nothing. When a teammate is
 * changing files this person has also changed, the brief says so.
 */
export async function teamTurnBrief(cwd: string): Promise<string> {
  const cached = cache.get(cwd);
  const fresh =
    cached !== undefined && Date.now() - cached.at < cached.ttl
      ? cached
      : await cachedRead(cwd, cached);
  if (fresh.text === "") return "";
  const warning =
    fresh.others.length === 0
      ? null
      : await myChangedFiles(cwd).then(
          (mine) => overlapWarning(mine, fresh.others),
          () => null,
        );
  return warning === null ? fresh.text : `${fresh.text}\n\n${warning}`;
}
