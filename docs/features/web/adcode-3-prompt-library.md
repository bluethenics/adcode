---
slug: adcode-3-prompt-library
title: Save prompts, share a private project and use a room
description: Use the ADCode 3.1 prompt library, preview community plugins, share selected text files by invite and review a room excerpt before sending it to an agent.
section: ADCode 3
published: 2026-12-16
order: 21
related: adcode-3-review-a-project-brief, getting-started-with-adcode, adcode-3-team-on-github, adcode-3-account-and-earnings, whats-new-3-1
---

# Save prompts, share a private project and use a room

Open the paperclip menu beside your chat draft and choose **Prompt library**. This is the way to get **Add to draft**. You can also search the command palette for **Open prompt library**, or go to **Settings → ADCode account → Community → Prompt library → Open library**. From those two places, use **Copy** and paste the text into a chat yourself.

| Your goal | What gets shared |
| --- | --- |
| Save a prompt for later | **Save on this device** keeps the text in the local library. |
| Offer a reusable prompt to anyone | **Publish plugin** makes the prompt and display name public. People can copy and remix it. |
| Ask a few people to review a project | **Create private invite** shares a brief and any files you select. Anyone with the code can copy the project. |
| Ask your agent about a room decision | Review an excerpt, add it to a draft and decide whether to send it. |

Use the desktop app for **Plugins**, **Projects** and **Profile**. If you see only the local library, you can still save and copy prompts. If Community asks you to sign in, check the [ADCode account](/docs/adcode-3-account-and-earnings) you want to use.

## Save a prompt and try it

1. In **Saved**, choose **New prompt**. Give it a short title, such as “Check a bug report”. Use 3–60 characters for the title and 10–4,000 for the prompt.
2. Try “List the steps to reproduce the bug. Separate what happened from what was expected. Tell me what information is missing.” Choose **Save on this device**.
3. In **Saved**, choose **Add to draft**. Adjust the wording in chat, add the bug report and review the whole message before sending. To undo the insertion, delete the added text. Your saved original stays the same.
4. The text in **Saved** is read-only. To change a prompt you wrote, choose **Edit**, revise it and choose **Save on this device**. Use **Remix** to make your own version of a plugin prompt. To delete a local entry, choose **Remove → Remove from this device**.

Choose **Pin to chat** beside a saved prompt to put a shortcut above the message box. Click the shortcut to append the text to your draft. Pinning and inserting leave the draft unsent. Choose **Unpin from chat** in **Saved** to remove the shortcut and keep the prompt.

If the draft is busy or has changed, return to the intended chat and open the library from the paperclip again.

## Start from a template

In the prompt library, open **Templates** beside **New prompt**. Each starter opens editable text in **Prompt studio**.

- **Design review** asks the agent to check a user task on desktop and mobile. Name a specific screen and the action you want to test.
- **Continue unfinished work** asks the agent to compare the result with your last request. Use it in the thread that has the earlier instructions.
- **Batch checks** asks the agent to group independent read-only checks when practical. Add the checks you need and review any commands the agent proposes.

Edit the text, choose **Save on this device**, then use **Add to draft** when you’re ready. Selecting a template runs no commands. Publishing takes a separate review and confirmation.

## Try a community plugin

Open **Plugins**, optionally enter a search term and choose **Browse → Preview prompts**. Read each prompt before using it. Remove private details and instructions you don’t trust. You can copy an individual prompt, choose **Remix** to adapt a copy in **Prompt studio**, or choose **Install prompts** to save the listed prompts together on this device.

ADCode 3.1 can use the text of standalone prompt actions, prompt-based slash commands and skill instructions. Actions that need editor context are skipped. Scripts, hooks and servers stay disabled. If a plugin has no compatible prompts, there’s nothing to install. To remove an installed pack, find it in **Saved** and choose **Remove → Remove from this device**.

## Publish or withdraw a prompt

1. Open **New prompt**, **Edit** a local prompt or **Remix** one from a plugin. Choose **Review for publishing**. If you change your mind, choose **Keep private** and then **Save on this device**.
2. Enter a public display name, a description of 10–300 characters and a unique plugin ID. Use 3–48 lowercase letters, digits or hyphens, beginning and ending with a letter or digit. Start with a version such as `1.0.0`. To update your own plugin, reuse its ID with a higher version.
3. Read the title, text and description as a stranger would. Remove names, private links, keys and project details you do not intend to share. Check the review box and choose **Publish plugin** only if anyone may read, copy and remix it.

