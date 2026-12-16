# Threads from older ADCode Studio versions

## From ADCode 2.9

On the same computer, open the installed desktop app and choose **Settings → Projects → Import projects and their threads → Open**. You can also use **Find my projects** during setup.

1. Choose your local environment. Select the folders marked **ADCode 2.9**. They start unchecked.
2. To include saved conversations beyond the main chats, select **Copy side chats** or **Copy team chats with participant names**. Both start off. Changing the folder selection resets both choices.
3. Choose **Start without an agent** to copy the selected chats without signing in. If you have already connected an agent, you can choose **Import … and start** instead.
4. Open **Settled** at the bottom of the sidebar to find your imported conversations. Select one to read it.

ADCode looks for existing folders from your 2.9 project list and recent folders. It checks up to 200 saved chat files per folder and copies the titles, dates and message text. A side chat copied from a team conversation needs both choices. Each copy stands alone. It does not join a team room or stay linked to a parent chat.

Attachments, tool output, provider sessions and credentials stay behind. Your original files are unchanged. Repeating an import leaves the copy you already have alone.

You can read a copied chat without sending a message. If you continue it, the agent you choose gets the earlier messages as context. If the original folder has moved or you cannot see a chat, keep the old profile and export the conversation from 2.9.

## From Studio V1

On your first V2 launch, ADCode Studio automatically copies your V1 database (`state.sqlite`) to `statev2.sqlite` in the same data directory and migrates it. V1 and V2 stay independent afterward (changes in one do not sync to the other), while settings, attachments, and workspace files remain shared.

## What migrates

- **Included**: Thread metadata (title, project, provider/model, modes, branch/worktree, archive/settle/snooze/pin state, linked PR), user/assistant messages, timestamps, and supported attachments. On desktop, first launch also copies V1 stashed prompts, drafts, layout, and theme (browser cookies/caches do not carry over).
- **Not included**: Live provider sessions, old run records, checkpoints/diffs, tool activity, approvals, and proposed plan history.

## Continuing a migrated thread

Sending your first message starts a fresh provider session using the [portable handoff budget](./portable-handoffs.md). Omitted text remains saved in the thread and readable by the agent, though for long or critical threads it's worth restating key constraints—or starting a fresh thread with a short summary.

## Keeping a recovery copy

To keep a readable copy, open the thread menu or right-click its sidebar entry and choose **Export chat**. Markdown is for reading, and JSON keeps each message's role and text in the ADCode 2.9 format. The download goes to the device you are using. Check the text for anything private before sharing it.

Exports include your messages and the assistant's replies. They leave out tool logs, workflow scripts and attachments. If the environment is offline or the transcript is too large to download, ADCode shows an error. For a full backup, stop the server before copying the `userdata` directory. The desktop app uses `~/.adcode-studio/userdata` by default, or `<base-dir>/userdata` if you chose another location.

If a migrated transcript is missing, inspect your backup read-only without pointing a server at it:

```sh
sqlite3 -readonly /path/to/recovery-copy/state.sqlite
```

```sql
-- List legacy threads
.headers on
.mode tabs
SELECT thread_id, title, updated_at
FROM projection_threads
ORDER BY updated_at DESC;

-- Print one transcript
SELECT role, text, created_at
FROM projection_thread_messages
WHERE thread_id = '<thread-id>'
  AND role IN ('user', 'assistant')
ORDER BY created_at, message_id;
```
