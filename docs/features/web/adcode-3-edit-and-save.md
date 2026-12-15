---
slug: adcode-3-edit-and-save
title: Edit repeated text and format files on save
description: Change several matches at once in ADCode 3.1, organize imports and decide which edits the language server should make when you save.
section: ADCode 3
published: 2026-12-15
order: 16
related: built-in-editor-lsp-and-git-blame, adcode-3-studio-guide, multi-agent-worktrees-and-providers
---

# Edit repeated text and format files on save

Suppose a test file contains three copies of the label “Search” and you want to change two of them to “Find”. Open the file beside the thread so you can check the surrounding lines while you edit.

## Change two matches together

1. Place the cursor inside the first “Search”. Press **Ctrl+D** (**Cmd+D** on Mac) to select that word.
2. Press the same shortcut again to add the next match. Stop when the two occurrences you want are highlighted.
3. Type “Find” once to change both selections. Press **Esc** to return to one cursor.
4. If the wrong text changed, press **Ctrl+Z** (**Cmd+Z** on Mac) to undo the edit. Check the diff before you commit.

For aligned text, hold **Alt** (**Option** on Mac) and drag across several lines to select a column.

These selections match text. They can include a word in a comment or string. If you’re changing a function name, use **Shift+F12** to [check its references](/docs/built-in-editor-lsp-and-git-blame) first.

## Complete a name as you type

In a supported file, start typing a name and press **Ctrl+Space** (**Cmd+Space** on Mac). Use the arrow keys to select a completion and **Enter** to accept it. If your operating system uses the same shortcut, check your keybindings.

## Try a single cleanup

With the cursor in the file, press **Shift+Alt+O** to organize imports. Review the changes, especially any removed imports. Press **Shift+Alt+F** to format the document. On a Mac, use **Option** for **Alt**.

The language server for that file type decides which edits to make. A server might support formatting but have no action for imports. If neither shortcut works, check that the project dependencies and language server are available on the computer hosting the project.

## Choose what happens on save

Open **Settings → General → File editor**. Both options start off. You can turn on either one independently.

- **Organize imports on save** lets the language server sort imports. It may also remove unused ones.
- **Format on save** applies the formatter’s rules, such as indentation and spacing.

When both are on, ADCode saves your text first, then requests import changes before formatting. If you keep typing or switch files while the language server is working, ADCode skips a result that no longer matches the draft. Pause after your next edit and check the diff again.

To go back to manual cleanup, turn both settings off. Earlier edits stay in the file.
