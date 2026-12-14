---
slug: adcode-3-computer-use
title: Computer use on Windows
description: Let an agent work in any desktop app on your Windows computer: read windows, take screenshots, click and type, with an ADCode label on the pointer.
section: ADCode 3
published: 2026-12-14
order: 5
related: adcode-3-power-and-background, adcode-3-phone-remote, adcode-3-team-on-github
---

# Computer use on Windows

With computer use, an agent can work in any desktop app on the computer that runs ADCode: read a window, take a screenshot, click, type, scroll, drag, press keys, pick from lists, and open, switch between or close apps. It can check a desktop app you are building, step through an installer or fill in a settings dialog.

It is off by default, and it needs ADCode running on Windows.

## What you get

- Agents can test work that lives outside a browser, in the real app, the way a person would.
- You always see when an agent is acting: a banner at the top of the screen, and an **ADCode** label under the mouse pointer while the agent has control.
- You can take over at any moment. Move the mouse or type, and the agent stops, looks again and waits for you.
- It works with every agent that can use ADCode's tools, and you can follow along from the desktop app, the web app or your phone.

## How to turn it on, step by step

1. Open **Settings**, then **Browser**, and turn on **Agent computer access** under **Agent access**.
2. Start a new thread. The switch applies when an agent session starts.
3. To let the agent click, type, or open and close apps, set the thread to **Full access**. In other threads agents can only look: read windows, take screenshots, and list open windows and installed apps.
4. Ask for something, for example: "Open Notepad, write a three-line packing list, and tell me what you see."

## Why this beats the usual way

Most coding agents stop at the terminal and the browser, so anything with a window of its own has to be checked by hand. Here the agent can open the app and look, while a label under the pointer makes it obvious who is in control, and a nudge of the mouse hands control straight back to you.

## Limits worth knowing

- Windows only for now. On a Mac or Linux, agents use ADCode's built-in browser instead (Settings, Browser).
- Agents cannot use ADCode's own windows, apps running as administrator, the lock screen or Windows security prompts.
- Only one thread uses the computer at a time; another thread is told to wait.
- Agents are instructed to ask before they buy, send, delete or sign in to anything. They still act as you, so turn the switch off when you are not using it.

## Privacy

Screenshots and window contents go to your agent's model provider, like any other tool result. With **Help improve ADCode** on, ADCode sends the team daily counts of the actions agents used and how each ended, never what was on screen, what was typed or which apps were used.
