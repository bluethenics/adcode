# Changelog

All notable changes to ADCode. Dates are the date the version was prepared; a version is
only public once its installers are attached to a GitHub release.

## 2.9.0 — 2026-12-06

- **Every chat on your phone.** Phone link lists the chats from every folder this computer works in, a group per folder: the folder open on the computer first, then the one used most recently, newest chat first. Fold a folder away, or press its + to start a chat there.
- **Work in several folders at once.** A new chat on the phone starts in the folder you pick, without changing what the computer has open, and each chat keeps working in its own folder - even when the computer opens another project mid-reply - so chats in different projects run side by side.
- **Free models first.** The model picker lists free models first, with a Free badge. Chips show only Free, Reasoning or New models (on Favourites, Free lists every free model you have), and a menu sorts by Name, Cheapest, Newest or Largest context. The phone's model list puts free models first too.
- **Usage, redesigned.** Your models are one aligned table, and Quota shows what is left of every Claude Code and Codex plan, with placeholders while it loads and a clear note when an account has no plan sign-in.
- **OpenCode's look.** OpenCode's desktop theme in both ADCode windows, with the Inter typeface shipped inside the app so every computer shows the same text. Sponsored cards follow the theme's quieter style.
- **More ways to earn.** When no advertiser card is due, ADCode's own cards fill the slot and pay a small amount per view, and a due card can appear in the place you just used - under a new chat, inside the Running now box, at the foot of the chat list, or after a long terminal command - instead of the corner.
- **Fairer earnings.** Ad views and clicks are checked on ADCode's servers, which keeps fake traffic from diluting what honest viewers earn and what advertisers pay for.
- Click anywhere on a plugin card, or an installed plugin's row, to open its details.
- With Help improve ADCode on, the app also says which features you found and whether connecting your own model worked - fixed names only, never keys, prompts or file contents. Turn it off in Settings at any time.
- The web version's Phone link loads without errors.

## 2.8.1 — 2026-12-04

- **Your computer, from your phone.** Phone link is redesigned: a Chats tab and a Computer tab, signal bars with the round trip in milliseconds, the computer's processor, memory and working chats, and every file a chat changed. It stays usable far away: replies arrive in bundles, and a connection that stops answering is noticed within seconds and reopened.
- **Full control from my phone.** Turn it on at the computer, in Phone link, to see the screen and run terminal commands from your phone. It is off by default, only you at the computer can turn it on, and switching it off stops anything still running.
- **Usage left for Claude Code and Codex.** Each signed-in account shows what is left of its 5-hour and weekly limits right now, and when each resets.
- **Folder and branch under the chat.** The message box shows which folder and git branch the assistant works in; click either to switch, or start a new branch. Also on the phone.
- Switching between long, busy chats is faster.
- The Tools menu fits short windows by growing wider, and its status lines are easier to read.

## 2.8.0 — 2026-12-02

- **Run agents in parallel.** Run in parallel starts several chats on one project at once; **Running now** (top right of the chat) shows each one live, and file claims stop two agents editing the same file. Chats can open as tabs.
- **Team on GitHub, rebuilt.** A project's GitHub repo is the team: everyone with push access is a member. Each person's agent sees what the others are doing, pauses before a file a teammate's agent is changing, and **Keep in step** pulls and pushes around every turn. Works in the web version too.
- **Several Claude Code and Codex accounts.** Add more than one sign-in for each and switch without signing out. **Connect a model** now has side tabs (Free models, Coding CLIs, Accounts, API keys) and one search over all of them.
- **Edits read like Claude Code.** Every edit shows +N −M and its changed lines, and a finished turn keeps its edits in view after it folds. The chat list is laid out like Claude Code's, with chats grouped by project folder.
- **Code mode.** The agent can run one short script that calls many tools, instead of many separate tool calls, using fewer tokens.
- **Plugins like Claude Code's.** Richer plugin manifests, a page per plugin, marketplaces, and your OK before a plugin's code runs.
- **Settings you can search, reset and move**, including editor and AI options that used to be fixed.
- **Appearance:** save and share looks, Reset to original, choose the interface font and the code font, a neutral near-black Dark (Midnight keeps true black), calmer tooltips and smoother switches.
- **Delete your account** from the app, the website or the web version.
- **Safer sending:** a warning for hidden characters in pasted text, Ctrl+Enter to send now, Ctrl+F to find in a chat.
- **Agent flow cards** show each agent's live status, with give a task, pause and stop.
- Agents can see attached images, stalled turns carry on by themselves, and each project has one preview.
- Phone link: control the desktop and answer its questions from your phone.
- The model list shows free models first, then daily-credit, then paid.
- Changing project switches the current window; a new window opens only when you ask.

## 2.7.1 — 2026-11-27

- Attach more than pictures and text: **PDF, Word, Excel, PowerPoint and OpenDocument files** are read into text on your computer, so every model (and OpenCode, Claude Code and Codex) can use them. **Right-click in the message box** for Cut, Copy, Paste (screenshots and copied files attach, like Ctrl+V), Paste as plain text and Attach files. Unusual code and config files (Dockerfile, .env, .vue) are read as text.
- **/btw side chats only answer.** They no longer carry on the main chat's task: they are read-only, on every model and coding CLI, and the pictures you attach (and the main chat's latest ones) go with the question.
- **Closing ADCode mid-task keeps the output.** What the assistant has written and the steps it took are saved as it works; reopen the chat and press Continue. A chat that is still working shows "Working" at once, and a long one says "Opening this conversation…" instead of a bare prompt.
- **Usage shows exact daily bars** instead of a curve that smeared a busy day across its neighbours, and each day says how much was re-read from cache. Removed connections and "Codex CLI (CLI)" are named properly.
- **A cleaner Earnings panel**: the balance is never clipped, details read as one list, and "Turn on ads" appears when ads are off.
- **Message times** show the clock time instead of "just now", and **Read the whole conversation** is no longer cut off at the left edge.
- **Buck at work**: the dot box at the foot of a working turn is now Buck, doing something different with each changing word ("Marinating", "Untangling").
- The Edited files card no longer shows "+0 −0" for files that only differed in line endings.

## 2.7.0 — 2026-11-26

- **Choose what Move in imports.** Before scanning, pick which tools (Claude Code, Codex, OpenCode), how far back, how many per tool, and whether only the project open now. **Scan a folder** brings in sessions from another computer or ones a teammate sent you. Then search the list, filter by tool, hide ones already imported, sort four ways, and **Preview** the first messages of any conversation before you bring it over. Conversations you imported before are marked and start unticked; choose to update them or leave them alone, and keep every message or only the latest 200 or 50. Long imports count up as they go, and your choices are remembered.
- **No more "Checking your account" flicker.** The sign-in gate no longer flashes up on every launch for a returning, verified account, never reopens on its own account-change announcement, and a dropped connection no longer asks someone already verified to confirm their email.
- **Usage, and a hundred working words.** The sidebar's Included AI row is now **Usage**. While the assistant thinks or writes, the working line picks from 100 words, each in its own colour that shimmers across it and pops in as it changes (still under reduced motion).
- **Coding CLI work reads like ADCode's own.** Claude Code, Codex and OpenCode tool calls show as ADCode's own rows - Run command, Edit file, Read file - and a CLI turn gets the same Undo and diff in Changes as a native turn.
- **Each chat keeps its own model,** so choosing a model in one chat no longer moves another mid-task, and switching chats lands at the newest message.
- **Team projects connect to GitHub** from the team panel, with errors you can see.
- **Pay per card by country.** A sponsored card pays at the rate for the country you are in; Earnings shows yours. Imprezia now fills cards beside Zeekend.
- **Safer ads.** Partner cards pay only accounts with a confirmed email (Earnings says so until you confirm yours). Accounts that look like ad farming are held for review, with nothing taken away. A banned account is refused everywhere and told why. A new advertiser's first ads are looked at by a person before they show. The Imprezia relay refuses other sites and has an overall ceiling.
- **For administrators: Ad safety.** Pause or resume any ad network at once, see the alerts behind every automatic pause, choose who advertises without review, choose whether cards pay unverified accounts, and release earnings held during a partner's review - one account or all.
- **Codex streams, and asks.** Codex chats used to show nothing until the whole answer was ready, and a command that needed approval simply failed. ADCode now talks to Codex through its app-server protocol, the one its IDE extension uses: the answer appears word by word, Stop interrupts the turn without restarting Codex, a follow-up starts answering in about two seconds, and when Codex wants to run something outside its sandbox (the network, a folder outside the project) it asks you in ADCode's dialog - Allow, Allow for this chat, or Deny. Full access still runs it without its sandbox and asks nothing.
- **Coding CLIs ask you instead of giving up.** When Claude Code wanted to run a command its accept-edits mode does not cover, it refused by itself and then told you to approve a prompt ADCode never showed. OpenCode, Gemini CLI, Copilot and the other ACP agents did the same for commands, deletes and moves. Now ADCode asks you in its own dialog - Allow, Allow for this chat, or Deny - and the working line says it is waiting for your answer. Allow for this chat is kept to that chat's running agent; nothing is written to the CLI's settings files. Full access still asks nothing.
- **Long chats cost far less.** The open file, cursor, selection, preview and running commands used to sit in the system prompt, ahead of the whole conversation. Providers cache a request by its beginning, so every message sent after the cursor moved paid full price for the entire history again. That context now travels inside the message, and only when it changed, so the history stays cached from one message to the next.
- **Fewer tokens through coding CLIs.** ADCode no longer pastes its own instructions (up to 8,000 characters, including advice about tools the CLI does not have) into every message it sends to Claude Code, Codex or an ACP agent. Each copy stayed in the CLI's history and was paid for again on every later request.
- **Outside agents know when to use ADCode's tools.** The tool bridge now tells Claude Code, Codex, OpenCode and other agents what its tools are for: look at a page with view_page before saying it works, show the app with open_preview, and use ADCode's feature and connector tools instead of telling you where to click.

