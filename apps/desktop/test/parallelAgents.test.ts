import { describe, expect, it } from "vitest";
import type { AiRunningNowView, AiStatus, AiTeamView } from "../src/shared/api.ts";
import { activityOf, describeToolCall, parseRunParallelInput, runningNowView } from "../src/main/runningNow.ts";
import { MAX_PARALLEL_TASKS, modelChoices, planParallelRun, suggestedMode, taskTitle, tasksFromLines } from "../src/renderer/ai/parallelRunModel.ts";
import { elapsed, runningSummary } from "../src/renderer/ai/runningNowModel.ts";

describe("Run in parallel: what the person typed", () => {
  it("makes one task per line, without bullets, numbers or checkboxes", () => {
    expect(tasksFromLines("- Add dark mode\n2. Write cart tests\n\n[ ] Fix the header\n  * Update docs  ").map((task) => task.prompt))
      .toEqual(["Add dark mode", "Write cart tests", "Fix the header", "Update docs"]);
  });

  it("titles a task with its first words", () => {
    expect(taskTitle("Fix the header")).toBe("Fix the header");
    expect(taskTitle("one two three four five six seven eight nine")).toBe("one two three four five six seven…");
  });

  it("opens on one task per line for a list, and on Let the AI split it otherwise", () => {
    expect(suggestedMode("a\nb")).toBe("lines");
    expect(suggestedMode("Build the settings page")).toBe("split");
    expect(suggestedMode("")).toBe("split");
  });

  it("starts a batch from a list and refuses one line or too many", () => {
    const plan = planParallelRun({ mode: "lines", text: "a\nb", models: [], withConversation: false, sessionId: "s1" });
    expect(plan).toEqual({ kind: "batch", input: { sessionId: "s1", tasks: [{ title: "a", prompt: "a" }, { title: "b", prompt: "b" }] } });
    expect(planParallelRun({ mode: "lines", text: "only one", models: [], withConversation: false }).kind).toBe("problem");
    const many = Array.from({ length: MAX_PARALLEL_TASKS + 1 }, (_, index) => `task ${String(index)}`).join("\n");
    expect(planParallelRun({ mode: "lines", text: many, models: [], withConversation: false })).toMatchObject({ kind: "problem", message: expect.stringMatching(/Up to 6/) });
  });

  it("sends a split request to the chat itself", () => {
    const plan = planParallelRun({ mode: "split", text: "Build settings", models: [], withConversation: false });
    expect(plan.kind).toBe("send");
    if (plan.kind === "send") expect(plan.text).toMatch(/^Build settings\n\nRun this in parallel: .*fork_chats/);
  });

  it("starts one chat per model for a comparison, each on its own model", () => {
    const models = [
      { provider: "openai", model: "gpt-5", label: "GPT-5 · OpenAI" },
      { provider: "deepseek", model: "deepseek-chat", label: "DeepSeek · DeepSeek" },
    ];
    const plan = planParallelRun({ mode: "models", text: "Speed up the page", models, withConversation: true });
    expect(plan.kind).toBe("batch");
    if (plan.kind !== "batch") return;
    expect(plan.input.withConversation).toBe(true);
    expect(plan.input.tasks.map((task) => [task.prompt, task.model?.model])).toEqual([["Speed up the page", "gpt-5"], ["Speed up the page", "deepseek-chat"]]);
    expect(planParallelRun({ mode: "models", text: "x", models: models.slice(0, 1), withConversation: false }).kind).toBe("problem");
  });

  it("offers only connected models that can use tools, the one in use first", () => {
    const status = {
      providers: [
        { id: "openai", displayName: "OpenAI", models: [{ id: "gpt-5", name: "GPT-5", toolCall: true, reasoning: true }, { id: "dall", name: "Image", toolCall: false, reasoning: false }], hasKey: true, needsKey: true, transport: "native" },
        { id: "deepseek", displayName: "DeepSeek", models: [{ id: "deepseek-chat", name: "DeepSeek Chat", toolCall: true, reasoning: false }], hasKey: true, needsKey: true, transport: "native" },
        { id: "anthropic", displayName: "Anthropic", models: [{ id: "x", name: "X", toolCall: true, reasoning: false }], hasKey: false, needsKey: true, transport: "native" },
      ],
      activeProvider: "deepseek",
      activeModel: "deepseek-chat",
    } as unknown as AiStatus;
    expect(modelChoices(status).map((choice) => choice.model)).toEqual(["deepseek-chat", "gpt-5"]);
  });
});

