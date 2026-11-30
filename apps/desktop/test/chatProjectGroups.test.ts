import { describe, expect, it } from "vitest";
import {
  CHAT_HANDOFF_KEY,
  countLabel,
  distinctGroupNames,
  encodeHandoff,
  groupChatsByProject,
  groupExpanded,
  NO_FOLDER_KEY,
  parseCollapsedProjects,
  projectKey,
  projectLabel,
  readHandoff,
  summarizeGroupMarks,
  toggleCollapsedProject,
} from "../src/renderer/ai/chatProjectGroups.ts";

const chat = (id: string, updatedAt: number, extra: { title?: string; createdAt?: number; parentId?: string; messageCount?: number } = {}) => ({
  id,
  title: extra.title ?? id,
  createdAt: extra.createdAt ?? updatedAt,
  updatedAt,
  messageCount: extra.messageCount ?? 2,
  ...(extra.parentId === undefined ? {} : { parentId: extra.parentId }),
});

describe("projectKey and projectLabel", () => {
  it("spells one folder one way", () => {
    expect(projectKey("E:\\work\\app\\")).toBe("e:/work/app");
    expect(projectKey("e:/work/app")).toBe("e:/work/app");
    expect(projectKey(null)).toBe(NO_FOLDER_KEY);
    expect(projectKey("  ")).toBe(NO_FOLDER_KEY);
  });

  it("names a group by its folder", () => {
    expect(projectLabel("E:\\work\\app")).toBe("app");
    expect(projectLabel("/home/sam/site/")).toBe("site");
    expect(projectLabel(null)).toBe("No folder");
  });
});

describe("groupChatsByProject", () => {
  const sources = [
    { root: "E:\\work\\app", chats: [chat("a1", 100), chat("a2", 300)] },
    { root: "E:\\work\\site", chats: [chat("s1", 900)] },
    { root: "E:\\work\\old", chats: [chat("o1", 50)] },
    { root: null, chats: [chat("n1", 2_000)] },
  ];

  it("puts this window's project first, then the most recently used, No folder last", () => {
    const groups = groupChatsByProject(sources, "E:\\work\\app");
    expect(groups.map((group) => group.name)).toEqual(["app", "site", "old", "No folder"]);
    expect(groups[0]?.current).toBe(true);
    expect(groups.slice(1).every((group) => !group.current)).toBe(true);
  });

  it("puts No folder first when the window has no folder", () => {
    const groups = groupChatsByProject(sources, null);
    expect(groups[0]?.key).toBe(NO_FOLDER_KEY);
    expect(groups[0]?.current).toBe(true);
    expect(groups.map((group) => group.name)).toEqual(["No folder", "site", "app", "old"]);
  });

  it("orders chats newest first inside each group", () => {
    const groups = groupChatsByProject(sources, "E:\\work\\app");
    expect(groups[0]?.chats.map((one) => one.id)).toEqual(["a2", "a1"]);
  });

  it("honours another sort order inside the groups", () => {
    const named = [{ root: "/p", chats: [chat("x", 1, { title: "Zebra" }), chat("y", 2, { title: "apple" })] }];
    expect(groupChatsByProject(named, "/p", { mode: "name" })[0]?.chats.map((one) => one.title)).toEqual(["apple", "Zebra"]);
  });

  it("keeps the current project as a group even with no chats", () => {
    const groups = groupChatsByProject([{ root: "/other", chats: [chat("o", 5)] }], "/mine");
    expect(groups.map((group) => [group.name, group.chats.length])).toEqual([["mine", 0], ["other", 1]]);
  });

  it("leaves out other empty groups", () => {
    const groups = groupChatsByProject([{ root: "/empty", chats: [] }], "/mine");
    expect(groups.map((group) => group.name)).toEqual(["mine"]);
  });

  it("merges two spellings of one folder and keeps a chat's latest copy", () => {
    const groups = groupChatsByProject([
      { root: "E:\\proj", chats: [chat("c", 10, { title: "old title" })] },
      { root: "e:/proj/", chats: [chat("c", 20, { title: "new title" }), chat("d", 5)] },
    ], "E:\\proj");
    expect(groups).toHaveLength(1);
    expect(groups[0]?.root).toBe("E:\\proj");
    expect(groups[0]?.chats.map((one) => one.title)).toEqual(["new title", "d"]);
  });

  it("leaves forks to their parent and pinned chats to the Pinned section", () => {
    const groups = groupChatsByProject(
      [{ root: "/p", chats: [chat("root", 10), chat("fork", 99, { parentId: "root" }), chat("pinned", 50)] }],
      "/p",
      { exclude: new Set(["pinned"]) },
    );
    expect(groups[0]?.chats.map((one) => one.id)).toEqual(["root"]);
  });

  it("lets a working fork lift its parent's group", () => {
    const groups = groupChatsByProject(
      [{ root: "/cur", chats: [] }, { root: "/a", chats: [chat("a", 10)] }, { root: "/b", chats: [chat("b", 20)] }],
      "/cur",
      { activity: new Map([["a", 500]]) },
    );
    expect(groups.map((group) => group.name)).toEqual(["cur", "a", "b"]);
    expect(groups[1]?.latest).toBe(500);
  });

  it("breaks a tie by the folder opened most recently", () => {
    const groups = groupChatsByProject(
      [{ root: "/a", chats: [chat("a", 10)] }, { root: "/b", chats: [chat("b", 10)] }],
      "/cur",
      { recentOrder: ["/b", "/a"] },
    );
    expect(groups.map((group) => group.name)).toEqual(["cur", "b", "a"]);
  });
});