## 2.6.5 — 2026-11-23

- **Free DeepSeek for new accounts.** While the promotion runs, the first verified accounts get free usage of DeepSeek (direct), claimed by their first request to it or with Claim free usage on the AI credits page. It is spent before any paid credits and only on DeepSeek, and the meter beside the message box shows what is left. Keep sponsored cards on, and once your earnings reach the minimum, turn them into credits from Earnings to keep going.
- **Long agent sessions keep going.** Included AI no longer refuses a conversation past 1,000 steps, or one sent the way OpenCode sends it, with "could not read this conversation". A conversation that does grow too long now offers Compact and carry on.
- **Fewer stuck edits.** When a whole-file edit is cut off at the reply limit, the assistant is told to write a short version and extend it, instead of repeating the same call. A plan with two steps marked in progress keeps the first one going rather than being refused.
- **Clear finish pages.** Signing in with Google or GitHub, connecting a service, confirming an email and finishing a purchase now end on one consistent card that says which account and service it was.
- **On the web:** a calmer phone layout with an Android-style account screen, an Agents tab built for phones, earnings you can turn into credits, smaller notices, "Loading models…" instead of "Connect a model" while the list loads, and the app opens straight away and stays fast on repeat visits.

## 2.6.4 — 2026-11-22

- **More coding CLIs, and faster follow-ups.** Besides Claude Code, Codex, OpenCode and Gemini CLI, the Coding CLIs tab now connects GitHub Copilot CLI and the agents that speak the Agent Client Protocol - Cursor Agent, Qwen Code, Kiro, goose, Kimi, Droid, Cline and others once they are installed. Each chat keeps its agent running, so a follow-up starts answering in a second or two instead of waiting for the CLI to start again (Claude Code went from 5-9 s to about 1.6 s), and the words appear as they are written.
- **Smoother answers.** A long answer used to be redrawn whole many times a second while it streamed, so it slowed down as it grew and you could not select text until it finished. Finished paragraphs and code blocks are now drawn once and kept; only the line being written changes.
- **A word for what it is doing.** While the assistant thinks or writes, the working line shows a changing word instead of a fixed label; a running tool, a pause for a limit or a stop keeps its own plain label.
- **Open a project from GitHub.** Run Open a Project from GitHub to clone one of your repositories and open it.
- **ADCode on the web is back,** at web.bluethenics.com - and it is the same assistant as this app: models, helpers, plans, usage and slash commands, running inside your browser tab with nothing installed and no cloud computer to wait for. Open a repository from GitHub, let the assistant read and change it, see every change in Changes, and send them back as a pull request; your branch is never written to directly. Static sites preview right in the tab. Chats, settings and your own API keys stay in that browser. It has a phone layout with the message box at the bottom, and sponsored cards earn there as on the desktop. Running commands, a terminal and dev servers still need this app.

## 2.6.3 — 2026-11-20

