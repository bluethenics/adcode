import { describe, expect, it } from "vitest";
import { MAX_PHONE_COMMAND, parsePhoneRequest, phoneChangedFiles, phoneChatGroups, phoneFolderPick, phoneSignal } from "../src/shared/phoneProtocol.ts";
import { branchChoices, cleanBranchName, folderChoices, parentHint } from "../src/renderer/ai/workspaceChips.ts";

const parse = (value: unknown) => parsePhoneRequest(JSON.stringify(value));

describe("the phone remote's requests", () => {
  it("reads the new requests and nothing malformed", () => {
    expect(parse({ t: "ping", n: 7 })).toEqual({ t: "ping", n: 7 });
    expect(parse({ t: "ping", n: -1 })).toBeNull();
    expect(parse({ t: "status" })).toEqual({ t: "status" });
    expect(parse({ t: "screen" })).toEqual({ t: "screen" });
    expect(parse({ t: "folders" })).toEqual({ t: "folders" });
    expect(parse({ t: "changes", sessionId: "s1" })).toEqual({ t: "changes", sessionId: "s1" });
  });

  it("takes a command with tabs and new lines, never other control characters or an overlong one", () => {
    expect(parse({ t: "run", id: "abc123", command: "  npm test\n\tgit status  " })).toEqual({ t: "run", id: "abc123", command: "npm test\n\tgit status" });
    expect(parse({ t: "run", id: "abc123", command: "echo \u001b[31m" })).toBeNull();
    expect(parse({ t: "run", id: "abc123", command: "   " })).toBeNull();
    expect(parse({ t: "run", id: "abc123", command: "x".repeat(MAX_PHONE_COMMAND + 1) })).toBeNull();
    expect(parse({ t: "run-stop", id: "abc123" })).toEqual({ t: "run-stop", id: "abc123" });
  });

  it("takes a folder path as text only; the computer decides if it is one it listed", () => {
    expect(parse({ t: "open-folder", path: "C:\\code\\site" })).toEqual({ t: "open-folder", path: "C:\\code\\site" });
    expect(parse({ t: "open-folder", path: "" })).toBeNull();
    expect(parse({ t: "open-folder", path: "/a\u0000b" })).toBeNull();
    expect(parse({ t: "open-folder", path: 42 })).toBeNull();
  });
});

describe("switching the computer's folder from the phone", () => {
  const recents = [{ path: "C:\\code\\site" }, { path: "/home/me/api/" }];

  it("opens only a recent folder, by its own path", () => {
    expect(phoneFolderPick("c:\\code\\site\\", recents, 0)).toEqual({ ok: true, path: "C:\\code\\site" });
    expect(phoneFolderPick("/home/me/api", recents, 0)).toEqual({ ok: true, path: "/home/me/api/" });
    expect(phoneFolderPick("C:\\Windows\\System32", recents, 0).ok).toBe(false);
  });

  it("refuses while any chat works", () => {
    expect(phoneFolderPick("C:\\code\\site", recents, 1)).toMatchObject({ ok: false, message: expect.stringContaining("chat is working") });
  });
});

describe("the signal meter", () => {
  it("sets the bars by the median round trip", () => {
    expect(phoneSignal([60, 70, 80], 0)).toMatchObject({ bars: 4, label: "Excellent", rtt: 70 });
    expect(phoneSignal([200, 210, 220], 0)).toMatchObject({ bars: 3, label: "Good" });
    expect(phoneSignal([400, 420, 410], 0)).toMatchObject({ bars: 2, label: "Fair" });
    expect(phoneSignal([900, 950, 1000], 0)).toMatchObject({ bars: 1, label: "Weak" });
  });

  it("costs a bar for a wobbly line or a missed answer, and says so when nothing answers", () => {
    // Median 60 ms would be four bars; a line jumping 340 ms each time costs one.
    expect(phoneSignal([60, 400, 60, 400, 60], 0)).toMatchObject({ bars: 3, rtt: 60, jitter: 340 });
    expect(phoneSignal([60, 70, 80], 1).bars).toBe(3);
    expect(phoneSignal([60, 70, 80], 2)).toEqual({ bars: 0, label: "No signal", rtt: null, jitter: null });
    expect(phoneSignal([], 0)).toMatchObject({ bars: 0, label: "Measuring" });
  });
});

