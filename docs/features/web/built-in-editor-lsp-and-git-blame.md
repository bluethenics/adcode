---
slug: built-in-editor-lsp-and-git-blame
title: Review code, diagnostics and Git history
description: Preview a file beside chat, jump to a diagnostic, check the last Git commit and open the file in an installed editor.
section: ADCode 3
published: 2026-12-15
updated: 2026-12-16
order: 10
related: adcode-3-studio-guide, multi-agent-worktrees-and-providers, shared-project-memory
---

# Review code, diagnostics and Git history

Choose a text file in the project tree. Its preview opens beside your thread, so you can read the agent’s explanation and check the change together. For a Markdown file, choose **Show markdown source** to edit the text.

## Make a change or open another editor

If the preview is editable, make your change and choose **Save file**. A read-only connection or a file too large to load in full can limit editing. Media and rendered documents have different controls.

To continue in an installed editor, save your changes first. In the preview toolbar, use the **Choose editor** arrow to pick an editor. Next time, choose **Open file in preferred editor**. Check the file path before editing, especially if you have two worktrees for the same project.

If the project is on another computer, you may need an editor on your computer that supports remote connections. If you see **No SSH route**, check how you connect to the project host or open the file on that host.

## Check a diagnostic

The problems bar under the file preview lists errors and warnings for the open file. Choose one to move to its line, or hover over an underlined word to read the message. Language servers can check unsaved text. Save before running a command that reads the file from disk.

![A file preview beside chat showing a TypeScript diagnostic and the affected line](/images/adcode3/editor-lsp.png)

With the cursor on a symbol, use **F1** for type information, **F12** for its definition and **Shift+F12** for references. **Shift+Alt+F** formats the file. Available actions depend on the language server and your keybindings. If the file shows no results, check that the project dependencies and the language server for that file type are available on the computer running the project.

## Check who changed a line

Put the cursor on the line and press **Shift+Alt+H**. In a tracked file the history strip shows who last changed the line and when. It highlights that commit in the file's recent history. A new, uncommitted line has no earlier commit to show.

![Line history and recent commits under the source file](/images/adcode3/git-blame.png)

Read the commit message and surrounding code before reverting a change. In the thread, review the diff for unrelated edits. Open the terminal in the same checkout, run the project's test command and try the action that originally failed. If the problem remains, send the agent the smallest failing example and its error message.
