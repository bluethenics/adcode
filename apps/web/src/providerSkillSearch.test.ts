import { describe, expect, it } from "vite-plus/test";

import type { ServerProviderSkill } from "@t3tools/contracts";

import { arrangeSkillMenu, searchProviderSkills } from "./providerSkillSearch";

function makeSkill(input: Partial<ServerProviderSkill> & Pick<ServerProviderSkill, "name">) {
  return {
    path: `/tmp/${input.name}/SKILL.md`,
    enabled: true,
    ...input,
  } satisfies ServerProviderSkill;
}

describe("skill shortcuts", () => {
  const a = makeSkill({ name: "accessibility", scope: "project" });
  const b = makeSkill({ name: "browser", scope: "user" });
  const c = makeSkill({ name: "code-review", scope: "system" });

  it("applies menu priorities after provider permissions and keeps the original skill available", () => {
    const prefs = {
      skillMenuOrder: "default",
      skillMenuPriorities: { accessibility: "later", browser: "hidden", "code-review": "pinned" },
    } as const;
    const skills = [
      a,
      b,
      c,
      { ...c, scope: "user" },
      makeSkill({ name: "inactive", enabled: false }),
    ];
    expect(arrangeSkillMenu(skills, prefs)).toEqual([c, a]);
    expect(arrangeSkillMenu(skills, prefs, true)).toEqual([c, a, b]);
    expect(
      arrangeSkillMenu(skills, { skillMenuOrder: "default", skillMenuPriorities: {} }),
    ).toEqual([a, b, c]);
  });

  it("can group by source or sort by name while keeping pinned skills first", () => {
    expect(
      arrangeSkillMenu([b, c, a], { skillMenuOrder: "name", skillMenuPriorities: {} }),
    ).toEqual([a, b, c]);
    expect(
      arrangeSkillMenu([a, b, c], {
        skillMenuOrder: "source",
        skillMenuPriorities: { "code-review": "pinned" },
      }),
    ).toEqual([c, b, a]);
  });
});

describe("searchProviderSkills", () => {
  // regression: #12098 unicode currency symbols must work as skill aliases
  it.each(["$"])("searches skills with a %s prefix", (prefix) => {
    const skill = makeSkill({ name: "review" });
    expect(searchProviderSkills([skill], `${prefix}review`)).toEqual([skill]);
  });

  it("uses fuzzy ranking for abbreviated queries", () => {
    const skills = [
      makeSkill({ name: "gh-fix-ci", displayName: "Gh Fix Ci" }),
      makeSkill({ name: "github", displayName: "Github" }),
      makeSkill({ name: "agent-browser", displayName: "Agent Browser" }),
    ];

    expect(searchProviderSkills(skills, "gfc").map((skill) => skill.name)).toEqual(["gh-fix-ci"]);
  });

  it("matches decomposed and composed text alike", () => {
    const korean = makeSkill({ name: "hangul-review", displayName: "한글 리뷰".normalize("NFD") });
    const french = makeSkill({ name: "notes", description: "Résumé du café".normalize("NFD") });
    const composed = makeSkill({ name: "cafe-notes", displayName: "Café notes" });

    expect(searchProviderSkills([korean, french], "한글")).toEqual([korean]);
    expect(searchProviderSkills([korean, french], "café")).toEqual([french]);
    expect(searchProviderSkills([composed], "café".normalize("NFD"))).toEqual([composed]);
  });
});
