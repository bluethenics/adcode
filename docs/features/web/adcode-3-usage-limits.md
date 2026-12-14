---
slug: adcode-3-usage-limits
title: Usage and limits in ADCode 3
description: The Usage page brings every coding agent together: tokens, estimated cost and, under Limits, how much of each plan window you have left.
section: ADCode 3
published: 2026-12-14
order: 4
related: adcode-3-opencode-models, ai-usage, ai-cli-usage
---

# Usage and limits in ADCode 3

ADCode 3 runs several coding agents, each with its own plan and its own limits. The **Usage** page brings them together: token use and estimated cost, and under **Limits**, how much of each plan window you have, when it resets, and where to manage it.

## What you get

- **One glance per provider.** The top of Limits lists each provider: available, running low, partly limited or limited, and when it comes back. Click one to jump to its windows.
- **Used or left, your choice.** Bars drain as you use your allowance, or fill up from 0% to 100% used if you prefer to read it that way.
- **Pools per provider.** Two Claude Code sign-ins, or the same account on two computers, are added up into one pool per provider, so the number is the real one.
- **A warning before you run out.** A window that would empty before it resets says so, for example "Empty in about 1h 20m at this pace".
- **Manage usage links.** Where a provider has a usage page of its own, a Manage usage link opens it.

## How to use it, step by step

1. Click **Usage** in the sidebar, or press Ctrl+U (Cmd+U on a Mac).
2. The first time, ADCode asks which agents it may read usage history for. Choose the ones you use; change this later in Settings, Providers, Usage access.
3. Open **Limits**. Pick **Compact** for what is left and when it resets, or **Detailed** for exact reset times and per-account bars.
4. To show bars as used instead of left, open **Settings**, then **General**, and turn on **Show usage consumed**.
5. In a thread, type `/usage-limits` to see the current model's limits without running the agent.

## Why this beats the usual way

Each agent shows its limits somewhere different, if at all: a website, a command, a status line. Here they sit side by side, pooled across your accounts, with a forecast and the reset time, so you can switch to an agent with room left before you hit a wall instead of after.

## Good to know

- Cost figures are estimates at API prices, not your subscription bill.
- Plain API-key accounts usually report no plan limits, so they appear with usage only.
- ADCode reads usage history only for the agents you allowed, and only on your computer.
