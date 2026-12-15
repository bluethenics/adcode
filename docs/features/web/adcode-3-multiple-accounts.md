---
slug: adcode-3-multiple-accounts
title: Use two Codex or Claude Code accounts in ADCode
description: Add separate work and personal logins, choose the right account for each chat, check plan limits and recover a thread after a sign-out.
section: ADCode 3
published: 2026-12-15
order: 14
related: adcode-3-usage-limits, multi-agent-worktrees-and-providers, adcode-3-opencode-models, adcode-3-export-chat, adcode-3-1-benchmarks
---

# Use two Codex or Claude Code accounts in ADCode

Suppose you have two ChatGPT Pro subscriptions and both offer the same Codex model. Name the accounts **Work** and **Personal** in ADCode, then choose a name as well as a model when you start a thread. The same approach works with two Claude Code accounts.

## Add a second login on desktop

1. Open **Settings → Providers**. If you use several computers, select the environment where the agent runs. A login you create there belongs to that computer.
2. Choose **Add account**, then **Codex** or **Claude**. If your first account already works, keep it and add just the second one.
3. Enter a distinct **Account name**, such as **Work**. Choose a different name for each login to the same provider. Changing only capitalization or adding spaces around a name counts as a duplicate. You still need to sign in to the corresponding provider account.
4. Choose **Sign in to Codex** or **Sign in to Claude**. Check the account shown on the provider’s sign-in page before you confirm. Your browser might still be signed in to the first account.
5. Return to **Providers** and check that both entries are connected. If the status has not caught up, choose **Refresh provider status**.

Each account added this way uses a separate configuration folder for its login and history. If you choose **Configure manually**, two entries that point to the same configuration folder share a login. See [how we checked account names and separate folders](/docs/adcode-3-1-benchmarks).

## Pick the account before sending

Start a new thread and open the model picker. Look for **Work**, then choose the model under that entry. Start another thread and choose **Personal**. You can return to the first chat without signing out of the second account.

ADCode keeps the saved account choice with its thread. To use the other subscription for a new task, choose that account explicitly. A low balance or exhausted limit does not automatically switch the conversation to another login.

If two threads will edit the same project, remember that separate sign-ins can still share one checkout. Use [separate Git worktrees](/docs/multi-agent-worktrees-and-providers) to keep file changes apart.

## Check your limits

In **Settings → Providers**, choose the account and review **Usage access**. When you allow access and the provider reports limits, you can see that account’s usage windows. For more detail, open **Usage → Limits → Detailed** and check the reset times. A missing reading can mean the provider has no figures to report.

[How to read Usage and Limits](/docs/adcode-3-usage-limits) explains the difference between usage estimates and your provider bill.

## Rename, disable or remove an account

- **Rename it.** Select the provider in **Settings → Providers** and change **Display name**. The name changes in the picker. The login stays the same.
- **Take a break.** Turn the account off in the provider list. Turn it back on when you want it available again.
- **End a login.** Let active work finish first. In **Settings → Providers**, select the account and choose **Sign out** if available. Check the computer and provider in the confirmation. Signing out stops running threads that share this login and keeps their history.
- **Remove an extra entry.** Select it, check the name, use the delete control and confirm. Removing an entry can leave its sign-in files on the computer. Sign out first if you also want to end the login.

## If an older chat can’t send

Check the environment, the account name and the sign-in status. Re-enable a disabled account or sign back in to the original entry. If that entry was removed, the conversation remains readable. Open the model picker to review the available choices. Creating another entry with the same display name does not restore the original account identity.

To continue elsewhere, [export the conversation](/docs/adcode-3-export-chat), then start a new thread with the intended account and share only the context it needs.

## In the mobile app

On the connected environment, open **Settings → Providers**. Choose **Add Codex account** or **Add Claude account**, enter a name and tap **Add**. Select **Sign in** on the new entry. Use its **…** menu to rename or remove it.

These steps apply to the mobile app’s provider settings. If you paired a phone in a browser using [ADCode Remote](/docs/adcode-3-phone-remote), you can manage the host’s accounts from the desktop.
