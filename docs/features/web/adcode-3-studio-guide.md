---
slug: adcode-3-studio-guide
title: A visual tour of ADCode 3.1
description: Choose an ADCode download, open a project, connect a coding agent, run a task in a Git worktree and review the changes before merging.
section: Start here
published: 2026-12-15
order: 1
related: whats-new-3-1, multi-agent-worktrees-and-providers, adcode-3-opencode-models, built-in-editor-lsp-and-git-blame, adcode-3-team-on-github, shared-project-memory
---

# A visual tour of ADCode 3.1

Try the [interactive demo](/#product) before you install anything. Pick an agent with the keys, run its example, then choose **Apply change** or **Undo** to see how the chart responds. The demo uses sample data and never connects to a provider.

## Pick a starting point

- For Windows 10 or 11, get ADCode from the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX). The Store manages updates.
- For macOS or Linux, [choose a GitHub download](/versions#downloads) for your computer. On a Mac, check whether you have Apple silicon or Intel.
- If you already use Windows Setup 3.0, [install Setup 3.1](/versions#windows-setup) once to restore automatic updates. For [Portable](/versions#portable), close ADCode before replacing the file. See [how updates work](/docs/adcode-3-updates).
- To work without a desktop install, [open the browser editor](/online-ai-code-editor). Its cloud workspace is separate from the files on your computer.

Moving from 2.9? [Import projects and their saved threads](/docs/adcode-3-moving-from-2-9) before you start new work.

## Run a small task

For a step-by-step setup, follow [Your first project in ADCode 3.1](/docs/getting-started-with-adcode). To try one change from start to finish, use the steps below.

1. In the desktop app, add your project folder. Start with a repository you can safely change.
2. Open a thread and choose an available agent. To try a model without an API key, open **Settings → ADCode account → OpenCode models** and choose **Add to OpenCode**. [See the setup steps](/docs/adcode-3-opencode-models).
3. For a Git project, choose **New worktree** and a base branch to keep the work separate. Choose **Local checkout** to work directly in the open folder.
4. Ask the agent to correct one outdated command in the README and explain how to check it. Review any permission request before approving it.
5. Open the changed file, check the diff and run the relevant test in the terminal. Commit only what you want to keep.

![A TypeScript diagnostic in the editor next to the agent thread](/images/adcode3/editor-lsp.png)

## Choose your next task

| What you want to do | Where to start |
| --- | --- |
| Give two agents independent tasks | [Use separate Git worktrees](/docs/multi-agent-worktrees-and-providers) |
| Trace a problem to the line that changed | [Inspect diagnostics and Git history](/docs/built-in-editor-lsp-and-git-blame) |
| Keep build commands and project decisions across threads | [Use shared project memory](/docs/shared-project-memory) |
| Brief an agent on an interface | [Write and test a design brief](/docs/design-with-an-agent) |
| Coordinate work with a teammate | [Set up Team on GitHub](/docs/adcode-3-team-on-github) |
| Answer a running thread away from your desk | [Connect your phone over Wi-Fi](/docs/adcode-3-phone-remote) |

## Check costs and earnings

The editor is free. Check the model label before starting a long task. Paid models use credits and external providers can charge your own account. [Compare plans and credits](/pricing).

![Model choices and sponsored card preferences in ADCode settings](/images/adcode3/free-models-cards.png)

Under **Settings → ADCode account**, choose how often sponsored cards appear, or turn them off. You receive half of eligible ad revenue. The account panel shows your balance and available actions. [Learn how earnings work](/earn-while-you-code).

![The ADCode account panel showing balances and earnings actions](/images/adcode3/account-earnings.png)

For a searchable walkthrough in the app, open **Settings → Feature guide**. For the changes in this release, see [What's new in 3.1](/docs/whats-new-3-1).