- **OpenCode no longer stops half way without a word.** In a chat, OpenCode cannot ask you anything, so when it needed permission - a file outside the project, a loop it suspected - it turned itself down and ended the turn silently. ADCode now says what it wanted and how to go on: turn on Full access for the chat (which passes OpenCode its own `--auto` switch) or allow it in OpenCode's settings, then say continue. Tool calls that failed now show as failed instead of looking finished.
- **ADCode's tools no longer time out from OpenCode after a minute.** OpenCode gave up on any ADCode tool after 60 seconds - a page audit, or a confirmation you had not answered yet. It now waits as long as ADCode lets a tool run.
- **No more silent minutes.** OpenCode streams its thinking, and any coding CLI that says nothing for 15 seconds shows "still working" on the working line, so a thinking model no longer looks stuck.
- **CLI turns start sooner.** A message to Claude Code, Codex, OpenCode or Gemini CLI no longer waits for ADCode to re-check every CLI's version and model list first; it uses the last answer and refreshes in the background. After ten quiet minutes this used to add up to 30 seconds before the CLI even started.
- **Continue picks up where the CLI stopped.** After a failed or stopped turn, the next message resumes the CLI's own session - with everything it had read and run - instead of starting over from a transcript.
- **Chats no longer get mixed up.** A message sent while another chat was still opening, or from a second window, could land in the conversation you had just left - including a team chat's message being answered as a solo one. Every message now names the chat it was typed in. Each chat also keeps its own CLI session and works in its own project, so two chats that began with the same words no longer share one.
- **Always allow.** When an agent rule asks before a step, the dialog now offers Always allow: ADCode adds the narrowest rule that covers it - `run_command(npm test*)`, a file's path, a site's domain - to the project's `.adcode/settings.json`, keeping your comments, and shows the rule before you press it.
- **Hooks that decide.** A preToolUse hook now runs before anyone is asked, and can answer in Claude Code's JSON form: allow a step without the question, deny it with a reason, insist on asking, or rewrite its input (checked against your rules again). A hook's allow never lifts a deny rule. A new userPromptSubmit hook runs before each message: exit 2 stops it, and whatever it prints is added to the AI's context.
- **A project in each window.** Opening a different folder while a project is open - Open Folder, a recent folder, the Projects panel - now opens it in a new window, and this one keeps its project (Close Folder first to switch in place). File > New Window opens an empty one. Each window has its own file tree, terminal, source control, problems list, language servers and chats, and its title names its project; the assistant in one window never reads or edits the other. One app underneath: settings, account and sponsored cards are shared and counted once. The live preview still runs one at a time.
- **Agent files.** Describe a helper in a Markdown file - name, when to use it, which tools it may use, its instructions - in `.adcode/agents/`, and the chat can hand it work. Claude Code's `.claude/agents/` files work as they are, in the project and in your home folder. A project's agent always runs on your chat's own model, so a cloned repository cannot send your work, or your bill, to a model you did not choose. Run AI: New Agent File to start one.
- **Turn ad earnings into AI credits, instantly.** In the earnings card, Convert to AI credits moves any amount from $0.50 up (up to $1,000 a day) into your AI credit balance at $1 of credit for every $1 earned. You see both balances before and after, confirm once, and the credit is there at once; it cannot be undone. It needs a verified email. Withdraw on the website opens your payouts page.
- **The chat can build agent flows.** Ask "make a flow where one agent plans, DeepSeek codes and a read-only reviewer checks, and turn it on for this chat": the chat drafts the flow, shows every agent, model and link in a dialog, and saves it when you confirm. It can also edit, rename, share, switch off and delete flows, open recent projects, show your earnings and convert them (always confirmed). Full access stays yours to switch on.
- **Help improve ADCode now also tells us what went wrong.** With the switch on (Settings › Privacy, on by default), ADCode also reports fixed signals about your experience, linked to your ADCode account: first launch, first project, first AI answer that worked, each day you use it, and what went wrong - a failed AI request with an error word such as auth or network, a CLI agent that stopped part way, a limit screen, No API key, a sign-in dead end, a slow first answer, a crash, a failed update, and how each session ended. Never code, prompts, replies, paths, file names, error messages or chat text: every name and code comes from a fixed list, and the server refuses anything else. Raw signals are deleted after 90 days. Switching it off stops everything and deletes what was not sent yet. The [privacy policy](https://adcode.bluethenics.com/privacy#usage-statistics) lists every signal. A one-time notice says so when you update, with Turn off one click away.

## 2.6.2 — 2026-11-18

- **A slow model no longer leaves you waiting.** If an included model has not started answering after a minute, the task switches to another included model and says so. Measured over three days, the slowest included model took 37 seconds to start at the median and 4.5 minutes for one request in ten, and a third of its turns were cancelled by the person waiting.
- **No more "4 chats are already working".** A message sent while every slot is busy waits its turn and starts by itself as soon as one finishes; Stop takes it out of the line.
- **Agent flow.** A new Flow page: draw a team of up to 50 agents - Thinker, Coder, Reviewer, Tester or your own - connect them, and the chats you choose work through them. Coding goes to the agent that takes coding, its work to the reviewer. Drag to move and connect, click to edit name, role, shape, colour, model and instructions, try a message to see who takes it over, and share the whole setup as a link.
- **Mods, from the chat.** Ask the assistant to change ADCode itself - a theme, a chat command, a small panel - and it builds a mod, lists what it changes, and applies it once you confirm. Ask again to adjust, switch off or remove it.
- **Solo and Team.** A switch above your conversations: Team shows only the sessions of the shared projects you belong to, Solo your own chats.
- **Build with your team in the real chat.** A team chat now opens in the same chat as your own - composer, model picker, tools and build cards - with the people, Invite and AI replies above it. Everyone is named, teammates on the left; with AI replies on (or @ai), the AI builds what was asked right there, and everyone sees the answer and who asked. Teammates' messages arrive within seconds.
- **Searchable dropdowns.** The menus in Agent flow, Tools, the agent dialogs and the conversation sort are ADCode's own: type to filter long lists like models, grouped by connection, with a tick on the current choice and full keyboard control.
- **Sort and pin conversations.** Order the list by recent activity, newest, oldest, name or length, and pin the chats you keep coming back to.
- **A redesigned Agents board.** Each box leads with a status chip and timer, shows what the agent is doing with a moving bar while it works, and keeps edit and delete out of the way until you need them.
- **Coming back is easier.** The Continue card says why a conversation is worth reopening - it is waiting on your answer, or your last message never got one - and a run of days shows in the greeting.
- **Cancelling a plan is easy to find.** The account menu's plan button now reads Manage or cancel plan and opens the subscription controls; the support page explains it in English and Russian.
- **Saved chats stay saved.** Conversations are written to a new file and then moved into place, so a crash mid-save can no longer leave an empty file; chats filed under an older spelling of the project folder are found again, and Clear all asks before it deletes a project's history.
- **The model picker opens at once.** With Claude Code, Codex or OpenCode installed, the picker no longer waits up to a minute and a half for each tool to list its models: it shows the last known list straight away and fills in the live one when it arrives.
- **Look around first.** The sign-in screen offers "Look around first - sign in later"; included AI still needs a verified account.
- **Website**: a new guide, [What's new in 2.6.2](https://adcode.bluethenics.com/docs/adcode-2-6-2-teams-and-agents), walks through team chats, Agent flow and mods step by step.

## 2.6.1 — 2026-11-14

- **The same work for 44% fewer billed tokens.** Every request in a message now keeps the provider's prompt cache: the project context is read once when the message starts instead of changing under the conversation, rarely used tools travel as one line each until the assistant asks for them, and file reads or command output it no longer needs are replaced by a one-line note in batches small enough that the cache still hits. On a measured 23-step task ADCode sends 20% fewer tokens and the provider bills 44% fewer; one message may also run 100 steps instead of 50, so a long task finishes instead of stopping half done. Nothing to switch on.
- **Sponsored cards from Zeekend only.** Under AI replies, in sponsored notifications and on Phone link, every card now comes from Zeekend; Imprezia is no longer used. Notifications keep exactly the frequency you chose, follow each other without dead time, and back off after an empty answer. Every Zeekend card you are shown credits you $0.002.
- **Three plans, monthly or yearly.** Builder $19, Pro $39 and Max $149 a month give 580, 1,190 and 4,500 credits every day on every hosted model, premium ones included, with two months free when paid yearly. Cancel any time and keep the plan to the end of the period you paid for; a plan bought before 6 November keeps its allowance until it ends.
- **AI credits in any amount.** Add any whole amount from $5 to $1,000 instead of picking a fixed pack. Credits never expire and pay for each model at its listed price.
- **Full access.** Click the permissions pill at the foot of the message box (it reads Auto or Review) and choose Full access when you want a job done without dialogs. It applies only to the agent turn you started, is off by default and at every launch, the assistant cannot turn it on, and the tool bridge never inherits it. A red shield stays visible and takes it back in one click; switching it off brings the dialogs back for the rest of a running turn.
- **Task agents.** A saved agent can run helper work on its own provider and model, so a strong model can lead while a cheaper one writes the boilerplate. Ask in plain words ("use DeepSeek for all coding work") and the chat sets one up after you confirm; each helper's usage is charged to the model that ran it.
- **A Browser panel that works like you do.** The assistant now moves the pointer, clicks, types and scrolls in the tab you see, takes a screenshot to check the result, and refuses password and card fields. You can watch every step and take over at any time.
- **Phone link and partner notifications.** The phone page shows more of each chat, and partner notifications pace themselves from the frequency you chose instead of a fixed timer.
- **Website and servers**, already live for every version: the rebuilt pricing page with a plan finder and any-amount credits, Buck answering questions in the corner of the site, Zeekend-only cards across the site, and public reports on ADCode's token use against Claude Code, Codex, OpenCode, T3 Code and DeepSeek Harness.

## 2.6.0 — 2026-11-13

- **Sleep or shut down when the work is done.** In the chat box, open Tools and choose **When done** (or type /sleep): pick Sleep, Hibernate, Shut down or Lock, for the next time only or every time. Once every chat has finished, a one-minute countdown you can cancel shows over the window; pressing Stop yourself never triggers it, and open files are saved before a shutdown.
- **Chat from your phone.** Tools > **Phone link** (or /phone) shows a QR code: scan it, sign in, and the phone opens this computer's chats. Read and follow replies live, start chats, press Stop, switch the model, and set what happens when the work is done. Your computer does the work and must stay on; the relay passes messages and keeps nothing. The phone page installs like an app.
- **A Browser panel you and the assistant share.** Real tabs and sign-ins beside your code; hand the assistant a web task and watch it work in the same tab. Downloads, pop-ups and device permissions are refused; switch the assistant's access off in Settings.
- **Move in.** Use the coding CLIs you already pay for (Claude Code, Codex, OpenCode, Gemini CLI, Freebuff) as models, and import conversations from those tools and from Claude or ChatGPT exports, filed under their projects.
- **Apps.** Plugins > Apps connects 77 apps through Composio, with search and categories.
- **Live rooms know each other.** Every member's assistant sees who is online, what the others are doing, the plan, notes and reserved files. Artifacts can be private, shared by code, or opened as a live room.
- **Buck, a welcome tour and a fuller Usage report.** ADCode's mascot greets you in a short optional tour; Usage adds per-model speed, cost per request, who paid, a trend chart and a weekday pattern.
- **Tool bridge.** Other agents can use ADCode's own tools through a local, key-protected MCP server (Settings > AI > Tool bridge).
- **Sponsored cards that stay out of the way.** The card above the message box no longer covers the conversation: it takes its own room, lines up with the box, and a new card fades in over the old one. Cards from ADCode's ad partner Zeekend now have a softer look.
- **Smaller things.** Export a conversation as Markdown or JSON; replies can carry link buttons; an optional chime when a long task finishes; tidier tooltips and dialogs; a sharp taskbar icon on Windows; PowerShell commands that redirect errors keep the program's exit code.
- **Website and servers**, already live for every version: no subscriptions, every model priced on the pricing page, and an AI models page where providers submit models for review.

## 2.5.1 — 2026-11-06

- **Sponsored cards are now on by default.** Sponsored cards under AI replies and sponsored notifications from ADCode's ad partner are switched on for everyone who has not turned sponsored messages off. A one-time card at the bottom right says exactly what each partner receives (your message and the reply for cards, only open language names for notifications), with **Turn off**, **Settings** and **OK**. Both switches stay in Settings > Ads.
- **Sponsored cards come into view.** A card that arrives under the last reply now scrolls into view while you are at the bottom of the chat, instead of waiting below the edge. Partners only count a card you can see.

## 2.5.0 — 2026-11-05

- **Plugins, add-ons and shared projects.** Plugins in the Vibe sidebar browses eight plugins made by ADCode and a community directory; each lists everything it adds before install, and switching it off restores every setting it changed. Add-ons put small sealed panels (usage meter, quick prompts, Git at a glance, focus timer) in the chat, sidebar or status bar with no internet or file access. The Studio writes, tries and publishes plugins, with the assistant if you like; plugins have their own settings and installable versions. Artifacts shares a project for others to remix and send improvements you review line by line.
- **Three plans.** Builder $9 (300 credits a day), Pro $29 (975) and Max $59 (2,000 fair-use credits a day on every hosted model, premium included); Free gets 140. A one-time $3 Starter top-up. Max never spends purchased credits, and its checkout no longer fails.
- **Sponsored cards matched to the conversation**, off unless you turn them on: one card under an AI reply, from Zeekend first and Imprezia if Zeekend has none. **Sponsored notifications from ADCode's ad partner**, also off by default, let Imprezia fill an empty sponsored message within your schedule and daily limit. Partner cards are shown exactly as the partner's SDK draws them.
- **Feedback you can see.** Settings rows say Saving…, Saved or Not saved, so a failed change no longer looks like one that worked.
- **CLI.** Typo suggestions, piped input, clean output when redirected, and Tab completion.
- **Help improve ADCode** (Settings > Privacy) sends daily feature-use counts only: names and numbers, never code, prompts, files or your account. Switching it off deletes anything not yet sent.
- **Website and servers**, already live for every version: an advertiser page at /advertisers with live network figures, a Model providers page where providers apply, one bill per ad serve and outcome, advertiser and wallet top-ups charged in USD, and an update link for editors too old for paid models. Admin > Ad networks takes Zeekend's and Imprezia's live keys in one step each.

## 2.4.13 — 2026-11-03

- **Fork chats.** One conversation can split a job into visible fork chats that work at the same time, already know the conversation, and message each other and the main chat. The assistant forks independent multi-step work by itself and says which forks it started; turn this off in Settings > AI > Fork chats on its own. Fork with the Fork button, a conversation's menu, or AI: Fork This Conversation. History shows each family as a tree. A wait for forks returns after ten minutes with their progress, so a stuck fork never holds the main chat.
- **Credits that say what is happening.** Running out of today's credits pauses a task until the refill instead of failing, and the card says when, with Upgrade plan and Buy credits to keep going now. The composer meter shows credits spent, not credits held for a reply in progress, so it no longer plunges and recovers. A credit shortfall is no longer called a conversation that is too big.
- **Ways out of dead ends.** Unsaved files that stop the assistant mid-task offer Save all and continue. Custom providers that fail their connection check explain the likely cause: the address and a missing /v1, the model name, or the key. A retired model's card names the provider's replacement, and Ollama's context-size error names the setting to raise. An older paid plan is no longer told it is out of credit. A sign-in that shared no email address can add one and verify it.
- **Sign-in and first run.** ADCode asks you to sign in with Google, GitHub or email and confirm your email when it first opens, then offers a short first-run tour. A returning, verified account goes straight in.
- **More room on smaller screens.** AI usage scrolls as one, with the range tabs pinned at the top. Under 900 pixels tall, the sidebar's links fold into one row of icons, so chat history keeps its space.
- **New tags.** Models and features added in the last 45 days are marked New in the model menu, Connect a model and the Feature library.
- **Smaller changes.** Join Discord shows Discord's icon. "1 chats are already working" now names the busy chat. Buy actions say credits, not tokens. Starting or joining a live session is paused; a session already running can still be managed and left.

## 2.4.12 — 2026-11-03 (build withheld)

- Tagged but never built: the release check found a high-severity advisory in the re2js regular expression library. 2.4.13 ships the same changes with re2js updated to 2.9.1.

## 2.4.11 — 2026-11-01

- Wait for the previous AI turn to finish before retrying or continuing; Stop also cancels a pending retry.
- Support secure browser-based Google sign-in when a build has no embedded desktop credential.
- Show daily cost credits, Max and Unlimited allowances, and saved purchased balances consistently with the new plans.
- Reserve space for selected debug logs in problem reports and keep overlong text available to edit.

## 2.4.10 — 2026-10-30

- Share online projects that remain available after the owner closes ADCode. Each member has separate chats and AI usage.
- Include 3 owned online projects on Free; active paid plans allow more. Joining a friend's project does not use an owned slot.
- Recover through multiple busy models, with additional provider backups for paid plans at the original credit rate.
- Show a clear sign-in prompt in the project sharing panel.
- Keep website sign-in configured when building from a fresh checkout.

## 2.4.9 — 2026-10-30

- Share online projects that remain available after the owner closes ADCode. Each member has separate chats and AI usage.
- Include 3 owned online projects on Free; active paid plans allow more. Joining a friend's project does not use an owned slot.
- Recover through multiple busy models, with additional provider backups for paid plans at the original credit rate.

## 2.4.8 — 2026-10-30

- Share GitHub projects live and improve included AI recovery.

## 2.4.7 — 2026-10-30

- Use paid models with prepaid ADCode dollar credits, with clear model prices and an available-balance display.
- Open paid-credit top-ups when the dollar balance is too low; show included allowances separately.
- Refresh shared-allowance help and update a vulnerable dependency.

## 2.4.6 — 2026-10-30

- Refresh help for shared included allowances.
- Link paid balance errors to dollar credits.
- Support prepaid model credits and shared allowances.

## 2.4.5 — 2026-10-30

- Support prepaid model credits and shared allowances.

## 2.4.4 — 2026-10-28

- Check the installed update in the profile ADCode actually uses.
- A full-window admin with an Ads group, and an advertiser sign-up that says the price.
- Run enabled tools without asking, and sign in to OAuth MCP servers.
- Show what is left of an allowance as a percentage.
- Tools menu rows, Tagflow/Heabsy usage split, plan in the account panel.
- Give Settings room - bigger window, grouped rows, no hover on rows.
- Settings in sections, and an admin panel that opens instantly.
- Type the restarted stream's read without the DOM lib; record the 27 October report triage.
- Limit card, one-click update in the title bar, Lucide icons, and report fixes.
- Ask the provider again when a stream fails before its first token.
- Deliver Imprezia Chat Ads, and let the admin choose pay per view or per click.
- Purchase receipts, advertiser welcomes, live status candles and day-over-day analytics.
- Add a custom connector by name and URL, and publish the October feature docs.
- Publish clear AI pricing and plan discovery.
- Separate command results from Windows initialization diagnostics.
- Use the supported Next 16.4 Cloudflare adapter.
- Keep unpublished improvements in the next release notes.
- Reuse the assisted launch function without duplicate macro state.
- Provision Electron once before parallel GUI verification.
- Check the Changes badge correctly in clean release checkouts.
- Update release dependencies to audited patched versions.
- Prepare repeatable daily releases and verify installed upgrades.
- Show installation progress and reopen after explicit updates.
- Include reviewed account and recovery report fixes.
- Finish cancelled requests and preserve valid AI stream endings.
- Announce new updates and protect every window before installing.
- Finish interrupted AI streams without breaking the response bridge.
- Recover settings saves in virtualized Windows folders.
- Complete AI plans, provider connections and report recovery fixes.
- Subscribers get their plan's weekly allowance; views publish plans.
- AI plans - subscriptions, gifts, boosts, promo codes, invites.
- Store contract for AI plans, promos and invites, with the memory store.
- AI plan rules - weekly, monthly, pro and the effective weekly allowance.
- /ai-tokens has its heading and share card in the server-rendered page.
- The paid tokens migration gives up after 5 s rather than queue live AI requests.
- A task paused on the paid-token limit names the buy page and resumes soon after a purchase.
- The AI tokens page says a payment arrived only once its order is paid.
- Lock order, free-model fallback, webhook checks, disputes, quiet usage reads.
- Buy AI tokens in the desktop and the docs - limit card, command, meter, help, guide.
- Buy AI tokens page; admin paid-token switch, grants and sales.
- Buy AI tokens through Dodo; the webhook credits them once; admin grants and sales.
- Charge Heabsy models from the free week, then purchased tokens.
- Paid AI tokens - balances, orders, ledger, reserve/settle in one transaction.
- Store contract for paid tokens, with the memory store.
- Included-AI config carries paid tokens; the public config marks paid models.
- Paid AI token rules - free weekly allowance, then purchased tokens.
- Fewer database trips per request; public reads from the edge cache.
- A busy included model hands off on its first 429.

## 2.4.3 — 2026-10-27

- A full-window admin with an Ads group, and an advertiser sign-up that says the price.
- Run enabled tools without asking, and sign in to OAuth MCP servers.
- Show what is left of an allowance as a percentage.
- Tools menu rows, Tagflow/Heabsy usage split, plan in the account panel.
- Give Settings room - bigger window, grouped rows, no hover on rows.
- Settings in sections, and an admin panel that opens instantly.
- Type the restarted stream's read without the DOM lib; record the 27 October report triage.
- Limit card, one-click update in the title bar, Lucide icons, and report fixes.
- Ask the provider again when a stream fails before its first token.
- Deliver Imprezia Chat Ads, and let the admin choose pay per view or per click.
- Purchase receipts, advertiser welcomes, live status candles and day-over-day analytics.
- Add a custom connector by name and URL, and publish the October feature docs.
- Publish clear AI pricing and plan discovery.
- Separate command results from Windows initialization diagnostics.
- Use the supported Next 16.4 Cloudflare adapter.
- Keep unpublished improvements in the next release notes.
- Reuse the assisted launch function without duplicate macro state.
- Provision Electron once before parallel GUI verification.
- Check the Changes badge correctly in clean release checkouts.
- Update release dependencies to audited patched versions.
- Prepare repeatable daily releases and verify installed upgrades.
- Show installation progress and reopen after explicit updates.
- Include reviewed account and recovery report fixes.
- Finish cancelled requests and preserve valid AI stream endings.
- Announce new updates and protect every window before installing.
- Finish interrupted AI streams without breaking the response bridge.
- Recover settings saves in virtualized Windows folders.
- Complete AI plans, provider connections and report recovery fixes.
- Subscribers get their plan's weekly allowance; views publish plans.
- AI plans - subscriptions, gifts, boosts, promo codes, invites.
- Store contract for AI plans, promos and invites, with the memory store.
- AI plan rules - weekly, monthly, pro and the effective weekly allowance.
- /ai-tokens has its heading and share card in the server-rendered page.
- The paid tokens migration gives up after 5 s rather than queue live AI requests.
- A task paused on the paid-token limit names the buy page and resumes soon after a purchase.
- The AI tokens page says a payment arrived only once its order is paid.
- Lock order, free-model fallback, webhook checks, disputes, quiet usage reads.
- Buy AI tokens in the desktop and the docs - limit card, command, meter, help, guide.
- Buy AI tokens page; admin paid-token switch, grants and sales.
- Buy AI tokens through Dodo; the webhook credits them once; admin grants and sales.
- Charge Heabsy models from the free week, then purchased tokens.
- Paid AI tokens - balances, orders, ledger, reserve/settle in one transaction.
- Store contract for paid tokens, with the memory store.
- Included-AI config carries paid tokens; the public config marks paid models.
- Paid AI token rules - free weekly allowance, then purchased tokens.
- Fewer database trips per request; public reads from the edge cache.
- A busy included model hands off on its first 429.

## 2.4.2 — 2026-10-27

- **Update now.** A new-version notice offers Update now or Later, with background download progress. On Windows, an explicit update protects unsaved work in every window, closes ADCode, shows installation progress and opens the updated app automatically. Store and portable users get the appropriate update destination.
- **AI plans and tokens.** Heabsy models include 10M free tokens each week. Weekly ($3/week) and Monthly ($9/month) raise that to 60M/week; Pro ($19/month) gives 150M/week. One-time packs never expire and are used after the weekly allowance. The composer meter, AI usage and Upgrade Plan action make the balance and next step clear. Tagflow AI keeps its existing free access.
- **Codes and invitations.** Redeem promo codes for tokens or plan days. A Pro subscriber can invite two friends; each friend's first eligible subscription rewards both accounts with 4M tokens while the inviter's Pro plan is active. Administrators can gift plans, boost allowances and reset eligible weeks, including bounded batches with retry.
- **Provider connections.** Administrators can connect compatible documented ad-serving and event-verification APIs with encrypted keys and per-network payout rules. Imprezia and beehiiv have clearly marked previews; these previews do not bill desktop impressions or promise earnings.
- Busy included models hand off to an available fallback promptly. Interrupted or cancelled answers finish cleanly with a readable error, and valid final answer data is preserved. A task paused by an account allowance rechecks soon after the allowance changes; real provider throttling remains distinct.
- Account changes during a task are explained, temporary failures use bounded retries, and settings and automation schedules recover from redirected Windows folders. File watching falls back when a native watcher fails. Checklist compatibility and repeated-tool-failure recovery are improved.
- Scroll overflowing chat tabs with the mouse wheel. Update preparation can be retried safely after a window refuses to close.
- Updated Electron, Next.js, DOMPurify and affected dependencies to patched versions. Release preparation supports fresh daily patch versions, and release checks verify installer metadata and the installed Windows upgrade before producing a draft.

## 2.4.1 — 2026-10-26 (build withheld)

- **Update now.** A new-version notice offers Update now or Later, with background download progress. On Windows, an explicit update protects unsaved work in every window, closes ADCode, shows installation progress and opens the updated app automatically. Store and portable users get the appropriate update destination.
- **AI plans and tokens.** Heabsy models include 10M free tokens each week. Weekly ($3/week) and Monthly ($9/month) raise that to 60M/week; Pro ($19/month) gives 150M/week. One-time packs never expire and are used after the weekly allowance. The composer meter, AI usage and Upgrade Plan action make the balance and next step clear. Tagflow AI keeps its existing free access.
- **Codes and invitations.** Redeem promo codes for tokens or plan days. A Pro subscriber can invite two friends; each friend's first eligible subscription rewards both accounts with 4M tokens while the inviter's Pro plan is active. Administrators can gift plans, boost allowances and reset eligible weeks, including bounded batches with retry.
- **Provider connections.** Administrators can connect compatible documented ad-serving and event-verification APIs with encrypted keys and per-network payout rules. Imprezia and beehiiv have clearly marked previews; these previews do not bill desktop impressions or promise earnings.
- Busy included models hand off to an available fallback promptly. Interrupted or cancelled answers finish cleanly with a readable error, and valid final answer data is preserved. A task paused by an account allowance rechecks soon after the allowance changes; real provider throttling remains distinct.
- Account changes during a task are explained, temporary failures use bounded retries, and settings and automation schedules recover from redirected Windows folders. File watching falls back when a native watcher fails. Checklist compatibility and repeated-tool-failure recovery are improved.
- Scroll overflowing chat tabs with the mouse wheel. Update preparation can be retried safely after a window refuses to close.
- Updated Electron, Next.js, DOMPurify and affected dependencies to patched versions. Release preparation supports fresh daily patch versions, and release checks verify installer metadata and the installed Windows upgrade before producing a draft.

## 2.4.0 — 2026-10-21

- **The assistant uses ADCode for you.** Ask it to connect a tool such as Roblox Studio, change a setting or open a view, and it does it instead of telling you where to click. It looks ADCode's own features up before it answers, and asks first for anything that changes ads, updates or what runs as a command. Roblox Studio is in the Connectors catalogue.
- Calmer chat: quieter composer, spacing and motion in the conversation, the timeline and the live agents window.
- **A new look for the Vibe window.** An icon rail on the left for Chat, Agents, Tools, Changes, Preview and Automations; a sidebar card with your project and chats; and a tab for each open chat along the top. New type throughout (Manrope, Space Grotesk, Geist Mono), quieter borders, and small, quick motion that stays still when you ask for reduced motion. The app's menus open from the button beside the ADCode name. The IDE window is unchanged.
- **Chats keep working in the background**, several at once. A spinner in the chat list (and on its tab) shows which are working, and a dot marks one that finished while you were elsewhere.
- **Each answer is a timeline**: what the assistant read, ran and changed, step by step, folded once it is done.
- **Helpers.** The assistant can split a big job across up to four helper agents that work at the same time, each with a fresh context: explore helpers read, build helpers change files. Their progress shows in the conversation, Undo covers their edits and Stop stops them all. Ask with `/helpers`.
- **AGENTS.md.** The assistant follows your project's `AGENTS.md` (and `CLAUDE.md`, `GEMINI.md`, Copilot instructions, and your own `~/.adcode/AGENTS.md`). `/init` writes one for your project.
- **Rules and hooks for agents.** Allow, ask or deny tools per command and path, and run your own hooks before and after tool calls, from `.adcode/settings.json`.
- **Prompt caching** keeps long agent runs cheaper and faster on providers that support it; cached tokens show in AI usage.
- **Connectors**: MCP servers, Claude Desktop extensions, Claude Code plugins and OpenAI-style actions can be added from Tools → Connectors.
- **Included AI** has no ADCode usage limit, and the model menu lists every included model rather than the first three.

## 2.3.2 — 2026-10-14

- A dropped connection no longer ends a free AI task. The request is retried inside the same turn for about two minutes, with a status line and Stop, and completed tool steps are not repeated. If the connection stays down, the message names the network error.
- A network drop while ADCode refreshes your sign-in no longer asks a signed-in person to sign in again; it is retried like any other dropped connection.
- While agents are working, their live card moves down with the conversation and stays just below the newest message instead of being left above it.
- Bold text that starts or ends with inline code (`**`fitLine` was broken**`) renders as bold instead of showing the asterisks.

## 2.3.1 — 2026-10-13

- Slash commands typed with words (`/fix the login bug`) now work exactly like commands picked from the menu, and `/new hello` starts a fresh chat and sends "hello". Messages and history titles show the command you typed; only the model receives the full instruction.
- `/review` and `/commit` send as soon as they are picked, and `/team` with no task waits in the composer for one. The composer hint mentions `/` and `@` again and no longer gets stuck after a fast send.
- Images and files attached to a message stay visible after sending, and attachment names no longer appear in history titles.
- The **Edited files** card with Undo shows at full size in long conversations, and reopening a chat from History restores its card and Undo state.
- Local models (Ollama) get a smaller core toolset, a list of the project's files, and a lower temperature, and a tool call written as text is run when it names a real tool. Every edit stays undoable.
- Answers render Markdown tables as real tables, and the main assistant shows its edit activity while a file is being written.
- A first message to free AI before signing in no longer says your "key" was rejected. The chat offers **Sign in** with Google or GitHub, and sends the message again by itself once you are signed in.
- Partner models with their own daily allowance, such as Heabsy, show that allowance in the composer meter and AI usage, and a limit message says which allowance ran out.

## 2.3.0 — 2026-10-12

- Agent activity now scrolls inside the conversation instead of occupying a fixed panel above messages. Solo runs use a compact status card with the same Stop controls.
- Edited files appear in a themed summary with per-file added and removed lines, expandable file rows, recorded diffs and conflict-aware Undo. Malformed tool arguments recover literal JSON line breaks safely; incomplete calls retry as smaller edits without writing partial files.

- Free AI includes 1,000,000 tokens per account per day and unlimited request counts. The usage view separates the daily balance from local history, and explains repeated input context and estimated counts. Allowance reservations and context checks now use the same token estimate, then settle against provider-reported usage.
- Chats and agent runs wait for recoverable free AI limits and resume automatically at the reset time while ADCode stays open. Stop cancels the wait; completed tool operations are not replayed.
- Switching models carries the conversation, compacted summary and completed tool results to the new model. Selecting another model during a limit wait continues the pending task.
- Privileged database functions are restricted to the server role, with fixed search paths. Public clients cannot call balance or administrative functions directly.
- Admin provider reports cover every free model: demand, usage, distinct and returning accounts, peak load, reliability, response speed and voluntary feedback, with full HTML/PDF, CSV and JSON exports. Audience tables include network country, optional user role and experience, AI assistant persona, workflows, declared purpose and desktop platform, with coverage and unknown groups. Users can opt into or remove a profile in AI usage. Tagflow Code 27B uses its owner-confirmed 256k context window. Model-level collection starts October 11; older account totals are not presented as model history.
- Included AI response ratings can include an optional comment. Provider reports include comments only with explicit user permission; conversations and project files are never attached. The privacy policy dated October 11 explains the new operational metadata and feedback.
- Included Tagflow AI is selected by default for new users and older unconnected default profiles. Sign in with a verified account to use the included allowance; existing connected providers stay selected.
- Connect a model separates **Free · no API key** from **Bring your own key**. Admin manages both catalogs, including new models, defaults, availability and per-account limits. Supported server connections are Tagflow, OpenAI, Gemini, Groq and OpenRouter.
- AI usage adds a yearly activity calendar, current and longest streaks, active days, and account allowance meters. Daily details are accessible by pointer and keyboard; live updates keep focus and scroll position.
- Agent cards separate model and tool access, use consistent actions, and fit smaller windows. Starter specialists appear before model discovery and follow the current model; their editor can also pin a fixed model.
- Edit an agent or revise and delete a stopped run directly from its card or popup. Active runs must be stopped first, and deleting a run preserves changes already applied to the project.
- The chat composer shows separate circular meters for context, Included AI allowance and requests. Personal providers and local models show recorded usage without inventing account limits.
- Included AI distinguishes oversized context, unsupported images and unavailable models. Valid coding tool loops no longer fail because byte size was mistaken for token count, and failed plans stop showing an active spinner.
- When Included AI cannot read a browser screenshot, the assistant explains that limitation and continues with the tool's text findings instead of failing the turn.
- Failed file edits return the current text and a precise recovery read, so the assistant can retry with a correct match. Permission errors no longer look like missing files.
- Quality tools discover and run the project's existing checks, and audit local pages at phone, tablet and desktop widths. Product design guidance covers visual hierarchy, interaction states, accessibility, restrained motion and release verification.
- The editor bundles DOMPurify 3.4.16 with its latest sanitization fixes. Release security checks include dependencies that ship in the app even when they are listed as development tools.
- Google and GitHub account pages use the current ADCode logo, clearer status and accessible layouts. Google waits for the token exchange before confirming approval; GitHub opens completion after the account connects, and respects cancellation and code expiry.
- Motion preferences cover decorative transitions and animations across the app.
- The website introduces founder Sinan Faizal Bayan and ADCode’s mission, with a **Talk to the team** booking link.
- See [the new feature guide](docs/features/ai-activity-and-free-models.md) for usage, privacy and administrator setup.

## 2.2.0 — 2026-10-09

- Watch your agents work. When the assistant writes a file, a live window in the
  conversation shows the code typing in as the model writes it, then the command it runs
  and its output, the files it touched, and whether it checked its work: Checks passed,
  Check failed or Unverified, from the commands it actually ran - never from what it says.
- Every agent at work gets a window. Agents from the Agents page, a Team, a race or Team in
  the terminal appear in a live room above the chat, their mascots side by side. When one
  agent messages another, hands its work on, or edits a file a teammate already changed, a
  speech bubble crosses between them and the line stays underneath. Settings > AI > Live
  agent view turns it off.
- Team agents talk while they work: they message each other, receive messages with their
  next step, and hear when a teammate already edited the same file. They share the
  project's memory, keep a plan, and run the project's checks before they report done.
- A first run that builds something: pick an idea, connect a free AI, and ADCode makes the
  project and opens it running in the preview. Sponsored cards wait until something has
  worked.
- Continue reopens a project on the conversation it was left on. Follow-ups typed while the
  assistant works wait their turn, and the model chip under the composer switches model.
- When a turn stops because a model is out of credit, rate-limited or gone, choosing
  another model carries the turn on from where it stopped.
- The models on the list work: fixes for each provider, room for a longer answer when a
  reply is cut off, the recommended model first, and an honest Ollama status. Continue can
  no longer loop.
- The chat reads like prose, with one spacing for the whole conversation, and the parts of
  Vibe that popped in now move.
- The sponsored card shows your share of it, has a real button, and its countdown waits for
  you.
- Invite & earn: your invite link, who joined and what it earned. Someone who installs from
  your link has the invite picked up from their clipboard when ADCode first starts.
- The assistant sees the app you are building. It opens any page of your live preview in a
  browser of its own, clicks and types through it, and reads the console, failed requests,
  broken images and the layout at phone width - with a screenshot - before it says a page
  works. Type /check, or run AI: Check My Running App, to have it look over the app and fix
  what is broken.
- "Open the about page" opens the about page: the preview goes to the page the assistant
  names and waits for a framework's dev server to start. The preview's address bar takes a
  path - type /about.html and press Enter.
- The assistant can delete, move and rename files, and Undo puts them back. Dev servers
  keep running in the background while it works, commands may run for up to ten minutes
  and report their real exit code, and Stop ends a command and everything it started.
- For bigger jobs the assistant keeps a Plan checklist in the chat. Its search shows the
  lines around each match, its edits survive an indentation mismatch, and documentation it
  reads arrives as clean text.
- A commit asks for the name and email it needs instead of sending you to a terminal.
  Ctrl+V in the terminal no longer pastes twice, and commands that quote a path with a
  space work on Windows.
- Connect an external agent works in installed builds: the project-memory server ships with
  the installer and is copied to ~/.adcode/mcp, so its command survives updates. The
  command says it needs Node.js 22.13 or newer, and on Windows ADCode says when Node is
  missing or too old.
- Search, Ctrl+P and the assistant's file tools skip agent worktrees and folders your
  .gitignore leaves out, and never open an image to search it.
- One identity per install: no second account from a retried sign-up, and no new account
  when the server has a bad moment.
- A report that leads to a fix gets a thank-you, and Microsoft Store users who are enjoying
  ADCode may be asked, once, for a rating.
- ADCode runs on Electron 43.7.9, and the project-memory server and other bundled
  dependencies carry the latest security fixes.
- ADCode is open source under the Apache License 2.0. The repository has a licence, a
  notice, a trademark policy, a contributing guide, a security policy and CI for pull
  requests. Help > Open Source Licences shows ADCode's licence, its notice and the licence
  of every package built into it; installers carry the same files under
  `resources/licenses`. The website's terms now say the source code is governed by the
  Apache licence.

Known limitations: macOS builds remain unsupported, and the portable build still does not
update itself. The assistant deletes and moves files only when AI edits apply
automatically. Agent CLIs in Team in the terminal show their output live but cannot be
messaged mid-task.

## 2.1.1 — 2026-09-29

- Updates you can see: while a new version downloads, the status bar shows its progress;
  when it is ready it reads Restart to update, and one quiet card offers Restart now or
  Later - once per version, never while you are typing, and in one window only.
- Restart now writes a recovery draft for anything unsaved first, installs silently and
  reopens ADCode. Later, or ignoring it, installs the update when you next close ADCode.
  Restart to Update is also a command, and the Feature library finds it.
- The first update check runs 10 seconds after launch instead of 45, so a short session
  still finishes the download.
- Small updates work again after a manual install: a cached blockmap that no longer
  matched the installed version sent every update down the full 115 MB path. ADCode now
  notices the mismatch and lets the updater fetch the right one.
- Why an update failed is now recorded in the debug log that Help > Report a Problem
  sends, instead of being thrown away.
- Restart now is offered on Windows. On Linux a ready update says so and installs when
  you close ADCode. With crash recovery switched off, ADCode asks you to save before it
  restarts, because nothing would be offered back.
- The portable build no longer runs the updater, which used to install a second, ordinary
  copy of ADCode as the portable one closed.

Known limitations: macOS builds remain unsupported, and the portable build still does not
update itself.

## 2.1.0 — 2026-09-28

- Agents page: every run is a box on a board - Needs you, Working, Ready - with its
  agent's mascot, live status, spend and actions. Five starter agents (Reviewer,
  Tester, UI polish, Bug fixer, Docs writer), agents of your own with a model, tool
  access and a usual cost cap, and several running at once (three by default).
- Proof of work on every finished box: the tests, type checks and linters the agent
  actually ran, and warnings for a possible secret, sign-in or payment code, removed
  tests, new dependencies or a very large change. With Apply automatically on, a
  failed check or a possible secret holds the run for you instead of applying it.
- Stuck and collision guards: an agent repeating the same failing step is stopped and
  offers Try another way; two agents editing the same file both warn you.
- Race mode: give one task to two or three agents, compare their work side by side
  with proof and cost, and keep the best - the other lanes are discarded.
- Point-and-fix: pick an element in Preview with Inspect and choose Change this with
  AI; the task knows exactly which element you mean.
- Tools page: ADCode's built-in tools, MCP servers (with a one-click catalogue of
  servers that need no credentials), skills, and an editable project memory.
