/**
 * Blog posts.
 *
 * Two sources, in order: the API, where the admin panel writes them, and a small set of
 * files in this repo as a fallback.
 *
 * The fallback is not a hedge - it is what keeps the marketing site standing when the
 * API is down or not yet deployed. A blog that 500s because a backend is unreachable is
 * worse than one showing three slightly old posts, and search engines punish the former
 * far more than the latter.
 *
 * Reads are revalidated rather than cached forever, so publishing from the admin panel
 * appears without a deploy.
 */
import { readApi } from "./apiRead";
import { ECONOMICS, formatMicros, perImpressionMicros } from "./site";
import { WEB_DOCS } from "./webDocs";
import { REPORTS_2026_11 } from "./reports202611";

export interface Post {
  slug: string;
  title: string;
  description: string;
  published: string;
  updated?: string;
  readingMinutes: number;
  body: string;
  /** Where this appears. Absent on the bundled posts, which are blog-only. */
  surface?: "blog" | "docs" | "both";
  /** Docs sidebar group. Only meaningful when the surface includes docs. */
  section?: string;
  order?: number;
  related?: string[];
}

interface PostSource {
  slug: string;
  title: string;
  description: string;
  published: string;
  updated?: string;
  body: string;
  /** Set when the piece belongs on a surface other than the blog alone. */
  surface?: "blog" | "docs" | "both";
  /** Docs sidebar group. Only meaningful when the surface includes docs. */
  section?: string;
  order?: number;
  related?: string[];
}

/** How long a published post may be stale on the public site. */
const REVALIDATE_SECONDS = 60;

const blockPrice = formatMicros(ECONOMICS.floorBlockMicros, 2);
const blockViews = ECONOMICS.impressionsPerBlock;
const developerShare = formatMicros(perImpressionMicros * blockViews, 2);
const developerRate = formatMicros(perImpressionMicros, 3);

