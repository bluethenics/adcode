---
slug: adcode-3-edit-and-save
title: Use file templates, complete paths and format on save
description: Start an empty file from a template, complete a project path, edit several matches together and choose how ADCode 3.1 cleans up code on save.
section: ADCode 3
published: 2026-12-15
updated: 2026-12-16
order: 16
related: built-in-editor-lsp-and-git-blame, adcode-3-studio-guide, multi-agent-worktrees-and-providers
---

# Use file templates, complete paths and format on save

Choose a text file from the project tree to open its preview beside chat. Click in the editable text and press **Ctrl+Space** (**Cmd+Space** on Mac). In an empty file, ADCode can offer a template. Inside a quoted path, the same shortcut lists files and folders in your project. Both work without a language server.

## Start an empty file from a template

1. Open an empty `demo.ts` in a practice project. Click in the file preview and press **Ctrl+Space** (**Cmd+Space** on Mac).
2. Look for **TypeScript** in the suggestions. Press **Esc** to close the list and leave the file empty.
3. Open the list again and press **Enter** or **Tab**. ADCode inserts a `main` function and puts the cursor inside it. **Ctrl+Z** (**Cmd+Z** on Mac) undoes the insertion in one step.

If you don’t see a template, check the extension and try a completely empty file. Even a space or a blank line counts as content. TypeScript declaration files such as `types.d.ts` don’t have a template.

Templates cover HTML, CSS, JavaScript, TypeScript, JSON, Markdown, Python, C, C++, C#, Java, Go, Rust, PHP, Ruby, Bash, Shell, PowerShell, Lua, Swift, Kotlin, Dart, R and Perl.

## Complete a project path

Suppose your project contains `demo.ts` and `images/logo.svg`. You can fill in the path one folder at a time.

1. In `demo.ts`, type `const icon = "./im"`. Put the cursor just after `im`, inside the quotes.
2. Press **Ctrl+Space** (**Cmd+Space** on Mac). Use the up and down arrows to choose `images/` and press **Tab**. The cursor stays inside the quotes after the slash.
3. Press the shortcut again and choose `logo.svg` with **Enter**. The line now reads `const icon = "./images/logo.svg"`.

Use `./` for the current folder, `../` for its parent within the project and `/` for the project root. Use forward slashes on Windows too. If a file is missing, check that it belongs to the open project and isn’t ignored. In a long list, type more of the name and press the shortcut again.

## Change two matches together

Suppose a test file contains three copies of the label “Search” and you want to change two of them to “Find”.

1. Place the cursor inside the first “Search”. Press **Ctrl+D** (**Cmd+D** on Mac) to select that word.
2. Press the same shortcut again to add the next match. Stop when the two occurrences you want are highlighted.
3. Type “Find” once to change both selections. Press **Esc** to return to one cursor.
4. If the wrong text changed, press **Ctrl+Z** (**Cmd+Z** on Mac) to undo the edit. Check the diff before you commit.

For aligned text, hold **Alt** (**Option** on Mac) and drag across several lines to select a column.

These selections match text. They can include a word in a comment or string. If you’re changing a function name, use **Shift+F12** to [check its references](/docs/built-in-editor-lsp-and-git-blame) first.

## Complete a name as you type

To look up a function or variable, start typing its name and press **Ctrl+Space** (**Cmd+Space** on Mac). The language server for that file supplies these suggestions. Use a single cursor with no text selected. If your operating system uses the same shortcut, check its keyboard settings.

## Try a single cleanup

With the cursor in the file, press **Shift+Alt+O** to organize imports. Review the changes, especially any removed imports. Press **Shift+Alt+F** to format the document. On a Mac, use **Option** for **Alt**.

The language server for that file type decides which edits to make. A server might support formatting but have no action for imports. If neither shortcut works, check that the project dependencies and language server are available on the computer hosting the project.

## Choose what happens on save

Open **Settings → General → File editor**. Both options start off. You can turn on either one independently.

- **Organize imports on save** lets the language server sort imports. It may also remove unused ones.
- **Format on save** applies the formatter’s rules, such as indentation and spacing.

When both are on, ADCode saves your text first, then requests import changes before formatting. If you keep typing or switch files while the language server is working, ADCode skips a result that no longer matches the draft. Pause after your next edit and check the diff again.

To go back to manual cleanup, turn both settings off. Earlier edits stay in the file.

To finish the change outside ADCode, save the file and [open it in your preferred editor](/docs/built-in-editor-lsp-and-git-blame).