- No right sidebars: the IDE assistant, Preview, Changes, Project overview and
  Activity float as panels you can move, resize from any edge and maximise.
- Long chat memory: reopening a conversation, restarting ADCode or switching model no
  longer forgets the conversation - the assistant carries on where you left off.
- Auto-compact: when a chat nears the model's context size (80% by default), ADCode
  summarises the older part with the same model and keeps the newest turns word for
  word. A meter beside the composer shows how full the context is; /compact (with an
  optional focus) and Compact now make room on demand, and View summary shows what is
  carried forward. Long Agents-board runs compact the same way instead of stopping.
- Motion: Vibe moves with some life - boxes glide between columns and celebrate a
  finished run, mascots blink, pages slide, panels grow out of what opened them, new
  messages rise in and streamed text fades up. Code stays crisp. Everything respects
  the system's reduce-motion setting and ADCode's own Reduced motion switch.
- The bundled model catalogue is refreshed to 2026-09-28 and now records each
  model's context size.
- Ad views count correctly: a sponsored card appears in one window only instead of
  both the Vibe and IDE windows, and moving between the two windows no longer breaks
  the "focused for the whole time" rule, so a view you really saw reaches the
  advertiser.
- Advertiser reports on the website no longer count admin delivery tests as verified
  views costing $0.00; views, clicks and spend now agree.
