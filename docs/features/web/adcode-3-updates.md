---
slug: adcode-3-updates
title: Updates in ADCode 3
description: Choose how to update Windows Setup, portable, Microsoft Store, Mac and Linux copies of ADCode. Windows Setup 3.0 needs one manual download.
section: ADCode 3
published: 2026-12-14
order: 1
related: installing-adcode, whats-new-3-1, adcode-3-moving-from-2-9
---

# Updates in ADCode 3

Starting with ADCode 3.1, Windows Setup, AppImage and Debian installations check GitHub for updates at startup, after waking and about once an hour. By default, a new version downloads in the background. You choose when to install it.

## On ADCode 3.0? Do this once

The Windows Setup build of 3.0 shipped without an update feed. Download 3.1 from the [download page](/versions) and install it over 3.0. Your 3.0 data stays where it is. If you installed from the Microsoft Store, use the Store to update.

## Choose when to check

![ADCode 3.1 on Windows with Automatic updates and Tell me what changed enabled in Settings, About](/images/adcode3/updates-3-1.png)

Open **Settings → About**. Turn off **Automatic updates** to stop future background checks and downloads. **Check for Updates** still works whenever you need it. Turn the switch back on to resume scheduled checks. A 2.9 preference to leave automatic updates off carries over on the same computer.

If your organization manages updates or another service handles installation, you may see a message in place of the switch.

On Microsoft Store and portable copies, **Update reminders** controls the prompt to look for a new version. Your Microsoft Store settings still control Store downloads. **Tell me what changed** controls the highlights card after an update. Turning it off leaves team notices and update checks alone. ADCode keeps this preference off if you disabled it in 2.9.

## How it works, step by step

1. Keep ADCode open as usual. It looks for a new version when it starts and about once an hour after that.
2. When a version is ready, an **Update** button appears at the bottom of the sidebar. Hover it to see what will update.
3. Click **Update** and review the confirmation. If a restart countdown appears, choose **Later** to keep working.
4. After the restart, supported threads resume when **Continue threads after restarts** is on. A thread that was waiting for your answer keeps waiting.

## Which installs update this way

- **Windows, from Setup** (`ADCode-Setup-x64.exe`): updates itself.
- **Windows, from the Microsoft Store**: the Store updates it. A release reminder can take you to the Store to check. A new release may take time to reach your device.
- **Windows, portable**: follow the release reminder or open [portable downloads](/versions#portable). Close ADCode, then replace `ADCode-Portable-x64.exe` with the new file. You can keep using the same local profile.
- **macOS** (Apple silicon or Intel disk image): ADCode looks for new versions, but the Mac app is not yet signed by Apple, so installing an update by itself may not work. If an update does not finish, download the new disk image from the [download page](/versions) and replace ADCode in Applications.
- **Linux**: the AppImage and the .deb update themselves. A copy unpacked any other way cannot, and ADCode says so.

## If an update does not arrive

- Check the version in Settings, About. If it says 3.0, download 3.1 by hand as described above.
- A company-managed computer can turn updates off with a policy. ADCode then shows the policy's message instead of an Update button.
- Anything else: [tell us at support](/support), or use **Report a problem** in Settings, ADCode account.
