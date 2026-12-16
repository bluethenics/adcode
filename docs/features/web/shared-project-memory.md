---
slug: shared-project-memory
title: Keep project decisions across agent threads
description: Save build commands and decisions in ADCode project memory, read them from another thread and review the Markdown files before sharing them with teammates.
section: ADCode 3
published: 2026-12-15
updated: 2026-12-16
order: 11
related: multi-agent-worktrees-and-providers, adcode-3-team-on-github, adcode-3-studio-guide
---

# Keep project decisions across agent threads

Project memory is a set of Markdown notes in `.adcode/memory` inside the project folder. A thread can look up the reason for a change without needing the entire conversation that led to it. Agents in different Git worktrees of the same ADCode project share these notes.

## Save one useful decision

1. Open the project in ADCode. Ask the agent to read the project memory first.
2. After you verify a build or test command, ask the agent to record it in project memory. Include the folder to run it from, what it checks and why the project uses it.
3. Open the saved note in `.adcode/memory` and check it. You can edit it like any other Markdown file.
4. Start a new thread in the same project and ask which command checks that change. Ask for the note it used so you can confirm the answer.

An example request is “Read the project memory, then record our decision to run the login tests from the desktop package. Include the command we just verified.”

## Choose what to share

Keep notes short and remove outdated advice when a command changes. Leave passwords, tokens, personal details and private conversation text out of shared files.

To share a note with someone using a separate clone, review the file, commit it deliberately and make sure they pull the change. If an agent cannot find a decision, check the original project’s `.adcode/memory` folder. For activity and notes shared through a GitHub repository, see [Team on GitHub](/docs/adcode-3-team-on-github).
