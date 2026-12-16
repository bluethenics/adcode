---
slug: whats-new-3-1
title: "What's new in ADCode 3.1"
description: "See how to upgrade, bring over 2.9 chats, dictate messages, use two Codex or Claude accounts, work with teammates and answer agents from your phone."
section: Start here
published: 2026-12-15
updated: 2026-12-16
order: 0
related: adcode-3-studio-guide, adcode-3-updates, adcode-3-moving-from-2-9, adcode-3-voice-input, adcode-3-multiple-accounts, adcode-3-1-benchmarks
---

# What's new in ADCode 3.1

Start in a chat thread, dictate a request and check the changed files beside the conversation. ADCode 3.1 restores desktop update checks and notices. You can bring your account and saved chats over from 2.9, choose a work or personal login and review the agent’s next step from your phone.

For a first project, take the [visual tour](/docs/adcode-3-studio-guide). To see what changed in testing, read the [3.1 benchmarks and how we measured them](/docs/adcode-3-1-benchmarks).

## Getting 3.1

- **Windows.** For a new installation, use the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX). The Store manages updates for this edition.
- **macOS.** Choose the [GitHub disk image](/versions) for Apple silicon or Intel. The app is unsigned. See [Installing ADCode](/docs/installing-adcode) if macOS cannot verify the developer.
- **Linux.** [Download the AppImage or Debian package from GitHub](/versions). Both need an x86_64 processor and glibc 2.34 or later. The Debian package works on Debian and Ubuntu.

