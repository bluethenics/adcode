import { newTeamPerson, type TeamPerson } from "@adcode/team";
import { describe, expect, it } from "@effect/vitest";

import { TeamPublisher } from "./TeamPublisher.ts";
import type { TeamRecord } from "./TeamTelemetry.ts";

function fakeTeam(options: { fail?: () => boolean; changed?: () => string[] } = {}) {
  let mine: TeamPerson = newTeamPerson("ana-0000abcd", "ana", "main", 1);
  const writes: TeamPerson[] = [];
  const records: TeamRecord[] = [];
  let release: (() => void) | null = null;
  let hold = false;
  const publisher = new TeamPublisher({
    update: async (_root, change) => {
      if (hold) await new Promise<void>((resolve) => (release = resolve));
      if (options.fail?.() === true) throw new Error("GitHub could not be reached: offline");
      mine = change(mine, "main");
      writes.push(mine);
      return "saved";
    },
    changedFiles: async () => new Set(options.changed?.() ?? ["src/app.ts"]),
    record: (entry) => records.push(entry),
    now: () => 1_000,
  });
  return {
    publisher,
    writes,
    records,
    holdWrites: () => (hold = true),
    releaseWrite: () => {
      hold = false;
      release?.();
    },
  };
}

describe("TeamPublisher", () => {
  it("folds a burst of turns into one more write while a write is under way", async () => {
    const team = fakeTeam();
    team.holdWrites();
    team.publisher.started("/repo", "a", "First task");
    team.publisher.started("/repo", "b", "Second task");
    team.publisher.started("/repo", "c", "Third task");
    team.releaseWrite();
    await team.publisher.idle();
    expect(team.writes).toHaveLength(2);
    expect(team.writes.at(-1)).toMatchObject({
      working: true,
      doing: "Third task",
      files: ["src/app.ts"],
    });
    team.publisher.ended("/repo", "c", false, "");
    await team.publisher.idle();
    expect(team.writes.at(-1)).toMatchObject({ working: true, doing: "Second task" });
  });

  it("keeps finished work through a failed write and sends it with the next", async () => {
    let offline = true;
    const team = fakeTeam({
      fail: () => offline,
      changed: () => (offline ? ["parser.ts"] : ["other.ts"]),
    });
    team.publisher.started("/repo", "a", "Fix the parser");
    await team.publisher.idle();
    team.publisher.ended("/repo", "a", true, "Fixed the parser crash on empty input.");
    await team.publisher.idle();
    expect(team.writes).toHaveLength(0);
    expect(team.records.map((record) => record.outcome)).toEqual(["offline", "offline"]);

    offline = false;
    team.publisher.refresh();
    await team.publisher.idle();
    expect(team.writes.at(-1)).toMatchObject({ working: false });
    expect(team.writes.at(-1)?.log.at(-1)).toMatchObject({
      kind: "done",
      text: "Fixed the parser crash on empty input.",
      files: ["parser.ts"],
    });
  });
});
