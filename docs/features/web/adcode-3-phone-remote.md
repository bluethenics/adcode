---
slug: adcode-3-phone-remote
title: Control ADCode from your phone
description: Scan a QR code and your phone opens a remote-control web app for ADCode on your computer, on the same Wi-Fi or from anywhere.
section: ADCode 3
published: 2026-12-14
order: 6
related: adcode-3-power-and-background, adcode-3-computer-use, adcode-3-updates
---

# Control ADCode from your phone

Your agents keep working on your computer while you are away from it. Scan one QR code and your phone opens **ADCode Remote**, a web app that shows your threads live and lets you answer agents and send new messages. Nothing to install from an app store: add it to your Home Screen if you want it one tap away.

## What you get

- Your threads, live, on any phone or tablet with a modern browser.
- Approve prompts, answer questions and stop background processes while an agent is still working, instead of finding it stuck when you get back.
- Pairing is one-time and built into the QR code, so there is no password to type on a phone keyboard.
- Two ways to connect: over your own Wi-Fi, or from anywhere over an encrypted link.

## How to connect, step by step

1. On your computer, open the pairing window in any of these ways: type `/remote` in the message box, choose **Pair phone for Remote Control PWA** in the command palette, or open **Settings**, then **Sharing & access**, and press **Pair phone (QR)** under ADCode Remote.
2. Choose how your phone should reach the computer:
   - **Same Wi-Fi only:** ADCode turns on local network access. Works while your phone is on the same network as the computer.
   - **Enable Anywhere Access:** ADCode opens an encrypted HTTPS tunnel and gives it a short ADCode link, so your phone can connect over mobile data (4G/5G) or any Wi-Fi, with no router setup. The first time, ADCode downloads and checks a small tunnel client, which takes a moment.
3. Scan the QR code with your phone's camera and open the link. The one-time pairing in the code signs your phone in.
4. Optional: use your browser's **Add to Home Screen** to open ADCode Remote like an app next time.
5. When you are done, turn off the **Anywhere access** switch in the same window. Press **New pairing QR** whenever you want to pair another device.

## Why this beats the usual way

Remote desktop apps stream your whole screen and are painful on a phone. ADCode Remote shows the thing you care about, your agents and their questions, in a layout made for a small screen, and pairing is a camera scan rather than an account, a port forward or a VPN.

## Good to know

- Your computer does the work, so it must be awake and ADCode must be running. Turn on **Keep awake while agents work**, or see [Power and background](/docs/adcode-3-power-and-background) to keep ADCode running with its window closed.
- An Anywhere link lasts while Anywhere access is on and ADCode is running. If your phone says the session ended, open the pairing window on your computer and scan a fresh code.
- If Anywhere access shows an error, choose **Same Wi-Fi only** for now and try Anywhere again later.
- Anyone with your one-time pairing link could pair once, so only scan it yourself and do not share screenshots of the QR code.
