# What ADCode Studio adds

Generated from `apps/web/src/adcode/featureTable.ts`. Edit the table, not this file.

## Getting started

### Edit live dictation

Fix a word in chat while the microphone keeps listening.

**Why it is better.** ADCode keeps your corrections as new words arrive and skips automatic cleanup for that recording.

1. In Voice, choose a model on your computer or a connected environment. Turn on Advanced → Recognition → Streaming transcription.
2. Press the microphone in chat. When words appear, click a word and edit it while you speak.
3. Choose Stop to review the draft. Esc discards this recording. Send submits it.

### Bring over chats from ADCode 2.9

Copy saved conversations from selected local projects in the desktop app.

**Why it is better.** You can read the copies without an agent. Your original chats stay in 2.9.

1. In Projects, open Import projects and their threads. Choose this computer and select folders marked ADCode 2.9.
2. Choose Start without an agent. Open Settled to read your chats.
3. You can also select side chats and team chats. Keep your old profile for attachments and tool output.

### Choose how the desktop app updates

Manage update checks and release highlights separately in About.

**Why it is better.** You can pause background downloads and still see what changed after an upgrade.

1. Windows Setup and supported Linux packages offer Automatic updates. You choose when to restart.
2. Microsoft Store manages its own updates. For Portable, close the app and replace the file.
3. Turn off Tell me what changed to hide release highlights. Admin notices can still appear.

## Earn and spend

### Sign in and keep what you earn

Link a Google, GitHub or email sign-in so your earnings and credits follow you.

**Why it is better.** Without a sign-in your earnings belong to this device alone. With one you can use them anywhere and nothing is lost when you reinstall.

1. Open Settings and choose ADCode account.
2. Pick Continue with Google, Continue with GitHub, or Use email.
3. Google opens a browser tab. GitHub shows a code to type on GitHub's page. The app finishes signing in by itself.

### Invite people and earn from them

Get a personal link to send to other developers. You earn a share of what ADCode earns from the ads they see.

**Why it is better.** It comes out of ADCode's half, so the people you invite keep every cent of theirs. The page leads with who joined, and shows amounts exactly, never rounded to zero.

1. Sign in, then open Settings and choose ADCode account.
2. Under Invite and earn, press Copy link, or share it to X, Threads or email.
3. Were you invited yourself? In an account's first 14 days, paste the code or link in the box on the same page.
4. Choose whether your first name shows on your invite page. Turn it off to stay anonymous.

### Sponsored cards in chat

Eligible views of sponsored cards can earn you a share of ad revenue.

**Why it is better.** Match cards to the active local project, get general cards or turn them off. Service notices and updates stay available.

1. Open Settings, then ADCode account, then Sponsored cards.
2. Match cards to this project uses broad setup categories such as web or mobile. Ad requests exclude project names, paths, filenames, code and prompts.
3. Choose Off, Light, Standard or Max. Hourly estimates depend on demand and verified activity.
4. Dismiss a card with its close button. Hovering a card pauses its timer.

### Turn earnings into AI credits

Convert what the cards paid you into credits for the paid models, or withdraw it on the website.

**Why it is better.** Your attention pays for the models you use, so a heavy week of coding can cost nothing.

1. Open Settings, then ADCode account, then Earnings & credits.
2. Press Convert, choose how much to convert, and read the quote.
3. Confirm. The credits are added to your account balance.

### Delete your account

Remove your ADCode sign-in and data, after seeing exactly what you would lose.

**Why it is better.** Leaving should be as easy as joining. You see what goes, what is kept without your name, and any money at stake before you confirm, and nothing is deleted until you type DELETE.

1. Sign in under Settings, then ADCode account.
2. Press Delete account next to your name and read what you would lose.
3. Withdraw or convert any earnings first if you want them, then press Continue.
4. Type DELETE and confirm. If your sign-in is more than five minutes old you are asked to sign in again.

## Models and accounts

### OpenCode with free models

