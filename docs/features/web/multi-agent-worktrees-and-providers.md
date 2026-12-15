---
slug: multi-agent-worktrees-and-providers
title: Run coding agents in separate Git worktrees
description: Start two threads from the same base branch, choose a coding agent for each and review the changes separately before combining them in Git.
section: ADCode 3
published: 2026-12-15
order: 9
related: adcode-3-studio-guide, built-in-editor-lsp-and-git-blame, adcode-3-opencode-models, adcode-3-team-on-github
---

# Run coding agents in separate Git worktrees

A thread keeps its own conversation. Two threads in **Local checkout** can still change the same files. Choose **New worktree** when you want each agent to start with a separate copy of the tracked project files.

## Start two tasks

1. Open a folder that contains a Git repository. Commit any local edits that both tasks need. A worktree starts from a commit, so uncommitted changes in your original folder stay there.
2. Start a thread. Before sending the first message, choose **New worktree** below the composer and select a base branch. Check the repository selection if the project contains more than one repository.
3. Choose an available agent, such as Claude Code, Codex or OpenCode. The available models depend on your provider setup. You can also [add ADCode models to OpenCode](/docs/adcode-3-opencode-models).
4. Give the first thread a small task. For example, ask it to show an empty state when a search finds no results.
5. Start a second thread with **New worktree** from the same base. Ask this one to add a test for the empty state. Tell each agent which files you expect it to change.

Check the worktree setup output before running the project. Ignored configuration and dependencies may need setting up in the new folder. Two copies of a development server also need different ports.

## Review and combine the work

Read each thread's diff. Use the integrated terminal in that worktree to run the relevant tests. For the example above, the second thread's new test may fail until the first change is included.

Commit the changes you want on each branch. Merge them in order or open a pull request for each. If both tasks changed the same lines, review the conflict and test the combined result. Separate worktrees keep edits apart while agents work, but they cannot decide which final version you want.

Keep a worktree until you have saved everything you need from it. Check for uncommitted files before removing it. For shared repositories, [Team on GitHub](/docs/adcode-3-team-on-github) helps you see overlap with another person's work.
