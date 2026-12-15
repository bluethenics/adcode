---
slug: adcode-3-computer-use
title: Computer use on Windows
description: Let an agent inspect a Windows app, control when it may click or type, and take over again. Learn what screenshots can share with your model provider.
section: ADCode 3
published: 2026-12-14
updated: 2026-12-15
order: 5
related: adcode-3-power-and-background, adcode-3-phone-remote, adcode-3-team-on-github
---

# Computer use on Windows

If you’re testing a desktop app, an agent can inspect a window, take a screenshot and report what it sees. With additional permission it can click, type, scroll, switch apps and open or close windows. The computer running the agent must use Windows. You can follow the thread from another device.

**Check what’s visible first.** Screenshots and window contents go to the agent’s model provider. Close unrelated windows and put private information away before you start. The setting applies to the whole computer.

## Start with a read-only check

1. On the computer running ADCode, open **Settings → Browser → Agent access**. Turn on **Agent computer access**. It starts off.
2. Start a new thread. A session that is already running keeps its original setting.
3. Leave **Full access** off for an inspection. Open the app you want to check. Ask the agent to read the window and describe which controls are visible.
4. Review the answer. If you want the agent to interact with the app, choose **Full access** in the thread. For a simple test, ask it to open Notepad, type a three-line packing list and leave the document unsaved.

## Take back control

A banner appears at the top of the screen and an **ADCode** label appears under the pointer while the agent has control. Some actions can press a button or enter text without moving the pointer.

Move the mouse or type to take over. The agent stops and waits for you. If you want it to finish the task, tell it when to resume. Only one thread can use the computer at a time.

When you’re finished, stop any active work and turn off **Settings → Browser → Agent computer access** for future sessions. Agents act through your signed-in Windows session. Review requests carefully before allowing changes.

## If the agent can’t reach a window

- **The agent says access is off.** Check the selected environment and start a new thread after enabling access. A thread that can inspect windows but can’t click or type may lack **Full access**.
- **The app runs as administrator.** ADCode cannot operate elevated windows, its own windows, the lock screen or Windows security prompts.
- **The task is on a website.** Open **Browser** in the thread’s right panel or select a running development server. The built-in browser has its own **Settings → Browser → Agent browser access** control. It works on supported Mac and Linux environments too.

## What ADCode records

With [Help improve ADCode](/docs/adcode-3-notices-and-reports) on, the ADCode team receives daily counts of browser and computer actions and their outcomes. Those counts leave out the apps you used, screen contents and typed text. This setting is separate from what you share with your agent’s model provider.
