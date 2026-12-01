import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseEditDiff, shownLineNumber } from "../src/renderer/ai/editDiffView.ts";
import { fileEditDiff } from "@adcode/ai";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("an edit's lines in the chat", () => {
  it("reads the diff the edit tool sends, and nothing else", () => {
    const sent = fileEditDiff("src/a.ts", "one\ntwo\nthree\n", "one\n2\nthree\n");
    // Across IPC the diff arrives as plain JSON.
    expect(parseEditDiff(JSON.parse(JSON.stringify(sent)))).toEqual(sent);
    expect(parseEditDiff(null)).toBeNull();
    expect(parseEditDiff({ path: "a", added: -1, removed: 0, lines: [] })).toBeNull();
    expect(parseEditDiff({ path: "a", added: 1, removed: 0, lines: [{ kind: "script", text: "x" }] })).toBeNull();
  });

  it("numbers a removed line where it was and any other line where it is now, like Claude Code", () => {
    const diff = fileEditDiff("a", "a\nb\nc\nd\n", "a\nB\nc\nd\n");
    const numbers = diff.lines.map((line) => `${line.kind[0]}${shownLineNumber(line)}`);
    expect(numbers).toEqual(["c1", "r2", "a2", "c3", "c4"]);
  });

  it("shows the counts and the diff under the edit's row, and opens its step", () => {
    const timeline = read("../src/renderer/ai/chatTimeline.ts");
    expect(timeline).toContain("text?.after(editCounts(diff.added, diff.removed));");
    expect(timeline).toContain("const block = renderEditDiff(diff);\n    row.element.append(block);");
    expect(timeline).toContain(`group.element.dataset["open"] = "true";`);
    // ...and keeps them in view once the turn folds, between the turn and its answer.
    const finish = timeline.slice(timeline.lastIndexOf("finish(outcome"));
    expect(finish.indexOf("keepEditsInView();")).toBeGreaterThan(finish.indexOf("releaseAnswer();"));
    const widget = read("../src/renderer/ai/chatWidget.ts");
    expect(widget).toContain(`timeline?.toolResult(toolCallId, !isError, parseEditDiff(event["diff"]));`);
  });

  it("draws text as text, never as HTML", () => {
    const view = read("../src/renderer/ai/editDiffView.ts");
    expect(view).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML/);
  });
});
