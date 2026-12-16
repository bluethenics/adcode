import { AdvertiserCallout } from "@/components/advertisers/AdvertiserCallout";
import type { Metadata } from "next";
import { renderMarkdown } from "@/lib/markdown";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbs } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { PRIVACY_UPDATED } from "@/lib/legal";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: "Privacy",
  socialTitle: "ADCode privacy, data sharing and your settings",
  description:
    "See what ADCode 3.1 sends for AI, sponsored cards and usage reports, how older versions differ and where to change your settings.",
});

const UPDATED = PRIVACY_UPDATED.iso;
/*
 * Written out rather than formatted, and kept beside the machine-readable date.
 *
 * These two had drifted: `dateTime` said the 28th while the words said "18 August". On a
 * document whose whole job is to record what was true and when, the date is the one field
 * that must not be able to disagree with itself.
 */
const UPDATED_LABEL = PRIVACY_UPDATED.label;

/*
 * Written against what the code does, not against a template.
 *
 * Every claim here is checkable in the repository: the tag vocabulary is a constant, the
 * serve request has no field for a filename, and the report payload is built in one
 * function. If the code changes, this page is wrong and has to change with it.
 */
const BODY = `
This explains what ADCode collects, what it does not, and why. It covers the ADCode apps and this website.

## The short version

- **In ADCode 3.1 for desktop, sponsored cards can match the current local project.** ADCode does not send your prompts, replies, source code, filenames, paths or project names to choose these cards. You can turn off project matching or all sponsored cards in **Settings → ADCode account → Sponsored cards**.
- **Older versions and the classic web editor work differently.** If sponsored cards under AI replies are on, ad partners may receive your message and the assistant's reply, including any code they contain. See [cards under AI replies](#sponsored-cards).
- **Dictation** uses the [transcription destination you select](#voice-input). Enabling cleanup can send draft text to a separate model.
- **Team on GitHub** shares activity and notes with everyone who can read the repository. See [what teammates can see](#team-access).
- **AI requests** may include prompts, files or source text. Which provider receives them depends on the route you choose.
- **An anonymous account** is created automatically. You can choose to add an email address or sign in.
- We do not sell personal data. You can change [usage reporting](#usage-statistics) separately from sponsored cards.

## What the app sends

### Sponsored cards in ADCode 3.1 for desktop {#desktop-cards}

Cards start on at the Standard frequency for a new installation. In **Settings → ADCode account**, switch off **Sponsored cards** or select **Off** under **How often**. You can turn cards back on there. Turning them off leaves chat, AI features and service notices available.

With **Match cards to this project** on, the app checks how the current local project is set up. It picks broad tags from a fixed list on your device. Tags can describe a project type (web, mobile, desktop or backend), a language, a framework or a tool. Switching between individual source files does not change the targeting.

Turn off **Match cards to this project** to omit project tags. General cards can still appear. A campaign that targets a project needs at least one matching tag.

A card request sends ADCode any selected tags, your theme and the number of cards requested. An account token authenticates the request. ADCode can use the country reported by Cloudflare for this request to select a campaign. This country can reflect a VPN or proxy.

ADCode serves a campaign booked directly with us, one of ADCode's own cards or no card. The 3.1 desktop does not ask an external ad network to fill an empty slot. It does not use the chat cards or partner notifications described below.

A receipt tells ADCode which card you saw, when it appeared, how long it was visible, whether you clicked or dismissed it and which theme was active. We use these records to verify views and calculate earnings. Switching off cards stops new cards. Receipts already waiting to be sent can still be processed.

If you follow a link, the destination site receives your browser request, including your IP address. For campaigns that measure conversions, ADCode can add a random click ID to the link so the advertiser can report what happened after a click.

### Cards in older desktop versions

Older versions can also request a card using general tags. If no direct campaign matches, our server may ask configured ad networks for a card. They can receive the tags, including an approximate country, the theme and a request ID. The request does not contain your conversation or account ID. A network can also receive a reference to its card and an event ID to verify a view or click.

### Cards under AI replies in older versions and the classic web editor {#sponsored-cards}

**Settings → Ads → Sponsored cards under AI replies** controls these cards. They are on by default in the 2.x editor from 2.5.1. The editor shows a notice when it enables them. Switching off sponsored messages altogether also stops these cards. This applies to a card under the computer's reply when using the older Phone link.

The editor can show one card for a reply. Which partners it asks depends on the placement and the connections our administrators have enabled. If the first partner has no card, another may receive the same exchange. Your message and the reply can both contain code or other private information.

- **Zeekend** can receive the message, reply, a conversation identifier derived by ADCode, the turn number, the placement and the available width. A request from the card page also gives Zeekend your IP address and browser information.
- **Imprezia** can receive the message, reply, a derived conversation identifier, the placement, device and frame information, your IP address and the browser's user-agent string. Our server relays the request and adds ADCode's key. Imprezia may pass information to advertisers and exchanges that bid for the card.
- **Gravity** was turned off on 3 December 2026. While enabled, it could receive your message, the previous reply, derived account and conversation identifiers, the device type, operating system, IP address and user-agent string. Its code displayed the card and counted views and clicks.
- **ADtention** can show a sponsored line while the assistant is working. The editor uses your message and top-level filenames locally to pick a category such as web or data. The server sends the category, publisher ID and a one-time number to ADtention. This request excludes your message, files, account and IP address. ADCode counts clicks and the link opens through ADtention.

Partner code runs inside a separate card page to display cards and measure views and clicks. For earnings, the app reports the card ID to ADCode with your account. We can use the country Cloudflare reports for your connection to choose the rate. We keep the rate with the payment. Daily limits can apply across partners.

### Sponsored notifications in older versions {#partner-notifications}

ADCode 2.6.6 and later do not request partner notifications. Versions 2.6.1 through 2.6.5 can still send a short question naming open languages to ADCode's card page, which rejects that request. Earlier versions supported partner notifications under **Settings → Ads**. This is separate from messages from ADCode's own advertisers.

### Invites

Opening **Invite and earn** asks ADCode for your invite code. The service creates a random one for your account the first time.

**In ADCode 3.1 for desktop**, paste a code or link into **Were you invited?** and choose **Add**. The app sends the code to ADCode with your authenticated request. It does not scan your clipboard for invites or send a list of previous accounts. Choosing **Copy link** writes your own link to the clipboard.

**In the 2.9 editor**, the app looks at the clipboard locally on first launch and when you open **Invite & earn** with a new account. If it finds an ADCode invite, it sends the code to connect the accounts. It ignores other clipboard contents. A claim can include identifiers of ADCode accounts previously used on that computer to prevent self-referrals.

### When you send feedback

If you use the feedback button, we receive what you typed, the app version and your operating system. In ADCode 3.1 you can also choose to include the diagnostic summary shown in the form. It contains the app and system architecture, update channel and status, model service availability and model count. This option starts off. Copying or saving the summary locally does not send it to us. ADCode does not automatically attach log files, paths or chats.

### Help improve ADCode (usage statistics and retention) {#usage-statistics}

In ADCode 3.1, **Settings → ADCode account → Help improve ADCode** starts on unless you previously turned it off. Turning it off stops the desktop from sending the usage data described here and discards pending reports. It does not affect sponsored card receipts, messages you send to support or the separate setting under About.

**Activity and reliability in 3.1.** ADCode reports daily active time and session counts with your ADCode account ID. Active time includes periods when the app is in focus and you have recently used the computer. It also sends daily counts of browser and computer tools, and the model name, outcome and duration of requests to ADCode models. Tool totals and model outcomes are stored without your account ID.

**Feature counts in ADCode 2.9.** The switch is in **Settings → Privacy**. The editor sends daily counts for commands, pages, plugin installations and add-ons. The service stores these totals without your account.

**Retention signals** are linked to your ADCode account ID, including when you use an anonymous account. They help us understand where people stop using ADCode and what went wrong. Each signal uses a fixed event name and a time. Some also include a fixed code or duration. The events vary by version.

- moments of use: first launch, signing in (and with Google, GitHub or a password), opening a project, the first AI message, the first AI answer that worked, the first AI edit applied, opening a preview, each day you use ADCode, the app version, and how each session ended (quit, restart to update, or never quit);
- how you got started: which ADCode it is (the desktop app or the browser editor); connecting your own model, as a kind only (an API key, or a model on your computer) and whether it failed; running an agent (Run in parallel, or a CLI agent by name); and the features you use, by the fixed name of the feature in ADCode's feature list, counted when you run one of its commands yourself - each at most once per launch, never the key, the provider or what the feature was used on;
- what went wrong: an AI request that failed, with a fixed error word such as \`auth\`, \`network\` or \`rate_limit\`; a CLI agent (Claude Code, Codex, OpenCode, Gemini CLI or Freebuff) that failed, was signed out, was missing or stopped part way; a limit screen and its kind (daily, tokens, credits, plan); "No API key"; a sign-in that failed or was needed; a first answer slower than 20 seconds; a cancelled request; a crash or a window crash and its kind; and a failed update and its stage.

These signals **never include** code, file contents, prompts, AI replies, chat text, file or folder names, paths, project names, provider error messages, or anything you typed. The server refuses any name or code not on its list. Raw signals are kept for 90 days; per-account totals (first and last time of each event, counts, the last error word and how the last session ended) and per-day counts remain, for at most 400 days for the daily counts. Administrators see them in an internal retention report.

### ADCode 3 usage stats {#usage-stats-3}

ADCode 3 has its own switch, **Settings → About → Share anonymous usage stats**, on by default. While it is on, the app sends anonymous counts: which coding agent and model handled each request (such as Claude, Codex or OpenCode; a custom or self-hosted model is reported only as \`custom\` with the agent), its token counts, how long it took and whether it failed; which ADCode features you use; agent tool calls that fail or hand work to another agent; whether a message came from the desktop, browser or phone app; the app version and operating system; and an install identifier made from a random value and hashed before it leaves your computer, not linked to your account.

These stats **never include** prompts, replies, code, file or folder names, paths, project names or your account. Our service keeps only daily totals per agent, model and feature, plus which hashed install identifiers were active on a day, so administrators can count installs without knowing whose they are. Install-days are deleted after 400 days and daily totals after two years. Turning the switch off stops sending at once. Setting the \`DO_NOT_TRACK\` environment variable, or \`ADCODE_TELEMETRY_ENABLED=false\`, also turns it off.

### Dictation in ADCode 3.1 {#voice-input}

Check **Settings → Voice → Transcribe with** before you record. A local model processes audio on the computer where it runs. Selecting a connected computer sends audio to that host over your authenticated connection. With a cloud transcription service, the selected environment forwards the recording to the provider.

ADCode saves your personal dictionary on this device. The computer handling transcription can receive personal and project terms, their aliases and the project name. Some cloud providers receive terms and the project name as spelling hints. Entries you save in a shared environment or project dictionary are available to other people who use it.

With **Streaming transcription**, supported models show words in chat while you speak. Your selected speech destination stays the same. Editing a word in the live transcript skips automatic cleanup for that recording. **Esc** discards the recording and your corrections.

If transcription fails, the desktop can keep the recording for **Retry**. Dismissing the error discards that copy. **Clean up transcripts** starts off. If you turn it on, the cleanup model receives the transcript and nearby draft text for recordings you leave unedited, even when you transcribed locally. Cleanup does not receive the audio.

Choose **Stop** to review the draft before sending it. Pressing **Send** while recording submits the result once transcription finishes. [Set up dictation or turn it off](/docs/adcode-3-voice-input).

### Team and connected devices in ADCode 3.1 {#team-access}

When you enable **Team on GitHub** and join a project, ADCode writes team activity to the repository's \`adcode-team\` branch. This can include your display name, the first line of a request, a short task summary, changed filenames and notes. **Anyone who can read the repository can see this material**, including notes addressed to one teammate. A public repository may be readable by anyone. [Review what you share before joining](/docs/adcode-3-team-on-github).

A paired browser or phone connects to the host you authorize. Keep the pairing code private. Remove a device in **Settings → Sharing & access → Authorized clients** to revoke its connection. A provider login you add in **Settings → Providers** belongs to the selected environment. Check the computer and account before [starting a thread with a provider](/docs/adcode-3-multiple-accounts).

### AI features

Heabsy-hosted routes include both models served on Heabsy hardware and partner-hosted models, labelled “Heabsy partner” in the model picker. Partner-hosted models do not carry Heabsy’s own-hardware zero-retention guarantee and may process data outside the EEA. Choose a model whose provider terms fit your data.

You choose included AI when available, a provider using your own API key, or a local model. Chat and agent tools can send your prompt, relevant source text, and tool results to the chosen provider so it can answer or edit your project. Automatic inline completion sends bounded text around the cursor (up to 6,000 characters before it and 2,000 after it), the language, and a small output allowance; it does not send the file path. You can turn inline completion off in Settings.

With your own key, AI traffic goes directly from the desktop app to the selected provider. With included AI, prompts, source context and tool results pass through ADCode's dedicated AI relay to the provider identified on the selected model (Tagflow AI, Heabsy, OpenAI, Gemini, Groq, OpenRouter, or another provider named on that model), under that provider's terms and privacy policy. This route uses a server-side provider key and requires a verified account. The relay stores daily request and token counts, estimated spending, reservations for active requests, and allowance settings by account so it can enforce shared limits. Administrators can view those counts and change allowances. It does not store prompts or replies in the server database, and AI content is not used by the advertising pipeline.

When you use live GitHub project sharing in the classic editor, project file content, cursors, participant display names and guest AI file-tool requests pass through ADCode’s encrypted collaboration relay to the host and invited teammates. The host keeps the project files and controls read or edit access. Sessions expire after 24 hours and end when the host disconnects. The relay stores session credentials and expiry, and does not persist source files or log message bodies. GitHub credentials are not included in invitations. Fixed app events, such as opening the Discord invite, joining a shared project, waiting for an AI retry or cancelling a task, are recorded as names, times and counts without project content.

For included AI reporting, the relay also records the account identifier, request identifier, model and provider revision, request times, token counts, estimated cost, workload type, response speed, generated tool-call counts, outcome and a fixed error category. It does not record tool arguments, file paths or raw provider errors. Administrators use this metadata to prepare aggregate reports on demand, usage, reliability and performance for model providers. Those reports exclude account identifiers and conversation content.

Audience reports include the approximate country of an AI request's network connection, supplied by Cloudflare. This is not verified residence and can be affected by VPNs or proxies. This reporting system does not store IP addresses or precise location. The desktop also reports its operating system and a fixed assistant category (such as Reviewer or Tester), with custom agents grouped as Custom agent. Custom agent names, instructions and conversation text are not used to classify audience or purpose.

In AI usage → About your AI use, you can optionally provide your role, coding experience and main purpose for using included AI, and expressly choose to include these in aggregate provider reports. These fields are not inferred from your work. Your current choices classify your account in reports, including historical periods. You can update them or remove your profile in the same form; future generated reports then reflect the change. Copies already downloaded cannot be recalled. Missing information is reported as unknown.

You can voluntarily rate an included AI response and submit a category and comment. Feedback is linked to that response and your account so a rating can be updated or removed. Ratings contribute to aggregate statistics. Comments are shared in provider reports only when you explicitly check the sharing option; it is off by default. No conversation or project files are attached to model feedback. Avoid including private information in a comment you choose to share.

ADCode keeps task sandboxes, rollback checkpoints, schedules, and operational traces locally. Traces describe actions and outcomes rather than storing a provider's private reasoning, and common credential shapes are redacted. ADCode also skips inline completion for common credential files, but you should still review what you ask any AI provider to read. Clearing local AI usage history does not clear your server-enforced Tagflow allowance.

## Identity

When the editor needs an account and you have no existing sign-in, it creates an **anonymous account** through Firebase Authentication. It starts without an email address, name or password. ADCode uses this account to credit earnings and, when the relevant settings are on, record activity and retention events. A 3.1 upgrade can keep an existing account.

If you later choose to withdraw money, you can attach an email address to that same account — an address the provider has confirmed, which is a condition of being paid. Your existing balance carries over because it is the same account, not a new one.

## What we store

- Your anonymous account identifier, and when it was created.
- Your ledger: one row per credit, reversal, adjustment, or withdrawal, with the amount and a short description.
- Records of ads served to you, kept briefly, so a receipt can be checked against a real serve.
- Feedback you send, if you send any.
- Included AI usage counts, account allowances and model-level operational metadata, if you use that service; no AI prompt or reply text is stored in its accounting or reporting tables.
- **If you use invites:** your invite code, which code you joined with and when, and who joined with yours - the record your invite earnings are worked out from. Your invite page shows your first name only if you allow it, which you can turn off in Invite & earn. People you invite see that name, if shown; you see how many people joined and used ADCode, never who they are.
- **If, and only if, you ask to be paid:** the payout details you enter — the full name on the receiving account, the country and currency, and either the email address on your Wise account or the bank details you give us. We store them so a person can make the transfer, and a copy is attached to each request so that editing your details later cannot redirect a payment already in progress. You can change or clear them at any time from the Payouts tab.

## The web version

ADCode on the web (web.bluethenics.com) runs the same assistant in a **private cloud workspace** for each signed-in person: a small Linux computer on Cloudflare that only your account can reach.

- **What it holds:** your projects, your conversations with the assistant, your ADCode settings, and any API keys you save. Saved keys and a GitHub connection are encrypted with a key that is unique to you and kept separately from your files.
- **When it sleeps:** a few minutes after you stop using it, your workspace is saved as one compressed archive in Cloudflare R2 storage and the computer stops. It is restored from that archive the next time you open the web version. We keep your three most recent archives.
- **Previews** of the apps you build are reachable only from your own signed-in browser.
- **Sign-in** uses the same Firebase account as the desktop app and this website: Google, GitHub, or email and password. The web version requires one; it does not create anonymous accounts.
- **Usage:** we record how many minutes your workspace runs each day, to apply the daily allowance, and an estimate of what running it costs us.
- **Download and delete:** the Cloud workspace panel downloads any project, and Delete my cloud workspace removes every project, conversation and archive straight away. Your account and earnings are not affected.

We do not read your projects or conversations, use them to train models, or show them to advertisers. The assistant's requests to an AI provider work as described under AI features above.

## Cookies and analytics

This website runs **no third-party analytics or advertising scripts**. Fonts are served from this site's own domain rather than a font CDN.

If you allow website analytics, we send measurements to our own service: page paths without query strings, traffic source or referring hostname, campaign labels, broad device category, page speed, visible engagement time, scroll milestones, browser error counts, and actions such as pressing Open ADCode in browser or Get the desktop app (with which button it was), copying an install command, signing in, or creating a campaign. Our service adds the country your connection comes from, as Cloudflare reports it (two letters), to each measurement; it is never sent by your browser. We do not collect form contents, passwords, payment details, account identifiers, error messages, or session recordings through analytics. Admin pages are excluded.

Your choice is saved in local storage. An anonymous session identifier and campaign attribution are saved in session storage, with a new session after 30 minutes of inactivity. Analytics sets no cookies. You can change your choice using **Analytics preferences** at the bottom of the site. Declining stops future collection and clears the session identifier; previously collected events are not linked to your account. We also respect Do Not Track and Global Privacy Control browser signals.

Website measurements are stored in our Supabase database and shown as aggregate reports to authorised administrators. Our hosting infrastructure necessarily receives network requests; the analytics event records do not contain IP addresses or full user-agent strings.

An invite page remembers its code in this browser's local storage for 30 days, so that signing in to the dashboard or signing up as an advertiser credits whoever invited you. It is removed once it has been used. It is not analytics and is not sent anywhere until you sign in or sign up.

The signed-in areas — the dashboard, advertiser portal, and admin panel — use a session cookie strictly to keep you signed in.

In the advertiser portal we record, against the advertiser account, when a campaign is paused, set live again or ended, when budget is moved between campaigns, and the reason you tap when you pause, if you choose one. We count these across advertisers to see what makes campaigns stop. They are not shared with anyone.

## Optional product emails

Product updates (new releases and new docs), project ideas, and reminders after time away are optional. So are status emails, which tell you when free AI has an outage and when it is fixed, and model emails, which tell you when a new free model arrives and how the included models have been performing. They are three separate checkboxes in [your dashboard](/dashboard#email-preferences), and all start unchecked. A verified account email is required, and creating an account does not subscribe you to any of them.

If you send a report from the app, a person on the team may answer it by email at your account's address. That reply is about your report only; it is not a newsletter and does not subscribe you to anything. Replies are recorded with the report.

For subscribers, we store the email preference, consent date and wording version, and the most recent account or editor activity time. We use those records to choose reminders and stop follow-ups when you return. We also keep delivery status and opt-out, bounce, or complaint records so that we can avoid unwanted email.

Resend delivers these messages. It receives the recipient email address and the email content and reports delivery events. We do not send Resend your source code, prompts, projects, or earnings details. Email open and click tracking are disabled; links can contain general campaign labels without an account identifier.

Every product email includes an unsubscribe link that works without signing in. You can also change your preference in the dashboard. Unsubscribing stops future product emails, reminders, status emails and model emails without changing your ADCode account or service notices. A status email's own link stops only status emails, and a model email's own link stops only model emails.

### Status alerts without an account

The [status page](/status#subscribe) lets anyone ask for email alerts, with no ADCode account: when an included AI model degrades, fails, or is back to normal, and incident updates if you choose them. We store the address, which of the two lists you chose, when you asked and confirmed, and a count of confirmation emails sent to it, so the form cannot be used to flood someone. Nothing but one confirmation email is sent until you click it; an unconfirmed address is never put on a list. A one-way hash of the network address that submitted the form counts attempts in ten-minute windows to limit repeats; it is not stored with the email address.

Alerts come from noreply@bluethenics.com through Resend, on the same terms as above, and each one has a one-click unsubscribe. Unsubscribing takes the address off both lists. A bounce or spam complaint does the same and adds the address to the suppression list.

When ADCode asks you to verify your email before using free AI, ADCode sends a verification link through Resend from adcode@bluethenics.com. We store a one-way hash of the single-use code, the account and address it verifies, and its expiry. The link expires after one hour, and opening it shows a confirmation button before anything changes. Resends are limited to prevent repeated messages. Firebase still handles sign-in and may also send its own authentication emails.

## Sharing

ADCode 3.1 desktop uses the [direct card service](#desktop-cards). Advertisers see campaign totals such as views and clicks. A visit to their site can also include the click ID described above. The [older chat card service](#sponsored-cards) can share conversation content with enabled partners. Turn off the relevant card setting on each device or editor you use.

We use Google Cloud and Firebase to run the service, Dodo Payments to take payments from advertisers, and Wise to send withdrawals. Wise receives payout details and the amount.

## Your choices

- **In 3.1 desktop**, open **Settings → ADCode account → Sponsored cards**. Turn off **Match cards to this project** to keep general cards, or turn off **Sponsored cards** to stop them all.
- **In 2.x or the classic web editor**, turn off **Sponsored cards under AI replies** in **Settings → Ads** to keep conversations out of partner requests. Choose **Off** for the ad frequency to stop sponsored messages.
- **Turn off usage statistics and retention signals.** In 3.1, turn off **Help improve ADCode** in **Settings → ADCode account** and **Share anonymous usage stats** in **Settings → About**. In 2.9, find **Help improve ADCode** in **Settings → Privacy**.
- **Delete your account yourself.** In the desktop app choose Delete account… on the account button; on the website, Delete account at the end of your account page; in the web version, the Delete account tab of Your account. It shows what you would lose first and asks you to type DELETE (and to sign in again if your last sign-in is more than five minutes old). What happens is described under [Deleting your account](#deleting-your-account).
- **Ask for your data or its deletion.** Write to adcode.support@gmail.com - for a copy of your data, or to delete an account you can no longer sign in to (a banned account is deleted this way too).

## Deleting your account {#deleting-your-account}

When you delete your account, in this order:

1. **Your plan stops renewing** at Dodo Payments, so you are not charged again. The time already paid for is not refunded. If this step fails, nothing is deleted.
2. **Shared projects and published work.** A shared project with other members passes to the member who joined first; you are removed from it, and the messages you posted stay for the others, shown as "Former member" with no account identifier. A shared project only you are in is deleted with its chat. Plugins and artifacts you published are deleted, along with their versions, stars and live rooms; copies other people already installed stay on their computers. Your phone pairing is ended. Improvements you sent to other people's artifacts stay, credited to "Former member". If this step fails, nothing else is deleted.
3. **Deleted from our database, in one step:** your email address, name and photo; coding activity, milestones and retention signals; included-AI usage, limits, feedback and invites; email preferences and queued emails; bug reports and the replies to them; payout (bank) details; serve records and request counts; email-verification records. An advertiser account only you own is suspended and its campaigns end; one shared with others stays with them.
4. **Kept, with nothing that names you:** the earnings ledger, receipts, payment and credit orders, subscriptions, AI credit and token ledgers, earnings conversions, referral shares, earnings reviews and withdrawals. Bookkeeping law and refund or chargeback disputes require these. They keep an account number that no longer leads to anyone; names, email addresses and bank details are removed from them. Unpaid earnings are forfeited by a final ledger entry, and AI credits, tokens and an unspent advertiser balance are not refunded. An administrators' audit line records that the account was deleted, and when.
5. **Your sign-in is deleted** from Firebase Authentication. An account that was never linked to Google, GitHub or an email holds no name or address there; if its sign-in record cannot be deleted it is removed by Firebase's clean-up of unused anonymous accounts.

Afterwards you are signed out. You can also clear ADCode's data on that computer or in that browser - settings, chat history, caches and saved keys; your project folders are never touched. Deletion is refused while a withdrawal is on its way to you (so it is not lost) and for administrator accounts. Records our payment providers (Dodo Payments, Wise) keep of payments they handled are governed by their own policies. A live room you joined in someone else's project can keep showing your display name until that room is next reset.

## Retention

Ledger rows are kept as long as the account exists, because they are the record of what you were paid, and after it is deleted without your name or email (see above). Serve records expire automatically within hours. General support feedback is kept until it is resolved. Included AI reporting metadata is retained for usage and reliability reporting; it has no automatic expiry at present. Model feedback remains until its rating is removed or you request its deletion. You can request deletion of included AI reporting metadata through the contact below. A web version workspace that nobody opens for 90 days is deleted, archives and all. Raw retention signals from Help improve ADCode are deleted after 90 days; per-account totals remain while the account exists and are removed with it on request, and per-day counts are deleted after 400 days.

Email preference and delivery records are linked to the account and removed when the account is deleted. Suppression addresses are retained to honour opt-outs and avoid sending to addresses that bounce or complain. These email records currently have no automatic expiry.

## Children

ADCode is not directed at children under 13, and we do not knowingly create accounts for them. Earning or withdrawing money requires being 18 or older; see the [terms](/terms).

## Changes

If this policy changes in a way that affects what is collected, the date at the top of this page changes and the change is announced in the [release notes](/versions) rather than made quietly.

## Contact

For anything about your data - a copy of it, a correction, or its deletion - write to adcode.support@gmail.com.
`;

export default function PrivacyPage() {
  return (
    <>
      <JsonLd
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "Privacy", path: "/privacy" },
        ])}
      />

      <section className="band">
        <div className="wrap">
          <header className="page-header">
            <p className="eyebrow">Privacy</p>
            <h1 style={{ fontSize: "clamp(30px, 4.2vw, 46px)" }}>What we collect, and what we never do.</h1>
            <p className="mono" style={{ marginTop: 16, fontSize: 13, color: "var(--faint)" }}>
              Last updated <time dateTime={UPDATED}>{UPDATED_LABEL}</time>
            </p>
          </header>

          <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(BODY) }} />
          <AdvertiserCallout topic="legal" />
        </div>
      </section>
    </>
  );
}
