/**
 * What ADCode Studio adds on top of the chat and agent app, in one table.
 *
 * The Feature guide page and docs/user/adcode-features.md both read from here, so a feature
 * is documented everywhere or nowhere. Add a row when you add a feature; featureTable.test.ts
 * fails if the written guide is out of date.
 */
import { msg } from "gt-react";

import { m } from "../i18n/messages";

export type FeatureGroup = "start" | "earn" | "models" | "agents" | "editor";

export interface AdcodeFeature {
  readonly id: string;
  readonly group: FeatureGroup;
  readonly title: string;
  /** One sentence for somebody who has never seen it. */
  readonly plain: string;
  /** Why this beats what they would otherwise do. */
  readonly why: string;
  readonly how: readonly string[];
  /** A settings page that opens it, when the feature has one. */
  readonly to?:
    | "/settings/adcode"
    | "/settings/providers"
    | "/settings/browser"
    | "/settings/team"
    | "/settings/voice"
    | "/settings/projects"
    | "/settings/about";
  /** A sentence to paste into a chat, for features that live in the agent's tools. */
  readonly tryIt?: string;
}

export const FEATURE_GROUPS: Readonly<Record<FeatureGroup, string>> = {
  start: msg("Getting started"),
  earn: msg("Earn and spend"),
  models: msg("Models and accounts"),
  agents: msg("Agents"),
  editor: msg("Files and previews"),
};

export function featureSearchId(feature: AdcodeFeature) {
  return `adcode-guide-${feature.id}` as const;
}

