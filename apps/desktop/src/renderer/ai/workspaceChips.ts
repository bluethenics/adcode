/**
 * Under the message box: the folder this chat works in and its git branch, each a chip that
 * switches it (2026-12-04).
 *
 * The folder used to be a banner above the conversation - hidden in the Vibe layout, and its
 * "Switch…" opened a folder picker with no recent folders and no branch. Here it is where the
 * eye already is when typing a request: one click lists the recent folders, another the
 * branches. The banner's Tasks link moved into the folder menu, so it stays one click away.
 *
 * What each menu lists is decided by the pure functions below (tested); this file draws them.
 */
import { ChevronUp, Folder, GitBranch } from "lucide";
import type { GitBranchView, RecentFolderView } from "../../shared/api.ts";
import { attachContextMenuDismissal, createContextMenu, type ContextMenuNode } from "../workbench/contextMenu.ts";
import { createIcon } from "../workbench/icons.ts";

export const MAX_MENU_FOLDERS = 8;
export const MAX_MENU_BRANCHES = 12;

const lastPart = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
const samePath = (a: string, b: string): boolean => a.replace(/[\\/]+$/, "").toLowerCase() === b.replace(/[\\/]+$/, "").toLowerCase();

/** The folder a path sits in, cut from the left so the end - the part that differs - shows. */
export function parentHint(path: string, max = 32): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  const parent = parts.slice(0, -1).join("/");
  return parent.length <= max ? parent : `…${parent.slice(parent.length - max + 1)}`;
}

export interface FolderChoice { readonly path: string; readonly name: string; readonly hint: string }

/** The recent folders to offer: newest first, without the open one, at most eight. */
export function folderChoices(recents: readonly RecentFolderView[], current: string | null): FolderChoice[] {
  return recents
    .filter((folder) => current === null || !samePath(folder.path, current))
    .slice(0, MAX_MENU_FOLDERS)
    .map((folder) => ({ path: folder.path, name: folder.name || lastPart(folder.path), hint: parentHint(folder.path) }));
}

/** The branches to offer: local ones, the current first, at most twelve. */
export function branchChoices(branches: readonly GitBranchView[]): GitBranchView[] {
  const local = branches.filter((branch) => !/^(remotes\/|origin\/)/.test(branch.name) && !branch.name.includes(" -> "));
  return [...local].sort((a, b) => Number(b.current) - Number(a.current)).slice(0, MAX_MENU_BRANCHES);
}

