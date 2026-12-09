import { describe, expect, it } from "vite-plus/test";

import {
  MAX_COMPLETIONS,
  snippetToPlainText,
  toCompletions,
  toHoverText,
  toOrganizeEdits,
  toSymbols,
  wordBeforePosition,
} from "../src/queries.ts";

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

  it("keeps only names that begin with the typed word, before the cap", () => {
    const many = [
      ...Array.from({ length: 80 }, (_, i) => ({ label: `alpha${i}`, sortText: "0" })),
      { label: "Greet", sortText: "9" },
      { label: "greeting", sortText: "9" },
    ];
    expect(toCompletions(many, "gre")?.map((item) => item.label)).toEqual(["Greet", "greeting"]);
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

describe("toSymbols", () => {
  const at = (line: number, character: number) => ({
    start: { line, character },
    end: { line, character: character + 1 },
  });

  it("flattens a tree with depth, one-based positions and kind names", () => {
    const symbols = toSymbols([
      {
        name: "Greeter",
        kind: 5,
        range: at(0, 0),
        selectionRange: at(0, 6),
        children: [{ name: "hello", kind: 6, range: at(1, 2), selectionRange: at(1, 2) }],
      },
    ]);
    expect(symbols).toEqual([
      { name: "Greeter", kind: "class", depth: 0, line: 1, column: 7 },
      { name: "hello", kind: "method", depth: 1, line: 2, column: 3 },
    ]);
  });

  it("reads a flat list of symbol information and keeps it in file order", () => {
    const symbols = toSymbols([
      { name: "b", kind: 12, location: { uri: "file:///x", range: at(5, 0) } },
      { name: "a", kind: 13, location: { uri: "file:///x", range: at(1, 0) } },
    ]);
    expect(symbols?.map((one) => one.name)).toEqual(["a", "b"]);
  });

  it("distinguishes no answer from an empty file", () => {
    expect(toSymbols(null)).toBeNull();
    expect(toSymbols({})).toBeNull();
    expect(toSymbols([])).toEqual([]);
  });

  it("skips entries it cannot place", () => {
    expect(toSymbols([{ name: "x" }, { kind: 5 }, null])).toEqual([]);
  });
});

describe("wordBeforePosition", () => {
  it("reads the identifier ending at a one-based caret", () => {
    expect(wordBeforePosition("const a = 1;\ngre", 2, 4)).toBe("gre");
    expect(wordBeforePosition("foo.bar", 1, 8)).toBe("bar");
    expect(wordBeforePosition("foo.", 1, 5)).toBe("");
    expect(wordBeforePosition("", 3, 1)).toBe("");
  });
});

describe("toOrganizeEdits", () => {
  const range = {
    start: { line: 0, character: 0 },
    end: { line: 2, character: 0 },
  };

  it("reads edits under changes, matching the document however its URI is spelled", () => {
    const edits = toOrganizeEdits(
      [
        { kind: "quickfix", title: "ignore me" },
        {
          kind: "source.organizeImports",
          edit: { changes: { "file:///D%3A/p/a.ts": [{ range, newText: "import b;\n" }] } },
        },
      ],
      "file:///d%3A/p/a.ts",
    );
    expect(edits).toEqual([
      { startLine: 1, startColumn: 1, endLine: 3, endColumn: 1, text: "import b;\n" },
    ]);
  });

  it("reads edits under documentChanges and skips other files", () => {
    const edits = toOrganizeEdits(
      [
        {
          kind: "source.organizeImports.ts",
          edit: {
            documentChanges: [
              { textDocument: { uri: "file:///p/other.ts" }, edits: [{ range, newText: "x" }] },
              { textDocument: { uri: "file:///p/a.ts" }, edits: [{ range, newText: "y" }] },
            ],
          },
        },
      ],
      "file:///p/a.ts",
    );
    expect(edits?.map((edit) => edit.text)).toEqual(["y"]);
  });

  it("says no action was offered, and distinguishes that from nothing to change", () => {
    expect(toOrganizeEdits(null, "file:///p/a.ts")).toBeNull();
    expect(toOrganizeEdits([{ kind: "quickfix" }], "file:///p/a.ts")).toBeNull();
    expect(
      toOrganizeEdits(
        [{ kind: "source.organizeImports", edit: { changes: {} } }],
        "file:///p/a.ts",
      ),
    ).toEqual([]);
  });
});