- Opening a campaign's row in the advertiser portal no longer crashes the report.
- Website: comparison pages no longer 404 when the cache misses, and the home page's
  product images load lighter.

Known limitations: macOS builds remain unsupported. Context sizes come from the
catalogue; models it does not list are assumed to read 128k tokens. Token counts on
the meter are estimates.

## 2.0.0 — 2026-09-24

- Vibe assistant toolset: find files by pattern, outline a file's symbols, run tests and
  typechecks inside the task sandbox, and fetch documentation pages. Listing and search
  accept the workspace root in every spelling, large reads page, and the assistant does
  the work with sensible defaults instead of interviewing you first.
- Task token budget is Unlimited by default, so tasks never pause for tokens; the strip
  still counts spend, and a 25k/100k/250k cap stays one switch away. Hitting a cap you
  set offers removing it, raising it, or starting fresh, right in the chat.
- Every proposed file announces itself in the conversation with what changed and where
  to apply it, so created files are never silently waiting in the task workspace.
  Code mode raises its own review toast that opens the changes view.
- Unsaved files no longer brick the assistant with a bare error: the block names the
  files, and the chat offers saving them or answering anyway without file tools.
- The assistant never claims it created or saved a file - proposals stay proposals
  until you apply them.
- The assistant changes existing files with exact replacements instead of rewriting
  them, reads several files in one parallel step, and works up to 50 steps per request.
  If a long task stops at a limit, a Continue button picks up where it stopped.
