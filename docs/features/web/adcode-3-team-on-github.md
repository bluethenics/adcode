---
slug: adcode-3-team-on-github
title: Work with teammates and their agents on GitHub
description: Set up Team in ADCode 3.1, invite collaborators through GitHub, spot overlapping edits, turn notes into drafts and sync the right branch.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-15
order: 8
related: multi-agent-worktrees-and-providers, built-in-editor-lsp-and-git-blame, adcode-3-phone-remote, adcode-3-power-and-background, adcode-3-1-benchmarks
---

# Work with teammates and their agents on GitHub

Use **Team on GitHub** in Labs to coordinate agents working in the same repository. For example, one person can update the search box while another writes tests. Team shows which files each agent is changing and warns you if their work overlaps.

## Before you join

Each person needs a local checkout with a GitHub remote, Git set up with their name and email, and permission to push to the repository. Check that you have the right project open in ADCode.

**Check who can read the repository.** Team stores the first line of each request, short task summaries, changed filenames and notes on the repository’s `adcode-team` branch. Anyone who can read the repository can see this activity, including notes addressed to one person. On a public repository that can include people outside your team. Keep secrets and private details out of shared material.

## Start a team or join one

1. Open **Settings → Labs**, turn on **Team on GitHub** and choose **Open Team**. You can return through **Team** in the sidebar.
2. In **Project**, choose the GitHub checkout you intend to share. Confirm the repository before you join.
3. Choose **Start team**. If a team already exists, choose **Join team**. If Git needs your name or the folder has no GitHub remote, fix that first and select **Check again**.
4. Under **Invite your teammates**, use **Invite on GitHub** to manage repository access. After a teammate has push access, choose **Copy instructions** and send them the steps. Copying the instructions alone does not grant access.
5. Ask your teammate to open their checkout and choose **Join team**. Refresh Team and check that you can both see each other.

## Avoid overlapping work

Look under **Team** before starting a task. **Working** shows a task in progress. **Here** and **Away** tell you when teammates were last active. **Activity** shows recent events, finished work and notes. Updates can take time to reach GitHub. If an agent stopped reporting, check with its owner before taking over.

When Team flags a file, compare the tasks. For the search example, ask one agent to work on the component and give the other the test file. The warning does not lock a file or reserve it. For work you run yourself, [separate Git worktrees](/docs/multi-agent-worktrees-and-providers) keep changes apart.

## Send a note or turn one into a draft

Type a short note, choose **Everyone** or a teammate and select **Post note**. If the selected teammate has left, choose a new recipient before posting. To act on a note, find it under **Activity** and choose **Open as draft**. Check the project and edit the request before you send it to your agent.

## Sync a branch deliberately

1. Review the changed files and run the project’s tests. Check for private files, credentials and edits you want to keep local. Sync can skip some filenames that look like secrets, but it cannot judge the contents of every file.
2. Under **Sync code**, choose **Sync branch**. Read the repository and branch in the confirmation. Choose **Cancel** if either is wrong.
3. Confirm **Sync branch** to commit your local changes, bring in updates from GitHub and push that branch. Check the result for files that were left out. If you switched branches while reviewing, refresh Team and check the new target before trying again.
4. If you changed the same lines as someone else, Sync stops and names the files. A local commit may already exist. Review both versions, combine the edits, rerun the tests and sync again.

For a repository that requires pull requests, sync a branch you are allowed to push and follow your team’s review process. Syncing your branch does not merge a pull request.

If you open a folder inside a larger repository, check the repository name before syncing. The [3.1 benchmarks](/docs/adcode-3-1-benchmarks) show how we checked that Team kept member records and settings when a project opened below the repository root.

## Stop sharing or leave

Choose **Leave** to leave the selected team. To pause sharing for all your teams on this computer, turn off **Settings → Labs → Team on GitHub**. Turning it back on resumes sharing for teams you still belong to. Earlier history remains in Git. Manage repository permissions separately on GitHub.
