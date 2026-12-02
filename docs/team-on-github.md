# Team on GitHub

Rebuilt 2 December 2026. Several people - and their AIs - work on one project, at the same time
or at different times, with the GitHub repository as the only shared thing and one small
ADCode relay room as an optional speed-up.

## The model

- **The team is the repository.** Whoever can push to it can join. Invites are GitHub's own
  collaborator page; ADCode stores no members, no invite codes and no team chats.
- **Status lives on one branch, `adcode-team`,** beside the code and never merged into it:

  ```
  adcode-team
  ├── README.md            what the branch is
  ├── team.json            when the team started, and the doorbell room's secret
  └── people/<id>.json     one line of JSON per person, written only by that person
  ```

  A person's file says whether their AI is working, on what (the first line of their request),
  which files it is changing, their branch, and their last 40 log entries (joined, finished,
  stopped, note, pushed). The id is their name as a slug plus an FNV tag of their commit email.
- **Writes never touch the checkout.** `teamStore.ts` builds the commit with plumbing
  (`hash-object`, `mktree`, `commit-tree`) on top of the freshly fetched branch and pushes
  `commit:refs/heads/adcode-team`. Each person writes only their own file, so a refused push
  (a teammate saved first) is simply redone on top. After 300 commits the next save folds the
  branch to one commit, pushed with `--force-with-lease`, so clones stay small.
- **Code moves the normal way.** `teamCode.ts`: Sync commits the copy's changes (secret-looking
  files excluded by pathspec), rebases onto GitHub's copy of the branch, and pushes. Never
  forced; a conflict undoes the rebase and names the files, and Team offers to have the AI
  combine them. With *Keep in step* (setting `adcode.team.keepInStep`, on by default) this runs
  after every AI turn that changed files, and a clean copy is brought up to date before a turn.

## How the agents work together

`team/teamService.ts` hooks each chat turn (`ai.ts` `sendMessage`):

1. **Before:** refresh from GitHub (only for a copy that has seen a team branch - other
   projects pay one local `for-each-ref`), catch up, and save "working on X".
2. **Every message:** `teamBrief` goes into the turn context - who is working on what and which
   files, notes to this person or everyone, what teammates finished lately. Teammates' words are
   quoted and labelled as information, not instructions. A team of one costs nothing.
3. **Every write:** `withTeam` (`team/teamTool.ts`) stops the agent once before a file a
   teammate's agent is changing (the same edit again goes through - the person may have asked
   for it) and reports written files, saved at most every 15 s.
4. **The `adcode_team` tool** (deferred; offered only to members): `status` and `note`.
5. **After:** the finished summary and files go to the feed; Keep in step pushes the work.

## On the web version

Added 2 December 2026. The web version runs the same service in the tab's worker; only the git
work is swapped (`main/team/teamBackend.ts` is the seam, `browserHost/teamHost.ts` replaces
`main/team/teamHost.ts` in `vite.browserHost.config.ts`).

- **Who you are** is your GitHub login (`login@users.noreply.github.com` makes the id).
- **The team branch** is read with the cloud Worker's `/github/tree` and `/github/file`, and
  written with `/github/commit` (apps/cloud `githubWorkspace.ts`): one commit per save, a
  fast-forward of the head the tab read or a new branch with no history; a moved branch is
  `base-moved` and the save goes again on top. The web never folds the branch; a desktop
  member's save does.
- **The code** is a web project (a GitHub commit copied into the tab, with its base beside it).
  Catching up re-downloads the files teammates changed when nothing is unshared. Sync merges
  teammates' changes file by file (`browserHost/merge3.ts`) and commits straight onto the
  branch. Same lines changed on both sides: both versions go into the file between conflict
  markers, `conflict.marked` tells the page, and nothing is pushed until the markers are gone.
  Secret-looking files and `.github/workflows` (which the Worker refuses) are left out and named.
- **No doorbell** on the web yet: the page reads GitHub while it is open, and before each turn.

**Deploy:** the `/github/commit` route needs the cloud Worker deployed before the web page.

## The ADCode server's part

`apps/collab-relay/src/teamBell.ts`: a Durable Object room per team, named by sha256 of the
secret in `team.json` (so only readers of the repository can find it). It rings "someone
saved" to the other members and says who is connected. It stores nothing. Without it (signed
out, offline, or not deployed yet) Team polls GitHub every 20 s while the page is open and
before each turn.

**Deploy:** the relay needs `wrangler deploy` for the `TEAM_BELLS` binding and migration `v5`.
Until then the desktop client gets a 404, waits 30 minutes between tries, and polls instead.

## What it replaced

The server-held team chats (Solo / Team switch, `sharedWorkspacePanel.ts`, `team.open/sync`
IPC, `/projects/*/messages` from the desktop) are gone from the app. Chats that mirrored a team
chat stay on disk and now show as ordinary chats. The relay's `/projects` routes are untouched
(live sessions still use shared projects), so retiring them is a separate decision.

## Where things are

| | |
|---|---|
| Rules (pure) | `packages/collab/src/teamOnGitHub.ts` |
| Branch I/O | `apps/desktop/src/main/team/teamStore.ts` |
| Code sync | `apps/desktop/src/main/team/teamCode.ts` |
| Service, hooks | `apps/desktop/src/main/team/teamService.ts`, `teamIpc.ts`, `teamTool.ts`, `teamBell.ts` |
| Page | `apps/desktop/src/renderer/team/teamPage.ts`, `teamPageModel.ts`, `styles/team.css` |
| Relay room | `apps/collab-relay/src/teamBell.ts` |
| Web | `apps/desktop/src/browserHost/teamGitHub.ts`, `teamHost.ts`, `merge3.ts`; cloud `/github/commit` |
| Tests | `teamStore`, `teamCode`, `teamService` (real git, two clones), `teamTool`, `teamPageModel`, `teamGitHub` (Chromium fixture `fixtures/teamPage.cjs`), `teamWeb` (two tabs against a fake GitHub), `collab/teamOnGitHub`, `collab-relay/teamBell`, cloud `githubWorkspace`, `smoke:web` |
