import { describe, expect, it } from "vitest";
import { fileEditDiff } from "../src/editDiff.ts";

const lines = (count: number, mark = "line"): string => Array.from({ length: count }, (_, index) => `${mark} ${index + 1}`).join("\n") + "\n";

describe("an edit as the chat shows it", () => {
  it("counts lines added and removed, with the file's own line numbers", () => {
    const before = lines(20);
    const after = before.replace("line 10\n", "line ten\nline ten and a half\n");
    const diff = fileEditDiff("src/a.ts", before, after);
    expect(diff).toMatchObject({ path: "src/a.ts", verb: "Update", added: 2, removed: 1, omitted: 0 });
    expect(diff.lines.filter((line) => line.kind === "removed")).toEqual([{ kind: "removed", oldLine: 10, newLine: null, text: "line 10" }]);
    expect(diff.lines.filter((line) => line.kind === "added")).toEqual([
      { kind: "added", oldLine: null, newLine: 10, text: "line ten" },
      { kind: "added", oldLine: null, newLine: 11, text: "line ten and a half" },
    ]);
    // Three unchanged lines before and after; the ones after are one further on in the new file.
    expect(diff.lines[0]).toEqual({ kind: "context", oldLine: 7, newLine: 7, text: "line 7" });
    expect(diff.lines.at(-1)).toEqual({ kind: "context", oldLine: 13, newLine: 14, text: "line 13" });
  });

  it("marks a gap between changes far apart, and never repeats context between close ones", () => {
    const before = lines(40);
    const far = before.replace("line 5\n", "five\n").replace("line 30\n", "thirty\n");
    const farDiff = fileEditDiff("a", before, far);
    expect(farDiff.lines.filter((line) => line.kind === "gap")).toHaveLength(1);
    const near = before.replace("line 5\n", "five\n").replace("line 8\n", "eight\n");
    const nearDiff = fileEditDiff("a", before, near);
    expect(nearDiff.lines.filter((line) => line.kind === "gap")).toHaveLength(0);
    const oldNumbers = nearDiff.lines.map((line) => line.oldLine).filter((n): n is number => n !== null);
    expect(new Set(oldNumbers).size).toBe(oldNumbers.length);
  });

  it("calls a new file a Create, all of it added", () => {
    const diff = fileEditDiff("new.ts", "", "a\nb\n");
    expect(diff).toMatchObject({ verb: "Create", added: 2, removed: 0 });
    expect(diff.lines.map((line) => line.newLine)).toEqual([1, 2]);
  });

  it("keeps a huge edit readable and says how much it left out", () => {
    const diff = fileEditDiff("big", "", lines(500), undefined, 3, 100);
    expect(diff.lines).toHaveLength(100);
    expect(diff.omitted).toBe(400);
    expect(diff.added).toBe(500);
  });
});
