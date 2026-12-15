---
slug: adcode-3-desktop-cli-and-policy
title: Use the desktop command and manage team settings
description: Open a project from a terminal, check a thread’s provider and model, connect tools and verify a managed policy on computers running ADCode 3.1.
section: ADCode 3
published: 2026-12-15
order: 20
related: installing-adcode, adcode-3-multiple-accounts, adcode-3-linked-environments, adcode-3-updates
---

# Use the desktop command and manage team settings

The installed desktop app includes the `adcode-studio` command. Use it to open the folder you’re working in, check which model a thread uses or see which settings your organization manages.

## Open a project from the terminal

1. Start the [installed ADCode desktop app](/docs/installing-adcode). Open **Settings → About → adcode-studio command**. This option is unavailable in Windows Portable.
2. If the command is missing, choose **Install**. Choose **Add to PATH** if offered, then open a new terminal. If ADCode lists a different executable that runs first, check its location and version before continuing.
3. In the project folder, run the following commands.

```sh
adcode-studio --version
adcode-studio app .
```

The dot means the current directory. The second command opens it in the running desktop app. If the app cannot be reached, open ADCode on that computer and try again. A background server by itself cannot show the project window.

Use **Remove** in the same setting to remove the terminal command. The desktop app stays installed.

## Check a thread before changing its model

Run these commands on the computer that hosts the project. Replace `THREAD_ID` with the ID beside the thread you want.

```sh
adcode-studio thread list
adcode-studio thread configure THREAD_ID
```

The list starts with the newest threads in the project. **needs input** means the agent is waiting for an answer. Read the question in the app before using `adcode-studio thread send`. In that state the message answers the question. During ordinary work a message queues for the next turn.

With just a thread ID, `configure` prints the current provider, model and options. To change them, check your [provider account](/docs/adcode-3-multiple-accounts). Use your thread ID and replace `INSTANCE_ID` and `MODEL_ID` below with the provider’s instance ID and model ID. The instance ID can differ from the name you gave the account.

```sh
adcode-studio thread configure THREAD_ID --provider INSTANCE_ID --model MODEL_ID
```

The command saves the selection and prints it back. A running turn keeps its model. The next turn uses the new one. Wait for the current turn to finish before switching providers.

## Choose a provider or connect a tool

Check **Settings → Providers** on the computer running the agent. The available choices depend on the installed providers, your sign-in and any policy your organization has set.

- **Codex and Claude Code.** To use an existing login folder, choose **Configure manually** and check **CODEX_HOME path** or **CLAUDE_CONFIG_DIR path**. For a new, separate login, choose **Add account**.
- **Tools that need sign-in.** For a supported Codex or Claude Code connection, open **Settings → Tools** and choose **Sign in** beside the MCP server. Review the request in your browser. If the dialog asks for the final address, paste it into that sign-in dialog only and choose **Finish sign-in**. Keep the address out of chat.
- **fx.** Look under the backend’s heading in the model picker. This changes the choice for the thread and leaves the terminal’s default provider alone. A signed-out backend can show its login command.
- **Pi.** When a model offers a speed choice, **Standard** uses the provider’s default. Check the model’s terms before choosing **Fast**.
- **Antigravity.** Start a fresh session to pick up global MCP servers configured in `~/.gemini/config/mcp_config.json` on the host. When that file lists servers, ADCode can use another available provider for titles and commit messages.

## Check a policy on a managed computer

If a setting says **Managed by** your organization, run `adcode-studio policy show` under the same user account that runs ADCode. It compares the installed policy with what the running server loaded. If settings won’t save, `adcode-studio doctor --dry-run` can identify a rejected settings file and show proposed repairs without applying them.

## For administrators

To prevent agents from using [linked computers](/docs/adcode-3-linked-environments), save this example as a draft `policy.json` and replace the organization name. Keep credentials out of the policy. Local users can read it.

```json
{
  "schemaVersion": 1,
  "organization": "Example Studio",
  "limits": {
    "linkedEnvironments": false
  }
}
```

This setting also disables existing links. Users can still remove links and revoke access. It applies to clients connected to the managed computer. To see which settings support defaults or locks, run `adcode-studio policy settings`.

1. Validate the draft with `adcode-studio policy check policy.json` before deploying it. An invalid policy or a setting the installed version doesn’t recognize can prevent startup.
2. Use a single policy source on each computer. For managed deployments, `adcode-studio policy templates adcode-policy --policy policy.json` writes a Windows Group Policy template and a macOS profile to the named folder. The profile includes your policy. Configure the Windows settings separately in Group Policy.
3. If you deploy a file instead, use the exact location below and allow only administrators to change it. ADCode 3.1 reads these paths with the directory names shown.
4. Restart ADCode on the managed computer, then repeat `adcode-studio policy show`. Check that the running server loaded the expected policy. After removing a policy, restart again to restore users’ saved choices.

| System | Policy file |
| --- | --- |
| Windows | `C:\Program Files\T3Code\policy.json` |
| macOS | `/Library/Application Support/T3Code/policy.json` |
| Linux | `/etc/t3code/policy.json` |
