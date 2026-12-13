# CLI reference (`adcode-studio`)

The `adcode-studio` command runs and manages ADCode Studio servers, background services, remote access, threads, workflows, and diagnostics. Run `t3 --help` or `t3 <command> --help` for full flags.

See [Install ADCode Studio](./install.md#command-line) for installation (`curl -fsSL https://t3.codes/install.sh | sh`, `irm https://t3.codes/install.ps1 | iex`, or `npx adcode-studio@latest`).

## Running and connecting

| Command                  | Description                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `t3 [path]` / `t3 start` | Start a foreground server and open the web app (optionally in a project directory).                                                  |
| `adcode-studio serve`    | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                         |
| `t3 app [path]`          | Open a directory as a project/thread in the running desktop app.                                                                     |
| `t3 up`                  | Interactive setup for remote access (ADCode Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `adcode-studio connect`  | Manage ADCode Connect (`adcode-studio connect`, `--for <email>`, `request`, `status`, `login`, `logout`, `link`, `unlink`).          |
| `t3 status`              | Show how other devices can reach this host (`--json`).                                                                               |
| `adcode-studio pair`     | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                        |

## Background service and updates

| Command                          | Description                                                                                                                                         |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `adcode-studio service`          | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `adcode-studio update [version]` | Update `adcode-studio` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                         |
| `adcode-studio install`          | Install this version as the `adcode-studio` command. To install the background service, run `adcode-studio service install`.                        |
| `adcode-studio uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.t3/userdata` and `service.env`).                                        |

## Threads, projects, and workflows

| Command                  | Description                                                                                                                                                                                                                |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `adcode-studio thread`   | Script threads on the host (`start`, `send`, `show`, `configure`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-t3-thread). |
| `adcode-studio project`  | Manage projects on the host (e.g. `adcode-studio project add <path> --track <folder>`).                                                                                                                                    |
| `adcode-studio workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                                     |

## Environments, auth, themes, and policy

| Command                     | Description                                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `adcode-studio environment` | Name this environment on every device (`adcode-studio environment name "Big Box"`, `--reset`), or link peer environments (`link <addr> --pairing-code <code> --access <mode>`, `--from <file>`). |
| `t3 auth`                   | Manage pairing codes, sessions, and ADCode Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`).                                       |
| `t3 theme`                  | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                              |
| `t3 policy`                 | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                                                        |

## Diagnostics and maintenance

| Command                       | Description                                                                                                |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `adcode-studio doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `adcode-studio browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `t3 trace summary`            | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `adcode-studio triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the ADCode triage playbook.                |
| `adcode-studio feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
