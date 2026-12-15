---
slug: adcode-3-phone-remote
title: Control ADCode from your phone
description: Pair a phone with ADCode 3.1 on the same Wi-Fi, find a thread, review a pending approval, check running processes and revoke access.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-15
order: 6
related: adcode-3-power-and-background, adcode-3-team-on-github, adcode-3-multiple-accounts, adcode-3-updates
---

# Control ADCode from your phone

**ADCode Remote** runs in your phone’s browser. It shows the threads and processes on your computer. Your project files, terminal commands and agents stay on that computer. You can answer a question or review a pending step without returning to your desk.

## Pair over the same Wi-Fi

1. Connect your phone and computer to the same trusted local network. Keep the computer awake with ADCode running.
2. On the computer, type `/remote` in the message box or open **Settings → Sharing & access → Pair phone (QR)**. The welcome screen also has **Pair phone (QR)** under **Phone** after agent setup.
3. If prompted, choose **Same Wi-Fi only** to turn on local network access. If a QR code is already visible, check the connection and computer it belongs to.
4. Look for **One-time pairing included**. Scan the code with your phone’s camera and open the link. Check the computer name and **Connected** status in ADCode Remote.
5. For another phone, choose **New pairing QR** on the computer. Keep each pairing code private. Anyone who gets an unused pairing link could use it to connect.

You can use the browser’s **Add to Home Screen** option where available. There is no app-store installation for this pairing flow. **Anywhere access** over mobile data is unavailable in 3.1.

## Find the right thread

Open **Control**. **Active** lists threads with work in progress, pending approvals or requests for your input. Choose **All** to find an idle thread, or **Show all threads** when there’s no active work.

In **Filter threads**, enter part of a thread title, project name or branch. Use the clear button to restore the list and return to the search field. If there are no matches, check whether **Active** is still selected.

## Review a request from the agent

Open **Inbox** to find items needing attention, including approvals, plans and failed turns. Select the thread, check the project and read what the agent wants to do. Approve only the action you intend, or decline it and send a different instruction.

Open a thread from **Control** to send a message while it is idle or steer work already in progress. A running agent shows **Agent running**. To end a turn, choose **Stop** and wait for **Stopping** to clear. Use **Force stop** only if a normal stop does not finish and the option appears.

## Check a process or reconnect

- **Processes** lists background work such as project scripts and development servers. Open **Logs** to see what a process is doing. Check its name and project before stopping it.
- **Host** shows the connection and available CPU, memory and disk information. Choose **Full workspace** to use the larger workspace view.
- If the connection drops, check the computer is awake, both devices are on the same network and ADCode is still running. Choose **Reconnect**. If the session has ended, pair again with a fresh QR code.

For longer tasks, see [Power and background](/docs/adcode-3-power-and-background). Closing a browser tab on your phone does not stop the agent on your computer.

## Disconnect a phone

On the computer, open **Settings → Sharing & access → Authorized clients**. Check the device or session, then choose **Revoke** for the phone you want to disconnect. If you exposed an unused pairing link, revoke that link there too. Pair again only when you want the phone to have access.
