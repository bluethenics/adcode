/**
 * The layer that turns reference pages into guides.
 *
 * `docsSeed.ts` carries what each feature IS - one honest paragraph per field, shared with
 * the editor's help system. This file carries what a guide needs on top: real numbered
 * steps for the features people actually open a manual for, the concrete benefits, and a
 * straight answer to "why is this better than what I use now".
 *
 * Anything without an entry here still gets the full page structure - steps derived from
 * the seed's own text and a comparison written for its whole section - so no doc page is
 * ever a stub.
 */

interface DocGuide {
  /** Numbered steps rendered verbatim. */
  readonly steps?: readonly string[];
  /** Concrete payoffs, bulleted. */
  readonly benefits?: readonly string[];
  /** The comparison paragraph, specific to this feature. */
  readonly betterThan?: string;
  /** Extra reference sections after the steps, such as a field list for authors. Items are Markdown. */
  readonly sections?: readonly { readonly title: string; readonly intro?: string; readonly items: readonly string[] }[];
}

export const DOC_GUIDES: Readonly<Record<string, DocGuide>> = {
  "editing-cursor-blinking": {
    steps: [
      "Open Settings (Ctrl+,) and choose Editing.",
      "Find Cursor blinking and pick Blink (the default), Fade or Solid.",
      "Click into any file: the cursor changes straight away. Solid never moves, which also keeps screen recordings calm.",
    ],
    benefits: [
      "A still cursor stops the steady flicker some people find tiring over a long session.",
      "Fade keeps the cursor easy to find without the hard on-off blink.",
      "Recordings and screenshots show the cursor every time, not on half the frames.",
    ],
    betterThan: "Most editors bury this in a settings file under a name like cursorBlinking. Here it is one row with three named choices, and it applies the moment you pick one.",
  },
  "editing-font-ligatures": {
    steps: [
      "Open Settings (Ctrl+,) and choose Editing.",
      "Switch Font ligatures off to draw every character separately, or on (the default) to join pairs like => and != into one symbol.",
      "Look at any code with arrows or comparisons: it redraws at once. The file itself still holds exactly the characters you typed.",
    ],
    benefits: [
      "Joined arrows and comparisons read as one idea at a glance.",
      "Off shows every character exactly as typed - useful when you are learning, teaching or hunting a typo.",
      "Only the drawing changes, so turning it on or off can never alter a file.",
    ],
    betterThan: "In many editors ligatures mean hand-editing a settings file. Here it is one switch in Settings, it applies at once, and it can never change what is saved in a file.",
  },
  "editing-line-numbers": {
    steps: [
      "Open Settings (Ctrl+,) and choose Editing.",
      "Set Line numbers to On (every line's number), Relative (distance from the line your cursor is on) or Off.",
      "To jump to a line, press Ctrl+G and type its number: it always uses the real line number, whichever display you chose.",
    ],
    benefits: [
      "On matches the line numbers in error messages and stack traces.",
      "Relative makes Vim-style moves easy: the number beside a line is how far to jump.",
      "Off gives prose and notes the full width of the window.",
    ],
    betterThan: "The same three choices other editors offer, without a settings file - and Go to Line keeps working with real numbers even when you show relative ones, so the two never disagree.",
  },
  "editing-tab-size": {
    steps: [
      "Open Settings (Ctrl+,) and choose Editing.",
      "Set Tab size to 2, 4 (the default) or 8 spaces.",
      "Make a new file and press Tab: it indents by the size you chose.",
      "Open an existing project: files that are already indented keep the size they use, so nothing is re-indented behind your back.",
    ],
    benefits: [
      "New files start with the indentation your projects use, so there is nothing to fix later.",
      "Someone else's project keeps its own style when you open it.",
    ],
    betterThan: "Editors that apply one tab size everywhere quietly re-indent lines you touch in other people's code. ADCode uses your size only where a file has no indentation of its own yet.",
  },
  "ai-carry-on-stalled": {
    steps: [
      "It is on from the start: open Settings, choose AI, and find Carry on when a reply stops mid-promise to see or change it.",
      "Give the assistant a task as usual. If its reply ends with a promise such as \"Now I'll run the tests\" but nothing runs, ADCode asks it to carry on, and the chat shows a line saying so.",
      "It nudges at most twice per message, never in a side chat, and never while something is running or the assistant has asked you a question.",
      "Switch it off if you want every turn to stop exactly where the assistant ended it.",
    ],
    benefits: [
      "You come back to finished work instead of a reply that stopped at \"next I will...\".",
      "Each nudge is shown in the chat, so you always know why the assistant kept going.",
      "The limit of two per message means it can never loop.",
    ],
    betterThan: "In most AI editors a reply that ends mid-promise just ends, and you have to notice and type \"continue\" yourself. ADCode spots it and carries on, visibly and at most twice, and one switch turns it off.",
  },
  "ai-done-sound": {
    steps: [
      "Open Settings, choose Assistant, and switch on Play a sound when the assistant finishes. It is off until you do.",
      "Give the assistant a longer task and look at something else.",
      "When a task that took more than about twelve seconds finishes - or any task that finishes while ADCode is not the window in front - a short, soft chime plays.",
      "A quick answer you are watching makes no sound. A task that stops with an error shows a card instead of chiming. The chime follows your computer's volume.",
    ],
    benefits: [
      "You can work on something else and hear when the assistant is done, instead of checking back.",
      "Quick answers stay silent, so it never chimes at you while you are watching.",
      "Off by default, so nobody is surprised by sound.",
    ],
    betterThan: "Most AI editors either stay silent or pop a system notification for every reply. ADCode plays one quiet chime only for the waits worth announcing - long tasks, or ones that finish while you are elsewhere.",
  },
  "appearance-motion": {
    steps: [
      "Open Settings (Ctrl+,) and choose Appearance.",
      "Set Motion to Follow system (your computer's reduce-motion setting decides), Reduce, or Full.",
      "Reduce keeps the window still: messages appear at once, mascots stop moving, and live windows show the finished code instead of typing it out.",
      "Full keeps every animation even when your computer asks for less.",
    ],
    benefits: [
      "If movement makes you feel unwell or distracts you, one setting stills the whole window.",
      "Follow system means a computer already set to reduce motion needs nothing more.",
      "Nothing is hidden when motion is reduced - changes simply appear without animating.",
    ],
    betterThan: "Many apps ignore the system's reduce-motion setting or only honour part of it. ADCode follows it everywhere by default, and lets you override it either way from one row.",
  },
  "workbench-agent-flow": {
    steps: [
      "Open ADCode, choose Agents on the left rail, then the Flow tab. In the IDE window, run Agents: Agent Flow from the command palette (Ctrl+Shift+P).",
      "Look at the starting flow: Thinker, Coder, Reviewer, Tester and Researcher. The Thinker has a lightning mark - that is your chat, the agent every message reaches first.",
      "Add an agent: drag a role from Add an agent onto the canvas, or click it to drop it in the middle. A flow holds up to 50 agents.",
      "Connect two agents: press on the small dot on an agent's right edge and drag to another agent. Click the new link to choose what it means - hands work to, sends for review to, or can ask.",
      "Click an agent to edit it on the right: its name, role, kind of Buck and colour, the kinds of work it takes over (Coding, Bug fixing, Testing, UI and design and more), the model it runs on and its instructions. Tick Read-only for a reviewer that should never edit.",
      "Check the routing before you use it: under Try it, type a message such as fix the crash in parser.ts and press play. The agents that will handle it light up in order.",
      "Flows start Off. Switch it On, and choose Every chat or Chosen chats (then tick the chats). The switch says which, and the Flow tab shows On. Your next message in those chats goes through the flow.",
      "To share it, press Copy link and send the link. Whoever receives it opens Flow, presses the link icon and pastes it; the flow arrives switched off until they turn it on.",
      "Read the cards. Each agent shows its name, role and model, the step it is on and a status badge - Idle, Starting, Working, Waiting on you, Done, Failed or Paused. While an agent starts or works, a green light runs round its border; when it posted a plan, its steps fill a thin line along the bottom of the card. The toolbar sums it up, for example 1 working · 1 waiting on you.",
      "Give one agent a task directly: point at its card (or select it) and press Give a task in the small bar under it. The Details panel opens with a task box; type what it should do and press Start (or Ctrl+Enter). The card says Starting straight away, then follows the work. The agent runs on its own model in its own copy of the project, so you keep working, and the run also appears on the Runs tab, where you review and apply its changes.",
      "Control it from the bar under its card: Stop ends a run (it asks first), Pause keeps the chat from handing that agent any work until you press Resume, and Open run jumps to it on the Runs tab. Tab to a card and press Enter to run its main action.",
      "If an agent cannot start, its card says why and offers the fix - Connect a model when no model or no API key is set, or today's included AI is used up; Open a project when no folder is open; Resume when it is paused.",
      "Make room for the canvas: the arrows at the top of the left and right panels fold them to a thin strip (or press [ and ]), each section heading folds its section, and Collapse all in the toolbar (or \\) folds or opens everything at once. ADCode remembers what you folded for each project.",
    ],
    benefits: [
      "You can see at a glance which agent is working, which one is waiting for you and which one failed, without opening a chat or a log.",
      "Starting an agent is one button and one sentence, and a card that cannot start tells you the reason and the fix before anything runs.",
      "Pause takes one agent out of the flow without deleting it or rewiring the links, and Resume puts it back exactly as it was.",
      "Coding goes to the agent you chose for coding, so a fast or cheap model can type while a stronger one plans.",
      "Reviewers and testers check the work before you read it, and a read-only reviewer cannot change anything.",
      "Each agent's tokens are counted against its own model, so you can see where the cost goes.",
      "A whole team setup travels as one link: no account, no server holding it, nothing to install.",
    ],
    betterThan: "Most AI editors give you one agent, or a fixed set of sub-agents you configure in a text file. A flow is drawn: you can see who hands work to whom, change a role with a click, and test the routing with a sample message before it touches a real chat. It is honest about cost too - every agent says which model it runs on, and an agent left on The chat's model costs exactly what the chat would. A flow does more work per message than a single agent, so for quick questions the chat answers directly without walking the whole path.",
  },
  "workbench-mods": {
    steps: [
      "Open any chat in ADCode. There is no separate place to go: mods are made in the conversation.",
      "Ask for the change in your own words - for example: give ADCode a warm paper theme with a terracotta accent, add a /standup command that summarises what changed in git since yesterday, or put a clock in the status bar. The command palette's Mods: Customise ADCode by Asking the Chat starts the message for you.",
      "The assistant writes the mod. Before anything changes, ADCode shows a confirmation listing every change it makes - the theme, each command, each add-on.",
      "Press Apply mod. It takes effect at once, on this computer only.",
      "Not quite right? Say so - make the accent darker, move the clock to the left - and the assistant updates the same mod. You confirm again.",
      "To undo, ask the assistant to switch the mod off or remove it, or switch it off under Plugins, Installed.",
    ],
    benefits: [
      "Change themes, commands and small panels without learning an extension API or leaving the chat.",
      "You see exactly what a mod changes before it is applied, and it is one sentence to undo.",
      "Mods are checked by the same rules as every ADCode plugin: they cannot touch your models, API keys, ads or permissions, and add-ons run sealed with no internet.",
    ],
    betterThan: "In most editors, customising means a settings file, a theme extension, or writing an extension in TypeScript. Here you ask the assistant you are already talking to, read the list of changes, and confirm. Because a mod is a plugin underneath, it is just as safe and just as removable as one from the directory - and limited to what plugins may do, so it cannot rewrite the editor itself.",
  },
  "ai-chat-builds-flows": {
    steps: [
      "Open any chat in ADCode. You do not need the Flow page for this - the chat builds the flow.",
      "Describe the team in your own words, including where it should run. For example: make a flow where Fable plans, DeepSeek codes and a read-only reviewer checks, and turn it on for this chat.",
      "Read the dialog ADCode shows. It lists every agent with its role, the model it runs on and the work it takes over, every link (who hands work to whom, who reviews), and the chats the flow will run in. If a model name matched several of your connected models, the chat asks which one first.",
      "Press Create flow. The flow is saved and appears on the Flow page straight away (Agents on the left rail, then Flow). Your next message in the chosen chats goes through it.",
      "Change it by asking: use GPT-5 for the coder, add a tester after the coder, rename the flow, turn it on for every chat, switch it off in this chat. Each time the dialog lists exactly what changes, and nothing is saved until you confirm.",
      "Ask for a link to share it, or paste a link someone sent you and ask the chat to import it. Ask it to delete the flow when you are done; that is confirmed too.",
    ],
    benefits: [
      "One sentence instead of several minutes of dragging, with the same result the canvas would give you.",
      "Models are picked by the names you use - fable, deepseek, qwen coder - and the chat asks when a name is ambiguous instead of guessing.",
      "Every change is shown in full before it is saved, and the flow stays editable by hand on the Flow page.",
      "The same chat can also open another project in a new window, read your earnings and convert some to AI credits (after you confirm the amounts), and change mods, connectors and settings.",
    ],
    betterThan: "Multi-agent setups in other tools are configured in YAML or JSON files, or drawn in a separate builder you have to learn. Here the assistant you are already talking to builds the team, and ADCode's own dialog - not the model - tells you what will be saved. The flow is the same one the Flow page draws, so there is no second format to keep in sync, and the safety rules do not loosen: the assistant cannot save a flow, switch one on or delete one without your yes.",
  },
  "workbench-project-windows": {
    steps: [
      "With a project open, choose File > New Window, or run New Window for Another Project from the command palette (Ctrl+Shift+P).",
      "A second window opens with the welcome screen. Open a folder there, pick one of your recent folders, or start a new project - the first window keeps the project it had.",
      "To skip the welcome screen, choose File > Open Recent in New Window instead, pick a recent folder or paste a folder's full path, and press Open in new window.",
      "Work in either window as usual. Each one has its own file tree, terminal, source control, problems list and chats; the window title starts with the project's name. Each project has its own live preview too, so previews in two windows run side by side.",
      "Changing projects any other way - Open Folder, a recent folder, the Projects panel, or adcode app with a folder - switches this window to the other project. If you would rather those open a new window every time and leave this one alone, open Settings > Session and turn on Open other projects in a new window.",
      "Asking for a folder that another window already shows brings that window to the front rather than opening it twice.",
      "Close a window when you are done with its project. The next time ADCode starts, the first window reopens its project.",
    ],
    benefits: [
      "Two projects side by side - an app and its API, a library and the project that uses it - without closing either.",
      "Nothing leaks between them: the assistant in one window only reads and edits its own project, its terminal opens in its own folder, and its language servers index only that project.",
      "One app underneath: your settings, account and plan are shared, and sponsored cards are shown and counted once, not once per window.",
      "A long chat, a terminal or a dev server the assistant started in one project keeps running while you open another.",
    ],
    betterThan:
      "Most editors open a second project by starting a second copy of themselves, and two copies on one profile fight over the same settings and caches. ADCode keeps one app and gives each window its own project, so switching windows is instant and the second project costs no second app. The honest limit: windows do not share open files or chats, and a session restore after a restart brings back only the first window's project - open the others again from File > Open Recent in New Window.",
  },

  "workbench-team": {
    steps: [
      "Open the project in ADCode and choose Team on the left rail (or run Team: Open from the command palette with Ctrl+Shift+P). In the IDE window Team opens as a floating panel.",
      "If the project is not on GitHub yet, Team shows the three steps: Start tracking (Trust this folder on a FAT32 or USB drive), Open GitHub to make an empty repository - its name is filled in - and paste the repository's address and press Connect. Push your code once from Source Control so teammates can download it.",
      "Press Start the team. ADCode adds a branch called adcode-team to your repository, holding one small status file per person. Your code and your branch are not touched.",
      "Press Add people on GitHub and add your teammates as collaborators - on GitHub, whoever can push to the repository is on the team. Then press Copy invite and send them the text.",
      "Each teammate opens Team in their ADCode, presses Join a teammate's project, pastes the address (github.com/owner/project) and picks a folder. ADCode copies the project there, opens it and joins them. If they already have the project open, they press Join the team.",
      "Now everybody chats with their own AI as usual. Team lists each person: a green dot while their AI is working, what it is working on (the first line of what they asked it), which files it is changing and what they last finished.",
      "Your AI reads the same before every message. It avoids files a teammate's AI is changing - it is stopped once before such a file, and if you asked for that exact file it goes ahead on its second try - and it can check on the team or leave a note itself.",
      "To tell your teammates (and their AIs) something, type in the note box - to everyone, or pick one person - and press the arrow. Notes show in everyone's Activity and in their AI's next brief.",
      "Leave Keep in step on: before your AI starts, ADCode brings in what teammates pushed (when you have no unshared changes); after it finishes, ADCode commits the changes in your copy, puts them on top of your teammates' latest and pushes them. Press Sync any time to do the same by hand.",
      "If your work and a teammate's change the same lines, nothing is pushed and nothing is lost. Team names the files; press Ask the AI to combine them and your AI merges the two in a normal turn.",
      "Not online at the same time? It still works: open the project tomorrow and Team - and your AI - show what your teammates did and the notes they left, and your first AI turn starts from their pushed work.",
      "Leave team removes your status file. To end the team, delete the adcode-team branch on GitHub.",
      "On the web version (web.bluethenics.com) it is the same Team: open the repository with Open from GitHub, then Team on the left rail. Your GitHub account is your name on the team, and Join a teammate's project opens their repository in the tab. Keep in step and Sync commit straight to the branch through GitHub. If your changes and a teammate's touch the same lines, both versions go into the file between <<<<<<< and >>>>>>> markers and nothing is pushed until they are gone - Ask the AI to combine them clears them.",
    ],
    benefits: [
      "Nothing new to sign up for or pay for: GitHub decides who is on the team and stores the work; ADCode adds one small file per person.",
      "Teammates on the desktop app and on the web version are on the same team, in the same repository.",
      "Two AIs stop rewriting the same file, because each one knows which files the other is changing right now.",
      "Everyone can see who is doing what, without a stand-up or a chat thread.",
      "Notes reach the other person's AI too, so a handoff like 'the login API is done, use /api/session' is acted on, not lost.",
      "Work flows between computers after every AI turn, so nobody builds on a week-old copy.",
      "Nothing is ever force-pushed, and files that look like secrets (.env, keys) are never committed.",
      "Works at the same time or across time zones: the status lives in the repository, not on someone's laptop.",
    ],
    betterThan: "Most AI coding tools are single-player: each person's agent works blind on its own laptop, and two agents on one repository overwrite each other until someone untangles the merge. Live-share tools fix that only while everyone is online together, and need their own accounts and servers. ADCode's Team uses the repository you already have: each person keeps their own AI and their own copy, every AI knows what the others are changing before it edits, finished work is pushed and pulled for you, and when your teammate works at night you see - and your AI knows - exactly what they did in the morning.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "ADCode 3 has Team on GitHub as a Labs feature, with the same adcode-team branch. See [Team on GitHub in ADCode 3](/docs/adcode-3-team-on-github).",
        ],
      },
    ],
  },
  "ai-sort-conversations": {
    steps: [
      "Open the conversation list (the left sidebar in the Vibe window, or History in the assistant).",
      "Open the menu beside Search conversations and choose an order: Recent activity, Newest first, Oldest first, Name (A-Z) or Most messages. The order applies inside each project folder's group, and ADCode remembers your choice.",
      "To keep a chat at the top, open its ... menu and choose Pin to top. Pinned chats sit under Pinned, newest pin first.",
      "To unpin, open the same menu and choose Unpin.",
      "The command palette has it too: Conversations: Sort and Pin jumps straight to the menu.",
    ],
    benefits: [
      "Find the long conversation with the decisions in it, or the oldest task still open, without scrolling.",
      "The chats you return to every day stay in one place however the rest are sorted.",
    ],
    betterThan: "Most AI chat lists only ever sort by most recent, so an important conversation sinks as soon as you start a few new ones. Here you choose the order, and pinned chats stay at the top whatever it is.",
  },
  "ai-switch-chats": {
    steps: [
      "To open a chat, click anywhere on its row in the sidebar - its name, its age on the right (5m, 3h, 2d) or the space around them. The open chat is marked with a bar at its left edge.",
      "To flip between the chats you have open, press Ctrl+Tab for the next tab and Ctrl+Shift+Tab for the previous one, the way a browser does. Ctrl+1 to Ctrl+8 open that tab; Ctrl+9 opens the last.",
      "A chat you open from the list shows in the preview tab - its name in italics - and the next chat you open takes its place, so browsing never fills the tab row. Double-click the tab, or send a message in that chat, to keep it as a tab of its own.",
      "Each chat keeps its own half-written message: switch away and the box empties; come back and your words are where you left them.",
      "To jump to any chat, press Ctrl+E (or run Conversations: Switch to Another Chat from the command palette). A search box opens over the window with every chat - this project's and your other projects' - newest first, each with its project and how long ago it moved. Type part of its name, its project or something said in it, use Up and Down to pick, and press Enter. Esc closes it.",
      "The Search chats box at the top of the sidebar list narrows the list itself; Enter there opens the first match.",
      "To rearrange, drag a chat up or down its list. A line shows where it will land. The first time you drag, the order menu beside Search chats changes to Your order, and the order is remembered on this computer.",
      "New chats appear at the top of Your order until you move them. A fork stays under its chat and moves with it. Drag inside Pinned to put your pins in order.",
      "From the keyboard, focus a chat and press Alt+Up or Alt+Down - or open its ... menu and choose Move up or Move down.",
      "To go back to the automatic order, pick Recent activity (or Newest first, Name and the rest) from the order menu. Your order is kept for when you pick it again.",
    ],
    benefits: [
      "The chats you live in stay where you put them, instead of being reshuffled every time another chat gets a message.",
      "Switching chats is a key press, not a hunt through the list.",
      "Every pixel of a row opens its chat, so a quick click never misses.",
      "Each row shows how long ago it moved, so stale chats are easy to spot.",
    ],
    betterThan: "Most AI coding apps sort their chat list by last activity and nothing else, so the order changes under you all day, and switching means scrolling back to find a name. ADCode lets you drag chats into an order that stays put, flips between open chats with Ctrl+Tab like browser tabs, and opens any chat from the keyboard by typing part of its name - with the list grouped by project and your pins kept on top.",
  },
  "ai-project-groups": {
    steps: [
      "Open the conversation list: the left sidebar in the Vibe window, or History in the assistant. The command palette has it too: Conversations: Show Chats by Project.",
      "Find the header with your folder's name. This window's project is first, then the project you used most recently, and so on; chats started with no folder open are under No folder, last. Hover a header to see the folder's full path; the number on the right is how many chats it holds.",
      "Inside each group the newest chat is at the top (or the order you picked in the sort menu). Click a chat in this project to open it.",
      "Click a chat in another project to open that project with the chat in it - a window of its own on the desktop, this tab on the web. If that project is already open in a window, ADCode brings it forward and opens the chat there.",
      "Press + on any header to start a new chat in that project.",
      "Click a header, or press Enter or Space on it, to fold its chats away. ADCode remembers which groups you folded. A spinner or a coloured dot on a folded header means a chat inside is working, finished, or needs your answer.",
      "Type in Search conversations to search every project at once: groups with a match open while you search, and matches inside another project's chats count too. Pinned chats stay under Pinned at the top.",
    ],
    benefits: [
      "Everything you have been working on is in one list, so yesterday's chat in another project is one click away instead of a folder switch and a hunt.",
      "The folder name on each header says which project a chat is about before you open it.",
      "A folded project still tells you when a chat inside is working or waiting for you.",
      "New chat in the right project from its header, without opening the folder first.",
    ],
    betterThan: "Most AI coding tools keep one flat history per window, so a chat about another project is invisible until you open that folder. ADCode groups every recent project's chats under its folder, the way Claude Code's desktop app lists sessions, and searches all of them at once - while another project's transcripts stay on this computer, read by the app itself and never sent to the window as anything but titles.",
  },
  "phone-link": {
    steps: [
      "On your computer, open ADCode and sign in. In the chat box, open Tools (the sliders button) and choose Phone link, or type /phone. The command palette has it too: Phone Link: Chat From Your Phone.",
      "Switch on Let my phone chat with this computer. A QR code appears straight away, and the status line reads Ready once this computer is connected.",
      "Scan the QR code with your phone's camera. The code points at this computer, so there is nothing to pick later. You can also open web.bluethenics.com/phone on the phone by hand.",
      "Sign in with the same account you use in ADCode on the computer. After a scan, the phone opens this computer's chats directly; opened by hand, it lists your computers to tap.",
      "The chat list shows every chat on the computer, a group per folder: the folder open on the computer first, then the one used most recently, newest chat first. Tap a folder's name to fold it away.",
      "Open a chat to read it and watch replies arrive, or press New chat (or a folder's +) and type what you want built. Stop works from the phone too. Tap the model chip to switch to any model this computer has connected; the next message uses it.",
      "When the assistant asks you something, its question appears above the message box with its options. Tap one, or type your own answer, and press Send answer. Skip lets it carry on with its best guess. Answering on the computer instead works just as well; the first answer wins.",
      "Tap the three dots at the top of a chat to rename it, copy the last reply, or delete it (deleting removes it from the computer too). Every reply and code block also has its own Copy button.",
      "Optional: tap the bell on the chat list to allow alerts. A chat that finishes or asks you something then shows a notification while the page is open in the background, and the app icon shows how many need you.",
      "Check the connection: the bars at the top of every screen show its strength and the round trip in milliseconds. Tap them for what the numbers mean.",
      "Tap Computer at the bottom to see how the computer is doing: the connection with its recent round trips, processor and memory, chats working, how long it has been up, the project and the model.",
      "In a new chat, the folder chip under the message box says where it will work. Tap it to pick another of the computer's folders. The computer keeps what it has open, so a chat in one folder and a chat in another can work at the same time.",
      "In a chat, the three dots also offer Files changed: every file the chat touched, with its added and removed lines. Tap a file to see them.",
      "Optional: on the Computer tab, under When everything's done, choose Sleep, Shut down or Lock so the computer turns in once the job is finished.",
      "To keep it one tap away, add the page to your home screen: Share, then Add to Home Screen on an iPhone, or the Install button on Android.",
    ],
    benefits: [
      "Long jobs keep moving while you are away from the desk, and you see each step as it happens.",
      "Your code, model keys and tools never leave your computer. The phone only sends words and sees replies.",
      "Nothing to open on your router or firewall: the computer makes an outgoing connection to ADCode's relay, which forwards messages and stores none.",
      "It installs like an app, opens instantly, and tells you plainly when your computer is offline.",
      "A question from the assistant no longer stalls a job until you are back at the desk: answer it from the phone and the work carries on.",
      "Chats that need you come first in the list, with a count on the app icon, so nothing waits on you unnoticed.",
      "You can see how good the connection is before you blame the assistant: bars and milliseconds, measured all the way to your computer and back.",
      "Far away or on mobile data it stays usable: replies come in bundles instead of one message per word, and a connection that stops answering is noticed within seconds and reopened by itself.",
      "You can check what a chat changed without walking back to the desk.",
      "Work in several projects at once: every folder's chats are on one list, and each new chat starts in the folder you pick and stays there, whatever the computer opens next.",
    ],
    betterThan: "Remote desktop apps stream a whole screen built for a mouse onto a phone, need a port or a separate account, and keep working only while both ends are perfect. Phone link sends the conversation, the computer's state and what each chat changed, so it is readable on a small screen and light on data, and it uses the account you already have. When you do need the screen or a terminal, Full control from my phone adds them - and only you, at the computer, can turn that on. The trade-off is honest: your computer is the host, so if it sleeps or loses power there is nothing to talk to, and Phone link cannot wake it.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "In ADCode 3, Phone link is replaced by phone remote control: scan a QR code and your phone opens a web app for this computer's threads over the same Wi-Fi. See [Control ADCode from your phone](/docs/adcode-3-phone-remote).",
        ],
      },
    ],
  },
  "phone-full-control": {
    steps: [
      "On your computer, open Phone link: in the chat box open Tools (the sliders button) and choose Phone link, or run Phone Link: Chat From Your Phone. Switch Phone link on if it is off.",
      "Under the connected phones, switch on Full control from my phone. The box turns amber while it is on. It is also in Settings, under AI.",
      "On your phone, open ADCode Remote and tap Computer at the bottom. Screen and Terminal are now unlocked.",
      "Screen: a picture of the computer's main screen appears. Press Refresh for a new one, or turn on Live to keep it updating every couple of seconds while the tab is open. Tap the picture to open it full size and pinch to zoom.",
      "Terminal: type a command, or tap a shortcut such as git status or npm test, and press the arrow. It runs in the open project's folder and the output streams in as it comes, with Done or the exit code when it ends.",
      "Press Stop on a running command to end it and everything it started. Up to three run at once, each for at most 20 minutes.",
      "Done? Switch Full control off on the computer. Anything still running stops, and the tab locks on every phone at once.",
    ],
    benefits: [
      "Check what is really on the screen, or run the tests yourself, from anywhere - no remote-desktop app, no port forwarding, no second account.",
      "It can only be turned on at the computer, so nobody with just a phone can switch it on.",
      "You always know it happened: every command shows a notice on the computer, and every command and every look at the screen is noted in ADCode's log.",
      "Off is a real off: turning it off stops running commands and locks the phone's tab immediately.",
    ],
    betterThan: "Remote-desktop tools give a phone the whole mouse-driven desktop, which is slow over a weak connection and fiddly on a small screen, and they usually need their own account and an always-on service. Here you get the two things a developer actually reaches for - a look at the screen and a terminal in the project - inside the app you already use for the chat, over the same connection. The honest limits: the screen is a picture, not something you can click, and anyone signed in to your ADCode account on a phone could use it while it is on, so treat the switch like handing over your keyboard.",
  },
  "ai-chat-folder": {
    steps: [
      "Look under the message box in the chat. The first chip is the folder the assistant works in; the one next to it is its git branch. A dot after the branch means there are uncommitted changes, and hovering says how far it is ahead or behind.",
      "To switch folder, click the folder chip and pick one of your recent folders. It opens in this window, and the chat history shows that folder's chats.",
      "For a folder that is not in the list, choose Open another folder… in the same menu. Tasks in this folder is there too.",
      "To switch branch, click the branch chip and pick a local branch. To start one, choose New branch…, type a name, and you are switched to it straight away.",
      "Branch switching waits while any chat is working, so the assistant's files are not swapped out from under it. Stop it or let it finish first.",
      "From the keyboard, run Chat: Switch Folder or Branch from the command palette (Ctrl+Shift+P) to open the same menu.",
      "On your phone, Phone link shows the same folder chip under its message box; tap it to switch the computer's folder from there.",
    ],
    benefits: [
      "You always know which project and which branch the assistant is about to change, right where you type the request.",
      "Switching project or branch is one click, not a trip to the File menu or a terminal.",
      "Uncommitted work is flagged with a dot before you switch away from it.",
    ],
    betterThan: "In most AI editors the project is whatever the window happens to have open and the branch lives in a corner of the status bar, so it is easy to ask for a change in the wrong place. Here both sit next to the message box and switch from there, and switching branch is refused while a turn is running rather than pulling files out from under the assistant. It is a quick switcher, not a full git client: merging, rebasing and remote branches stay in Source Control.",
  },
  "power-when-done": {
    steps: [
      "In the chat box, open Tools (the sliders button) and choose When done, or type /sleep. The command palette has it too: AI: When the Assistant Finishes.",
      "Pick what the computer should do: Sleep, Hibernate (Windows and Linux), Shut down, or Lock the screen.",
      "Choose Only the next time (recommended) or Every time, then Save. A reminder appears in the status bar while it is on.",
      "Hand the assistant its job and walk away. When the last working chat finishes, a countdown appears over the window and as a system notification.",
      "Cancel it with the button, Escape or Enter if you are still there. Otherwise, when it reaches zero, ADCode saves your open files (before a shutdown or hibernate) and the computer does what you chose.",
      "To change the countdown length, open Settings, then AI, then Countdown before it happens.",
    ],
    benefits: [
      "No more laptops draining overnight or desktops running for hours after the work is done.",
      "It waits for every chat, so one finishing early does not cut off another.",
      "It never acts when you pressed Stop, because then you are at the computer.",
      "Open files are saved first, so a shutdown cannot be blocked or lose work.",
    ],
    betterThan: "A scheduled shutdown has to guess how long the job takes: too early and it cuts the work off, too late and the computer sits on for hours. ADCode knows the moment the last chat is finished, and still gives you a countdown to change your mind.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "In ADCode 3 these controls are in Settings, then Labs, then Power & background: sleep or shut down 60 seconds after agents finish, with a countdown you can cancel. See [Power and background in ADCode 3](/docs/adcode-3-power-and-background).",
        ],
      },
    ],
  },
  "ads-networks": {
    steps: [
      "Open Ad network settings from the Feature library, or visit /admin/ad-networks on the ADCode website. Sign in with an administrator account.",
      "To go live with a chat partner, paste its production key into its panel at the top of the page (Imprezia's production publisher key; Zeekend's delivery has been off since 25 November 2026) and press Save key and go live. ADCode creates the connection if there is none, encrypts the key and turns delivery on at once. Test and sandbox keys are refused there; a connection holding one serves test cards that pay nobody.",
      "Under Traffic split, give each live partner a share from 0 to 100. The panel shows what part of the slots each one is asked first for: 60 and 40 send six slots in ten to the first partner and four to the second. A share of 0 keeps a partner as a backup that is asked only when the other has no card.",
      "Tick where each partner's cards may appear: the ad box above the chat (Imprezia shows a 320x50 banner there), under AI replies, and sponsored notifications. Sponsored notifications ask no partner at the moment, so that box has no effect for now. Press Save split; new slots use it within a minute.",
      "Read the Seen, 24 h and Seen, 7 days figures beside each partner: how many of its cards people actually saw, and that partner's part of the day's cards. If a partner's part is far below its share, it is not filling its slots and the other partner is covering them.",
      "Read Clicks, 7 days beside them: how many of that partner's cards people clicked, and the click-through rate (clicks as a share of cards seen). Only a real click counts, once per card; a click in the first moment after a card appears is treated as a slip and counts nothing. Clicks are counts for you, never pay. They appear once the database has migration 20261129121000.",
      "ADtention and Gravity have their own panel above Traffic split, because both are set up with a server secret rather than here. For ADtention, run wrangler secret put ADTENTION_PUBLISHER_ID in apps/web. The panel says whether it is live, whether the publisher id is set, and how many lines were served and clicked. ADtention has been live since 3 December 2026: everybody sees its real lines except administrators, who always see a line marked as a test so staff never make billable views. Until ADtention approves multi-tenant mode every ADCode user shares one 15-second window, so few lines fill. Its lines pay users nothing.",
      "In each partner's Edit form, User pay sets what a person earns per card and how many cards a day pay. The daily count is shared by all partners, so splitting the traffic never pays more cards a day than one partner did.",
      "For a documented ad-serving API, choose Generic JSON API: enter its HTTPS serve and event-verification URLs (same origin), authentication header and prefix, request templates and response field mappings, and the payout per verified view and click. Save it disabled, save its API key, Test the preview, then enable it. Direct campaigns always come first.",
      "For beehiiv, supply the publication ID and offer ID, save the API key, and test the newsletter content preview. It supplies newsletter content, not desktop delivery or verified earnings.",
      "Under Ads > Ad safety, Places in the app has a switch for each of the four places in the desktop app where a due card may appear (new chat, the Running now box, the Vibe sidebar footer, after a long terminal command), beside the views, clicks and accounts the app reported for each in the last day and week. Untick a place and press Save: within about 20 minutes every app stops drawing cards there, and its cards appear in the corner instead. Apps older than 2.9.0 have no places and ignore it.",
      "Gravity has been switched off in ADCode's code since 3 December 2026 and serves nothing. If it is switched back on, it is set up outside this panel: sign up at Gravity, copy the key from its Settings, and store it as a secret on the website's Worker: run wrangler secret put GRAVITY_API_KEY in apps/web. In Gravity's dashboard, under Placements, make two placements of type below_response named adcode-desktop-chat-below-answer and adcode-web-chat-below-answer. Until ADCode is approved by Gravity and its code is switched to production, Gravity serves test ads that earn nothing.",
    ],
    benefits: [
      "No dependence on one network: if a partner slows down, runs out of ads or is switched off, the other fills its slots straight away.",
      "Dividing the traffic never costs a card: a slot the first partner cannot fill goes to the next one.",
      "Adding the next network is a share and a few ticks in the same panel, with no app release: the split is decided on ADCode's server.",
      "Provider credentials stay on the server and are encrypted in storage; payout amounts are fixed when a card is counted, and a card can pay only once.",
      "Existing sponsored-message preferences and direct campaigns still control delivery.",
    ],
    betterThan:
      "Most ad setups hard-wire one network, or send every slot to every network at once and keep whichever answers, which multiplies requests and lowers each network's fill rate. Here each slot asks one partner first, by the share you set, and falls back only when it has to, so each network sees its fair part of real traffic, and you can see the split working in the same panel.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "ADCode 3 shows cards from ADCode's own advertisers only, so the partner settings on this page do not reach ADCode 3 apps.",
        ],
      },
    ],
  },
  "ads-advertise": {
    steps: [
      "Open adcode.bluethenics.com/advertisers and press Start a campaign (it stays in the tab bar at the top as you scroll). You do not need an account yet: the whole campaign is built first, and you sign in only to launch it. To look first, the page's Try the builder tabs let you write a card, pick an audience and see the launch steps without leaving it.",
      "Who should see your ad? Pick Every developer, or Developers in your stack. A choice moves on by itself; the bar above the question shows how many are left.",
      "If you picked your stack, tick the languages, frameworks, tools or platforms your product is for, then press Next question. Your card shows to developers working in any of them, matched on their own device - no code leaves it.",
      "Where in the world? Pick Worldwide, or Chosen countries and then tick the regions or countries you sell in.",
      "Where should a click take people? Type your page's address and press Enter. ADCode reads your product name, logo and a first line from the page; anything it fills, you can change, and Undo takes it all back.",
      "Check your brand name, add your logo (square works best; open Different logo for dark themes only if yours disappears on a dark background), then write what the card should say. The live preview beside it is the card at its real size, drawn exactly as the editor draws it; switch it between Dark and Light to check your logo and line on both editor themes. Add another version to rotate up to three messages under the same budget and see which gets clicked.",
      "How much do you want to spend in total? Pick $25, $100, $250 or $500 - each shows the verified views it buys at the flat $1 per 500 views rate - or Another amount for anything from $1 to $100,000. Every active advertiser rotates with equal priority, with no bidding.",
      "Review the campaign. Every answer is listed with a Change button beside it, so you can fix one thing without going back through the rest; once the campaign is complete again, the button under the question reads Back to review and brings you straight back. Below are the views and clicks it should buy, and Ad previews shows each card in the editor itself: switch between Desktop app and Browser editor, and between Dark and Light, and page through the versions. Give it a name if you like, only you see it.",
      "Press Sign in to launch (or Launch campaign if you are signed in). The campaign and its cards are saved at once; it starts serving when your balance covers the budget, and your first deposit is matched. A new advertiser's first cards are looked at by a person, usually within a day, and go live by themselves once approved.",
      "Follow your campaigns in the advertiser dashboard at /portal. Campaigns lists them all, with tabs for Live, Needs credits, Paused and Ended, a search box and a sort. Each campaign has its own tabs: Performance (views, clicks and the daily chart), Ads (add cards and preview them in the editor), Audience (who it reaches, and New campaign like this to run the same audience again) and Budget (spent, left, flat rate and moving unspent budget between campaigns). API and agents holds your API keys, and Refer and earn your invite link for other advertisers.",
    ],
    benefits: [
      "You pay only for views ADCode has verified on its server, from $1 per 500, so a budget is not spent on bots or cards nobody saw.",
      "Developers see your card in the editor they code in, matched to the stack they are working in - not in a feed they scroll past.",
      "One question at a time, with the answers that need nothing typed as single taps: a first campaign takes a few minutes, and nothing is charged until you add credits.",
      "The budget is a hard ceiling: the campaign stops the moment it is spent, and the flat rate ($1 per 500 verified views) with equal advertiser priority means no bidding wars.",
      "The draft is kept in your browser tab, so a reload or signing in midway loses nothing. A line at the top says when it picked up where you left off, and Start over can be undone.",
      "Every answer on the review has its own Change button, so correcting one detail never means rebuilding the campaign.",
    ],
    betterThan: "Developer ad networks usually start at a monthly minimum, sell impressions you cannot verify, and target by the website someone happened to visit. ADCode starts at $1, counts a view only when its own server has checked it, and targets the language and tools a developer has open right now - matched on their device, so nothing about their code is sent to you or to ADCode. It is honest about the trade-off too: ADCode's audience is smaller than a big ad network's, so it suits products made for developers, not every brand.",
  },
  "ads-advertiser-api": {
    steps: [
      "Sign in on the ADCode website with your advertiser account and open API and agents in the advertiser dashboard (/portal/api).",
      "Under API keys, type a name that says where the key will live, such as Checkout server or Claude Code.",
      "Tick only what the key needs. Read covers reports, campaigns and your balance. Manage lets it create, edit, pause and resume campaigns and add cards. Report conversions lets your server send sign-ups and sales. One key's permissions never include another's.",
      "Choose Live for your real campaigns, or Test to try a conversion integration without touching real figures, and press Create key.",
      "Copy the key straight away and put it in your server's secrets or your agent's settings. It is shown only this once; ADCode keeps only a fingerprint of it. If you lose it, revoke it and make another.",
      "Call the API with the key as a bearer token: curl -H \"Authorization: Bearer $ADCODE_ADS_KEY\" https://adcode.bluethenics.com/v1/advertiser-api/account answers with your account and the key's own permissions.",
      "Pull the delivery report: GET /v1/advertiser-api/reporting/delivery?groupBy=campaign gives views, clicks, spend and conversions per day; add format=csv for a spreadsheet, or groupBy=card to compare cards.",
      "To track results, make a live key with Report conversions. From then on, clicks on your cards reach your site with an adcclid value added to your link. Keep it with the visitor, and when they sign up or buy, POST it to /v1/advertiser-api/conversions with an event type, your own event id and when it happened.",
      "To check that integration first, use a Test key: POST /v1/advertiser-api/test-clicks gives a test click id to report against, and test conversions appear only when you ask for them.",
      "For an AI agent, add the MCP server. In Claude Code: claude mcp add --transport http adcode-ads https://adcode.bluethenics.com/v1/advertiser-api/mcp --header \"Authorization: Bearer $ADCODE_ADS_KEY\". In Cursor, add the same URL and header to mcp.json. Then ask it things like \"which card had the most clicks last week?\" or \"pause the Rust campaign\".",
      "When a key is no longer needed, press Revoke beside it on API and agents. It stops working on its next request.",
    ],
    benefits: [
      "Your ADCode figures land in your own dashboard or spreadsheet without copying them out of a web page.",
      "An agent can watch and adjust campaigns for you, and a read-only key means it can look but never change anything.",
      "Conversions tie sign-ups and sales back to the card that brought them, so you can see which card is worth its spend.",
      "Sending the same conversion twice records it once, so retries from your server are safe.",
      "Keys are limited by design: none can add credits, pay, change a payment method or make another key, and each works for your account only.",
    ],
    betterThan:
      "The dashboard is fine for a look once a week; the API is for teams that want the numbers where they already work and an agent that can act on them. Compared with a pixel or a third-party tracker, conversions here are sent from your own server with a click id ADCode issued, so ad blockers do not lose them and no script of ours runs on your site. The API enforces the same rules as the dashboard (paid balance, review of a new advertiser's cards, edits only while paused), so automating does not open a side door. Honest limits: reports split by day, campaign and card, not yet by placement or country, and conversions are for your measurement only; they never change what you pay.",
  },
  "workbench-annotate": {
    steps: [
      "Open the page in the Browser panel, or start the Preview.",
      "Press Annotate in its toolbar (the arrow with a sparkle), or run Annotate a Page.",
      "Click the first thing you want changed. A numbered pin drops on it; type the change and press Enter.",
      "Do the same for everything else. Drag to draw a box around an area instead of one element. Scroll as usual - pins stay on their element.",
      "Hover a note in the list to find its pin. Click a pin to edit or delete it; Clear all removes every pin.",
      "Press Send to chat. The marked-up screenshot and the numbered list go into the chat box, not sent yet - add anything else, then send.",
    ],
    benefits: [
      "No guessing which button you meant: each note carries the element's tag, its words and a selector.",
      "The screenshot shows the same numbers as the list, so the picture and the words agree.",
      "One message covers many changes.",
      "Annotating never presses the page's own buttons or follows its links.",
    ],
    betterThan: "A screenshot pasted into a chat leaves the assistant guessing which of three blue buttons you meant, and copying selectors out of devtools is expert work. Annotate gives the assistant both the picture and the exact element for every note, in a few clicks.",
  },
  "ai-model": {
    steps: [
      "Click the model name under the chat box (or run AI: Choose Model and Reasoning).",
      "Pick a provider on the left, or type part of a model's name in Search models. Free models are listed first, with a green Free badge.",
      "To see only some models, press a chip under the search box: Free, Reasoning or New. On Favourites, Free shows every free model from every provider you have connected.",
      "To change the order, use the menu beside the chips: Free first, Name, Cheapest, Newest or Largest context. ADCode remembers your choice.",
      "Click the model you want. The chip under the chat box shows it right away, and your next message uses it.",
      "To use two models at once, start a new chat (+ New) and pick a different model there. Each chat keeps the model you chose in it - switch between them and each chip shows its own.",
      "Press the star next to models you use often. They move to Favourites, at the top of the left side.",
      "Press Ctrl+1 to Ctrl+9 (Cmd on a Mac) while typing to jump between your first nine favourites.",
      "Under Reasoning, choose how hard it thinks. Auto lets the model decide; higher levels think longer and cost more.",
      "At the bottom, choose whether file changes happen right away or wait for you to look at them.",
    ],
    benefits: [
      "Switch models in the middle of a conversation without losing your place.",
      "Each chat has its own model: a free model drafting in one chat while a stronger one works through a hard bug in another, both at the same time. Choosing a model in one chat never moves the other, and each reopens on its own model after a restart.",
      "Your favourite models are one key away.",
      "You only ever see thinking levels the model really accepts, so nothing fails for asking the wrong one.",
      "Free models are never buried: they come first, are marked, and one chip lists them all, across providers.",
      "Sort by price, release date or context size to find the cheapest, newest or roomiest model without reading every row.",
    ],
    betterThan: "Most editors put the model choice in settings or a long dropdown, and the thinking level somewhere else again. Here every connected provider - including coding CLIs like Claude Code and Codex, with the models they offer your account today - your starred models, the thinking level and the edit-approval choice sit in one popover, all usable from the keyboard.",
  },
  "ai-coding-cli": {
    steps: [
      "Open Connect a model from the model name under the chat box, and choose the Coding CLIs tab.",
      "Find the tool you already use - Claude Code, Codex, OpenCode, Gemini CLI or GitHub Copilot CLI, plus Cursor Agent, Qwen Code, Kiro, goose, Kimi, Droid, Cline and the other ACP agents once they are installed. Its card says whether ADCode found it on this computer, and offers Update when a newer version is out.",
      "Press Connect. If it is installed, it becomes ADCode's model straight away. If not, a terminal opens that installs it and signs you in; come back to ADCode and it looks again by itself.",
      "Under the card, pick a model from the list. These are the models that CLI offers your account right now, with its own names and descriptions. Show all lists every one.",
      "Pick a reasoning level in the model picker if you want one (Auto, Low, Medium, High, Max). ADCode passes the nearest level that model has; Auto leaves it to the CLI.",
      "Type your message as usual. The CLI works in your open project, and each command it runs and file it reads or edits appears above its answer as a row - the same Run command, Edit file and Read file rows ADCode's own assistant draws, with a spinner while it works and a tick or a cross when it finishes. Your next message continues the same CLI session.",
      "Changed your mind about what it did? Press Undo on the reply. Every file the CLI changed in that turn goes back to how it was before the turn, and files it created are removed. The turn's diff is in Changes, as for any assistant turn. If you edited one of those files since, ADCode asks before overwriting your edit.",
      "When the CLI wants to run a command (or delete or move a file) that its own settings do not already allow, ADCode asks you in a dialog: Allow, Allow for this chat, or Deny. Deny tells the CLI you said no, and it carries on without it.",
      "With Codex, edits and commands inside your project run in its sandbox without a question. It asks the same way before anything that needs more - the network, a folder outside the project, or another tool server's tool that changes things. Turn on Full access in the chat to let it run without its sandbox and ask nothing.",
    ],
    benefits: [
      "You use the subscription you already pay for. ADCode bills nothing and never sees a password or key.",
      "The model list is live: new models appear the day the CLI offers them, without waiting for an ADCode update.",
      "Fast after the first message: each chat keeps its agent running, so a follow-up starts answering in a second or two instead of waiting for the CLI to start again (Claude Code went from 5-9 s to about 1.6 s), and the words appear as they are written.",
      "Codex streams too. ADCode talks to it through Codex's own app-server protocol, the one its IDE extension uses, so its answer appears word by word instead of all at once at the end, Stop interrupts the turn without restarting Codex, and the commands it wants to run outside its sandbox come to you as a question instead of failing.",
      "One open standard, many agents: everything except Claude Code and Codex is connected through the Agent Client Protocol, so a new agent that speaks it works the same way - models, streaming, stopping and tools.",
      "The model picker opens at once even with several CLIs installed: it shows each CLI's last known models straight away and swaps in the live list a few seconds later.",
      "Claude Code, Codex, OpenCode and every ACP agent that accepts tool servers get ADCode's own tools on every message - the live preview, page viewer, page audit, skills, connectors and the Browser - so they can check what they built.",
      "No silent stalls: a quiet CLI shows that it is still working, and when it needs a permission it asks you in ADCode instead of refusing by itself and stopping part way. Before, Claude Code turned down every command its settings did not cover and then told you to approve a prompt that never appeared.",
      "Fewer tokens per turn: your editor context goes with a message only when it changed, and ADCode no longer pastes its own instructions (up to 8,000 characters) into every message - text the CLI kept in its history and paid for again on every later request.",
      "Each chat keeps its own CLI session, in its own project, and continue after a failure resumes the CLI's session with everything it had done.",
      "A CLI's work reads like ADCode's own: tool rows instead of a stream of text lines, and one-click Undo with a diff for every turn that changed files - including files a command it ran changed, which git picks up. In a terminal, undoing a CLI's edits means git checkout and hoping you had nothing else uncommitted; ADCode keeps your own uncommitted work as it was before the turn.",
    ],
    betterThan: "Running a CLI in a terminal gives you its model but none of your editor: no open file, no selection, no preview to check its work, no per-turn Undo, and a model list you have to remember by name. Other editors that wrap a CLI usually hard-code a few model names. ADCode asks the CLI itself for its models - the same list its own picker shows - and gives the CLI ADCode's preview, page checks and connectors, so the agent you already pay for can see and test the app it is building.",
  },
  "ai-tool-bridge": {
    steps: [
      "Leave Let other AI tools use ADCode on (it is on by default; Settings, under Assistant).",
      "Using Claude Code, Codex or OpenCode as ADCode's chat model? There is nothing else to do: ADCode hands it the tools on every message.",
      "Using an agent in its own terminal or another editor? Open Tools, choose Memory, find Let other AI tools use ADCode, and press Copy on the config for that tool.",
      "Paste it once: run the command for Claude Code, add the JSON to Cursor's mcpServers file, or add the lines to ~/.codex/config.toml.",
      "Ask your agent to do something only ADCode can - open the preview and check the page, run a connector, use the Browser with your sign-ins. If ADCode needs your OK, a dialog opens in ADCode saying another AI tool is asking.",
    ],
    benefits: [
      "The agent you already talk to can open and check your app in ADCode's preview, audit the page at phone and desktop sizes, load skills and call your connectors.",
      "It only listens on this computer and needs a key; requests from web pages are refused.",
      "Anything ADCode would ask you about still asks you, in ADCode, and says who is asking.",
    ],
    betterThan: "Most coding agents cannot see the app they are building or reach your signed-in accounts, so you end up checking pages and running steps by hand. The bridge lends them ADCode's preview, page checks, Browser and connectors through the standard MCP protocol, without giving any of them a way past ADCode's own permission dialogs.",
  },
  /* ── Editing ─────────────────────────────────────────────────────────── */

  "ai-code-mode": {
    steps: [
      "Nothing to set up: code mode is on by default for every model except local ones. Check it under Settings > AI > Code mode.",
      "Ask for something that needs many reads or searches - for example: which of our React components still use the old Button, and how many times each?",
      "Watch the chat. Instead of a read_file card for every file, you see one run_code step: the assistant wrote a short script that searched, read each match and counted, and the card shows what the script printed and a line such as Tool calls: search x1, read_file x14.",
      "Approvals work as they always do. If your agent rules ask before editing src/**, or Full access is off, a script that edits there shows the same dialog a direct edit would, and a deny rule stops the call inside the script.",
      "Undo works as it always does: edits a script makes land in the turn's checkpoint, so Undo in the chat puts them back.",
      "To turn it off, switch off Code mode in Settings > AI. The next message goes back to one tool call per step.",
    ],
    benefits: [
      "Multi-step work costs far fewer tokens: files read in a script never enter the conversation, so later steps do not pay for them again. In ADCode's benchmark a five-file survey used 48% fewer input tokens than reading every file in one step (83% fewer than one file per step), and a sixteen-call one 75% fewer (97%).",
      "It costs little when unused: 137 tokens a request for its definition and one line of guidance, mostly served from the provider's cache.",
      "Fewer model round trips: loops, filters and retries run as code in milliseconds instead of a model turn each.",
      "No new risk: every call in a script goes through the same rules, hooks, approval dialogs, Full access check and Undo checkpoint as a direct call. A script cannot reach the network, your files or the system except through those tools.",
      "Rarely used tools cost nothing up front: a script reads a tool's TypeScript signature only when it needs it.",
    ],
    betterThan: "Most coding agents send every tool result back through the model, so a task that reads twenty files carries all twenty to the end. Code mode is the approach Anthropic and Cloudflare described for MCP - the model writes code against a typed API and only the answer comes back - built into ADCode's own agent, for its own tools and your MCP servers, with the same permissions as everything else. It is not a replacement for direct tool calls: a single read or edit is still one call, and the assistant is told to use scripts only where they pay off. Scripts run in a QuickJS sandbox for at most 30 seconds (120 if asked) and 64 MB, with their output clipped to about 6,000 characters.",
  },
  "editing-accept-on-enter": {
    steps: [
      "Turn it on in Editing settings - it is off by default, so Enter always starts a new line.",
      "Type until the suggestion list appears, then keep typing to narrow it.",
      "Press Enter to take the highlighted suggestion at once.",
      "Tab still takes suggestions either way.",
    ],
    benefits: [
      "Fast typists stop paying an extra keystroke for every accepted suggestion.",
      "It is a separate switch from suggestions entirely, so you tune one habit without losing the other.",
    ],
    betterThan:
      "Editors that hard-wire Enter to accept suggestions make the trade-off for you. ADCode treats it as a per-person habit: one switch, and both keys keep a useful meaning.",
  },

  "editing-auto-rename-paired-tag": {
    steps: [
      "Click into the name of an opening tag and start typing its replacement.",
      "The matching closing tag changes character for character as you type.",
      "If the rename went wrong, one Ctrl+Z undoes both sides together.",
      "It works in HTML, XML, JSX, and template languages out of the box.",
    ],
    benefits: [
      "Halved tags never drift apart, so the 'mismatched tag' error stops existing.",
      "Undo treats the pair as one edit - you never end up with a half-renamed element.",
    ],
    betterThan:
      "Manual renaming means hunting the closing tag by eye in nested markup. Pairing the rename at edit time removes a whole class of breakage that template engines then report at the wrong site.",
  },

  "editing-auto-close-tags": {
    steps: [
      "Type an opening tag like <section> and finish it with >.",
      "The closing tag appears immediately, cursor left in the middle.",
      "Type </ to close a tag yourself and ADCode finishes the rest.",
      "On by default in HTML, XML, JSX, and template files.",
    ],
    benefits: [
      "The most common way markup breaks - a forgotten closing tag - stops happening.",
      "You never type a closing tag twice; the editor and you stay out of each other's way.",
    ],
    betterThan:
      "Editors without this rely on the browser or compiler to catch the imbalance later. Writing the closing tag at the same moment as the opening means the file is well-formed after every keystroke.",
  },

  "editing-bracket-pair-colorization": {
    steps: [
      "Nothing to do - it is on. Look at any nested expression.",
      "Each bracket and its partner share a colour; deeper levels take the next colour.",
      "If the colours ever feel noisy, switch it off in Editing settings.",
    ],
    benefits: [
      "Matching a bracket to its partner becomes spotting a colour, not counting depth.",
      "Works everywhere - code, config, JSON - with no per-language setup.",
    ],
    betterThan:
      "Editors that colour every bracket the same force you to count. Colour-coding by depth turns bracket-matching from an exercise into a glance.",
  },

  "editing-code-folding": {
    steps: [
      "Hover the margin beside a function or block - the fold arrow appears.",
      "Click it to collapse the block to one line. Click again to expand.",
      "Prefer keys? Ctrl+Shift+[ folds the block at the cursor; Ctrl+Shift+] opens it.",
      "Folded state is yours alone - it never changes the file on disk.",
    ],
    benefits: [
      "Long files become skimmable: fold everything except what you are working on.",
      "The structure stays visible as '...' markers instead of vanishing entirely.",
    ],
    betterThan:
      "Scrolling a 2,000-line file costs attention every time. Folding lets the file stay long where it needs to be and short where you are.",
  },

  "editing-comment-tones": {
    steps: [
      "Turn it on in Editing settings - it is off by default.",
      "Start a line comment with ! for a warning, ? for a question, or * for a highlight; each takes its own colour.",
      "A comment starting with // extra slashes fades instead, marking code you commented out.",
      "Block comments are deliberately untouched: their leading asterisk is a convention, not an intent.",
    ],
    benefits: [
      "Warnings, open questions, and dead code stop rendering as the same grey sentence.",
      "Intent travels with the comment itself - no plugin, no config file per project.",
    ],
    betterThan:
      "TODO-highlighters catch tags but lump every other comment together. Toning by the first character makes the whole comment stream readable at a skim, including the 'this is commented-out code' case everyone gets wrong.",
  },

  "editing-column-selection": {
    steps: [
      "Turn it on in Editing settings when you need it.",
      "Drag with the mouse: the selection is a rectangle - a straight column down the lines.",
      "Type or paste to edit every row of the rectangle at once.",
      "Turn it back off afterwards - while on, every drag is a box, which is not what you want normally.",
    ],
    benefits: [
      "Stripping the same prefix, or aligning a column of values, is one drag instead of one edit per line.",
      "It is a mode you toggle deliberately, so it never surprises you mid-edit.",
    ],
    betterThan:
      "Most editors bury column selection behind an undocumented modifier key where it fires by accident or stays undiscovered. ADCode makes it an explicit mode you choose for a job and put down afterwards.",
  },

  "editing-indent-guides": {
    steps: [
      "On by default - faint vertical lines mark each indentation level.",
      "The guide for the block your cursor is in highlights brighter than the rest.",
      "In brace languages they follow the structure; in Python and friends they are the structure.",
    ],
    benefits: [
      "You can see which lines belong together without selecting anything.",
      "The active-block highlight answers 'which loop am I in' continuously.",
    ],
    betterThan:
      "Guides that show all levels equally just add visual noise. Highlighting the enclosing block turns guides from decoration into orientation.",
  },

  "editing-inline-error-lens": {
    steps: [
      "Turn it on in Editing settings - it is off by default to keep the editor quiet.",
      "Write code - errors and warnings render their message at the end of the offending line.",
      "The text is dimmed and truncated so code always wins the space.",
      "The lens hides on the line you are typing on, and returns when you move away.",
      "Hover, or open the Problems panel, for the full detail.",
    ],
    benefits: [
      "You find out a line is broken while your eyes are still on it.",
      "No hover-hunting and no panel-diving for the one-line answer.",
    ],
    betterThan:
      "A squiggle demands a hover; a panel demands a click. Putting the message at the end of the line costs zero interaction - the error announces itself where you will fix it.",
  },

  "editing-inline-git-blame": {
    steps: [
      "Turn it on in Editing settings - it is off by default, because it adds text all day.",
      "Click any line; a quiet note at its end says who last changed it and when.",
      "Need the full story? The Git section's blame and timeline pick up from here.",
    ],
    benefits: [
      "'Why is this line here' is answered without leaving the file.",
      "Off by default stays out of the way of people who never ask that question.",
    ],
    betterThan:
      "Opening a blame view splits you out of the file. An inline note answers the everyday question - who, when - exactly where the question arose.",
  },

  "editing-minimap": {
    steps: [
      "Turn it on in Editing settings - it is off by default.",
      "The right edge shows the file reduced to a thumbnail.",
      "Click anywhere on the minimap to jump straight there.",
      "Drag the highlighted viewport box to scrub through the file.",
    ],
    benefits: [
      "You navigate by shape - 'the dense block near the top' - which is how you actually remember code.",
      "Big files become one gesture instead of a search or a scroll journey.",
    ],
    betterThan:
      "A scrollbar tells you where you are; a minimap tells you where everything is. Shape-based navigation beats position guessing on any file longer than a screen.",
  },

  "editing-path-autocomplete": {
    steps: [
      "Start typing a path in an import, require, or quoted string.",
      "The real files and folders from your project appear as suggestions.",
      "Pick one, or type / to descend into a folder and keep going.",
      "It only offers what exists, so a completed path cannot be wrong.",
    ],
    benefits: [
      "Broken-import-from-typo stops being possible at the point of typing.",
      "You stop memorising directory layouts - the project itself fills in its own shape.",
    ],
    betterThan:
      "Typo'd paths fail loudly only at build time, one step removed. Completing from the actual file tree moves the guarantee to the first keystroke.",
  },

  "editing-spell-check": {
    steps: [
      "Turn it on in Editing settings - it is off by default.",
      "Or run Edit - Check Spelling in Comments on demand; results land in the Problems panel, including an explicit 'nothing found'.",
      "Misspelled words get a wavy underline; click the lightbulb for the fix.",
      "Only real comments are checked, and only words with a known correction are flagged - library names and product names pass.",
      "Code is never spell-checked: an identifier is named, not spelled.",
    ],
    benefits: [
      "The one class of typo no compiler can see finally gets a check.",
      "Conservative flagging means the check never becomes the noise you switch off.",
    ],
    betterThan:
      "Most spell plugins underline everything unfamiliar, training you to ignore the colour entirely. Flagging only correctable words keeps every underline worth clicking.",
  },

  "editing-sticky-scroll": {
    steps: [
      "Turn it on in Editing settings - it is off by default.",
      "Scroll down inside a long function.",
      "The enclosing context - function, class, loop headers - stays pinned at the top.",
      "Click a stuck line to jump straight back to it.",
    ],
    benefits: [
      "You never lose which function you are inside, however deep in it you scroll.",
      "The pinned headers double as one-click navigation back up.",
    ],
    betterThan:
      "Scroll-up-to-check is the default workflow everywhere without this, and it costs your place twice. Pinning the context removes the question entirely.",
  },

  "editing-todo-highlighting": {
    steps: [
      "On by default - write TODO, FIXME or HACK in a comment and it takes a colour.",
      "Only real comments count; the word TODO inside a string is left alone.",
      "Edit - List TODOs and FIXMEs gathers every one from your open files into the Problems panel, and says so plainly when there are none.",
      "The list doubles as a checklist: close the loop on each and watch the panel empty.",
    ],
    benefits: [
      "Notes-to-self stop dissolving into the mass of ordinary comments.",
      "One command turns scattered intentions into a project-wide index.",
    ],
    betterThan:
      "Leaving TODOs invisible means relying on memory or grep later. Highlighting plus a one-command index means the notes actually get read - which is the only reason to write them.",
  },

  "editing-trailing-whitespace": {
    steps: [
      "Turn it on in Editing settings - off by default, since it is noise while you are not hunting.",
      "Spaces and tabs stranded at line ends render as faint marks.",
      "Clean them up by hand, or let format-on-save trim them from then on.",
    ],
    benefits: [
      "Diffs stop containing invisible space changes nobody meant to make.",
      "Whitespace-sensitive formats stop hiding their fragility.",
    ],
    betterThan:
      "Configured into most editors globally, visible whitespace becomes permanent noise. As an off-by-default lens for when you care, it is a tool, not a wallpaper.",
  },

  "editing-word-suggestions": {
    steps: [
      "Keep typing - words you have already used in the file appear as suggestions.",
      "Press Tab or Enter to take one, Escape to keep typing on your own.",
      "No configuration; it is the automatic floor under every language.",
    ],
    benefits: [
      "Long project-specific names stop needing to be retyped perfectly.",
      "Even languages with zero tooling get a useful suggestion list.",
    ],
    betterThan:
      "Editors with no completion fallback leave un-tooled languages completely unassisted. Suggesting words already in the file is always right about spelling and always local.",
  },

  "editing-file-templates": {
    steps: [
      "Create a new file with a known extension - say index.html or main.c.",
      "The standard opening boilerplate is already there.",
      "Want it empty instead? One Ctrl+Z clears the template cleanly.",
    ],
    benefits: [
      "The least memorable lines of every language stop having to be remembered.",
      "Boilerplate arrives with the cursor in the right place, so you start writing immediately.",
    ],
    betterThan:
      "Snippet systems make you define or import templates before any exist. Shipping sensible ones per extension means the first file of every kind starts right.",
  },

  "editing-multi-cursor": {
    steps: [
      "Ctrl+click where you want a second cursor - everything you type now happens in both places.",
      "Select a word and press Ctrl+D repeatedly to place a cursor on each copy of it.",
      "Press Ctrl+Alt+Up or Ctrl+Alt+Down to stack cursors straight down a column of lines.",
      "Edit as usual - typing, pasting, and formatting apply at every cursor at once.",
      "Press Escape when you are done to collapse back to a single cursor.",
    ],
    benefits: [
      "Renaming a repeated word takes one edit instead of six.",
      "Lining up data or stripping a common prefix across many lines happens in a single action.",
      "Every cursor shares one undo step, so one Ctrl+Z undoes the whole batch cleanly.",
    ],
    betterThan:
      "Most editors bolt multi-cursor on through extensions or hide it behind modes. In ADCode the three ways of adding a cursor work identically everywhere, and Escape always gets you out - there is no mode to get stuck in.",
  },

  "editing-suggestions": {
    steps: [
      "Type - the suggestion list appears after a couple of characters.",
      "Keep typing to narrow the list; the best match is highlighted.",
      "Press Tab or Enter to take the highlighted suggestion.",
      "Press Escape to dismiss the list and keep typing on your own.",
      "If Enter should mean a new line rather than taking a suggestion, turn off \"Accept suggestion with Enter\" in Editing settings.",
    ],
    benefits: [
      "You stop retyping long names - and stop mistyping them.",
      "The list draws on the language server when one exists, so suggestions are accurate, not guesses.",
      "Even in languages with no tooling, words already in the file are offered.",
    ],
    betterThan:
      "Out of the box, most editors suggest nothing until you have installed a language extension. ADCode falls back to suggesting real words from your file, then quietly upgrades to full language intelligence when a server is available - useful at zero configuration, sharper with it.",
  },

  "editing-plain-english-errors": {
    steps: [
      "Write code that produces a compiler or linter error as usual.",
      "Read the first line under the squiggle - that is the plain-English rewrite.",
      "Hover the error, or check the Problems panel, to see the compiler's exact original wording underneath.",
      "Search for the original wording when you need the deeper explanation the compiler links to.",
    ],
    benefits: [
      "You get the meaning immediately, not after decoding jargon.",
      "The original message is never hidden, so web searches and issue reports still work.",
      "It applies to every diagnostic - errors, warnings, and lint output alike.",
    ],
    betterThan:
      "Other editors show you the compiler's raw output and leave the translating to a search engine. ADCode does the translation in place, keeps the source text for when precision matters, and never lets the rewrite replace the truth - it sits above it.",
  },

  /* ── Finding your way ────────────────────────────────────────────────── */

  "navigation-breadcrumbs": {
    steps: [
      "Look above the editor - the trail reads workspace, folder, file, then the symbol your cursor is in.",
      "Click the workspace or a folder to browse its files and sibling folders.",
      "Click the file for sibling and recent files, Quick Open, copy path, reveal, rename, and compare or history actions.",
      "Click a symbol crumb to search that file's outline.",
      "From the keyboard: focus the trail, use Left and Right between levels, Down or Enter to open one, then type to filter the list.",
    ],
    benefits: [
      "'Where am I' is answered without touching the explorer.",
      "Every crumb is a menu - navigation, file actions and structure all hang off the same line.",
    ],
    betterThan:
      "Static breadcrumb trails are decoration: text you can read but not use. Here every segment is a working menu, so the trail is the shortest path to everything above your cursor.",
  },

  "navigation-go-to-definition": {
    steps: [
      "Click a name - a preview of its definition opens under the line, keeping your place.",
      "Click the preview's title, or Ctrl+click the name, to actually jump there.",
      "Press Escape to close the preview when it answered the question.",
      "Read the honesty label: 'resolved' means a language server found it for certain; 'matched by name' means same-name candidates.",
    ],
    benefits: [
      "Following a call to its source takes one click, not a search-and-scroll.",
      "The resolved/matched label tells you when to trust the answer fully.",
    ],
    betterThan:
      "Most editors either have a server and get this right, or silently guest-match by name and get it plausibly wrong. Showing which kind of answer you got removes false confidence from the fallback.",
  },

  "navigation-outline": {
    steps: [
      "On by default - open the Structure popup from the activity bar.",
      "The current file's functions, classes and sections draw as a tree.",
      "Click any entry to jump straight to its line.",
      "Swap to the project tab for the same view across the whole codebase.",
    ],
    benefits: [
      "Every file gets a table of contents generated from its real structure.",
      "Jumping inside a long file replaces scrolling entirely.",
    ],
    betterThan:
      "A scrollbar presumes you remember where things are; an outline presumes nothing. Tree view with jump-on-click turns 'long file' from a hazard into a non-issue.",
  },

  "navigation-symbol-search": {
    steps: [
      "Press Ctrl+T.",
      "Type the name of the function, class or variable - you do not need to know what holds it.",
      "Results show the kind of thing and the file it lives in; arrow through them.",
      "Enter lands you exactly on the definition, regardless of where it lives.",
    ],
    benefits: [
      "Names are how you remember code - this search matches how memory works.",
      "Cross-file search by symbol beats knowing a directory tree.",
    ],
    betterThan:
      "File-based navigation asks you to remember two things - the name and its container. Symbol search asks for only the one you actually remember.",
  },

  "navigation-fuzzy-file-open": {
    steps: [
      "Press Ctrl+P.",
      "Type two or three letters of the file's name - order does not matter.",
      "Arrow through the ranked results; the path is shown so similarly named files are easy to tell apart.",
      "Press Enter to open the highlighted file.",
    ],
    benefits: [
      "The tree becomes somewhere you browse, not somewhere you hunt.",
      "Misspellings still find the file - 'ushnd' finds 'useHandler.ts'.",
      "Recent files rank higher, so 'the one I just had open' is usually result one.",
    ],
    betterThan:
      "This used to be the headline feature of a paid IDE. Here it is built in from the first launch, with no indexing pause on big projects - the ranking runs off the file tree you already have.",
  },

  "navigation-global-search": {
    steps: [
      "Press Ctrl+Shift+F.",
      "Type the text, or a regular expression pattern if you need one.",
      "Narrow the scope with include/exclude patterns - say, only *.tsx files.",
      "Review the matched lines grouped per file before touching anything.",
      "Type the replacement and press Replace All, or replace just the matches you approve one file at a time.",
      "For a file in a folder your .gitignore leaves out, open it from the file tree instead - search skips those folders, along with node_modules, build output, and the .claude/worktrees copies coding agents make.",
    ],
    benefits: [
      "You see every hit before anything changes - no surprise diffs.",
      "Pattern search catches variants a plain find misses.",
      "Results stay live as you edit, so renames across many files stay trackable.",
      "Results come from your code, not from build output or an agent's second copy of the project - and a replace never rewrites those copies behind your back.",
    ],
    betterThan:
      "Where many editors push you to an extension for project-wide replace with review, ADCode treats preview-before-change as the default path. Combined with gutter diffs and git, every mass edit stays visible and reversible.",
  },

  /* ── Formatting ──────────────────────────────────────────────────────── */

  "formatting-formatter": {
    steps: [
      "Press Shift+Alt+F anywhere in a file.",
      "If a language server is running for that language, ADCode asks it - it understands the language more precisely.",
      "Otherwise ADCode's own built-in formatter does the tidying.",
      "A language nothing can format is left untouched rather than damaged.",
    ],
    benefits: [
      "One shortcut ends spaces-versus-tabs debates permanently.",
      "Zero installation - the formatter ships inside the editor, with language-server upgrade built in.",
    ],
    betterThan:
      "Configuring a formatter per language is the setup chore that eats an afternoon. A built-in default that defers to a language server when one exists gives you the right answer from the first file.",
  },

  "formatting-format-on-save": {
    steps: [
      "Turn it on in Formatting settings - it is off by default, so saves never rewrite your file uninvited.",
      "Open any file and edit it as usual.",
      "Save with Ctrl+S.",
      "The formatter tidies the file first; then the save lands.",
      "Prefer to tidy manually? Press Shift+Alt+F any time.",
    ],
    benefits: [
      "Your files never drift out of house style - nobody has to remember anything.",
      "Diffs stay about your change, not about whitespace.",
      "If a formatter cannot handle the language, the save proceeds untouched rather than mangling the file.",
    ],
    betterThan:
      "Zero install is the difference. Most setups need a formatter extension, a config file, and a settings toggle before the first save formats anything. In ADCode the formatter is built in, defers to a language server when one exists, and formats on save once you opt in.",
  },

  "formatting-lint-diagnostics": {
    steps: [
      "Type as usual - problems underline themselves while you work.",
      "Red means broken, yellow means suspicious.",
      "Hover an underline for the detail, rewritten in plain English above the original message.",
      "Open the Problems panel to see every finding across the project in one list.",
    ],
    benefits: [
      "Mistakes cost seconds, not test runs.",
      "Findings arrive as you type, so context is still in your head when you fix them.",
      "Everything collects in one panel - nothing hides in a tab you forgot to open.",
    ],
    betterThan:
      "Linters elsewhere are an install-and-configure ritual. ADCode surfaces diagnostics from the tools already on your machine, the moment they exist, and explains them in sentences before showing you raw codes.",
  },

  "formatting-organize-imports-on-save": {
    steps: [
      "Turn it on in Formatting settings; it is deliberately off by default.",
      "From then on, every Ctrl+S also sorts the import block and drops imports nothing uses.",
      "Want it once rather than always? Edit - Organize Imports does it on demand, and tells you when everything was already tidy.",
      "Off by default because it can delete a line you did not ask it to - that choice should be yours.",
    ],
    benefits: [
      "Import lists stop accumulating the debris of past refactors.",
      "Sorted imports make scanning dependencies instant and diff-clean.",
    ],
    betterThan:
      "Import tidying is either automatic-and-silent (deleting things by surprise) or manual-and-never-done. Offering both - on command by default, on save by choice - is the honest middle.",
  },

  /* ── Understanding a project ─────────────────────────────────────────── */

  "structure-project-tree-lines": {
    steps: [
      "On by default - look at the file explorer.",
      "Connecting lines join each file to the folder it lives in.",
      "Turn it off in Settings for plain indentation instead.",
    ],
    benefits: [
      "Nesting is readable at a glance instead of an estimation exercise.",
      "Deep module trees stop collapsing into a wall of indented names.",
    ],
    betterThan:
      "Indentation-only trees make you measure depth by eye. Drawing the lines removes the measuring, which is all the treelines ever needed to do.",
  },

  "structure-missing-classes": {
    steps: [
      "On by default - a class name that no stylesheet defines is flagged.",
      "Open View - Find Classes Nothing Defines to check the file in front of you on demand.",
      "Results appear in the Problems panel alongside everything else; it says so plainly when every class resolves.",
    ],
    benefits: [
      "The silent 'looks unstyled for no reason' bug becomes a named line in Problems.",
      "Typos in class names are caught where they are typed, not on some page later.",
    ],
    betterThan:
      "A mistyped class fails silently - the element simply stays unstyled. Flagging names that resolve to nothing turns a browser-console mystery into an editing-time fix.",
  },

  "structure-unused-selectors": {
    steps: [
      "Off by default. View - Find Unused CSS Rules runs it on the open stylesheet on demand, whatever the setting.",
      "It answers 'every rule matches something' when nothing is dead.",
      "Turn the setting on to have findings appear as you work.",
      "Caveat: it compares names, so classes built at runtime or by CSS modules escape it - trust it less on those projects.",
    ],
    benefits: [
      "Stylesheets stop growing forever - dead rules become visible and removable.",
      "On-demand scanning means the check exists even on projects where the automatic version would lie.",
    ],
    betterThan:
      "Dead-CSS detectors that claim certainty lie on modern tooling and get switched off. One that states its limits - and stays reachable on demand - keeps being used for years.",
  },

  "structure-selector-to-elements": {
    steps: [
      "Open the Structure popup with a CSS file in front of you.",
      "Pick a rule; the elements it styles are listed beside it.",
      "Click through any listed element to jump to where the markup uses it.",
    ],
    benefits: [
      "A class stops being a string nobody can trace and becomes a list of places it is used.",
      "Impact of changing a rule is knowable before you change it.",
    ],
    betterThan:
      "Asking 'what does .card actually hit' usually means a project-wide text search with noisy results. A real CSS-to-markup link gives the exact answer in one popup.",
  },

  "structure-element-to-rules": {
    steps: [
      "Open the Structure popup against your markup - HTML, JSX, Vue, Angular, or Handlebars.",
      "Pick an element; every rule styling it is listed.",
      "Click a rule to jump into the stylesheet that defines it.",
    ],
    benefits: [
      "'Why does this look like this' is answered without grep.",
      "Works across all five template styles the same way.",
    ],
    betterThan:
      "Reverse-lookup of styles is usually a browser-tool trick that only works on the rendered page. Doing it in the source editor means never leaving the desk to answer the question.",
  },

  /* ── Languages ───────────────────────────────────────────────────────── */

  "language-custom-servers": {
    steps: [
      "Open Settings and find Additional language servers.",
      "Write one line per language as 'language: command' - 'zig: zls' or 'elm: elm-language-server --stdio'.",
      "Click away from the box; it takes effect immediately.",
      "Open a file in that language: the server starts and full intelligence arrives.",
    ],
    benefits: [
      "Any language with a language server becomes first-class in one line.",
      "No extension ecosystem to grow or wait on - the standard protocol is the plugin format.",
    ],
    betterThan:
      "`Marketplace extension per language` is a lottery - coverage is patchy and quality varies wildly. One line to a standard server gets you the same intelligence everyone else has, from the same tool.",
  },

  "language-lsp-client": {
    steps: [
      "Install your language's language server once, the way its documentation says (for Rust that is rust-analyzer, for TypeScript it is usually already present).",
      "Open a file in that language - ADCode starts the server automatically.",
      "Suggestions, go-to-definition, rename, and precise errors upgrade immediately.",
      "For a language ADCode does not know yet, add its server under Additional language servers - one line, no restart.",
    ],
    benefits: [
      "Real understanding instead of word-matching: definitions resolve, renames are safe.",
      "You pick the server version - upgrades happen on your schedule.",
      "Nothing phones home; the helper runs on your machine, reading your project locally.",
    ],
    betterThan:
      "Typical editors bundle their own versions and decide what you get. ADCode speaks the standard protocol and uses the servers you already have, giving you the same intelligence as your command-line tools without duplicate tooling.",
  },

  "language-dap-client": {
    steps: [
      "Click left of a line number to set a breakpoint - a red dot appears.",
      "Press F5 to run under the debugger.",
      "When the program stops, read every value in scope in the side panel.",
      "F10 steps over the next line, F11 steps into a function call.",
      "Press F5 again to continue to the next breakpoint or the end.",
    ],
    benefits: [
      "You see the real state of the program, not whatever print statements you remembered to add.",
      "Breakpoints survive restarts, so repeat runs stop in the same places.",
      "Languages without a debug adapter say so honestly instead of offering dead buttons.",
    ],
    betterThan:
      "Print-debugging only shows the values you remembered to print. ADCode includes visual debugging for JavaScript, TypeScript, and Python out of the box, so you can inspect the full state at each breakpoint.",
  },

  "language-tree-sitter-highlighting": {
    steps: [
      "On by default - nothing to install.",
      "Open a file; ADCode loads that language's grammar the first time it is needed.",
      "If a grammar ever fails to load, highlighting falls back to the simpler method rather than turning off.",
    ],
    benefits: [
      "Keywords inside strings, nested templates, and other tricky spots colour correctly.",
      "The same parse tree powers outline and folding, so everything agrees about the structure.",
    ],
    betterThan:
      "Regex highlighting gets confused exactly where code gets interesting. Real parsing means the colours describe the program, not the spelling of the words.",
  },

  /* ── The assistant ───────────────────────────────────────────────────── */

  "ai-operates-adcode": {
    steps: [
      "Open the assistant and say what you want done in ADCode, in plain words: \"connect Roblox Studio\", \"switch to the light theme\", \"show my AI usage\". Or run AI: Set Up a Connector for Me from the command palette.",
      "The assistant looks the feature up in ADCode's own feature list, so its answer about what ADCode can do is checked, not guessed.",
      "It runs the command or changes the setting itself. For a connector it saves the server, connects it and reads its tools.",
      "When a step needs your yes - starting a connector's program, removing a connector, a setting that changes ads, updates or where its edits land - a dialog asks you. Nothing in those categories happens without it.",
      "For Roblox Studio, turn on Enable Studio as MCP server inside Studio (Assistant, then ..., then Manage MCP Servers). That switch lives in Roblox, so the assistant tells you to flip it instead of claiming it did.",
      "Once the tools are enabled, ask for the actual work - \"add a leaderboard script\", \"list what is in Workspace\" - and the assistant calls the connector. Each call shows in the chat's timeline; turn on Ask before connector tools in Settings to approve every call first.",
    ],
    benefits: [
      "You never have to learn where a switch lives to use it. Ask, and it is done.",
      "Connecting an MCP server - Roblox Studio, Playwright, Figma, Context7 or your own - is one sentence, not a JSON file and a restart.",
      "The assistant does not invent limits. It answers \"ADCode can't do that\" only after looking, and says \"I don't know\" when it does not.",
      "Approvals stay where they matter: programs that start, tools that act outside your project, and settings that change money, updates or how edits land.",
    ],
    betterThan:
      "Most AI editors' assistants know the code but not the editor they live in, so they send you hunting through settings - and sometimes confidently say a feature does not exist. ADCode's assistant reads the same feature catalogue its Feature library is built from, and acts through the same commands and settings you would use. Other MCP clients need you to paste a config and restart; here the assistant adds and connects the server while you watch.",
  },

  "ads-partner-notifications": {
    steps: [
      "No ad partner is asked for a sponsored notification. ADCode 2.6.6 and later ask for none at all; versions 2.6.1 to 2.6.5 still send ADCode's card page a short question naming your open languages, and the page turns it away, so nothing reaches a partner. The switch is still in Settings > Ads (Sponsored notifications from ADCode's ad partner); whichever way it is set, no partner hears anything.",
      "Sponsored notifications from ADCode's own advertisers are unchanged: they follow your Frequency in Settings > Ads, every 5 minutes on Max, 10 on Standard, 30 on Light.",
      "Partner cards still appear in the box above the message box after a finished AI reply. That is Sponsored cards under AI replies, with its own switch in Settings > Ads.",
    ],
    benefits: [
      "A partner is only ever asked about a message you actually wrote. A notification has no conversation behind it, so no partner is asked.",
      "Nothing about your project goes to an ad partner for a notification, not even the names of the languages you have open.",
      "ADCode's own sponsored notifications keep the same schedule, daily limit and quiet times as before.",
    ],
    betterThan:
      "Editors that show ad-network ads usually let the network fill any moment they choose, with whatever the editor tells it. ADCode asks a partner only about an exchange you wrote, once, and asks nothing at all for a notification.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "ADCode 3 shows sponsored cards from ADCode's own advertisers only. No ad partner fills them. Choose how often in Settings, then ADCode account, then Sponsored cards: Off, Light, Standard or Max.",
        ],
      },
    ],
  },

  "ads-chat-sponsored": {
    steps: [
      "From ADCode 2.5.1 it is on, unless you switched sponsored messages off. The app says so once in a card at the bottom right that says what is sent, with Turn off, Settings and OK.",
      "To turn it off or back on, open Settings, choose Ads, and switch Sponsored cards under AI replies. Sponsored messages must be on as well.",
      "Ask the assistant something, in the desktop app or the web version. When it finishes answering, ADCode offers that exchange to one of its ad partners, once. ADCode's administrators decide which partner is asked first; if it has no card, the next partner may fill the slot. Today the partner is Imprezia.",
      "The card sits in a box just above the message box. Imprezia's is a small banner, chosen without sending your message. It stays until the next finished reply brings a new card; the same exchange is never offered again, and nothing is ever asked in your name that you did not write. Clicking it opens your browser; the editor itself never navigates.",
      "Every partner card you are shown credits your earnings once, at the rate for the country you are in (Earnings shows yours), at most three a minute, and up to a daily number counted across all partners. In the web version only the tab you are using earns; more tabs do not earn more.",
      "A card stays at least 20 seconds, and does not change while your pointer is on it, so you can read it before the next one arrives. A click in the first moment after a card appears opens nothing, so a card that slides in under your pointer is never opened by mistake.",
      "ADtention, live since 3 December 2026, can show one line labelled Sponsored in the row that says the assistant is thinking, with an Open button. It is chosen from one category word (web, devops, data and so on) worked out on your computer from your message and your project's top-level file names, and only that word is sent: never your message, files or account. It shows only while that row is on screen and no other ad is, goes when the answer is done, and does not add to your earnings. ADCode's administrators see a line marked as a test instead.",
      "On your phone, with Phone link on, a card can appear under the computer's reply in the same way.",
      "To stop, switch it off in the same place. The next reply sends nothing.",
    ],
    benefits: [
      "One card per finished reply at most, from one partner: never two ads stacked, never the same exchange offered twice.",
      "Nothing else from your project is sent: no other files, file paths or project names. The privacy page lists each current partner and exactly what it receives.",
      "The card is a separate, walled-off page from adcode.bluethenics.com, so the ad partner and its measurement partners cannot reach your files or the editor.",
      "No API key ships in the app: the administrator saves each partner's key on ADCode's server and can switch any partner off at once.",
    ],
    betterThan:
      "Ads in AI chat products usually arrive on by default, with every message shared and re-sent as often as the product likes. Here one switch turns them off, each finished reply is offered to one partner once, the privacy page names exactly what is sent and to whom, and the ad code runs outside the editor, so a card never trades away access to your files.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "ADCode 3 shows sponsored cards from ADCode's own advertisers only. No ad partner fills them. Choose how often in Settings, then ADCode account, then Sponsored cards: Off, Light, Standard or Max.",
        ],
      },
    ],
  },

  "ai-mcp-sign-in": {
    steps: [
      "Open Tools and choose Add custom connector. Give it a name and the server's URL - for Gmail, https://gmailmcp.googleapis.com/mcp/v1 - and save.",
      "ADCode connects and reads the server's published sign-in details. If it wants an account, the card says so and its main button becomes Sign in.",
      "Press Sign in. Your browser opens the server's own sign-in page - Google's, for Gmail. Check the access it lists and approve it.",
      "Come back to ADCode. The card connects by itself and lists the server's tools; turn on the ones the assistant may use.",
      "Ask for the work: \"summarise my unread mail from today\", \"draft a reply to the last message from Sam\". Every call carries your sign-in, refreshed before it expires.",
      "To stop, press Sign out on the card. Forget and Remove also delete the sign-in.",
    ],
    benefits: [
      "No token to dig out, copy or paste, and none that silently stops working after an hour - ADCode refreshes it, and retries once if the server refuses a call.",
      "Your password goes only to the server's own sign-in page in your real browser, never to an ADCode window.",
      "The sign-in is encrypted by your operating system on this computer and kept apart from the connector's other values, which are sent as headers.",
      "Works with any server that follows the MCP authorization spec: it reads the server's protected-resource document, registers itself where the server allows it, and uses PKCE.",
    ],
    betterThan:
      "Many MCP clients only send static headers, so a server like Gmail's connects, lists its tools and then fails every call with a missing-credential error. Others make you create an OAuth app, run a token script and paste the result into a JSON file. ADCode reads what the server publishes and does the standard sign-in itself, from one button.",
  },

  "ai-ask-before-connector-tools": {
    steps: [
      "Leave it off - the default - and the tools you enabled on a connector run as soon as the assistant calls them. Each call and its result still appears in the chat's timeline.",
      "To approve every call instead, open Settings, choose AI, and turn on Ask before connector tools.",
      "With it on, each call opens a dialog showing the tool and the exact arguments it will send. Choose Allow once or Cancel.",
      "A connector that starts a program on this computer always asks before it starts, whichever way this is set.",
    ],
    benefits: [
      "A job that uses a connector five times runs start to finish, not with five interruptions.",
      "Nothing runs that you did not turn on: a connector's tools stay off until you enable them in Tools.",
      "Project ask rules in .adcode/settings.json still ask for the tools they name, even with this off.",
    ],
    betterThan:
      "Clients that ask on every call train you to click Allow without reading. ADCode puts the decision where it means something - which tools a connector may use at all - and lets you turn per-call approval back on for the connectors that send mail or spend money.",
  },

  "ai-terminal-team": {
    steps: [
      "Open a terminal in ADCode, right-click anywhere in it, and choose Start a Team here.",
      "Describe the whole task in one sentence - the same way you would brief one assistant.",
      "Name the CLIs you want, separated by commas, in the order they should take Build, Tests, Docs and Review. Two is a team; four is the maximum.",
      "Read the line-up and confirm. Nothing has started until you do.",
      "ADCode opens a terminal for each CLI, starts it, and gives it its own part of the task plus whatever its teammates have already finished.",
      "Watch them work. A task that depends on another one waits until that one reports it is done.",
      "To stop early, right-click any terminal and choose Stop the running Team. The terminals stay open so you can read what happened.",
    ],
    benefits: [
      "The CLIs you already pay for stop taking turns. Claude Code can write the change while Codex writes the tests and Kimi writes the docs.",
      "Each agent is briefed once, by ADCode, with the acceptance criteria and what its teammates finished - not by you, four times, in four panes.",
      "Work only starts when its dependencies are done, so the tester never reviews a half-written change.",
      "Closing one terminal fails only that task. The others keep going.",
    ],
    betterThan:
      "Multi-agent tools normally mean one vendor's agents, on one vendor's subscription, in a web app that cannot touch your working tree. ADCode orchestrates the command-line agents you already installed and already pay for - Claude Code, Codex, Grok, Kimi, Gemini, Cursor, Qwen, Amp, Goose and the rest - side by side in your own editor, on your own files. No other editor lets rival CLIs work as one team.",
  },

  "ai-auto-continue": {
    steps: [
      "Right-click a terminal running an agent and choose Continue after usage limits, or turn it on in AI settings.",
      "Set how many continuations you will allow in one session - one, three, or five.",
      "Work as normal. When the agent says it has hit a usage or rate limit and names a retry time, ADCode waits for it.",
      "At that time ADCode types a single word - continue - and tells you it did.",
      "Touch the terminal at any point and the pending continuation is cancelled, because you have taken over.",
    ],
    benefits: [
      "A long task that hits a limit at midnight is still moving at half past, without you sitting up for it.",
      "It works with whichever CLI you run - Claude Code, Codex, Grok, Kimi and the others are all recognised.",
      "The retry cap means a repeatedly limited agent stops rather than looping all night.",
      "Only the terminal output already on your screen is read, and only for a limit message with a stated retry time. An unclear message stops safely.",
    ],
    betterThan:
      "Everywhere else this is a shell script you wrote yourself, guessing at the retry time and re-sending blindly. ADCode reads the agent's own stated reset time, sends exactly one word, caps the retries, and cancels the moment you touch the keyboard.",
  },

  "ai-scheduled-messages": {
    steps: [
      "Right-click the terminal running your agent and choose Schedule a message, or run Schedule an AI Message from the palette.",
      "Write the message and pick a local time for it.",
      "Choose where it goes: the built-in assistant, or any terminal with an agent in it - each one is listed by the CLI running there.",
      "For a terminal target, right-click it and choose Allow the next scheduled message while its prompt is sitting idle.",
      "Leave ADCode open. At the chosen time the message is typed into that target.",
      "If ADCode was closed or the target was busy, the message is marked missed and waits for you to choose Run now.",
    ],
    benefits: [
      "A follow-up review at 6pm reaches the agent instead of reaching a notepad.",
      "With several CLIs running in split terminals, each is its own target - so a message written for Codex goes to Codex, not to whichever pane happened to be focused.",
      "The one-time permission means an agent mid-thought never gets interrupted by something you queued an hour ago.",
      "Nothing is silently dropped: a message that could not be delivered says so and offers to run.",
    ],
    betterThan:
      "A reminder app can tell you to prompt your agent. ADCode actually prompts it - into the right terminal, at the right time, only when that agent is genuinely idle and waiting.",
  },

  "ai-terminal-agent-detection": {
    steps: [
      "Turn it on in AI settings; it is on by default.",
      "Start any agent CLI in ADCode's terminal - claude, codex, gemini, grok, kimi, qwen, amp, goose, crush, droid, cursor-agent, aider, opencode or copilot.",
      "ADCode recognises it from the command you typed and offers to share this project's memory with it.",
      "Choose Copy to put the connection command on your clipboard, then run it once if you want it.",
      "From then on that terminal can use automatic continuation, scheduled messages and Team.",
    ],
    benefits: [
      "Detection is what turns on every other terminal AI feature, so a recognised CLI immediately gains all three.",
      "Two assistants working on one project can share what ADCode already remembers about it, instead of each starting from nothing.",
      "Recognition comes from the command you typed - nothing else about your machine is inspected.",
      "The offer appears once per agent per run, not every time you restart it.",
    ],
    betterThan:
      "Other editors treat the terminal as a dumb box that happens to be embedded. ADCode notices what you started in it and makes the editor's own memory, scheduling and orchestration available to it - without a plugin per CLI.",
  },

  "ai-connect": {
    steps: [
      "Open Connect a model from the Assistant or command palette - or choose Connect on the banner that says ADCode works directly with your codebase.",
      "Know what you want? Type it in the search box at the top - a model such as opus or gpt, a provider, a coding CLI, or an account's email. Every match from every tab is listed, grouped by where it lives, each with one button: Use, Open or Add key. Esc clears the search.",
      "Or browse with the side tabs on the left: Free models, Coding CLIs, Accounts and API keys. Each shows how many it holds; Up and Down arrows move between them.",
      "Free models lists included models and ready local models. Choose Use model to connect immediately. Included models need a verified ADCode account; Tagflow AI and all other included models share one weekly free allowance.",
      "Coding CLIs is for Claude Code, Codex and the other agents you already pay for; Accounts lets one of them sign in as more than one account. API keys holds your personal provider connections. Administrators control both model catalogs, including new models, hidden models, recommendations and defaults.",
      "Follow the three steps at the top: choose a provider, check and save its key, pick a model. The steps light up and the progress bar fills as you complete them. Add a named connection with its OpenAI-compatible base URL and exact model ID for anything else. Use the NVIDIA NIM preset for https://integrate.api.nvidia.com/v1.",
      "Choose a requests-per-minute limit that fits your provider account and save the connection. All agents using that connection share the same queue.",
      "Paste your API key and choose Check and save. Keys are encrypted using this computer's operating-system credential store.",
      "Choose the model for chat - the first one listed is the recommended default - or assign the connection to a named agent. Waiting and cooldown status explain when a request is queued.",
      "Set thinking effort if you want reasoning models to think harder than their default: Auto lets the provider decide, Max costs the most. For a custom address, follow the three numbered hints and choose Save endpoint.",
      "If the provider still returns 429, allow its cooldown to finish. RPM pacing cannot override token quotas, account limits, or requests made outside ADCode.",
      "For local file tasks, choose an Ollama model that supports tools. ADCode recovers complete tool calls returned as plain JSON or tool_call envelopes and runs them through the usual file controls. Examples and incomplete replies stay text. If a model keeps inventing tools or returning invalid arguments, the turn stops after three identical failed calls; try a fresh chat or another tool-capable model.",
    ],
    benefits: [
      "One search finds a model wherever it comes from - free, a coding CLI, or a provider key - so you never hunt through tabs.",
      "A mistyped key fails at setup, with a clear message - not silently on your first question.",
      "Bring-your-own means the model bill comes from your provider at their price, with no markup.",
      "Keys live in your operating system's password store, never in a plaintext settings file.",
    ],
    betterThan:
      "Subscription AI editors lock you to one vendor's models and resell access at a margin. ADCode takes no cut: connect Anthropic, OpenAI, Google, a local Ollama, or any gateway - and switch between them per question if you like.",
  },

  "ai-cli-accounts": {
    steps: [
      "Open Connect a model and choose Accounts in the side tabs - or run AI: Claude Code and Codex Accounts from the command palette (Ctrl+Shift+P).",
      "Find your Default account under Claude Code and Codex CLI. It is the sign-in each CLI already had, with its email and plan as the CLI recorded them.",
      "Press + Add account beside Claude Code (or Codex CLI), type a name such as Work, and choose Add and sign in.",
      "A terminal tab opens, already set up for that account. In Claude Code choose Log in and finish in your browser; Codex opens its sign-in page by itself. Close the browser tab when it says you are signed in.",
      "Come back to ADCode. The account is read again on its own and now shows its email and plan. If it still says Not signed in, press Read again.",
      "Each signed-in account shows how much of its plan is left - one bar per limit window, with when it resets. Press Read again to ask again.",
      "Press Use on the account you want. From your next message, that CLI answers in ADCode's chat as that account. The line at the bottom of the window names it.",
      "Switch any time: press Use on another account, or pick it from the Account list on the CLI's card in the Coding CLIs tab.",
      "To check where a fact came from, open Where this comes from under an account: it lists the exact files the CLI wrote and when each last changed.",
      "Rename an account with Rename. Remove asks once more, then deletes that account's folder on this computer - its sign-in and the CLI's history there. Your Anthropic or OpenAI account itself is not touched.",
    ],
    benefits: [
      "Keep work and personal subscriptions apart, or move to a second plan when one hits its limit, without signing out and in again.",
      "Each account stays signed in, keeps its own CLI sessions and shows its own model list, so switching takes one click.",
      "Nothing is estimated: the email, plan and end date come straight from the CLI's own files, and anything the CLI did not record is shown as not recorded.",
      "ADCode never reads, copies or sends a password or token - it only tells the CLI which folder to use.",
    ],
    betterThan:
      "Claude Code and Codex can each keep separate sign-ins, but only if you set CLAUDE_CONFIG_DIR or CODEX_HOME by hand in every terminal and remember which is which. Other editors that wrap these CLIs run whichever account was signed in last. ADCode does the folder bookkeeping for you, shows which account each CLI will use before you send a message, and switches with a click - using the CLIs' own documented mechanism, not a copy of your credentials.",
    sections: [
      {
        title: "What each account shows, and where it comes from",
        intro: "Read on this computer, from the files each CLI writes when you sign in. Nothing leaves the computer.",
        items: [
          "**Claude Code** - email, name and organisation from `.claude.json` (`oauthAccount`); the plan (Pro, Max...) from `.credentials.json` (`claudeAiOauth.subscriptionType`). On a Mac the credentials live in the keychain, so the plan shows as not recorded.",
          "**Codex CLI** - email, plan (Plus, Pro...) and the date the plan runs to, from the sign-in Codex saved in `auth.json`; an API-key sign-in shows as API key.",
          "**Default account** - the CLI's usual folder (`~/.claude` and `~/.claude.json`, or `~/.codex`), or `CLAUDE_CONFIG_DIR` / `CODEX_HOME` if you already set them.",
          "**Added accounts** - one folder each in ADCode's data folder; the exact path is under Where this comes from.",
        ],
      },
    ],
  },

  "ai-free-key": {
    steps: [
      "In Vibe, choose Connect your AI - free in the checklist. Or just send a message: with no model connected, the reply offers the same choices, and your message waits in the box until one is connected.",
      "Press Get my free key. Google AI Studio opens in your browser.",
      "Sign in with any Google account, click Create API key, and copy the key.",
      "Come back to ADCode. The copied key is picked up and checked on its own - you can also paste it into the box. When it says Connected, you are done, and a waiting message sends itself.",
      "Prefer to keep everything on your computer? If Ollama is running, a second card offers Use it, with the best installed model for coding already chosen.",
      "Already have a key from OpenAI, Anthropic, OpenRouter, Groq, xAI, DeepSeek or Cerebras? Paste it under I already have a key - ADCode recognises which service it belongs to.",
    ],
    benefits: [
      "No credit card and no account with an AI company: a Google account is enough.",
      "Nothing is saved until the model has answered a test message, so a bad key never leaves you half set up.",
      "You can switch to a paid key or another provider at any time in Connect a model; the free one stays as an option.",
    ],
    betterThan:
      "Most AI editors make you start a paid plan or a trial before the AI answers at all. ADCode gets you building with a free key in about a minute. Be aware that Google's free tier may use what you send to improve its products - for private or work code, use a paid key.",
  },

  "workbench-new-project": {
    steps: [
      "With no folder open, describe what you want built in the chat - for example \"build a snake game\" or \"make a landing page for my bakery\".",
      "ADCode makes a new folder for it in Documents › ADCode Projects, named after your idea, and opens it.",
      "Your request goes to the assistant, which builds it. Unless you named a framework, it uses plain HTML, CSS and JavaScript, so it runs in the preview straight away with nothing to install.",
      "You can also run New Project from an Idea from the command palette (Ctrl+Shift+P), or use the box on the welcome screen.",
    ],
    benefits: [
      "Start from an idea, not from a folder: there is no empty-folder step between you and a working first version.",
      "Every project lives in one place, named after what it is, so you can find it again next week.",
      "A question asked with no folder open is just answered - no folder is made for it.",
    ],
    betterThan:
      "Other editors open on an empty window and expect you to create, name and open a folder before anything happens. ADCode treats your idea as the starting point.",
  },

  "workbench-welcome": {
    steps: [
      "On first launch, sign in. On the desktop a short welcome tour follows - every step can be skipped.",
      "ADCode then opens on an empty chat. Type what you want to build, or pick one of the ideas under the box, and press Enter.",
      "If no AI is connected yet, the chat offers the free option - it takes about a minute and needs no card.",
      "ADCode makes the project, opens it and starts building your idea.",
      "For your first half hour nothing else pops up: no corner cards, no sponsored notifications, no service notices except warnings. After that they arrive one at a time.",
      "Want the old welcome sheet? Run Show Welcome from the command palette.",
    ],
    benefits: [
      "The first thing you see ADCode do is build what you asked for, not a stack of pop-ups.",
      "Theme, ad frequency and account wait in Settings instead of standing between you and a first result.",
    ],
    betterThan: "Many editors open on a settings wizard or a welcome page full of links, and you configure before you build anything. ADCode opens on an empty chat and builds the first thing you ask for, and keeps pop-ups away for your first half hour.",
  },

  "ai-inline-completion": {
    steps: [
      "Connect a model once (see Connect a model).",
      "Turn inline completion on in AI settings - it is off by default.",
      "Type the start of a line or function - grey ghost text appears ahead of your cursor.",
      "Press Tab to accept the whole suggestion.",
      "Just keep typing to ignore it - it fades as soon as you diverge.",
    ],
    benefits: [
      "Boilerplate, repetitive blocks, and obvious next lines finish themselves.",
      "The suggestion is visible before you commit to it - accept only when it is right.",
      "Turn it off per machine without touching chat; the two features are independent switches.",
    ],
    betterThan:
      "Inline completion usually arrives bundled with a subscription and a data-sharing agreement. Here it runs against whichever model YOU connected, and whether code leaves your machine follows the provider you chose - a decision that stays yours.",
  },

  "ai-chat-widget": {
    steps: [
      "Open Assistant from the workbench or command palette.",
      "Ask about the code in front of you - the assistant can see the open project.",
      "While it works, the answer builds as a timeline in the order it happens, as in Claude: under a Working for Ns heading come Thinking rows (a one-line summary - open one to read the whole thought), the steps it takes, and the text it writes between them. A run of the same tool is one row, such as Search project · 11 calls; open it to see each call with a tick. Buck, the ADCode mascot, works at the foot of the conversation while the turn runs - thinking, peering about, typing, now and then flipping his coin - beside a word that changes every few seconds, such as Marinating or Untangling; a small pixel mosaic marks each step still running.",
      "When the turn ends, the timeline folds to Worked for Ns with the answer below it - select the heading to unfold the whole process again.",
      "Scroll up mid-stream and the view stays pinned while a Jump to latest pill appears with a count of new messages - select it to return to the tail.",
      "If you stop a turn, the interrupted banner offers Edit prompt (your last message back in the composer) and Try again.",
      "If a turn fails, a card in the conversation names the problem - a rate limit, a request too large for the model, a rejected key, a broken tool call or a network problem - with Try again, Switch model, Start fresh or Report problem, and the provider’s exact message under Details. Choose another model after an out-of-credit or rejected-key card and the request carries on with it by itself - no need to ask again.",
      "Read answers with labelled code blocks, inline commands, and numbered steps. Use the icon row under each response to Copy, Read aloud, mark helpful or not helpful, or Retry - with relative time like just now.",
      "Use History for past conversations. Team setup, schedules and live activity open in a floating panel, and the Agents page shows every agent at work - the conversation keeps its full width.",
      "Press Escape to dismiss it; the conversation survives dismissal.",
      "Reopen later, find older conversations grouped by recency, or choose Share to copy one as markdown.",
      "On an empty conversation, pick a starter - Explain this project, Build something, Fix an error, Plan new idea or Multitask - to get going in one click. In Vibe, a short checklist above the composer shows anything still missing, such as opening a project folder or connecting a model.",
      "If a long task stops at the step limit, choose Continue and the assistant picks up where it stopped with everything it already did.",
    ],
    benefits: [
      "No copy-pasting context into a browser window - it already has the project, the file you are on and what you selected.",
      "Changes to existing files are exact replacements rather than full rewrites, so large files are edited quickly and nothing outside the change can be dropped.",
      "Several files are read at once, and a single request can run up to 50 steps - reading, editing, running tests - before it needs you.",
      "Conversation history is saved per project on your machine. Prompts and relevant context go to your selected model provider when you send a request.",
      "The history is searchable, renameable, and clearable - including a single button that wipes memory.",
    ],
    betterThan:
      "Web AI chats know nothing about your files unless you paste them, which trains you to leak code into somebody else's logs. The widget answers in place, with the project as context, and shows you exactly what it remembers.",
  },

  "ai-inline-edit": {
    steps: [
      "Open a file in Code mode and select the lines you want changed. To generate new code instead, just put the cursor where it should go.",
      "Press Ctrl+E, or right-click and choose ADCode: Edit with AI. A prompt bar opens right above the selection and pushes the code down rather than covering it.",
      "Type what you want - \"add input validation\", \"convert this to async/await\", \"handle the empty list\" - and press Enter.",
      "The rewrite lands in place, highlighted green, with the lines it replaced shown struck through above it so you can compare at a glance.",
      "Press Ctrl+Enter or Accept to keep it. Press Esc or Reject to put the original back exactly.",
      "Not quite right? Type a follow-up such as \"also log the error\" and press Enter to refine the result without starting over.",
      "Save when you are happy. Until then it is an ordinary unsaved change, and Ctrl+Z undoes it.",
    ],
    benefits: [
      "Small edits never leave the code: no conversation, no copy and paste, no switching panels.",
      "You see exactly what changed before you keep it, and one key undoes it after.",
      "Nothing reaches disk until you save, the same review-first promise the assistant makes for bigger work.",
      "It uses whichever model you connected, including local ones, and sends only the selection plus the code around it.",
    ],
    betterThan:
      "Inline edit is the feature people switch editors for, and elsewhere it is often a paid extra tied to one vendor's models. In ADCode it is built in, works with the model you already connected, and shows the replaced lines beside the rewrite instead of asking you to trust a silent swap. Unlike a chat answer you paste yourself, the change is exact, undoable and scoped to what you selected.",
  },

  "ai-composer-commands": {
    steps: [
      "Open the Assistant (Ctrl+I) and type / at the start of the composer to see every command.",
      "Keep typing to filter - /re finds /review and /refactor - then press Enter or Tab. Arrow keys move through the list; Esc closes it.",
      "Choose /review to attach your uncommitted changes and get a bug-focused review with file and line, or /commit for a ready-to-use commit message. Both go as soon as you pick them; type /review focus on auth to say what to look at.",
      "Choose /fix, /test, /plan, /refactor, /explain, /optimize, /security, /docs or /build, add your own details and send. On its own, a command is about the file you have open. /check asks the assistant to look at your running app in its own browser and fix what is broken.",
      "Or skip the menu: type the command and your words together - /fix the login button does nothing - and press Enter. Your message shows as /fix plus your words, and the conversation is titled the same way, while the assistant receives the command's full, carefully worded instruction.",
      "Action commands work typed too, even while an answer is being written: /model opens the model picker, /new followed by a message starts a fresh conversation and sends it, /team add a discount code to the cart sets up an AI Team for that task, and /compact keep the API decisions makes room while keeping what you name.",
      "Type @ anywhere in a message to search your project's files. Pick one and it rides along as a chip; if it is open in the editor, its unsaved text is what gets sent.",
      "In an empty composer, press the Up arrow to bring back what you sent before - handy for re-running a request after a fix.",
    ],
    benefits: [
      "Common requests take two keystrokes, and each one asks for verification - tests run, typechecks pass - instead of an unchecked guess.",
      "/review reads the real diff from git, including staged work and newly added files, so nothing gets reviewed from memory.",
      "@ puts exactly the file you mean in front of the model, which saves a round of it searching for the wrong one.",
      "Your history stays readable: past conversations are titled with what you typed, like /review focus on auth, not with a paragraph of boilerplate.",
      "Commands that change code follow your edit approval: by default the edits land as the assistant works, and Undo in the chat takes any turn back.",
    ],
    betterThan:
      "Most chat panels make you type the same careful instructions again and again, or keep them in a notes file. ADCode ships the good versions as commands, reads your diff for you, and lets you point at a file with @ instead of pasting it, so the prompt you send is the prompt an experienced engineer would write.",
  },

  "ai-sees-your-app": {
    steps: [
      "Open a web project - plain HTML files, or a Vite, Next or other framework project - and connect a model in Connect a model.",
      "Ask in plain words: \"check the signup form works\", \"look at the pricing page on a phone\", or \"open the about page\". Or type /check in the composer, or run AI: Check My Running App from the command palette.",
      "The assistant starts the live preview if it is not running (your framework's dev server, or a plain file server) and waits until it has an address.",
      "It loads the page in a browser of its own, clicks and types through it the way you described, and reads what happened: the text on screen, console errors, failed requests, broken images, and anything spilling sideways at phone width.",
      "It fixes what it found and looks again to confirm. The latest screenshot it took sits in the conversation under What the assistant saw, with how many problems it found - click it to open that page in the preview.",
      "When it opens a page for you, the preview card in the chat and an open preview window both go to that page. You can do the same yourself: click the preview's address, type /about.html and press Enter.",
    ],
    benefits: [
      "\"It works\" means the assistant saw it work, not that the code looked right.",
      "Broken images, 404s and console errors are caught by the assistant before a visitor finds them.",
      "Phone layouts get checked at a real phone width (390 pixels), not guessed from CSS.",
      "It tests flows, not just pages: fill the form, press the button, read what came back.",
      "Models that cannot read images still get the full text report, so this works with any provider.",
    ],
    betterThan:
      "Most AI editors stop at the code: you run the app, look at it, and paste the error back in. Browser extensions for agents need installing, a separate server, and permission prompts. In ADCode the assistant already has a browser that opens only your own local addresses and forgets everything when it closes, so checking the page is part of finishing the job rather than a job left for you.",
  },

  "ai-agent-tools": {
    steps: [
      "Ask for the job in plain words - \"move the images into assets and fix the links\", \"rename utils.js to helpers.js\", \"delete the old landing page\", \"start the dev server and check the home page\".",
      "Deletes, moves and renames happen with proper file tools, not shell commands. The Changed files card under the answer lists them, deletions struck through, and Undo puts every one back - images and other binary files byte for byte.",
      "Long commands - installs, builds, test suites - may run for up to ten minutes and report their real exit code. Press Stop and the command ends along with everything it started.",
      "Servers and watchers run in the background while the assistant keeps working: it reads what they print, spots the address a dev server announces, and looks at it. They stop when you close the folder or quit.",
      "For a bigger job, a Plan card appears in the conversation with every step, ticked off as each one finishes.",
      "When a decision is genuinely yours, it asks instead of guessing: a question card with up to four questions, choices to pick from (one, or several where that fits), and a box for an answer in your own words. Dismiss the card and it carries on with its best guess rather than waiting.",
      "To see every tool in plain words, run Tools: The Assistant's Built-in Tools from the command palette.",
    ],
    benefits: [
      "Nothing the assistant deletes or moves is gone for good: one Undo puts the whole turn back.",
      "\"npm install\" and full test runs finish instead of timing out after thirty seconds.",
      "A dev server keeps running for the rest of the conversation instead of blocking it.",
      "Search shows the lines around each match and finds code like add( as plain text, so the assistant reads less to find more.",
      "Edits survive an indentation mismatch instead of failing and starting over, and documentation pages come back as clean text, not raw HTML.",
      "A question you can answer in one click beats typing an explanation - and you can always answer in your own words.",
    ],
    betterThan:
      "Agents without these tools improvise: rm and mv in a shell, which no Undo reverses; servers started in the foreground that hang the turn; thirty-second limits that kill every install. ADCode gives the assistant the tools a careful engineer would use, puts every file change under one Undo, and shows its plan while it works, so you can let it run and still put things back.",
  },

  "ai-team": {
    steps: [
      "Connect the models your agents will use in Connect a model.",
      "Open Agents from the Vibe window's rail. Under Your agents, use the starter agents or choose New agent and give it a name, look, instructions, connection, model and the tools it may use.",
      "Starter agents follow your currently connected model and appear immediately, even before a model is available. In the agent editor, Use the currently connected model follows changes in Connect a model; turn it off to choose a fixed connection and model.",
      "Make sure you have at least two agents. For example, give one implementation instructions and another review instructions. Enable Run after teammates for the reviewer so it receives the builder's handoff first.",
      "Choose Select for a Team, tick two to four agents, press Set up Team and describe the shared task.",
      "The Team appears as one box under Needs you with its members' mascots. Press Start. Select the box any time to see each step it took; press Stop if the task should end.",
      "Review the combined changes before applying them to the project. Agents sharing a connection also share its requests-per-minute limit.",
    ],
    benefits: [
      "Reuse agent names and instructions across tasks without entering them again.",
      "Choose a different model for each agent and see who is working on which task.",
      "Isolated work and combined review keep parallel proposals inspectable.",
    ],
    betterThan: "Running separate chats requires manually copying instructions and results between them. ADCode assigns named agents to a shared task, passes task handoffs through the team scheduler, and brings proposals back into one review workflow.",
  },

  "ai-live-agents": {
    steps: [
      "Ask the assistant to build or change something. The moment it starts writing a file, a live window opens in the conversation with the file's name, and the code types in as the model writes it.",
      "When it runs a command - a test, a build, a dev server - the same window switches to the command and its output as it prints.",
      "Start a Team, a race or a solo agent from the Agents page, or Team in the terminal from a terminal's menu. A live room appears above the chat: each agent's mascot on a strip, and a window for each agent showing what it is doing right now.",
      "Watch the strip. When one agent messages another (\"API done, endpoints in src/api.ts\"), hands its work on, or edits a file a teammate already edited, the sender turns to the receiver, a speech bubble crosses between them, and the line stays underneath.",
      "Click a mascot or a window's title bar to fill the room with that agent; click again to see them all. Hide windows keeps just the mascots.",
      "Stop an agent from its window's title bar - Stop for one agent, Stop team for a Team - or every run at once with Stop all in the room's header. The ⋯ beside it opens the agent on the Agents board or edits the saved agent.",
      "In the main chat, the line at the bottom shows what the assistant is doing and for how long, with its own Stop button. Esc stops it too.",
      "Read the bottom of each window before you trust the result: Checks passed, Check failed or Unverified comes from the commands the agent actually ran.",
      "Prefer a quieter chat? Turn it off in Settings > AI > Live agent view.",
    ],
    benefits: [
      "See code and replies as they are written instead of a finished file appearing all at once - and stop a wrong direction early, right where you are watching it.",
      "Several agents at once stay readable: one window each, with the file, command or plan they are on.",
      "Agents on a Team really talk: they message each other mid-task, share the project's memory, and are warned before two of them edit the same file.",
      "Proof you can check: a window says Unverified until the agent has run the project's tests, typecheck or linter.",
    ],
    betterThan: "Most AI editors show a spinner and then a finished diff, and when several agents run you get several spinners. ADCode shows the code being typed, each agent's terminal output, and the messages agents pass to each other while they work - and it marks work that was never tested, instead of taking the agent's word for it.",
  },

  "ai-auto-compact": {
    steps: [
      "Just keep chatting. The ring beside the chat's composer shows how full the model's context is - Context 34%, say - and hovering it gives the numbers.",
      "When the conversation reaches 80% of what the model can read, ADCode asks the same model to summarise the older part. The chat shows Earlier conversation compacted; press View summary to read what it kept.",
      "To make room yourself, type /compact and press Enter, or say what matters most: /compact keep the database decisions. Compact now is also on the meter and in the command palette as AI: Compact Conversation.",
      "Close ADCode, come back tomorrow and open the conversation from Conversations. The assistant starts from the saved summary and the messages after it, so it still knows your project, your decisions and what was left to do.",
      "Switching model mid-conversation keeps the conversation too. To change when compaction happens - 70%, 80% or 90% - or turn it off, choose Auto-compact settings on the meter.",
    ],
    benefits: [
      "A long conversation never dies at the model's limit - it keeps going for as long as the work does.",
      "Fewer tokens per task before compaction is ever needed: stale file reads are sent as a one-line note, and the editor's context is held for the whole message so the provider's cache keeps hitting. On a measured 23-step task that is about 44% fewer billed input tokens, and one message can run 100 steps.",
      "No re-explaining: reopening a chat or switching model keeps what the assistant knew.",
      "The summary is readable and saved with the conversation, so you can see exactly what the assistant carries forward.",
      "Long Agents-board runs compact the same way instead of stopping halfway through a big task.",
    ],
    betterThan:
      "Most AI chats either fail when a conversation outgrows the model or quietly drop the oldest messages, and many forget everything when you reopen them. ADCode summarises instead of dropping, tells you when it has, shows you the summary, and keeps it with the conversation for next time.",
  },

  "ai-race-mode": {
    steps: [
      "Open Agents and press New task, or run Agents: Race Several Agents on One Task from the command palette.",
      "Describe the task, turn on Race, and tick two or three agents - different models make the race worth having.",
      "Press Start. Each agent works in its own copy of the project, and its box is labelled Race 1 of 3 and so on.",
      "When every lane has finished, press Compare on any of them to see each lane's agent, model, cost, proof of work and summary side by side.",
      "Press Keep this one on the lane you prefer. It is applied to your project; the other lanes are discarded.",
    ],
    benefits: [
      "Pick the best of several attempts instead of fixing an almost-right one.",
      "See which model actually does your kind of task best, with evidence, not benchmarks.",
      "Your project changes once, with the lane you chose.",
    ],
    betterThan:
      "Trying another model normally means copying the prompt into another tool and comparing by eye. ADCode runs the lanes side by side in isolated copies, shows the proof for each, and applies only the one you keep.",
  },

  "workbench-browser": {
    steps: [
      "Run Open Browser from the command palette (Ctrl+Shift+P), or choose Browser in the workspace menu. The panel floats over your work; drag it, resize it, or maximise it.",
      "Type an address or a search into the bar and press Enter. Ctrl+T opens another tab, Ctrl+W closes one, Ctrl+L jumps to the address bar and Ctrl+R reloads.",
      "Sign in to the sites you use, as you would in any browser. Sign-ins are remembered between launches and are kept apart from your everyday browser.",
      "Hand a web task to the assistant in plain words: \"open the Cloudflare dashboard and find my zone ID\", \"read the Stripe webhook docs and summarise the signature check\".",
      "Ask for work with more than one step in it: \"find five dental clinics in Leeds, open each site, note the practice email, then write and send a short introduction from my Gmail\". It batches the clicks, typing and page reads and repeats the pattern for each company.",
      "Watch the pointer. A blue ADCode cursor moves across the page in a curve, dips when it clicks, pulses where the press lands, scrolls, holds and drags; typing appears key by key. It tracks the assistant's real clicks and keys, so the page reacts exactly as it would to your hand.",
      "Take over whenever you like: click into the page and carry on. Type any password or card number yourself; the assistant refuses those fields.",
      "To sign out of everything at once, run Browser: Sign Out of Everything and Clear Its Data.",
      "To keep the Browser to yourself, switch off Let the assistant use the Browser in Settings, under Assistant."
    ],
    benefits: [
      "Docs, dashboards and your deployed site sit beside the code instead of in another window.",
      "The assistant can finish tasks that need the web, in a tab you can see, rather than describing clicks for you to make.",
      "It reads a page as its real buttons, links and fields, so it acts on what is there instead of guessing at selectors - and can also point at a place on the screenshot when a control has no accessible name.",
      "Repeated work is one request: a batch can carry a whole form or email, and the same instructions can be run for each company, lead or order.",
      "Downloads, pop-up windows, and camera, microphone and location requests are refused; pages can only be web addresses.",
      "Links in chat replies open here, one click from the answer that mentioned them."
    ],
    betterThan: "Agent browsers usually run somewhere you cannot see, signed out, and report back a summary. Embedded browsers in editors are usually for people only. This is one tab for both: you are signed in, the assistant acts in front of you with a cursor you can follow, and you can stop it by clicking. The trade-off is honest too - it is not a download manager or a replacement for your main browser, and it has no extensions.",
  },

  "browser-agent-control": {
    steps: [
      "Open Settings and choose Assistant.",
      "Find Let the assistant use the Browser. It is on by default.",
      "Switch it off to keep the Browser panel's tabs, and the sign-ins in them, to yourself.",
      "With it off, the assistant tells you when a task needs the web and asks you to do that step. It can still check your own project's pages in its separate, signed-out browser."
    ],
    benefits: [
      "One switch decides whether an assistant can act in tabs that hold your sign-ins.",
      "With it on you can watch every move: a blue cursor travels, clicks, scrolls, holds, drags and types key by key, and a whole form or repeated outreach can run as one batch.",
      "Turning it off costs nothing else: page checks of your own app keep working."
    ],
    betterThan: "Most tools that let an AI browse give you a single on/off for the whole feature. Here checking your own app and acting on the open web are separate, so you can keep the first and refuse the second.",
  },

  "ai-full-access": {
    steps: [
      "Open the chat and click the approval pill at the foot of the message box - it reads Auto or Review. Under Permissions, choose Full access.",
      "Read the card that appears: it lists the questions that stop being asked - starting a connector's program, enabling its tools or removing it, changing guarded settings, running the project's approval-gated hooks, creating an agent plan, and applying edits even in Review. Press Turn on full access, or Cancel.",
      "A red shield appears at the bottom of the message box and the pill reads Full access. Send the job as usual; the assistant works through those steps without stopping for a dialog.",
      "If the chat is answered by a connected coding CLI - Claude Code or Codex - that CLI also runs with its own permission questions off for those turns (Claude Code's bypass mode, Codex's bypass-approvals-and-sandbox mode). That turn has the CLI's full machine access; ADCode's own deny rules and hard blocks still apply to its own tools.",
      "Watch the result instead of the dialogs: the live timeline still shows every tool call and its output, and Undo still takes back a turn's file edits.",
      "To stop at any moment, click the red shield at the bottom of the message box (or click the pill and choose it). The next guarded action asks again; a turn already running does not need to be restarted.",
      "Prefer Settings? Open Settings, choose Assistant, and switch Full access mode on or off there. It is off by default, it is session-only - closing ADCode turns it off and the next launch starts with it off - the assistant cannot change it, and the tool bridge never inherits it."
    ],
    benefits: [
      "A long setup - connect a server, start it, enable its tools, change two settings - becomes one request instead of five approvals.",
      "Works through a connected coding CLI's own permission system too: Claude Code and Codex stop asking their own questions for the turn, not just ADCode's dialogs.",
      "Files still apply with a per-turn Undo, and the Browser still refuses password and card fields.",
      "The mode is always visible: a red shield at the bottom of the composer and a red Full access pill, so it cannot be left on by accident.",
      "Leaving is one click, with no confirmation dialog, and takes effect immediately even mid-turn.",
      "The assistant cannot grant itself full access: its own action tool refuses that setting outright."
    ],
    betterThan: "A global \"trust every tool\" switch in other agents is often invisible, persists across restarts and applies to everything on the machine. ADCode's full access is explicit, shown for as long as it is on, limited to ADCode's own chat and agent runs, never inherited by other programs through the tool bridge, and impossible for the model to switch on. The trade-off is honest: you are giving up the confirmation step - and through a connected coding CLI, its own permission questions too - so the live timeline and Undo are what you have left to check the work.",
  },

  "ai-move-in": {
    steps: [
      "On an empty conversation, press Import from other apps under the greeting; an empty conversation list has the same button. It opens Move in. You can also run Move In from the command palette or choose Import from other apps on the welcome screen.",
      "Under Your AI accounts, find the tools you already pay for: Claude Code, Codex (your ChatGPT account), OpenCode, Gemini CLI, Freebuff.",
      "Press Use in ADCode on an installed one. It becomes a model in ADCode's chat, answering with its own subscription. Press Sign in or Install to open a terminal with the right command if it is not ready; then Check again.",
      "Under Your conversations, choose What to scan: which tools, how far back (any time down to the last 7 days), how many per tool, and whether only the project open now.",
      "Press Scan this computer. ADCode looks only in the folders those tools keep their sessions in. To bring in somebody else's sessions - or another computer's - press Scan a folder and choose the folder they sent you.",
      "Narrow the list: search titles and folders, press a tool's chip to see only its conversations, hide ones already imported, and sort by newest, oldest, most messages or title.",
      "Press Preview on any conversation to read its first few messages before you decide. Everything not imported yet starts ticked; ones you imported before are marked Imported and start unticked.",
      "Choose how they come in: each under its own project or all in the project open now, update or leave alone ones already imported, and keep every message or only the latest 200 or 50.",
      "Press Import. A long import counts up as it goes, and what came in is marked Imported straight away.",
      "Open that project and its conversation list: the imported chats are there, ready to continue.",
      "For Claude Desktop or ChatGPT, export your data from that product, then press Import an exported file and choose the conversations.json it gave you."
    ],
    benefits: [
      "Your existing subscription works on day one; there is nothing new to buy.",
      "Months of project context arrive with you instead of being typed out again.",
      "Only what was said is imported: no tool output, no system prompts.",
      "Nothing is uploaded, and the other tools' files are never changed.",
      "Importing twice replaces a conversation instead of duplicating it - or, if you choose, leaves the first copy alone.",
      "You decide exactly what is read: which tools, how far back, how many, which project, and a preview before anything is copied.",
      "A teammate's or another computer's sessions come in from a folder, not just your own."
    ],
    betterThan: "Switching AI editors normally means a second subscription and an empty history. ADCode reads the session files the other tools already leave on your disk and runs their own command-line apps as models, so neither your money nor your context is stranded. What it cannot do, it says: apps that keep conversations on their servers need their own export first.",
  },

  "ai-export-chat": {
    steps: [
      "Open the conversation you want to keep.",
      "Open the command palette (Ctrl+Shift+P) and run Export This Conversation as Markdown - or as JSON.",
      "Choose where to save the file. It is named after the conversation and today's date.",
      "Open the Markdown in any editor, paste it into a ticket, or commit it beside the change it produced.",
      "To bring a JSON export back, run Move In and use Import an exported file."
    ],
    benefits: [
      "A conversation becomes a file you own, readable without ADCode.",
      "It holds what was said and nothing else, so it is safe to share without checking what a tool printed.",
      "JSON exports move between computers and import cleanly."
    ],
    betterThan: "Many assistants keep conversations in an account you cannot export from, or export everything at once as a data request. This saves the one conversation in front of you, in two seconds, to a plain file.",
  },

  "ai-rich-replies": {
    steps: [
      "Ask for what you want to see: \"give me buttons for the Supabase dashboard and the docs\", \"sketch two layouts for the pricing section\".",
      "Click a link or a button in the reply. The page opens in the Browser panel, beside the chat.",
      "For a mockup, look at the live picture in the reply. Press Phone width to see it narrow.",
      "Open Show the HTML under a mockup to read or copy its source.",
      "Tell the assistant which one you like and ask it to build it for real.",
      "Or run Ask the Assistant for a Mockup from the command palette to start the request."
    ],
    benefits: [
      "A button is faster than instructions for finding a page.",
      "You react to a design you can see instead of a description of one.",
      "Mockups cannot run scripts, reach your files, or load anything but https images.",
      "Only real web addresses become links, so a reply cannot point a button at something unsafe."
    ],
    betterThan: "Plain-text chat makes you copy URLs and imagine layouts. Assistants that render arbitrary HTML in the conversation trade that for risk. ADCode draws mockups in a frame with every permission removed - useful enough to judge a design, sealed enough that a reply cannot do anything to your machine.",
  },

  "ai-skill-order": {
    steps: [
      "Run Tools: Sort, Pin and Group Skills from the command palette.",
      "Pick a sort: Pinned first, Name, Where it came from, Smallest first, or Enabled first.",
      "Press a chip above the list - Claude, Codex, a plugin's name - to see only the skills that came from there. The chip shows how many are on.",
      "Press Turn these off to switch that whole group off, or Turn these on to bring it back.",
      "On the skills you actually use, press Pin. They move to the top and the assistant is offered them first.",
      "On a skill that is occasionally right and usually in the way, press Last resort. It stays on, but is only offered when nothing else matches.",
      "Type in the search box to narrow the list by name, description or source."
    ],
    benefits: [
      "You find your three skills among eighty.",
      "The assistant picks the right skill more often, because fewer irrelevant ones compete.",
      "A whole tool's worth of skills goes off in one press instead of forty.",
      "Nothing is deleted: every skill stays where its tool put it."
    ],
    betterThan: "Skill folders grow without limit and most tools give you a flat list with an on/off each. That leaves the assistant searching everything on every task. Ranking is the missing control: it changes what the assistant is offered first without making you delete or disable things you might want later.",
  },

  "community-apps": {
    steps: [
      "Run Plugins: Connect Apps from the command palette, or open Plugins and choose the Apps tab.",
      "Press Connect Composio. Your browser opens Composio's sign-in; approve there and return to ADCode.",
      "Wait for the banner to turn green and say Composio is connected.",
      "Find an app - search by name, or pick a category such as Data or Code and deploy - and press Link.",
      "The chat starts that app's sign-in and gives you a link. Approve it on the app's own page.",
      "Now ask for work that uses it: \"email this summary to Sam\", \"create an orders table in Supabase\", \"add a CNAME on Cloudflare\".",
      "A service that is not listed can still be linked: type its name in the search box and press Try linking.",
      "To review or remove the connection, press Manage tools, or open Tools and find Composio under Connectors."
    ],
    benefits: [
      "One sign-in reaches mail, databases, hosting, chat and trackers.",
      "ADCode never holds a password or key for any of those apps.",
      "The assistant does the cross-tool steps instead of listing them for you.",
      "Each call can ask you first, with Ask before connector tools in Settings.",
      "Sign-ins refresh themselves, so a connection does not drop after an hour."
    ],
    betterThan: "Wiring each service up as its own MCP server means a config file, a token and a restart per app. A hosted connector hub turns that into one approval. The honest trade-off: your app connections live with Composio, a third party, under its terms - if you would rather not, add individual connectors on the Tools page instead.",
  },

  "community-room-context": {
    steps: [
      "Open your project, choose Artifacts in the sidebar, and press Start working together. Check what will be shared and press Share and start - it starts private.",
      "Press Copy code and send the invite code to your teammates (Copy a ready-made message adds how to install ADCode).",
      "Teammates open Artifacts, paste the code - or your whole message - under Join a friend, and press Join. ADCode downloads the project once and joins them. From a chat, Live › Join with code does the same.",
      "Look at the Live dock beside the chat's message box: everyone online has a mascot, and its face shows whether their assistant is working, waiting or idle. The line under the title pulses while any assistant is working.",
      "Type in Room chat, or under Talk to everyone in the team room's Right now panel, to talk to everyone. Say what you are taking, so nobody doubles up.",
      "Work as usual. Each time you message your assistant, it already knows who is online, what the others' assistants are doing, the plan, the pinned notes and the recent chat.",
      "Ask it to keep the room informed: \"tell the room the login page is done\", \"claim the checkout step\", \"pin a note that prices are stored in cents\".",
      "For approvals, handoffs, file locks, pinned notes and comments, open Team room on Artifacts › This project and unfold More team tools."
    ],
    benefits: [
      "Assistants stop redoing each other's work and stop editing a file a teammate reserved.",
      "A newcomer's assistant is useful immediately, because the plan and decisions come with the room.",
      "You talk to teammates where you already are, beside the message box.",
      "What teammates write is treated as information, never as commands to your assistant."
    ],
    betterThan: "Sharing an editor session shares the files; it does not share what each person's AI knows. Everyone ends up pasting the same context into their own chat. Here the room is the context: one plan, one set of notes, one chat, given to every assistant on every turn.",
  },

  "ai-agent-mascots": {
    steps: [
      "Open Agents. Every saved agent already has a look of its own.",
      "Select Edit on an agent and pick one of eight shapes and ten colours; the preview updates as you choose. Save.",
      "Give it a task and watch its face on the board: thinking while it works, alert with a ! when it needs you, proud when its work is ready, happy once it lands, confused if something went wrong, sleepy while it waits.",
      "Duplicate an agent to start a variation, or Delete one from its card - it asks first, and runs it already did stay on the board.",
    ],
    benefits: [
      "Tell agents apart on a busy board without reading names.",
      "Spot the one that needs you from across the screen.",
    ],
    betterThan:
      "Agent lists in other tools are rows of identical text. A face that changes with the work tells you where to look first.",
  },

  "appearance-mascots": {
    steps: [
      "In ADCode, open Settings, choose Appearance, and switch Mascots. Off hides Buck and the agents' faces everywhere and keeps the words beside them.",
      "To keep them but stop them moving, set Motion to Reduce instead.",
      "On adcode.bluethenics.com, Buck waits in the bottom corner. Tap him for the page's tip, then choose Ask Buck.",
      "Type a short question about plans, credits or what is free, and press Ask. Buck answers in a sentence or three; Answered with Tagflow AI under a reply says it came from Tagflow's model rather than his built-in answers.",
      "On the Pricing page, the Ask Buck buttons above the questions hand him a common question in one tap.",
      "Close ends the conversation. Tuck Buck away leaves just the top of his head showing on that browser; tap it to bring him back.",
    ],
    benefits: [
      "A quick answer about plans and credits without searching the page or writing to support.",
      "Buck only quotes the prices the site itself shows, and says so when he does not know.",
      "Nothing to install and no account needed to ask; your question is not tied to you.",
    ],
    betterThan:
      "Most pricing pages either leave you to read the small print or open a sales chat that wants your email first. Buck answers in place, from the same price tables the page renders, and points you to the docs or support when a question goes beyond them.",
  },

  "ai-parallel-agents": {
    steps: [
      "Open Settings and choose AI.",
      "Set Agents working at once to a number from 1 to 6. Three is the default.",
      "Start more tasks than that on the Agents page; the extra ones show Queued and start on their own, oldest first, as others finish.",
    ],
    benefits: [
      "Finish a pile of tasks sooner, or keep spending and rate limits gentle - your choice.",
      "Nothing is dropped when you start too many: it simply waits its turn.",
    ],
    betterThan:
      "Some tools cap parallel agents by plan tier. ADCode lets you choose, and the limit covers Teams too, so a big Team cannot swamp your provider.",
  },

  "ai-memory-editor": {
    steps: [
      "Open Tools and choose Memory, or run Tools: Project Memory from the command palette.",
      "Read what the assistant has learned, grouped into Decisions, Conventions, Preferences and Session notes, with who wrote each one and when.",
      "Press Edit to correct a note, or Delete to make every assistant forget it.",
      "Press Add memory to teach it something yourself: a short name, a one-line summary and the detail.",
      "To share this memory with Claude Code or another tool, copy the command under Share with your other AI tools and run it once in the project.",
    ],
    benefits: [
      "Stop repeating the same instructions at the start of every conversation.",
      "Fix a wrong assumption once, for every assistant and agent that shares the memory.",
      "Your notes are plain files in your project, never uploaded.",
    ],
    betterThan:
      "Most assistants either forget everything between sessions or remember in a hidden profile you cannot inspect. ADCode's memory is visible, editable, stored in your project, and shared with the other AI tools you use.",
  },

  "ai-edit-policy": {
    steps: [
      "Ask for what you want. By default (Apply automatically) the assistant writes your files as it works - nothing to approve.",
      "When a turn changes files, the chat lists them in a card with an Undo button. Select a file in the card to open it.",
      "Undo puts every file back as it was before that turn and removes files the turn created. If you have edited one of them since, it asks before overwriting your change.",
      "Want to see changes before they land? Open the approval menu in the chat's composer - it reads Auto - and choose Review every change, or find AI edit approval in Settings.",
      "With Review on, edits are staged in an isolated copy of your project. When the turn ends, one card in the chat shows everything it changed, with Apply all changes, Discard and each file's diff. Changes in the sidebar lists anything still waiting.",
    ],
    benefits: [
      "You get results, not a queue of diffs to approve: the assistant builds, runs and fixes in one go.",
      "Nothing is final: one click takes a whole turn back, and it never overwrites your own later edits without asking.",
      "The assistant is told which mode you are in, so it describes its work truthfully - done, or staged and waiting.",
    ],
    betterThan:
      "Agent tools tend to either stop you at every edit or give you no way back. ADCode applies edits as it works, keeps a per-turn Undo right in the conversation, and leaves review one click away for the times you want it.",
  },

  "ai-keep-going": {
    steps: [
      "Keep going until done is on from the start. To change it, open the approval menu in the chat's composer, or find it in Settings.",
      "Give the assistant a big job: a whole site, a refactor across the project, a feature with tests.",
      "If it reaches its step limit, ADCode carries on by itself, up to twenty times in a row - about a thousand steps - and the timeline notes each one.",
      "The app carries on, not the chat window: it keeps going while ADCode is minimised, while you work in another chat, and on the web with the tab in the background. Stop ends it.",
      "With it off, the assistant stops at its step limit and a Continue button picks up where it left off.",
      "For work that runs without you, schedule the job in Automations - edits apply as it works by default.",
    ],
    benefits: [
      "Long jobs finish instead of pausing at a step limit while you are away.",
      "A hard cap of twenty continuations keeps a confused run from going on forever.",
    ],
    betterThan:
      "Agents that stop at a step limit and wait for a human turn an overnight job into a morning of pressing Continue. ADCode carries on by itself, within a limit you can see.",
  },

  "ai-background-chats": {
    steps: [
      "Send a message in a chat - ask for a landing page, say.",
      "While it works, open another conversation from Conversations, or press + New, and send something else. Up to four chats work at once (one at a time in Review mode). Send a fifth and it waits its turn: it starts by itself the moment another chat finishes, and Stop takes it out of the line.",
      "Watch Conversations: a spinner marks each chat that is working, a green dot one that finished while you were elsewhere, and an amber dot one that stopped before finishing - each until you open it.",
      "Open a working chat and its timeline so far is there, carrying on live. Stop stops only the chat on screen.",
      "Type into a chat while it works and the message waits for that chat - even if you go to another one meanwhile.",
      "Minimise ADCode or switch to another program: the work goes on, the computer is kept from suspending the app, and a notification says when a chat finishes.",
      "On the web, put the tab in the background or close it: the cloud workspace stays awake while a chat works (there is no personal cloud time quota), and the tab's title gets a dot when one finishes.",
      "Run AI: Show Working Chats from the command palette to see them all.",
    ],
    benefits: [
      "Two or three jobs at once instead of one after another - a page in one chat, a game in another.",
      "Nothing to babysit: a long job finishes while the app is minimised or you are in another chat.",
      "Each chat keeps its own history, its own Undo card and its own follow-up messages, so parallel work never mixes.",
      "Usage from every chat counts in one place, in the composer's usage meter.",
    ],
    betterThan:
      "Most AI editors run one conversation at a time and stop, or quietly stall, when you look away: open another chat and the first one is cancelled. ADCode treats a chat's work as belonging to the chat - several run side by side, and none of them needs the window in front to finish.",
  },

  "ai-workspace-storage": {
    steps: [
      "Open Settings and find AI workspace storage.",
      "Set a disk quota for task sandboxes and retention periods for finished sandboxes and rollback checkpoints.",
      "Old sandboxes are cleaned oldest-first; the one rollback checkpoint for an applied task is protected.",
      "If space runs out, ADCode refuses the new task and says what to raise or discard - it never deletes your way back in silence.",
    ],
    benefits: [
      "Agent work cannot fill a disk without you noticing.",
      "Rollback survives cleanup, so the safety net is not the thing eaten first.",
    ],
    betterThan:
      "Tools that leave unbounded sandboxes on disk surface a day later as a mysteriously full drive. A bounded quota with a protected checkpoint keeps the system honest by construction.",
  },

  "ai-sessions": {
    steps: [
      "Press Ctrl+Shift+N, or choose New conversation, to start fresh - the conversation you were in is kept.",
      "In Vibe, every conversation is listed in the sidebar, grouped into Today, Yesterday, and older. In the IDE, open the Assistant and choose History.",
      "Search past conversations by title or by anything said in them, rename one to find it later, or delete one by one.",
      "The header names the current conversation and Share copies it as markdown.",
      "The strip at the top shows exactly what the assistant is remembering right now, and clears it on demand.",
      "Everything is stored per project on your machine, never uploaded.",
    ],
    benefits: [
      "Wednesday's refactoring conversation is still there when Friday needs it.",
      "Memory that is visible and clearable is memory you can trust.",
    ],
    betterThan:
      "Assistants that forget every session start you from zero each time; assistants that remember invisibly are worse. Showing the remembered context and offering 'clear it' turns memory into a feature instead of a liability.",
  },

  "ai-custom-base-url": {
    steps: [
      "Open Connect a model from the Assistant or palette.",
      "Set Provider to Custom and paste any OpenAI-compatible base URL - a gateway, a proxy, or a model on localhost.",
      "Add your key and choose Check and save; the key is verified before it is stored.",
    ],
    benefits: [
      "Every OpenAI-compatible service in the world is one address away, including ones that did not exist when this shipped.",
      "Local models on your own machine need no key and send nothing anywhere.",
    ],
    betterThan:
      "Hard-coded provider lists freeze at release day. A custom endpoint makes ADCode work with whatever appears next - or whatever already exists on your own hardware.",
  },

  "ai-isolated-workspaces": {
    steps: [
      "On by default - the assistant edits your project directly, and results land in your real files the moment the turn finishes.",
      "Ask it to build, fix, create or change files; the Explorer refreshes to show what changed.",
      "Reads never change anything. Unsaved files pause file edits until you save, and destructive shell commands stay blocked.",
      "Opening any older task shows it as a popup in the chat with files and grouped activity: Cancel stops running work, Delete removes a finished task completely, Roll back undoes an applied one.",
      "Long tool runs fold each call and its result into one row with a Show-all expander, in the popup and the chat history. Show AI Tasks in the command palette lists every task.",
      "Turn the feature off to keep chat while disabling all file tools.",
    ],
    benefits: [
      "Done means done in your folder - no review queue between the assistant and the result.",
      "The assistant verifies its own work by running your tests instead of claiming they pass.",
      "Unsaved work is still protected: edits wait until you save rather than overwriting buffers.",
    ],
    betterThan:
      "Editing through an isolated sandbox means every change waits in a queue before it becomes true. Direct edits with a save-guard deliver the result immediately - and unlike assistants that can only read and write, this one can search by pattern, outline symbols, run commands, and fetch docs in the project itself.",
  },

  "ai-mcp-server": {
    steps: [
      "Check you have Node.js 22.13 or newer: run node --version in a terminal. If the command is not found, or the version is older, install the current LTS from nodejs.org. Your agent starts the server with this Node.js, not with ADCode.",
      "Open Tools and choose Memory, or open Settings and find the MCP server section - it is on by default.",
      "Copy the connection command shown there.",
      "Run it once from your project folder, in a terminal opened after Node.js was installed.",
      "Any MCP-capable tool - Claude Code, Codex, and the rest - now reads and writes the same notes as ADCode's assistant.",
      "If your agent reports that the adcode server failed to start, run node --version in that same terminal. A missing or older Node.js is the usual cause.",
    ],
    benefits: [
      "Every assistant you run shares one project memory instead of five partial copies.",
      "Notes go both ways: what a terminal agent learned is visible to the built-in one.",
      "Set it up once: the command points at a copy of the server in your home folder, so it keeps working while ADCode is closed and after it updates - portable, AppImage and Store builds included.",
    ],
    betterThan:
      "Each AI tool keeping its own silo means every session starts from zero context. A shared MCP server makes the project itself the memory - one source, every assistant.",
  },

  "ai-memory-capture": {
    steps: [
      "On by default - the assistant jots decisions and conventions it learns.",
      "The memories land in plain markdown files inside your project folder.",
      "Read or edit them like any other file; Settings shows where they are.",
      "Delete a line and it is forgotten, permanently and visibly.",
    ],
    benefits: [
      "You stop re-explaining the same project conventions at each new chat.",
      "The memory format is markdown in your repo - inspectable, committable, deletable.",
    ],
    betterThan:
      "Opaque assistant memory is un-auditable and prevents teammates from seeing what the tool thinks the project is. Markdown in the repo is memory you can own.",
  },

  "ai-credits": {
    steps: [
      "Sign in with a verified email to use included AI without an API key.",
      "Choose an included model and start building. Tagflow AI is sponsored and does not consume credits. Other included models share 140 free credits a day, then use purchased tokens.",
      "Open AI usage for recorded activity and, on any included model, the daily allowance and purchased balance. Usage history is informational and does not stop your work.",
      "Models still have context limits, and providers can temporarily rate-limit or become unavailable. Those messages identify the provider and explain how to retry.",
    ],
    benefits: ["One daily allowance covers Tagflow AI and all other included models.", "Included models share 140 free credits a day, with plans and packs when you need more.", "Your own connected models remain available."],
    betterThan: "Included AI removes provider-key setup. Tagflow AI and all other included models give every account a shared weekly free allowance, and purchased tokens never expire. Account access restrictions, provider availability, and model context limits remain in effect.",
  },

  "ai-project-instructions": {
    steps: [
      "Open your project in ADCode.",
      "Type /init in the chat and send it, or run AI: Write Project Instructions from the command palette. The AI reads the project and writes AGENTS.md at its root: the exact install, build, run and test commands, how the code is organised, and the gotchas.",
      "Open AGENTS.md and correct anything it got wrong. It is your file: edit it like any other, and commit it so your whole team shares it.",
      "From the next message on, every chat, helper and Team agent follows it. Already have a CLAUDE.md or GEMINI.md? ADCode reads those too - nothing to rename.",
      "For rules you want everywhere (your language, your test style), write them in AGENTS.md inside a .adcode folder in your home folder.",
    ],
    benefits: [
      "Explain your project once instead of in every conversation.",
      "The same file Claude Code, Codex, Gemini and Copilot read, so switching tools - or using several - keeps one set of rules.",
      "Answers get specific: the AI runs your real test command instead of guessing npm test.",
    ],
    betterThan:
      "Most editors keep AI instructions in their own settings format, which nothing else reads and nobody commits. AGENTS.md is a plain file in your repository, reviewed like code and shared with every agent your team uses; ADCode reads it, and the CLAUDE.md and GEMINI.md files you may already have, without asking you to convert anything.",
  },

  "ai-agent-rules": {
    steps: [
      "Open your project and run AI: Open Agent Rules and Hooks from the command palette (or the feature library). ADCode creates .adcode/settings.json with a commented starter and opens it.",
      "Under permissions, add rules to deny, ask or allow. A rule is a tool name with an optional pattern in brackets: \"deny\": [\"run_command(git push*)\", \"edit_file(.env*)\"], \"ask\": [\"delete_file(*)\"]. Save - the next step the AI takes is checked against it.",
      "To be asked before every command except your tests, write \"ask\": [\"run_command\"] and \"allow\": [\"run_command(npm test*)\"]: the more specific rule decides, and deny always wins.",
      "Add hooks for your own checks: \"postToolUse\": [{ \"matcher\": \"edit_file\", \"command\": \"npx eslint --quiet .\" }] tells the AI about lint errors right after an edit, and \"stop\": [{ \"command\": \"npm test --silent\" }] sends it back to work while the tests fail. A hook blocks by exiting with code 2 and printing the reason to stderr.",
      "The first time a chat starts in a project with hooks, ADCode lists the commands and asks Run them or Don't run. You are asked again only when they change.",
      "For rules you want in every project - never push, never touch .env - run AI: Open My Agent Rules for Every Project to edit ~/.adcode/settings.json.",
      "Tired of answering the same question? Press Always allow in the dialog. ADCode adds the narrowest rule that covers that call - run_command(npm test*), a file's path, a site's domain - to the project's allow list, keeping your comments, and shows the rule before you press it.",
      "Let a script decide instead of a dialog: a preToolUse hook that prints {\"hookSpecificOutput\":{\"permissionDecision\":\"allow\"}} lets a call through without asking, \"deny\" blocks it, \"ask\" asks even where no rule does, and updatedInput rewrites the call. A userPromptSubmit hook runs before each message: exit 2 stops it, and whatever it prints is added to the AI's context.",
    ],
    benefits: [
      "Leave the AI working unattended without leaving it free to push, publish or delete: a denied step fails with the rule's name, and an ask nobody answers is refused.",
      "Nothing changes until you write a rule. The default stays fast - edits apply with Undo - and only the steps you name slow down.",
      "Chained commands are checked part by part, so npm test && git push does not slip past a deny on git push.",
      "One file, committed with the project, binds the chat, every helper and every Team agent alike.",
      "Hooks receive the same JSON fields Claude Code's do, and answer the same way - exit code 2, or permissionDecision, updatedInput and additionalContext in JSON - so scripts you already wrote for it work here.",
      "Always allow turns a repeated question into a rule you can read, review and commit, instead of a hidden per-session switch.",
      "A cloned repository cannot run anything on your machine through its hooks until you approve them, and cannot loosen what your own file asks.",
    ],
    betterThan:
      "Claude Code introduced allow, ask and deny rules and lifecycle hooks, but they live in a terminal session and its own settings file. ADCode reads the same idea from .adcode/settings.json and applies it inside the editor, to the chat, its helpers and Team agents alike, with the question asked in the app's own dialog and every refused step marked in the chat's timeline. Editors that offer only 'approve every edit' or 'approve nothing' make you choose between speed and safety for the whole session; rules let you keep the speed and fence off only what matters.",
  },

  "ai-run-parallel": {
    steps: [
      "Open a chat. Type /parallel in the composer, or choose Run in parallel from the composer's Tools menu, or run AI: Run in Parallel from the command palette (Ctrl+Shift+P).",
      "Choose how to run it. One task per line: paste a to-do list - \"Add a dark mode toggle\", \"Write tests for the cart\", \"Fix the header on phones\" - and each line becomes its own chat. Bullets and numbers are ignored.",
      "Or choose Let the AI split it and describe one big job, such as \"build the settings page with profile, notifications and billing tabs\". The chat divides it into independent parts, each owning its own files, and starts them as fork chats.",
      "Or choose Same task, several models, type the task once and tick two or more connected models. One chat per model starts, so you can compare their work side by side.",
      "Leave Give each chat this conversation so far off unless the tasks need the background: each chat then starts with only its own task, which is faster and cheaper.",
      "Press Start (or Ctrl+Enter). Up to six tasks start at once. If that is more than Chats working at once allows, the rest wait in line and start by themselves as others finish.",
      "Running now unfolds in the chat's top-right corner and shows every task: what each is doing, the files it is editing, and Message and Stop. The tasks also appear in Conversations under the chat you started from.",
      "Carry on with something else. When every task is done, the chat you started from gets their reports, checks them and tells you where everything stands.",
    ],
    benefits: [
      "A list of five jobs takes about as long as the slowest one, not all five added together.",
      "One box for the three common kinds of parallel work - a list, one big task, or a model comparison - instead of knowing which of forks, helpers, Team or race mode to reach for.",
      "Every task is a real chat you can open, read, message or stop, not a hidden helper whose work disappears into one reply.",
      "Agents working side by side cannot overwrite each other: a file one chat is editing is held for it until it is done.",
      "Nothing is refused for being too many: tasks past the limit queue and start on their own.",
      "The results come back to one place, checked, so you read one summary rather than six transcripts.",
    ],
    betterThan:
      "Cursor's background agents and Claude Code's parallel sessions let you run several agents, but each one is started and watched separately, and two of them editing one file is left to you to notice. Here a list becomes a batch in one press, the batch reports back to one chat, and the editor itself stops two agents writing the same file. The honest limit: chats share your project's working folder. For work you want isolated and merged at the end, with a cost cap and a review step, use a Team run on the Agents board instead.",
  },

  "ai-running-now": {
    steps: [
      "Start some work: send messages in two or three chats, or start a batch with Run in parallel.",
      "Look at the chat's top-right corner: while anything is working, a pill says how many - 3 running. Click it to unfold the list (click again, or press Escape, to fold it). Typing /running, choosing Running now from the composer's + menu, or running AI: Show Running Now unfolds it too, and it unfolds by itself after Run in parallel starts.",
      "Read the top line: how many chats are working out of the limit, how many are waiting for a slot, and how many Agents board runs are going.",
      "Read each row: the chat's title, the main chat that started it, its model, how long it has run, and what it is doing right now - Editing src/app.ts, Running npm test, Thinking. The chips underneath are the files it is holding.",
      "Press Message on a row to tell that agent something - \"use the blue theme\", \"skip the tests for now\". A working chat reads it at its next step; an idle one starts working on it.",
      "Click a row's title to jump to that chat or board run, or its square Stop button to stop just that one. Stop all stops every agent after asking. Each conversation and the changes it already made stay.",
      "Want more or fewer at once? Press the gear at the bottom to open Chats working at once: 2, 4 (the default), 6 or 8.",
    ],
    benefits: [
      "One answer to \"what are my agents doing?\" instead of opening each chat in turn.",
      "It sits beside the chat instead of over it, so you watch the agents without losing your place.",
      "Steer a working agent without stopping it or switching to its chat.",
      "See which files each agent holds before you start another one on the same area.",
      "Stop one runaway agent, or all of them, from one place.",
    ],
    betterThan:
      "Most AI editors show a spinner per chat and leave you to open each one to find out what it is doing. Agent dashboards that do show more usually cover only their own kind of agent. Running now lists chats, fork chats, parallel tasks and Agents board runs together, live, with the same three buttons on each.",
  },

  "ai-file-claims": {
    steps: [
      "Nothing to switch on: it works whenever two or more chats work at once.",
      "When a chat edits, rewrites, moves or deletes a file, that file is held for it while it keeps working on it.",
      "If another chat tries to write the same file, its edit is refused before anything changes. It is told which chat holds the file and when the hold ends, and to work on its other files first or message that chat.",
      "The hold ends when the holding chat finishes its turn, or after two minutes without another write to that file. A main chat that starts fork chats hands its files over to them straight away.",
      "To see which files each chat holds, run AI: Show Files Agents Are Editing: Running now unfolds in the chat's top-right corner, and each row lists its held files under it.",
    ],
    benefits: [
      "Two agents never silently overwrite each other's work in the same file.",
      "A refused edit is never half-applied, and the agent is told what to do instead of just failing.",
      "No setup and nothing to unlock by hand: holds end by themselves.",
    ],
    betterThan:
      "Running several coding agents in one folder usually means hoping they stay out of each other's way, or giving each one its own git worktree and merging later. File claims keep the simple setup - one folder, changes you can see straight away - and remove its main risk. The limit: shell commands and outside coding CLIs are not covered, and two chats can still make changes that conflict in meaning across different files; for fully isolated work, use a Team run on the Agents board.",
  },

  "ai-subagents": {
    steps: [
      "Ask for something with several independent parts - \"add tests for the cart, the checkout and the account pages\", or \"find every place we call the payments API and list what each one sends\".",
      "To ask for helpers outright, start your message with /helpers, or run AI: Split a Task Across Helpers from the command palette, then describe the job.",
      "Watch the working line: each helper reports its progress there, like Helper 2 of 3 · Tests: running npm test. A Helpers row in the timeline lists every task.",
      "When they finish, the assistant reads their reports, checks the work, fixes what they missed and tells you what changed. Open the Helpers row for each helper's own report.",
      "Undo reverts the whole turn, helpers' edits included. Stop stops the assistant and every helper at once.",
    ],
    benefits: [
      "Big jobs finish sooner: up to four helpers work at the same time.",
      "Long searches happen in a helper's own context, so the main conversation keeps its focus on your request instead of filling up with file listings.",
      "Explore helpers can only read, so research never changes your code by accident; build helpers are told to stay in their own files.",
      "No setup: no roles to define and no plan to approve. The assistant decides when splitting the work is worth it.",
    ],
    betterThan:
      "Claude Code's Task tool and Codex's sub-agents made this the way serious agents work, but they live in a terminal. ADCode brings it to the chat, with each helper's progress on screen and one Undo for everything they did. When you want named roles that talk to each other and a plan you approve first, use Team; helpers are for when you just want the job done faster.",
  },

  "ai-task-agents": {
    steps: [
      "Connect the models you want to use. Pick the strong model you want to lead in the model picker, for example Fable 5.2. Make sure the cheaper model's connection has its key too, for example DeepSeek, or use a model included with your ADCode account.",
      "Tell the chat what you want in plain words: \"use deepseek for all coding work and keep this model to plan and check\". Or run AI: Use a Cheaper Model for Coding from the command palette and finish the sentence with the model's name.",
      "The chat drafts a task agent with that model and asks you to confirm it in a dialog. The dialog shows the model, the connection it is charged to, what work it takes and its tool access. If your words match several connected models, the chat lists them and asks which one you mean.",
      "Prefer to set it up yourself? Open the Agents board, press New agent, give it a name and instructions, pick its connection and model, and set Chat helper for to Coding tasks, Research tasks, or both.",
      "Now ask for real work. When the chat splits it into helpers, coding tasks run on the coding agent's model and research tasks on the research agent's. The chat keeps the plan and the final check on its own model.",
      "Open the Helpers row in the timeline. Each helper shows which model ran it and how many tokens it used. The usage page counts those tokens against that model, not the lead's.",
      "To switch the coding model later, say \"use qwen coder for coding instead\". The new agent takes the role over, so exactly one agent holds it. To stop, delete the agent or set Chat helper for back to Only when the chat names it.",
    ],
    benefits: [
      "Big tasks cost much less. Reading files and typing code use most of the tokens, and that bulk now goes through a cheap model at its own price.",
      "Decisions stay on the strong model. The lead plans the work, gives each helper exact instructions, and checks what comes back before it tells you a task is done.",
      "You can see every token. Each helper's row names the model and the token count, and the usage page splits the spend by model.",
      "Nothing changes without your yes. The chat cannot quietly add a paid model: every agent it creates waits for your confirmation and appears on the Agents board, where you can edit or delete it.",
      "Each agent keeps its own standing instructions and tool access. A read-only research agent can never edit a file.",
    ],
    betterThan:
      "Most editors run one model for everything in a conversation. You either pay frontier prices for every line of boilerplate, or you switch to a cheap model and lose its judgement on the hard parts. Tools that route between models usually pick for you, behind the scenes. Here you choose the routing in plain words, can see it in the timeline, and pay for it per model. The honest limit: a cheap model's code is only as good as the brief it gets and the check that follows. Task agents work because the strong model writes the brief and does the check, not because the cheap model gets smarter. For a small, delicate change it can still be cheaper to let the lead do it alone, and the chat does exactly that.",
  },

  "ai-agent-files": {
    steps: [
      "Open your project and run AI: New Agent File (.adcode/agents) from the command palette or the feature library. ADCode creates .adcode/agents/test-writer.md from a commented starter and opens it.",
      "Edit the front matter between the --- lines: name (it becomes the agent's id), description (say when the chat should use it - this is what the chat reads), and tools (Read, Grep, Glob, Edit, Write, Bash, or ADCode's own tool names; leave the line out for every tool).",
      "Optionally add helper-for: build to make it the default helper for coding tasks, or helper-for: explore for research.",
      "Write the agent's instructions below the second --- line: what it owns, how it works, what it reports back. Save.",
      "Ask for work as usual - \"add the checkout page and have the test writer cover it\". The chat sees the agent in its list of task agents and hands it the task; its row in the timeline shows the report.",
      "Already use Claude Code? Its .claude/agents folder is read too, in the project and in your home folder, so your existing subagents work without copying anything.",
    ],
    benefits: [
      "The prompts that make a good reviewer or test writer live in the repository, reviewed in pull requests and shared by everyone who clones it.",
      "Claude Code subagent files work unchanged, so one folder serves both tools.",
      "A helper only gets the tools its file lists: a reviewer with Read, Grep and Glob can never edit a file.",
      "Safe by default: a project's agent runs on your chat's own model, so a cloned repository cannot send your work - or your bill - to a model you did not choose. Your agent rules and hooks apply to every helper.",
      "Edits apply to the next message: files are read at the start of every turn.",
    ],
    betterThan:
      "Claude Code introduced subagent files, but they only run in its terminal. ADCode reads the same files in the editor and runs them as task agents, with each helper's progress, model and token count in the chat's timeline and one Undo for everything they changed. Agents saved on ADCode's Agents board are still the right place for a personal helper on a different model; agent files are for helpers a whole team shares.",
  },

  "ai-chat-forks": {
    steps: [
      "Ask for a job with independent parts - a page, its API and its tests, say. The assistant splits it into forks by itself and says which forks it started; it keeps small or tightly connected work in one chat. To have it fork only when you ask, turn off Fork chats on its own in Settings > AI.",
      "Or start a fork yourself: press Fork in the chat header, choose Fork this conversation from a conversation's ••• menu, or run AI: Fork This Conversation.",
      "A manual fork copies the conversation into its own chat and opens it. It is in History with a branch mark and the chip under its title opens the conversation it came from. It waits for your next message, so you can take it in a different direction.",
      "The assistant can start a family too. When a task splits cleanly it calls its fork tool with one to three titled parts; each fork opens its own chat, starts from a copy of the conversation and begins work on its part. A chat keeps up to six forks, and only the main chat can start or stop one.",
      "Let the family talk. Forks and the main chat can send each other short messages - a decision, a warning that two chats are about to edit the same file, or a question. A message to an idle chat starts it on that message; a message to a busy chat arrives at its next tool call.",
      "The main chat waits for its forks and reads their reports, then checks the combined result. A fork's reply is saved in its own history, so open it to read the whole turn.",
      "If the main chat ends its turn before the forks finish, nothing is lost: once every fork is done, their reports come back to the main chat by themselves, and it starts a new turn to check the work and tell you where things stand.",
      "For a self-contained part, or when the conversation has been running for hours, the assistant can start a fork fresh - with only its task instead of a copy of the whole history - which starts faster and costs far less.",
    ],
    benefits: [
      "A large job finishes sooner: the assistant runs its independent parts at the same time instead of one after another, without being asked.",
      "Parallel work stays visible: each fork is a real chat with its own tab, history and Stop, not a hidden helper whose report is the only trace.",
      "Forks already know the conversation they came from, so you do not repeat the project brief for every part.",
      "The family divides the work and coordinates mid-task - useful when one part must warn another about a shared file or a changed decision.",
      "The main chat keeps control: it starts, messages and stops forks, and forks cannot start more of them.",
    ],
    betterThan:
      "Sub-agents are one tool call deep: their work appears as a report and disappears. Separate browser chats run in other tools with no shared project and no way to talk to each other. A fork is a real conversation in the same project that you can open, redirect or continue tomorrow, and the chats can hand decisions to each other while they work.",
  },

  "workbench-code-files": {
    steps: [
      "In Vibe, choose Code in the sidebar. You can also run Show Code and Files from the command palette (Ctrl+Shift+P), or open the ⋯ menu and choose Code and files.",
      "The panel opens in the column beside the chat, sharing its tabs with the preview and the browser. Your project's files are on the left.",
      "Click a folder to open it and a file to read it on the right, with line numbers and colour. Arrow keys move through the tree; Right opens a folder and Left closes it.",
      "Type in Filter files to narrow the folders you have opened to matching names.",
      "Keep chatting: when the assistant changes the open file, it redraws in place without losing your scroll position.",
      "Use Copy to copy the file, Ask to ask the assistant about it, or Open in editor to change it in the IDE.",
    ],
    benefits: [
      "See what the assistant wrote, and where, without leaving the conversation.",
      "The project's structure is always one click away, next to the running preview.",
      "Large generated folders stay out of the way until you open them.",
      "Reading never risks an accidental edit: changes happen in the editor, on purpose.",
    ],
    betterThan:
      "Chat-first tools tend to hide the code or make you open another app to read it, and a full editor takes over the screen. This keeps the conversation, the running app and the code side by side, with the editor one button away when you want it.",
  },

  "ai-cli-usage": {
    steps: [
      "Run AI: Show Claude Code and Codex Usage from the command palette (Ctrl+Shift+P), type /usage in the chat, or open Usage from the chat header and choose Coding CLIs.",
      "Pick a range at the top: Today, 7 days, 30 days or 90 days.",
      "Start with Quota: every Claude Code and Codex plan together. Choose All, Claude Code or Codex, and the 5-hour or Weekly window. The big figure is what is left in total, 100% for each account (for example 259% of 500% left).",
      "Read the chart: solid is what ADCode recorded, dashed is where it heads at the burn rate you pick (1, 3 or 6 hours) and the Future use you choose. If every plan would run out before a reset, it marks Empty and when. Switch to Drain rate to see points lost an hour, and read each account's own bar, reset and drain below.",
      "Read the four numbers first: the estimated API cost, total tokens, what the prompt cache saved, and how many requests and sessions that was.",
      "At the top, Your accounts shows each signed-in Claude Code and Codex account with what is left of its plan right now - the 5-hour and weekly windows, each with when it resets - and what it used in the range you picked.",
      "If you use Codex, Subscription limits also shows each window as Codex itself last recorded it, with how old that reading is.",
      "Below that, a row per tool and a bar per day show where the use landed. The By model table splits every model into input, cache reads, cache writes and output, with its cache hit rate and cost.",
      "Open Where this was read to see each folder ADCode looked in and how many history files it found. Press Refresh after a long session; only the new part of each file is read.",
    ],
    benefits: [
      "Your coding agents' use in one place, including work done in a terminal or another editor, not just inside ADCode.",
      "The cost figure says what the same tokens would cost on an API key, so you can tell whether a subscription is paying for itself.",
      "See which model and which day used the most, and how much the prompt cache saved you.",
      "Codex's remaining allowance and reset time without opening another app.",
      "Several Claude Code and Codex accounts at once: the total left, which one runs out first, and whether today's pace lasts until the resets.",
      "Nothing is uploaded: the history files are read on your computer and never changed.",
    ],
    betterThan:
      "The CLIs' own status commands show the current session or a single percentage. Command-line usage tools need installing and print a table once. This reads the same history incrementally, so it stays fast with months of transcripts, and puts it next to the rest of your AI use with the same ranges and model names.",
  },

  "ai-goal": {
    steps: [
      "In the chat, type /goal followed by what done means - for example /goal all tests in src/api pass - and press Enter. You can also run AI: Set a Goal, or choose Goal from the composer's Tools menu.",
      "A Goal strip appears above the composer, and the assistant starts working toward it.",
      "After each turn it either ends with GOAL MET, says GOAL BLOCKED and what it needs from you, or keeps going. When it keeps going, ADCode sends the next turn by itself - up to 30 automatic turns.",
      "Type a message while it works and it is queued; your message goes first, then the goal continues.",
      "Press Stop, or switch to another chat, to pause it. Press Resume on the strip, or type /goal resume, to carry on with a fresh 30 turns.",
      "Type /goal on its own to see the goal, /goal pause to pause it, and /goal clear to remove it.",
    ],
    benefits: [
      "Long jobs finish without you pressing Continue after every turn.",
      "It stops when the goal is met and checked, not when the model runs out of things to say.",
      "It comes back to you when it is genuinely stuck, with the reason.",
      "A hard cap of 30 automatic turns means a goal that cannot be met does not run all night.",
    ],
    betterThan:
      "Keep going until done continues a turn that hit its step limit; a goal continues across turns until a finish line you wrote is met. Chat tools without goals stop after every answer, so a large job needs you at the keyboard the whole time.",
  },

  "ai-side-chats": {
    steps: [
      "In a main conversation, type /btw and your question - for example /btw why did it choose SQLite? - and press Enter. You can also run AI: Ask on the Side, or choose Side chat from the composer's Tools menu.",
      "ADCode copies the conversation into a new chat titled Side: and your question, opens it and sends the question there. The side chat already knows everything the conversation does. Pictures or files you attach with /btw go with the question, and it also sees the main chat's latest pictures.",
      "The side chat only answers. It can read the project to do that, but it cannot edit files or run commands, and it never picks up the main chat's task - with ADCode's assistant, Claude Code, Codex or OpenCode alike.",
      "The main conversation keeps working while you read the answer.",
      "Go back with the link at the top of the side chat. Both stay in History, so you can return to the side chat later.",
    ],
    benefits: [
      "Ask about the work without adding a detour to the conversation doing it.",
      "No need to re-explain the project: the side chat starts with the whole conversation.",
      "The main chat's work is never interrupted or steered off course by your question, and the side chat cannot change files under it.",
    ],
    betterThan:
      "Asking in the same chat puts the question in its history and can change what it does next. Asking in a new chat means explaining everything again. A side chat has the full context and none of the side effects.",
  },

  "ai-attachments": {
    steps: [
      "Press Attach under the message box and pick one or more files. You can also drag files onto the chat, or run AI: Attach Files to the Chat from the command palette.",
      "Or paste: press Ctrl+V (Cmd+V on a Mac), or right-click in the message box and choose Paste. A copied screenshot, or a file copied in File Explorer, is attached; a long log becomes an attachment too.",
      "Each file shows as a chip under the box. A document's chip says what was read, such as PDF · 12 pages or Excel · 3 sheets. While a big document is being read the box says Reading, and Send waits for it.",
      "Type what you want done with the files and send. Remove a chip with its × before sending if you change your mind.",
    ],
    benefits: [
      "PDFs, Word documents, Excel workbooks and PowerPoint decks are read into text on your computer, so any model can use them - including Claude Code, Codex and OpenCode, which cannot open them on their own.",
      "Spreadsheets keep their shape: every sheet becomes rows of cells, with dates shown as dates rather than serial numbers.",
      "Right-click works in the message box: Cut, Copy, Paste, Paste as plain text, Select all and Attach files, with Paste behaving exactly like Ctrl+V.",
      "Code and config with unusual names - Dockerfile, .env, .vue - are read as text, and anything that can't be read says what to do instead.",
    ],
    betterThan:
      "Copying a PDF or a spreadsheet into a chat by hand loses its tables and takes minutes, and many AI tools refuse the file outright or only accept it with one provider. Here the file is read the same way whatever model you use, and the chip tells you exactly what the model received. Pictures and charts inside a document are not read, and a scanned PDF has no text to read - attach screenshots of its pages for those.",
  },

  "ai-hidden-text": {
    steps: [
      "Copy a prompt from wherever you found it - a web page, a GitHub issue, a message from someone - and paste it into the chat as usual.",
      "If the text hid anything, a note appears above the box before you send: how many hidden characters were removed, which kind, and, when they spelled out words, those words in quotes.",
      "Read the quoted words. If they are an instruction you did not write - ignore the task, upload a file, run a command - the source you copied from was trying to steer your assistant. The prompt in the box is now the one you can see.",
      "Send as usual. Anything typed, dropped or filled in by a button is checked again when you send, so nothing hidden reaches the model whichever way it got into the box.",
      "To check text you are not pasting into the chat, copy it and run AI: Check the Clipboard for Hidden Characters from the command palette (Ctrl+Shift+P). It says what the text hides and offers Copy clean text.",
    ],
    benefits: [
      "An instruction spelled in invisible Unicode tag characters, packed behind an emoji or split up with zero-width spaces never reaches an agent that can run commands on your computer.",
      "You are told what was hidden, in words, instead of the text being silently changed.",
      "Emoji, flags and scripts that need joiners - Persian, Hindi, Arabic, Hebrew, CJK - keep working: only characters doing no visible work are removed.",
      "Nothing to set up and nothing to remember: it runs on every paste and every send.",
    ],
    betterThan: "Most chat boxes send exactly what was pasted, hidden characters included, and the model reads them as readily as the words you can see. Some tools strip them silently, which leaves you no wiser about the page you copied from. ADCode takes them out and quotes what they said, so a poisoned prompt becomes something you notice rather than something your agent acts on. It is not a full prompt-injection defence - a visible instruction in a file the agent reads is still an instruction - but it closes the one trick you could never have spotted yourself.",
  },

  "ai-chat-keys": {
    steps: [
      "Ask the assistant for something that takes a while, such as add tests for the parser.",
      "While it works, type a follow-up and press Enter. It waits in the queue above the box and goes when the turn finishes.",
      "If the assistant is going the wrong way, type the correction and press Ctrl+Enter (Cmd+Enter on a Mac) instead. The turn stops and your message is sent straight away.",
      "Already queued something that should go now? Press Ctrl+Shift+Enter (Cmd+Shift+Enter) to send the oldest queued message at once, or press Send now on any queued row.",
      "To find something said earlier, press Ctrl+F (Cmd+F) anywhere in the chat, or run AI: Find in This Conversation. The whole conversation opens as one document with the search ready; select a word in the chat first and it is searched for already.",
      "Press Enter for the next match and Shift+Enter for the one before. Copy all and Save as take the conversation elsewhere; Done closes it.",
    ],
    benefits: [
      "Queue by default, interrupt on purpose: one key each, no reaching for the mouse mid-thought.",
      "A correction lands before the assistant spends more time and tokens on the wrong path.",
      "Find covers every message of a day-long conversation, not only the part drawn on screen.",
    ],
    betterThan: "In many chat tools a message typed mid-task either waits with no way to hurry it, or interrupts with no way to wait. ADCode gives both a key and shows the queue, so you can line up the next three steps and still break in when you need to. Find searches the saved conversation rather than the page, so it works however long the chat has grown - where a browser's find only sees what is currently drawn.",
  },

  "ai-composer-memory": {
    steps: [
      "Just type: drafts are kept for each conversation as you go. After a reload or a switch to another chat, an empty composer gets your draft back. Sending clears it.",
      "To put a prompt aside, open the composer's Tools menu and choose Stash prompt. The prompt and its attachments are saved and the composer is cleared.",
      "To bring it back, choose Tools > Stashed prompts, run AI: Stashed Prompts, or type /stash. With one stash it comes straight back; with several, pick one from the list.",
      "Paste a long log, a stack trace or a whole file: 32 KB or more becomes an attachment named after what it looks like, such as pasted-1.log. Press Ctrl+Shift+V (Cmd+Shift+V on a Mac) to paste it into the text instead.",
      "In a conversation that has run for hours, press Show earlier messages at the top to bring back older messages, a batch at a time.",
      "The chat window holds about the last 500 messages. For anything older, press Open the whole conversation in the same bar - or choose Read the whole conversation from a chat's History menu - to see every message as one document. Type in Find and press Enter to jump between matches; Copy all and Save as take it elsewhere.",
      "Using Claude Code, Codex or another coding CLI as the model? Restart or update ADCode whenever you like: the chat picks up the same CLI session, with everything the CLI already read and did.",
    ],
    benefits: [
      "A reload, a crash or a stray click never costs you a long prompt.",
      "Park a half-written idea and come back to it after the current task.",
      "A huge paste no longer freezes the box or buries what you were asking.",
      "A day-long conversation opens and scrolls as quickly as a short one, and nothing in it is deleted.",
    ],
    betterThan:
      "Most chat boxes forget what you typed on reload and render every message of a long conversation at once. These are small things until the chat is where you spend the day, and then they are the things you notice most.",
  },

  "ai-tagflow": {
    steps: [
      "Open Account and sign in with an email verified by your provider.",
      "Included AI is selected automatically on a new installation when enabled, using the administrator's default model. Send a message without entering an API key. To switch, open Connect a model → Free · no API key and choose Use this model.",
      "Choose a model and send your first message. You do not need a provider API key.",
      "Tagflow AI and other included models (GLM 5.3 Flash, Qwen 3.8, Mimo) share 140 free credits a day, then use purchased tokens at adcode.bluethenics.com/ai-tokens. Chats and agents keep working across devices.",
      "Provider availability and model context limits still apply. Clearing usage history does not change provider limits.",
    ],
    benefits: ["Start without purchasing a provider key.", "Keep working on Tagflow AI without daily or daily refills.", "Administrators manage models, provider connections, and account access."],
    betterThan: "Included AI removes provider-key setup while keeping your own providers and local models available. Administrators can offer Tagflow, OpenAI, Gemini, Groq and OpenRouter models, or models from any OpenAI-compatible provider they register, using server keys, set their prices and default model, hide models, review usage, and save provider keys from the admin panel. Prompts and project context pass through ADCode's dedicated relay to the selected provider. The relay stores counts, not prompts or replies. Text and tool calls are supported; image attachments are not yet supported.",
  },
  "ai-buy-tokens": {
    steps: [
      "Open adcode.bluethenics.com/ai-tokens, or run AI: Buy AI Credits in ADCode, and sign in with the same account you use in the editor.",
      "Check your billing country (two letters, like US or IN), then press $10, $20, $50 or $100, or type any whole amount from $5 to $1,000 and press Add. The Pricing page has the same box with a slider; its Add button brings you here with the amount filled in and opens checkout once you are signed in. Dodo shows the final amount, with any tax, before you pay.",
      "Back on the page, your credits show within seconds of payment. A task that paused for credits carries on when you send your next message.",
      "Pick any paid model in the model picker; its price per million tokens is shown beside it, and on the pricing page.",
      "When a price offer is running, the pricing page and AI credits say so, and the site header shows it. Every listed price is then the offer price, with the regular price struck through beside it, and each request you make before the offer's end date is charged that lower price.",
      "Watch your balance and every charge on the same page. Credits never expire, and nothing renews.",
    ],
    benefits: [
      "Pay exactly the amount you want, from $5 to $1,000, instead of the nearest pack.",
      "Pay only for what each request used: the maximum is held while it runs and the rest is released.",
      "One balance for every paid model, Heabsy's included, with no provider account or API key.",
      "Tagflow AI stays free, so credits are only ever for the models you choose.",
    ],
    betterThan: "Buying from each model company means a separate account, a card on file and an API key to paste per provider. Here one balance covers every paid model in the editor you already use, each at its own price, listed model by model before you spend anything.",
  },
  "ai-plans": {
    steps: [
      "Open adcode.bluethenics.com/pricing, or run AI: Upgrade Plan in ADCode.",
      "Not sure which plan? Move the slider under the plans to how much you build on a typical day, and the page names the smallest plan that covers it. You can also ask Buck in the corner.",
      "Where yearly billing is offered, choose Monthly or Yearly at the top of the plans. Yearly is ten months' price for twelve months, shown as the amount charged today.",
      "Press Get Builder ($19 a month, 580 credits a day), Get Pro ($39, 1,190) or Get Max ($149, 4,500). Sign in with the same account you use in the editor if asked; checkout opens by itself.",
      "Enter your billing country and pay on Dodo's page, which shows the amount and any tax first. Back on AI credits, your plan shows as soon as payment is confirmed.",
      "Use any hosted model, premium ones included. Your daily credits refill every day; requests pause at the allowance and continue at the refill, never with an overage bill.",
      "To change or cancel, open the account menu (your initials, bottom left) and press Manage or cancel plan, or open AI credits and press Manage subscription. A cancelled plan keeps working until the end of the period you paid for.",
      "To redeem a promo code, enter it in the promo-code box on AI credits and select Redeem.",
    ],
    benefits: [
      "Fresh credits every day on every hosted model, premium included, for one known price.",
      "Pro is $1.30 a day for 1,190 credits, about 175 uncached agent steps; Max, at $4.97 a day, is for building all day.",
      "No overage bill, ever: at the allowance, requests pause until the refill.",
      "Cancel any time and keep what you paid for until the period ends.",
    ],
    betterThan: "Paying each model company separately means one account, card and API key per provider, and a bill that grows with every long agent session. A plan covers every hosted model from one daily allowance at a fixed price, and when you only need AI now and then, credits in any amount from $5 are still there instead.",
  },
  "ai-status-alerts": {
    steps: [
      "Open adcode.bluethenics.com/status - or run Help: Get Status Alerts by Email in the editor - and scroll to Email alerts.",
      "Enter your email address. Keep Model health ticked to hear when an included model degrades, fails or recovers; keep Incident updates ticked for the notes the team posts during an outage.",
      "Press Get alerts, then open the email from noreply@bluethenics.com and press Confirm my alerts. Nothing else is sent until you confirm, and the link works for seven days.",
      "From then on, the service checks every included model every 15 minutes and emails you when one starts failing requests, and again when it has been back to normal for two checks in a row.",
      "To stop, use the one-click Stop status emails link at the bottom of any alert.",
    ],
    benefits: [
      "You know within minutes whether a failing chat is the service or your own setup.",
      "The all-clear arrives by itself, so you stop refreshing a status page to find out when to retry.",
      "No account, no app, no password: one confirmed address and a one-click way out.",
      "The alerts come from the same measurements as the public status page - nothing hand-picked to look better.",
    ],
    betterThan:
      "Most status pages only email you when someone at the company writes an incident, which is often long after people noticed. ADCode's alerts are measured: the service judges each model on its real recent requests and emails you on the change, both ways, while hand-written incident updates still come through for the story behind it. Small samples never trigger an alert, and recovery waits for two good checks, so one bad minute does not fill your inbox.",
  },
  "ai-provider": {
    steps: [
      "For included AI, sign in with a verified ADCode account and choose a model in Connect a model → Free · no API key. No provider key is needed.",
      "Open Connect a model and choose a provider - Anthropic, OpenAI, Google, or any OpenAI-compatible endpoint.",
      "Paste your key; ADCode checks it really works before saving.",
      "Keys go into your operating system's credential store, never a plaintext file.",
      "Prefer zero-cloud? The local option talks to a model on your own machine and needs no key.",
    ],
    benefits: [
      "The AI bill comes from your provider at provider prices, with no per-token markup.",
      "A mistyped key fails at setup with a readable message, not a mystery error later.",
    ],
    betterThan:
      "Subscription bundlers resell you the AI at a markup with a pick-list of models. Bring-your-own primitives - provider, key, local option - put the commercial decision back in your hands.",
  },

  "ai-task-token-budget": {
    steps: [
      "Paused while the assistant edits directly: with no isolated tasks created, there is nothing to cap.",
      "Unlimited stays the default; the rows are disabled until caps return.",
      "Runaway tool loops are still bounded by the per-turn step limit instead of draining your key.",
    ],
    benefits: [
      "A hard pre-request ceiling beats any after-the-fact warning label.",
      "Runaway tool loops stop on their own instead of draining your key.",
    ],
    betterThan:
      "Most tools warn after tokens are gone, or not at all. Reserving before the request is the only version of the feature that cannot be circumvented by a bad loop.",
  },

  /* ── Git ─────────────────────────────────────────────────────────────── */

  "git-stage-commit-ui": {
    steps: [
      "First commit on this machine? Open the terminal and tell git who you are once - git config --global user.name \"Your Name\" and git config --global user.email \"you@example.com\" - then come back and commit as normal.",
      "Open Changes on the Vibe window's rail for the Cursor-style view: an uncommitted +added −removed total, one row per file with its count, and the diff one click away.",
      "Untick a file to leave it out of this commit - until you do, every file is included.",
      "Press Commit & Push once: ADCode commits the included files and pushes them, writing the message from the files if you leave it empty, and reports the result under the bar.",
      "Prefer the full panel? Open Source Control from the activity bar for the same list with side-by-side diffs, staging, and a separate push.",
      "The set enters your project's history as one labelled step you can return to, and the push result is reported in the same place.",
    ],
    benefits: [
      "History becomes readable steps instead of one pile of edits.",
      "Partial commits let you split unrelated changes apart honestly.",
      "Gutter marks in the editor keep showing what is still uncommitted while you work.",
    ],
    betterThan:
      "Everything here drives real git on your machine - no proprietary VCS, no lock-in, no account. If you leave for another editor tomorrow, the repository is exactly as standard as it was.",
  },

  "git-merge-conflict": {
    steps: [
      "Pull or merge as usual; conflicted files are listed in Source Control.",
      "Open one - both versions appear clearly marked, side by side.",
      "Above each conflict choose Keep yours, Keep theirs, or Keep both.",
      "Hand-edit the merged result where none of the buttons fit.",
      "Save, stage the file, and commit the merge.",
    ],
    benefits: [
      "You resolve conflict by conflict without losing your place.",
      "Both sides stay visible while you decide - no mental diffing of marker soup.",
      "Manual editing stays available for the cases no button anticipates.",
    ],
    betterThan:
      "Raw conflict markers ('<<<<<<< HEAD') are git's most notorious reading experience, and lightweight editors leave them untouched. ADCode renders the choices as buttons over both versions - the thing paid IDEs charge for, included.",
  },

  "git-blame": {
    steps: [
      "Put the cursor on a line and run Git - Blame This Line.",
      "It answers with the author, the commit, and the commit message.",
      "Uncommitted lines say so plainly instead of inventing a ghost commit.",
      "Turn the setting on to get a faint per-line note everywhere instead.",
    ],
    benefits: [
      "Reading code becomes reading intent: who added it, and what they said they were doing.",
      "On demand by default - the information is there without the constant noise.",
    ],
    betterThan:
      "Grepping git log manually takes a minute per question. Blame makes it one click - and the setting for per-line notes is opt-in, respecting people who do not want permanent annotations.",
  },

  "git-branch-switcher": {
    steps: [
      "Click the branch name in the bottom-left corner.",
      "Pick another branch to switch to, or type a name to create one.",
      "Git - Checkout Branch and Git - Create Branch do the same from the menu.",
    ],
    benefits: [
      "Experiments live on branches instead of in your main working tree.",
      "Branch creation is cheap enough that 'try it' always wins over 'risk it here'.",
    ],
    betterThan:
      "Branching from the command line is fine until the fifth context switch of the day. Hiding the paperwork does not change the tool - the repo stays ordinary git - but it makes the safe path the easy path.",
  },

  "git-file-timeline": {
    steps: [
      "Open a file and run Git - File Timeline, or look under Timeline in the Source Control panel.",
      "Every commit that touched this file is listed, newest first; it says so when none has yet.",
      "Click any entry to see the file as it was - and what that commit changed.",
    ],
    benefits: [
      "'When did this break' becomes a scroll, not a detective story.",
      "The answer is scoped to the file in front of you, not the whole repo history.",
    ],
    betterThan:
      "Repo-wide history forces you to filter noise yourself. File-level timeline is the shape of the question 'what happened to this', which is the question you actually had.",
  },

  "git-identity": {
    steps: [
      "Commit as usual - from Changes with Commit & Push, or from the Source Control panel.",
      "If git does not know who you are, a small form opens instead of an error. Your name and an email are already filled in, taken from your git settings and the commits you made in this project before.",
      "Pick the email you want on your commits, or type another.",
      "Keep Use for all my projects ticked to save it for every project on this computer, or untick it to use it for this project only.",
      "Press Save and continue. The commit goes ahead straight away.",
      "To change the name or email later, run Git: Set Your Name and Email from the command palette.",
    ],
    benefits: [
      "No terminal and no exact command to type before your first commit.",
      "It spots the classic slip - user.mail instead of user.email - and fixes it, instead of telling you to set something you think you already set.",
      "It is saved in git's own settings, so VS Code, the terminal and every other tool record the same name.",
    ],
    betterThan:
      "Most editors pass on git's refusal - four paragraphs ending in two commands - and leave you to work out why your setup did not count. ADCode asks for the two values it needs, suggests the ones you have used before, and carries on with the commit you asked for.",
  },

  "git-gutter-diff": {
    steps: [
      "On by default - the left margin of the editor shows your uncommitted changes.",
      "Green is added, blue is changed, a small triangle marks a deletion.",
      "Click a mark to see the previous content and to undo just that change.",
    ],
    benefits: [
      "You always know at a glance what you have touched since the last commit.",
      "Per-change undo means cleaning up a mess without touching good edits.",
    ],
    betterThan:
      "Diff tools that require opening a separate view hide the answer behind an action. Inline marks answer 'what did I change' continuously, in the same view where you are changing things.",
  },

  /* ── Your session ────────────────────────────────────────────────────── */

  "session-auto-save": {
    steps: [
      "Turn it on in Session settings - it is off by default.",
      "Stop typing, and the file saves itself after the pause.",
      "The pause matters: it never writes mid-word.",
      "Ctrl+S still works whenever you want it to.",
    ],
    benefits: [
      "Losing work to a crash, close, or power cut stops being possible in the normal case.",
      "The reflexive Ctrl+S every three seconds becomes optional habit, not survival skill.",
    ],
    betterThan:
      "Auto-save that fires on a timer writes mid-thought; auto-save on pause reads the room. ADCode waits for a gap in typing, so the file on disk is always a finished thought.",
  },

  "session-crash-recovery": {
    steps: [
      "There is nothing to do beforehand - backups of unsaved buffers are kept continuously.",
      "If ADCode closes unexpectedly, simply reopen it.",
      "It offers your unsaved work back, file by file.",
      "Accept what you want; your editor returns to where the interruption found you.",
    ],
    benefits: [
      "A power cut costs seconds, not an hour.",
      "Works even for files you never saved at all.",
      "Plays well with workspace restore - tabs and layout come back too.",
    ],
    betterThan:
      "Editors that autosave to temp files often restore silently or not at all; either extreme surprises you. Here recovery is explicit - it asks, shows what it has, and never writes recovered content over your files uninvited.",
  },

  "session-local-file-history": {
    steps: [
      "On by default - ADCode keeps its own copies of files as you edit, independent of git.",
      "File - Local History lists every snapshot of the file in front of you, newest first.",
      "It says plainly when there are none yet, so you never guess.",
      "Pick a snapshot - it opens read-only beside your working copy, so nothing can be overwritten by accident.",
      "Copy back exactly the parts you need.",
    ],
    benefits: [
      "The undo that survives closing the file, restarting the machine, and never having committed.",
      "Read-only snapshots mean recovery can never destroy current work.",
    ],
    betterThan:
      "Git covers what you committed; most editors offer nothing beyond that. Local history covers the gap between saves and commits, which is precisely where the panic lives.",
  },

  "session-workspace-restore": {
    steps: [
      "On by default and invisible - close the window when you are done.",
      "Next launch reopens the same folder with the same tabs.",
      "Combined with terminal state and crash recovery, the session is the whole working position.",
    ],
    benefits: [
      "Morning setup - reopen folder, reopen files, scroll back - disappears.",
      "Closing the app is free; nothing about your arrangement is lost.",
    ],
    betterThan:
      "Reconstructing your layout by hand every morning is a silent tax most editors take for granted. Restoring by default costs nothing to anyone who did not need it.",
  },

  /* ── The workbench ───────────────────────────────────────────────────── */

  "workbench-modes": {
    steps: [
      "Start in Vibe, the default conversation window, and choose Open IDE at the bottom of its sidebar to open the Code window.",
      "Stay in Vibe to build through conversation - the assistant reads files, proposes edits, runs tests, and shows the live preview there.",
      "Open a file, Browse files in the IDE, or Search in files from Vibe, and the IDE opens on exactly that; use Vibe in the IDE toolbar to return to the conversation window.",
      "Drag the Vibe sidebar's right edge to make the conversation narrower or wider, or press Ctrl+B to hide it; both are remembered.",
      "Quit and reopen: Vibe opens first, and Open IDE restores your Code tabs on the same project.",
    ],
    benefits: [
      "Vibe and Code stay visible in separate windows on one project.",
      "Files and searches started from Vibe arrive in the IDE window, not lost on the way.",
      "Your editor tabs and window layout survive a restart.",
    ],
    betterThan:
      "The conversation and editor have their own windows while both follow the same project, so you can keep the conversation visible as you edit.",
  },

  "workbench-open-ide": {
    steps: [
      "Start in Vibe, the default: a centered prompt reading Plan, Build, / for skills, @ for context.",
      "Choose Open IDE at the bottom of the Vibe sidebar - in a narrow window, open the drawer with the top bar's menu button or Ctrl+B first.",
      "The new window always lands editor-first on the same folder; the launcher stays conversation-first.",
      "Work both sides at once: ask and review in Vibe, edit and run in the IDE window.",
      "Close the IDE window when done - the conversation, files, and tasks stay exactly where they were.",
    ],
    benefits: [
      "Planning and building get their own screen shapes instead of fighting over one panel.",
      "No re-opening folders or re-sending context: both windows share the same workspace.",
      "Vibe stays the default front door, so the editor never swallows a newcomer whole.",
    ],
    betterThan:
      "Cursor's Agents Window can show the IDE beside the chat, but its paywalled usage limits stop heavy sessions cold with an Upgrade to Pro wall. ADCode is ad-supported, so the frontier models stay reachable and your earnings ledger shows the trade openly instead of a blocked prompt.",
  },

  "workbench-debug-log": {
    steps: [
      "When something goes wrong, choose Help > Report a Problem. If the assistant failed, the error card's Report problem button opens the same form, already filled in.",
      "Describe what you were doing and what happened.",
      "Keep Include debug log ticked, and select See exactly what is included to read the text that will be attached.",
      "Choose Send. The report goes with your message, the app version, your operating system and that log summary.",
      "To share the whole log somewhere else - an e-mail, a chat, an issue - choose Help > Copy Debug Log and paste it, or Help > Save Debug Log to save it as a text file.",
    ],
    benefits: [
      "Problems get fixed from one report: the log names the failing part, the exact error, the version and the model in use.",
      "Assistant failures carry the provider's own error message, so a rate limit, a rejected key and a broken tool call are told apart immediately.",
      "Nothing private goes with it: keys, prompts, answers, file contents, paths and project names are removed before anything is written.",
      "Nothing is uploaded automatically - the log only leaves your machine when you send it.",
    ],
    betterThan:
      "Most editors ask you to find a log folder, zip it and attach it, then hope nothing sensitive was inside. ADCode's log is redacted as it is written, previewed before it is sent, and attached from the same Help menu you would open anyway.",
  },

  "workbench-open-source": {
    steps: [
      "Choose Help > Open Source Licences. It works the same in Vibe and in Code.",
      "The first tab is ADCode's own licence, the Apache License 2.0: you may use, change and share the code, including commercially.",
      "Open Notice to see who holds the copyright.",
      "Open Third-party to read the licence of every package built into ADCode. Select any text to copy it.",
      "To read or change the code itself, go to github.com/bluethenics/adcode. CONTRIBUTING.md there explains how to build it and send a change.",
      "If you publish a changed copy, give it its own name and icon. The licence covers the code, not the ADCode name or logo.",
    ],
    benefits: [
      "You can check what the editor does with your ads, earnings and code by reading the code, rather than taking it on trust.",
      "Every bundled package is credited with its full licence text, inside the app, with no network needed.",
      "If ADCode stopped tomorrow, the code would still be yours to build and run.",
    ],
    betterThan:
      "Most ad-supported software is closed: you are told what it collects and have to believe it. ADCode's editor, website and ad server are all in one public repository under a permissive licence, so the claim that it never reads your code to target ads, and sends only your message and the reply while sponsored cards under AI replies are on, is one you can verify.",
  },

  "workbench-changes": {
    steps: [
      "Choose Changes on the Vibe window's rail. The panel opens as a floating window over your work - move it, resize it, or double-click its title to fill the window - with every file changed since your last commit.",
      "Read the bar at the top: the uncommitted +added −removed total, your branch, and Commit & Push. The line under it says which files the next commit takes.",
      "Select a file to see its diff, coloured line by line. A new file shows its whole contents.",
      "Untick a file to leave it out of the next commit. While every box is ticked, Commit & Push takes all of them.",
      "Press Commit & Push. Leave the message empty and ADCode writes one from the files, such as Update css/app.css and 2 more files; use the arrow beside the button for Commit only or to write your own message.",
      "Changed your mind about a file? The revert arrow asks, then puts it back as it was at the last commit - or moves a new file to the Recycle Bin, where you can still restore it.",
      "Use the branch button to switch branch, and ⋯ for Pull, Push, Include everything, Revert all changes or the full Source Control.",
      "No Git in this folder yet? Choose Turn on version control, and every change from then on appears here.",
      "See Git needs your OK? The folder is on a drive that does not record who owns files, such as a FAT32 or exFAT drive, so Git will not use its repository until you trust it. Choose Trust this folder if you made the folder or know where it came from.",
    ],
    benefits: [
      "See exactly what the assistant touched without opening the IDE or reading a terminal.",
      "Save your work in one click - no staging, no commit message to invent.",
      "Every revert is recoverable: edited files go back to your last commit, new files go to the Recycle Bin rather than disappearing.",
      "The list follows your files live, so it is always what is on disk now.",
    ],
    betterThan:
      "Cursor's changes view assumes you know Git: stage, write a message, then push. ADCode's panel has the same shape, but it includes everything until you say otherwise, writes the message for you, pushes in the same click, and turns Git on for a folder that does not have it yet.",
  },

  "workbench-vibe-sidebar": {
    steps: [
      "Open ADCode - the Vibe window's rail and sidebar are on the left. Choose New conversation at the top of the sidebar, or press Ctrl+Shift+N, to start fresh.",
      "Select the project card above the Chats list to switch to a recent project, open a folder, clone a repository, or see the project overview. The card shows the branch and how many files have changed.",
      "Watch the Changes button on the rail: it counts the files you have not committed yet, and turns blue when something is waiting for you, such as a conflict.",
      "Switch the middle of the window with Chat, Agents and Tools on the rail: the conversation, the board of agents working in parallel, and the tools, MCP servers, skills and memory they use.",
      "Select Changes on the rail to open the Changes panel as a floating window - every changed file, its diff, and Commit & Push; select it again to close it.",
      "Use Preview to see the running app in a floating window, and Automations to schedule messages. Notifications, settings, More, feedback, your account and the live-session button are along the foot of the rail.",
      "Pick up an earlier conversation from the Chats list, grouped by day; type in its search box to find one by anything said in it. Every open conversation also gets a tab along the top of the window. If they do not all fit, use the mouse wheel over the tabs to scroll between them.",
      "Drag the sidebar's right edge to resize it, or press Ctrl+B to hide it. On a narrow window it becomes a drawer: open it with the menu button at the top left or Ctrl+B, and close it with Escape.",
    ],
    benefits: [
      "You find out an agent finished, or what changed, without opening a panel to check.",
      "Every everyday workflow has one visible button - nothing important hides in an overflow menu.",
      "Switching between projects is two clicks, with the branch and change count in view before you switch.",
      "The same rail and sidebar work at any window size, from a full monitor to half a laptop screen.",
    ],
    betterThan:
      "Chat-first coding tools tend to show a list of conversations and little else, so you poll the diff view to learn whether anything happened. The Vibe window's rail and sidebar put the places, project, branch, running work and uncommitted changes in one glance, next to the conversation that caused them.",
  },

  "workbench-web-version": {
    steps: [
      "Go to web.bluethenics.com in a modern browser - Chrome, Edge, Safari or Firefox, on a laptop or a Chromebook.",
      "Type what you want to build into What do you want to build? on the sign-in screen, or pick one of the ideas under it. Press Enter when you are done describing it.",
      "Sign in with Google, GitHub or email. Use the account you linked in the desktop app and your earnings and included AI stay in one place. The app opens already building your idea: a new project named after it, with the idea sent to the assistant.",
      "To work on code you already have instead, choose Open from GitHub, connect GitHub once by entering the code it shows, and pick a repository. Its text files are copied into your browser tab.",
      "Ask the assistant about the code or for a change. It reads and edits the files itself, plans, and sends helpers to work alongside it, exactly as in the desktop app.",
      "Open Changes to read every edited file as a diff, and Discard anything you don't want.",
      "If the project is a website made of plain files - an index.html with CSS, JavaScript and images - press Preview. The page opens in a floating window and reloads by itself each time you or the assistant change a file.",
      "Write a message and commit. On the web, that opens a pull request on a new adcode/ branch; your branch stays untouched until you merge it on GitHub.",
      "Close the tab whenever you like: chats, settings, your own API keys and opened projects are kept in this browser for next time.",
    ],
    benefits: [
      "From an idea to a first build in one step: what you type before signing in is what the app starts building, with no welcome screens in between.",
      "Nothing to install and no cloud computer to wait for: the app runs inside your tab, so it opens as fast as a web page.",
      "The same assistant as the desktop app - models, helpers, plans, usage and slash commands - not a cut-down chat.",
      "Your code stays on GitHub, and every change arrives as a pull request you review with your normal checks.",
      "See a static site as you build it: Preview serves it from the files already in your tab, on an address of its own, so the page's own scripts cannot reach your ADCode session - and it needs no server, no port and no waiting.",
      "Ads and earnings work the same as on the desktop, in the same balance.",
    ],
    betterThan:
      "Browser coding tools either give you a chat that cannot touch your files, or rent you a machine that costs time to start and can run out. ADCode's web version runs the desktop app's own assistant in your tab against your GitHub repository, so it edits real files and answers at once, shows a plain HTML, CSS and JavaScript site in a live preview served from your own tab, and hands every change back as a pull request. What it cannot do is run your project: for commands, a terminal, or a preview of a project that needs its dev server or a build step, use the desktop app.",
  },

  "workbench-github-projects": {
    steps: [
      "On the web version, choose Open from GitHub in the Open a project window, or open the command palette and run Open a Project from GitHub.",
      "The first time, choose Connect GitHub. Enter the code ADCode shows at github.com/login/device and approve.",
      "Pick a repository from your list (type to filter), or paste any repository address your account can read.",
      "Wait while its text files are copied into your tab - files up to 256 KB each. Images and other binary files are left out and listed.",
      "Work as usual: you and the assistant edit the files. Changes shows each changed file with a diff; Discard puts a file back.",
      "To save, write a message - its first line becomes the pull request's title - and commit. ADCode opens the pull request and shows its link.",
    ],
    benefits: [
      "Your project lives where it already lives: on GitHub, with its history, reviews and checks.",
      "Nothing lands on your branch by accident - every change is a pull request on a new branch.",
      "Diffs and discards work like git, so reviewing the assistant's work feels the same as on the desktop.",
      "Your GitHub token is kept encrypted on ADCode's server and never reaches the page or the model.",
    ],
    betterThan:
      "Tools that clone into a hosted machine need the machine running before you can read a line, and tools that only chat about a repository cannot change it. Opening a repository into the tab is instant to work in, and sending changes as a pull request keeps you in charge of what merges. One pull request from the web carries up to 50 files and 1 MB; split larger changes, or use the desktop app.",
  },

  "workbench-ai-context": {
    steps: [
      "Just ask. Every message already tells the assistant which file you are on, where your cursor is, what you have selected, which tabs are open and which errors the editor shows.",
      "Say \"fix this\" or \"what does this function do\" and it answers about the code in front of you - no pasting, no file names.",
      "To hand over a specific piece, select it and press Ctrl+L, or right-click and choose ADCode: Add Selection to Chat. It lands in the composer as a chip, so you can add a question before sending.",
      "With nothing selected, Ctrl+L still selects the current line, exactly as it does in other editors.",
      "Right-click for Explain, Refactor, Write Tests and Find Issues to start from a prepared request you can edit before sending.",
    ],
    benefits: [
      "The assistant resolves \"this\", \"here\" and \"this file\" the way a colleague looking over your shoulder would.",
      "Unsaved code counts: what it sees is the editor buffer, not the last saved file.",
      "Errors the editor already found go along too, so \"fix the errors\" needs no further explanation.",
      "In Vibe mode, where the editor is hidden, only file names and errors are shared - never a stale selection you cannot see.",
    ],
    betterThan:
      "Browser chats and many plugins start every question blind, so you paste code, then paste the error, then explain which file it came from. ADCode sends that context with the message automatically and keeps Ctrl+L for when you want to point at something precisely.",
  },

  "workbench-all-features": {
    steps: [
      "Click the four-cell All Features button below Earnings, or find it under View.",
      "Search by a feature's name, or describe what you are trying to do.",
      "Press Open beside a feature to use it immediately.",
      "Press ? for its plain-language explanation.",
    ],
    benefits: [
      "Nothing stays hidden behind an unknown command name or menu path.",
      "Discovery and explanation live in the same place - find it, learn it, use it, in one stop.",
    ],
    betterThan:
      "Feature discovery in most editors is word of mouth and digging menus. A searchable library with Open and ? beside every entry turns 'does this editor do X' into a question you can answer alone.",
  },

  "workbench-settings": {
    steps: [
      "Open Settings: the gear on the left rail, Ctrl+, (Cmd+, on a Mac), or Preferences in the command palette (Ctrl+Shift+P).",
      "Type what you are after in the search box at the top. It matches a row's name, its explanation, the feature it belongs to and the words people use for it - tabs finds Tab size, telemetry finds Help improve ADCode, hooks finds the agent rules files. Add a second word to narrow the list; the sidebar counts the matches in each section.",
      "Read the one line under a row to see what it does. Press More to read the rest of its description, or ? beside its name for the full explanation with when you would want it.",
      "To undo your experiments in one section, press Reset this section beside the section's title. It says how many settings it will put back; press it again to confirm. Reset all settings in the footer still resets everything.",
      "To move your setup to another computer, press Export… in the footer and save the file. It holds only the settings you changed, so a later improvement to a default is not frozen out.",
      "On the other computer, open Settings, press Import… and choose the file. The footer says how many settings it applied and how many it skipped - settings from a newer version, and the ones that stay on one computer: model connections (their keys live in this computer's keychain), Full access, Phone link and When the assistant finishes.",
      "Some things in Settings open an editor instead of holding a value: Keyboard shortcuts under Editing, and this project's or your own agent rules and hooks under AI. Each opens the real thing, and search finds them too.",
    ],
    benefits: [
      "Find a setting by what it does, not only by what it happens to be called.",
      "Long rows no longer fill the screen: one line each, the rest a click away.",
      "Undo one section's changes without losing the rest of your setup.",
      "A reinstall or a second machine takes one file, and the file never carries API keys or switches on Full access.",
    ],
    betterThan:
      "Most editors search settings by name and keep a JSON file for everything else, so moving to a new machine means copying a config folder and hoping. ADCode's search reads the same explanations as its help and feature library, so the word you remember works. Export writes only what you changed, and Import checks every value the same way the screen does, says what it skipped, and refuses to carry the risky or machine-specific ones - nothing is applied silently. Desktop only for Export and Import; search and Reset this section work on the web too.",
  },

  "editing-word-wrap": {
    steps: [
      "Open Settings and choose Editing, or search for wrap.",
      "Switch on Word wrap. Long lines now bend at the edge of the editor.",
      "From any file, View > Toggle Word Wrap (Alt+Z) flips the same setting, so the choice is still there after a restart.",
      "While you are in Editing, set Tab size (2, 4 or 8 spaces for new files), Line numbers (On, Relative or Off), Font ligatures and Cursor blinking the way you like them.",
    ],
    benefits: [
      "Markdown, prose and long strings read without scrolling sideways.",
      "Your editor layout is saved as settings, so it survives restarts and moves with Export.",
      "Tab size never re-indents an existing file: a file that is already indented keeps its own size.",
    ],
    betterThan:
      "In many editors word wrap is a per-window toggle that forgets itself, and tab size lives in a config file. Here each is a row with a one-line explanation, found by search, and the menu toggle and the row are the same setting.",
  },

  "ai-finished-notice": {
    steps: [
      "Give a chat a long task, then switch to another app.",
      "When the chat finishes, stops, or needs an answer from you, your computer shows a notification with the chat's title. Click it to bring ADCode back.",
      "Prefer silence? Open Settings > AI and switch off Notify me when a chat finishes in the background. Nothing changes while ADCode is the window in front - the chat list already shows what finished.",
      "In the same section, Carry on when a reply stops mid-promise asks the assistant to continue when it ends a reply with \"I'll now...\" and nothing running, and Keep going limit sets how many times a long task may continue itself (5, 10 or 20).",
    ],
    benefits: [
      "Walk away from a long task without checking back every few minutes.",
      "Every automatic carry-on has a switch and a limit you can see, so a runaway task has a ceiling you chose.",
    ],
    betterThan:
      "Coding assistants usually either stop silently mid-task or keep going with no visible limit. ADCode tells you when work ends while you are away, nudges a turn that stopped on a promise at most twice, and lets you cap how far it continues on its own - each one a switch in Settings with its explanation.",
  },

  "workbench-keybindings": {
    steps: [
      "Help - Keyboard Shortcuts opens the searchable list.",
      "Find a command, click its current keys, and press your replacement.",
      "Conflicts are surfaced immediately instead of silently stolen.",
      "Nothing is written until you confirm.",
    ],
    benefits: [
      "Muscle memory from other editors comes with you instead of being retrained.",
      "Conflict warnings mean rebinding never breaks something you forgot about.",
    ],
    betterThan:
      "JSON keybinding files force you to know both syntax and command IDs. A visible list with in-place editing and conflict checks makes it a UI, not a config-file adventure.",
  },

  "workbench-agents-board": {
    steps: [
      "Choose Agents on the Vibe window's rail (in the IDE window, Agents in the More menu or Open Agents in the command palette).",
      "Your agents starts with five specialists that use your current model. Edit one to pin a specific connection and model instead, or change its instructions, appearance and tool access.",
      "Press New task. Describe what you want - for example: Add a dark mode toggle to the settings page.",
      "Pick an agent, or keep Default agent to use your connected model with every tool. Optionally set a cost cap in dollars, then press Enter.",
      "Watch its box under Working: the mascot thinks while it works, the status line says what it is doing right now, and the time, files, tokens and cost count up. Start more tasks straight away - they run side by side, and extra ones wait as Queued.",
      "When it finishes: with Apply automatically on, the work lands in your project and the box offers Undo and Continue. With Review every change, the box moves to Ready - press Review to see the diff, then Apply, Apply & continue, or Discard.",
      "Anything under Needs you is waiting on you: Resolve a clash with your own edits, Run again after an error or Open in chat to talk it through, Run with a higher cap when a cost cap stopped it, or Resume after ADCode restarted.",
      "Read the proof of work on each finished box: a tick or cross for every test, type check or linter the agent actually ran, and warnings for a possible secret, sign-in or payment code, removed tests, new dependencies or a very large change. With Apply automatically on, a failed check or a possible secret holds the run under Ready for you instead of applying it.",
      "If an agent keeps trying the same failing thing, ADCode stops it; press Try another way to run it again with a nudge to change approach. If two agents edit the same file, both boxes warn you before their work collides.",
      "Select any box to see what the agent reported, the files it changed, its proof of work and every step it took.",
      "Under Your agents, Run hands a saved agent a task, Edit changes its look, instructions, model and tools, and Select for a Team splits one task across two to four agents.",
    ],
    benefits: [
      "Several agents work at once while you keep chatting - a bug fix, tests and a UI polish no longer queue behind each other.",
      "Each agent works in its own copy of the project, so a half-finished edit never lands in your files.",
      "One glance says what is working, what needs you and what is ready - no scrolling back through transcripts.",
      "Cost shows on every box when the price is known, and a cap stops an agent before it spends more.",
      "A read-only Reviewer really cannot edit: tool access is enforced when the agent runs, not just written in its instructions.",
      "Proof, not promises: you see which checks actually ran and passed before you review a line, and risky changes are flagged or held.",
      "Agents that loop get stopped instead of burning your key, and parallel agents warn you before they step on each other.",
    ],
    betterThan:
      "Chat-only assistants do one thing at a time and bury progress in a transcript. Cloud agent services run in parallel but bill by the minute and hide what the agent is doing until it opens a pull request. ADCode runs parallel agents on your own machine and key, shows each one's live status and cost as a box, and brings its work back through the same review and Undo as the chat.",
  },

  "workbench-tools-page": {
    steps: [
      "Open Agents on the Vibe window's rail and choose the Tools tab, or Open Tools in the command palette.",
      "Built-in lists ADCode's own tools in plain words and which of your agents may use each one - change that in the agent's editor on the Agents page.",
      "Open Connectors. Each card wears a badge saying what it is - MCP, Extension, Plugin or Actions. Add connector offers four ways in; in the next desktop build, Add custom connector on the Connectors tab is a shortcut that saves a server by name and URL and tries to connect it.",
      "Catalogue adds a server such as Playwright (test pages in a real browser) or Context7 (current library docs) in one click. Import scans what Claude Desktop, Claude Code, Cursor, Windsurf and VS Code already have; From a file reads a config file, an OpenAPI description, a ChatGPT plugin manifest, a .mcpb extension or a plugin folder, or takes a link or pasted text; Custom connector is the same form, with a local command, SSE and credentials under Advanced.",
      "On the web, Import scans your private cloud workspace, not apps on your computer. Link or text accepts a link, pasted config or the path to a file or plugin folder already in the cloud workspace; it does not open files from your computer.",
      "What is found waits as a dashed card - nothing is installed until you press Add. Adding asks for any values it needs, such as an API key, and keeps them encrypted on your computer or in your private cloud workspace, never in ADCode's settings.",
      "Watch each connector's light: green is connected. A connector still coming up breathes; if something is wrong, the card says what to do, such as installing Node.js, and Retry tries again. Tools on a connected server turns individual tools on or off.",
      "Open Skills to turn written routines on or off, preview one, or press New skill to write your own.",
      "Open Memory to read and correct what the assistant has learned about the project, or to share that memory with Claude Code and other tools. Type in the search box to filter every tab at once.",
    ],
    benefits: [
      "One place for every capability the assistant has, instead of settings pages and JSON files.",
      "The connectors other AI tools already have - Claude Desktop extensions, Claude Code plugins, ChatGPT-style actions - work here without being rebuilt.",
      "Popular servers are one click, with a note on anything they need first.",
      "Plugins and extensions are copied into ADCode's own folder, so removing one leaves the tool it came from untouched, and its hooks are copied but never run.",
    ],
    betterThan:
      "Most editors make MCP a config file you edit by hand and debug by reading logs, and none of them can use a Claude plugin, a .mcpb extension or a ChatGPT plugin at all. ADCode shows connectors as cards with a health light, explains failures in plain words, imports what your other tools already have, and keeps every secret it asks for in the operating system's encrypted store.",
  },

  "workbench-floating-panels": {
    steps: [
      "Open a panel as usual: Changes or Preview on the Vibe window's rail, Project overview from the project card, or Ctrl+I for the assistant in the IDE.",
      "Drag it by its title bar to where you want it.",
      "Resize it from any edge or corner. Double-click the title bar, or press Maximise, to fill the window; do it again to restore.",
      "Press Escape or the close button to hide it. It opens in the same place next time.",
      "Lost one? Run Reset Floating Panel Positions from the command palette to bring every panel back to its default place.",
    ],
    benefits: [
      "The editor and the conversation always keep the full width of the window.",
      "Put panels where they suit you - next to the code you are checking, or on the side of the screen you look at.",
      "A panel can never get stuck off-screen: its title bar is always kept reachable, even after the window shrinks.",
    ],
    betterThan:
      "Sidebars take a fixed column for as long as they are open, and IDEs with many of them leave a narrow strip for the code. ADCode's panels float over the work only while you need them, go where you put them, and give the space back the moment they close.",
  },

  "workbench-preview": {
    steps: [
      "Open any HTML file and start the live preview.",
      "Edit - the preview reloads itself on save.",
      "Working on more than one project? Open each in its own window and press Preview in each. Every project gets its own preview on its own address, running side by side; closing or restarting one leaves the others alone. The title says which project a preview belongs to, and a chat working in one project previews that project even while you look at another.",
      "If the project's dev server crashes or starts without printing an address, the error stays in the preview's bar with the server's own output under it. Fix what it says, then press Restart beside the error - or run Restart Live Preview Server from the command palette.",
      "To see another page, click the address in the preview's bar, type its path - /about.html or #pricing - and press Enter. The address follows the links you click, and when the assistant opens a page for you, the preview goes there too.",
      "Switch device sizes from the preview toolbar to check layouts: one click for Phone, Tablet, or Desktop, labelled W and H boxes with minus and plus steppers, a preset list, or drag the frame's visible edges. The page reshapes in place without reloading, and Fit scales it to fit so you never scroll to see it.",
      "Turn on Inspect, then right-click anything in the preview to see its width, height, padding, margin, and highlighted markup for restyling. If it grabs an inner piece instead of the card you meant, walk up the breadcrumb to the parent. The page flashes each level as you pick it. Choose List all to see every element's spacing with a filter.",
      "The preview floats over your work instead of taking a column: drag it by its bar, resize it from any edge, and double-click the bar (or press Maximise) to fill the window.",
      "To change something you can see, pick it with Inspect and press Change this with AI. New task opens with that element attached - page, selector, size and markup - so you only type what should change, like Make this button bigger and green.",
      "On the web version, press Preview the same way. A site made of plain files (HTML, CSS, JavaScript, images) is served from the files in your browser tab at preview.web.bluethenics.com and reloads on every edit. A project that needs its dev server or a build step - Vite, Next.js, a bundled React app - says it needs the desktop app instead of showing a blank page.",
    ],
    benefits: [
      "Save-and-switch-to-browser becomes a thing you used to do.",
      "Layout experiments iterate at the speed of typing.",
      "Box-model numbers live where the page is, so fixing spacing means no devtools detour.",
      "Several projects preview at once without fighting over a port: each dev server is offered a free port of its own, so two Next.js apps no longer both reach for 3000.",
    ],
    betterThan:
      "External live-reload setups mean installing a server and managing a port per project. A built-in preview pointed at the open file makes the loop part of the editor, not an assembly project.",
  },

  "workbench-universal-search": {
    steps: [
      "Click the search box in the title bar.",
      "Type a feature name, a command, a file, a recent folder, or a symbol.",
      "Start with > for commands specifically.",
      "Arrow through results; Enter opens the highlighted one.",
      "Ctrl+P, Ctrl+Shift+P, Ctrl+T, and Ctrl+Shift+F still open their focused versions directly.",
    ],
    benefits: [
      "One search for when you know what you want but not which menu owns it.",
      "Focused searches remain for the cases where you know exactly.",
    ],
    betterThan:
      "Most editors make you pick the right search first - wrong picker, no results. One combined search with > for commands answers 'where is the thing' in any direction you meant it.",
  },

  "workbench-terminal": {
    steps: [
      "Open the panel at the bottom of the window, or run Terminal: New from the command palette.",
      "The shell starts already cd'd into your project folder.",
      "Run commands as usual - build, test, git, package managers.",
      "Split or add terminals as needed; each remembers its own state.",
      "Switch between them from the terminal list on the panel's right.",
    ],
    benefits: [
      "Editor and shell share one window - alt-tabbing between them stops.",
      "Real pty, real colors, real interactive programs - not a command box pretending.",
      "AI agent tools started here are detected and can be connected to your project notes.",
    ],
    betterThan:
      "A terminal that is genuinely integrated - pointed at your workspace, restorable with your session, and wired into Run and the debugger - versus an embedded afterthought. It is a full node-pty terminal, the same class of integration the heavyweight IDEs ship.",
  },

  "workbench-command-palette": {
    steps: [
      "Press Ctrl+Shift+P.",
      "Start typing what you want - 'format', 'branch', 'fold'...",
      "The matching commands appear with their keyboard shortcuts shown alongside.",
      "Press Enter to run, or take note of the shortcut and use keys next time.",
    ],
    benefits: [
      "Every capability in ADCode is reachable without memorizing menus.",
      "The palette teaches shortcuts as you use it - muscle memory builds itself.",
      "Fuzzy matching forgives approximate naming.",
    ],
    betterThan:
      "Menus cap out; palettes scale. ADCode's palette indexes every command including ones from settings and language tooling, and prints each shortcut beside its name so discovery and learning happen in the same gesture.",
  },



  "workbench-collab": {
    steps: [
      "One of you starts a session from the command palette and shares the invitation.",
      "The other joins from their machine - same network, no account needed.",
      "Open the same files; cursors and edits appear live for both sides.",
      "Close the session when done - nothing persists on any server.",
    ],
    benefits: [
      "Pair-debug without screen sharing or reading code over a call.",
      "Code travels peer-to-peer over your local network - never through anybody's cloud.",
      "No seats, no subscriptions, no meeting links.",
    ],
    betterThan:
      "Popular collab tools route every keystroke through a vendor's servers and price real-time editing per seat. ADCode does it over the network you are already on, with the bytes never leaving the room.",
  },

  "workbench-run": {
    steps: [
      "Open the project or file you want to execute.",
      "Press Run - ADCode works out the command from the project's shape (package.json, main file conventions, and so on).",
      "Output streams into the integrated terminal.",
      "If a required tool is missing, ADCode names it and says where to get it.",
    ],
    benefits: [
      "No remembering whether this project runs with npm, cargo, python, or make.",
      "The failure mode for missing tools is instructions, not a cryptic exit code.",
      "Runs land in a real terminal, so follow-up commands are right there.",
    ],
    betterThan:
      "Task runners elsewhere want a config file describing your build. ADCode infers the boring case instantly and stays out of the way for custom setups - one button for the common path, a terminal for everything else.",
  },

  "workbench-image-preview": {
    steps: [
      "Open a folder that contains images - png, jpg, gif, webp, svg, ico, or bmp.",
      "Click any image in the Explorer. It previews in the editor area with its file size and dimensions.",
      "Switch tabs to move between images and code; previews are cached so going back is instant.",
      "Use File > Open Image Preview or the command palette to pick an image directly.",
    ],
    benefits: [
      "Images stop opening as garbage text - what you see is the picture itself.",
      "File size and pixel dimensions are shown beside the name, so asset checks need no other tool.",
      "Previews are read-only, so there is nothing to accidentally save over.",
    ],
    betterThan:
      "Editors without this make you leave for the file manager or a browser to check an asset. ADCode previews images where your code is, in the same tab strip, with no setup and no plugins.",
  },

  /* ── Appearance ──────────────────────────────────────────────────────── */

  "appearance-theme": {
    steps: [
      "Open Settings and find Appearance.",
      "System is the default: light and dark follow your computer, accent colour included.",
      "Choose Light or Dark to override it; the change applies everywhere immediately.",
    ],
    benefits: [
      "The editor matches your room at night without you remembering to switch.",
      "One setting, zero plugins, correctly applied to every panel.",
    ],
    betterThan:
      "Theme ecosystems elsewhere mean choosing from ten thousand variants because the default is wrong. System-following as the default means most people never set anything, and the two overrides exist for those who want them.",
  },

  "appearance-density": {
    steps: [
      "Open Appearance settings and find Density.",
      "Comfortable gives generous spacing; Compact packs more onto the screen.",
      "The switch applies instantly, everywhere - no restart, no partial repaint.",
    ],
    benefits: [
      "Big monitors get air; small laptops get room to work.",
      "One switch covers the whole workbench instead of a dozen per-panel knobs.",
    ],
    betterThan:
      "Zoom-hacking the whole UI distorts text; density toggles the spacing itself. Comfortable and Compact are the only two answers that were ever actually needed.",
  },

  "appearance-looks": {
    steps: [
      "Open Settings (the gear, or Ctrl+,) and choose Appearance. Your looks is at the top.",
      "Set ADCode up the way you like: the theme, fonts, zoom, text size, the assistant's face and reply style - or ask the chat for new colours, such as \"make it feel like warm paper\".",
      "Press Save this look, type a name such as Late night and press Enter. Saving again under the same name updates that look.",
      "Try anything else. To go back, press Use on the look: every Appearance setting returns to how the look had it, and its own colours come back.",
      "To share a look, press its copy button and send the code (it starts ADLOOK1:). Whoever gets it presses Add a shared look, pastes it, presses Add and then Use.",
      "To start over, press Reset to original. ADCode asks first, then puts every Appearance setting back to its default and turns colours from mods off. Your mods stay installed and your saved looks stay in the list.",
      "From the command palette (Ctrl+Shift+P): Appearance: Save This Look and Appearance: Reset to Original.",
    ],
    benefits: [
      "Trying a new look costs nothing: the one you had is one press away.",
      "A whole look travels as one line of text - no theme files, no extensions to install.",
      "Reset to original undoes every appearance change at once, including colours the chat made, without uninstalling anything.",
      "Codes from other people are checked: they can change only appearance settings and colours, nothing else.",
    ],
    betterThan: "Most editors save a colour theme but not the rest - the font, the zoom, the density, how the assistant looks - so going back means redoing each by hand, and sharing means a theme extension. ADCode keeps the whole look under a name, brings any of them back in one press, shares it as a line of text, and resets everything to how it shipped with one confirmation.",
  },
  "appearance-fonts": {
    steps: [
      "Open Settings (the gear, or Ctrl+,) and choose Appearance.",
      "Interface font changes the type of menus, panels, settings and chat messages. Default is your computer's own interface font; Inter, Segoe UI, Roboto, Arial and Georgia are one click away.",
      "Code font changes what code is drawn in: the editor, the terminal and code in chat replies. Cascadia Code, JetBrains Mono, Fira Code, Consolas, Source Code Pro and Courier New are listed.",
      "For any other font installed on your computer, choose Custom and type its name in the box below - Custom interface font or Custom code font. Several names, separated by commas, are tried in order.",
      "It applies at once, in every window. Text size makes the text bigger or smaller, and Font ligatures (under Editing) joins symbols such as => when your code font has them.",
    ],
    benefits: [
      "Read code in the font you like best, with or without ligatures, in the editor and the terminal alike.",
      "A font that is not installed never leaves text blank: ADCode's own fonts stand behind every choice.",
      "One setting for the editor, the terminal and the chat, instead of three places to change.",
    ],
    betterThan:
      "Most editors set the code font in a JSON file and the terminal font in another, and leave the interface font fixed. Here both fonts are two rows in Settings, with the common choices listed and any installed font a name away - and nothing breaks if a font goes missing.",
  },
  "appearance-zoom": {
    steps: [
      "Press Ctrl+= (Cmd+= on a Mac) to make the whole window bigger, one step at a time.",
      "Press Ctrl+- to make it smaller. The status bar says the new size, from 80% to 200%.",
      "Press Ctrl+0 to go back to 100%.",
      "Prefer to pick a number? Settings > Appearance > Zoom lists every size. View > Appearance has the same three commands.",
    ],
    benefits: [
      "Menus, panels, buttons and text grow together, so nothing ends up cramped or cut off.",
      "Your size is saved, so the window opens the way you left it - unlike a browser zoom that forgets.",
      "No trip to your computer's display settings, which would change every other app too.",
    ],
    betterThan:
      "Most editors zoom with the same keys but forget the level on restart, or hide it in a settings file. ADCode keeps it as a setting you can see and pick, and the shortcuts and the Settings row always agree.",
  },

  "appearance-text-size": {
    steps: [
      "Press Ctrl+Shift+. (the > key) to make the text you read bigger - the same key Word uses.",
      "Press Ctrl+Shift+, (the < key) to make it smaller.",
      "Code in every editor, every terminal and the chat's messages change together; menus and panels stay the same size.",
      "Choose View > Appearance > Reset Text Size, or Default in Settings > Appearance > Text size, to go back.",
    ],
    benefits: [
      "Read code comfortably without giving up the room zooming the whole window costs.",
      "One setting for editor, terminal and chat, instead of three font-size numbers in three places.",
      "Five sizes from Small to Largest, kept for next time.",
    ],
    betterThan:
      "Elsewhere the editor, the terminal and the AI panel each have their own font-size setting, usually a number in a JSON file. ADCode treats reading size as one choice with two keys, and leaves Zoom for when you want everything bigger.",
  },

  "ai-chat-appearance": {
    steps: [
      "Open the chat and select Customise in its header (it is under ••• when the chat is docked). The command palette's AI: Customise Chat opens it too.",
      "Type a name for the assistant - it appears above its replies and while it is writing.",
      "Pick a face: one of eight shapes and ten colours. The preview updates as you choose.",
      "Choose a reply style. Document runs replies full width like a page, Bubbles puts each reply in a soft card, Compact fits more on screen.",
      "Leave Show who is replying on to see the face and name above replies, or turn it off for a plain transcript. Select Save.",
    ],
    benefits: [
      "When several agents are working, faces and names make it obvious who said what.",
      "A chat you spend hours in looks the way you like, from a dialog with a live preview rather than a settings file.",
      "Saved agents keep the looks you gave them on the Agents board, so every agent stays recognisable.",
    ],
    betterThan:
      "AI chat panels elsewhere answer as the same nameless box forever. ADCode lets the assistant be yours - name, face and layout - and gives every agent its own face, in the chat and on the board.",
  },

  "ai-usage": {
    steps: [
      "Run AI: Show Usage, or select Usage in the chat's header.",
      "At the top, choose a project and a provider - or leave both on All.",
      "Pick a range: Today, 7 days, 30 days or 90 days, and Cost or Tokens.",
      "Read In short first: a few plain sentences about where the money went, what caching saved and when you use AI most.",
      "On Overview, point at a provider's row to light up its colour in the chart, and move along the chart to read any day.",
      "Open Details for the split by type and a breakdown by model or by day.",
      "Open Your models for a card per model you used - cost, cost per request, cache share and speed. Select a card for its details.",
      "Open When and where for your busiest hours and most expensive chats; press a chat from this project to open it.",
      "Under Compare your models, pick another model you have used to see what the same work would have cost there.",
      "Choose Limits for the included AI allowance, paid credits and when they refill.",
    ],
    benefits: [
      "See spending per project, per provider and per chat, not just one total.",
      "Know what the prompt cache actually saved you, in money.",
      "Catch the long chat or agent run that got expensive, and when in the week you use AI most.",
      "Honest numbers: estimates are marked, a model with no list price says No price, and anything recorded before ADCode 2.6 says Not yet instead of a guess.",
      "Your history stays on this computer.",
    ],
    betterThan:
      "Provider dashboards show one provider at a time, a day late, and cannot tell one chat or project from another. ADCode counts every request as it happens, across every provider and coding CLI you use, splits it by project, model, day and chat, shows what caching saved and what another model would have cost, and says plainly what it does not know.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "ADCode 3 has its own Usage page and Limits view. See [Usage and limits in ADCode 3](/docs/adcode-3-usage-limits).",
        ],
      },
    ],
  },

  "ai-chat-usage": {
    steps: [
      "Open a chat. At the top left, before the chat's title, a small chip shows how full the context is and what this conversation has used so far, for example 34% · 182k · $0.41.",
      "Click the chip, or run AI: Show This Chat's Usage. A card opens under it.",
      "Read Context first: how much of the model's window the chat fills and when it compacts. Amber means it is getting close; red means the next request compacts.",
      "Tokens splits what the chat read and wrote into fresh input, input from the prompt cache, and output. Cost is at list price, with the cost of an average request.",
      "Cache shows the share of input the provider read from its cache and what that saved. Speed shows the average time to a whole answer and tokens per second.",
      "Models in this chat lists each model the conversation ran on and its share of the tokens.",
      "If a tip appears, act on it: compact now, stay on one model, or start a fresh chat for an unrelated task.",
      "At the bottom, Compact now, Full usage and limits, and Import chats from other apps are one click away. Escape or a click elsewhere closes the card.",
    ],
    benefits: [
      "See what the conversation in front of you costs while you are in it, not at the end of the month.",
      "Know when the context is about to fill and compact on your terms.",
      "Spot the model switch that threw the cache away, or the history so long every request re-reads it.",
      "Speed per chat: how long answers take and how fast the model writes.",
      "The same numbers as the Usage page, recorded on your computer.",
    ],
    betterThan:
      "Most coding tools show one running token count, or a usage page you have to leave the chat to read. ADCode keeps this chat's context, tokens, cost, cache savings, speed and models one click away at the top of the conversation, and turns them into concrete advice when the numbers call for it. It counts every provider and coding CLI the same way, so a chat that moved from Claude to DeepSeek still adds up.",
  },

  "ai-prompt-caching": {
    steps: [
      "Nothing to turn on: every chat and agent step asks for caching by itself.",
      "Work as usual. Each step re-sends the instructions, the tool list and the conversation so far; the provider recognises the part it has already seen.",
      "With Claude, ADCode marks the tool list, the instructions and the conversation for Anthropic's prompt cache. OpenAI, DeepSeek, Gemini and other compatible providers cache a repeated beginning on their own, and ADCode sends each step's history in exactly the same order and bytes so it matches.",
      "Run AI: Show Prompt Cache Savings, or open AI usage. Under Tokens, cached says how much input came from the cache; a note gives the share, and hovering a model shows its own.",
      "Keep a long task in one chat while you work on it. A cache lasts a few minutes, so a chat picked up much later starts a fresh one, and a new chat starts its own.",
    ],
    benefits: [
      "Long agent runs stop paying full price for their beginning on every step: Anthropic bills cached input at a tenth, OpenAI at a half or less.",
      "Replies to long conversations start sooner, because the provider does not re-read what it has cached.",
      "The usage page shows the cached share per model, so you can see the saving instead of trusting it.",
      "Moving the cursor or starting a dev server mid-task changes only the part after the instructions, so the tools and instructions stay cached even then.",
      "One-off requests such as inline completions are left uncached, because writing a cache costs a little more than plain input and nothing would read it back.",
    ],
    betterThan:
      "Many editors that let you bring your own key send every agent step as a brand-new prompt, so a thirty-step task pays for its opening context thirty times. ADCode places the cache markers where the next step will look for them and keeps the history byte-stable, then shows you the cached tokens on the usage page. Free AI credits still count every input token for now.",
  },

  "ai-design-taste": {
    steps: [
      "Nothing to set up - it is on by default.",
      "Ask the assistant or an agent for a page, a screen, a component or a game's look.",
      "Watch its steps: Reading the design guide means it has loaded the bundled taste-skill guide before writing any styles.",
      "It keeps your project's own stack and design system - a plain HTML, CSS and JavaScript project stays plain.",
      "To turn it off, open Settings > AI > Design taste skill.",
    ],
    benefits: [
      "Pages that do not look like every other AI-made page: no default purple gradient, centred hero and three identical cards.",
      "Complete work: the guide also tells the model to finish every file instead of leaving placeholders.",
      "No extra cost on other questions - the guide is read only when the work is a user interface.",
    ],
    betterThan:
      "Elsewhere you install a design skill per project and hope the model finds it. ADCode ships a reviewed copy of taste-skill (MIT) inside the app, points every assistant and agent at it for interface work, and keeps your stack in charge.",
  },

  /* ── Account ─────────────────────────────────────────────────────────── */

  "account-earnings": {
    steps: [
      "Open Earnings from the Earnings row in the Vibe sidebar, or run Earnings from the command palette.",
      "Read your available balance at the top: dollars and cents large, the fractions of a cent a single sponsored card pays small beside them. The chip beside it says whether ads are earning right now.",
      "Use the two buttons under it: Convert to AI credits spends the balance on paid models at once; Withdraw on the website opens the payout page.",
      "Read the list under them: lifetime earned, your pay per card, when the next card can appear while ads are on, receipts still waiting to sync, and the account ID (click it to copy). If ads are off, the button at the bottom says Turn on ads.",
      "On the web dashboard (or Your account in the web app), read today, the last 7 days and the last 30 days under the balance, and the bar that shows how far you are from the withdrawal minimum.",
      "Look at Earnings, day by day for what sponsored cards paid each day; choose All earnings to add invite earnings and other credits to the chart.",
      "Open the Ledger: each day's sponsored cards are folded into one line with their exact total. Open a line to see every card. Withdrawals, conversions, invites and corrections each keep a line of their own.",
    ],
    benefits: [
      "The number is checkable arithmetic, not a claimed total: the balance is the ledger's rows added up, and rows cannot be edited or deleted - a correction is a new row that points at the one it corrects.",
      "You see at a glance how far you are from a withdrawal, measured against the minimum the server actually applies.",
      "A month of fraction-of-a-cent cards reads as a chart and thirty lines, not thousands of identical rows - and every row is still one click away.",
      "When an account has more entries than the page loads at once, totals that reach further back carry a + to say they are at least that much, instead of quietly showing less.",
      "Every paid card is checked on ADCode's server first - served to you through ADCode, not claimed by a script, a hosting network or a crowd of accounts on one connection - so fake traffic cannot dilute what honest viewers earn.",
    ],
    betterThan:
      "A balance figure on any platform is only as trustworthy as the promise not to change it. An append-only ledger removes the need for trust entirely - the balance is the rows.",
  },

  "account-delete": {
    steps: [
      "In the desktop app, open the account button (the foot of the Vibe rail, or the Code window's title bar) and choose Delete account…, or run Account: Delete Account… from the command palette. On the website, open your account page and scroll to Delete account; in the web version, open Your account and choose the Delete account tab.",
      "Read You would lose. It names, in dollars, every unpaid earning, AI credit, purchased token, plan and advertiser balance on the account - and says when there is nothing with money on it.",
      "If you have earnings, use Withdraw earnings to cash them out (wait until the payout is paid, then come back) or Turn into AI credits to spend them. Both are lost with the account otherwise.",
      "Read Deleted and Kept. Press Continue - or, if the screen says a withdrawal is on its way or the account is an administrator, deal with that first.",
      "Type DELETE in the box and press Delete my account.",
      "If you signed in more than five minutes ago, confirm it's you: sign in again with Google, GitHub or your password. It has to be the same account; a different one is refused and nothing changes.",
      "When it says Your account is deleted, choose whether to clear ADCode's data on this computer (settings, chat history, caches, saved keys; the app restarts fresh) or in this browser. Your project folders are never touched.",
    ],
    benefits: [
      "No email to support and no waiting: it happens while you watch, and it says exactly what goes before it does.",
      "Money is never lost by surprise. Every balance is listed in dollars first, with a way to withdraw or convert it, and deletion is refused while a withdrawal is still travelling to you.",
      "No further charges: a plan is stopped from renewing at the payment provider before anything else is deleted. If that step fails, nothing is deleted.",
      "Your team is not left stranded: a shared project with other members passes to the member who joined first instead of vanishing.",
      "What has to be kept is kept honestly: payment and earnings records stay for bookkeeping law and refund disputes, with no name, email or bank details on them.",
    ],
    betterThan:
      "Many tools hide deletion behind a support form and keep everything \"just in case\". ADCode lists what you would lose, deletes in one step you can retry safely, and keeps only the money records the law needs - with nothing that names you.",
  },

  "ads-convert-earnings": {
    steps: [
      "Open Earnings: the Earnings row in the Vibe sidebar, or run Earnings: Convert to AI Credits from the command palette (Ctrl+Shift+P).",
      "Choose Convert to AI credits under your balance. The card shows the earnings you can convert, your AI credits now, and the rate - $1.00 of earnings becomes $1.00 of credits.",
      "Type an amount in dollars, or press All to fill in everything you can convert right now.",
      "Read the line under the box: it says exactly how many credits you will get and how much comes off your withdrawable earnings.",
      "Press the Convert button. A pop-up shows your earnings and your AI credits before and after the conversion. Press Convert in the pop-up to confirm, or Back to change the amount - nothing moves until you confirm.",
      "Watch the coins land in AI credits, and both figures count to their new values. Press Done. The earnings card, the status bar, and the paid-credit meter in the chat and AI usage all show the new balances. Pick a paid model and the credits pay for it straight away.",
      "If the connection drops, the pop-up says nothing was converted and offers Try again. It repeats the same request, so it can never convert twice.",
      "If the card says your earnings are being reviewed, the account matched an ad-farming pattern (a throwaway inbox, one mailbox behind several accounts, a custom domain several accounts share). Nothing is lost: once an administrator clears it, usually within a day, you can convert again.",
    ],
    benefits: [
      "Works from $0.50 - you do not have to reach the $50 payout minimum before your earnings are useful.",
      "While a free model promotion runs, new verified accounts get free usage of a paid model (such as $0.15 of DeepSeek for the first 300 accounts), claimed on first use or with Claim free usage on the AI credits page. It is spent first and only on that model, so you can keep working while your earnings build up to the conversion minimum.",
      "No fee, no card, no checkout: one dollar of earnings is one dollar of credits, and the credits never expire.",
      "The server sets the rate, checks your balance and moves the money in one step, so it is never counted twice; a double click or a retry after a dropped connection converts once.",
      "Every conversion is on the record: Converted to AI credits in your earnings ledger, From ad earnings in your credit activity.",
    ],
    betterThan:
      "Elsewhere, getting value out of ad or referral earnings means waiting for a payout threshold, handing over bank details, losing a cut to transfer fees, and then paying again with a card to buy credits. Here the money you earned while coding pays for the AI you code with, in one click, at face value. It is honest about the trade-off: a conversion cannot be undone, it is limited to $1,000 at a time and $1,000 a day, and it needs a confirmed email - the same bar as a withdrawal. If you would rather have the cash, Withdraw on the website is right next to it.",
  },

  "ads-withdraw-earnings": {
    steps: [
      "Open Earnings and press Withdraw on the website, or run Earnings: Withdraw on the Website from the command palette.",
      "Your browser opens adcode.bluethenics.com/dashboard at Payouts. Sign in with the same account you use in the editor.",
      "Check the list of requirements: at least $50 available, a confirmed email, an account at least 7 days old, confirming you are 18 or older, payout details on file, and no other request in progress. Each one says what is missing.",
      "Add your payout details once, enter the amount, and send the request. It stays on the page with its status until it is paid.",
      "If the list shows Earnings review finished, your account is held for an ad-farming review. Nothing is taken away; once it is cleared, usually within a day, the line goes and you can withdraw.",
    ],
    benefits: [
      "One click from the balance in the editor to the page that pays it out.",
      "Bank details are entered on the website and stored encrypted, never in the editor.",
      "Every requirement is shown at once with what is missing, so you never find them one at a time.",
    ],
    betterThan:
      "Many apps that pay you hide the payout behind support tickets or a settings maze. The editor shows your balance and puts the door to the payout next to it; the website lists every rule up front. Below the $50 minimum, converting to AI credits is the way to use what you earned.",
  },

  "ads-pay-per-card": {
    steps: [
      "Open Earnings: the Earnings row in the Vibe sidebar, or Earnings: Pay per Card Where I Am in the command palette. On the website and in the web version, open your dashboard.",
      "Read the Pay per card line: what one sponsored card pays you now, in the country you are in, and how many cards a day pay - for example \"$0.0045 a card in United Kingdom, up to 300 a day\".",
      "Keep working as usual. Each card you are shown pays that rate once ADCode's server counts it as seen, and the balance above the line rises with it.",
      "If you travel or your connection moves to another country, the rate follows within a few minutes. Cards already paid keep what they paid.",
      "When no advertiser or partner card is due, ADCode may fill the slot with one of its own cards. It looks and counts like any sponsored card, pays a smaller fixed amount per view, and pays nothing for a click.",
    ],
    benefits: [
      "You see the rate you are actually paid, not an average written for everyone.",
      "Countries where advertisers pay more pay you more per card.",
      "The country comes from where your connection reaches ADCode's server. The app never reports a location, and you never fill one in.",
      "The daily limit is shown next to the rate, so you know when a day's cards are done paying.",
    ],
    betterThan:
      "Most ad-funded apps either pay nothing or quote one flat figure that hides what you really get where you live. ADCode shows your own rate, in your own Earnings, before you earn a cent of it.",
  },

  "account-invite": {
    steps: [
      "Open Invite & earn - from the Earnings card in the title bar, or by typing \"invite\" in the command palette.",
      "Copy your link, or use Post on X, Post on Threads or Email it to send it with a ready-made line.",
      "Your friend opens the link and downloads ADCode. The page copies your invite as the download starts, and ADCode picks it up by itself the first time it opens.",
      "From then on, for 365 days, you get 10% of what ADCode earns from the ads they see. It lands in your balance the day after.",
      "Know a company that sells to developers? Send them your link too: you get 5% of what they spend on ads.",
      "Someone sent you a code instead? Paste it into the box under Got an invite code? in your first 14 days.",
      "Built something you are proud of? With the project open, press Add \"Built with ADCode\" to this project's README - the line links to your invite.",
    ],
    benefits: [
      "It costs the person you invite nothing. Your share comes out of ADCode's half, and they keep every cent of theirs.",
      "It keeps paying for a year while they use ADCode, instead of once at sign-up.",
      "The panel shows who joined with your link and who is actually using it, before it shows money - so you can see it working while the amounts are still small.",
      "You decide whether your invite page shows your first name.",
    ],
    betterThan:
      "Most referral programmes pay a one-off credit you can only spend in the product, and only after someone pays. Here the reward is the same money your ad earnings are - withdrawable - and it follows what the people you invite actually do, so it keeps paying while they keep coding.",
  },

  "account-sign-in": {
    steps: [
      "Click the account button in the title bar.",
      "Sign in with Google, GitHub, or an email address.",
      "Anything you earned anonymously comes with you - nothing is forfeit for joining late.",
    ],
    benefits: [
      "Your balance stops living on one machine and follows you instead.",
      "No account is required to start; the anonymous-begin choice is real.",
    ],
    betterThan:
      "Account-first products gate every feature on a sign-up form. ADCode earns immediately and anonymously, and signs in later purely to make your earnings portable - in that order.",
  },
  "account-banned": {
    steps: [
      "If an account is banned, the desktop app and the web version show a full-window screen titled This account has been banned, and the website shows the same message on your dashboard, AI credits and advertiser portal pages.",
      "Read the message: it lists what a banned account cannot do - use AI, claim a free model promotion, earn from sponsored cards, convert or withdraw earnings, or open its account pages.",
      "To appeal, press Email support. Your mail app opens a message to adcode.support@gmail.com with your account ID already filled in. Say what happened and send it from the email address on the account.",
      "Support replies by email with the reason, and lifts the ban if it was a mistake.",
      "Once the ban is lifted, the screen disappears by itself within a minute, or at once when you press Check again. Everything comes back as it was.",
      "A suspension is a ban with an end date. The server's refusal says when it ends, in UTC, and at that moment the account works again by itself - nobody has to lift it.",
      "If your email domain is blocked (accounts were made on it in bulk), every account on it is refused, including new ones. Public mailbox providers such as Gmail, Outlook and Proton are never blocked, so signing in with one of those works.",
      "Administrators: open Admin > People > Abuse and bans on the website. Flagged accounts are grouped by email domain and by network connection, each with the reason and the counts behind it.",
      "Choose a length at the top - 1 hour, 1 day, 3 days, 7 days, 30 days or until lifted - and a reason. Press Suspend on an account, Suspend on a connection's accounts, or Block domain on a domain. Lift and Unblock undo them, and every action is in the audit log at the bottom.",
      "Automatic suspensions are off until you turn them on in the same page. Set the thresholds first; the scan runs every ten minutes, and Scan now runs it at once.",
    ],
    benefits: [
      "You are told plainly that the account is banned, instead of AI, ads and payouts each failing with an unrelated error or a sign-in prompt that never works.",
      "Nothing is deleted while a ban is reviewed: projects on your computer are untouched, and your balance, credits and chats are kept.",
      "The appeal already carries your account ID, so support can find your account without asking you for it again.",
      "A suspension ends on its own at the date it gives, so a mistake costs hours or days, not a support thread.",
      "Free AI and promotions stay funded for real people: one person making dozens of accounts on their own domain is stopped in one step, on the server, whichever app they use.",
      "Flags keep only an email domain and a keyed hash of the network connection, never an address, and a deleted account's flags are erased with it.",
    ],
    betterThan:
      "Many services suspend an account silently: features stop working, the app asks you to sign in again and again, and you have to guess why. ADCode refuses a banned or suspended account the same way on every server and says so on every screen, with the end date, one address to write to and a promise in the terms that you will be told the reason. And instead of a moderator banning farmed accounts one by one, a whole domain or connection is handled at once, with an audit log of who did what.",
  },


  /* ── Files and gestures ──────────────────────────────────────────────── */

  "gestures-multi-select": {
    steps: [
      "Right-click any file for the full menu - rename, move, copy, delete.",
      "Drag to move; hold Ctrl while dragging to copy instead.",
      "Press F2 to rename with the keyboard.",
      "Deletes go to the recycle bin, so mistakes are recoverable.",
      "For two files at once: Split editor right from a tab header, drag the divider to taste, Merge editor panels when done.",
    ],
    benefits: [
      "Ordinary file chores stop meaning a trip to a file manager.",
      "Recycle-bin deletes and panel merge keep mistakes cheap.",
    ],
    betterThan:
      "The file handler that only opens files forces the ordinary work of file management onto external tools. In-place gestures - drag, F2, recycle-bin - are how a file list should have always worked.",
  },

  /* ── Ads and earnings ────────────────────────────────────────────────── */

  "ads-enabled": {
    steps: [
      "Open Settings > Sponsored messages.",
      "Leave it on to earn; each verified card credits your ledger.",
      "Or switch it off - ads stop, and nothing else about the editor changes.",
      "Set Frequency to control how often cards may appear when enabled.",
    ],
    benefits: [
      "Half of every advertiser payment lands in your ledger, shown to six decimals.",
      "Cards never interrupt typing, debugging, running commands, or an unfocused window.",
      "Off means off - no nag screens, no locked features, no countdown to a paywall.",
    ],
    betterThan:
      "Ad-supported software usually means the user is the product and the terms are one-sided. Here the schedule is enforced on your machine, the server can only tighten limits - never loosen them - and turning the whole thing off costs you nothing but the earnings.",
  },

  "ads-frequency": {
    steps: [
      "Open Settings > Frequency.",
      "Standard is the default: at most one every 10 minutes and 24 a day.",
      "Light is one every 30 minutes and 8 a day; Max is one every 5 minutes and 60 a day.",
      "Off stops every sponsored card, including the one above the message box and on a linked phone.",
    ],
    benefits: [
      "The cadence is counted on your machine, not promised from a server.",
      "Limits can be made stricter than your setting at any time - never looser.",
      "You trade interruption for earnings consciously, at a rate you chose.",
    ],
    betterThan:
      "Frequency capping in ordinary ad software protects the advertiser's spend, not your attention. These caps protect you, they are enforced locally where you can verify them, and no server response can widen them.",
  },

  "ads-placements": {
    steps: [
      "Keep Sponsored messages on and pick a Frequency in Settings > Ads (or run Ads: Where Sponsored Cards Appear from the command palette). Nothing else needs setting up.",
      "Start a new chat with + New or New Conversation. If a card is due, it appears under the welcome on the empty chat, at the width of the message box.",
      "Open the Running now box at the top right. A due card sits inside it, above its buttons, while you check on your agents.",
      "Pick a chat in the Vibe sidebar. A due card shows as one line at the foot of the list - logo, advertiser and headline - with a close button.",
      "Run a long command in the terminal. When a command you typed has printed for 20 seconds or more and then gone quiet, a due card appears in the corner.",
      "Dismiss a card with its close button, or open it with Visit site. Set Frequency to Off to stop cards everywhere.",
    ],
    benefits: [
      "Cards arrive at pauses you made, not in the middle of typing.",
      "No extra cards: the same Frequency, daily cap, minimum gap and calm start apply as in the corner.",
      "Each place waits at least 10 minutes between cards (30 in the terminal), and only something you did with your own mouse or keyboard counts.",
      "The card is counted and paid exactly as before - half of what it earns is yours.",
      "If a place turns out to be in the way, ADCode can switch it off for everyone without an app update; its cards go back to the corner.",
    ],
    betterThan:
      "Ad-supported tools usually add ad slots to earn more, so more places means more ads. Here a place only changes where a card that was already due appears; how often is still the Frequency you chose, counted on your computer, and Off still means off.",
  },

  /* ── Updates ─────────────────────────────────────────────────────────── */

  "updates-auto": {
    steps: [
      "Leave it on, which is the default. New versions download in the background while you work.",
      "When a new version is available, a quiet card offers Update now or Later. Update now finishes the download and installs it when ready.",
      "Watch the status bar: it shows Updating with a percentage, then Restart to update when the new version is ready.",
      "Once downloaded, choose Restart now on Windows, or Close and update on Linux. ADCode protects unsaved work in every window first. On Windows it closes, shows installation progress, and opens the updated app automatically without another setup wizard. Linux finishes installing as ADCode closes.",
      "Microsoft Store installations show Update in Microsoft Store. Portable installations show Download update and open the official ADCode download page; replace your portable copy yourself.",
      "Or keep working - the update installs the next time you close ADCode.",
      "Help → Check for Updates asks straight away; turn the setting off to update by hand.",
    ],
    benefits: [
      "You always know when a new version is waiting, without a dialog in your way.",
      "An update never costs you an unsaved buffer: it is kept as a recovery draft and offered back after the restart - and with crash recovery off, ADCode asks you to save first.",
      "If an update fails, the reason is in the log Help → Report a Problem sends.",
      "Whichever way you installed ADCode, only one thing is ever updating it.",
    ],
    betterThan:
      "ADCode announces a new version with an action you can use immediately, keeps download progress in the status bar, and offers a separate ready notice if you chose Later. The Microsoft Store and Linux package managers retain control of their installations; portable copies link to the official download page.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "Windows Setup 3.1 and Linux installations check for updates automatically by default. The Microsoft Store handles its own updates. Replace the portable file manually. See [Updates in ADCode 3](/docs/adcode-3-updates).",
          "Windows Setup 3.0 shipped without an update feed. Download 3.1 once from the [download page](/versions) and install it over 3.0.",
        ],
      },
    ],
  },

  "updates-whats-new": {
    steps: [
      "On by default - occasionally, a small card tells you what your latest update changed.",
      "It appears at most once per version, and only when you are idle - never mid-typing, mid-command, or mid-debug.",
      "Minor fixes install silently; only releases worth reading announce themselves.",
      "Dismiss it and that version never asks again. Help - What's New holds every past note.",
      "A security fix is allowed to be less patient - it will not wait for a quiet moment, but it still respects a fully-switched-off setting.",
    ],
    benefits: [
      "Features actually ship to you, rather than hiding in an update you never noticed.",
      "Never-on-first-install keeps the new-user experience clean.",
    ],
    betterThan:
      "The default industry behaviour is a modal on every upgrade. Four rules - once per version, idle-only, worth-reading-only, never-first-launch - keep this as the rare, useful kind of announcement.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "ADCode 3 shows a What's new card for releases the team announces, with a link to the release notes. See [Notices, What's new and reports](/docs/adcode-3-notices-and-reports).",
        ],
      },
    ],
  },

  /* ── Understanding a project ─────────────────────────────────────────── */

  "structure-css-links": {
    steps: [
      "Open the project map from the Structure area.",
      "Click a style rule to see the elements it styles; click an element to see the rules that style it.",
      "Works in HTML, JSX className, and Vue, Angular, and Handlebars templates.",
      "Optional detectors - rules that style nothing, classes nothing defines - are switchable per project.",
    ],
    benefits: [
      "The two-way trace replaces project-wide text search with ground truth.",
      "Style questions about markup and markup questions about styles are the same tool.",
    ],
    betterThan:
      "The class link is the least traceable thing in any codebase, and every file-type-specific CSS tool solves only its own dialect. Cross-template, two-way linking in one popup is the shape of the actual problem.",
  },

  "structure-popup": {
    steps: [
      "Open Structure from the activity bar, or its keyboard shortcut.",
      "Use the This file tab for the current file's functions, classes, and sections as a tree.",
      "Use the This project tab to navigate the whole codebase the same way.",
      "With a function selected, see what it calls and what calls it.",
      "Click any row to jump straight there.",
    ],
    benefits: [
      "A file list says what exists; Structure says what it IS and how it connects.",
      "Stylesheets get the same treatment: rules to elements, elements to rules.",
      "Orientation in an unfamiliar codebase takes minutes instead of an afternoon.",
    ],
    betterThan:
      "Call hierarchies and CSS cross-referencing are premium-IDE territory, usually requiring language plugins per framework. ADCode links styles to markup across HTML, JSX, Vue, Angular, and Handlebars templates out of the box, in one popup.",
  },

  /* ── Plugins and Artifacts ─────────────────────────────────────────── */

  "community-plugins": {
    steps: [
      "Choose Plugins in the Vibe sidebar. In the Code window, open the command palette (Ctrl+Shift+P) and run Plugins: Browse.",
      "Discover shows every plugin from every source in one list: the eight made by ADCode (they install in one click, without an account), the community directory, and any Claude Code marketplace you added.",
      "Narrow it down: type in the search box, pick a category, choose a source, or show only Installed, Not installed or Updates. Sort the community's plugins by Trending, New or Most used.",
      "Click a plugin's name to open its page: what the author says it is for, screenshots, the README, its homepage, source code and licence, and the version installed next to the one available.",
      "Read \"What this plugin will be able to do\". Lines marked Needs your OK are code that would run on your computer - hooks and MCP servers - and stay off after installing.",
      "Read \"What it adds\": every skill, chat command, agent, hook, MCP server, AI action, macro and add-on, each with its own explanation.",
      "Press Install. Skills, chat commands, agents and actions work straight away; add-ons appear where they belong and a theme recolours the app.",
      "If the plugin has hooks or MCP servers, press Review and allow on its page. ADCode lists every command exactly as it will run; allow only plugins you trust. For servers, then press Add its servers in Tools to connect them.",
      "Use the buttons on the page, or the Installed tab, to turn a plugin off, stop its hooks and servers, update it or uninstall it. Settings changes a plugin's own options; Versions installs any published version and can keep it there.",
    ],
    benefits: [
      "Installing never runs anything. Hooks and MCP servers wait for your OK, and an update that changes any of their commands asks again.",
      "You see exactly what a plugin can do before you install it, in plain sentences, with the author's reason for each part that runs code.",
      "Turning a plugin off or uninstalling it puts back every setting it changed, unless you changed that setting yourself since.",
      "A plugin cannot change your model, API keys, ads, updates or the setting that asks before tools run, and its agents run on your chat's model.",
      "You are told when a plugin you installed gets a new version, from the directory or from its marketplace.",
    ],
    betterThan:
      "Extension marketplaces usually install code that runs with your full permissions the moment you click Install, and the listing tells you little about what it does. An ADCode plugin's page lists every command, skill, agent, hook and server it brings, says which parts run code, and keeps those off until you have read them and said yes. Most of a plugin is words - prompts, skills, colours and settings - and add-ons run sealed with no internet, no files and no account access.",
    sections: [
      {
        title: "For plugin authors: what a manifest can say",
        intro: "A plugin is one file, `adcode-plugin.json`. Write it in the Studio (Plugins › Studio), or by hand. Every field below shows on the plugin's page; only id, name, version, description, category and one contribution are required.",
        items: [
          "`id`, `name`, `version` (x.y.z), `description` (one sentence, up to 300 characters), `icon`, `category` - the basics every card shows.",
          "`longDescription` - a few paragraphs of Markdown shown as About, above the README: who it is for and what changes once it is installed.",
          "`readme` - Markdown, up to 20,000 characters. Rendered safely: nothing in it can become HTML or run.",
          "`author` - a name, or `{ \"name\", \"email\", \"url\" }`. `homepage` and `repository` - https links shown as Homepage and Source code. `license` - an SPDX id such as `MIT`.",
          "`tags` (up to 6, lowercase-with-hyphens), `keywords` (up to 12 short phrases for search) and `categories` (more categories beside `category`).",
          "`screenshots` - up to 6, each an https image link or a `data:image/png;base64,…` image, as a string or `{ \"url\", \"caption\" }`.",
          "`permissions` - why the plugin needs each thing it can do, in your words: `{ \"run-commands\": \"Formats files after the assistant edits them\" }`. The permissions themselves come from what the plugin contains: run-commands (hooks), start-programs (local MCP servers), network (remote MCP servers), guide-assistant, run-app-commands, see-data, change-settings and change-look. A reason for something the plugin does not do is refused.",
          "`contributes.skills` - `{ name, description, body }`; the assistant reads the body when a task matches the description.",
          "`contributes.slashCommands` - `{ id, hint, prompt, kind }`. Words typed after the command go after the prompt, or where it says `$ARGUMENTS` (`$1`, `$2` for single words). Set `overrides: true` to replace a built-in command such as /review.",
          "`contributes.agents` - `{ name, description, prompt, tools }`: helpers the assistant can hand work to. They run on the chat's model and under the person's tool rules.",
          "`contributes.hooks` - `{ event, matcher, command, timeout, description }`, with event one of preToolUse, postToolUse, sessionStart, userPromptSubmit or stop (Claude Code's PascalCase works too). Off until the person allows them.",
          "`contributes.mcpServers` - `{ name, description, command, args, env }` for a local server or `{ name, description, url, transport }` for a remote one (https only). Off until allowed, then added on the Tools page.",
          "`contributes.actions`, `macros`, `addons`, `theme` and `settings` - AI actions for the command palette, runs of ADCode commands, sealed panels, a colour theme and a settings preset. Each action, macro, add-on, hook and server takes an optional `description` that the page shows.",
          "Already have a Claude Code plugin? ADCode reads `.claude-plugin/plugin.json`, `skills/*/SKILL.md`, `commands/*.md`, `agents/*.md`, `hooks/hooks.json` and `.mcp.json` as they are, and a `.claude-plugin/marketplace.json` catalogue. Publish your repository and people add it with owner/repo.",
        ],
      },
    ],
  },

  "community-claude-plugins": {
    steps: [
      "Open Plugins › Discover and scroll to Claude Code marketplaces, or run Plugins: Claude Code Marketplaces from the command palette.",
      "Type a marketplace the way Claude Code's /plugin marketplace add takes it: owner/repo (for example anthropics/claude-code), owner/repo@branch, a github.com link, an https link to a marketplace.json, or a folder on this computer. Press Add marketplace. Only its catalogue is read; nothing is installed.",
      "Its plugins join the list with a Claude Code chip. Pick the marketplace in the source menu to see only its plugins.",
      "Open a plugin. ADCode downloads it from GitHub, or reads it from the folder, and shows its page: its skills, commands, agents, hooks and MCP servers, each with its description, and anything ADCode cannot carry over under From Claude Code.",
      "Press Install. Skills, commands and agents work at once: type / for its commands, and words after a command fill its $ARGUMENTS.",
      "If it has hooks or MCP servers, press Review and allow, read each command, and allow only what you trust. Then press Add its servers in Tools to connect its servers and give them any keys.",
      "Have a plugin on disk? Press Install from a folder… and choose the folder that holds .claude-plugin/plugin.json.",
      "On the Installed tab, Check for updates reads each marketplace again and offers newer versions.",
    ],
    benefits: [
      "Your team's Claude Code plugins work in ADCode without rewriting a line.",
      "Hooks and servers never run on install. You approve the exact commands, and any change to them asks again.",
      "A plugin's agents run on your chosen model, so a plugin cannot send your work, or the bill, somewhere else.",
      "Removing a marketplace keeps the plugins you installed from it.",
    ],
    betterThan:
      "Elsewhere a plugin's hooks start running as soon as it is installed, and the only way to see what they do is to read its files. ADCode reads the same plugin, shows every hook and server command on one page before any of it runs, and asks for your OK - again whenever an update changes them.",
  },

  "privacy-usage-stats": {
    steps: [
      "Help improve ADCode is on by default. To check it, open Settings and choose Privacy, or search All Features for \"Help improve ADCode\".",
      "Read what it sends: daily feature counts (which commands, pages and add-ons you used), and retention signals - fixed event names such as first launch, first AI answer that worked, a failed AI request with an error word like auth, a limit screen, a crash, and how each session ended.",
      "Switch it off to stop both at once. Anything counted and not yet sent is deleted from your computer.",
      "Switch it back on at any time; counting starts again from that moment.",
    ],
    benefits: [
      "Only fixed names, fixed codes, counts and timings are sent. Every name and code comes from a list built into the app, and the server refuses anything else - so code, prompts, AI replies, file names, paths, error messages and chat text cannot travel this way.",
      "Feature counts carry no account. Retention signals carry your ADCode account id, because \"who stopped coming back, and what went wrong just before\" needs one; raw signals are deleted after 90 days.",
      "What you report is what gets fixed: the team ranks problems by how many people hit them before they left.",
    ],
    betterThan:
      "Many editors send detailed telemetry by default, including error text that can contain file paths, and bury the switch. ADCode sends only words from a fixed list, documents every one of them here and in the privacy policy, and puts one switch that stops everything in its own Privacy section.",
    sections: [
      {
        title: "In ADCode 3",
        items: [
          "In ADCode 3 the switch is in Settings, then ADCode account, then Help improve ADCode. See [Notices, What's new and reports](/docs/adcode-3-notices-and-reports) and the [privacy policy](/privacy#usage-statistics).",
        ],
      },
    ],
  },

  "community-addons": {
    steps: [
      "Open Plugins › Discover and choose Add-ons.",
      "Install Usage meter or Quick prompts for the chat, Git at a glance for the sidebar, or Focus timer, Problems at a glance or Earnings ticker for the status bar.",
      "Read what each add-on can see before installing - for example, the Usage meter sees only your AI usage and the model.",
      "Use it where it appears. Quick prompts puts a request in the message box; you still press Send.",
      "To make your own, open the Studio, choose Add… › Add-on, and write HTML with an inline script that calls adcode.on(\"data\", …).",
      "Switch the plugin off on the Installed tab to remove its add-on.",
    ],
    benefits: [
      "The numbers you check all day - usage, branch, errors, time spent - sit where you already look.",
      "Each add-on runs in a sealed frame with no internet, no storage and no way into the app.",
      "An add-on sees only the data it asked for at install, and runs only the commands it declared.",
    ],
    betterThan:
      "Editors that allow custom panels usually let them run with the editor's own permissions, network included. ADCode add-ons are served with a policy that blocks the network outright and framed so they cannot touch the page around them - what they show is all they can do.",
  },

  "community-studio": {
    steps: [
      "Open Plugins › Studio. A starter plugin is already in the editor.",
      "To let the assistant write it, describe your plugin and press Build with AI. When it finishes, press Load adcode-plugin.json.",
      "To write it yourself, use Add… to insert an add-on, AI action, slash command, skill, macro, theme or setting preset. The panel on the right lists anything to fix.",
      "To change a built-in feature, choose Customize a built-in feature…, or press Customize on any card in All Features.",
      "Press Try it here to install it on this computer only and check it works.",
      "Press Publish…, add release notes, and publish. Publish again with a higher version to update everyone who installed it.",
    ],
    benefits: [
      "Any built-in chat command can be rewritten: a stricter /review, a /commit in your team's format.",
      "Every plugin made by ADCode opens in the Studio as a working example.",
      "The assistant can build a working plugin, add-on included, from one sentence.",
    ],
    betterThan:
      "Writing an editor extension normally means learning an API, a build step and a packaging tool. An ADCode plugin is one JSON file that is checked as you type, can be written for you by the assistant, and can start as an exact copy of the feature you want to change.",
  },

  "community-artifacts": {
    steps: [
      "Press Team on the Vibe window's left rail, then Artifacts at the top of Team's sidebar (or run Artifacts: Browse Shared Projects from the command palette). The Start tab asks what you want to do, with three choices: Work together on this project, Join a friend, and Find a project to copy.",
      "To build with friends, open your project folder and press Start working together. The first time, a short dialog shows what will be shared and starts it as Private. Read anything flagged at the top - a file that looks like it holds a key is listed with Leave these files out - then press Share and start.",
      "ADCode opens a team room, starts live editing and shows your invite code. Press Copy code and send it to your friends, or Copy a ready-made message for one that also explains how to install ADCode.",
      "Your friends open Artifacts, paste what you sent into the box under Join a friend and press Join. The code alone, the code without its adartifact: start, or your whole message all work. The first time, ADCode downloads the project to Documents › ADCode Projects, opens it and joins, then says You joined ... Your changes sync live.",
      "Open Team room on This project (or from the result on Start). Right now at the top shows who is here, the invite code with Copy code, the plan's next step - press I will do it to take it - and a box to talk to everyone.",
      "Under Right now: the owner's Start live editing or Stop live editing, a guest's Join live editing, and the live editors list with each person's file and line. Go to opens that exact place; the host switches anyone between Can edit and View only.",
      "Use The plan for the one list of steps everyone - and everyone's AI - works from, and People and their AI to see each person's AI and the four join checks: your role, a free seat, push access and an available AI. Watch only follows along read-only; Join as editor switches back.",
      "Unfold More team tools for the rest, each with a one-line explanation: Session (branch and task), Coordination (overlap warnings and file locks), Approvals (ask before a push, command, network use or takeover - the first answer wins), Handoffs (pass your work with its plan and notes), Shared Brain (notes pinned to files), Comments (which can become a plan step or a prompt to your AI) and Activity.",
      "Edit normally. Keystrokes sync through the host's copy and every open file converges as people type. The host autosaves every four minutes, so a crash costs little. Press Stop live editing, or Leave room, when you are done.",
      "To share without working live, press Share this project on This project and choose Public (anyone can find it on Start) or Private (only people with the invite code). Invite code on This project copies the code again, Make a new code stops an old one working, and Who can open it switches visibility later.",
      "To improve someone else's project, press Find a project to copy, then Make my copy on its card. ADCode copies it into Documents › ADCode Projects and opens it.",
      "After changing it, open This project, check the changed files, and press Send your changes back. Ask AI to describe it writes the message.",
      "As the owner, open Sent to you, press Look and decide, read each file's changes, optionally press Ask AI to review it, then Accept or Decline.",
      "Press Get version N on This project to bring accepted changes into your own folder; files you edited meanwhile are left alone.",
      "From any chat, the Live button beside the message box is the same session: Start live session for a project you own, Join on an open session, or paste the invite code under Join with code.",
      "Start also lists Live now - sessions with people and their AI working right now - and projects Asking for help.",
    ],
    benefits: [
      "Working together is one button for you and one pasted code for each friend - no accounts to add, no repository to invite people to.",
      "Everyone's AI works from the same plan and chat, so nobody's assistant redoes what another just finished.",
      "Your .gitignore, hidden folders, .env files, keys, node_modules and build output are never uploaded.",
      "Strangers can improve your project without access to your repository or your computer.",
      "Private projects stay unlisted, and a leaked invite code can be replaced without sharing the project again.",
      "The Live dock beside the chat composer shows who is online and which file each person is working in, and lets everyone edit the same project at once - the Team Create model, without a branch or pull request.",
      "The host autosaves the shared documents every four minutes, so live work is not trapped in memory if the window closes.",
      "Watch mode lets a reviewer follow without a seat, and the join checks name the one thing blocking a join.",
      "Approvals and handoffs make the dangerous moments explicit without slowing the work: another person answers a push or takeover, and a lane can change hands with its branch, plan and notes intact.",
      "You see every changed line before anything is accepted, and accepted work credits its author.",
    ],
    betterThan:
      "Getting outside help usually means a GitHub account, a fork, a branch and a pull request. Here, making your own copy is one click, a private invite code replaces repository access, your changes are worked out for you, and review happens in the editor with the assistant's help. A live room adds the coordination a pull request never gives you: one shared project open on every machine, live editors with file and line, one plan, pinned notes and visible agent lanes while the work is happening. It is the Roblox Studio Team Create model for code: join and start editing, with the host's copy as the shared truth. Watch mode, join checks, approval cards and handoffs keep that coordination honest without turning it into a meeting.",
  },

  "community-profile": {
    steps: [
      "Open Plugins › Your plugins or Artifacts › Your shared projects, or click the level chip beside the search box.",
      "Read your level and how many points the next one needs.",
      "Check the activity list for installs, stars, remixes, accepted improvements and new badges.",
      "Open one of your plugins to edit it as its next version, or unpublish it.",
    ],
    benefits: [
      "Points reward the work that helps others most: an accepted improvement is worth 20, a remix 5, a star 3, an install 1.",
      "Badges mark firsts and milestones, and the streak counts the days in a row you built something.",
    ],
    betterThan:
      "Download counts on a marketplace page tell a creator little. Your ADCode profile shows who is using, remixing and improving your work.",
  },

  "community-monetize": {
    steps: [
      "Open Plugins › Studio and scroll to Sell your plugins in the right-hand column.",
      "Enter the price you would charge, or leave it empty.",
      "Press Join the waitlist. The card shows your place in line.",
      "Selling is not available yet. You will be told when it opens.",
    ],
    benefits: [
      "Creators on the waitlist are first when paid plugins open.",
      "Free plugins stay free.",
    ],
    betterThan:
      "Selling plugins is coming soon, so this card does not take payments today. When it opens, earnings will be paid alongside the ad earnings you already see in ADCode.",
  },
};