Already using **Windows Setup** or **Portable**? Keep your existing edition. Setup 2.9 can offer the update automatically. Setup 3.0 needs a [one-time Setup 3.1 installation](/versions#windows-setup) to restore update checks. For [Portable](/versions#portable), close ADCode and replace the executable. Both editions continue to use GitHub.

## Bring your 2.9 work with you

On the same computer, ADCode looks for your previous sign-in, pending sponsored card views, card preferences and usage sharing choices. It keeps a 3.0 account that is already signed in or has earnings. If you earned money anonymously in both versions, keep both profiles and [check the migration guide](/docs/adcode-3-moving-from-2-9) before changing accounts.

To copy saved chats, open **Settings → Projects → Import projects and their threads**. Choose the folders marked **ADCode 2.9**. You can include side chats and team chats with participant names before you finish the import. Look under **Settled** in the sidebar to read the conversations. The [2.9 guide](/docs/adcode-3-moving-from-2-9) also covers what stays behind, including classic editor tools and live file editing rooms.

## Automatic updates

Windows Setup, AppImage and Debian installations check GitHub at startup, after waking and about once an hour. By default, updates download in the background. Choose **Update** in the sidebar when you’re ready to restart. Supported threads resume if **Continue threads after restarts** is on.

![Check for Updates, Automatic updates and release highlights in the Windows Setup edition of ADCode 3.1](/images/adcode3/updates-3-1.png)

Open **Settings → About** to change **Automatic updates** or choose **Check for Updates**. ADCode remembers if you turned automatic updates off in 2.9. Store and Portable copies offer **Update reminders**. On Mac, you may need to install the latest disk image manually. [Check how your edition updates](/docs/adcode-3-updates).

## Correct a word while you’re still speaking

Press the microphone in chat. With a supported model and **Streaming transcription** on, words appear as you speak. Click a word and fix it while the microphone stays on. ADCode keeps the correction as you continue. **Stop** adds the result to your draft for review. **Esc** discards the recording. **Send** during recording submits the message after transcription.

In **Settings → Voice**, choose where your audio goes and add project names to **Your dictionary**. [Set up dictation, aliases and optional cleanup](/docs/adcode-3-voice-input).

## Choose an account and check its limits

Open **Settings → Providers → Add account** to keep two Codex or Claude Code logins connected. Give each a name and choose the account in the model picker when you start a thread. Saved threads keep their original account choice. [Add, rename or remove an account](/docs/adcode-3-multiple-accounts).

Open **Usage → Limits → Detailed** to see which account has room left and when its allowance resets. **Tokens** and **Cost** help you compare recent work across agents. [Read the Usage page](/docs/adcode-3-usage-limits).

## Budget a Codex goal

In a Codex thread, send `/goal --budget 20000 Fix failing tests` without attachments. Codex must confirm the amount before the new goal starts. The budget covers tokens for that goal only. Other requests can still incur charges. [Check goal status, pause or clear a goal](/docs/multi-agent-worktrees-and-providers).

## Compare answers from two models

In a new Git project thread, choose a base branch and a model, then **Shift-click** another model in the picker. Send once to start a separate thread and worktree for each model. Check the diffs and test each solution. Each run can count toward usage or cost. [Compare models and recover a failed start](/docs/multi-agent-worktrees-and-providers).

## Save a prompt or invite a reviewer

Open **Prompt library** from the paperclip in chat. Choose **New prompt** or adapt a starter from **Templates**, then choose **Save on this device**. In **Saved**, choose **Pin to chat**. Clicking the shortcut appends the text to your draft for review. Use **Edit** to change the saved version.

**Plugins** lets you preview compatible prompts. Publishing a prompt takes a separate review and confirmation. [Try a template, remix a prompt or withdraw a plugin](/docs/adcode-3-prompt-library).

In **Projects**, share a brief or selected text files by private invite. Anyone with the code can download a copy. Choose **Join room** to continue an existing discussion. Starting a new room replaces the chat and plan. Use **Review context for my agent** to edit an excerpt before adding it to a draft. [Walk through a bug review with a teammate](/docs/adcode-3-review-a-project-brief).

## Choose which skills appear in chat

Open **Settings → Chat → Composer → Skill shortcuts → Manage skills**. Pin a favorite, move an occasional skill to the end or hide a group. Type `$` in chat to see the skills available with your provider. To leave skills out of the `/` menu, turn off **Show skills in slash menu** under **Composer → Advanced**. [Organize shortcuts and restore hidden skills](/docs/adcode-3-studio-guide).

## Check what other agents are doing

Under **Settings → Chat → Composer**, turn **Agent activity hints** on or off. When another chat is working in the same folder, an eligible new Git draft offers **Use worktree** to separate the edits. After some English replies, **Add follow-up** can append a request to your draft. For a recognized terminal assistant, use **Review brief** to edit and copy details for manual pasting. [See when the hints appear and how to dismiss them](/docs/adcode-3-organize-threads).

## Keep related conversations together

In **Settings → Labs**, try **Thread groups** to keep related work together across projects. **Thread pop-out windows** lets you move one thread onto a second screen. To ask about a reply without interrupting the main draft, select a passage and choose **Ask in side chat**. [Organize threads, follow subagents and manage suggested replies](/docs/adcode-3-organize-threads).

To pick up work on another computer, open **Settings → Environments → Linked environments**. Once the computers are linked, choose **Continue on another machine…** from an idle thread’s menu. [Check what moves with your code](/docs/adcode-3-linked-environments).

## Work with teammates and check in from your phone

- **Team on GitHub.** Turn it on under **Settings → Labs** to invite collaborators, spot overlapping edits, turn a teammate’s note into a draft and sync a branch. People with repository access can read shared activity. [Set up Team and check what gets shared](/docs/adcode-3-team-on-github).
- **ADCode Remote.** Type `/remote` on your computer and scan the pairing QR code on the same Wi-Fi. Check **Inbox** for approvals or switch from **Active** to **All** to find an idle thread. Pairing over mobile data is unavailable in 3.1. [Connect or disconnect your phone](/docs/adcode-3-phone-remote).
- **Power & background.** Under **Settings → Labs**, keep ADCode running in the system tray or schedule sleep or shutdown after your agents finish. You can cancel the countdown. [Choose when the computer stays awake](/docs/adcode-3-power-and-background).

## Preview a file beside chat

Choose a text file in the project tree to review it beside the thread. You can edit the file, follow language server diagnostics, check Git line history or [open the file in an installed editor](/docs/built-in-editor-lsp-and-git-blame).

Press **Ctrl+Space** (**Cmd+Space** on Mac) in an empty supported file to choose a template. After `./` inside quotes, the same shortcut lists project files and folders. Both work without a language server.

Press **Ctrl+D** (**Cmd+D** on Mac) in a word, then repeat to select more matches. Type once to edit the selected text together. Under **Settings → General → File editor**, you can now enable **Organize imports on save** and **Format on save**. Both start off. [Try the file shortcuts and review the changes](/docs/adcode-3-edit-and-save).

## Save a conversation

To keep an explanation or share a bug investigation, open the thread menu and choose **Export chat**. Select Markdown for a readable copy or JSON for the same conversation format as 2.9. [See what the export includes](/docs/adcode-3-export-chat).

## Let an agent check a Windows app

**Agent computer access** starts off. Under **Settings → Browser → Agent access**, you can allow an agent to inspect a window or take a screenshot. Start a new thread after enabling it. Clicking and typing also require **Full access**. A banner and a label under the pointer show when the agent has control. Move the mouse or type to take over. [Review permissions and screenshot privacy](/docs/adcode-3-computer-use).

## Find a feature and personalize the sidebar

Open **Settings → Feature guide** and expand a topic for instructions. Where **Open it** appears, it takes you to the relevant setting. You can also search Settings by feature name.

Under **Settings → Appearance → Interface**, turn on **Compact chat** for smaller gaps between messages, or change **Chat width** for longer lines on a large screen. Hover over a sidebar thread or a subagent to see one of eight portraits of Buck. Look for the headset, the sprout or the little hard hat. The expression changes as work progresses. [Check chat layout and agent activity](/docs/adcode-3-organize-threads).

With a built-in theme, open **Settings → Appearance**. Under **Interface**, expand **Advanced**. Set **Environment identification** to **Dev artwork** or **Nightly artwork**. Close Settings and press Buck at the top of the sidebar to see a reaction. Choose **None** to hide the artwork. Changing the artwork leaves your update track alone.

## Open a project from a terminal

With the installed desktop app running, check **Settings → About → adcode-studio command** and run `adcode-studio app .` in a project folder. The command is unavailable in Windows Portable. You can also inspect a thread’s model or check which settings your organization manages. [Use the desktop command, configure providers and check a policy](/docs/adcode-3-desktop-cli-and-policy).

## Try a custom desktop interface

If you build your own ADCode interface, save any drafts and choose **View → Use Custom Frontend…**. Select your build folder or development server. Choose **Trust and Use** only for code you trust with your conversations, connected computers and desktop permissions. To switch back, use **View → Restore Bundled Frontend**, even if the custom page won’t load.

## Use ADCode models and manage earnings

In **Settings → ADCode account → OpenCode models**, choose **Add to OpenCode**. ADCode checks for OpenCode and can install its own copy. When you see **Ready**, choose a free model or use AI credits for a paid model. [Set up OpenCode or check the guidance for version 1.x](/docs/adcode-3-opencode-models).

Under **ADCode account**, you can convert eligible earnings into AI credits or request a withdrawal. Sign in to share an invite or add a code someone sent you. [Manage earnings, credits and invites](/docs/adcode-3-account-and-earnings).

## Choose which sponsored cards appear

Optional sponsored cards appear in a corner of chat. Under **Settings → ADCode account → Sponsored cards**, choose **Light**, **Standard**, **Max** or **Off**. To keep general cards, turn off **Match cards to this project**.

When matching is on, ADCode derives broad tags from the current local project on your computer. The request leaves out project names, paths, file names, contents, prompts and chat. [See how project matching works](/docs/how-targeting-works-without-reading-your-code).

## Notices, release highlights and feedback

Team notices and **What’s new** cards appear in the app. Close a card when you’ve read it. Under **Settings → About**, turn off **Tell me what changed** to hide release highlights while keeping notices.

To report a problem, open **Settings → ADCode account → Write to us**. Review the optional diagnostics before attaching them. You can send a report even if you turned off **Help improve ADCode** and **Share anonymous usage stats**. [Check what each setting shares](/docs/adcode-3-notices-and-reports) or [see model availability and subscribe to alerts](/status).
