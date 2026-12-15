---
slug: adcode-3-linked-environments
title: Continue an ADCode thread on another computer
description: Link two computers, check permissions and move a Git project thread with its changes. See which files stay behind and how to disconnect the machines.
section: ADCode 3
published: 2026-12-15
order: 19
related: adcode-3-phone-remote, adcode-3-organize-threads, multi-agent-worktrees-and-providers, adcode-3-export-chat
---

# Continue an ADCode thread on another computer

You can start a change on a laptop and continue on a workstation that has the tools to run the tests. Linking the computers lets agents on one work with threads on the other. Moving a thread transfers the conversation and its code to the destination.

If you just want to answer a question away from your desk, [pair your phone](/docs/adcode-3-phone-remote). The work can stay on the original computer.

## Link the computers

1. [Update ADCode](/docs/adcode-3-updates) on both computers. Check that the destination can reach the repository and has the provider account and project tools you intend to use.
2. On the laptop, open **Settings → Environments → Linked environments** and choose **Link**. Select the workstation. If it isn’t listed, enter an address for the workstation that the laptop can reach.
3. If asked for a pairing code, open **Settings → Sharing & access → Authorized clients → Create link** on the workstation. Enter the code in the laptop’s pairing dialog. Keep it out of chat and shared notes.
4. Review the access level. A link from laptop to workstation lets agents on the laptop work on the workstation. Select **Also link … back** only if you want agents on the workstation to have access in the other direction.
5. Choose **Link** and check the connection status. If the workstation is offline, reconnect it before moving any work.

An agent’s access is limited by both the link and the thread’s permissions. A link to one computer does not automatically give access to computers linked beyond it.

## Inspect work without moving it

If an agent starts a task on the linked computer, open its thread link to follow the conversation in a read-only panel. Use **Connect to interact** to pair directly when you need to reply or open files. You can keep the original thread on the laptop.

## Prepare a thread to move

- Use a Git repository with at least one commit. Review the diff and new files. The move can include changes you haven’t committed and commits you haven’t pushed. Check for private material before you continue.
- Let the current turn and any subagents finish, or stop them deliberately. The thread must be idle.
- Ignored files such as a local `.env` stay behind. Check whether the project needs separate configuration on the workstation.
- Commit and push changed Git LFS content and any changes inside submodules first. Git LFS files arrive as pointers, so the workstation needs Git LFS and access to the trusted source to download them.
- If ADCode asks you to push a branch because the transfer is too large, review the changes and the remote before pushing.

## Continue on the workstation

Open the thread menu or command palette and choose **Continue on another machine…**. Select the workstation. If it has no matching project, **Add project and move** can clone the repository there. Check the target and confirm the move.

The thread opens in a new [Git worktree](/docs/multi-agent-worktrees-and-providers) on the workstation. Its copy on the laptop becomes read-only and points you to the new location. If the branch is already checked out on the workstation, ADCode leaves that checkout alone and may start the new worktree at a commit without a branch. Check the branch and diff before continuing.

## Check the move report

- **Messages.** For a long conversation, the most recent messages travel with the thread. [Export the chat](/docs/adcode-3-export-chat) before moving if you need a separate copy of earlier replies.
- **Subagents.** Their threads stay on the original computer. Read the move report for their results, branches and any work left behind.
- **Scheduled tasks.** Tasks that send to this thread stay on the laptop and turn off the next time they run. Recreate them on the workstation if you still need them.

## Disconnect the computers

Under **Linked environments**, choose **Forget** for the workstation. If it did not answer, open **Settings → Sharing & access → Authorized clients** there and revoke the laptop’s session. Check the reverse link separately if you enabled one. You can link the computers again later.
