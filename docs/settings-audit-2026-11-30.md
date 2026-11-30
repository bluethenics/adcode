# Settings audit - 30 Nov 2026

What ADCode can do, compared with what Settings lets people change. Sources read:
`packages/settings/src/index.ts` (the schema, 77 rows), `apps/desktop/src/renderer/settings/`
(the screen), `apps/desktop/src/main/settingsStore.ts`, `keybindingsStore.ts`, `agentRules.ts`
(`.adcode/settings.json`), `renderer/editor/editorOptions.ts` + `editorHost.ts`,
`renderer/main.ts` (auto-save), `main/ai.ts` + `main/chatRuns.ts` (keep going, stalled turns),
`main/backgroundWork.ts` (finished notifications), `@adcode/help` (entries + feature catalogue).

Ranked by how many people would use it. **Built** = shipped on branch
`claude/settings-more-9fc06b`; **Next** = recommended, not built in this change.

## Findings that are bugs, not gaps

- **Keep going said "up to five times"; the code allows 20.** `KEEP_GOING_LIMIT = 20` in
  `main/chatRuns.ts`, while the row's description promised five. The row now has a
  limit of its own (below) and the description says what the code does. **Built.**
- **Settings search only matched a row's own label, id and description.** Searching "tabs",
  "telemetry", "hooks" or a feature's name found nothing even when the help entry and the
  feature catalogue had exactly those words. **Built** (search, below).
- **Several rows are a paragraph long** (Full access mode is 900 characters). Nothing was
  short on those rows - the summary *was* the manual. **Built** (one-line summary + More).

## Ranked list

| # | What | Today | Who uses it | Status |
|---|------|-------|-------------|--------|
| 1 | **Search by keyword and by feature** | label/description only | everyone who opens Settings | **Built** |
| 2 | **Word wrap** as a lasting choice | `View > Toggle Word Wrap` only, forgotten on restart and undone by any settings change | most people writing prose, Markdown, long lines | **Built** `adcode.editing.wordWrap` |
| 3 | **Tab size** for new and un-indented files | Monaco default 4, no way to change | everyone on a 2-space codebase | **Built** `adcode.editing.tabSize` |
| 4 | **Line numbers**: on, relative, off | always on | Vim users (relative), writers (off) | **Built** `adcode.editing.lineNumbers` |
| 5 | **Keyboard shortcuts door in Settings** | the editor exists (Help > Keyboard Shortcuts) but Settings never mentions it | everyone who looks for "keybindings" in Settings | **Built** (Shortcuts row in Editing, found by search) |
| 6 | **Reset this section** | only "Reset all settings" | anyone who experimented in one section | **Built** |
| 7 | **Export / import settings** | copy `settings.json` out of userData by hand | people with two machines, reinstalls, teams sharing a setup | **Built** |
| 8 | **Short explanation on every row** | long descriptions shown in full | everyone | **Built** |
| 9 | **Chat finished notification** switch | always on when every window is in the background | people who find system notifications noisy | **Built** `adcode.ai.finishedNotice` |
| 10 | **Carry on stalled turns** switch | always on (`STALL_NUDGES = 2`, no row) | people who want the agent to stop exactly where it stopped | **Built** `adcode.ai.carryOnStalled` |
| 11 | **Keep going limit** | hard-coded 20 | people watching spend | **Built** `adcode.ai.keepGoingLimit` |
| 12 | **Auto-save delay** | hard-coded 1.2 s (`AUTO_SAVE_MS`) | auto-save users; slow dev servers that rebuild on every save | **Built** `adcode.session.autoSaveDelay` |
| 13 | **Font ligatures** | always on | people who dislike `=>` drawn as one glyph | **Built** `adcode.editing.fontLigatures` |
| 14 | **Cursor blinking** | Monaco default blink | people sensitive to motion; screen recordings | **Built** `adcode.editing.cursorBlinking` |
| 15 | **Agent rules and hooks** (`.adcode/settings.json`, `~/.adcode/settings.json`) | palette commands only | anyone wiring lint-after-edit or blocking `git push` | **Built** (two rows in AI open the files; found by "hooks", "permissions") |
| 16 | **Per-project overrides** of workbench settings | none; `.adcode/settings.json` holds only agent rules | teams with a house style (tab size, format on save) | **Next** - see design note |
| 17 | **Notifications & sounds section** | four rows scattered across AI and Updates | everyone tuning interruptions | **Next** - regroup `doneSound`, `collab.chatNotify`, `finishedNotice`, `updates.announce` |
| 18 | **Model per task** (plan vs code vs title/summary) | Task agents + Agent flows do this, but not as a Settings default | power users | **Next** - belongs with Agent flows (owned by another session today) |
| 19 | **Editor font family** | fixed stack in `editorHost.ts` and `terminalHost.ts` | font enthusiasts | **Next** - Monaco measures the font on a canvas; needs a "font not installed" check |
| 20 | **Terminal**: shell, cursor style, scrollback | fixed in `terminalHost.ts` | terminal-heavy users | **Next** |
| 21 | **Preview defaults** (open preview on run, which browser tab) | one preview per project, no choices | web developers | **Next** - touches the preview work just landed |
| 22 | **Privacy: clear chat history / local caches** | no single place | privacy-minded users | **Next** - overlaps delete-account session |
| 23 | **Full access default** | session-only by design | - | **Not recommended.** Full access resets on launch on purpose (`settingsStore.ts`); a "default on" would undo that guard. |

Areas owned by other sessions on 29-30 Nov and deliberately left alone: delete account,
plugins, sidebar grouping, agent flow, ad networks, code mode.

## What was built

- **Schema** (`packages/settings`): 9 new rows, each with a description; `exportSettings`,
  `parseSettingsImport` and `settingsSummary`. Import never accepts Full access, drops
  unknown keys and invalid values, and reports what it skipped.
- **Store** (`main/settingsStore.ts`): `resetMany(ids)` and `importValues(raw)`, both one
  atomic write. IPC `settings:resetMany`, `settings:export`, `settings:import` (the last two
  use the system save/open dialogs).
- **Settings screen**: search through help entries and feature-catalogue keywords; each
  row shows one short line with More for the rest; "Reset this section" in every section;
  Export and Import in the footer; Keyboard shortcuts and Agent rules rows that open the
  real editors.
- **Effects**: editor options (`editorOptions.ts`), auto-save delay (`main.ts`), keep-going
  limit and stalled-turn nudges (`main/ai.ts` through `chatRuns.ts`), finished notification
  (`main/backgroundWork.ts`). Each has a test.

## Design note: per-project overrides (Next)

`.adcode/settings.json` is already the project file people commit, but today it holds
only agent rules and hooks (`parseAgentSettings`). The smallest honest version:

1. Add an `"editor"` object to that file, accepting only a short allow-list of ids that
   are safe for a repository to set (`tabSize`, `formatOnSave`, `organizeImportsOnSave`,
   `wordWrap`, `trailingWhitespace`). Never AI, privacy, ads or anything that runs a command.
2. The renderer merges `project ?? user ?? default` for those ids when a folder opens.
3. Settings shows a "This project sets this" badge on overridden rows with a button to
   open the file, so a value that will not change when clicked explains itself.

Not built now: it changes how every reader of `settingsValues` gets a value, and the
agent-rules parser would need to stop reporting the new key as a problem.
