// oxlint-disable effecttsgo/node-builtin-import -- Each test builds a real temporary repository and runs real git.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";

import { fileHistory, parseBlame, parseLog, projectRelativePath } from "./FileHistory.ts";

const FIELD = "\u001f";
const RECORD = "\u001e";

describe("parseLog", () => {
  it("reads one commit per record, tolerating a subject with odd characters", () => {
    const hash = "a".repeat(40);
    const out =
      `${hash}${FIELD}aaaaaaa${FIELD}Ada${FIELD}2026-12-01T10:00:00+00:00${FIELD}fix: tabs\tand "quotes"${RECORD}\n` +
      `${"b".repeat(40)}${FIELD}bbbbbbb${FIELD}Bo${FIELD}2026-11-30T09:00:00+00:00${FIELD}first${RECORD}\n`;
    const commits = parseLog(out);
    expect(commits.map((commit) => commit.shortHash)).toEqual(["aaaaaaa", "bbbbbbb"]);
    expect(commits[0]?.subject).toBe('fix: tabs\tand "quotes"');
  });

  it("returns nothing for empty output", () => {
    expect(parseLog("")).toEqual([]);
  });
});

describe("parseBlame", () => {
  const hash = "c".repeat(40);

  it("reads author, time and summary from porcelain output", () => {
    const out = [
      `${hash} 1 1 1`,
      "author Ada Lovelace",
      "author-mail <ada@example.com>",
      "author-time 1764583200",
      "summary Add the thing",
      "filename a.ts",
      "\tconst a = 1;",
    ].join("\n");
    const { commit, uncommitted } = parseBlame(out);
    expect(uncommitted).toBe(false);
    expect(commit).toMatchObject({
      hash,
      shortHash: "ccccccc",
      author: "Ada Lovelace",
      subject: "Add the thing",
      date: "2025-12-01T10:00:00.000Z",
    });
  });

  it("says a line is uncommitted when git blames the zero hash", () => {
    expect(parseBlame(`${"0".repeat(40)} 1 1 1\nauthor Not Committed Yet\n`)).toEqual({
      uncommitted: true,
    });
  });
});

describe("projectRelativePath", () => {
  it("accepts files inside the project and refuses the rest", () => {
    const root = NodePath.resolve("/tmp/project");
    expect(projectRelativePath(root, "src/a.ts")).toBe("src/a.ts");
    expect(projectRelativePath(root, "../secret")).toBeNull();
    expect(projectRelativePath(root, ".")).toBeNull();
  });
});

describe("fileHistory against a real repository", () => {
  let dir = "";
  const run = (...args: string[]) =>
    NodeChildProcess.execFileSync("git", args, {
      cwd: dir,
      stdio: "pipe",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Ada",
        GIT_AUTHOR_EMAIL: "ada@example.com",
        GIT_COMMITTER_NAME: "Ada",
        GIT_COMMITTER_EMAIL: "ada@example.com",
      },
    });

  beforeAll(() => {
    dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-history-"));
    run("init", "-q");
    NodeFS.writeFileSync(NodePath.join(dir, "a.txt"), "one\ntwo\n");
    run("add", "a.txt");
    run("commit", "-q", "-m", "first");
    NodeFS.writeFileSync(NodePath.join(dir, "a.txt"), "one\ntwo changed\n");
    run("commit", "-q", "-am", "second");
    NodeFS.writeFileSync(NodePath.join(dir, "b.txt"), "never added\n");
  });

  afterAll(() => {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  });

  it("lists the commits that changed the file, newest first", async () => {
    const result = await fileHistory({ cwd: dir, relativePath: "a.txt" });
    expect(result.status).toBe("ok");
    expect(result.commits.map((commit) => commit.subject)).toEqual(["second", "first"]);
  });

  it("blames the line to the commit that last changed it", async () => {
    const first = await fileHistory({ cwd: dir, relativePath: "a.txt", line: 1 });
    const second = await fileHistory({ cwd: dir, relativePath: "a.txt", line: 2 });
    expect(first.blame?.subject).toBe("first");
    expect(second.blame?.subject).toBe("second");
    expect(second.uncommitted).toBe(false);
  });

  it("says untracked for a file git has not seen", async () => {
    const result = await fileHistory({ cwd: dir, relativePath: "b.txt" });
    expect(result.status).toBe("untracked");
  });

  it("refuses a path outside the project", async () => {
    const result = await fileHistory({ cwd: dir, relativePath: "../x" });
    expect(result.status).toBe("failed");
  });

  it("says there is no repository for a plain folder", async () => {
    const plain = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-plain-"));
    try {
      NodeFS.writeFileSync(NodePath.join(plain, "c.txt"), "x");
      const result = await fileHistory({ cwd: plain, relativePath: "c.txt" });
      expect(result.status === "no-git" || result.status === "untracked").toBe(true);
    } finally {
      NodeFS.rmSync(plain, { recursive: true, force: true });
    }
  });
});
