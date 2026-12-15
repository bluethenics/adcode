---
slug: adcode-3-moving-from-2-9
title: Moving from ADCode 2.9 to ADCode 3
description: Find out which account, earnings and settings ADCode 3.1 can bring over, and what to save before upgrading.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-15
order: 2
related: installing-adcode, adcode-3-updates, adcode-3-account-and-earnings, adcode-3-edit-and-save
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

1. Keep the same Windows edition. Setup 2.9 can offer an update automatically. For a manual update or Setup 3.0, use [Windows Setup](/versions#windows-setup). For Store installations, use the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX). For [Portable](/versions#portable), close ADCode and replace the executable.
2. Open **Settings → ADCode account**. If your linked 2.9 account is missing, sign in with the same Google, GitHub or email account. If you earned money anonymously in both versions, keep both profiles and contact [support](/support) before changing accounts.
3. Check your [earnings and credits](/docs/adcode-3-account-and-earnings) on the same page.
4. Open **Settings → Projects → Import projects and their threads → Open** in the installed app. During setup, **Find my projects** opens the same list.
5. Choose your local environment. Select the folders marked **ADCode 2.9** that you want to copy. They start unchecked. Choose **Import … and start** if your agent is ready. If that button is disabled because you haven’t connected an agent, choose **Start without an agent**. It still copies your selection.
6. Open **Settled** at the bottom of the sidebar and choose a conversation to read it.

## Which chats can I copy?

ADCode looks for folders that still exist in your 2.9 project list or recent folders. The copy includes the title, dates, your messages and the replies. It leaves out side chats, team chats, attachments and tool output. Running the import again keeps the copy you already have.

Opening a chat lets you read it. Sending a new message starts a new session with your chosen agent and shares earlier messages as context. Keep the original profile if a folder has moved or any chats are missing. You can still export them in 2.9.

## Check your setup

Check your card settings under **ADCode account**. The desktop’s **Help improve ADCode** setting and the separate **Share anonymous usage stats** setting under **About** are described in [Notices and reports](/docs/adcode-3-notices-and-reports).

## Before you retire your 2.9 setup

Keep your 2.9 profile if you rely on any of these tools. The 3.1 desktop does not include the classic plugin marketplace, live editing rooms, race mode, file claims, design taste or code mode. You can give parallel threads separate Git worktrees. For collaborators on the same repository, [Team on GitHub](/docs/adcode-3-team-on-github) can warn you when two agents edit the same file.

The 3.1 file editor has different controls. The classic debugger, minimap, file templates and CSS inspection tools are unavailable. [File history](/docs/built-in-editor-lsp-and-git-blame) comes from Git, so keep a copy of any earlier local snapshots you still need. To edit repeated text together, put the cursor in a word and press **Ctrl+D** (**Cmd+D** on Mac). Repeat until the matches you want are selected, then type. **Format on save** and **Organize imports on save** start off. See [how to enable cleanup on save](/docs/adcode-3-edit-and-save) if your language server supports these actions.

Sponsored cards in ADCode 3 come from ADCode advertisers. Choose how often they appear under **Settings → ADCode account → Sponsored cards**. See [what’s new in 3.1](/docs/whats-new-3-1) for the rest of the changes.
