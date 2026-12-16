# Moving from ADCode 2.9 to ADCode Studio 3.1

Start with a chat and describe what you want to build. The tables below show how to find familiar features and which 2.9 tools have changed. **Ported** and **Built in** mean you can use the feature in Studio. **Built new** and **Replaced** describe a new workflow. **Left out** and **Not possible here** mark features that remain unavailable.

## Earn and spend

| ADCode feature                        | Here     | Notes                                                                                                                                                                            |
| ------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in, keep what you earn           | Ported   | Settings, ADCode account. A 2.9 install's account comes across on first start (below).                                                                                           |
| Sponsored cards and frequency         | Ported   | **Settings → ADCode account → Sponsored cards in chat**. Choose Off to stop cards. Disable project matching for general cards. Project categories come from local setup markers. |
| Convert earnings to credits           | Ported   | Dialog in Settings.                                                                                                                                                              |
| Delete account, banned-account notice | Ported   | Deletion was never run against the live service.                                                                                                                                 |
| Partner ad networks and notifications | Left out | Direct ADCode campaigns only. Admin notices and update alerts work separately.                                                                                                   |
| Withdraw earnings                     | Ported   | The Withdraw button opens the website's payouts, as in ADCode.                                                                                                                   |
| Pay per card (admin)                  | Left out | An admin tool on ADCode's own site, not an app feature.                                                                                                                          |
| Invite and earn                       | Ported   | Link, share, who joined, name toggle, claim box. Not run against a signed-in account; no clipboard auto-claim.                                                                   |

## Models and accounts

| ADCode feature                       | Here             | Notes                                                                                                        |
| ------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------ |
| ADCode models, free models           | Ported           | The [OpenCode setup](./providers-opencode.md) uses an existing command or offers to download a private copy. |
| Several Claude Code / Codex sign-ins | Built in         | Multi-account instances; usage limits too.                                                                   |
| Credits, plans, buy tokens           | Ported (credits) | Plans and purchase live on the website.                                                                      |
| Free key, custom base URL            | Built in         | Provider settings.                                                                                           |

## Agents