- Code mode gains inline AI edit: select code, press Ctrl+E, describe the change, and
  accept or reject the highlighted rewrite in place. Ctrl+L adds the selection to the
  conversation as a chip.
- The composer understands / commands (/review and /commit attach the real uncommitted
  diff; /fix, /test, /plan, /refactor, /explain, /optimize, /security, /docs and /build
  write the careful prompt for you) and @ file mentions with unsaved editor text.
  Empty-composer Up arrow recalls earlier prompts.
- Every message carries editor context: the file on screen, cursor, selection, open
  tabs, and reported problems - so "fix this" just works.
- Connect a model walks you through three live steps with a progress bar, pins popular
  providers first, marks the recommended model, and offers thinking effort (Auto to Max)
  for reasoning models from OpenAI and Anthropic. Custom endpoints get a numbered guide
  and an explicit save. The bundled model catalogue is refreshed to 2026-09-24.
- Clipboard copy and paste go through Electron first, so chat, settings, key paste, and
  the preview inspector stop failing silently.
- Vibe mode is restored after a restart, its sidebar drags wider or narrower, and
  switching modes fades instead of jumping. History and Inspector float over the
  conversation as popups with a click-to-dismiss dimming.
- Code mode top bar, assistant dock, and composer refined: wrapping toolbar, visible
  keyboard focus, an honest model pill with chevron and ready dot, and pill-shaped
  starter actions.

