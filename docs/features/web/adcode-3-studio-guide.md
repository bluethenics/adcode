---
slug: adcode-3-studio-guide
title: A visual tour of ADCode 3.1
description: Set up your first project, review a change, choose which skills appear in chat and compare models in separate Git worktrees.
section: Start here
published: 2026-12-15
updated: 2026-12-16
order: 1
related: whats-new-3-1, multi-agent-worktrees-and-providers, adcode-3-opencode-models, built-in-editor-lsp-and-git-blame, adcode-3-team-on-github, shared-project-memory
---

# A visual tour of ADCode 3.1

Try the [interactive demo](/#product) before you install anything. Pick an agent with the keys, run its example, then choose **Apply change** or **Undo** to see how the chart responds. The demo uses sample data and never connects to a provider.

## Pick a starting point

- For Windows 10 or 11, get ADCode from the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX). The Store manages updates.
- For macOS or Linux, [choose a GitHub download](/versions#downloads) for your computer. On a Mac, check whether you have Apple silicon or Intel.
- Existing Windows Setup and Portable installations use GitHub. If you have Setup 3.0, [install Setup 3.1](/versions#windows-setup) once to restore automatic updates. For [Portable](/versions#portable), close ADCode before replacing the file. See [how updates work](/docs/adcode-3-updates).
- To work without a desktop install, [open the browser workspace](/online-ai-code-editor). Its cloud workspace is separate from the files on your computer.

Moving from 2.9? [Import projects and their saved threads](/docs/adcode-3-moving-from-2-9) before you start new work.

## Run a small task

For a step-by-step setup, follow [Your first project in ADCode 3.1](/docs/getting-started-with-adcode). To try one change from start to finish, use the steps below.

1. In the desktop app, add your project folder. Start with a repository you can safely change.
2. Open a thread and choose an available agent. To try a model without an API key, open **Settings → ADCode account → OpenCode models** and choose **Add to OpenCode**. [See the setup steps](/docs/adcode-3-opencode-models).
3. For a Git project, choose **New worktree** and a base branch to keep the work separate. Choose **Local checkout** to work directly in the open folder.
4. Ask the agent to correct one outdated command in the README and explain how to check it. Review any permission request before approving it.
5. Select the changed file in the project tree to preview it beside chat. Check the diff and run the relevant test in the terminal. For a manual change, edit the text in the preview or [open it in an installed editor](/docs/built-in-editor-lsp-and-git-blame). Commit only what you want to keep.

![A TypeScript diagnostic in a file preview beside chat](/images/adcode3/editor-lsp.png)

## Put a favorite skill within reach

A skill gives an agent instructions for a recurring task. Open a chat with a provider that offers skills, then type `$` in the message box. Pick a skill, describe the task and review the draft before sending. For example, if you have a review skill, select it and add “Check the new search form for keyboard problems.”

1. Open **Settings → Chat → Composer**. Beside **Skill shortcuts**, choose **Manage skills**.
2. Find the skill with **Search skills** or narrow the list with **Filter by source**. **Show more** reveals additional matches.
3. Choose **Pinned** to put it ahead of ordinary skills, **Normal** for the usual order, **Last** to keep it near the end or **Hidden** to leave it out of suggestions. **Sort skills** orders skills within each priority by **Provider order**, **Name** or **Source**.
4. Return to the same chat and type `$` again. Type part of a name to narrow the list. Search ranks matches by relevance, so a closer match can appear above a pinned skill.

The `/` menu also offers skills alongside commands by default. For a shorter command menu, open **Settings → Chat → Composer → Advanced** and turn off **Show skills in slash menu**. You can still use `$`. Turn the switch back on to restore skills in `/`. If a provider command shares a skill’s name, use `$` to choose the skill directly.

## Hide a group or bring skills back

In **Manage skills**, clear the search box and change **All sources** to a single source, such as **Personal** or **Project**. **Hide group** hides all skills currently listed for that source, including rows beyond **Show more**. A newly discovered skill can still appear later.

- To bring one back, find it in **Manage skills** and choose **Normal** or **Pinned**.
- To restore a source, clear the search, select the source and choose **Reset group**. This returns its current skills to **Normal**, including any you had pinned or put last.
- To clear every priority and restore **Provider order**, close the dialog and use the **Reset to default** arrow beside **Skill shortcuts**. The slash menu switch is separate.

These choices apply to skills with the same name on this device. Hiding a shortcut leaves the skill installed and available to the agent. If the list is empty, open a chat with a provider that offers skills and check again. The chat suggests only enabled skills you can invoke with the selected provider.

## Choose your next task

| What you want to do | Where to start |
| --- | --- |
| Compare one request across models or give agents different tasks | [Run agents in separate Git worktrees](/docs/multi-agent-worktrees-and-providers) |
| Fit more messages on screen or check a subagent’s status | [Adjust chat spacing and follow agents](/docs/adcode-3-organize-threads) |
| Trace a problem to the line that changed | [Inspect diagnostics and Git history](/docs/built-in-editor-lsp-and-git-blame) |
| Keep build commands and project decisions across threads | [Use shared project memory](/docs/shared-project-memory) |
| Brief an agent on an interface | [Write and test a design brief](/docs/design-with-an-agent) |
| Reuse a prompt or preview a community plugin | [Open the prompt library](/docs/adcode-3-prompt-library) |
| Get feedback on a brief without sharing a repository | [Review a bug report in a room](/docs/adcode-3-review-a-project-brief) |
| Coordinate work with a teammate | [Set up Team on GitHub](/docs/adcode-3-team-on-github) |
| Answer a running thread away from your desk | [Connect your phone over Wi-Fi](/docs/adcode-3-phone-remote) |

## Check costs and earnings

You can start using ADCode for free. Check the model label before starting a long task. Paid models use credits and external providers can charge your own account. [Compare plans and credits](/pricing).

![Model choices and sponsored card preferences in ADCode settings](/images/adcode3/free-models-cards.png)

In **Settings → ADCode account → Sponsored cards**, choose how often cards appear in chat or turn them off. For general cards, turn off **Match cards to this project**. Your account shows your balance and available actions. [Review project matching and eligible earnings](/docs/adcode-3-account-and-earnings).

![The ADCode account panel showing balances and earnings actions](/images/adcode3/account-earnings.png)

For a searchable walkthrough in the app, open **Settings → Feature guide**. For the changes in this release, see [What's new in 3.1](/docs/whats-new-3-1).
