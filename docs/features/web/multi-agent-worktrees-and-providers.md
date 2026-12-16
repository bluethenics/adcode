---
slug: multi-agent-worktrees-and-providers
title: Run coding agents in separate Git worktrees
description: Compare models in separate Git worktrees, check for other agents in the same folder and set a token budget for a Codex goal.
section: ADCode 3
published: 2026-12-15
updated: 2026-12-16
order: 9
related: adcode-3-studio-guide, built-in-editor-lsp-and-git-blame, adcode-3-opencode-models, adcode-3-team-on-github
---

# Run coding agents in separate Git worktrees

A thread keeps its own conversation. Two threads in **Local checkout** can still change the same files. Choose **New worktree** when you want each agent to start with a separate copy of the tracked project files. Agents in the same ADCode project still share [project memory](/docs/shared-project-memory).

If you see **Another chat is working in this folder**, choose **Open chat** to check for overlapping work. Files stay editable, and some conflicts can go undetected. If your new Git draft offers **Use worktree**, choose it and verify the base branch. You can switch back to **Local checkout** before sending. [Manage agent activity hints](/docs/adcode-3-organize-threads).

## Compare models on the same request

Suppose search returns a blank page when there are no matches. You want two approaches to the same fix. Start from the same commit so you can compare the results fairly.

1. Open a Git project and start a **new thread**. Choose a base branch with the code both models need. Commit any changes they should see first. Uncommitted edits in your original folder stay there.
2. In the model picker, select the first model. Reopen the picker if needed, then hold **Shift** and click a second model. **Shift-click** a selected model to remove it. To go back to one model, click the one you want without Shift.
3. Check the selected models and **Permissions**. ADCode requests the same permission mode for each thread, but the supported modes vary by provider. Each selected provider receives the request and attachments. Each run can count against your plan, spend AI credits or incur a separate charge. [Check usage and limits](/docs/adcode-3-usage-limits) before sending.
4. Send one request, such as “Show a useful empty state when search returns no matches. Add a test and tell me how to run it.” Review any project setup commands before approving them.
5. ADCode starts one background thread per selection, each in its own Git worktree. Open each thread in the sidebar, inspect its diff and run the same test in both worktrees. Check the permissions in each thread and choose the changes you want to keep.

If you can’t select multiple models, start with an unsent thread in a Git project and check the base branch. Older hosts may need an update before they can create a worktree for every selection.

If only some threads start, check the sidebar and the models left in the draft. If you see **Open thread**, check whether that request is already running before choosing **Allow retry**. A second send could duplicate the work and its cost. If a newer draft is in the way, save it elsewhere, clear the original message box and choose **Restore prompt** on the failure notice.

## Give agents different tasks

1. Open a folder that contains a Git repository. Commit any local edits that both tasks need. A worktree starts from a commit, so uncommitted changes in your original folder stay there.
2. Start a thread. Before sending the first message, choose **New worktree** below the composer and select a base branch. Check the repository selection if the project contains more than one repository.
3. Choose an available agent, such as Claude Code, Codex or OpenCode. The available models depend on your provider setup. You can also [add ADCode models to OpenCode](/docs/adcode-3-opencode-models).
4. Give the first thread a small task. For example, ask it to show an empty state when a search finds no results.
5. Start a second thread with **New worktree** from the same base. Ask this one to add a test for the empty state. Tell each agent which files you expect it to change.

Check the worktree setup output before running the project. Ignored configuration and dependencies may need setting up in the new folder. Two copies of a development server also need different ports.

## Set a token budget for a Codex goal

In a Codex thread, send a message like the one below on its own, with no attachments. Use a positive whole number followed by the objective. Setting a new goal replaces the previous goal in that thread.

`/goal --budget 20000 Fix failing tests`

ADCode asks Codex to confirm the requested budget before work starts. If Codex returns a different amount or leaves it out, the new goal stays paused. Check the notice and clear the unconfirmed goal with `/goal clear` before retrying.

The budget covers only the tokens Codex counts toward this goal. It does not cap your bill or set limits for other threads and models. [Check usage and limits](/docs/adcode-3-usage-limits) for account totals.

- Send `/goal` to check the objective and status. When Codex reports usage, the goal indicator shows tokens used against the budget.
- Send `/goal pause` to pause the goal or `/goal resume` to continue a paused goal with a confirmed budget.
- If you see **Goal reached its token budget**, review what changed before deciding whether to set a new goal. **Clear** removes the goal and leaves existing file changes in place.

## Review and combine the work

Read each thread’s diff. If you need to edit a file yourself, open its [preview beside the thread](/docs/built-in-editor-lsp-and-git-blame) and check the worktree path before saving. Use the integrated terminal in that worktree to run the relevant tests. For the example above, the second thread's new test may fail until the first change is included.

Commit the changes you want on each branch. Merge them in order or open a pull request for each. If both tasks changed the same lines, review the conflict and test the combined result. Separate worktrees keep edits apart while agents work, but they cannot decide which final version you want.

Keep a worktree until you have saved everything you need from it. Check for uncommitted files before removing it. For shared repositories, [Team on GitHub](/docs/adcode-3-team-on-github) helps you see overlap with another person's work.