describe("distinctGroupNames", () => {
  it("adds the parent folder only when two groups share a name", () => {
    const names = distinctGroupNames([
      { key: "1", root: "E:\\work\\app", name: "app" },
      { key: "2", root: "E:\\side\\app", name: "app" },
      { key: "3", root: "E:\\work\\site", name: "site" },
      { key: NO_FOLDER_KEY, root: null, name: "No folder" },
    ]);
    expect([...names.values()]).toEqual(["app (work)", "app (side)", "site", "No folder"]);
  });
});

describe("collapsed groups", () => {
  it("reads only a list of keys", () => {
    expect([...parseCollapsedProjects(JSON.stringify(["e:/a", 3, "", "e:/b"]))]).toEqual(["e:/a", "e:/b"]);
    expect(parseCollapsedProjects("{not json").size).toBe(0);
    expect(parseCollapsedProjects(JSON.stringify({ a: 1 })).size).toBe(0);
    expect(parseCollapsedProjects(null).size).toBe(0);
  });

  it("folds and unfolds", () => {
    const once = toggleCollapsedProject(new Set(), "e:/a");
    expect(once).toEqual(["e:/a"]);
    expect(toggleCollapsedProject(new Set(once), "e:/a")).toEqual([]);
  });

  it("opens every group while searching", () => {
    const collapsed = new Set(["e:/a"]);
    expect(groupExpanded(collapsed, "e:/a", false)).toBe(false);
    expect(groupExpanded(collapsed, "e:/a", true)).toBe(true);
    expect(groupExpanded(collapsed, "e:/b", false)).toBe(true);
  });
});

describe("summarizeGroupMarks", () => {
  it("bubbles the most urgent marker up to the header", () => {
    expect(summarizeGroupMarks(["idle", "finished", "attention", "working"]).top).toBe("working");
    expect(summarizeGroupMarks(["idle", "finished", "attention"]).top).toBe("attention");
    expect(summarizeGroupMarks(["finished", "forked"]).top).toBe("finished");
    expect(summarizeGroupMarks(["idle", "forked"]).top).toBeNull();
  });

  it("says what is happening in words", () => {
    expect(summarizeGroupMarks(["working", "attention", "attention"]).label).toBe("1 working, 2 need you");
    expect(summarizeGroupMarks(["attention"]).label).toBe("1 needs you");
    expect(summarizeGroupMarks(["idle"]).label).toBe("");
  });

  it("counts chats", () => {
    expect(countLabel(1)).toBe("1 chat");
    expect(countLabel(4)).toBe("4 chats");
  });
});

describe("handoff to another folder's window", () => {
  it("is read by the window showing that folder, once it is there", () => {
    const raw = encodeHandoff("E:\\work\\site", "chat-1", 1_000);
    expect(readHandoff(raw, "e:/work/site/", 5_000)).toEqual({ key: "e:/work/site", id: "chat-1", at: 1_000 });
    expect(readHandoff(raw, "E:\\work\\app", 5_000)).toBeNull();
  });

  it("can ask for a new chat, including one with no folder", () => {
    expect(readHandoff(encodeHandoff(null, null, 0), null, 10)?.id).toBeNull();
  });

  it("expires, and refuses anything that is not a chat id", () => {
    expect(readHandoff(encodeHandoff("/p", "c", 0), "/p", 61_000)).toBeNull();
    expect(readHandoff(JSON.stringify({ key: "/p", id: "../../x", at: 0 }), "/p", 1)).toBeNull();
    expect(readHandoff("nope", "/p", 1)).toBeNull();
    expect(readHandoff(null, "/p", 1)).toBeNull();
    expect(CHAT_HANDOFF_KEY).toBe("adcode.chat.handoff");
  });
});
