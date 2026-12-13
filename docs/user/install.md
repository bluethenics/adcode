# Install ADCode Studio

ADCode Studio runs coding agents on your computer (or server) and lets you control them from the desktop app, web app, or mobile app. Install ADCode Studio on the machine where your agents will run first.

## Requirements

You need at least one installed, authenticated coding agent (provider) before starting a thread. You can launch ADCode Studio first and set up providers from the [Welcome page](./welcome-page.md) or **Settings → Providers**.

## Command line

Install the `adcode-studio` command to `~/.local/bin`:

```bash
# macOS / Linux
curl -fsSL https://t3.codes/install.sh | sh
```

```powershell
# Windows (PowerShell)
irm https://t3.codes/install.ps1 | iex
```

Set `ADCODE_CHANNEL=nightly` for nightly builds or `ADCODE_VERSION=<ver>` to pin a version. To try once without installing, run `npx adcode-studio@latest` (requires Node.js; always runs the latest stable release).

| Task                          | Command                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| Start server and open web app | `adcode-studio` (or `t3 ./my-project`)                                             |
| Start server without browser  | `adcode-studio serve`                                                              |
| Set up remote access          | `t3 up` ([Remote access](./remote-access.md))                                      |
| Run in the background         | `adcode-studio service install` ([Background service](./background-service.md))    |
| Update                        | `adcode-studio update`                                                             |
| Reclaim database space        | `adcode-studio doctor` ([Details](./background-service.md#reclaim-database-space)) |
| Uninstall                     | `adcode-studio uninstall`                                                          |

If `adcode-studio` reports a server is already running, connect with `adcode-studio pair` or pass a separate `--base-dir`. Run `t3 --help` for all commands.

### Intel Macs

There is no standalone `adcode-studio` binary for Intel Macs—use the desktop app, or build a server from source with `vp` ([development runbook](https://github.com/pingdotgg/t3code/blob/main/docs/operations/00_development.md#first-checkout)):

```bash
git clone https://github.com/pingdotgg/t3code
cd t3code && vp i && vp run build:desktop
node apps/server/dist/bin.mjs
```

## Desktop app

Download from [GitHub Releases](https://github.com/pingdotgg/t3code/releases) or install via a package manager:

| Platform                | Command                                                          |
| ----------------------- | ---------------------------------------------------------------- |
| macOS                   | `brew install --cask t3-code`                                    |
| Windows                 | `winget install T3Tools.T3Code` or `scoop install extras/t3code` |
| Debian / Ubuntu         | `sudo apt install ./T3-Code-*.deb`                               |
| Arch Linux              | `yay -S t3code-bin` (or `yay -S t3code-nightly-bin`)             |
| Nix (flakes, Nix 2.30+) | `nix profile add github:NixOS/nixpkgs/nixos-unstable#t3code`     |

If you haven't added the Extras bucket, run `scoop bucket add extras` before installing with Scoop.

- **Linux AppImage**: `chmod +x ./T3-Code-*.AppImage && ./T3-Code-*.AppImage` (x86_64 and ARM64). `.deb` self-updates with a password prompt; update AUR packages via your AUR helper (`yay -Syu`).
- **NixOS / Home Manager**: Add `pkgs.t3code` to `environment.systemPackages` or `home.packages` (`t3code-desktop` launches the app; `adcode-studio` is included). Update via Nix rather than the in-app updater.

### The `adcode-studio` command

The desktop app bundles `adcode-studio` and sets it up on first launch (manage anytime under **Settings → About → adcode-studio command**). Use **Add to PATH** if needed, then open a new terminal.

- **Open a folder in the running desktop app**: Run `t3 app` (or `t3 app ../my-project`) from a terminal, or drag folders from your file manager onto the desktop sidebar.

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Sharing & access** to run agents and projects inside WSL (install provider CLIs inside that distro). ADCode Studio manages its own server runtime inside WSL automatically.

## Mobile app

Install from the [App Store](https://apps.apple.com/us/app/t3-code-remote-claude-more/id6787819824) or [Google Play](https://play.google.com/store/apps/details?id=com.t3tools.t3code) (QR codes are also in **Settings → About → Mobile app**). The mobile app connects to a server on another machine via [remote access](./remote-access.md).

- Store builds work with both Stable and Nightly servers. Optional Android beta APKs are under [Android beta releases](https://github.com/pingdotgg/t3code/releases?q=android-beta-).
- If the mobile app crashes on launch, open **Settings → Diagnostics** on the next launch to copy recent startup crash reports.

## Providers

Open **Settings → Providers** (web or desktop), select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**.

| Provider         | Install and authenticate                                                                                                                | Guide                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**        | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**       | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**   | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**  | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**     | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**         | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**           | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**    | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**           | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **ACP Registry** | Add GitHub Copilot and other agents in **Settings → Providers → Add provider → Show more**.                                             | [ACP](./providers-acp.md)                 |

- **Binary path**: If a CLI isn't on the server's `PATH` (common with version managers), set **Binary path** in the provider's settings.
- **Updates**: Click **Update now** on outdated provider cards (supports Homebrew, mise `latest`, npm/pnpm/Yarn/Bun/Volta/Vite+, or the CLI's own updater; update Nix, Chocolatey, or pinned mise installs manually).
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a working CLI times out during ADCode Studio's readiness check, increase its probe deadline (in milliseconds) in the server's environment (or systemd override / `service.env`) and restart:

```bash
ADCODE_CODEX_PROBE_TIMEOUT_MS=60000 ADCODE_CLAUDE_PROBE_TIMEOUT_MS=60000 adcode-studio serve
```

| Provider     | Environment variable                   |
| ------------ | -------------------------------------- |
| Codex        | `ADCODE_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `ADCODE_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `ADCODE_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `ADCODE_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `ADCODE_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `ADCODE_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `ADCODE_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `ADCODE_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `ADCODE_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `ADCODE_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Next steps

- [User guide index](./README.md): overview of how ADCode Studio works.
- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): control when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Updating ADCode Studio](./updating.md): keep apps, servers, and providers up to date.