/** A branch name git will take: no spaces or the characters it refuses. */
export function cleanBranchName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, "-");
  if (name === "" || name.length > 120) return null;
  if (/[~^:?*[\\\u0000-\u001f\u007f]|\.\.|@\{|^[-/.]|[/.]$|\.lock$|\/\//.test(name)) return null;
  return name;
}

export interface WorkspaceChipsDeps {
  /** The open folder's path, or null. */
  readonly currentFolder: () => string | null;
  /** Open a known folder, as Recent does. */
  readonly openFolderAt: (root: string) => Promise<void>;
  /** Pick a folder with the system dialog. */
  readonly pickFolder: () => void;
  /** The tasks of this folder. */
  readonly openTasks: () => void;
  /** True while any chat works: switching branch then would pull files out from under it. */
  readonly busy: () => boolean;
  /** Ask for a short text (the new branch's name). */
  readonly promptText?: (title: string, body: string, value: string) => Promise<string | null>;
  /** Say how something went, under the message box. */
  readonly notify: (message: string) => void;
}

export interface WorkspaceChips {
  readonly element: HTMLElement;
  /** Read the folder and branch again: after a folder change, a turn, or the window coming back. */
  refresh(): void;
  /** Open the folder menu, as a click on the chip does (the command palette's way in). */
  openFolderMenu(): void;
}

export function createWorkspaceChips(deps: WorkspaceChipsDeps): WorkspaceChips {
  const element = document.createElement("div");
  element.className = "composer-workspace";
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", "Folder and branch this chat works in");

  const folderButton = document.createElement("button");
  folderButton.type = "button";
  folderButton.className = "composer-chip composer-folder";
  folderButton.setAttribute("aria-haspopup", "menu");
  folderButton.setAttribute("aria-expanded", "false");
  const folderName = document.createElement("span");
  folderName.className = "composer-chip-text";
  folderButton.append(createIcon(Folder), folderName, createIcon(ChevronUp));

  const branchButton = document.createElement("button");
  branchButton.type = "button";
  branchButton.className = "composer-chip composer-branch";
  branchButton.setAttribute("aria-haspopup", "menu");
  branchButton.setAttribute("aria-expanded", "false");
  branchButton.hidden = true;
  const branchName = document.createElement("span");
  branchName.className = "composer-chip-text";
  branchButton.append(createIcon(GitBranch), branchName, createIcon(ChevronUp));

  element.append(folderButton, branchButton);

  const menu = createContextMenu(document.body);
  attachContextMenuDismissal(menu, () => folderButton.focus());
  let branch: string | null = null;
  let reading = 0;

  async function refresh(): Promise<void> {
    const mine = ++reading;
    const root = deps.currentFolder();
    folderName.textContent = root === null ? "Open a folder" : lastPart(root);
    folderButton.title = root === null ? "No folder is open. Click to open one." : `Working in ${root}. Click to switch folder.`;
    folderButton.dataset["empty"] = String(root === null);
    if (root === null) { branch = null; branchButton.hidden = true; return; }
    const status = await window.adcode.git.status().catch(() => null);
    if (mine !== reading) return;
    branch = status?.isRepo === true ? status.branch : null;
    branchButton.hidden = branch === null;
    branchName.textContent = branch ?? "";
    const away = status === null ? "" : [status.ahead > 0 ? `${status.ahead} to push` : "", status.behind > 0 ? `${status.behind} to pull` : ""].filter(Boolean).join(", ");
    branchButton.title = branch === null ? "" : `On branch ${branch}${away === "" ? "" : ` (${away})`}. Click to switch branch.`;
    branchButton.dataset["dirty"] = String(status !== null && !status.isClean);
  }

  function place(button: HTMLElement): { x: number; y: number } {
    const rect = button.getBoundingClientRect();
    return { x: rect.left, y: rect.top - 4 };
  }

  folderButton.addEventListener("click", () => {
    void (async () => {
      const root = deps.currentFolder();
      const recents = await window.adcode.workspace.recents().catch(() => []);
      const nodes: ContextMenuNode[] = [{ kind: "heading", label: root === null ? "No folder open" : `Working in ${root}` }];
      const choices = folderChoices(recents, root);
      if (choices.length > 0) {
        nodes.push({ kind: "separator" }, { kind: "heading", label: "Switch to" });
        for (const choice of choices) {
          nodes.push({ label: choice.name, accelerator: choice.hint, run: async () => { await deps.openFolderAt(choice.path); void refresh(); } });
        }
      }
      nodes.push({ kind: "separator" }, { label: "Open another folder…", run: () => deps.pickFolder() });
      if (root !== null) nodes.push({ label: "Tasks in this folder", run: () => deps.openTasks() });
      const at = place(folderButton);
      folderButton.setAttribute("aria-expanded", "true");
      menu.open(at.x, at.y, nodes, () => folderButton.setAttribute("aria-expanded", "false"), { prefer: "above" });
    })();
  });

  branchButton.addEventListener("click", () => {
    void (async () => {
      const branches = branchChoices(await window.adcode.git.branches().catch(() => []));
      const busy = deps.busy();
      const nodes: ContextMenuNode[] = [{ kind: "heading", label: busy ? "Switch branch once the working chats finish" : "Switch branch" }];
      for (const one of branches) {
        nodes.push({
          label: one.name,
          ...(one.current ? { accelerator: "current" } : {}),
          disabled: one.current || busy,
          run: async () => {
            const outcome = await window.adcode.git.checkout(one.name).catch((error: unknown) => ({ ok: false, message: error instanceof Error ? error.message : String(error) }));
            deps.notify(outcome.ok ? `On ${one.name} now.` : outcome.message);
            void refresh();
          },
        });
      }
      if (deps.promptText !== undefined) {
        nodes.push({ kind: "separator" }, {
          label: "New branch…",
          disabled: busy,
          run: async () => {
            const typed = await deps.promptText?.("New branch", "Made from where you are now, and switched to.", "");
            if (typed === null || typed === undefined) return;
            const name = cleanBranchName(typed);
            if (name === null) { deps.notify("That isn't a name git takes. Use letters, numbers, - and /."); return; }
            const outcome = await window.adcode.git.createBranch(name).catch((error: unknown) => ({ ok: false, message: error instanceof Error ? error.message : String(error) }));
            deps.notify(outcome.ok ? `On ${name} now.` : outcome.message);
            void refresh();
          },
        });
      }
      const at = place(branchButton);
      branchButton.setAttribute("aria-expanded", "true");
      menu.open(at.x, at.y, nodes, () => branchButton.setAttribute("aria-expanded", "false"), { prefer: "above" });
    })();
  });

  // Back to the window: a branch switched in a terminal shows at once.
  window.addEventListener("focus", () => void refresh());
  void refresh();
  return { element, refresh: () => void refresh(), openFolderMenu: () => folderButton.click() };
}
