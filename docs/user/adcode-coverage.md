# ADCode to ADCode Studio: what carried over

ADCode (the IDE) has about 160 documented features. ADCode Studio is a different app, built on
a chat-and-agent core, so most of them fall into one of four buckets. This page says which,
feature family by feature family, and does not claim more than was checked.

- **Ported**: the ADCode feature runs here, in this app's style and layout.
- **Built in**: Studio already does it, usually in a different shape.
- **Built new**: written for Studio because ADCode's version could not move across.
- **Replaced**: Studio has its own way to do the same job.
- **Not possible here**: the host does not allow it, with the reason.
- **Left out**: not here, with the reason.

## Earn and spend

| ADCode feature                             | Here     | Notes                                                                                                          |
| ------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------- |
| Sign in, keep what you earn                | Ported   | Settings, ADCode account.                                                                                      |
| Sponsored cards, frequency, on/off         | Ported   | First-party cards only.                                                                                        |
| Convert earnings to credits                | Ported   | Dialog in Settings.                                                                                            |
| Delete account, banned-account notice      | Ported   | Deletion was never run against the live service.                                                               |
| Partner ad networks, partner notifications | Left out | The owner's rule: only ADCode's own network.                                                                   |
| Withdraw earnings                          | Ported   | The Withdraw button opens the website's payouts, as in ADCode.                                                 |
| Pay per card (admin)                       | Left out | An admin tool on ADCode's own site, not an app feature.                                                        |
| Invite and earn                            | Ported   | Link, share, who joined, name toggle, claim box. Not run against a signed-in account; no clipboard auto-claim. |

## Models and accounts

| ADCode feature                       | Here             | Notes                                                                               |
| ------------------------------------ | ---------------- | ----------------------------------------------------------------------------------- |
| ADCode models, free models           | Ported           | Provider "adcode-models" through a loopback gateway, beside OpenCode's free models. |
| Several Claude Code / Codex sign-ins | Built in         | Multi-account instances; usage limits too.                                          |
| Credits, plans, buy tokens           | Ported (credits) | Plans and purchase live on the website.                                             |
| Free key, custom base URL            | Built in         | Provider settings.                                                                  |

## Agents

| ADCode feature                                    | Here     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chats, forks, side chats, background chats        | Built in | Threads, forks, snooze, queue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Run in parallel, Running now, isolated workspaces | Built in | Threads in separate worktrees.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Scheduled messages, keep going, auto-continue     | Built in | Scheduled tasks and workflows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Subagents, terminal team                          | Built in | Provider-level subagents.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| MCP server, tool bridge, MCP sign-in              | Built in | Studio's own MCP gateway and tools settings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Agent memory, memory editor                       | Ported   | Four `adcode_memory_*` tools; store at `<project>/.adcode/memory`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Browser the agent can drive                       | Built in | Built-in browser with agent access.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Usage across providers                            | Built in | Usage page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Goal                                              | Built in | Goal-style long-running tasks through workflows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Race mode, file claims, design taste, code mode   | Left out | Race mode and code mode are unmerged in ADCode itself; the rest is ADCode's agent runtime.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Team on GitHub                                    | Ported   | Settings, Team: join, leave, notes, refresh, over the repository's own `adcode-team` branch. Tested against real git with a local bare repository; not run against github.com. Agents get two tools, `adcode_team_status` (who is working on what, notes for you) and `adcode_team_note`; tested end to end with two clones. Sync code commits, rebases onto GitHub's branch and pushes; it never forces, names conflicting files, and leaves secrets out (tested against real git). Not ported: live updates through ADCode's relay, which is not deployed, the brief pushed to the agent automatically before every turn, and overlap warnings while an agent writes. |
| Phone link                                        | Left out | Studio has its own mobile app and device pairing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## Editor

Studio's editor is the host's lightweight code editor, not ADCode's Monaco build, so editor
features are added one at a time on top of language servers.

