---
slug: adcode-3-organize-threads
title: Group threads and open a chat in its own window
description: Keep related threads together in ADCode 3.1, follow subagents, ask about a passage in a side chat and move a thread onto a second screen.
section: ADCode 3
published: 2026-12-15
order: 18
related: multi-agent-worktrees-and-providers, adcode-3-linked-environments, adcode-3-export-chat, adcode-3-voice-input
---

# Group threads and open a chat in its own window

Suppose one thread is fixing search, another is writing tests and a third is updating the help page. You can group all three under **Search update**, even when they belong to different projects. Grouping changes where you find the chats. To keep edits separate, give the agents [different Git worktrees](/docs/multi-agent-worktrees-and-providers).

## Start a group

1. Open **Settings → Labs** and turn on **Thread groups**. This beta setting applies to the selected computer across your devices. Turn it on for each computer whose threads you want to group. Agents there can also see and change groups.
2. On desktop or web, open the first thread’s sidebar menu and choose **Add to group…**. Look under **Organize** if you don’t see it immediately.
3. Enter **Search update** and choose **Create group**. For the next thread, choose **Add to group** and select **Search update**. You can also select several threads and right-click one to group them together.
4. To start another task, open the group’s **…** menu and choose **New thread in group**. Pick the project and computer if prompted. The new thread joins the group when you send its first message.

Select a group heading to collapse it. A dot can mean that work is running, a reply is unread or an agent needs you. Expand the group to check. Threads that are settled or snoozed stay in their own sections.

Use **Move to group** to move a thread or **Remove from group** to take it out. If every thread in a group is settled, reopen one before adding more. Typing the old name while the group is hidden creates a separate group. Turning **Thread groups** off hides the grouping on that computer. Turn it on again to bring the groups back.

## Find running agents

With **Settings → General → Working section** on, unpinned threads outside a group move to **Working** while busy. They come back to **Active** when they finish, fail or need your input. Grouped threads stay with their group.

Open the thread and expand the time the agent spent working. Select a subagent to follow its timeline. Use **Show more** to see the rest of the agents and **Show less** to shorten the list.

If you prefer a folder for each project, try **Settings → Labs → Boring sidebar (group by project)**. This setting applies to the current device. It groups active threads by project and hides the **Working** section. Switch it off to return to the usual layout.

## Ask about one part of a reply

On desktop or web, select a passage in an answer. Choose **Cite** to include the text in your next message. You can also cite a passage in an expanded plan. Select the pencil on the quote to add a comment.

To ask a separate question, select the passage in the answer and choose **Ask in side chat**. For example, select “the cache expires after an hour” and ask “Which test covers expiry?” The quote opens in a new draft. Review it and send the question there. Your main draft stays in place.

A side chat shares the original thread’s folder and permissions. Check before asking it to make changes. Find it again under **Side chats** in thread details or use **Add to chat** to bring the result back. If the action is missing, wait for the worktree to finish setting up and check that the host supports side chats.

## Attach a larger file

On desktop or web, a non-image file such as a video can be as large as 2 GiB when the environment runs on your computer or you connect to it directly over Tailscale. For other connections, the usual limit is 50 MiB per file. The environment may set a lower limit. Check that your agent can work with the file type before attaching a large recording.

## Review suggested replies

After a Claude or Codex turn, ADCode may suggest a next message in an empty message box. Press **Tab** or **Right Arrow** to accept the wording, edit it and send when ready. Press **Esc** to dismiss it.

Suggestions are on by default and use a request against your plan. Turn off **Settings → Threads → Suggest next prompt** on the relevant computer if you prefer to write each follow-up yourself. Restart an open Claude session for the change to take effect.

## Put a thread on another screen

In the desktop app, enable **Settings → Labs → Thread pop-out windows**. Open a thread’s title menu and choose **Pop out into window**. Move that window to another screen. You can follow its terminal and review the diff while using a different thread in the main window.

Settings, the command palette and the built-in browser stay in the main window. Choose **Return to main window** in the pop-out or **Bring back here** in the main window. Closing just the pop-out also returns the thread. The running turn and open terminals continue.
