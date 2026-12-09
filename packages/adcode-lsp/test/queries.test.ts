import { describe, expect, it } from "vite-plus/test";

import { MAX_COMPLETIONS, snippetToPlainText, toCompletions, toHoverText } from "../src/queries.ts";

describe("toHoverText", () => {
  it("reads the markup form", () => {
    expect(toHoverText({ contents: { kind: "markdown", value: "**x**: number" } })).toBe(
      "**x**: number",
    );
  });

  it("reads a plain string", () => {
    expect(toHoverText({ contents: "just text" })).toBe("just text");
  });

  it("turns a list of marked strings into one text, a code sample as a fenced block", () => {
    const text = toHoverText({
      contents: [{ language: "typescript", value: "const a: number" }, "The count."],
    });
    expect(text).toBe("```typescript\nconst a: number\n```\n\nThe count.");
  });

  it("has nothing to show for an empty, missing or unrecognisable reply", () => {
    expect(toHoverText(null)).toBeNull();
    expect(toHoverText({ contents: "   " })).toBeNull();
    expect(toHoverText({ contents: [] })).toBeNull();
    expect(toHoverText("nope")).toBeNull();
  });
});

describe("snippetToPlainText", () => {
  it("keeps placeholder text and drops tab stops", () => {
    expect(snippetToPlainText("greet(${1:name}, ${2|a,b|})$0")).toBe("greet(name, a)");
  });
});

describe("toCompletions", () => {
  it("reads both a list and a completion list", () => {
    const item = { label: "count", kind: 6 };
    expect(toCompletions([item])?.[0]?.label).toBe("count");
    expect(toCompletions({ isIncomplete: false, items: [item] })?.[0]?.kind).toBe("variable");
  });

  it("inserts the edit's text and carries its one-based range", () => {
    const [first] = toCompletions([
      {
        label: "toUpperCase",
        textEdit: {
          newText: "toUpperCase()",
          range: { start: { line: 0, character: 2 }, end: { line: 0, character: 4 } },
        },
      },
    ])!;
    expect(first?.insertText).toBe("toUpperCase()");
    expect(first?.replace).toEqual({ startLine: 1, startColumn: 3, endLine: 1, endColumn: 5 });
  });

  it("falls back to the label when a server gives nothing to insert", () => {
    expect(toCompletions([{ label: "foo" }])?.[0]?.insertText).toBe("foo");
  });

  it("reduces snippet syntax to plain text", () => {
    const [first] = toCompletions([
      { label: "log", insertText: "console.log(${1:value})$0", insertTextFormat: 2 },
    ])!;
    expect(first?.insertText).toBe("console.log(value)");
  });

  it("orders by sortText, then label", () => {
    const labels = toCompletions([
      { label: "b", sortText: "2" },
      { label: "a", sortText: "3" },
      { label: "c", sortText: "1" },
    ])?.map((item) => item.label);
    expect(labels).toEqual(["c", "b", "a"]);
  });

  it("caps a huge answer", () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ label: `item${i}` }));
    expect(toCompletions(many)).toHaveLength(MAX_COMPLETIONS);
  });

  it("distinguishes no answer from an empty answer", () => {
    expect(toCompletions(null)).toBeNull();
    expect(toCompletions({ nothing: true })).toBeNull();
    expect(toCompletions([])).toEqual([]);
  });

  it("ignores entries that are not completions", () => {
    expect(toCompletions([null, 4, { kind: 1 }, { label: "ok" }])).toHaveLength(1);
  });
});
