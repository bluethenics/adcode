---
slug: design-with-an-agent
title: Design an interface with a coding agent
description: Build a short design brief, choose a screen size to preview, copy the brief into an agent thread and test the interface with a keyboard and reduced motion.
section: ADCode 3
published: 2026-12-15
order: 12
related: adcode-3-studio-guide, built-in-editor-lsp-and-git-blame, adcode-3-computer-use
---

# Design an interface with a coding agent

Choose a project and audience in the example above. Copy the brief into an agent thread in the project you want to change. Mention an existing screen whose components, spacing and type the agent can reuse.

## Check one complete task

For a signup form, start with an empty address, then a mistyped address, then a valid one. Confirm you can fix the problem without losing what you typed. Try a failed request and a successful one. Make sure the result tells you what happened.

Repeat the task using only the keyboard. Check that the focus indicator stays in view and that you can move back out of every menu or dialog. Try a narrow phone layout and a wider desktop layout. Turn on reduced motion and check that all the actions still work.

## Ask for a specific fix

Tell the agent where you were, the action you tried and the result you expected. For example, “At 360 pixels wide the keyboard covers the submit button. Keep the focused field and the next action visible.” Repeat the same steps after the change, then [review the diff and run your tests](/docs/built-in-editor-lsp-and-git-blame).
