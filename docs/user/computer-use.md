# Computer use

With computer use, agents can see and use the apps on the computer that runs ADCode Studio. They can read a window, take a screenshot, click, type, scroll, drag, press keys and pick from lists. They can also open, switch between and close apps. This works with any desktop app, so an agent can check a desktop app you are building, step through an installer or fill in a settings dialog.

Computer use needs the environment to run on Windows. It runs on that computer, so you can start a thread that uses it, and follow along, from the desktop app, the web app or your phone. It works with every agent that can use ADCode Studio's tools.

## Turn it on

1. Open **Settings → Browser** and turn on **Agent computer access** under **Agent access**. On the mobile app it is under **Settings → Threads → Computer use**.
2. Start a new thread. The switch applies when an agent session starts, so a running session keeps what it had.
3. To let an agent click, type, or open and close apps, set the thread to **Full access**. In other threads agents can only look: read windows, take screenshots and list open windows and installed apps.

The switch is off by default. It covers the whole computer, so projects cannot turn it on or off on their own.

## While an agent uses the computer

- A banner at the top of the screen shows while an agent is using it, and an **ADCode** label sits under the mouse pointer while the agent has control. Many actions press buttons or type without moving the pointer, so the label can stay still while the agent works.
- Move the mouse or type and you are in control again: the label goes. The agent stops, looks at the screen again and waits for you rather than taking it back. The label comes back with the agent's next action.
- Only one thread uses the computer at a time. Another thread that asks meanwhile is told to wait.
- Agents are instructed to ask you before they buy, send, delete or sign in to anything. They still act as you, so turn the switch off when you are not using it.

## What agents cannot use

- ADCode Studio's own windows.
- Apps running as administrator. Windows does not let other apps control them.
- The lock screen and Windows security prompts, such as "Do you want to allow this app to make changes?".

## Your own browser or the built-in one

For web pages you are building or testing, agents use the [built-in browser](./browser.md). It is faster, reads the page's structure and leaves your mouse alone. With computer use, an agent can also drive your own browser, such as Chrome or Edge, when a task needs the sites you are signed in to there. Your browser takes over your screen while it works.

## If it does not work

- **"Computer use needs ADCode running on Windows."** The environment runs on macOS or Linux, where computer use is not available yet.
- **The agent says computer use is off.** Check the switch, then start a new thread.
- **The agent says the helper could not start.** Some company-managed computers restrict PowerShell, which computer use needs. Ask your administrator, or use computer use on another computer.

## Privacy

Screenshots and window contents go to your agent's model provider, like any other tool result.

When **Help improve ADCode** is on (**Settings → ADCode account** in the desktop app), ADCode Studio sends the ADCode team daily counts of the computer and browser actions agents used and how each one ended. For example: 40 clicks done, 2 where the target was not found. These counts never include what was on the screen, what was typed or which apps were used, and they are not stored with your account.
