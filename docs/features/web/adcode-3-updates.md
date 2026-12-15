---
slug: adcode-3-updates
title: Updates in ADCode 3
description: Choose how to update Windows Setup, portable, Microsoft Store, Mac and Linux copies of ADCode. Windows Setup 3.0 needs one manual download.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-15
order: 1
related: installing-adcode, whats-new-3-1, adcode-3-moving-from-2-9
---

# Updates in ADCode 3

Starting with ADCode 3.1, Windows Setup, AppImage and Debian installations check GitHub for updates at startup, after waking and about once an hour. By default, a new version downloads in the background. You choose when to install it.

## On ADCode 3.0? Do this once

The Windows Setup build of 3.0 shipped without an update feed. [Download Windows Setup 3.1](/versions#windows-setup) and install it over 3.0. After that, Setup checks GitHub automatically unless you turn updates off. For a Store installation, update through the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX).

## Choose when to check

![ADCode 3.1 on Windows with Automatic updates and Tell me what changed enabled in Settings, About](/images/adcode3/updates-3-1.png)

Open **Settings → About**. Turn off **Automatic updates** to stop future background checks and downloads. **Check for Updates** still works whenever you need it. After a successful check, the same button can read **Up to Date**. Select it to check again. Turn the switch back on to resume scheduled checks. A 2.9 preference to leave automatic updates off carries over on the same computer.

If your organization manages updates or another service handles installation, you may see a message in place of the switch.

On Microsoft Store and portable copies, **Update reminders** controls the prompt to look for a new version. Your Microsoft Store settings still control Store downloads. **Tell me what changed** controls the highlights card after an update. Turning it off leaves team notices and update checks alone. ADCode keeps this preference off if you disabled it in 2.9.

## How it works, step by step

1. Keep ADCode open as usual. It looks for a new version when it starts and about once an hour after that.
2. When a version is ready, an **Update** button appears at the bottom of the sidebar. Hover it to see what will update.
3. Click **Update** and review the confirmation. If a restart countdown appears, choose **Later** to keep working.
4. After the restart, supported threads resume when **Continue threads after restarts** is on. A thread that was waiting for your answer keeps waiting.

## If you work on several computers

The sidebar’s **Update** button can also update compatible connected servers and providers. Review which computers are included and how many active threads will pause. Offline computers and installations that need a manual update may be skipped. Open **Settings → Environments** to check each computer after updating.

## Which installs update this way

- **Windows Store installations** get updates through the [Microsoft Store](https://apps.microsoft.com/detail/9MSW2N027GJX). A release reminder can take you there. The Store may take longer to publish a release than GitHub.
- **Windows Setup** (`ADCode-Setup-x64.exe`) checks GitHub. For a manual update, use the [Setup download](/versions#windows-setup).
- **Windows Portable** uses [portable downloads from GitHub](/versions#portable). Follow the reminder or download the file yourself. Close ADCode, then replace `ADCode-Portable-x64.exe`. Your local profile stays on the computer.
- **macOS** checks for releases on GitHub. The Mac app is unsigned, so automatic installation may fail. If that happens, get the [disk image for Apple silicon or Intel](/versions) and replace ADCode in Applications.
- **Linux AppImage and Debian packages** use GitHub for updates. A copy unpacked another way can require a [manual download](/versions).

## If a connected computer is on a different version

Check **Settings → About** on the computer that runs your agents. If the desktop app hosts the connection, update that copy using its original installation method. Wait for it to restart, then reconnect from the other computer or phone. A desktop update can interrupt an active task, so finish or save your work first.

If you run a separate server and see **Copy update command**, check the path and run the command on the named host. If you see **Update instructions**, use the installation method you originally used on that host, or ask its administrator. Avoid installing an unrelated package to fix a version mismatch. The desktop app includes its own [adcode-studio command](/docs/adcode-3-desktop-cli-and-policy).

## If an update does not arrive

- Check the version and edition under **Settings → About**. If it says Windows Setup 3.0, install 3.1 manually once. A Store installation updates through the Microsoft Store.
- A company-managed computer can turn updates off with a policy. ADCode then shows the policy's message instead of an Update button.
- If the problem continues, [contact support](/support) or use **Settings → ADCode account → Write to us**. You can [review the update diagnostics](/docs/adcode-3-notices-and-reports) before sending a report.
