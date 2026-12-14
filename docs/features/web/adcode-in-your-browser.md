---
slug: adcode-in-your-browser
title: ADCode in your browser
description: The desktop app's own assistant, running inside your browser tab on a GitHub repository, with a live preview of static sites. Changes come back as a pull request. No install and no cloud computer.
section: The workbench
published: 2026-10-20
updated: 2026-11-22
order: 3
related: whats-new-october-2026, free-ai-without-the-meter, workbench-github-projects
---

# ADCode in your browser

ADCode at web.bluethenics.com is the desktop app's chat - the same assistant, models, helpers, plans and usage - running inside your browser tab. Your project is a GitHub repository, and every change goes back to GitHub as a pull request.

There is no computer behind it: not one of yours and not one of ours. The part of ADCode that normally runs on your desktop runs in your tab instead, and your files live in your browser's storage while you work on them.

## Availability

The web version is being prepared for release. Until it opens, web.bluethenics.com may show "The web version is paused". If you see that notice, use the desktop app; this page describes the version that is coming.

## Open a repository

Sign in with Google, GitHub or email, then choose Open from GitHub. The first time, ADCode shows a short code; enter it on GitHub's page and approve. Pick one of your repositories, or paste the address of any repository you can read.

ADCode copies the repository's text files at its latest commit into your tab. Files up to 256 KB each come across; images and other binary files are left out and listed, so you know what is missing.

## Work with the assistant

Ask about the code or ask for a change. The assistant reads and edits the files itself, plans multi-step work, and can send helpers to work on parts in parallel - the same as in the desktop app. Open Changes to see every file that differs from the commit you opened, with a diff for each, and Discard anything you don't want.

## See the page you are building

If the project is a website made of plain files - an index.html with CSS, JavaScript and images - press Preview. The page opens in a floating window, as on the desktop, and reloads by itself whenever you or the assistant change a file. The address bar, device sizes and Inspect work too.

No server runs it. The page is served from the files already in your tab, by a small service worker on an address of its own, preview.web.bluethenics.com. The separate address matters: your page's scripts, or a script tag the assistant added, cannot read your ADCode session, your sign-in or your saved keys.

A project that needs its dev server or a build step - Vite, Next.js, a bundled React app - cannot be shown this way, because nothing can run its toolchain. Preview says so instead of showing a blank page. Images that were left out when the repository was copied are missing from the preview too.

## Save as a pull request

Write a message and commit. On the web, committing opens a pull request: ADCode creates a new adcode/ branch from the commit you opened, puts every change on it, and gives you the link. Your branch, including main, is untouched until you merge on GitHub, where your usual reviews and checks run. If the branch moved since you opened it, ADCode stops rather than overwrite anything.

## What stays, and where

Your chats, settings, your own API keys and the projects you opened stay in this browser, for this site only, until you clear its data. Another browser or computer starts fresh; your account, included AI and earnings follow you everywhere. Your GitHub token is kept encrypted on ADCode's server and never reaches the page or the model.

## Limits worth knowing

- Nothing runs: no terminal, no commands, no installing packages and no tests. The assistant can read and change code but cannot know whether it builds. Use the desktop app for those.
- Preview shows static sites only. A project that needs its dev server or a build step needs the desktop app, and the preview works only while its ADCode tab is open, in a browser that allows service workers (some private windows do not).
- One pull request from the web carries up to 50 files and 1 MB in total. Split bigger changes.
- Only text files can be changed; binary files are left as they are on GitHub.
- Your own API keys work with providers that accept calls from a browser. Included AI always works.
- A closed tab stops a turn that is still working. Reopen the chat and say Continue.

## Try it

1. Open web.bluethenics.com and sign in.
2. Choose Open from GitHub, connect GitHub, and pick a repository.
3. Ask for a small change, such as "make the README explain how to run this".
4. Open Changes and read the diff. If the project is a plain HTML site, press Preview and watch the change appear.
5. Write a message and commit. Open the pull request link and merge it on GitHub when it's right.

## What to use instead

Use the desktop app when you want to run your project: a terminal, commands, a preview of a project that needs its dev server, local models including Ollama, and the full code editor. Use the web version when you want to work on a repository from any computer without installing anything.