const SOURCES: readonly PostSource[] = [
  ...WEB_DOCS.map((doc) => ({ ...doc, surface: "docs" as const })),
  ...REPORTS_2026_11,
  {
    slug: "adcode-3-review-a-project-brief",
    title: "Review a bug report together before asking an agent to fix it",
    description:
      "Try an ADCode 3.1 project room with a teammate. Start with a sample brief, compare notes and send a reviewed excerpt to your agent.",
    published: "2026-12-16",
    surface: "both",
    section: "ADCode 3",
    order: 22,
    related: ["adcode-3-prompt-library", "getting-started-with-adcode", "adcode-3-team-on-github", "whats-new-3-1"],
    body: `
A teammate reports that a search page looks broken. Your agent could start changing the layout, but you still need to know whether the page is loading, empty or showing an error. Try this short review with a teammate in the ADCode 3.1 desktop app. You can do the whole exercise with sample text and no project files.

## Prepare a reusable question

From the paperclip menu in chat, open **Prompt library → Saved → New prompt**. Call it “Check a search bug” and save this text with **Save on this device**.

> Read the report below. List what we observed, what we expected and what we still need to verify. Propose one test that would distinguish an empty result from a failed request. Leave the project unchanged.

In **Saved**, choose **Pin to chat** beside “Check a search bug”. The shortcut appends the question to an editable draft whenever you click it. You decide when to send. Use **Edit** to change the saved text, or **Unpin from chat** to remove the shortcut. Publishing requires a separate review and confirmation.

## Give your teammate a small example

Open **Projects → Share a private project** in the library. Enter a display name and the title “Empty search results”. Try this project brief.

> Search for “cerulean” in the sample catalog. The results disappear and the page is blank. Clearing the query brings the results back. We expect an explanation when nothing matches.

Leave the file picker empty. Review the text, check the box and choose **Create private invite**. The brief becomes the shared README. Choose **Copy invite** and send the code privately to your teammate. Anyone with the code can copy the project.

Your teammate can open the library, paste the code under **Projects → Invite code** and choose **Open invite**. Ask them to read the brief before you compare notes.

## Agree on one thing to test

On the new project page, enter your display name and the room task “Separate an empty result from a request failure”. Choose **Start room → Start new room**. This replaces any earlier room chat and plan. If you’re returning to a room you want to keep, choose **Join room** instead. Your teammate enters a display name and chooses **Join room**. Check **Here now** and choose **Refresh** if updates have paused.

Under **Shared plan**, add “Check the response for a search with no matches” and mark it **In progress**. Ask your teammate to use **Send to room** to explain what evidence would settle the question. A successful response with zero items and a failed request need different messages. Keep the step open until someone has checked which one occurred.

## Send only the agreed question

Choose **Review context for my agent**. Read the proposed excerpt. Delete names, unrelated discussion and any instructions you don’t want to follow. For this example you might keep just this sentence.

> We saw a blank page after searching for “cerulean”. We haven’t checked whether the request succeeded.

Choose **Copy** to keep the edited excerpt on your clipboard. As owner, choose **Back to project** if the discussion should stay open. When you’re both done, your teammate can choose **Leave room**. To close the discussion for everyone, choose **End room → End for everyone** inside the room. The shared project stays available for suggestions.

Back in the intended chat, click the pinned “Check a search bug” shortcut. You can also choose **Add to draft** from the prompt library. Paste the excerpt below the question, edit the draft and read both parts before sending. Later room messages stay separate from your agent’s chat.

## Keep the decision and close the review

On the project page, ask your teammate to enter a display name under **Room chat** and write a note under **Suggest an improvement**. For example, “Add separate tests for a successful response with no items and a failed request.” They can then choose **Send suggestion**.

As owner, open **Profile → Load profile → Suggestions → Review**. Check the proposed file and text. **Accept changes in shared project** adds the note to the shared copy. Choose **Decline** if the suggestion needs rethinking. Download a new ZIP to keep the accepted note.

To retire the invite, open **Profile → My projects → Open project** and choose **Stop sharing → Confirm**. Everyone keeps any copies they already downloaded.

For file limits, replacing an invite and removing a saved prompt, see the [prompt library and project room guide](/docs/adcode-3-prompt-library). For work in a shared repository, [Team on GitHub](/docs/adcode-3-team-on-github) covers branch sync and overlapping edits. [Explore the rest of ADCode 3.1](/docs/whats-new-3-1).
`,
  },
  {
    slug: "installing-adcode",
    title: "Installing ADCode",
    description:
      "Download ADCode for Windows, macOS or Linux, or install it with one terminal command, and how it updates, what happens when you come from 2.9, and how to remove it.",
    published: "2026-08-30",
    updated: "2026-12-15",
    surface: "docs",
    section: "Start here",
    order: 0,
    related: ["getting-started-with-adcode"],
    body: `
ADCode is free and needs no account to start. This page is the whole of installing it: the download for each system, the terminal alternative, how it updates, what happens when you come from 2.9, and how to remove it.

## Windows

Get ADCode by bluethenics from the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX). Choose **Install**, then open ADCode from the Start menu. The Store handles updates.

To run ADCode without Setup, download [ADCode Portable](/versions#portable). Open \`ADCode-Portable-x64.exe\` directly. Your settings, account and chats still use this computer's profile. Copying the executable to another computer does not move your data.

If you already use [Windows Setup](/versions#windows-setup), open \`ADCode-Setup-x64.exe\` to update your existing installation. Setup and Portable come from GitHub and are unsigned. Windows can show a publisher warning for those files.

## macOS

The [download page](/versions) links to both disk images on GitHub. Choose **Apple silicon** (M1 and later) or **Intel**. To check your Mac, open the Apple menu, then About This Mac, and look for Chip or Processor.

1. Open the disk image and drag ADCode into Applications.
2. Open ADCode. The Mac build is unsigned, so macOS may say it cannot verify the developer.
3. Check that you downloaded the disk image from ADCode’s official GitHub release. Only if you trust the file, go to **System Settings → Privacy & Security** and choose **Open Anyway** for ADCode.

If macOS says the app is damaged or contains malware, stop and [contact support](/support). [Apple’s guide](https://support.apple.com/en-us/102445) explains the different alerts.

## Linux

Both [Linux packages](/versions) on GitHub need a 64-bit x86 processor and glibc 2.34 or later. Choose the **AppImage** or, on Debian and Ubuntu, the **.deb**.

- **AppImage:** make it executable (\`chmod +x ADCode-x86_64.AppImage\`) and run it.
- **.deb:** open it with your software installer, or run \`sudo apt install ./ADCode-amd64.deb\`.

There is no arm64 Linux build yet.

## Or one terminal command

**Linux**

    curl -fsSL https://adcode.bluethenics.com/install.sh | sh

**Windows Setup from GitHub**, in PowerShell

    irm https://adcode.bluethenics.com/install.ps1 | iex

The command checks the download against the checksum published with the release before installing it. If that check fails, nothing is installed. On Linux it installs the .deb where your system has dpkg, and the AppImage (as \`~/.local/bin/adcode\`) everywhere else. There is no terminal install for macOS: use the disk image.

## Updating

Windows Setup, AppImage and .deb installations check for new releases and download them in the background by default. You choose when to install. Change **Automatic updates** or choose **Check for Updates** in **Settings → About**. ADCode respects a 2.9 opt-out on the same computer.

The Store manages Store installations. To update ADCode Portable, close it and replace the portable executable. If a Mac update fails, replace ADCode in Applications using the new disk image. See [Updates in ADCode 3](/docs/adcode-3-updates).

**On Windows Setup 3.0?** That build shipped without an update feed. [Download Setup 3.1](/versions#windows-setup) once and install it over 3.0.

## Coming from ADCode 2.9

On the same computer, 3.1 looks for your 2.9 sign-in, pending sponsored card views, card preferences and usage sharing opt-out. To copy saved conversations, open **Settings → Projects → Import projects and their threads** and choose the folders marked **ADCode 2.9**. After the import, find your chats under **Settled** in the sidebar. Your original files, provider keys and editor layout stay in the old profile.

If you already signed in or earned money in 3.0, ADCode keeps that account. To see the balance from a different linked account, open **Settings → ADCode account** and sign in with the same Google, GitHub or email account you used in 2.9. Before switching computers or removing a profile, link an anonymous account so you can sign in again. See [Moving from 2.9](/docs/adcode-3-moving-from-2-9).

## Removing it

- **Windows:** Settings, Apps, Installed apps, ADCode, Uninstall. For the portable edition, close it and delete the executable.
- **macOS:** drag ADCode from Applications to the Bin.
- **Debian and Ubuntu:** \`sudo apt remove adcode\`
- **AppImage:** delete the file, or \`rm ~/.local/bin/adcode\` if the terminal command put it there.

Your projects and your ADCode account are left alone.

## If something goes wrong

**"is not on your PATH"**: the AppImage installed correctly and your shell cannot find it. Add \`~/.local/bin\` to your PATH, or run it by full path.

**dpkg reports missing dependencies**: the script already runs \`apt-get install -f\` to resolve them. If it still fails, download the AppImage from the [download page](/versions) and run it instead.

**The checksum did not match**: nothing was installed, and this is worth telling us about at [support](/support). It means the file you received was not the file that was published.

**macOS says it cannot verify the developer.** Follow the Mac instructions above and check the source of the download first.

## One thing to know about ads

ADCode shows an occasional sponsored card while you work, from ADCode's own advertisers, and credits you a share of what it pays. That is how the app is free.

Choose how often cards appear, or turn them off, in Settings, ADCode account, Sponsored cards. Nothing else is withheld when they are off.
`,
  },
  {
    slug: "why-the-ledger-is-append-only",
    title: "Why the ledger is append-only",
    description:
      "An administrator who can edit a balance is an administrator who can steal from you. Here is how ADCode makes that structurally impossible rather than merely discouraged.",
    published: "2026-08-18",
    updated: "2026-12-16",
    surface: "docs",
    section: "How ADCode works",
    order: 1,
    body: `
Most systems that owe you money store a number and update it. A credit arrives, the number goes up. A correction arrives, the number goes down. The number is the truth, and the history - if there is one - is a log written alongside it, for support staff to read when someone complains.

That design has a problem nobody likes to say out loud: **the person running the system can change what you are owed, and the only record of the change is one they also control.**

## What ADCode does instead

Every event that moves money is a row. Rows are never updated and never deleted.

- An ad you viewed writes an \`impression\` row with the exact amount.
- A clawback writes a \`reversal\` row that points at the row it reverses.
- An administrative correction writes an \`adjustment\` row carrying a reason and the identity of the administrator who made it.

Your balance is not stored as an authority. It is a fold over your rows - add them up and that is what you have. There is a cached copy for speed, and when the cache and the rows disagree, **the rows win** and the cache is rebuilt.

## Why reversals instead of edits

If a credit turns out to be fraudulent, the obvious fix is to delete it. We do not, because a deleted row is indistinguishable from a row that never existed, and that is precisely the ambiguity a person disputing their balance cannot resolve.

Instead you see both rows: the original credit, and the reversal that took it back, with the reversal naming what it reversed. You can disagree with the reversal. You cannot be confused about whether it happened.

## The part that makes it real

None of this matters if there is a back door. So there is no operation in the system that edits a ledger row - not in the API, not in the admin panel, not for anyone. The absence of the feature is the guarantee.

And because administrators can still *read* your history, every administrative read of another person's ledger writes its own audit row: who looked, at whom, when.

## What you can check yourself

In the desktop app, check your balance in **Settings → ADCode account**. Sign in to [your dashboard](/dashboard) with the same account to review individual entries. The description you see for a credit is generated once on the server. You and the support team see the same entry.
`,
  },
  {
    slug: "what-an-ad-supported-editor-owes-you",
    title: "What to expect from sponsored cards in ADCode",
    description:
      "When a sponsored card counts, how targeting works, where to find your earnings and how to turn cards off in ADCode 3.1.",
    published: "2026-08-18",
    updated: "2026-12-16",
    surface: "docs",
    section: "How ADCode works",
    order: 0,
    body: `
On a new ADCode 3.1 desktop installation, sponsored cards start at **Standard** with project matching on. You can change either setting and keep using chat.

## 1. A card has to be visible to count

A sponsored card appears in a corner of chat. You can keep typing or dismiss it. If you switch to another window before the card has been visible for four seconds, that time away cannot count toward a verified view.

## 2. You decide whether to match cards to your project

Under **Settings → ADCode account → Sponsored cards**, turn **Match cards to this project** on to use broad technology tags derived on your computer from the current local project. Turn it off for general cards. The card request leaves out project names, paths, file names, contents, prompts and chat.

This describes ad targeting. The AI provider you choose and the browser workspace process project data separately. Read [how targeting works](/docs/how-targeting-works-without-reading-your-code) and the [privacy policy](/privacy) for those distinctions.

## 3. You can check the numbers

Advertisers pay **${blockPrice} for ${blockViews} verified views**. ADCode credits you **${ECONOMICS.revSharePercent}%** of eligible advertising revenue. At that rate, one eligible view earns ${developerRate} and ${blockViews} would earn ${developerShare}. Available campaigns and your settings determine how many cards you see.

Check your balance in **Settings → ADCode account**. Open [your dashboard](/dashboard) to look up individual credits, or [follow one view through the ledger](/docs/how-you-get-paid-step-by-step).

## 4. You control the frequency

Open **Settings → ADCode account → Sponsored cards**. Choose **Light**, **Standard** or **Max**. Limits can reduce how often cards appear. Choose **Off** to stop new sponsored cards. Earlier views can still finish processing. [Service notices from the ADCode team](/docs/adcode-3-notices-and-reports) still appear with sponsored cards off.
`,
  },
  {
    slug: "how-targeting-works-without-reading-your-code",
    title: "How ADCode matches sponsored cards to your project",
    description:
      "See which tags ADCode can share, what stays on your computer and how to choose general cards or turn sponsored cards off.",
    published: "2026-08-18",
    updated: "2026-12-16",
    surface: "docs",
    section: "How ADCode works",
    order: 2,
    body: `
In ADCode 3.1, a sponsored card can appear in a corner of chat. If you switch from a web project to a mobile app, you may see cards for different tools. You can also keep general cards or switch sponsored cards off.

## Choose what you see

Open **Settings → ADCode account → Sponsored cards** in the desktop app.

1. Under **How often**, choose **Light**, **Standard** or **Max**. Choosing a frequency turns sponsored cards on.
2. Turn **Match cards to this project** on to let ADCode use tags from the current local project. Turn it off to keep general cards without project tags.
3. To stop new sponsored cards, choose **Off** under **How often** or switch off **Sponsored cards**.

If ADCode says it couldn’t save your preferences, check the selected settings and try again before restarting. These choices leave [service notices and release highlights](/docs/adcode-3-notices-and-reports) unchanged.

## What ADCode checks on your computer

With matching on, ADCode checks whether certain setup files exist in the current local project. For example, finding \`vite.config.ts\` can produce the tags **web**, **Vite** and **TypeScript**. ADCode can make that match without opening the file or sending its name.

- **Project type** can be web, mobile, desktop or backend.
- **Frameworks and tools** can include React or Docker.
- **Languages** can include TypeScript, Python or Rust.

Other projects in your sidebar do not contribute tags to this request. Switching between files in the same project leaves the tags alone. If ADCode finds no matching setup files, it can still request a general card.

## What the card request sends

The request includes the matching tags, the light or dark theme and the number of cards requested. With matching off, it includes no project tags. It leaves out the project name, paths, file names, file contents, prompts and chat messages.

ADCode authenticates the request with your account token. A campaign can also depend on the country reported for your connection. [Read about card requests and view receipts](/privacy#desktop-cards). Your AI provider and browser workspace handle project data separately.

## When a view counts

A matching card can appear without earning a credit. The server checks whether the view qualifies before billing the advertiser and crediting your share. [Follow a view from the card to your balance](/docs/how-you-get-paid-step-by-step).
`,
  },
  {
    slug: "getting-started-with-adcode",
    title: "Your first project in ADCode 3.1",
    description:
      "Set up an agent, choose a project and ask your first question. Learn how to review changes and choose when an agent needs your approval.",
    published: "2026-08-20",
    updated: "2026-12-16",
    surface: "docs",
    section: "Start here",
    order: 1,
    related: ["installing-adcode", "adcode-3-moving-from-2-9", "adcode-3-opencode-models", "whats-new-3-1"],
    body: `
After [installing ADCode](/docs/installing-adcode), open the desktop app. You can start with an existing project, even if you have never used a coding agent before.

## 1. Set up one agent

The welcome screen checks for coding agents on this computer. Choose **Set up** beside the agent you want and follow its sign-in steps. If it is already ready, go straight to your project.

You can also choose **Start without an agent** and set one up later under **Settings → Providers**. To use ADCode’s own free or credit-based models, follow the [OpenCode setup guide](/docs/adcode-3-opencode-models).

## 2. Choose a folder

Choose **Find my projects** to review projects that ADCode recognizes on this computer. Select the folders you want to bring in, check the history options and start. If you skipped this step, you can add a project from the sidebar or run the import under **Settings → Projects**.

Moving from 2.9? Read [what comes with you](/docs/adcode-3-moving-from-2-9) before removing your old profile. Copied conversations appear under **Settled**.

## 3. Ask a question

Start a new thread in your project and choose a model in the message box. Check **Permissions** in the model picker before sending. The choices depend on your agent and your organization’s settings.

- **Supervised** asks before commands and file changes. Start here if you want to review each proposed change.
- **Auto-accept edits** approves edits and asks before other actions.
- **Auto** lets supported agents approve routine actions. Other agents still ask.
- **Full access** allows commands and file changes without routine approval. The agent’s own rules can still require confirmation.

Try asking a question that you can check against the project yourself.

> Where does this app start? Show me the files involved and explain how I can run its tests. Leave the files unchanged.

Ask a follow-up in the same thread to keep that context. Start a new thread for an unrelated task.

If your provider offers skills, type \`$\` to choose one and add instructions to your draft. Open **Settings → Chat → Composer → Skill shortcuts → Manage skills** to put a favorite first. [Choose which skills appear in chat](/docs/adcode-3-studio-guide).

To reuse your own instructions, open **Prompt library** from the paperclip menu. Choose **New prompt** or adapt an example under **Templates**. Select **Save on this device**, then **Pin to chat** for a shortcut that adds the text to your draft. [Try a bug review with a teammate](/docs/adcode-3-review-a-project-brief) or [review what each sharing option sends](/docs/adcode-3-prompt-library).

## 4. Review a change

Try a small edit, such as correcting a typo in a README. Choose the file from the project tree to preview it beside chat. For a correction, use **Show markdown source** or [open the file in an installed editor](/docs/built-in-editor-lsp-and-git-blame). Review the changed lines and any test results before committing.

To compare two approaches, start a new thread in a Git project, choose a base branch and **Shift-click** a second model in the picker before sending. Each model gets a [separate Git worktree](/docs/multi-agent-worktrees-and-providers). Check your [usage limits](/docs/adcode-3-usage-limits) first. Each run can spend credits or incur a separate charge.

For updates and anonymous usage settings, open **Settings → About**. For earnings, sponsored card preferences or support, open **Settings → ADCode account**. Learn about [notices and reports](/docs/adcode-3-notices-and-reports).
`,
  },
  {
    slug: "how-you-get-paid-step-by-step",
    title: "How you get paid, step by step",
    description:
      "Follow a sponsored card from a verified view to your balance, check an example calculation and change how often cards appear.",
    published: "2026-08-21",
    updated: "2026-12-16",
    surface: "docs",
    section: "Earning and advertising",
    order: 0,
    body: `
Suppose a campaign spends ${blockPrice} on ${blockViews} verified views. The developer share is ${ECONOMICS.revSharePercent}%, or ${developerShare} divided among the people who earned those views. Your account receives **${developerRate} per eligible view** at that rate.

## 1. ADCode requests a card

When sponsored cards are on, ADCode can request cards for a corner of chat. The request includes your theme and the number of cards requested. With **Match cards to this project** on, it can also include broad tags derived from the current local project. Turn matching off to keep general cards. [See which details stay on your computer](/docs/how-targeting-works-without-reading-your-code).

## 2. The server matches a campaign

If a campaign matches and has budget left, the server can send a card and record which one it sent. Returning a card alone does not charge the advertiser.

## 3. The app reports a view

A sponsored card must be visible for four seconds while the ADCode window has focus. **Viewed** means the app recorded the view. A credit is still subject to verification. The server checks the receipt against its record of the card it sent.

## 4. The ledger records the credit

When a view qualifies, the advertiser pays for it and your share appears in the ledger. Corrections appear as separate entries, so you can trace changes to your balance.

## 5. Check your balance

Open **Settings → ADCode account** in the desktop app. To check the individual entries, sign in to [your dashboard](/dashboard) with the same account and open the ledger.

## 6. Choose how often cards appear

Under **Settings → ADCode account → Sponsored cards**, choose **Off**, **Light**, **Standard** or **Max**. Choosing **Off** stops new sponsored views.

How much you earn depends on campaign availability, time with ADCode active and frequency limits. The example above describes the rate for eligible views. It cannot predict an hourly income.
`,
  },
  {
    slug: "publish-your-first-campaign-in-ten-minutes",
    title: "Set up your first ADCode campaign",
    description:
      "Choose an audience, preview your sponsored card, set a budget and follow the campaign through funding, review and delivery.",
    published: "2026-08-22",
    updated: "2026-12-15",
    surface: "docs",
    section: "Earning and advertising",
    order: 1,
    body: `
Try the [card preview](/advertisers) to see how a message fits in the editor. You can carry your draft into the campaign builder.

## 1. Open the builder

Start a [new campaign](/portal/campaigns/new). You can try the four steps before signing in. Keep the same browser tab open to retain your draft.

## 2. Choose the audience

Pick **Every developer** or **Developers in your stack**. For the latter, select the relevant languages, frameworks, tools and platforms. [See how the editor matches technology tags](/docs/how-targeting-works-without-reading-your-code).

Choose **Worldwide** or **Chosen countries**. Stack and region filters work together. If you select Rust and Germany, both must match for a developer to see your ad.

## 3. Write the card

Use an HTTPS destination, a recognizable brand and a short headline. Add a logo and a supporting line if you have one. Preview your card on light and dark backgrounds and check the link. You can try up to three versions within the same budget.

## 4. Set the budget

The rate is **${blockPrice} per ${blockViews} verified views**. Active campaigns that match have equal priority. The estimate shows how many verified views your budget could cover. A narrower audience can take longer to reach. Click estimates depend on past results and can differ from actual clicks.

## 5. Review and launch

On **Your campaign is ready**, check the audience, regions, link, budget and previews. Choose **Change** beside an answer to edit it. Choose **Sign in to launch** if needed, or **Launch campaign** if you are already signed in.

## 6. Check funding and approval

If the available balance falls short, follow the funding prompt to [Billing](/portal/billing). Cards go through automated checks. A person also reviews a new advertiser’s first ads. Delivery can begin once the campaign has enough credits, the ads have cleared review and a matching placement is available.

## 7. Read the results

Open the campaign in [the portal](/portal) to compare verified views, clicks and spend. The platform charges for verified views. A request for a card by itself does not spend the budget.

## Moving credits between campaigns

Put too much behind one campaign? Move it. You do not have to end the campaign or wait for it to spend out.

1. In [the portal](/portal), open the campaign the credits are in from the sidebar.
2. Under **Move credits to another campaign**, choose where they go and enter an amount, or press **All unspent**.
3. Read the line under the amount - it says what the move does to your balance - then press **Move credits**.

Only unspent budget moves; what a campaign has already spent stays with it. Ended campaigns are not offered on either side, because ending a campaign already returns its unspent budget to your balance.

What happens to your available balance depends on which campaigns are live, because a live campaign's budget is held out of it and a paused one's is not:

- **Live to live:** no change. The credits stay committed, to the other campaign.
- **Live to paused:** the amount comes back to your available balance until you set the other campaign live.
- **Paused to live:** the amount is committed from your available balance, so it has to cover it.
- **Paused to paused:** no change.

## The short version

Set a spending limit, check the card in both themes and follow its status in the portal. For a walkthrough of the placements, read the [advertiser guide](/advertisers/guide).
`,
  },
  {
    slug: "adcode-vs-vs-code-vs-cursor",
    title: "ADCode 2.9, VS Code and Cursor",
    description:
      "Where ADCode matches the big editors, where it differs, and where it deliberately will not compete - written to be argued with.",
    published: "2026-08-23",
    updated: "2026-09-30",
    surface: "docs",
    section: "Comparisons",
    order: 0,
    body: `
People choosing an editor are really choosing a bundle: editing core, language intelligence, AI, and ecosystem. Here is how ADCode stacks up against the two defaults, claimed plainly enough to be checked.

## The editing core

VS Code and ADCode share a heritage: both build on Monaco, the editor component behind vscode.dev. Folding, multi-cursor, minimap, sticky scroll, bracket colourisation, indent guides - the muscle memory transfers one-to-one. Nobody switches editors over these; the differences are elsewhere.

## Language intelligence

All three speak LSP. The difference is philosophy: VS Code routes intelligence through its marketplace extensions, Cursor layers its fork over VS Code's model, and ADCode talks to the language servers already installed on your machine - rust-analyzer, typescript-language-server, whatever your language's docs recommend - plus one config line for anything unusual. You use the exact servers the CLI tools use, with no marketplace deciding what is available.

Debugging tells the same story: ADCode includes a debug adapter client wired for JavaScript, TypeScript, and Python out of the box, and says so honestly for languages it cannot debug rather than showing dead buttons.

## The AI question

This is where the products genuinely diverge:

- **VS Code** offers GitHub Copilot - a limited free tier, paid plans above it - inside the extension model.
- **Cursor** is a subscription product built around hosted models - the bundle IS the business model.
- **ADCode** is bring-your-own: connect Anthropic, OpenAI, Google, any OpenAI-compatible gateway, or a local model via its address. Keys live in your OS keychain, conversations stay in files on your disk, and the memory the assistant keeps is plain markdown you can read and delete. Its agents edit across files, run your tests and keep going until the job is done; several can work at once on the Agents board, and every turn that changed files can be undone.

No vendor lock-in cuts both ways: you manage your own keys and see the provider's raw pricing instead of a bundled margin.

## Privacy posture

All three will tell you they respect privacy; compare the mechanics. ADCode's ad targeting reads 45 compiled-in tags about what is open - no filenames, paths, or contents ever leave the machine, and there is no request field where they could ride along. Chat context stays local unless you connect a cloud provider yourself, and even then it is per-project, reviewable, and clearable.

## Ecosystem

Here VS Code wins and we will say so: hundreds of thousands of extensions beat dozens. ADCode's counter-argument is that the extensions people actually install - formatters, linters, themes, keymaps - are largely built in and on by default. Check what remains of YOUR extension list after subtracting those.

## The part nobody else has

Both other editors are free-or-subscription. ADCode inverts the ledger: a sponsored card appears a few times an hour, at the edge of the window and never in the way of the caret - and half of every advertiser payment lands in YOUR account, on an append-only ledger you can audit row by row. Not a salary - but no other editor pays you anything, and none lets you turn its business model off without losing features.

## The honest scorecard

Choose VS Code for the ecosystem, Cursor for a managed AI experience you pay monthly for. Choose ADCode for built-in tooling with no extension ritual, AI on your own key with no markup, a hard privacy ceiling - and an editor that pays you back for the interruption it asks.
`,
  },
  {
    slug: "every-feature-the-full-tour",
    title: "A tour of the ADCode 2.9 editor",
    description:
      "All twelve feature areas in one walk-through - what each group does, why it exists, and where its documentation lives.",
    published: "2026-08-24",
    surface: "docs",
    section: "Start here",
    order: 2,
    body: `
This tour covers the classic editor. For the current desktop app, start with [your first project in ADCode 3.1](/docs/getting-started-with-adcode).

## Editing

Nineteen pages covering typing itself: suggestions and word completion, multi-cursor and column selection, auto-close and auto-rename of tags, code folding, sticky scroll, indent guides, bracket colours, TODO highlighting, path autocomplete, file templates, and the error lens that puts messages at the end of the line they describe. The theme of the group: helpful by default, one switch each when you disagree. Start with [multi-cursor](/docs/editing-multi-cursor) and [plain-English errors](/docs/editing-plain-english-errors).

## Finding your way

Breadcrumbs, fuzzy file open (Ctrl+P), symbol search (Ctrl+T), global search-and-replace with preview, outline, and go-to-definition that tells you whether an answer was *resolved* by a language server or merely *matched by name*. Navigation answers "where am I" and "where is it" without the mouse.

## Formatting

The built-in formatter, format-on-save, organize-imports-on-save, and live lint diagnostics. Zero configuration: Ctrl+S tidies the file, deferring to your language server when one knows better, and saving unchanged when nothing can.

## Understanding a project

The CSS-aware group: tree lines in the explorer, missing-class detection, unused-selector detection, and the two-way link between style rules and the elements they touch - across HTML, JSX, Vue, Angular, and Handlebars. See [Structure](/docs/structure-popup) for the popup that ties it together.

## Languages

Standards, not forks: the LSP client uses language servers installed on your machine, unknown languages take one config line, tree-sitter parses highlighting properly, and F5 debugs JavaScript, TypeScript, and Python. See [language server intelligence](/docs/language-lsp-client).

## The assistant

Ten pages, one idea: AI on your terms. Connect any major provider, an OpenAI-compatible gateway, or localhost; chat in a dockable widget with searchable local history; inline completion on Tab; memory capture that writes decisions to markdown files in your repo; MCP support so external agents share those notes; and detection that offers the connecting command when an agent starts in your terminal. Begin at [Connect a model](/docs/ai-connect).

## Git

Stage-commit UI, branch switcher, blame, gutter diffs, file timeline, and side-by-side merge conflict resolution with Keep yours / Keep theirs / Keep both buttons. Plain git underneath - the repository stays perfectly portable.

## Your session

Auto-save after a pause, crash recovery that offers unsaved buffers back, local file history separate from git, and full workspace restore. The group whose job is that nothing you type is ever lost.

## The workbench

Real terminals (several, stateful, pointed at your project), the Run button that infers the command, live preview beside your code, keyboard-shortcut editing with conflict warnings, and peer-to-peer collaboration over your local network - no relay server. See the [built-in terminal](/docs/workbench-terminal) and [Run](/docs/workbench-run).

## Appearance

Light, dark, or system-following - accent colour included - plus Comfortable/Compact density. Two switches, applied instantly.

## Ads and earnings

[Sponsored messages](/docs/ads-enabled) and their [frequency](/docs/ads-frequency): the card schedule counted on your machine, the server able to tighten limits but structurally unable to loosen them, and off meaning off. Each verified view pays half the CPM to an append-only ledger.

## Updates

Background downloads applied on reopen, never mid-thought; release notes shown at most once per version and only when worth reading, with security fixes the single exception allowed to hurry.

---

Seventy-two pages later, the pattern should be visible: every feature ships on by default, every default has one switch, and every page says what it costs you. That is deliberate - an editor you can fully understand is an editor you can trust with your work.
`,
  },
  {
    slug: "first-commit-name-and-email",
    title: "Why your first commit asks for your name and email",
    description:
      "Your first commit in ADCode is refused with a message about a name and email. Nothing is broken: git signs every commit with its author, and your machine has never said who you are. Two commands, once, and it never asks again.",
    published: "2026-09-16",
    surface: "docs",
    section: "Start here",
    order: 3,
    related: ["getting-started-with-adcode", "git-stage-commit-ui"],
    body: `
You connected a repository, staged your files, wrote a commit message, pressed Commit - and instead of a commit you got this:

> Git needs a name and email before it can record who made this commit. Open the terminal and run: \`git config --global user.name "Your Name"\` and \`git config --global user.email "you@example.com"\`

Nothing is broken, and nothing you did was wrong. Your commit did not happen, your files are untouched, and your message is still in the box. Git simply refused to record a commit without knowing who made it, and ADCode told you so in plain words rather than git's own four-paragraph lecture. This page is the whole story: why it asks, the two commands that answer it, and the two sibling messages you may meet next.

## Why git wants to know who you are

Every commit carries its author inside it - a name and an email, stamped at the moment it is recorded. That stamp is what makes everything downstream work: blame can say who wrote a line, history can say who made a change, and a hosting site can attach your commits to your profile. Git will not invent an author for you, and it will not record a commit without one. On a machine where git has never been configured - which is every machine on which nobody has committed before - the very first commit always stops here, in every editor and on the command line alike.

## The fix: two commands, once per machine

Open the terminal at the bottom of the ADCode window and run these two lines, with your real details:

    git config --global user.name "Jane Doe"
    git config --global user.email "jane@example.com"

Use the same name and email as your GitHub account and your commits will link to your profile there automatically. Then go back to the Source Control panel and press Commit again. It will succeed.

A few things worth knowing about those commands:

- **They are per-machine, not per-project.** You do this once on each computer you work on, and every repository on that machine is covered. (One project needing a different identity - a work laptop splitting personal and job commits - is what plain \`git config user.name\`, without \`--global\`, inside that project's folder is for.)
- **Check it stuck** with \`git config --global --list\`, which prints every global setting including the two lines you just set.
- **\`--global\` is one word.** If the message reached you through a chat app, the two dashes may have arrived spaced apart as \`-- global\`, which git rejects as an unknown option. Retype it with no space.

## The two messages you may meet next

The identity check is one of three refusals ADCode answers before git gets involved, because git's own answers are written for a command line. If your next attempt still refuses, it is one of these:

**"Nothing is staged yet. Tick the + beside a file to include it in this commit."** - the message was fine and the identity is fine, but no file was selected. Staging is the deliberate step of choosing which changes belong in this commit: click the + beside each file in the Source Control panel, then press Commit. Beginners hit this one constantly, because no other kind of saving asks you to pick files first.

**"A commit needs a message."** - the Commit button was pressed with an empty message box. Write one line saying what this set of changes does; that line is what history shows for it ever after.

## Why ADCode answers instead of git

Git's own reply to a missing identity is four paragraphs ending in two commands - sound advice at a prompt, and close to useless in a window where the person reading it has no prompt in front of them. So ADCode checks with the same mechanism git itself uses, and when there is no identity it names the terminal the editor already ships with, because telling somebody to run a command they have no way to run would be the failure all over again. The commit button stays where it is, the message stays in its box, and the second attempt - two commands later - just works.
`,
  },
];

