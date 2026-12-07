import { describe, expect, it, vi } from "vitest";

// The builder module imports the portal's client pieces; only its pure helpers are under test.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const { openQuestion, quizProblem, quizQuestions, stepOf } = await import("../src/app/portal/campaigns/new/CampaignBuilder");

type Answers = Parameters<typeof quizProblem>[0];

const BASE: Answers = {
  audience: null,
  tags: [],
  where: "world",
  regions: [],
  url: "",
  brand: "",
  logo: null,
  ads: [{ headline: "", body: "" }],
  budget: "100",
  bid: "1.00",
};

const DONE: Answers = {
  ...BASE,
  audience: "everyone",
  url: "https://tracewell.dev",
  brand: "Tracewell",
  logo: "data:image/png;base64,AAAA",
  ads: [{ headline: "Find the line that broke prod", body: "" }],
};

describe("the new-campaign questionnaire", () => {
  it("asks one question at a time, and only the follow-ups an answer calls for", () => {
    expect(quizQuestions({ audience: null, where: "world" })).toEqual(["audience", "where"]);
    expect(quizQuestions({ audience: "everyone", where: "world" })).toEqual(["audience", "where"]);
    expect(quizQuestions({ audience: "stack", where: "world" })).toEqual(["audience", "tags", "where"]);
    expect(quizQuestions({ audience: "stack", where: "regions" })).toEqual(["audience", "tags", "where", "regions"]);
  });

  it("asks the ad and the budget one question at a time too, and nothing on the review", () => {
    expect(quizQuestions(BASE, 2)).toEqual(["url", "brand", "logo", "message"]);
    expect(quizQuestions(BASE, 3)).toEqual(["budget", "bid"]);
    expect(quizQuestions(BASE, 4)).toEqual([]);
    for (const step of [1, 2, 3] as const) {
      for (const question of quizQuestions({ audience: "stack", where: "regions" }, step)) expect(stepOf(question)).toBe(step);
    }
  });

  it("holds each question until it has an answer", () => {
    expect(quizProblem(BASE, "audience")).toBe("Choose who should see your ad.");
    expect(quizProblem({ ...BASE, audience: "everyone" }, "audience")).toBeNull();
    expect(quizProblem({ ...BASE, audience: "stack" }, "tags")).toBe("Pick at least one language, framework, tool or platform.");
    expect(quizProblem({ ...BASE, audience: "stack", tags: ["lang:rust"] }, "tags")).toBeNull();
    expect(quizProblem({ ...BASE, where: "regions" }, "regions")).toMatch(/at least one country/);
    expect(quizProblem({ ...BASE, where: "regions", regions: ["DE"] }, "regions")).toBeNull();
    // "Where in the world?" always has an answer: worldwide is the default.
    expect(quizProblem(BASE, "where")).toBeNull();

    expect(quizProblem({ ...BASE, url: "tracewell.dev" }, "url")).toMatch(/https address/);
    expect(quizProblem({ ...BASE, url: "https://tracewell.dev" }, "url")).toBeNull();
    expect(quizProblem(BASE, "brand")).toMatch(/brand name/);
    expect(quizProblem(BASE, "logo")).toMatch(/Add a logo/);
    expect(quizProblem({ ...BASE, ads: [{ headline: "ok", body: "" }] }, "message")).toMatch(/at least three characters/);
    expect(quizProblem({ ...BASE, ads: [{ headline: "Fine", body: "" }, { headline: "", body: "" }] }, "message")).toBe("Ad 2 needs a message, at least three characters.");

    expect(quizProblem({ ...BASE, budget: "0.5" }, "budget")).toBe("The smallest budget is $1.");
    expect(quizProblem({ ...BASE, budget: "100001" }, "budget")).toMatch(/largest budget/);
    expect(quizProblem({ ...BASE, budget: "250" }, "budget")).toBeNull();
    expect(quizProblem({ ...BASE, bid: "0.01" }, "bid")).toMatch(/lowest bid/);
    expect(quizProblem({ ...BASE, bid: "51" }, "bid")).toBe("The highest bid is $50 per 500 views.");
  });

  it("reopens a step at its first unanswered question", () => {
    expect(openQuestion(BASE, 1)).toBe("audience");
    expect(openQuestion({ ...BASE, audience: "stack" }, 1)).toBe("tags");
    expect(openQuestion(DONE, 1)).toBeNull();
    expect(openQuestion({ ...DONE, logo: null }, 2)).toBe("logo");
    expect(openQuestion(DONE, 2)).toBeNull();
    expect(openQuestion(DONE, 3)).toBeNull();
  });
});
