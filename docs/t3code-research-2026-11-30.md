# T3 Code research: what to take, what we already beat, what to build next

30 November 2026. Source studied: `pingdotgg/t3code` at commit `0fbd3262` (29 Nov 2026), its
`docs/user` and `docs/internals` guides and the `apps/web` client. Compared against ADCode at
`90fec961` (branch `fix/cli-agent-images`).

## Licence check

- **T3 Code is MIT** (`LICENSE`: "Copyright (c) 2026 T3 Tools Inc."). MIT lets us copy code if
  the copyright and permission notice ship with it.
- **Trademarks are not covered.** T3's README and `TRADEMARK.md` say the MIT grant covers only
  the source code, not the T3 Code name, wordmark, logos or icons. Anything that uses their name
  must say clearly that it is unofficial. ADCode's existing `NOTICE` already says "ADCode is not
  affiliated with or endorsed by T3 Tools, Inc.", and it already credits two earlier ports
  (`cliUsageModel.ts` and parts of `codexAppServer.ts`). `THIRD-PARTY-NOTICES.txt` carries
  the MIT text.
- **This change copies no T3 Code code.** Everything built here re-implements an idea in
  ADCode's own style, so it needs no new licence text. `NOTICE` gets one sentence naming the
  ideas, so the credit is on record.

## How T3 Code is built (and the performance tricks worth knowing)

- **A server and thin clients.** A local server (`apps/server`, Effect-TS) owns the provider
  processes, terminals, git, checkpoints and durable state. The desktop, web and phone apps
  are all clients of that one server, so "start at your desk, approve from your phone" comes
  free. ADCode's Electron main process plays the server's part for one window, and Phone Link
  adds a relay on top.
- **Providers sit behind an adapter**, one package for each agent (`provider-claude`, Codex app-server,
  Cursor, OpenCode, Grok, Kiro, Pi, any ACP agent). ADCode has the same shape in
  `packages/ai/src/cliAgents.ts` + `acp.ts`, with a smaller list of agents.
- **Wire budgets enforced in CI.** Thread snapshots never carry raw tool bodies (command
  output, file-change bodies). Those are fetched only when needed. Live command output skips the
  event store and streams only while a command row is expanded. Cold opens and history pages
  are bounded by bytes and rows. A CI test (`transferBudgetV2`) fails when a payload grows.
- **A benchmark for each surface** (server, web, mobile, cold start). Each one has an `ab` mode
  that runs the two checkouts in turn on the same machine, so drift from other load hits both
  sides equally.
- **React-side memory discipline.** In long-lived components, handlers are plain functions,
  wrapped only where they leave the component, so old renders are not kept alive by closures.
  A test compiles every file with React Compiler and fails if any file is skipped.
- **"A dropped frame is a bug."** They measure, then fix.

ADCode already applies the same thinking in places: `transcriptWindow.ts` keeps about 500
messages drawn (a day of bubbles took 1.2 GB), `fullConversation.ts` shows the rest as a single
text node, and only `transform`/`opacity` animate. What ADCode lacks is **the CI gate**:
nothing fails when an IPC payload or a renderer path gets slower.

## Where T3 Code is better

| Area | T3 Code | ADCode today |
| --- | --- | --- |
| Worktree for each thread | Any thread can get its own worktree and branch; there are cleanup rules (merged PR, inactive days, keep anything with local changes) and a project setup script | Worktrees only for an isolated task and AI Team roles; ordinary chats edit the open folder |
| Diff review | A Diff pane with sources (this turn, uncommitted, the branch against its base, each commit), find in diff, split or unified view, and **select lines to leave review comments that become composer chips** | Per-turn edit summary with Undo, a review mode that shows each change; no line comments that go back to the agent |
| Same prompt, several models | Shift-click models to fan a prompt out: one thread and one worktree per model | One model for each chat (AI Team splits *roles*, not a race between models) |
| Follow-ups while a turn runs | Queue **or** steer (inject into the running turn), with an opposite-action key and a "send oldest queued" key | Queue plus a Send now button; **Ctrl+Enter / Ctrl+Shift+Enter added in this change** |
| Permission modes | Four: Supervised, Auto-accept edits, Auto (provider review), Full access; each can be set per thread with a key | Review every change / Apply automatically, plus a separate Full access switch |
| Thread lifecycle | Pin, Settle, Snooze, Archive, a Working section, drag to settle a range, 5-second **Undo** toasts | Pin, sort, delete behind a "cannot be undone" dialog |
| Prompt links | `…/new?prompt=…&repo=…&model=…` opens a *draft* (never sends) and strips invisible characters | No deep links |
| Hidden characters | Strips zero-width and tag characters from prompt links and warns | **Added in this change, applied to every paste and send** |
| Find | `mod+f` searches the whole thread; `mod+f` inside a diff | Search inside "Read the whole conversation" only; **Ctrl+F from the chat added in this change** |
| Keyboard | A keybindings file with `when` clauses, a command palette with `>` for actions, model/effort/permission pickers each on a key | Command palette and Ctrl+1–9 favourite models; no user keybindings for chat actions |
| Remote | A headless server (`t3 up`), LAN/Tailscale/T3 Connect, native phone apps | Phone Link (relay + `/phone` web page), cloud web version |
| Activity density | Show all, Hide successful, Hide all, Zen (final reply only); screen-reader announcement levels | One trace density (collapsed to one line) |
| Workflows | Durable TypeScript workflows with checkpoints, human approvals, webhooks | `/goal`, schedules, AI Team, Agent Flow |
| Self-triage | "Triage an issue" opens a thread with the playbook and logs attached | Report a problem form with the debug log |

## Where ADCode is already better

