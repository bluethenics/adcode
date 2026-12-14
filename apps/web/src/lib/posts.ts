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

const SOURCES: readonly PostSource[] = [
  ...WEB_DOCS.map((doc) => ({ ...doc, surface: "docs" as const })),
  ...REPORTS_2026_11,
  {
    slug: "installing-adcode",
    title: "Installing ADCode",
    description:
      "Download ADCode for Windows, macOS or Linux, or install it with one terminal command, and how it updates, what happens when you come from 2.9, and how to remove it.",
    published: "2026-08-30",
    updated: "2026-12-14",
    surface: "docs",
    section: "Start here",
    order: 0,
    related: ["getting-started-with-adcode"],
    body: `
ADCode is free and needs no account to start. This page is the whole of installing it: the download for each system, the terminal alternative, how it updates, what happens when you come from 2.9, and how to remove it.

## Windows

On the [download page](/versions), click **Download for Windows**. Your browser downloads \`ADCode-Setup-x64.exe\`. Open it: it installs for your account, with no administrator rights needed. If you have an older ADCode, it replaces it.

Windows SmartScreen may say it protected your PC. Choose **More info**, then **Run anyway**.

Prefer the **Microsoft Store**? Install ADCode from its [Store page](https://apps.microsoft.com/detail/9MSW2N027GJX). The Store signs the package, so there is no SmartScreen warning, and the Store keeps it updated.

## macOS

There are two disk images on the [download page](/versions): one for Macs with **Apple silicon** (M1 and later) and one for **Intel** Macs. Not sure which you have? Open the Apple menu, then About This Mac, and look at Chip or Processor.

1. Open the disk image and drag ADCode into Applications.
2. Open ADCode. This build is not yet signed by Apple, so the first time macOS stops it.
3. Open System Settings, then Privacy & Security, scroll down to the message about ADCode, and choose **Open Anyway**. On older macOS you can instead right-click ADCode in Applications and choose **Open**.

You only do this once. ADCode opens normally after that.

## Linux

The [download page](/versions) has an **AppImage**, which runs on any 64-bit x86 distribution, and a **.deb** for Debian and Ubuntu.

- **AppImage:** make it executable (\`chmod +x ADCode-x86_64.AppImage\`) and run it.
- **.deb:** open it with your software installer, or run \`sudo apt install ./ADCode-amd64.deb\`.

There is no arm64 Linux build yet.

## Or one terminal command

**Linux**

    curl -fsSL https://adcode.bluethenics.com/install.sh | sh

**Windows**, in PowerShell

    irm https://adcode.bluethenics.com/install.ps1 | iex

The command checks the download against the checksum published with the release before installing it. If that check fails, nothing is installed. On Linux it installs the .deb where your system has dpkg, and the AppImage (as \`~/.local/bin/adcode\`) everywhere else. There is no terminal install for macOS: use the disk image.

## Updating

Installed from the Microsoft Store, ADCode is updated by the Store. Installed any other way, it checks ADCode's GitHub releases by itself, on Windows, macOS and Linux, and offers the new version when it has downloaded. The Mac app is not yet signed by Apple, so an update may not install by itself there; if it does not, download the new disk image and replace ADCode in Applications.

**On ADCode 3.0?** 3.0 shipped without an update feed, so it cannot find 3.1 by itself. Download 3.1 from the [download page](/versions) once and install it over 3.0. From 3.1 on, updates are automatic.

## Coming from ADCode 2.9

ADCode 3 is a new app, and it keeps its data in a new folder. That means:

- **What stays behind:** 2.9's settings, chats and project list. 3.x starts fresh.
- **What comes back:** your earnings, AI credits and invite rewards. They live on your ADCode account, not on your computer.

If ADCode does not sign you in by itself, open Settings, then ADCode account, and sign in with the same Google, GitHub or email account you used in 2.9. Your balance appears as soon as you are signed in.

## Removing it

- **Windows:** Settings, Apps, Installed apps, ADCode, Uninstall.
- **macOS:** drag ADCode from Applications to the Bin.
- **Debian and Ubuntu:** \`sudo apt remove adcode-studio\`
- **AppImage:** delete the file, or \`rm ~/.local/bin/adcode\` if the terminal command put it there.

Your projects and your ADCode account are left alone.

## If something goes wrong

**"is not on your PATH"**: the AppImage installed correctly and your shell cannot find it. Add \`~/.local/bin\` to your PATH, or run it by full path.

**dpkg reports missing dependencies**: the script already runs \`apt-get install -f\` to resolve them. If it still fails, download the AppImage from the [download page](/versions) and run it instead.

**The checksum did not match**: nothing was installed, and this is worth telling us about at [support](/support). It means the file you received was not the file that was published.

**macOS says ADCode cannot be opened**: follow the Open Anyway step above. It appears once, after the first try to open the app.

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

Open the earnings view in the editor, or the dashboard on the web. The rows you see are the rows the system has. The description you read - \`Ad from Vercel, 4.2s\` - is generated once, on the server, and shown identically to you and to us. There is no internal view with different numbers in it.
`,
  },
  {
    slug: "what-an-ad-supported-editor-owes-you",
    title: "What an ad-supported editor owes you",
    description:
      "Four commitments ADCode makes about when ads appear, what leaves your machine, and what you get paid - and how each one is enforced rather than promised.",
    published: "2026-08-18",
    surface: "docs",
    section: "How ADCode works",
    order: 0,
    body: `
"Ad-supported" has earned its reputation. It usually means the product is worse on purpose, and that the thing being sold is you.

We think an ad-supported editor is defensible, but only if it commits to a few things and then actually enforces them. Here is what ADCode commits to.

## 1. Ads stay in the corner, and stay out of the way

A sponsored card appears in the corner of the window while you work. It never takes focus, never covers the editor, and never blocks a keystroke - you can ignore it completely and it will leave on its own.

It does not appear during a debug session, when the window is not focused, in the first minute after launch, or twice in a row without a gap.

That focus rule matters more than it sounds: an ad shown to an unfocused window is one nobody saw, so paying for it would be fraud against the advertiser and showing it would be noise for you. It is simply not served.

These rules are the ones actually evaluated, in a fixed order, in the editor's scheduler - nothing else gates a card, so the list above is the complete answer to "when do ads appear".

## 2. Your code stays on your machine

Targeting uses a closed list of 45 generic tags - the language and framework currently open. \`lang:rust\`. \`fw:react\`. \`tool:docker\`. That is the entire vocabulary, and it cannot be extended by a server response.

File contents, file paths, and project names never leave the machine. Not hashed, not truncated, not "anonymised". They are never sent.

## 3. You get a real share, stated plainly

Advertisers compete in a second-price auction starting at $1.00 per 500 impressions. You get 50% of the winning ad's clearing price, credited to your ledger when the receipt is verified.

At the default cadence of six cards an hour, that is about **$0.024** for an hour of active editing.

We would rather print that number than let you discover it. ADCode is a way to use a capable editor for free with some money coming back. It is not a way to earn a living, and any product in this category telling you otherwise is doing arithmetic it hopes you will not repeat.

## 4. You can turn it down, or off

Cadence is a setting: off, light, standard, or max. Off means no ads and no earnings, and the editor is otherwise identical - no nag screens, no reduced features, no countdown to a paywall.

The server can make the limits *stricter* than your setting. It can never make them looser. A compromised or misconfigured server cannot be used to flood you with ads, because the client refuses any configuration more permissive than the one it shipped with.
`,
  },
  {
    slug: "how-targeting-works-without-reading-your-code",
    title: "How targeting works without reading your code",
    description:
      "Advertisers want to reach Rust developers. ADCode makes that possible with 45 tags and nothing else - no file contents, no paths, no project names.",
    published: "2026-08-18",
    surface: "docs",
    section: "How ADCode works",
    order: 2,
    body: `
An advertiser selling a Postgres product wants to reach people writing backend code, not people writing shaders. That is a reasonable thing to want, and serving it badly is how ad systems end up reading everything.

## The whole vocabulary

ADCode's editor derives tags from what you have open, drawn from a fixed list of 45:

- **Languages** - \`lang:rust\`, \`lang:typescript\`, \`lang:python\`, and 18 more.
- **Frameworks** - \`fw:react\`, \`fw:django\`, \`fw:rails\`, and 8 more.
- **Tools** - \`tool:docker\`, \`tool:cargo\`, \`tool:terraform\`, and 6 more.
- **Platforms** - \`platform:web\`, \`platform:backend\`, \`platform:mobile\`, \`platform:desktop\`.

That is the complete list. It is compiled into the editor, and the server cannot add to it. A tag the server does not recognise is dropped; a tag the *client* does not recognise was never sent.

## What the server receives

A request for an ad contains the tags, whether your theme is light or dark, and how many cards to return. That is all of it.

It does not contain a filename. It does not contain a repository name. It does not contain a line of code, a symbol, an error message, or a commit. There is no field in the request where those could be put.

## Why this is enough

An advertiser targeting \`lang:rust\` reaches people with Rust open. That is a better signal than most ad networks manage from far more invasive collection, because it is *current* - not inferred from browsing history six weeks ago.

The trade-off is that targeting cannot get more specific than the vocabulary allows. An advertiser cannot reach "people whose tests are failing" or "people working on a payments service". We think that ceiling is a feature.

## Verification, not trust

The other half of the system is that an advertiser only pays for a card that was really served and really seen. Every serve writes a record; a receipt that does not match one earns nothing and bills nobody.

That protects the advertiser from paying for fabricated views, and it protects you, because it means the system has no incentive to serve ads it cannot verify.
`,
  },
  {
    slug: "getting-started-with-adcode",
    title: "Getting started with ADCode in five minutes",
    description:
      "From download to a running program: installing ADCode, opening a project, and finding every switch you will actually use. The long version of what the editor shows on first launch.",
    published: "2026-08-20",
    surface: "docs",
    section: "Start here",
    order: 1,
    body: `
ADCode is a full desktop IDE - Monaco editing, real terminals, git, debugging, four ways to connect AI - that funds itself with an occasional sponsored card and pays you half of every advertising dollar. This guide takes you from download to working code, and tells you where everything lives.

## 1. Install it

Run the install command for your system - Windows in PowerShell, Linux in your shell - from the [home page](/) or the [install page](/versions). It detects the right build, verifies it, and installs it. macOS installs are not available yet.

The first launch creates an anonymous account so your earnings have somewhere to go. There is nothing to sign up for, no card to add, and no wizard to click through.

## 2. Open something

Open a folder the way you would expect - File, then Open Folder, or drag one onto the window. Everything restores between sessions: the same folder, the same tabs, the same terminal history. Closing ADCode is safe at any moment; unsaved work is kept and offered back if anything closes unexpectedly.

New file? Known extensions get sensible boilerplate automatically - the doctype for HTML, the main function for C. One Ctrl+Z empties it if you would rather start clean.

## 3. Edit

Most of the editor works with zero configuration because the defaults are the product:

- Suggestions appear as you type; Tab takes one, Escape dismisses the list.
- Format on save is on - Ctrl+S tidies the file first, using your language server when there is one.
- Errors underline themselves while you type, and confusing compiler messages are rewritten into plain English above the original wording.
- Multi-cursor works the way you expect: Ctrl+click places cursors, Ctrl+D grabs the next copy of the selected word.

Every one of these is a switch in Settings, each documented in [the docs](/docs). Nothing requires an extension.

## 4. Run things

The terminal at the bottom is a real shell pointed at your project folder. The Run button above it works out the command from the project's shape - npm, cargo, python - and if a tool is missing it tells you which one and where to get it instead of failing cryptically. For JavaScript, TypeScript, and Python, F5 runs under a real debugger: click left of a line number to set a breakpoint.

## 5. Connect AI (or don't)

The assistant is bring-your-own: Settings, then Connect a model, then pick a provider or paste any OpenAI-compatible address - including a local model on your own machine. Your key is checked before saving and stored in your operating system's keychain. Inline completion and the chat widget both work off whichever model you connected, per project. Skip this entirely and the editor loses nothing.

## 6. Let it pay you back

A sponsored card appears occasionally in the corner. It never takes the caret, never steals focus, and never blocks what you are typing - it animates in at the edge and dismisses itself after eight seconds, or the moment you close it. It stays away entirely while you are debugging, and while your editor is not the window in front. Each verified view credits half the advertiser's payment to [your ledger](/dashboard), visible to six decimals, row by row. Standard cadence is at most one card per ten minutes. Turn the frequency down, or turn ads off completely, and the editor does not change in any other way.

## Where to go next

Every feature has its own page in [the documentation](/docs), each with steps, benefits, and an honest note on how it compares. The sidebar groups them the way Settings does, so the page about a switch is always findable from the switch itself.
`,
  },
  {
    slug: "how-you-get-paid-step-by-step",
    title: "How you get paid, step by step",
    description:
      "The complete journey of one advertising dollar: serve, view, receipt, ledger row, balance - with the exact numbers at every step.",
    published: "2026-08-21",
    surface: "docs",
    section: "Earning and advertising",
    order: 0,
    body: `
The earnings system sounds like marketing until you trace one real payment through it. Here is the whole path, with the arithmetic shown along the way.

## The numbers up front

Advertisers set a maximum bid per 500 impressions and compete in a **second-price auction** with a **$1.00 per 500 impression floor**. You receive **50% of the clearing price** for each verified view. The exact amount varies with live demand and is recorded on your ledger.

## Step 1: the editor asks for a card

Every so often - never while debugging, and never when your editor is not the window in front - the editor requests a card matching the generic tags of what you have open. That request contains tags like \`lang:rust\` and whether your theme is dark. No filenames, no code, no paths: those fields do not exist in the request.

## Step 2: the server serves, and writes it down

The server picks a campaign whose targeting matches, serves the card, and records the serve. This record is what makes verification possible later - a receipt that does not match a recorded serve earns nothing and bills nobody.

## Step 3: you see the card, and a receipt comes back

The card sits in the corner for a few seconds. When the viewing conditions are verified, your editor sends a receipt referencing the serve. Matching receipts are what convert a served card into a paid impression - fabricated ones are worth exactly nothing, which removes any incentive to fabricate them.

## Step 4: the ledger gets a row

The moment the receipt verifies, two things happen atomically: the advertiser's budget decreases, and your ledger gains a row crediting your half. The row carries the exact amount to six decimals and joins an append-only list - rows are never edited or deleted, only added to. Corrections arrive as new reversal rows that point at what they reversed, so nothing disappears quietly.

Your balance is not an authority that happens to have history; it is the sum of the rows. If the cached total and the rows ever disagree, the rows win.

## Step 5: watch it happen

Two windows show the same truth:

- In the editor, the earnings view shows your balance and recent rows.
- On the web, [your dashboard](/dashboard) shows available and lifetime totals plus the full ledger, paged through 25 rows at a time.

Administrators can read your ledger under audit - and their reading writes its own audit row. There is no internal view with different numbers.

## Step 6: control the trade-off

Settings gives you the dial: Off, Light, Standard, or Max. Standard means at most one card per 30 minutes and eight a day, counted on your machine. The server may make limits stricter than your setting - it is structurally unable to loosen them. Turning ads off changes nothing else about the editor: same features, no nag screens.

## What it adds up to

ADCode is not a salary. It is a capable editor whose price is a few small cards an hour, refunded to you at half rate, on a ledger you can check line by line. Any product telling you more is doing arithmetic it hopes you will not repeat.
`,
  },
  {
    slug: "publish-your-first-campaign-in-ten-minutes",
    title: "Publish your first campaign in ten minutes",
    description:
      "Pick an audience and regions, write the ad, set a budget, review it in place, fund it, go live - the whole advertiser flow, with what each step costs and when.",
    published: "2026-08-22",
    updated: "2026-11-18",
    surface: "docs",
    section: "Earning and advertising",
    order: 1,
    body: `
Advertising in ADCode buys verified attention from developers in their actual work environment - a small card in the corner of the editor, matched against what they currently have open. Here is the entire process, start to live.

## Step 1: open the builder

Go straight to [New campaign](/portal/campaigns/new). You do not need an account to start: the four steps are saved in your browser tab, and you sign in only on the last one, to launch. Your advertiser account is created then, named after your brand.

## Step 2: choose the audience

Pick **Every developer**, or **Developers in your stack** and tick the languages (\`lang:rust\`), frameworks (\`fw:react\`), tools (\`tool:docker\`) and platforms (\`platform:backend\`) your product is for. There are 45 tags and that is all of them - targeting is based on what is open in the editor right now, not browsing history.

Then choose **Worldwide** or **Chosen countries**. Region shortcuts (North America, the European Union, India and South Asia, and more) select their countries in one click, and a search adds any other country, up to 60. The country comes from the connection at ADCode's edge for that one ad request and is never stored. Stack and region combine: a campaign for Rust in Germany serves only to Rust developers in Germany.

## Step 3: write the ad

Enter the https address people land on, your brand name and your logo, then one line of up to 80 characters and an optional supporting line. **Add another version** gives you up to three messages that share the budget and rotate. The live preview beside the form is the card at the size developers see it.

## Step 4: set the budget

Choose a total budget from $1 and a maximum bid of at least $1.00 per 500 verified views. A second-price auction decides what winning views actually cost, and half of that clearing price goes to the developer. The panel beside the form shows how many verified views the budget buys: all blocks at your bid at one end, all at the floor at the other.

## Step 5: review and launch

**Your campaign is ready** shows the brand, link, budget, audience and regions, the views and clicks the budget buys, and every version of the ad in the desktop app and the browser editor. **Edit** goes back; **Launch campaign** creates the campaign and its ads. Automated checks (https-only links, raster-only artwork, size and length limits) run on submit - there is no review queue, and abuse is removed after the fact.

## Step 6: fund it and go live

If your balance already covers the budget, the campaign is live the moment you launch. Otherwise its page says **Waiting for credits** with a button for exactly the amount missing, which opens [Billing](/portal/billing) with that amount filled in. You pay the payment provider directly, and the campaign goes live by itself once the credits land. From that moment:

- Cards serve only into matching, focused, non-working moments - the same respect rules users get.
- Every serve is recorded, and a view bills only when its receipt matches a record.
- Views, clicks, click rate and spend update on the campaign page as receipts verify.

## Step 7: read the results honestly

Reporting is aggregate: impressions, clicks, and spend per campaign and creative. Because billing follows verified receipts, the numbers reflect attention that actually happened - if a card was served to nobody, it cost nobody anything.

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

Create the campaign (account included), target from 45 tags, pay per thousand real views, stop the moment the budget is gone. Half of every payment goes to the developer - which is exactly why they leave the cards switched on.
`,
  },
  {
    slug: "adcode-vs-vs-code-vs-cursor",
    title: "ADCode vs VS Code vs Cursor: an honest comparison",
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
    title: "Every feature, explained: the full ADCode tour",
    description:
      "All twelve feature areas in one walk-through - what each group does, why it exists, and where its documentation lives.",
    published: "2026-08-24",
    surface: "docs",
    section: "Start here",
    order: 2,
    body: `
ADCode documents every switch it has - seventy-plus pages in [the docs](/docs), each with steps, benefits, and a comparison. This tour walks the twelve groups in the order the settings do, so you know what exists before you need it.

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
