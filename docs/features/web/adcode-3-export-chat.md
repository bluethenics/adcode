---
slug: adcode-3-export-chat
title: Save a chat as Markdown or JSON
description: Export a conversation from ADCode 3.1, choose a file format and check what the download includes before sharing it with someone else.
section: ADCode 3
published: 2026-12-15
order: 15
related: adcode-3-moving-from-2-9, adcode-3-multiple-accounts, adcode-3-team-on-github
---

# Save a chat as Markdown or JSON

If an agent helped you track down a bug, you can keep the explanation with your project notes. **Export chat** saves the messages from one thread, including the earlier ones you would usually have to scroll back to see.

## Download a conversation

1. Find the thread in the sidebar. If it lives on a different computer, connect to that environment first. Wait for the agent to finish if you want its complete answer.
2. Right-click the thread or open its menu and choose **Export chat**. You can also open the thread and search for **Export chat** in the command palette.
3. Choose **Markdown (.md)** to read the chat or paste it into a document. Choose **JSON (.json)** to process individual messages in another tool.
4. Open the downloaded file and check the title and the last reply. The filename usually contains the thread title and the export date.

The Markdown file puts your messages and ADCode’s replies under separate headings. JSON uses the same conversation format as ADCode 2.9. It includes the title, export time and a list of messages with a role and text.

## Check the file before sharing

ADCode leaves out attachments, tool logs, workflow scripts and messages still waiting to be sent. Text you pasted into a message or that an agent quoted in a reply can still contain private code, customer details or credentials. Read both sides of the conversation and remove anything the recipient should not see.

The file captures the conversation at the time you export it. Later replies stay in ADCode until you export again. The file does not include the project, terminal state or a running agent. To bring saved 2.9 chats into your sidebar, follow [Moving from 2.9](/docs/adcode-3-moving-from-2-9).

## If there’s no download

- **This chat has no messages to export.** Check for a sent message or a reply containing text. A draft or an attachment on its own won’t create a file.
- **Could not export chat.** Read the detail under the message. Check that the computer hosting the thread is still connected and try again. If the conversation is too large to export, copy the relevant exchange from the thread.