- **It is a whole IDE.** It has an editor, LSP, search, git, a terminal and previews. T3 Code is a
  control plane that sits next to your editor.
- **It works without a subscription.** Free models, included credits, ad-funded AI, and API keys
  for any provider including local models. T3 has no local models and needs an agent you
  already pay for.
- **Undo for every turn, with checkpoints.** Automatic mode puts each turn's edits on screen with
  one Undo that refuses to overwrite your own later changes.
- **The composer does more.** Drafts kept per chat, Stash, big pastes that become attachments,
  side chats (`/btw`), `/goal` that keeps going until done, a context meter with
  auto-compaction, and attachments read in place (PDF, Office).
- **More ways to make agents work together.** AI Team (roles in their own worktrees), task
  agents on a cheaper model, Agent Flow drawn on a canvas, and subagents.
- **Move in.** It imports conversations and accounts from Claude Code, Codex and OpenCode.
- **Usage you can see.** Usage for each chat and model, CLI usage (whose parser was ported from T3), and the cost
  of each turn.

## Ranked improvements

The effort figures are for one engineer who knows ADCode. "Owner" marks an area another
session was working on at the time of writing.

| # | Improvement | Impact | Effort | Status |
| - | --- | --- | --- | --- |
| 1 | **Hidden-character guard on every paste and send**: take out tag characters, stacked variation selectors, stray zero-width characters and direction overrides; quote what they spelled | High (security) | S, 0.5 day | **Built** |
| 2 | **Ctrl+Enter = stop and send now; Ctrl+Shift+Enter = send the oldest queued message** | High (daily flow) | S, 0.5 day | **Built** |
| 3 | **Ctrl+F in the chat finds in the whole conversation**, with the selection pre-filled and Shift+Enter for the previous match | Medium | S, 0.5 day | **Built** |
| 4 | **Line comments in a diff become composer chips**: select lines in a turn's diff, write a note, and send all notes in one message | High | M, 2–3 days | Next: reuses `addContext` |
| 5 | **Steer**: inject a message into a running Claude Code / Codex turn instead of stopping it (Codex app-server and Claude's stream-json input both allow it) | High | M, 2–3 days | Needs a capability flag for each CLI in `cliAgents.ts` |
| 6 | **Undo toast instead of "cannot be undone"** for deleting or archiving a chat (soft delete for 5 s, then commit) | Medium | S–M, 1 day | Touches History/sidebar (sidebar-projects owned it) |
| 7 | **Prompt links** `adcode://new?prompt=…&model=…` that open a draft, never send, and reuse the hidden-character guard | Medium (sharing, PR comments) | M, 2 days | Needs protocol registration in main and the installer |
| 8 | **Same prompt, several models**: fan out to N chats, each in its own worktree, then compare the diffs | High for power users | L, 1 week | Builds on AI Team's worktree code |
| 9 | **A worktree for any chat**, with cleanup rules (merged, inactive, keep local changes) | High | L, 1 week | Overlaps code mode |
| 10 | **Activity density levels** (all / hide successful / final reply only) | Medium | S–M, 1 day | Overlaps agent cards (agent-flow-ui) |
| 11 | **A permission mode for each chat on a key** (Supervised / Auto-accept edits / Full access) | Medium | M, 2 days | Settings area (settings-more) |
| 12 | **Payload and frame budgets in CI**: fail a test when an IPC snapshot or a cold open grows past a bound | Medium (protects speed) | M, 2–3 days | Pick one path first: chat session open |
| 13 | **"Triage an issue"**: opens a chat with the debug log and a triage playbook, asks before posting | Low–medium | S–M, 1 day | — |
| 14 | **User keybindings for chat actions** with `when` clauses | Low–medium | M | — |

### Why these three first

They are small, they are in the composer (an area no other session owned), and each fixes
something people hit every day. The guard closes a real attack on an agent that can run
commands. The keys turn "queue or interrupt" from a mouse trip into one key. Find makes a long
conversation usable. Items 4 and 5 are the best next picks: both are high impact and build
straight on code that exists.

## What was built

1. **Hidden characters** — `apps/desktop/src/renderer/ai/hiddenText.ts` (tests:
   `apps/desktop/test/hiddenText.test.ts`). It runs on paste, including big pastes that
   become attachments, and again at send, which catches typed and dropped text and drafts set by
   buttons or the phone. It keeps emoji ZWJ sequences, subdivision flags, keycaps, skin tones,
   ZWNJ/ZWJ in Persian and Indic scripts, CJK ideographic variation selectors, and direction
   controls in right-to-left text. It decodes tag text and variation-selector bytes so the
   notice can quote them. Text with none of these characters returns at once, before any
   work is done. The command `ai.checkHiddenText` (AI: Check the Clipboard for Hidden
   Characters, in `hiddenTextCheck.ts`) runs the same check on copied text headed somewhere
   else, and offers to copy back a clean version.
   Not covered yet: text files attached from disk and files the agent reads itself. The
   latter is a broader prompt-injection question.
2. **Composer keys** — `apps/desktop/src/renderer/ai/composerKeys.ts` (tests:
   `apps/desktop/test/composerKeys.test.ts`). The stop button's tooltip and the first queued
   row name the keys.
3. **Find in the chat** — Ctrl+F on the chat card, or the command `ai.findInChat`
   (AI: Find in This Conversation), opens `fullConversation.ts` with the selection
   pre-filled. Shift+Enter goes back (`previousMatch`, tested in `fullConversation.test.ts`).

Help entries `ai.hiddenText` and `ai.chatKeys`, rows for both in the feature catalogue, web guides `ai-hidden-text`
and `ai-chat-keys`, and the regenerated seed are part of the change.