OpenCode with its own free models, plus the models on your ADCode account, and no API key.

**Why it is better.** OpenCode normally needs a key for every provider. Here its own free models just work, and your ADCode account adds more without a key.

1. Optional: sign in under Settings, ADCode account, to add the ADCode models.
2. Under OpenCode models, choose Add to OpenCode. If prompted, choose Install OpenCode.
3. When OpenCode is ready, start a thread and choose a model. Use Update to refresh the list.

### Several Codex or Claude Code accounts

Keep work and personal sign-ins separate and choose which account a new chat uses.

**Why it is better.** Use two Codex Pro subscriptions or multiple Claude accounts without signing out. Each account has its own history. ADCode Studio never switches accounts automatically.

1. Open Settings, then Providers.
2. Press Add account and choose Codex or Claude.
3. Give the account a name, then sign in with the intended provider account.
4. Select that account from the model picker when you start a thread.

## Agents

### Prompt library

Pin reusable instructions next to your draft.

**Why it is better.** You can adjust each request before sending it.

1. Open Prompt library from the attachment menu. Choose New prompt or Templates.
2. Save on this device, then choose Pin to chat. Use Unpin from chat to remove the shortcut.

### Private project rooms

Discuss a shared brief and plan in the desktop app.

**Why it is better.** You choose what reaches the agent.

1. In Prompt library → Projects, share a private project or open an invite. Anyone with the code can copy it.
2. Join the room. Review the context and remove private details before adding it to a draft.

### Skill shortcuts

Choose which skills appear in chat suggestions.

**Why it is better.** Hiding a shortcut keeps the skill installed.

1. Open Settings → Chat → Manage skills. Search by name or filter by source.
2. Choose Pinned, Last or Hidden. Choose Normal to undo it. Type $ in chat to see the list.

### Compare models

Try one request with two models in separate Git worktrees.

**Why it is better.** Each model gets its own copy of committed files.

1. Start a thread in a Git project. In the model picker, select one model and Shift-click another.
2. Check permissions and costs for both before sending. Review each thread separately.

### Codex goal budget

Set a token budget for one Codex goal.

**Why it is better.** You can track usage against the goal budget.

1. In a Codex chat, send a message without attachments. Try “/goal --budget 20000 Fix the failing tests”.
2. Check progress with /goal. Use /goal pause to stop work or /goal clear to remove the goal.

### A browser the agent can drive

A built-in browser beside your chat. Agents can open pages, read them, click and type, and record what they did.

**Why it is better.** The agent checks its own work in a real page instead of guessing, and you watch it happen in the same window you are chatting in.

1. Open Settings, then Browser.
2. Under Agent access, choose whether agents may use the browser.
3. Ask an agent to open your dev server and check a change. It can navigate, take snapshots, click, type and record.

Try saying: "Open the app in the browser, click through the new screen, and tell me what broke."

### Agents that use your desktop apps

On Windows, agents can see and use any app on your computer: read a window, click, type, scroll, and open or switch apps.

**Why it is better.** The agent can check work that lives outside a browser, such as a desktop app you are building or an installer. Move the mouse or type and you are in control again.

1. Open Settings, then Browser, and turn on Agent computer access under Agent access.
2. Start a new thread. To let the agent click and type, set the thread to Full access.
3. Ask the agent to use an app. A banner shows while it is using the computer.

Try saying: "Open Notepad, write a three-line packing list, and tell me what you see."

### One memory for every agent

Agents write down decisions and conventions, and every other agent in the project reads them.

**Why it is better.** Switching from Claude Code to Codex to OpenCode no longer resets what the project knows. The notes are plain markdown in your project folder, so you can read, edit and commit them.

1. Nothing to switch on. Agents in a thread have four tools: adcode_memory_context, adcode_memory_search, adcode_memory_read and adcode_memory_write.
2. Ask an agent to start with the project memory, or to record a decision when you make one.
3. Find the notes in .adcode/memory inside the project. Edit them like any other file.