/**
 * The comparison paragraph for features without their own - written once per section,
 * because the honest argument at section level is usually the same one.
 */
export const SECTION_COMPARISONS: Readonly<Record<string, string>> = {
  Editing:
    "Other editors give you this through a stack of extensions that each need installing, updating, and reconciling with each other - and half of them reset when a colleague opens the project. ADCode ships these behaviours in the box, on by default, identical on every machine that opens your folder, and each one is a single switch away if you disagree.",
  "Finding your way":
    "Fast navigation is the feature paid IDEs advertise and free editors approximate. ADCode treats fuzzy open, symbol search, and go-to-definition as core paths, tuned to work from the first launch with no indexing wait and no plugin hunt.",
  Formatting:
    "Elsewhere, consistent formatting is a ritual: pick a formatter, install it, write a config, wire it to save. ADCode ends the ritual - a built-in formatter, on by default, that defers to your language server when one knows better and never mangles a file it cannot handle.",
  "Understanding a project":
    "Knowing what a style rule touches, or which classes nothing defines, normally needs a bespoke extension per framework - if it exists at all. ADCode reads HTML, JSX, Vue, Angular, and Handlebars templates natively and connects markup to styles both ways, with findings surfaced in the same Problems panel as everything else.",
  Languages:
    "Instead of bundling separate versions of every toolchain, ADCode speaks the standard protocols - LSP for intelligence, DAP for debugging, and tree-sitter for highlighting - and uses the servers installed on your machine. You get the same understanding as your command-line tools, with one configuration line for anything unsupported and no duplicate tooling.",
  "The assistant":
    "Most AI editors rent you a subscription, choose your models, and take a margin on every token. ADCode connects to the provider you pick - major labs, a gateway, or a model on your own machine - stores your key in your OS keychain, keeps conversations on your disk, and shows you exactly what its memory holds.",
  Git:
    "ADCode's source control drives plain git - no proprietary VCS, no account, no lock-in. Staging, committing, blame, timelines, and conflict resolution get the visual treatment heavier IDEs charge for, and the repository stays exactly as portable as git itself.",
  "Your session":
    "Losing work is a policy choice. Auto-save after a pause, continuous backup of unsaved buffers, local file history, and full workspace restore are all on by default - so a crash costs seconds and a reopened window looks exactly like the one you closed.",
  "The workbench":
    "Terminal, run button, live preview, collaboration, and a command palette that indexes everything: the pieces that make an editor a workbench are built in rather than assembled from extensions, and each one degrades honestly - telling you what is missing instead of failing mysteriously.",
  Appearance:
    "Light, dark, or following your system - including its accent colour - with a density setting that respects both large monitors and small laptops. Two switches, applied everywhere instantly, with no theme marketplace required.",
  Account:
    "Your earnings and your sign-in are visible surfaces, not obscured server state: an append-only ledger whose total is arithmetic you could redo by hand, and a sign-in flow whose only job is to keep those earnings attached to you. Neither page asks for trust it could instead demonstrate.",
  "Files and gestures":
    "A file list that can only open files outsources the choreography back to the operating system. In-place rename, drag-to-move, Ctrl-drag-to-copy, recycle-bin deletes, and editor panes that split and merge make the workbench self-contained.",
  "Ads and earnings":
    "Ad-supported usually means the terms are one-sided and the schedule is whatever pays best. ADCode enforces its ad cadence on your machine, can only ever tighten it from the server, credits half of every payment to an append-only ledger you can audit row by row - and switching the whole thing off removes nothing else.",
  Updates:
    "Updates download in the background and apply when you reopen - never mid-thought, never a modal demanding a restart. Release notes reach you at most once per version, only when worth reading, and security fixes are the sole exception allowed to hurry.",
  Privacy:
    "ADCode learns which features are used from one small daily report of names and counts, stored without your account, and says exactly what is in it. One switch in its own Privacy section stops it and deletes what was not sent.",
};