| ADCode feature                                    | Here     | Notes                                                                                                                                                                                            |
| ------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Chats, forks, side chats, background chats        | Built in | Threads, forks, snooze, queue.                                                                                                                                                                   |
| Run in parallel, Running now, isolated workspaces | Built in | Threads in separate worktrees.                                                                                                                                                                   |
| Scheduled messages, keep going, auto-continue     | Built in | Scheduled tasks and workflows.                                                                                                                                                                   |
| Subagents, terminal team                          | Built in | Provider-level subagents.                                                                                                                                                                        |
| MCP server, tool bridge, MCP sign-in              | Built in | Studio's own MCP gateway and tools settings.                                                                                                                                                     |
| Agent memory, memory editor                       | Ported   | Four `adcode_memory_*` tools; store at `<project>/.adcode/memory`.                                                                                                                               |
| Browser the agent can drive                       | Built in | Built-in browser with agent access.                                                                                                                                                              |
| Usage across providers                            | Built in | Usage page.                                                                                                                                                                                      |
| Goals and token budgets                           | Built in | Use [goal commands](./composer.md#goals) on supported providers. Codex accepts a per-goal token budget.                                                                                          |
| Export chat                                       | Ported   | Open the thread menu and save the conversation as Markdown or 2.9-compatible JSON. Attachments and tool output stay out of the file.                                                             |
| Race mode                                         | Replaced | In a new Git thread, choose one model and Shift-click another. Each gets a separate thread and worktree. Review each result yourself.                                                            |
| File claims                                       | Replaced | Chat can warn when another thread is active in the same folder. Use separate worktrees to keep edits apart. Files are not locked.                                                                |
| Design guidance and batch checks                  | Replaced | Choose **Prompt library → Templates** to review a reusable request. This does not enable a hidden design rule or install the classic script runner.                                              |
| Carry on after an unfinished reply                | Replaced | **Add follow-up** can appear after an English reply ends with an announced next step. Review the draft and send it yourself.                                                                     |
| Terminal assistants                               | Replaced | **Review brief** prepares an editable summary for recognized process names. Copy it only when you want to share it. Control these suggestions under **Settings → Chat → Agent activity hints**.  |
| Team on GitHub                                    | Ported   | Open Team to see activity, changed files and notes on the repository's `adcode-team` branch. Review local changes before syncing. Anyone with read access to the repository can see those notes. |
| Live rooms                                        | Replaced | **Prompt library → Projects** supports a shared plan, chat and reviewed context. These rooms share snapshots. Live file editing stays in 2.9.                                                    |
| Phone link                                        | Replaced | Open **Settings → Sharing & access → Pair phone (QR)**. Connect both devices to the same Wi-Fi and scan the code to use ADCode Remote in a browser.                                              |

## Files and previews

Use a file preview to inspect an agent’s changes or make a small correction. Language features depend on the language servers installed in that environment. The full 2.9 IDE is outside this release.

| ADCode feature                                                                                                                            | Here              | Notes                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problems from the language server (lint diagnostics)                                                                                      | Built new         | Problems bar under the editor.                                                                                                                           |
| Inline error underlines (error lens)                                                                                                      | Built new         | Squiggles with the server's message on hover.                                                                                                            |
| Hover information                                                                                                                         | Built new         | F1 at the cursor.                                                                                                                                        |
| Go to definition                                                                                                                          | Built new         | F12; opens a project file at the line, or names a path outside the project.                                                                              |
| Completions                                                                                                                               | Built new         | Ctrl or Cmd+Space; arrows and Enter to accept.                                                                                                           |
| Format document                                                                                                                           | Built new         | Shift+Alt+F, applied as editor edits.                                                                                                                    |
| Find references, organize imports                                                                                                         | Built new         | Shift+F12 lists every use; Shift+Alt+O sorts and tidies imports.                                                                                         |
| LSP client, custom servers                                                                                                                | Built new         | One server per folder and language, found on PATH only.                                                                                                  |
| Multi-cursor editing and column selection                                                                                                 | Built in          | Press Ctrl+D (Cmd+D on Mac) to select the current word, then repeat for more matches. Type to replace them together. Alt-drag selects a column.          |
| Minimap, folding, sticky scroll, bracket colors, indent guides, ligatures, cursor blinking, spell check, comment tones, TODO highlighting | Left out          | These classic editor options are unavailable in the built-in file editor.                                                                                |
| Format on save, organize imports on save                                                                                                  | Built new         | Turn either on in Settings → General → File editor. The language server handles imports before formatting and can remove unused imports. Both start off. |
| File templates, path autocomplete                                                                                                         | Ported            | Ctrl or Cmd+Space offers a template in an empty file or a project path after ./ or ../ in quotes. Pick one to insert. Undo with Ctrl or Cmd+Z.           |
| Blame, file timeline                                                                                                                      | Built new         | Shift+Alt+H: who last changed the cursor's line, and the file's recent commits.                                                                          |
| Git gutter, merge conflicts, stage and commit UI                                                                                          | Built in (partly) | Studio's source control and diff views cover staging, commit and branches; the gutter is not here.                                                       |
| Fuzzy file open, global search, command palette                                                                                           | Built in          | Command palette and file search.                                                                                                                         |
| Local file history, crash recovery, workspace restore                                                                                     | Built in (partly) | Checkpoints per turn and thread restore; per-file history comes from git, not local snapshots.                                                           |
| Debug adapter client, tree-sitter highlighting                                                                                            | Left out          | Not built.                                                                                                                                               |
| CSS structure tools (element to rules, unused selectors)                                                                                  | Left out          | Specific to ADCode's HTML/CSS tooling.                                                                                                                   |

## App, look and help

| ADCode feature                                | Here      | Notes                                                                                                                                                                         |
| --------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Themes, fonts, zoom, density and motion       | Built in  | **Settings → Appearance → Compact chat** reduces spacing between messages. You can still change the font size and chat width separately.                                      |
| Switches, tooltips, calmer motion             | Built new | iOS-style switches; motion in `adcode-motion.css`.                                                                                                                            |
| Feature library, help, universal search       | Built new | Settings, Features page, generated from one table.                                                                                                                            |
| Automatic updates                             | Built in  | Direct installs use [ADCode releases](https://github.com/bluethenics/adcode/releases). Microsoft Store copies use the Store. See [Updating ADCode](./updating.md).            |
| Admin notices and release cards               | Ported    | Close a card to dismiss it on this computer. On first use, urgent notices can appear before other news.                                                                       |
| Reports and status alerts                     | Ported    | **Settings → ADCode account** lets you send feedback, check model status and subscribe to outage alerts.                                                                      |
| Buck and agent mascots                        | Ported    | Buck appears in the sidebar and agent indicators. Reduced motion is respected.                                                                                                |
| Plugins and add-ons                           | Replaced  | **Prompt library → Plugins** on desktop previews and installs supported text prompts. Pin a shortcut or remix a prompt. Scripts, hooks and servers in a plugin stay disabled. |
| Creator profile, projects and studio          | Replaced  | Save prompts privately or publish them after review. Manage your published plugins, projects and suggestions under **Profile**. Existing copies survive withdrawal.           |
| Mods and annotation                           | Left out  | Customize the appearance and use chat feedback. Classic executable mods and annotation overlays are unavailable.                                                              |
| Welcome tour, new project and project windows | Built in  | Start from the welcome screen or the project menu.                                                                                                                            |

## Coming from ADCode 2.9

ADCode 2.9 kept its data in its own folder: `%APPDATA%\@adcode\desktop` on Windows,
`~/Library/Application Support/@adcode/desktop` on macOS and `~/.config/@adcode/desktop` on Linux
(a folder named `ADCode` in the same place is also read). The first time Studio starts on a
computer that still has that folder, it brings over, once:

- **Your account and earnings.** Studio uses the sign-in 2.9 had, linked or anonymous, so
  earnings stay where they were. If Studio already has an account that is signed in or has
  earned something, that account stays. If you signed in to 2.9, sign in with that account
  here to see its earnings; what an install earned without signing in stays with that install.
- **Sponsored card views that had not synced yet.** They go out with the next sync.
- **Sponsored messages on or off, and their frequency**, unless Studio already has its own.
- **Help improve ADCode, if you had it off.** It starts off here too, and so does **Share
  anonymous usage stats** (Settings, About).
- **Update preferences.** If you turned off update checks or release highlights, they stay off.
  You can change each choice in **Settings → About**.

The 2.9 folder is only read. A card at the bottom left tells you what came over automatically.
Closing it keeps the imported data.

To bring over project folders and their saved chats, open **Settings → Projects → Import projects and their threads** in the installed desktop app. Select the folders marked **ADCode 2.9**. [See what the importer copies](./thread-migration.md). Provider API keys and editor settings stay in the original profile.

## Services that were T3's

Studio is a fork, and a few things it used to talk to were services T3 runs.

- **The model list** now ships inside each build. Nothing is fetched from T3's repository, so
  new models arrive with a Studio release.
- **Connect sign-in (Clerk) and the relay** are off in a source build: `.env.example` no longer
  carries T3's keys or relay address. To turn Connect on you run your own Clerk instance and
  relay and fill in your own values. Until then, relay live updates for Team are unavailable.
- **Still pointing at T3, listed so nobody is surprised:** the `adcode-studio triage` playbook
  and its issue links, the remote-server release page, the troubleshooting link in the app, the
  mobile apps' built-in Connect values, and the sites in `apps/marketing` and `apps/docs`
  (their domain and privacy policy text). Each needs a repository or domain of your own to
  point at. None of them sends anything unless you use that feature.

Everything on this page marked Ported or Built new works without any of them.

## Translations

All ten catalogs cover every string, including everything ADCode added. Strings that only
changed brand were carried over from their earlier translations; the rest were translated by
hand and checked for placeholders. They have not been read by native speakers.

This page is a guide to scope, not a promise: the Feature guide in Settings is the list of what
Studio adds, and it is the one that tests keep honest.
