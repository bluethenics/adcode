---
slug: adcode-3-updates
title: Updates in ADCode 3
description: From ADCode 3.1 the desktop app updates itself from GitHub releases. ADCode 3.0 needs one download by hand; Store installs update through the Store.
section: ADCode 3
published: 2026-12-14
order: 1
related: installing-adcode, whats-new-3-1, adcode-3-moving-from-2-9
---

# Updates in ADCode 3

From ADCode 3.1, the desktop app keeps itself current. It checks ADCode's public GitHub releases when it starts and then about once an hour, downloads a new version in the background, and asks before it restarts.

## On ADCode 3.0? Do this once

ADCode 3.0 shipped without an update feed, so it never finds a new version by itself. Download 3.1 from the [download page](/versions) and install it over 3.0. Your 3.0 data stays where it is. From 3.1 on, updates are automatic.

## What you get

- New versions arrive without a visit to the website.
- Nothing restarts under you: you choose when to restart, and a restart countdown has a Later button.
- Threads that were working pick up again after the restart. Settings, Maintenance, Continue threads after restarts is on by default.
- Updates come from the same public releases the download page links to.

## How it works, step by step

1. Keep ADCode open as usual. It looks for a new version when it starts and about once an hour after that.
2. When a version is ready, an **Update** button appears at the bottom of the sidebar. Hover it to see what will update.
3. Click **Update**. ADCode shows a short restart countdown. Choose **Later** to keep working and restart when it suits you.
4. After the restart, threads that were working carry on by themselves. A thread that was waiting for your answer keeps waiting.

## Which installs update this way

- **Windows, from Setup** (`ADCode-Setup-x64.exe`): updates itself.
- **Windows, from the Microsoft Store**: the Store updates it. ADCode says so in its update settings and leaves the job to the Store.
- **macOS** (Apple silicon or Intel disk image): ADCode looks for new versions, but the Mac app is not yet signed by Apple, so installing an update by itself may not work. If an update does not finish, download the new disk image from the [download page](/versions) and replace ADCode in Applications.
- **Linux**: the AppImage and the .deb update themselves. A copy unpacked any other way cannot, and ADCode says so.

## Why this beats the usual way

Many desktop tools either nag you on every launch or restart in the middle of your work. ADCode downloads quietly, waits for you to say when, and resumes the threads that were running, so an update costs you one click and no lost work. The updates come from the same open source releases anyone can inspect on GitHub.

## If an update does not arrive

- Check the version in Settings, About. If it says 3.0, download 3.1 by hand as described above.
- A company-managed computer can turn updates off with a policy. ADCode then shows the policy's message instead of an Update button.
- Anything else: [tell us at support](/support), or use **Report a problem** in Settings, ADCode account.