Known limitations: thinking effort applies to reasoning models from OpenAI and Anthropic
only and is never sent to local Ollama; macOS builds remain unsupported; Claude Sonnet
5.5 and Haiku 5.5 were announced but unreleased at preparation time.

## 1.0.4 — 2026-09-24

- Make Check for Updates perform a fresh check, including when automatic checks are off, and report a downloaded update instead of incorrectly calling the installed version current.

## 1.0.3 — 2026-09-24

- Show sponsored messages in the Vibe sidebar when there is room, with the existing notification placement as a fallback. The same local frequency limits and impression rules apply in both modes.
- Tighten sent-message spacing in Vibe, expose conversation actions in its sidebar, and add direct Assistant and Terminal controls in Code mode.
- Include the unreleased 1.0.2 default-setting changes in the next public installers.

## 1.0.2 — 2026-09-20

- Quiet by default: format on save, auto-save, AI inline completion, the inline error
  lens, sticky scroll, the minimap, and Enter-to-accept no longer switch on for a fresh
  install. Saving never rewrites a file uninvited; Shift+Alt+F still formats on demand.
- Help entries, guides, and generated docs now describe those seven as opt-in.

## 1.0.1 — 2026-09-13

- Update assistant messages with formatted code, copy actions, and grouped conversation history.
- Pass the Google Desktop OAuth credential into release builds and stop packaging when it is missing.
- Generate the syntax-highlighting runtime and grammars before packaging, including on clean CI runners.
- Exclude ADCode's internal tool and build cache from workspace file and symbol searches.
- Prevent hidden editor splitters from intercepting welcome-screen buttons after all files are closed.
- Add terminal uninstall commands and production analytics verification instructions.
- Surface the terminal uninstall commands on the website's versions page.
- Wait for the restored editor before beginning desktop startup smoke assertions.
- Make descriptive desktop smoke failures fail the run and update checks for the current editor panels.

