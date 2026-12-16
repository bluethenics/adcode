---
slug: adcode-3-moving-from-2-9
title: Moving from ADCode 2.9 to ADCode 3
description: Find out which account, earnings and settings ADCode 3.1 can bring over, and what to save before upgrading.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-16
order: 2
related: installing-adcode, adcode-3-updates, adcode-3-account-and-earnings, adcode-3-edit-and-save, adcode-3-prompt-library
---

# Moving from ADCode 2.9 to ADCode 3

ADCode 3.1 looks for your 2.9 profile on the same computer and leaves the original files untouched. Before changing computers, switching between Store and Setup, or removing a profile, link your 2.9 account to Google, GitHub or email. An anonymous balance belongs to that install. Export any chats you want to keep from 2.9.

## What stays behind, and what comes back

- If ADCode can read the 2.9 profile, it brings over **your sign-in and pending sponsored card views**. It copies card preferences unless you’ve already set them in 3.0. If you turned off **Help improve ADCode**, both it and **Share anonymous usage stats** start off in 3.1.
- Sign in to the same ADCode account to see **earnings, AI credits and invite rewards**.
- You choose which **saved conversations** to copy from projects on this computer. API keys and the old editor layout stay in 2.9.
- Importing a conversation leaves **your project folders and Git repositories** untouched.

## What you get

- If you already signed in or earned money in 3.0, 3.1 keeps that account. It does not combine balances from two accounts.
- An empty anonymous 3.0 account can be replaced by the 2.9 account once ADCode has checked the balance. If you are offline, reopen ADCode when you are connected.
- A card tells you what came over. Dismissing the card keeps the imported data.

## How to move, step by step

1. Keep your existing Windows edition. The [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX) updates Store installations. Setup and Portable use GitHub. Setup 2.9 can offer the update automatically. For a manual update or Setup 3.0, use [Windows Setup](/versions#windows-setup). For [Portable](/versions#portable), close ADCode and replace the executable.
2. Open **Settings → ADCode account**. If your linked 2.9 account is missing, sign in with the same Google, GitHub or email account. If you earned money anonymously in both versions, keep both profiles and contact [support](/support) before changing accounts.
3. Check your [earnings and credits](/docs/adcode-3-account-and-earnings) on the same page.
4. Open **Settings → Projects → Import projects and their threads → Open** in the installed app. During setup, **Find my projects** opens the same list.
5. Choose your local environment. Select the folders marked **ADCode 2.9** that you want to copy. They start unchecked.
6. For side or team conversations, choose **Copy side chats** or **Copy team chats with participant names**. Both start off. If you change the selected folders, check these choices again.
7. Choose **Import … and start** if your agent is ready. If that button is disabled because you haven’t connected an agent, choose **Start without an agent**. It still copies your selection.
8. Open **Settled** at the bottom of the sidebar and choose a conversation to read it.

## Which chats can I copy?

ADCode looks for folders that still exist in your 2.9 project list or recent folders. By default, it copies the titles, dates and text of your main conversations. Running the import again keeps the copy you already have.

Side and team chats open as separate conversations in **Settled**. A side chat that includes messages from a team conversation needs both choices. A team copy includes the names saved with people’s messages and stays separate from the original room. It won’t receive new messages from the team.

The importer reads up to 200 saved chat files per folder. Keep the 2.9 profile for attachments, tool output and conversations that were too large to copy.

Opening a chat lets you read it. Sending a new message starts a new session with your chosen agent and shares earlier messages as context. Keep the original profile if a folder has moved or any chats are missing. You can still export them in 2.9.

## Check your setup

Check your card settings under **ADCode account**. The desktop’s **Help improve ADCode** setting and the separate **Share anonymous usage stats** setting under **About** are described in [Notices and reports](/docs/adcode-3-notices-and-reports).

To set up chat on this device, open **Settings → Appearance → Interface**. **Compact chat** reduces the gaps between messages. **Chat width** controls how far the conversation and message box can stretch. To choose which skills appear when you type `$` or `/`, open **Settings → Chat → Composer → Skill shortcuts → Manage skills**. [Pin a favorite or restore hidden skills](/docs/adcode-3-studio-guide).

## Before you retire your 2.9 setup

Keep your 2.9 profile if you rely on the full classic plugin marketplace, live file editing rooms, race mode, file claims, design taste or code mode. The [3.1 prompt library](/docs/adcode-3-prompt-library) can install compatible prompt text from plugins. Scripts, hooks and servers stay disabled.

To reuse a familiar instruction, open the paperclip menu in chat, choose **Prompt library** and write a new prompt or adapt a starter under **Templates**. **Pin to chat** adds a shortcut for the saved text. Clicking the shortcut appends the text to your draft for review. You choose when to send it.

For a review, create a private invite with a brief or selected text files. Choose **Join room** to continue the current chat and plan. **Start room → Start new room** replaces them. To give your agent part of the discussion, review an excerpt and add it to a draft.

For parallel work on this computer, [agent activity hints](/docs/adcode-3-organize-threads) can flag another active chat in the same folder. Files remain editable. [Team on GitHub](/docs/adcode-3-team-on-github) can also warn collaborators about overlapping edits in a shared repository.

To compare answers in 3.1, start a new thread in a Git project, choose a base branch and **Shift-click** another model in the picker. Each model starts a separate thread in its own Git worktree. Review the changes yourself and keep the ones you want. Each run can use credits or provider allowance. [Compare two models step by step](/docs/multi-agent-worktrees-and-providers).

In 3.1, open a file from the project tree to preview or edit it beside your chat. If you use the classic debugger, minimap or CSS inspection tools, keep your 2.9 profile or [open the file in an installed editor](/docs/built-in-editor-lsp-and-git-blame) with the tools you need. ADCode reads line history from Git, so save any earlier local snapshots you still need.

## Edit a file beside your thread

- **File templates and paths.** Press **Ctrl+Space** (**Cmd+Space** on Mac) in an empty file to choose a template. Inside quotes, type `./` or `../` and press the same shortcut to list project files and folders. Press **Enter** to insert a suggestion or **Esc** to dismiss it.
- **Repeated text.** Put the cursor in a word and press **Ctrl+D** (**Cmd+D** on Mac). Repeat until the matches you want are selected, then type.
- **Cleanup on save.** Under **Settings → General → File editor**, **Format on save** and **Organize imports on save** start off. You can turn on either option if your language server supports it.

[Try a template, complete a path and check edits on save](/docs/adcode-3-edit-and-save).

## Review sponsored cards

Open **Settings → ADCode account → Sponsored cards** to check how often cards appear in chat. Turn **Match cards to this project** off for general cards, or choose **Off** under **How often** to stop new cards. [Check what project matching shares](/docs/how-targeting-works-without-reading-your-code) or [see what’s new in 3.1](/docs/whats-new-3-1).
