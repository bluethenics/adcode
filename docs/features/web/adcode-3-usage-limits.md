---
slug: adcode-3-usage-limits
title: Usage and limits in ADCode 3
description: Check how much of a plan is left, compare accounts, see when allowances reset and understand the difference between token costs and subscription limits.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-15
order: 4
related: adcode-3-multiple-accounts, adcode-3-opencode-models, ai-usage, ai-cli-usage
---

# Usage and limits in ADCode 3

Before you start a long task, check whether the account you plan to use has room left. **Limits** shows the allowances your provider reports. **Tokens** and **Cost** show how much work your agents have already done.

## Open Usage

1. Choose **Usage** in the sidebar. On desktop or web, press **Ctrl+U** (**Cmd+U** on Mac) when the terminal is out of focus.
2. The first time you open Usage, choose which agents may share their local usage history with ADCode. Change this later under **Settings → Providers → Usage access** on the environment where each agent runs.
3. Open **Limits** and choose a provider to jump to its plan windows. A provider can be partly limited if one model has reached its allowance while others still have room.
4. Choose **Compact** for a quick view of what’s left and when it resets. Choose **Detailed** to compare individual accounts, see exact reset times and review upcoming resets.

If you prefer a bar that fills as you use the plan, turn on **Settings → General → Show usage consumed**. Turn it off to show what’s left.

## Check which account has room

Suppose your work account is empty for the next hour and your personal account still has capacity. The combined view can show room left for the provider. Open **Detailed** and check the account on the thread before you send your next request.

ADCode groups distinct accounts by provider across connected environments. When it recognizes the same account on two computers, it counts that allowance once. The combined view does not move a thread to another login. See [how to choose an account for each chat](/docs/adcode-3-multiple-accounts).

## Read a forecast

If recent use would empty a window before it resets, ADCode estimates how long you have left at that pace. The estimate can change as your activity changes, and it may be too early for a forecast just after a reset. Check the reset time before planning a long run. Where available, **Manage usage** opens the provider’s own usage page.

In a thread, choose `/usage-limits` from the command suggestions when it’s available to see a snapshot for the selected model. If the command is missing, check **Usage → Limits** and the provider’s usage access. Some providers and API-key accounts report usage without a plan limit.

## Check for a reset credit

Some Codex and Claude accounts include reset credits. If **Banked resets** appears, check the account, the allowance it restores and the expiry before choosing **Use**. Review the confirmation and choose **Use credit** or **Cancel**. Availability depends on your provider and sign-in method. Claude resets are unavailable with macOS Keychain logins.

## Estimate the cost of recent work

On desktop or web, open **Usage** and press **T** for tokens, **C** for cost or **L** for limits. Choose a time range to compare recent work. **Cost** estimates what the recorded tokens would cost at API rates. Your subscription bill can be different.

Paid [ADCode models in OpenCode](/docs/adcode-3-opencode-models) draw from your AI credits. Check those separately in [ADCode account](/docs/adcode-3-account-and-earnings).