/** Roughly 220 words a minute, rounded up, minimum one. */
function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).length;
  return Math.max(1, Math.round(words / 220));
}

function hydrate(source: PostSource): Post {
  const post: Post = {
    slug: source.slug,
    title: source.title,
    description: source.description,
    published: source.published,
    readingMinutes: readingMinutes(source.body),
    body: source.body,
    ...(source.surface === undefined ? {} : { surface: source.surface }),
    ...(source.section === undefined ? {} : { section: source.section }),
    ...(source.order === undefined ? {} : { order: source.order }),
    ...(source.related === undefined ? {} : { related: [...source.related] }),
  };
  return source.updated === undefined ? post : { ...post, updated: source.updated };
}

/** What the API returns. Timestamps are millisecond epochs there, ISO dates here. */
interface ApiPost {
  slug: string;
  title: string;
  description: string;
  body: string;
  surface?: unknown;
  section?: unknown;
  order?: unknown;
  related?: unknown;
  publishedAt: number | null;
  updatedAt: number;
}

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

function fromApi(post: ApiPost): Post {
  const published = isoDay(post.publishedAt ?? post.updatedAt);
  const updated = isoDay(post.updatedAt);

  const surface =
    post.surface === "docs" || post.surface === "both" ? post.surface : ("blog" as const);

  const hydrated: Post = {
    slug: post.slug,
    title: post.title,
    description: post.description,
    published,
    readingMinutes: readingMinutes(post.body),
    body: post.body,
    surface,
    ...(typeof post.section === "string" ? { section: post.section } : {}),
    ...(typeof post.order === "number" ? { order: post.order } : {}),
    ...(Array.isArray(post.related)
      ? { related: post.related.filter((one): one is string => typeof one === "string") }
      : {}),
  };

  return updated === published ? hydrated : { ...hydrated, updated };
}

