import { describe, expect, it } from "vitest";
import { endedOnPromise } from "../src/turnStall.ts";

describe("a turn that ended on a promise", () => {
  it.each([
    // The screenshot from 29 November 2026, OpenCode's free model.
    "There are uncommitted changes in about.html, index.html, and the build script, plus a recent commit mentioning media uploads. I'll wait for the exploration to complete before touching anything.",
    "I'll start by exploring the codebase to understand its structure before making changes.",
    "Found the handler.\n\nLet me now update the tests.",
    "Next, I'll run the build to check it.",
    "Now let me read the config file:",
    "Okay, now I will implement the delete endpoint.",
  ])("carries on after %s", (answer) => {
    expect(endedOnPromise(answer)).toBe(true);
  });

  it.each([
    "The login bug is fixed and the tests pass.",
    "Do you want me to push this branch?",
    "Let me know if you want the dark theme too.",
    "I'll wait for your approval before deleting the old records.",
    "I'll leave it there - everything you asked for is done.",
    "Which of the two layouts should I build?",
    "",
    "Here is the change:\n```ts\nconst x = 1;\n```",
  ])("lets %s finish", (answer) => {
    expect(endedOnPromise(answer)).toBe(false);
  });
});
