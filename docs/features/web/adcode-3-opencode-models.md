---
slug: adcode-3-opencode-models
title: ADCode's models in OpenCode
description: Set up OpenCode in ADCode 3.1, choose a free model or spend credits, and check that the agent is ready.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-15
order: 3
related: adcode-3-usage-limits, adcode-3-account-and-earnings, free-ai-without-the-meter
---

# ADCode's models in OpenCode

Use OpenCode's free models without an API key. Sign in to ADCode to add its free and paid models to the same list.

## Set up OpenCode on this computer

1. In the desktop app, open **Settings → ADCode account**. Sign in if you want to use ADCode's models.
2. Under **OpenCode models**, choose **Add to OpenCode**. ADCode checks whether it can run OpenCode on this computer.
3. If prompted, choose **Install OpenCode**. ADCode downloads its own copy of OpenCode 2 and checks the file before extracting it. You can cancel and retry. This leaves the system PATH unchanged.
4. Wait for **Ready**, then start a thread. Select **ADCode models** and choose a model. A connection you added in an earlier version may still be named **OpenCode**.

OpenCode 2 can upgrade an older OpenCode database on first use. If you still use OpenCode 1.x on this computer, make that installation available on PATH before you continue. ADCode uses the existing command when it can find one.

## Manage your models

If the model list changes, choose **Update** under **OpenCode models**. Choose **Remove** to disconnect this provider. Your OpenCode installation stays on the computer.

If the agent cannot start, open **Settings → Providers** to check its status and the location of the executable. A remote OpenCode server needs its own installation.

## Check your allowance

ADCode shows today's usage under the model list. Free models have a daily allowance. Paid models draw from your AI credits and stop when the balance runs out. You can [convert sponsored card earnings to credits](/docs/adcode-3-account-and-earnings).

Claude Code, Codex and the other agents keep their own sign-ins and plans. [Usage and limits](/docs/adcode-3-usage-limits) shows them together.
