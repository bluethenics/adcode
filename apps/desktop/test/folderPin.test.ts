import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() } }));

const { currentWorkspace, MAIN_GROUP, pinFolder, runInGroup, setWorkspaceRoot, withFolderPin } = await import("../src/main/workspace.ts");

describe("a chat's turn works in the chat's own folder", () => {
  it("answers the pinned folder inside the turn, through awaits, and the window's outside it", async () => {
    runInGroup(MAIN_GROUP, () => setWorkspaceRoot("C:/work/shop"));
    const seen = await runInGroup(MAIN_GROUP, () => withFolderPin(async () => {
      const before = currentWorkspace()?.root;
      pinFolder("C:/work/notes");
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { before, after: currentWorkspace() };
    }));
    expect(seen.before).toBe("C:/work/shop");
    expect(seen.after).toEqual({ root: "C:/work/notes", name: "notes" });
    expect(runInGroup(MAIN_GROUP, () => currentWorkspace()?.root)).toBe("C:/work/shop");
  });

  it("keeps the folder when the window opens another project mid-turn", async () => {
    runInGroup(MAIN_GROUP, () => setWorkspaceRoot("C:/work/shop"));
    const seen = await runInGroup(MAIN_GROUP, () => withFolderPin(async () => {
      pinFolder("C:/work/shop");
      setWorkspaceRoot("C:/work/blog");
      await new Promise((resolve) => setTimeout(resolve, 5));
      return currentWorkspace()?.root;
    }));
    expect(seen).toBe("C:/work/shop");
    expect(runInGroup(MAIN_GROUP, () => currentWorkspace()?.root)).toBe("C:/work/blog");
  });

  it("lets two turns in two folders run at once without crossing", async () => {
    runInGroup(MAIN_GROUP, () => setWorkspaceRoot("C:/work/shop"));
    const turn = (root: string, wait: number) => runInGroup(MAIN_GROUP, () => withFolderPin(async () => {
      pinFolder(root);
      await new Promise((resolve) => setTimeout(resolve, wait));
      return currentWorkspace()?.root;
    }));
    expect(await Promise.all([turn("C:/work/a", 10), turn("C:/work/b", 2)])).toEqual(["C:/work/a", "C:/work/b"]);
  });

  it("starts a turn begun inside another in its parent's folder, and pins nothing for a chat with no folder", async () => {
    runInGroup(MAIN_GROUP, () => setWorkspaceRoot("C:/work/shop"));
    const inner = await runInGroup(MAIN_GROUP, () => withFolderPin(async () => {
      pinFolder("C:/work/notes");
      return withFolderPin(async () => { pinFolder(null); return currentWorkspace()?.root; });
    }));
    expect(inner).toBe("C:/work/notes");
  });
});
