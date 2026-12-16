---
slug: adcode-3-organize-threads
title: Group threads and open a chat in its own window
description: Adjust chat spacing and width, group threads, check agent status, open a side chat and move a conversation to a second screen.
section: ADCode 3
published: 2026-12-15
updated: 2026-12-16
order: 18
related: multi-agent-worktrees-and-providers, adcode-3-linked-environments, adcode-3-export-chat, adcode-3-voice-input
---

# Group threads and open a chat in its own window

Suppose one thread is fixing search, another is writing tests and a third is updating the help page. You can group all three under **Search update**, even when they belong to different projects. Grouping changes where you find the chats. To keep edits separate, give the agents [different Git worktrees](/docs/multi-agent-worktrees-and-providers).

## Fit more of a conversation on screen

Open **Settings → Appearance → Interface**. Try these settings separately so you can see what each one changes.

- **Compact chat** reduces the space between messages and keeps the text size the same. Turn it off or use its **Reset to default** arrow to restore the usual gaps.
- **Chat width** sets how wide messages and the message box can grow. Try **Wide** or **Full** on a large display. On a narrow window the difference may be small. Choose **Comfortable (default)** to go back.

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

Hover over a thread in the sidebar or a subagent in the list to see its details. ADCode automatically picks one of eight portraits for the model or named agent. Two agents can share an outfit, so check the name to tell them apart.

Buck glances aside while working and opens his mouth in a small O when waiting. A grin with closed eyes marks a completed subagent. If Buck looks worried, read the status and open the thread to see what needs attention. Review the result and run your tests before relying on it.

If you prefer a folder for each project, try **Settings → Labs → Boring sidebar (group by project)**. This setting applies to the current device. It groups active threads by project and hides the **Working** section. Switch it off to return to the usual layout.

## Check agent activity before you send

Open **Settings → Chat → Composer → Agent activity hints**. This setting starts on and applies to this device. Choose **Dismiss hint** to hide a single notice. Turn off **Agent activity hints** to hide all three kinds, or turn it back on in the same place.

- **Another chat is working in this folder.** Choose **Open chat** to check what the other agent is changing. The warning can appear for another active thread in the same project and checkout, even if it’s editing different files. Both agents can still edit. On an eligible new Git draft, choose **Use worktree** and check the base branch before sending. [Keep changes in separate worktrees](/docs/multi-agent-worktrees-and-providers).
- **The last reply may have stopped early.** A completed reply that ends with an English phrase such as “I’ll run the tests” can trigger this hint. Check the result first. **Add follow-up** appends a request to continue and verify the work. Edit it, delete it or send it yourself. The hint uses the reply already on screen and makes no model request.
- **An assistant is running in the terminal.** ADCode recognizes some running process names, such as `codex` and `claude`. It can miss wrappers and renamed commands. Choose **Review brief** to check the project and thread titles, branch and goal when available. Remove private details, choose **Copy brief** and paste it into the intended terminal yourself. Check the text before submitting it. The hint reads the process name and leaves terminal input and output alone.

## Ask about one part of a reply

On desktop or web, select a passage in an answer. Choose **Cite** to include the text in your next message. You can also cite a passage in an expanded plan. Select the pencil on the quote to add a comment.

To ask a separate question, select the passage in the answer and choose **Ask in side chat**. For example, select “the cache expires after an hour” and ask “Which test covers expiry?” The quote opens in a new draft. Review it and send the question there. Your main draft stays in place.

A side chat shares the original thread’s folder and permissions. Check before asking it to make changes. Find it again under **Side chats** in thread details or use **Add to chat** to bring the result back. If the action is missing, wait for the worktree to finish setting up and check that the host supports side chats.

## Attach a larger file

On desktop or web, a non-image file such as a video can be as large as 2 GiB when the environment runs on your computer or you connect to it directly over Tailscale. For other connections, the usual limit is 50 MiB per file. The environment may set a lower limit. Check that your agent can work with the file type before attaching a large recording.

## Review suggested replies

After a Claude or Codex turn, ADCode may suggest a next message in an empty message box. Press **Tab** or **Right Arrow** to accept the wording, edit it and send when ready. Press **Esc** to dismiss it.

**Suggest next prompt** is separate from **Add follow-up**. It starts on, and each prediction uses an extra cached request on your plan. Codex needs version 0.165 or later. Turn off **Settings → Threads → Suggest next prompt** on the relevant computer if you prefer to write each follow-up yourself. Restart an open Claude session for the change to take effect.

## Put a thread on another screen

In the desktop app, enable **Settings → Labs → Thread pop-out windows**. Open a thread’s title menu and choose **Pop out into window**. Move that window to another screen. You can follow its terminal and review the diff while using a different thread in the main window.

Settings, the command palette and the built-in browser stay in the main window. Choose **Return to main window** in the pop-out or **Bring back here** in the main window. Closing just the pop-out also returns the thread. The running turn and open terminals continue.
