/**
 * The Flow page's foldable panels: each remembered per project, one button for all of them,
 * and keys for the two side panels.
 */
import { describe, expect, it } from "vitest";
import {
  FLOW_PANELS, allCollapsed, isCollapsed, panelKey, panelsKey, readPanels, setCollapsed, toggleAll, togglePanel, writePanels,
} from "../src/renderer/agents/flowPanels.ts";

describe("flow panels", () => {
  it("starts with everything open and reads anything unreadable the same way", () => {
    expect(readPanels(null)).toEqual({});
    expect(readPanels("not json")).toEqual({});
    expect(readPanels('{"palette":true}')).toEqual({});
    expect(readPanels('["palette","nonsense",3]')).toEqual({ palette: true });
  });

  it("round-trips what is folded, in a fixed order", () => {
    const state = togglePanel(togglePanel({}, "settings"), "add");
    expect(writePanels(state)).toBe('["add","settings"]');
    expect(readPanels(writePanels(state))).toEqual(state);
  });

  it("keys the memory by project", () => {
    expect(panelsKey("E:/work/app")).not.toBe(panelsKey("E:/work/other"));
    expect(panelsKey("E:/work/app/")).toBe(panelsKey("E:/work/app"));
    expect(panelsKey(null)).toBe(panelsKey(""));
  });

  it("opens the side panel when a section inside it is opened", () => {
    const folded = setCollapsed(setCollapsed({}, "inspector", true), "task", true);
    const opened = setCollapsed(folded, "task", false);
    expect(isCollapsed(opened, "task")).toBe(false);
    expect(isCollapsed(opened, "inspector")).toBe(false);
  });

  it("collapses all while anything is open, and expands all once everything is folded", () => {
    const some = togglePanel({}, "try");
    const all = toggleAll(some);
    expect(allCollapsed(all)).toBe(true);
    expect(FLOW_PANELS.every((panel) => isCollapsed(all, panel.id))).toBe(true);
    expect(toggleAll(all)).toEqual({});
  });

  it("maps [ ] and \\ to the side panels and to everything", () => {
    expect(panelKey("[")).toBe("palette");
    expect(panelKey("]")).toBe("inspector");
    expect(panelKey("\\")).toBe("all");
    expect(panelKey("a")).toBeNull();
  });
});