| ADCode feature                                                                                                                                          | Here              | Notes                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------- |
| Problems from the language server (lint diagnostics)                                                                                                    | Built new         | Problems bar under the editor.                                                                     |
| Inline error underlines (error lens)                                                                                                                    | Built new         | Squiggles with the server's message on hover.                                                      |
| Hover information                                                                                                                                       | Built new         | F1 at the cursor.                                                                                  |
| Go to definition                                                                                                                                        | Built new         | F12; opens a project file at the line, or names a path outside the project.                        |
| Completions                                                                                                                                             | Built new         | Ctrl or Cmd+Space; arrows and Enter to accept.                                                     |
| Format document                                                                                                                                         | Built new         | Shift+Alt+F, applied as editor edits.                                                              |
| Find references, organize imports                                                                                                                       | Built new         | Shift+F12 lists every use; Shift+Alt+O sorts and tidies imports.                                   |
| LSP client, custom servers                                                                                                                              | Built new         | One server per folder and language, found on PATH only.                                            |
| Minimap, folding, multi-cursor, sticky scroll, bracket colors, indent guides, ligatures, cursor blinking, spell check, comment tones, TODO highlighting | Not possible here | The host editor exposes no hooks for these. Line blame and file history cover the git need.        |
| Format on save, organize imports on save, file templates, path autocomplete                                                                             | Left out          | Not built yet.                                                                                     |
| Blame, file timeline                                                                                                                                    | Built new         | Shift+Alt+H: who last changed the cursor's line, and the file's recent commits.                    |
| Git gutter, merge conflicts, stage and commit UI                                                                                                        | Built in (partly) | Studio's source control and diff views cover staging, commit and branches; the gutter is not here. |
| Fuzzy file open, global search, command palette                                                                                                         | Built in          | Command palette and file search.                                                                   |
| Local file history, crash recovery, workspace restore                                                                                                   | Built in (partly) | Checkpoints per turn and thread restore; per-file history comes from git, not local snapshots.     |
| Debug adapter client, tree-sitter highlighting                                                                                                          | Left out          | Not built.                                                                                         |
| CSS structure tools (element to rules, unused selectors)                                                                                                | Left out          | Specific to ADCode's HTML/CSS tooling.                                                             |

## App, look and help

| ADCode feature                                               | Here      | Notes                                                                                      |
| ------------------------------------------------------------ | --------- | ------------------------------------------------------------------------------------------ |
| Themes, looks, fonts, zoom, density, motion                  | Built in  | Appearance settings; the OpenCode-neutral dark theme is the default.                       |
| Switches, tooltips, calmer motion                            | Built new | iOS-style switches; motion in `adcode-motion.css`.                                         |
| Feature library, help, universal search                      | Built new | Settings, Features page, generated from one table.                                         |
| Auto updates, what's new                                     | Built in  | Desktop updater, pointed at the ADCode site.                                               |
| Plugins, add-ons, studio, artifacts, mods, mascots, annotate | Replaced  | Studio has its own: skills, MCP tools and the settings pages. No ADCode community service. |
| Welcome tour, new project, project windows                   | Built in  | Welcome and project flows.                                                                 |

## Services that are still T3's

Studio is a fork, and a few things it talks to are services T3 runs. They are listed here
because replacing them needs hosted services of ADCode's own, which nobody has deployed.

- **Connect sign-in (Clerk) and the relay**, which carry sign-in to the optional Connect link
  and pairing across networks.
- **The model manifest** the provider picker reads.
- **The marketing and docs sites** in `apps/marketing` and `apps/docs`, which still use T3's
  domain and privacy policy text. They are not part of the app.

Everything on this page that is marked Ported or Built new works without any of them.

## Translations

All ten catalogs cover every string, including everything ADCode added. Strings that only
changed brand were carried over from their earlier translations; the rest were translated by
hand and checked for placeholders. They have not been read by native speakers.

This page is a guide to scope, not a promise: the Feature guide in Settings is the list of what
Studio adds, and it is the one that tests keep honest.