describe("what a chat changed, for the phone", () => {
  it("adds up each file across turns, newest first, and leaves undone turns out", () => {
    const files = phoneChangedFiles([
      { createdAt: 1, files: [{ path: "a.ts", created: true, added: 3, removed: 0, hunks: [{ original: [], replacement: ["one"] }] }] },
      { createdAt: 2, files: [{ path: "b.ts", created: false, added: 1, removed: 1, hunks: [{ original: ["old"], replacement: ["new"] }] }] },
      { createdAt: 3, undone: true, files: [{ path: "c.ts", created: true, added: 9, removed: 0 }] },
      { createdAt: 4, files: [{ path: "a.ts", created: false, added: 2, removed: 1 }] },
    ]);
    expect(files.map((file) => [file.path, file.added, file.removed, file.created])).toEqual([["a.ts", 5, 1, true], ["b.ts", 1, 1, false]]);
    expect(files[1]?.preview).toEqual(["-old", "+new"]);
  });
});

describe("the folder and branch chips", () => {
  const recents = [
    { path: "C:\\code\\site", name: "site", openedAt: 3 },
    { path: "C:\\code\\api\\", name: "api", openedAt: 2 },
    { path: "/home/me/notes", name: "", openedAt: 1 },
  ];

  it("offers the recent folders other than the open one", () => {
    expect(folderChoices(recents, "c:\\code\\api").map((one) => one.name)).toEqual(["site", "notes"]);
    expect(folderChoices(recents, null)).toHaveLength(3);
    expect(parentHint("/very/long/path/to/some/deeply/nested/projects/folder/site", 20)).toBe("…ted/projects/folder");
  });

  it("offers local branches, the current one first", () => {
    const branches = [
      { name: "feature/x", current: false, upstream: null },
      { name: "main", current: true, upstream: "origin/main" },
      { name: "remotes/origin/main", current: false, upstream: null },
      { name: "origin/HEAD -> origin/main", current: false, upstream: null },
    ];
    expect(branchChoices(branches).map((one) => one.name)).toEqual(["main", "feature/x"]);
  });

  it("turns typed words into a name git takes, or refuses", () => {
    expect(cleanBranchName("  fix login bug ")).toBe("fix-login-bug");
    expect(cleanBranchName("feature/dark-mode")).toBe("feature/dark-mode");
    expect(cleanBranchName("bad..name")).toBeNull();
    expect(cleanBranchName("-starts-with-dash")).toBeNull();
    expect(cleanBranchName("ends.lock")).toBeNull();
    expect(cleanBranchName("what?")).toBeNull();
    expect(cleanBranchName("")).toBeNull();
  });
});

describe("every folder's chats on the phone", () => {
  const chat = (id: string, folder: string | null | undefined, updatedAt: number, running = false) => ({ id, title: id, updatedAt, running, ...(folder === undefined ? {} : { folder }) });

  it("groups by folder: the open one first, then the folder used last, newest chat first", () => {
    const groups = phoneChatGroups([
      chat("old-site", "C:\\code\\site", 100),
      chat("api", "/home/me/api", 900),
      chat("new-site", "C:\\code\\site", 500),
      chat("loose", null, 50),
      chat("notes", "/home/me/notes", 700),
    ], "c:/code/site/");
    expect(groups.map((group) => [group.name, group.current])).toEqual([["site", true], ["api", false], ["notes", false], ["No folder", false]]);
    expect(groups[0]!.chats.map((one) => one.id)).toEqual(["new-site", "old-site"]);
  });

  it("puts an older computer's chats, which carry no folder, in one group", () => {
    const groups = phoneChatGroups([chat("a", undefined, 1), chat("b", undefined, 2)], null);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.chats.map((one) => one.id)).toEqual(["b", "a"]);
  });

  it("lets a new chat name its folder, and only a new chat", () => {
    const send = (extra: Record<string, unknown>) => parsePhoneRequest(JSON.stringify({ t: "send", text: "hi", sessionId: null, nonce: "abc123", ...extra }));
    expect(send({ folder: "/home/me/api" })).toMatchObject({ t: "send", folder: "/home/me/api" });
    expect(send({})).not.toHaveProperty("folder");
    expect(send({ folder: "" })).toBeNull();
    expect(send({ folder: 7 })).toBeNull();
    expect(send({ folder: "a\u0000b" })).toBeNull();
    expect(send({ folder: "x".repeat(2000) })).toBeNull();
    expect(send({ sessionId: "s1", folder: "/home/me/api" })).toBeNull();
  });
});
