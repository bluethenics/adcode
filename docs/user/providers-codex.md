# Codex

ADCode Studio runs OpenAI's Codex CLI on your environment and uses the CLI's own sign-in.

## Set up Codex

Click **Set up** next to Codex on the Welcome page, or select Codex in **Settings → Providers**. ADCode Studio installs the Codex CLI if it is missing, then starts sign-in.

- **Same computer**: OpenAI's sign-in page opens in your browser. Sign in with your ChatGPT account and ADCode Studio updates.
- **Another device**: ADCode Studio shows a code. Open the link, enter the code, and sign in. The first time, turn on device code sign-in in your ChatGPT security settings.
- **API key**: Pick **API key** as the sign-in method and paste your key.
- **Your own login**: You can also run `codex login` on the environment's machine. To use a custom binary or `CODEX_HOME`, add a Codex instance with **Configure manually**. See [provider setup](./install.md#providers).

If provider status checks time out on a slower machine, set `ADCODE_CODEX_PROBE_TIMEOUT_MS=60000` in the server environment and restart. See [Provider check timeouts](./install.md#provider-check-timeouts).

## Use multiple accounts

1. In **Settings → Providers**, select **Add account → Codex**.
2. Give the account a name such as **Work** and select **Sign in to Codex**. In your browser, check that you are signing in with the intended ChatGPT account.
3. To add another subscription, repeat those steps with a different name. If you already use the default Codex account, you can keep using it alongside the new one.
4. Start a new chat and choose the account in the model picker. The provider list shows each account's limits when Codex reports them and usage access is enabled.

On mobile, open **Settings → Providers** on the connected environment. Choose **Add Codex account**, enter a name, and tap **Add**. Tap **Sign in** on the new account. Use its **…** menu to rename or remove it. If the account used by an existing chat becomes unavailable, sign in again or open model settings to see the available choices.

Each named account has its own Codex home on the environment's machine. You can rename or disable it in **Settings → Providers**. Removing an account from the list leaves its files on that machine. Sign out first if you want to end the login.

### Share sessions between CLI logins

To continue the same Codex threads across accounts, choose **Configure manually** and set up a **shadow home** on a system that supports symbolic links.

```bash
mkdir -p ~/.codex_personal
CODEX_HOME=~/.codex_personal codex login
```

| Instance       | CODEX_HOME path | Shadow home path    |
| -------------- | --------------- | ------------------- |
| Codex Work     | `~/.codex`      | _(leave empty)_     |
| Codex Personal | `~/.codex`      | `~/.codex_personal` |

![Settings → Providers with a Codex instance selected; its CODEX_HOME path and Shadow home path fields are highlighted](./images/provider-instance-card.webp)

- Both instances must share the same **CODEX_HOME path**. Keep the shadow directory fresh—don't copy your full Codex home into it.
- The shadow account needs file-based credential storage (`auth.json`); see [OpenAI's credential storage guide](https://learn.chatgpt.com/docs/auth#credential-storage).
- Use a separate **CODEX_HOME path** (no shadow home) if you want completely isolated sessions.

To switch accounts mid-thread, pick another compatible Codex instance sharing the same **CODEX_HOME path** from the model picker.

## Connect a ChatGPT account

ADCode Studio can also run its own Codex runtime on a ChatGPT account connection. Open **Settings → Providers → Add provider → Codex** and choose **Connect a ChatGPT account instead**. Connections you made earlier keep working as before.

- **Usage limits**: ADCode Studio cannot show 5-hour and weekly limits for this connection. **Manage usage** opens shared usage and credits in ChatGPT. Use a Codex CLI subscription sign-in to see limits in ADCode Studio.
- **Remote sign-in**: If sign-in doesn't return automatically, paste the full `localhost` redirect URL into the sign-in panel.
- **Speed options**: Fast and Ultrafast speeds are not available on this connection. Use the Codex CLI sign-in for them.
- **Use existing CLI** on the connection's settings switches it to the Codex CLI.
- Disconnecting stops running threads while preserving history.

## Features and options

- **Image generation**: Supported when your Codex version, model, and account allow it. If disabled in Codex config, add `-c features.image_generation=true` to the instance's **Launch arguments** (applies to new sessions).
- **Async questions**: Codex can ask a question while continuing to work; answer in the question panel (steers the active turn or starts a new one) or dismiss it without sending.
- **App access approvals**: Respond to external app access requests directly in chat (one-time, session, or permanent depending on the tool).
- **MCP OAuth sign-in**: Open **Settings → Tools**, select **Sign in** next to the server, approve in your browser, and paste the final redirect URL into **Finish sign-in** (requires provider management permission).
- **Daybreak**: Models with cyber access programs show a **Cyber Access** option (`Standard` or `Daybreak`, initialized from `daybreak = true` in `config.toml`).
- **Usage limits**: Limit stops display the exhausted window, reset time, and (on workspace plans) whether credits or spend limits need adjustment.
- **Feedback to OpenAI**: Send `/feedback <description>` in an existing Codex thread to upload conversation and Codex logs to OpenAI.

## OpenAI Chrome extension

Using your signed-in Chrome profile via [OpenAI's Chrome extension](https://learn.chatgpt.com/docs/chrome-extension) requires a browser connection for the Codex thread. For remote environments, forward the remote page's port or use a reachable URL—ADCode Studio's built-in preview browser uses its own separate session.
