---
slug: adcode-3-power-and-background
title: Power and background in ADCode 3
description: Keep agents running with the window closed, keep the computer awake while they work, and have it sleep or shut down by itself once they finish.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-15
order: 7
related: adcode-3-phone-remote, adcode-3-computer-use, adcode-3-updates
---

# Power and background in ADCode 3

If you want to close the ADCode window and check on a task from your phone, the app needs to keep running and the computer needs to stay awake. You can choose these separately.

## Keep ADCode running with the window closed

In the desktop app, open **Settings → Labs → Power & background** and turn on **Run in background (system tray)**. Closing the window hides ADCode to the tray. Your agents and remote connections can keep working. To stop the app completely, quit it from the tray menu.

## Choose when the computer stays awake

- **Only while work is running.** Open **Settings → Maintenance → Background activity** and turn on **Keep awake while agents work**. The computer can sleep again after the work finishes. A pull request watch waiting for checks to finish can keep it awake too.
- **As long as ADCode is running.** In **Settings → Labs → Power & background**, turn on **Keep working in the background**. The computer can stay awake with its screen off or locked. This can use more battery. Turn it off when you’re done.

Closing a laptop lid can still put the computer to sleep, especially on Windows or a Mac on battery. Check your computer’s power settings before leaving a long task unattended. If you plan to [use ADCode Remote](/docs/adcode-3-phone-remote), test the connection while you’re still at the desk.

## Schedule sleep or shutdown after a task

1. Save work in other apps first. A shutdown closes them too. Check which computer you’re controlling, especially if you use [more than one environment](/docs/adcode-3-linked-environments).
2. Open **Settings → Labs → Power & background** and turn on **PC sleep & shutdown controls**. If these controls are missing, select one supported computer in Settings. They aren’t available for a project or checkout alone.
3. Under **After agents finish**, choose **Sleep PC** or **Shut down PC**. Select **Off** to clear the choice before the last agent finishes.
4. When all active agents finish, a 60-second countdown starts. Choose **Cancel scheduled** to stop the action. After the action runs, **After agents finish** resets to **Off**.

## Put a computer to sleep now

Select one computer. Under **Manual power actions**, choose **Sleep PC** or **Shut down PC**. Check the name in the confirmation and choose **Cancel** if it’s the wrong machine. Confirming **Sleep in 10s** or **Shut down in 10s** starts a 10-second countdown. Choose **Cancel scheduled** during the countdown if you change your mind.

A manual action can interrupt running work. A sleeping computer will be unreachable from your phone until it wakes.