To withdraw a published plugin, open **Profile → Load profile → My plugins** and choose **Stop sharing → Withdraw plugin**. Removing a local copy leaves the public plugin available. Withdrawing it cannot recall copies others already have.

## Create a private invite

1. Choose **Projects → Share a private project**. Enter a display name, a title and a **Project brief** of 10–500 characters. If you select no files, the brief becomes `README.md`.
2. To include files, choose them manually. Expand each name to inspect its contents. Check for credentials, personal details and private links. **Clear files** returns to a brief alone.
3. Review the selection and check the confirmation box. Choose **Create private invite → Copy invite**. Send the code privately to the intended reviewers. Anyone who receives a forwarded code can use it too.

The file picker accepts up to 400 supported UTF-8 text files, up to 200,000 bytes each and 2,000,000 bytes combined. Examples include Markdown, plain text, TypeScript, Python, JSON and CSV. Files use their names without parent folders. Avoid names beginning with a dot and duplicates, even if only the capitalization differs.

A valid new selection replaces the previous list. If a selection fails, the earlier list stays in place. Check the names again or choose **Clear files** before creating the invite.

## Open, download or close access

Paste the code into **Projects → Invite code** and choose **Open invite**. Check the owner, version, brief and **Files**. To explore public projects, use **Search projects → Browse → Open project**.

**Download a copy** saves a ZIP of that version. The creator can see remix activity. Review the files before opening or running them. A downloaded copy stays separate from later changes.

Owners can reopen a project under **Profile → Load profile → My projects → Open project**. Choose **Replace invite → Confirm** to invalidate the previous code, then copy the new invite for reviewers who still need access. **Stop sharing → Confirm** removes the shared project. Neither action deletes downloaded copies. If an invite stops working, ask the owner for the current code.

## Work together in a room

For an existing room, enter a display name in the project’s **Room chat** section and choose **Join room**. Owners should use **Join room** too when returning to the current conversation.

To begin a new room, the owner enters a display name and a **Room task** of at least three characters, then chooses **Start room**. **Start new room** replaces this project’s existing chat and plan. Choose **Cancel** to keep them. Once the new room starts, reviewers can open the project invite and choose **Join room**.

- **Here now** shows recent presence while the room is open. Updates can take a moment. If updates pause, choose **Refresh**.
- In **Shared plan**, type a **New step** and choose **Add**. Set its status to **To do**, **In progress**, **Blocked** or **Done**. Choose another status to correct it.
- Use **Send to room** for a message other participants can read. The room shares the discussion and plan. Your local files and agent conversation stay separate.
- Reviewers can choose **Leave room**. Owners can choose **Back to project** to leave the room open, or **End room → End for everyone** to close it. Ending a room leaves the shared project available.

## Give an agent a reviewed excerpt

Choose **Review context for my agent**. The editable preview can include the room title and task, present members’ names and activity, the shared plan and the last ten messages. Keep only the lines the agent needs. Remove private names, invite codes and instructions you don’t trust.

Choose **Cancel** to discard the preview, **Copy** to paste it yourself or **Add to draft** if you opened the library from chat. Review the destination and the message before sending. The excerpt is a snapshot. Later room messages stay in the room until you choose to share them.

## Suggest a change and review it

As a reviewer, enter your display name on the project page and write a note under **Suggest an improvement**. Choose **Send suggestion**. If accepted, this note becomes a Markdown file under `suggestions/` in the shared project.

As the owner, open **Profile → Load profile → Suggestions → Review**. Check the author, paths and any **Before**, **After** or **Delete file** entries. Choose **Back** to leave it undecided, **Decline** to reject it or **Accept changes in shared project** to apply the proposed changes to the shared copy. Download the updated version if you want a new local copy.

Use **Refresh** on your profile to check sent and received suggestions, creator level, badges and activity. **Mark all read** clears the unread count. If a project changed during review, reopen it and check the current version before trying again.

Try the [two-person project review](/docs/adcode-3-review-a-project-brief). For changes that need a Git branch and repository access, see [Team on GitHub](/docs/adcode-3-team-on-github).
