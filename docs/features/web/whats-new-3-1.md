---
slug: whats-new-3-1
title: "What's new in ADCode 3.1"
description: "Learn how to upgrade, bring over your 2.9 chats and control ADCode from your phone. Explore automatic updates, multiple accounts, voice input, notices and Usage."
section: Start here
published: 2026-12-15
order: 0
related: installing-adcode, adcode-3-updates, adcode-3-moving-from-2-9, adcode-3-phone-remote, adcode-3-computer-use
---

# What's new in ADCode 3.1

ADCode 3.1 brings back desktop update checks, notices and account migration from 2.9. You can also switch between Claude Code or Codex accounts, dictate a message, check your remaining usage and follow a thread from your phone over Wi-Fi.

## Getting 3.1

- **On Windows**, get ADCode from the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX). The Store manages updates for this edition.
- **On macOS or Linux**, use the [download page](/versions) to get the right GitHub release file. Choose the disk image for your Mac chip or the AppImage or Debian package for 64-bit x86 Linux.
- **If you already use Windows Setup 3.0**, [download Setup 3.1](/versions#windows-setup) once and install it over 3.0 to restore update checks. For [Portable](/versions#portable), close ADCode and replace the executable.
- **On ADCode 2.9**, Windows Setup can offer the update automatically. On the same computer, 3.1 looks for your previous sign-in, pending card views, sponsored card choices and usage sharing opt-out. It keeps a 3.0 account that is already signed in or has earnings. To copy saved chats, choose the folders marked **ADCode 2.9** in **Settings → Projects → Import projects and their threads**. Find the chats under **Settled** in the sidebar. Read [Moving from 2.9](/docs/adcode-3-moving-from-2-9) for details about anonymous earnings and project folders.

ADCode is free to install. No credit card is required.

## Automatic updates

Setup and Linux installations check GitHub at startup, after waking and about once an hour. New versions download in the background by default. Choose **Update** in the sidebar when you are ready to restart. Supported threads resume afterward.

Change **Automatic updates** under **Settings → About** or choose **Check for Updates** there at any time. If you turned automatic updates off in 2.9, ADCode keeps that choice. Store and portable copies can remind you about a new release without running Setup. See [Updates in ADCode 3](/docs/adcode-3-updates).

![Check for Updates, Automatic updates and release highlights in the Windows Setup edition of ADCode 3.1](/images/adcode3/updates-3-1.png)

## Supported downloads

- **macOS** downloads on GitHub include separate disk images for Apple silicon and Intel. The app is unsigned. Check the [Mac installation guide](/docs/installing-adcode) if macOS cannot verify the developer.
- **Linux** downloads on GitHub include the AppImage and a .deb for Debian and Ubuntu. Both need an x86_64 processor and glibc 2.34 or later.
- **Windows** users can install through the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX). Existing [Setup](/versions#windows-setup) and [Portable](/versions#portable) installations continue to use GitHub.

Every download is on the [download page](/versions), and [Installing ADCode](/docs/installing-adcode) walks through each one.

## Your phone as a remote control

Type `/remote`, or open **Settings**, **Sharing & access**, choose **Same Wi-Fi only** and scan the QR code. Your phone opens a web app that follows your threads live, so you can answer an agent's question or approve a step while you are away from the desk. It works over the same Wi-Fi as your computer. Anywhere access, for use over mobile data, is not available yet. See [Control ADCode from your phone](/docs/adcode-3-phone-remote).

## Save a chat as Markdown or JSON

Right-click a thread in the sidebar, open its menu, or search for **Export chat** in the command palette. Choose **Markdown** for a readable copy or **JSON** for the same conversation format as 2.9. The download includes your messages and the assistant's replies, including earlier messages outside the current view. Attachments, tool logs and workflow scripts stay out of the file. Check the messages for private information before sharing.

To export a thread on a different computer, connect to its environment first. If the thread is too large, ADCode tells you it could not export it. Exporting creates a snapshot of the conversation. It does not transfer the working session or import an old chat into 3.1.

## Clean up code as you edit

To change repeated text in a file, place the cursor on a word. Press **Ctrl+D** (**Cmd+D** on Mac) and repeat to select more matches. Check the highlighted text, then type once to replace all selections. Press **Escape** to go back to one cursor or **Ctrl+Z** (**Cmd+Z** on Mac) to undo the edit.

Open **Settings → General → File editor** to enable **Format on save**, **Organize imports on save** or both. These options start off. When both are on, your project’s language server tidies imports first and may remove unused ones. It then formats the file. If the server is unavailable or you keep typing, ADCode keeps the text you wrote.

For a single edit, use **Shift+Alt+F** to format or **Shift+Alt+O** to organize imports. The available actions depend on the language server installed on the computer that hosts your project.

## More than one Claude Code or Codex account

If you have more than one Claude or ChatGPT plan, add each one under **Settings**, **Providers**, **Add account**, give it a name, and pick which one a chat uses in the model picker. It works on your phone too. A chat stays on the account it started with, and if that account is removed or signed out, ADCode asks instead of quietly switching to another plan.

## Voice input

Press the microphone in the message box, or use the dictation shortcut, and speak. Recording and transcribing are easier to follow, a word list in **Settings**, **Voice** teaches it names and terms it gets wrong, and if a transcription fails you can retry it without losing your draft.

## Computer use on Windows

When you allow it, an agent can work in any desktop app on your Windows computer: read a window, take a screenshot, click, type and switch between apps. While it has control, a banner at the top of the screen and an **ADCode** label under the mouse pointer show you where it is working, and moving the mouse or typing hands control back to you. Turn it on in **Settings**, **Browser**, **Agent computer access**. See [Computer use on Windows](/docs/adcode-3-computer-use).

## Hearing from us, and us hearing from you

- **Notices and What's new cards** appear in the corner of the app. Close one and it stays closed. Use **Settings → About → Tell me what changed** to hide release highlights while keeping team notices. On Store and portable copies, **Update reminders** controls prompts about new versions.
- Open **Settings → ADCode account → Write to us** to report a problem or share an idea. ADCode adds its version and your operating system. You can review, copy or save a diagnostic summary and decide whether to include it.
- **Help improve ADCode** controls the activity and error counts linked to your account. The separate **Share anonymous usage stats** setting lives under **About**. Neither includes your prompts, files or code.
- **Check status** opens [model availability and email alerts](/status). **Open web app** takes you to a separate browser workspace. For your desktop threads on a phone, use ADCode Remote.

See [Notices, What's new, reports and Help improve ADCode](/docs/adcode-3-notices-and-reports).

## In Labs

Two features you can try today under **Settings**, **Labs**:

- **Team on GitHub:** build one GitHub project with other people and their agents. One screen shows who is here, what each agent is working on, files two people are both changing, invites and branch sync. See [Team on GitHub in ADCode 3](/docs/adcode-3-team-on-github).
- **Power & background:** keep ADCode running in the system tray, keep the computer awake while it works, and have it sleep or shut down after your agents finish, with a countdown you can cancel. See [Power and background in ADCode 3](/docs/adcode-3-power-and-background).

## A clearer Usage page

The redesigned **Usage** page, in the sidebar or with Ctrl+U (Cmd+U on a Mac), brings every agent together: token use and estimated cost, and under **Limits**, how much of each plan window you have left and when it resets. See [Usage and limits in ADCode 3](/docs/adcode-3-usage-limits).

## ADCode's models in OpenCode

In **Settings → ADCode account → OpenCode models**, choose **Add to OpenCode**. ADCode checks for OpenCode and offers to download a private copy if you need one. Once it says **Ready**, pick a free model or use credits for a paid model. [See the setup steps and the note for OpenCode 1.x users](/docs/adcode-3-opencode-models).

## Earnings, credits and invites

Everything that pays you is in ADCode 3: sponsored cards, earnings you can turn into AI credits or withdraw, and Invite & earn. Sponsored cards in ADCode 3 come from ADCode's own advertisers only. Choose how often they appear, or turn them off, in **Settings**, **ADCode account**, **Sponsored cards**.

## Thank you

If something in 3.1 does not work the way you expect, use **Write to us** in the app and tell us. The team reads every report.