Try saying: "Read the project memory first, and record any decision we make in this thread."

### Export chat

Save the conversation as a Markdown or JSON file on this device.

**Why it is better.** The file includes the messages, without attachments, tool logs or internal instructions.

1. Right-click a thread in the sidebar or open its menu and choose Export chat.
2. Choose Markdown to read the chat or JSON to process the messages in another app.

### Team on GitHub

Several people, and their agents, build one GitHub repository together: everyone sees who is here, what each person's agent is working on and which files it is changing, and what they finished.

**Why it is better.** GitHub access determines who can join. The adcode-team branch stores activity and notes, including notes to one person. Anyone with read access can see them.

1. Open Team in the sidebar, check the selected project and turn on Team.
2. Pick a project that is on GitHub and press Start team (or Join team if a teammate already did). Git must know your name and email.
3. Give teammates write access on GitHub and copy the joining instructions.
4. Work as usual. When your agent starts a message your teammates see what it is working on; when it finishes they see what it did. The team chip at the bottom of the sidebar shows who is working right now.
5. Check the branch before you confirm Sync. ADCode commits local changes, pulls updates and pushes that branch.
6. Open a teammate’s note as a draft and review it before sending it to your agent.

Try saying: "Check who else is working in this repository, then tell me what to avoid."

## Files and previews

### Problems in the file you are editing

A bar under the editor lists the errors and warnings a language server finds in your text as you type.

**Why it is better.** You see a type error before you run anything or ask an agent. It checks what is in the editor, saved or not, and each row jumps to its line.

1. Open a file from the file tree. A bar at the bottom of the editor shows its problems.
2. Click the bar to open the list, then click a problem to jump to its line.
3. If the bar says the server is not installed, it shows the one command that installs it. TypeScript, JavaScript, Python, Rust, Go, C and C++, Lua, Ruby, PHP, shell, YAML and Markdown are covered.

### Red underlines where the code is wrong

Words the language server flags get a wavy underline in the editor. Hover one to read what it says.

**Why it is better.** You see the exact word at fault while you type, not only a count at the bottom. It reads the text in the editor, so it works before you save.

1. Open a file of a language that has a server, such as TypeScript.
2. Underlines appear under errors and warnings a moment after you stop typing.
3. Move the pointer over one to see the message and its code.

### Hover, go to definition, references, completions, format and imports

A few keys ask the language server about the code under your cursor, and the answer shows in a strip under the editor.

**Why it is better.** Your project's language server can check code, explain symbols and help you edit without leaving the chat window.

1. Click a word in an open file. Press F1 to see its type and documentation.
2. Press F12 to jump to where it is defined. A definition in another project file opens that file at the line.
3. Press Ctrl+Space (Cmd+Space on a Mac) for completions, then the arrow keys and Enter to accept one.
4. In an empty file, use the completion shortcut to insert a template. In a quoted path, type ./ or ../ first to list files and folders. Neither needs a language server.
5. Press Shift+Alt+F to format the file as its language server prefers.
6. For automatic cleanup, open Settings → General → File editor. Turn on Organize imports on save or Format on save.
7. Press Ctrl+Shift+O (Cmd+Shift+O on a Mac) for the file's outline, then pick a symbol to jump to it.
8. Press Shift+F12 to list every use of the symbol, and Shift+Alt+O to sort and tidy the file's imports.

### File history and who changed this line

One key shows the commits that changed the open file, and names the commit and person behind the line your cursor is on.

**Why it is better.** You can see why a line looks the way it does without leaving the editor or opening a terminal. It reads your repository with git and changes nothing.

1. Open a file that is in a git repository and click the line you are curious about.
2. Press Shift+Alt+H. The strip under the editor says who last changed that line and when, then lists the file's recent commits. The commit behind your line is highlighted.
3. A line you typed since the last commit says so. A file git has not recorded yet, or a folder that is not a repository, says that instead.
4. Press Escape to close the strip.