const fileposts = (): Post[] =>
  SOURCES.map(hydrate).sort((a, b) => b.published.localeCompare(a.published));

/**
 * Newest first. The bundled posts are always included; the API adds to them and wins
 * on slug, so a page the admin has edited replaces the one shipped with the build.
 *
 * `surface` filters to one of the two places a page can appear. A page marked `both` is
 * returned by either, which is the point of the setting: one piece of writing, two homes,
 * rather than a copy in each that drifts.
 */
export async function allPosts(options?: { surface?: "blog" | "docs" }): Promise<Post[]> {
  const wanted = options?.surface;
  const onSurface = (post: Post): boolean =>
    wanted === undefined || post.surface === "both" || (post.surface ?? "blog") === wanted;

  try {
    const response = await readApi("/v1/posts", REVALIDATE_SECONDS);
    if (!response.ok) return fileposts().filter(onSurface);

    const body = (await response.json()) as { posts?: ApiPost[] };
    const posts = Array.isArray(body.posts) ? body.posts.map(fromApi) : [];

    /*
     * The bundled writing is always present; the API adds to it and wins on slug.
     *
     * This used to be either/or, with the docs surface deliberately refusing the bundled
     * fallback because the essays were blog-only and would have landed under a reference
     * section. They are filed under real docs sections now - Start here, How ADCode works,
     * Earning and advertising, Comparisons - and either/or meant a reachable API returning
     * nothing for a surface silently withdrew eight published articles from the site.
     *
     * An admin editing a bundled slug still replaces it wholesale, which is what the admin
     * panel is for.
     */
    const merged = new Map(fileposts().map((post) => [post.slug, post]));
    for (const post of posts) merged.set(post.slug, post);

    return [...merged.values()]
      .filter(onSurface)
      .sort((a, b) => b.published.localeCompare(a.published));
  } catch {
    return fileposts().filter(onSurface);
  }
}

export async function getPost(slug: string): Promise<Post | null> {
  try {
    const response = await readApi(`/v1/posts/${encodeURIComponent(slug)}`, REVALIDATE_SECONDS);
    if (response.ok) return fromApi((await response.json()) as ApiPost);
  } catch {
    // Fall through to the bundled posts.
  }

  const found = SOURCES.find((p) => p.slug === slug);
  return found === undefined ? null : hydrate(found);
}
