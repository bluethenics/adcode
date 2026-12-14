# What ADCode Studio adds

Generated from `apps/web/src/adcode/featureTable.ts`. Edit the table, not this file.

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

### Sponsored cards that pay you

A small card now and then. Each one you see pays you a fraction of a cent.

**Why it is better.** It is the trade for free models: you see an occasional card, you get paid, and you can turn the cards off whenever you like.

1. Open Settings, then ADCode account, then Sponsored cards.
2. Choose how often cards appear: Off, Light, Standard or Max. The amount under each choice is a projection per hour, not a promise.
3. Dismiss a card with its close button. Hovering a card pauses its timer.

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
2. Scroll to OpenCode models and press Add to OpenCode.
3. Start a thread and pick a model from OpenCode. Press Update there after the model list changes.

### Several Claude Code accounts

Add a second Claude Code sign-in and pick which one a thread uses.

**Why it is better.** When one account hits its limit you switch to another instead of waiting, and work and personal accounts stay apart. Codex works too, but the app itself advises one ChatGPT account there.

1. Open Settings, then Providers.
2. Press Add provider, choose Claude, and press Next.
3. Give it a name in the Identity step, finish the Config step, then sign in to it.
4. Select that account from the model picker when you start a thread.

## Agents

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

### Team on GitHub (Labs)

Several people, and their agents, build one GitHub repository together: everyone sees who is here, what each person's agent is working on and which files it is changing, and what they finished.

**Why it is better.** The team is whoever can push to the repository, so there is no second account, invite or service to run. Status lives on its own adcode-team branch, one file per person, so two people saving at once never conflict and your checkout is never touched. Agents read it before every message and steer clear of files a teammate is changing.

1. Open Settings › Labs and turn on Team on GitHub, then press Open Team.
2. Pick a project that is on GitHub and press Start team (or Join team if a teammate already did). Git must know your name and email.
3. Invite people as collaborators on the repository on GitHub. Each of them turns on the same Labs switch and presses Join team.
4. Work as usual. When your agent starts a message your teammates see what it is working on; when it finishes they see what it did. The team chip at the bottom of the sidebar shows who is working right now.
5. Press Sync to share code: it commits your changes (files that look like secrets are never included), brings in what teammates pushed, and pushes your branch. If you and a teammate changed the same lines it stops, loses nothing and names the files.
6. Leave notes for everyone or one person, or ask your agent to. Press Leave to remove your file; turning the Labs switch off stops sharing without leaving.

Try saying: "Check who else is working in this repository, then tell me what to avoid."

## Editor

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

**Why it is better.** You get the same answers an IDE gives, from the real language server for your project, without leaving the chat window. Nothing runs until you press a key.

1. Click a word in an open file. Press F1 to see its type and documentation.
2. Press F12 to jump to where it is defined. A definition in another project file opens that file at the line.
3. Press Ctrl+Space (Cmd+Space on a Mac) for completions, then the arrow keys and Enter to accept one.
4. Press Shift+Alt+F to format the file as its language server prefers.
5. Press Ctrl+Shift+O (Cmd+Shift+O on a Mac) for the file's outline, then pick a symbol to jump to it.
6. Press Shift+F12 to list every use of the symbol, and Shift+Alt+O to sort and tidy the file's imports.

### File history and who changed this line

One key shows the commits that changed the open file, and names the commit and person behind the line your cursor is on.

**Why it is better.** You can see why a line looks the way it does without leaving the editor or opening a terminal. It reads your repository with git and changes nothing.

1. Open a file that is in a git repository and click the line you are curious about.
2. Press Shift+Alt+H. The strip under the editor says who last changed that line and when, then lists the file's recent commits. The commit behind your line is highlighted.
3. A line you typed since the last commit says so. A file git has not recorded yet, or a folder that is not a repository, says that instead.
4. Press Escape to close the strip.
