---
slug: built-in-editor-lsp-and-git-blame
title: Review code, diagnostics and Git history
description: Jump from a language server error to the affected line, find its definition, check the last commit and test an agent's change in ADCode.
section: ADCode 3
published: 2026-12-15
order: 10
related: adcode-3-studio-guide, multi-agent-worktrees-and-providers, shared-project-memory
---

# Review code, diagnostics and Git history

Open a file from the project tree beside your thread. You can inspect a proposed edit while the conversation stays visible.

## Check a diagnostic

The problems bar under the editor lists errors and warnings for the open file. Choose one to move to its line, or hover over an underlined word to read the message. Language servers can check unsaved text. Save before running a command that reads the file from disk.

![The ADCode editor showing a TypeScript diagnostic and the affected line](/images/adcode3/editor-lsp.png)

With the cursor on a symbol, use **F1** for type information, **F12** for its definition and **Shift+F12** for references. **Shift+Alt+F** formats the file. Available actions depend on the language server and your keybindings. If the file shows no results, check that the project dependencies and the language server for that file type are available on the computer running the project.

## Check who changed a line

Put the cursor on the line and press **Shift+Alt+H**. In a tracked file the history strip shows who last changed the line and when. It highlights that commit in the file's recent history. A new, uncommitted line has no earlier commit to show.

![Line history and recent commits under the source file](/images/adcode3/git-blame.png)

Read the commit message and surrounding code before reverting a change. In the thread, review the diff for unrelated edits. Open the terminal in the same checkout, run the project's test command and try the action that originally failed. If the problem remains, send the agent the smallest failing example and its error message.