## 1.0.0 — 2026-09-10

### Release refresh

- Consolidates the current desktop work and all branch histories into the 1.0.0 candidate.
- Adds clickable code references in assistant replies and copying Markdown links to editor lines.
- Updates terminal installation instructions and verifies the selected Windows or Linux package before installation.
- Updates dependencies to address the reported critical and high-severity production advisories.
- Requires typechecking, architecture checks, tests, and the production security audit before release builds.

### Every feature answers

Merge-conflict resolution worked from the first release and could not be found. It drew
Keep yours, Keep theirs and Keep both over the markers in any conflicted file you opened,
and nothing in the window could tell you whether such a file existed - so the only trace of
the feature was a switch in Settings claiming it existed.

That was the default behaviour of the feature catalogue, not one oversight: it built each
feature's actions from an eighteen-entry table and auto-generated "Open X setting" for
everything else, leaving sixty-eight of eighty-six features with one route into themselves.

- Eleven checks can now be asked for, from a button or a menu, and each one answers when it
  finds nothing: merge conflicts, blame, file timeline, local history, unsaved-work
  recovery, updates, organize imports, TODOs and FIXMEs, spelling in comments, unused CSS
  rules, and classes nothing defines.
- **Check Conflicts** joins Pull, Push and Fetch in the Source Control panel. It lists the
  files where both sides changed the same lines, and says "No merge conflicts" when there
  are none.
- Choosing a switch in the feature library now flips it where you found it and says which
  way it went, instead of navigating to the Settings row.
- Local file history and the update check were unreachable rather than merely hidden: their
  main-process code, IPC channels and preload bindings were complete and no renderer line
  called any of them.

### The website

- Eight written articles were reachable only through URLs that redirected to the homepage
  after the single-page restructure. They are filed under the documentation - Start here,
  How ADCode works, Earning and advertising, Comparisons - so each has a URL that resolves,
  its own metadata and a sitemap entry.
- `llms.txt`, `llms-full.txt` and `feed.xml` no longer advertise retired routes.
- The homepage prints the questions it has always been able to answer, and publishes the
  matching FAQ structured data from the same source.

### Initial release contents (2026-08-30)

The first release. Everything below is in the box on first launch — ADCode has no extension
marketplace, so nothing here needs installing.

### The editor

- Monaco with tree-sitter highlighting, minimap, sticky scroll and multiple cursors.
- Language servers for Python, Rust, Go, C/C++/Objective-C, Lua, Ruby, PHP, shell, YAML and
  Markdown, plus TypeScript and JavaScript through Monaco's own worker. A custom server can
  be added from settings as `languageId: command args`.
- Debugging over the Debug Adapter Protocol, with a debug console and variable inspection.
- Diagnostics inline on the line that caused them, and collected in a Problems panel.
- Format on save — the language server's answer wins, with a built-in formatter as the
  fallback when no server replies.
- Spell checking and comment tones over a single comment scanner.
- Breadcrumbs, a structure outline, symbol search, a project map, and search and replace
  across the whole folder.
- Path completion, automatic tag closing, paired tag renaming and TODO highlighting.
- Local history, so a file can be recovered after it was saved over.
- Git: status, stage, commit, push, pull, fetch, clone, branches, checkout, log, blame and
  diff, with a commit browser and blame shown in the gutter.
- An integrated terminal, a ports panel, a live preview with device sizes, and a run button
  that knows how to run the file you are looking at.
- Three themes — Light, Dark and Midnight — a theme picker, file icons, a draggable split
  layout, a command palette, and a menu bar with full keyboard mnemonics.

### Finding things

- Universal search in the title bar, over features, commands, files, symbols and recent
  folders, with explanations rather than bare matches.
- A feature library with What/Why/How help for every capability, reachable from the View
  menu and published as a generated guide on the website.
- `adcode open [path]` opens a folder or file from the terminal in a normal desktop session.

### AI

- Chat, inline edit and inline completion, with Model Context Protocol support.
- Isolated AI workspaces: file edits run in a sandbox, are checkpointed, and can be rolled
  back. Rollback refuses to overwrite later human edits rather than silently discarding them.
- Task budgets and retention limits, so an agent cannot run away with tokens or time.
- Team mode: several agents coordinated over a task graph with handoffs, shared budgets, and
  a review step before anything is merged.
- Scheduled messages and safe terminal continuation, both off by default.

### Collaboration

- Live shared editing over the local network, built on Yjs, with remote cursors.

### Ads and earnings

- Sponsored cards delivered by the ad service, with a cadence, a daily cap, a minimum gap, a
  60-second settle, and a remote kill switch.
- Receipts are written only after the card is actually painted, and earnings move on the
  receipt rather than the serve.
- Earnings, balance and the account's own id are visible in the workbench.
- Coding activity counts what you typed against what the agent wrote, and reports counts
  only — never file names, paths, languages, prompts or code.

### The platform

- Marketing site, docs, blog, user dashboard, advertiser portal and admin panel, all served
  from one Cloudflare Worker together with the API.
- Supabase Postgres holds every table, with the five money-critical operations as Postgres
  functions so nothing can half-apply.
- Firebase for authentication only, verified with Web Crypto.
- Admin panel over six destinations, with feedback triage, test ads, blog authoring and
  release note drafting.

### Money

- Advertiser funding through Dodo Payments, with credit orders and an append-only ledger.
- Withdrawals with five conditions checked on both the dashboard and the endpoint: $50
  minimum, a confirmed email, an account at least 7 days old, payout details on file, and no
  request already in progress.
- Payout corridors covering the destinations a normal Wise account can send to, each one
  disableable from the admin screen.
- Payouts are made by hand and recorded; nothing on an admin screen edits a number, because
  every change is a new ledger entry.

### Fixed on the way to 1.0.0

- **The cash-out path never worked.** The withdrawal functions named an `evidence` column
  that did not exist, so every payout request and every admin decision raised `42703`.
  PL/pgSQL does not resolve column names until the body runs, so both migrations applied
  cleanly and the fault only appeared when somebody asked to be paid.
- **All four payout corridors shipped disabled**, so no payout profile could ever be saved,
  so the "payout details on file" condition could never pass.
- **Advertiser credit status was computed from the wrong quantity** — an advertiser's total
  funded amount rather than the order's own entries — so a fully refunded order could stay
  marked paid, and `dispute-final` matched no branch at all.
- **Ad delivery had five defects behind green tests**: workspace signals and theme were never
  set, so every request went out untargeted; `debugActive` was pinned false; the balance and
  config were read only at start, so earnings never moved while the app was open; prefetch
  refused to refetch while holding a stale card whose TTL was ignored; and advertiser logos
  were stored as base64 inside the creatives row, which cost 1,960 ms of a 3,000 ms budget
  and failed client validation anyway.
- **`packages/` was missing** from the working branch, so the desktop app could not build.

### Known limitations

- **The installers are not signed.** Windows shows a SmartScreen warning on first run.
- **Windows artifacts only.** macOS needs a Mac to sign and notarise; Linux needs a Linux
  host or CI.
- **Payouts are manual.** A request arrives in the admin panel and you make the transfer
  yourself, then record it.
- **The terms are a template** and say so on the page. That sentence stays until a lawyer
  has read them.
- **No notebooks, no remote or container workspaces, no Vim mode, and no extension
  catalogue.** These are planned; see `artifacts/adcode-extension-store.md`.
- Six moderate npm advisories remain in the production dependency graph, all reached through
  `firebase-admin`, which the deployed Worker does not use at runtime.
