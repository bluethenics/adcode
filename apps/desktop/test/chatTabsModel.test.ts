import { describe, expect, it } from "vitest";
import { keepTab, MAX_TABS, placeActiveTab, type TabRecord } from "../src/renderer/workbench/chatTabsModel.ts";

const ids = (tabs: readonly TabRecord[]) => tabs.map((tab) => `${tab.id}${tab.preview === true ? "*" : ""}`);

describe("chat tabs: one preview tab", () => {
  it("opens a chat from the list in the preview tab, replacing the previous preview", () => {
    let tabs = placeActiveTab([], "a");
    expect(ids(tabs)).toEqual(["a*"]);
    tabs = placeActiveTab(tabs, "b");
    expect(ids(tabs)).toEqual(["b*"]);
  });

  it("adds a new preview beside a kept tab, and leaves an open chat where it is", () => {
    let tabs = keepTab(placeActiveTab([], "a"), "a");
    tabs = placeActiveTab(tabs, "b");
    expect(ids(tabs)).toEqual(["a", "b*"]);
    expect(ids(placeActiveTab(tabs, "a"))).toEqual(["a", "b*"]);
    expect(ids(placeActiveTab(tabs, null))).toEqual(["a", "b*"]);
  });

  it("drops the oldest tab past the limit, never the open one", () => {
    let tabs: TabRecord[] = [];
    for (let i = 0; i < MAX_TABS; i += 1) tabs = keepTab(placeActiveTab(tabs, `c${i}`), `c${i}`);
    tabs = placeActiveTab(tabs, "new");
    expect(tabs).toHaveLength(MAX_TABS);
    expect(tabs[0]?.id).toBe("c1");
    expect(tabs.at(-1)?.id).toBe("new");
  });

  it("reads tabs saved before previews existed as kept tabs", () => {
    expect(ids(placeActiveTab([{ id: "old", title: "Old" }], "x"))).toEqual(["old", "x*"]);
  });
});