export const ADCODE_FEATURES: readonly AdcodeFeature[] = [
  {
    id: "live-dictation",
    group: "start",
    title: msg("Edit live dictation"),
    plain: msg("Fix a word in chat while the microphone keeps listening."),
    why: msg(
      "ADCode keeps your corrections as new words arrive and skips automatic cleanup for that recording.",
    ),
    how: [
      msg(
        "In Voice, choose a model on your computer or a connected environment. Turn on Advanced → Recognition → Streaming transcription.",
      ),
      msg(
        "Press the microphone in chat. When words appear, click a word and edit it while you speak.",
      ),
      msg("Choose Stop to review the draft. Esc discards this recording. Send submits it."),
    ],
    to: "/settings/voice",
  },
  {
    id: "classic-import",
    group: "start",
    title: msg("Bring over chats from ADCode 2.9"),
    plain: msg("Copy saved conversations from selected local projects in the desktop app."),
    why: msg("You can read the copies without an agent. Your original chats stay in 2.9."),
    how: [
      msg(
        "In Projects, open Import projects and their threads. Choose this computer and select folders marked ADCode 2.9.",
      ),
      msg("Choose Start without an agent. Open Settled to read your chats."),
      msg(
        "You can also select side chats and team chats. Keep your old profile for attachments and tool output.",
      ),
    ],
    to: "/settings/projects",
  },
  {
    id: "updates",
    group: "start",
    title: msg("Choose how the desktop app updates"),
    plain: msg("Manage update checks and release highlights separately in About."),
    why: msg("You can pause background downloads and still see what changed after an upgrade."),
    how: [
      msg(
        "Windows Setup and supported Linux packages offer Automatic updates. You choose when to restart.",
      ),
      msg(
        "Microsoft Store manages its own updates. For Portable, close the app and replace the file.",
      ),
      msg(
        "Turn off Tell me what changed to hide release highlights. Admin notices can still appear.",
      ),
    ],
    to: "/settings/about",
  },
  {
    id: "account",
    group: "earn",
    title: msg("Sign in and keep what you earn"),
    plain: msg("Link a Google, GitHub or email sign-in so your earnings and credits follow you."),
    why: msg(
      "Without a sign-in your earnings belong to this device alone. With one you can use them anywhere and nothing is lost when you reinstall.",
    ),
    how: [
      msg("Open Settings and choose ADCode account."),
      msg("Pick Continue with Google, Continue with GitHub, or Use email."),
      msg(
        "Google opens a browser tab. GitHub shows a code to type on GitHub's page. The app finishes signing in by itself.",
      ),
    ],
    to: "/settings/adcode",
  },
  {
    id: "invite",
    group: "earn",
    title: msg("Invite people and earn from them"),
    plain: msg(
      "Get a personal link to send to other developers. You earn a share of what ADCode earns from the ads they see.",
    ),
    why: msg(
      "It comes out of ADCode's half, so the people you invite keep every cent of theirs. The page leads with who joined, and shows amounts exactly, never rounded to zero.",
    ),
    how: [
      msg("Sign in, then open Settings and choose ADCode account."),
      msg("Under Invite and earn, press Copy link, or share it to X, Threads or email."),
      msg(
        "Were you invited yourself? In an account's first 14 days, paste the code or link in the box on the same page.",
      ),
      msg(
        "Choose whether your first name shows on your invite page. Turn it off to stay anonymous.",
      ),
    ],
    to: "/settings/adcode",
  },
  {
    id: "cards",
    group: "earn",
    title: msg("Sponsored cards in chat"),
    plain: msg("Eligible views of sponsored cards can earn you a share of ad revenue."),
    why: msg(
      "Match cards to the active local project, get general cards or turn them off. Service notices and updates stay available.",
    ),
    how: [
      msg("Open Settings, then ADCode account, then Sponsored cards."),
      msg(
        "Match cards to this project uses broad setup categories such as web or mobile. Ad requests exclude project names, paths, filenames, code and prompts.",
      ),
      msg(
        "Choose Off, Light, Standard or Max. Hourly estimates depend on demand and verified activity.",
      ),
      msg("Dismiss a card with its close button. Hovering a card pauses its timer."),
    ],
    to: "/settings/adcode",
  },
  {
    id: "credits",
    group: "earn",
    title: msg("Turn earnings into AI credits"),
    plain: msg(
      "Convert what the cards paid you into credits for the paid models, or withdraw it on the website.",
    ),
    why: msg(
      "Your attention pays for the models you use, so a heavy week of coding can cost nothing.",
    ),
    how: [
      msg("Open Settings, then ADCode account, then Earnings & credits."),
      msg("Press Convert, choose how much to convert, and read the quote."),
      msg("Confirm. The credits are added to your account balance."),
    ],
    to: "/settings/adcode",
  },
  {
    id: "delete-account",
    group: "earn",
    title: msg("Delete your account"),
    plain: msg("Remove your ADCode sign-in and data, after seeing exactly what you would lose."),
    why: msg(
      "Leaving should be as easy as joining. You see what goes, what is kept without your name, and any money at stake before you confirm, and nothing is deleted until you type DELETE.",
    ),
    how: [
      msg("Sign in under Settings, then ADCode account."),
      msg("Press Delete account next to your name and read what you would lose."),
      msg("Withdraw or convert any earnings first if you want them, then press Continue."),
      msg(
        "Type DELETE and confirm. If your sign-in is more than five minutes old you are asked to sign in again.",
      ),
    ],
    to: "/settings/adcode",
  },
  {
    id: "models",
    group: "models",
    title: msg("OpenCode with free models"),
    plain: msg(
      "OpenCode with its own free models, plus the models on your ADCode account, and no API key.",
    ),
    why: msg(
      "OpenCode normally needs a key for every provider. Here its own free models just work, and your ADCode account adds more without a key.",
    ),
    how: [
      msg("Optional: sign in under Settings, ADCode account, to add the ADCode models."),
      msg("Under OpenCode models, choose Add to OpenCode. If prompted, choose Install OpenCode."),
      msg(
        "When OpenCode is ready, start a thread and choose a model. Use Update to refresh the list.",
      ),
    ],
    to: "/settings/adcode",
  },
  {
    id: "accounts",
    group: "models",
    title: msg("Several Codex or Claude Code accounts"),
    plain: msg(
      "Keep work and personal sign-ins separate and choose which account a new chat uses.",
    ),
    why: msg(
      "Use two Codex Pro subscriptions or multiple Claude accounts without signing out. Each account has its own history. ADCode Studio never switches accounts automatically.",
    ),
    how: [
      msg("Open Settings, then Providers."),
      msg("Press Add account and choose Codex or Claude."),
      msg("Give the account a name, then sign in with the intended provider account."),
      msg("Select that account from the model picker when you start a thread."),
    ],
    to: "/settings/providers",
  },
  {
    id: "prompt-library",
    group: "agents",
    title: msg("Prompt library"),
    plain: msg("Pin reusable instructions next to your draft."),
    why: msg("You can adjust each request before sending it."),
    how: [
      msg("Open Prompt library from the attachment menu. Choose New prompt or Templates."),
      msg(
        "Save on this device, then choose Pin to chat. Use Unpin from chat to remove the shortcut.",
      ),
    ],
    to: "/settings/adcode",
  },
  {
    id: "project-rooms",
    group: "agents",
    title: msg("Private project rooms"),
    plain: msg("Discuss a shared brief and plan in the desktop app."),
    why: msg("You choose what reaches the agent."),
    how: [
      msg(
        "In Prompt library → Projects, share a private project or open an invite. Anyone with the code can copy it.",
      ),
      msg(
        "Join the room. Review the context and remove private details before adding it to a draft.",
      ),
    ],
    to: "/settings/adcode",
  },
  {
    id: "chat-skills",
    group: "agents",
    title: msg("Skill shortcuts"),
    plain: msg("Choose which skills appear in chat suggestions."),
    why: msg("Hiding a shortcut keeps the skill installed."),
    how: [
      msg("Open Settings → Chat → Manage skills. Search by name or filter by source."),
      msg(
        "Choose Pinned, Last or Hidden. Choose Normal to undo it. Type $ in chat to see the list.",
      ),
    ],
  },
  {
    id: "parallel-models",
    group: "agents",
    title: msg("Compare models"),
    plain: msg("Try one request with two models in separate Git worktrees."),
    why: msg("Each model gets its own copy of committed files."),
    how: [
      msg(
        "Start a thread in a Git project. In the model picker, select one model and Shift-click another.",
      ),
      msg("Check permissions and costs for both before sending. Review each thread separately."),
    ],
  },
  {
    id: "codex-budget",
    group: "agents",
    title: msg("Codex goal budget"),
    plain: msg("Set a token budget for one Codex goal."),
    why: msg("You can track usage against the goal budget."),
    how: [
      msg(
        "In a Codex chat, send a message without attachments. Try “/goal --budget 20000 Fix the failing tests”.",
      ),
      msg(
        "Check progress with /goal. Use /goal pause to stop work or /goal clear to remove the goal.",
      ),
    ],
  },
  {
    id: "browser",
    group: "agents",
    title: msg("A browser the agent can drive"),
    plain: msg(
      "A built-in browser beside your chat. Agents can open pages, read them, click and type, and record what they did.",
    ),
    why: msg(
      "The agent checks its own work in a real page instead of guessing, and you watch it happen in the same window you are chatting in.",
    ),
    how: [
      msg("Open Settings, then Browser."),
      msg("Under Agent access, choose whether agents may use the browser."),
      msg(
        "Ask an agent to open your dev server and check a change. It can navigate, take snapshots, click, type and record.",
      ),
    ],
    to: "/settings/browser",
    tryIt: msg(
      "Open the app in the browser, click through the new screen, and tell me what broke.",
    ),
  },
  {
    id: "computer-use",
    group: "agents",
    title: msg("Agents that use your desktop apps"),
    plain: msg(
      "On Windows, agents can see and use any app on your computer: read a window, click, type, scroll, and open or switch apps.",
    ),
    why: msg(
      "The agent can check work that lives outside a browser, such as a desktop app you are building or an installer. Move the mouse or type and you are in control again.",
    ),
    how: [
      msg("Open Settings, then Browser, and turn on Agent computer access under Agent access."),
      msg("Start a new thread. To let the agent click and type, set the thread to Full access."),
      msg("Ask the agent to use an app. A banner shows while it is using the computer."),
    ],
    to: "/settings/browser",
    tryIt: msg("Open Notepad, write a three-line packing list, and tell me what you see."),
  },
  {
    id: "memory",
    group: "agents",
    title: msg("One memory for every agent"),
    plain: msg(
      "Agents write down decisions and conventions, and every other agent in the project reads them.",
    ),
    why: msg(
      "Switching from Claude Code to Codex to OpenCode no longer resets what the project knows. The notes are plain markdown in your project folder, so you can read, edit and commit them.",
    ),
    how: [
      msg(
        "Nothing to switch on. Agents in a thread have four tools: adcode_memory_context, adcode_memory_search, adcode_memory_read and adcode_memory_write.",
      ),
      msg(
        "Ask an agent to start with the project memory, or to record a decision when you make one.",
      ),
      msg("Find the notes in .adcode/memory inside the project. Edit them like any other file."),
    ],
    tryIt: msg("Read the project memory first, and record any decision we make in this thread."),
  },
  {
    id: "problems",
    group: "editor",
    title: msg("Problems in the file you are editing"),
    plain: msg(
      "A bar under the editor lists the errors and warnings a language server finds in your text as you type.",
    ),
    why: msg(
      "You see a type error before you run anything or ask an agent. It checks what is in the editor, saved or not, and each row jumps to its line.",
    ),
    how: [
      msg("Open a file from the file tree. A bar at the bottom of the editor shows its problems."),
      msg("Click the bar to open the list, then click a problem to jump to its line."),
      msg(
        "If the bar says the server is not installed, it shows the one command that installs it. TypeScript, JavaScript, Python, Rust, Go, C and C++, Lua, Ruby, PHP, shell, YAML and Markdown are covered.",
      ),
    ],
  },
  {
    id: "underlines",
    group: "editor",
    title: msg("Red underlines where the code is wrong"),
    plain: msg(
      "Words the language server flags get a wavy underline in the editor. Hover one to read what it says.",
    ),
    why: msg(
      "You see the exact word at fault while you type, not only a count at the bottom. It reads the text in the editor, so it works before you save.",
    ),
    how: [
      msg("Open a file of a language that has a server, such as TypeScript."),
      msg("Underlines appear under errors and warnings a moment after you stop typing."),
      msg("Move the pointer over one to see the message and its code."),
    ],
  },
  {
    id: "language",
    group: "editor",
    title: msg("Hover, go to definition, references, completions, format and imports"),
    plain: msg(
      "A few keys ask the language server about the code under your cursor, and the answer shows in a strip under the editor.",
    ),
    why: msg(
      "Your project's language server can check code, explain symbols and help you edit without leaving the chat window.",
    ),
    how: [
      msg("Click a word in an open file. Press F1 to see its type and documentation."),
      msg(
        "Press F12 to jump to where it is defined. A definition in another project file opens that file at the line.",
      ),
      msg(
        "Press Ctrl+Space (Cmd+Space on a Mac) for completions, then the arrow keys and Enter to accept one.",
      ),
      msg(
        "In an empty file, use the completion shortcut to insert a template. In a quoted path, type ./ or ../ first to list files and folders. Neither needs a language server.",
      ),
      msg("Press Shift+Alt+F to format the file as its language server prefers."),
      msg(
        "For automatic cleanup, open Settings → General → File editor. Turn on Organize imports on save or Format on save.",
      ),
      msg(
        "Press Ctrl+Shift+O (Cmd+Shift+O on a Mac) for the file's outline, then pick a symbol to jump to it.",
      ),
      msg(
        "Press Shift+F12 to list every use of the symbol, and Shift+Alt+O to sort and tidy the file's imports.",
      ),
    ],
  },
  {
    id: "export-chat",
    group: "agents",
    title: msg("Export chat"),
    plain: msg("Save the conversation as a Markdown or JSON file on this device."),
    why: msg(
      "The file includes the messages, without attachments, tool logs or internal instructions.",
    ),
    how: [
      msg("Right-click a thread in the sidebar or open its menu and choose Export chat."),
      msg("Choose Markdown to read the chat or JSON to process the messages in another app."),
    ],
  },
  {
    id: "team",
    group: "agents",
    title: msg("Team on GitHub"),
    plain: msg(
      "Several people, and their agents, build one GitHub repository together: everyone sees who is here, what each person's agent is working on and which files it is changing, and what they finished.",
    ),
    why: msg(
      "GitHub access determines who can join. The adcode-team branch stores activity and notes, including notes to one person. Anyone with read access can see them.",
    ),
    how: [
      msg("Open Team in the sidebar, check the selected project and turn on Team."),
      msg(
        "Pick a project that is on GitHub and press Start team (or Join team if a teammate already did). Git must know your name and email.",
      ),
      msg("Give teammates write access on GitHub and copy the joining instructions."),
      msg(
        "Work as usual. When your agent starts a message your teammates see what it is working on; when it finishes they see what it did. The team chip at the bottom of the sidebar shows who is working right now.",
      ),
      msg(
        "Check the branch before you confirm Sync. ADCode commits local changes, pulls updates and pushes that branch.",
      ),
      msg("Open a teammate’s note as a draft and review it before sending it to your agent."),
    ],
    to: "/settings/team",
    tryIt: msg("Check who else is working in this repository, then tell me what to avoid."),
  },
  {
    id: "fileHistory",
    group: "editor",
    title: msg("File history and who changed this line"),
    plain: msg(
      "One key shows the commits that changed the open file, and names the commit and person behind the line your cursor is on.",
    ),
    why: msg(
      "You can see why a line looks the way it does without leaving the editor or opening a terminal. It reads your repository with git and changes nothing.",
    ),
    how: [
      msg("Open a file that is in a git repository and click the line you are curious about."),
      msg(
        "Press Shift+Alt+H. The strip under the editor says who last changed that line and when, then lists the file's recent commits. The commit behind your line is highlighted.",
      ),
      msg(
        "A line you typed since the last commit says so. A file git has not recorded yet, or a folder that is not a repository, says that instead.",
      ),
      msg("Press Escape to close the strip."),
    ],
  },
];

/** The guide as markdown, kept in docs/user/adcode-features.md by featureTable.test.ts. */
export function renderFeatureGuideMarkdown(
  features: readonly AdcodeFeature[] = ADCODE_FEATURES,
): string {
  const lines = [
    "# What ADCode Studio adds",
    "",
    "Generated from `apps/web/src/adcode/featureTable.ts`. Edit the table, not this file.",
    "",
  ];
  for (const group of Object.keys(FEATURE_GROUPS) as FeatureGroup[]) {
    const inGroup = features.filter((feature) => feature.group === group);
    if (inGroup.length === 0) continue;
    lines.push(`## ${m(FEATURE_GROUPS[group])}`, "");
    for (const feature of inGroup) {
      lines.push(
        `### ${m(feature.title)}`,
        "",
        m(feature.plain),
        "",
        `**Why it is better.** ${m(feature.why)}`,
        "",
      );
      feature.how.forEach((step, index) => lines.push(`${index + 1}. ${m(step)}`));
      if (feature.tryIt !== undefined) lines.push("", `Try saying: "${m(feature.tryIt)}"`);
      lines.push("");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