describe("Run in parallel over IPC", () => {
  it("accepts a well-formed request and refuses the rest", () => {
    expect(parseRunParallelInput({ tasks: [{ title: "a", prompt: "do a" }], withConversation: true })).toEqual({ tasks: [{ title: "a", prompt: "do a" }], withConversation: true });
    expect(parseRunParallelInput({ tasks: [] })).toMatch(/one or more/);
    expect(parseRunParallelInput({ tasks: [{ title: "a", prompt: " " }] })).toMatch(/prompt/);
    expect(parseRunParallelInput({ sessionId: "../x", tasks: [{ title: "a", prompt: "p" }] })).toMatch(/conversation id/);
    expect(parseRunParallelInput({ tasks: [{ title: "a", prompt: "p", model: "gpt" }] })).toMatch(/model/);
    expect(parseRunParallelInput(null)).toMatch(/expected/);
  });
});

describe("Running now: what each chat is doing", () => {
  it("says what a tool call is doing in plain words", () => {
    expect(describeToolCall("edit_file", { path: "apps/web/src/app/page.tsx" })).toBe("Editing …/app/page.tsx");
    expect(describeToolCall("run_command", { command: "npm test" })).toBe("Running npm test");
    expect(describeToolCall("some_tool", {})).toBe("Using some tool");
  });

  it("takes the latest thing a turn did", () => {
    expect(activityOf([{ kind: "tool-call", call: { name: "read_file", input: { path: "a.ts" } } }, { kind: "text", text: "Done" }])).toBe("Writing its reply");
    expect(activityOf([{ kind: "thinking", text: "." }, { kind: "tool-call", call: { name: "edit_file", input: { path: "a.ts" } } }])).toBe("Editing a.ts");
    expect(activityOf([])).toBeNull();
  });

  it("lists working chats oldest first, then the ones waiting, with their family and files", () => {
    const view = runningNowView({
      runs: [
        { sessionId: "b", title: "B", startedAt: 20, continued: 0 },
        { sessionId: "a", title: "A", startedAt: 10, continued: 2 },
      ],
      queued: ["c", "a"],
      sessions: [
        { id: "main", title: "Main" },
        { id: "a", title: "Header", parentId: "main", model: { provider: "openai", model: "gpt-5" } },
        { id: "b", title: "Footer" },
        { id: "c", title: "Docs", parentId: "main" },
      ],
      claims: [{ path: "src/header.ts", owner: { id: "a", title: "Header" }, since: 1, touched: 1 }],
      replay: (id) => (id === "a" ? [{ kind: "tool-call", call: { name: "edit_file", input: { path: "src/header.ts" } } }] : []),
      limit: 2,
    });
    expect(view.rows.map((row) => [row.sessionId, row.state])).toEqual([["a", "working"], ["b", "working"], ["c", "queued"]]);
    expect(view.rows[0]).toMatchObject({ title: "Header", parentTitle: "Main", model: "openai/gpt-5", activity: "Editing src/header.ts", files: ["src/header.ts"], continued: 2 });
    expect(view.rows[2]?.activity).toBe("Waiting for a free chat slot");
  });
});

describe("Running now: the rows on screen", () => {
  const chats: AiRunningNowView = {
    limit: 4,
    rows: [
      { sessionId: "a", title: "Header", state: "working", startedAt: 0, continued: 0, parentId: "m", parentTitle: "Main", model: "openai/gpt-5", activity: "Editing a.ts", files: ["a.ts"] },
      { sessionId: "c", title: "Docs", state: "queued", startedAt: null, continued: 0, parentId: null, parentTitle: null, model: null, activity: null, files: [] },
    ],
  };
  const board = [
    { id: "t1", kind: "solo", group: null, state: "running", prompt: "Refactor the cart", roles: [{}], touchedPaths: ["cart.ts"], activity: { n: { text: "Running tests", at: 5 } }, confirmedAt: 0, createdAt: 0 },
    { id: "t2", kind: "solo", group: null, state: "completed", prompt: "Done one", roles: [{}], touchedPaths: [], activity: {}, confirmedAt: 0, createdAt: 0 },
  ] as unknown as AiTeamView[];

  it("puts chats and live board runs in one list with a count", () => {
    const summary = runningSummary(chats, board, 125_000);
    expect(summary.rows.map((row) => row.key)).toEqual(["chat:a", "chat:c", "board:t1"]);
    expect(summary.headline).toBe("1 of 4 chats working · 1 waiting · 1 board run");
    expect(summary.rows[0]).toMatchObject({ state: "Working", meta: "from Main · gpt-5 · 2m", canMessage: true });
    expect(summary.rows[1]).toMatchObject({ state: "Waiting for a slot", waiting: true });
    expect(summary.rows[2]).toMatchObject({ kind: "board", activity: "Running tests", files: ["cart.ts"], canMessage: false });
  });

  it("says when nothing is working", () => {
    expect(runningSummary({ rows: [], limit: 4 }, [], 0).empty).toBe(true);
  });

  it("counts time the short way", () => {
    expect(elapsed(45_000)).toBe("45s");
    expect(elapsed(12 * 60_000)).toBe("12m");
    expect(elapsed(65 * 60_000)).toBe("1h 5m");
  });
});
