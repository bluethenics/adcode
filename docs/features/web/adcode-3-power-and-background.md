---
slug: adcode-3-power-and-background
title: Power and background in ADCode 3
description: Keep agents running with the window closed, keep the computer awake while they work, and have it sleep or shut down by itself once they finish.
section: ADCode 3
published: 2026-12-14
order: 7
related: adcode-3-phone-remote, adcode-3-computer-use, adcode-3-updates
---

# Power and background in ADCode 3

Long agent runs should not depend on you sitting at the computer. ADCode 3 can keep working with its window closed, keep the computer awake while agents work, and put the computer to sleep or shut it down after the last agent finishes. These controls live in **Settings**, then **Labs**, under **Power & background**, with one everyday switch under **Maintenance**.

## What you get

- Agents and phone connections keep running after you close the window.
- No more coming back to find the computer went to sleep halfway through a task.
- Start a long job before bed and let the computer sleep or shut down when it is done.
- Every sleep or shutdown runs a countdown you can cancel.

## How to use it, step by step

1. **Keep awake only while agents work.** Open **Settings**, then **Maintenance**, and turn on **Keep awake while agents work** under Background activity. The computer stays awake during agent work and can sleep once agents finish. Closing a laptop lid still puts it to sleep.
2. **Keep running with the window closed.** Open **Settings**, then **Labs**, and turn on **Run in background (system tray)**. Closing the window hides ADCode to the tray. Quit from the tray menu to stop it completely.
3. **Stay awake the whole time ADCode runs.** In the same place, turn on **Keep working in the background**. This keeps the computer awake while ADCode is running, even with the screen off or locked. On Windows, or a Mac on battery, closing the lid may still follow your system's power settings.
4. **Sleep or shut down when agents finish.** Turn on **PC sleep & shutdown controls**, then pick **Sleep PC** or **Shut down PC** under **After agents finish**. ADCode acts 60 seconds after all active agents finish, then sets the choice back to **Off** so it only happens once.
5. **Do it now.** Under **Manual power actions**, press **Sleep PC** or **Shut down PC**. A 10-second countdown starts; press **Cancel scheduled** to stop it.

## Why this beats the usual way

Changing your system's power plan for one long job is easy to forget to undo, and a sleep timer does not know when the work is finished. ADCode knows when agents are busy, so it only keeps the computer awake for as long as it needs to and acts after the work is actually done.

## Good to know

- Power & background is in Labs, so its options may change between versions.
- A shutdown closes your other apps too. Save your work elsewhere before choosing **Shut down PC**.
- To reach the computer from your phone while you are away, pair it with [phone remote control](/docs/adcode-3-phone-remote) and keep the computer awake.
