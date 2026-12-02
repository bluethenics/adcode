import { describe, expect, it } from "vitest";
import { cycleChat, MAX_ORDER, moveChat, movePin, nudgeChat, parseChatOrder, parseChatSort, sortChats } from "../src/renderer/ai/chatSort.ts";

const chat = (id: string, updatedAt: number) => ({ id, title: id, createdAt: updatedAt, updatedAt, messageCount: 1 });
const ids = (list: readonly { id: string }[]) => list.map((one) => one.id);

describe("your order (drag to rearrange)", () => {
  it("keeps placed chats where they were put and puts new ones on top, newest first", () => {
    const chats = [chat("a", 100), chat("b", 300), chat("c", 200), chat("new1", 900), chat("new2", 950)];
    expect(ids(sortChats(chats, "custom", new Map(), ["c", "a", "b"]))).toEqual(["new2", "new1", "c", "a", "b"]);
  });

  it("is a choice the sort menu remembers", () => {
    expect(parseChatSort("custom")).toBe("custom");
  });

  it("drops a chat before or after another", () => {
    expect(moveChat(["a", "b", "c", "d"], [], "d", "b", "before")).toEqual(["a", "d", "b", "c"]);
    expect(moveChat(["a", "b", "c", "d"], [], "a", "c", "after")).toEqual(["b", "c", "a", "d"]);
  });

  it("keeps the place of chats that are not on screen", () => {
    expect(moveChat(["a", "b"], ["x", "a", "y", "b"], "b", "a", "before")).toEqual(["b", "a", "x", "y"]);
  });

  it("changes nothing for a drop on itself or on a chat in another list", () => {
    expect(moveChat(["a", "b"], [], "a", "a", "after")).toEqual(["a", "b"]);
    expect(moveChat(["a", "b"], [], "a", "zz", "after")).toEqual(["a", "b"]);
  });

  it("moves one place with the keyboard and stops at the ends", () => {
    expect(nudgeChat(["a", "b", "c"], [], "b", -1)).toEqual(["b", "a", "c"]);
    expect(nudgeChat(["a", "b", "c"], [], "b", 1)).toEqual(["a", "c", "b"]);
    expect(nudgeChat(["a", "b", "c"], [], "a", -1)).toEqual(["a", "b", "c"]);
    expect(nudgeChat(["a", "b", "c"], [], "c", 1)).toEqual(["a", "b", "c"]);
  });

  it("reorders pins the same way", () => {
    expect(movePin(["p1", "p2", "p3"], "p3", "p1", "before")).toEqual(["p3", "p1", "p2"]);
  });

  it("reads back only a clean, bounded order", () => {
    expect(parseChatOrder('["a","a",3,"b"]')).toEqual(["a", "b"]);
    expect(parseChatOrder("not json")).toEqual([]);
    expect(parseChatOrder(JSON.stringify(Array.from({ length: MAX_ORDER + 50 }, (_, i) => `c${i}`)))).toHaveLength(MAX_ORDER);
  });
});

describe("switching chats with Ctrl+Tab", () => {
  it("goes to the next or previous chat and wraps round", () => {
    expect(cycleChat(["a", "b", "c"], "a", 1)).toBe("b");
    expect(cycleChat(["a", "b", "c"], "c", 1)).toBe("a");
    expect(cycleChat(["a", "b", "c"], "a", -1)).toBe("c");
  });

  it("starts at an end when no chat is open, and does nothing with no chats", () => {
    expect(cycleChat(["a", "b"], null, 1)).toBe("a");
    expect(cycleChat(["a", "b"], null, -1)).toBe("b");
    expect(cycleChat([], null, 1)).toBeNull();
  });
});

describe("a chat's age at the row's right edge", () => {
  it("reads in the shortest unit that fits", async () => {
    const { chatAge } = await import("../src/renderer/ai/chatSort.ts");
    const now = 10_000_000_000;
    expect(chatAge(now - 10_000, now)).toBe("now");
    expect(chatAge(now - 5 * 60_000, now)).toBe("5m");
    expect(chatAge(now - 3 * 3_600_000, now)).toBe("3h");
    expect(chatAge(now - 2 * 86_400_000, now)).toBe("2d");
    expect(chatAge(now - 21 * 86_400_000, now)).toBe("3w");
    expect(chatAge(now - 120 * 86_400_000, now)).toBe("4mo");
    expect(chatAge(now + 60_000, now)).toBe("now");
  });
});
