/**
 * Session: what survives a restart, and what survives a crash.
 */
import type { HelpEntry } from "../types.ts";

export const SESSION_ENTRIES: readonly HelpEntry[] = [
  {
    id: "adcode.session.workspaceRestore",
    title: "Restore workspace",
    plain: "Open ADCode again and everything is how you left it - the same folder, the same tabs.",
    why: "Setting your work back up every morning is a small tax you should not have to pay.",
    how: "On by default. Just close the window; next time you open it, your files are back.",
    group: "session",
    settingIds: ["adcode.session.workspaceRestore"],
    related: ["adcode.session.crashRecovery"],
  },
  {
    id: "adcode.session.autoSave",
    title: "Auto-save after delay",
    plain: "Stop typing for a moment and your file saves itself.",
    why: "So losing work stops being possible, and so you stop pressing Ctrl+S out of habit every few seconds.",
    how: "Off by default. Turn it on and it waits until you pause, so it never saves a half-typed word. Auto-save delay sets how long the pause is: half a second, 1 second (the default), 3 or 10 seconds - longer suits a dev server that rebuilds on every save. You can still save whenever you like with Ctrl+S.",
    group: "session",
    settingIds: ["adcode.session.autoSave", "adcode.session.autoSaveDelay"],
    shortcut: "CmdOrCtrl+S",
    related: ["adcode.formatting.formatOnSave", "adcode.session.localFileHistory"],
  },
  {
    id: "adcode.session.localFileHistory",
    title: "Local file history",
    plain:
      "ADCode quietly keeps its own copies of files as you edit them, separate from your project's history.",
    why: "For the moment you delete something you needed and had not saved into your project's history yet. It is the undo that survives closing the file.",
    how: "On by default. File → Local History lists every copy ADCode has kept of the file you are looking at, newest first, and tells you when there are none yet. Choose one and it opens read-only beside your working copy, so you can copy what you need back without overwriting anything.",
    group: "session",
    settingIds: ["adcode.session.localFileHistory"],
    related: ["adcode.git.fileTimeline", "adcode.session.crashRecovery"],
  },
  {
    id: "adcode.session.crashRecovery",
    title: "Crash recovery",
    plain: "If ADCode closes unexpectedly, your unsaved typing is still there when it opens again.",
    why: "Crashes and power cuts happen, and losing an hour to one is miserable.",
    how: "On by default, and there is usually nothing to do: reopen ADCode and it offers your unsaved work back. File → Recover Unsaved Files asks again at any time, and answers \"nothing to recover\" when every file is already saved.",
    group: "session",
    settingIds: ["adcode.session.crashRecovery"],
    related: ["adcode.session.autoSave", "adcode.session.workspaceRestore"],
  },
];
