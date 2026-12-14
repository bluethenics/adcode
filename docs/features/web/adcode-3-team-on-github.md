---
slug: adcode-3-team-on-github
title: Team on GitHub in ADCode 3
description: Build one GitHub project with other people and their agents. See who is here, what each agent is working on, which files it is changing and what it finished.
section: ADCode 3
published: 2026-12-14
order: 8
related: adcode-3-power-and-background, adcode-3-phone-remote, github-in-adcode
---

# Team on GitHub in ADCode 3

When several people point their agents at the same repository, agents end up editing the same files and nobody knows who is doing what. **Team on GitHub** shows everyone who is here, what each person's agent is working on, which files it is changing and what it finished. Agents steer clear of files a teammate's agent is already changing. It is a Labs feature in ADCode 3.

## What you get

- A live list of teammates: who is working, who is here and who is away, with what each one last finished.
- A warning when more than one agent is editing the same files.
- Notes to the whole team or to one person. Open a note as a draft and review it before you send it to your agent.
- **Sync** to commit your changes, bring in your teammates' work and push, in one step.

## How to set it up, step by step

1. Open **Settings**, then **Labs**, turn on **Team on GitHub** and press **Open Team**. You can also open **Team** from the sidebar.
2. Pick a project that is on GitHub. Git must know your name and email; if it does not, Team tells you.
3. Press **Start team**, or **Join team** if a teammate already started one on that repository.
4. Give teammates push access on GitHub, then press **Copy instructions** and send them the joining steps.
5. Work as usual. When your agent starts a message, teammates see what it is working on; when it finishes, they see what it did. The team chip at the bottom of the sidebar shows who is working right now.
6. Press **Sync code** to share your work. Check the branch before you confirm: ADCode commits local changes, pulls updates and pushes that branch.
7. To stop, press **Leave**, or turn Team on GitHub off in Labs to stop sharing from this computer.

## Why this beats the usual way

Chat threads and stand-ups tell you what people meant to do. Team shows what each agent is doing right now and which files it is touching, so two agents do not quietly rewrite the same lines. There is no new account or server: who can join is decided by who has push access on GitHub.

## Good to know

- Team keeps its activity and notes on an `adcode-team` branch of the repository. In a team you joined, the first line of each request, a line about what it finished and the changed file names go there. Anyone with read access to the repository can see them, including notes to one person, so keep secrets out of notes.
- If you and a teammate changed the same lines, Sync stops without losing or pushing anything. Ask your agent to combine the changes, then Sync again.
- Files that look like secrets are left out of a Sync, and Team tells you which ones.
- Turning Team off stops sharing; your teams stay on GitHub, and turning it back on resumes the teams you already joined on this computer.
