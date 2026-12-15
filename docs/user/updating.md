# Updating ADCode Studio

ADCode Studio clients and servers can run on different machines and must share a compatible orchestration protocol. When a server or provider is behind, the sidebar update button and **Settings → Environments** handle updates.

## Updating from 2.9 or 3.0

If you installed 3.0 with Windows Setup, [download 3.1 once](https://adcode.bluethenics.com/versions) and run Setup over it. The 3.0 installer shipped without an update feed. Before leaving 2.9, link any anonymous earnings to a sign-in and export chats you want to keep. See [what carries over](./adcode-coverage.md#coming-from-adcode-29).

From 3.1, Windows Setup, AppImage and Debian package installations check [ADCode releases](https://github.com/bluethenics/adcode/releases) on startup, after waking and about once an hour. An available update downloads in the background. You choose when to install it.

To pause background checks and downloads, turn off **Settings → About → Automatic updates**. You can still choose **Check for Updates** on the same page. ADCode keeps this setting off if you disabled it in 2.9. Your organization may manage this setting.

The Microsoft Store manages its own copies. To update ADCode Portable, [download the new portable file](https://adcode.bluethenics.com/versions#portable), close ADCode, then replace the old file. Store and portable copies can show a reminder when a new release is published. If a Mac update does not install, download the disk image for your processor and replace ADCode in Applications.

In **Settings → About**, **Update reminders** controls the prompt on Store and portable copies. It does not change your Microsoft Store settings. **Tell me what changed** controls highlights for versions you have installed. Turning off highlights leaves team notices and update checks alone. ADCode remembers if you turned off either option in 2.9.

## Update everything at once

Click the **Update** button at the bottom of the sidebar (web or desktop) to update outdated providers, behind servers, and the desktop app in one step.

- Hover to preview what will update; click while running to view per-machine progress or retry failures.
- Confirmation dialogs show which machines are skipped (offline or manual-only) and how many active threads will pause/resume.
- Choose **Later** on the desktop restart countdown to restart when ready.

## Switch between Stable and Nightly

In the desktop app, change **Settings → About → Update track** to switch connected machines together. On Store and portable copies this option appears when a remote server is connected and only affects compatible remote servers.

- Moving a background service to an older Stable release requires running `adcode-studio update --channel stable --allow-downgrade` on that host.
- A switch is blocked if the machine's database has schema changes the target track doesn't support yet. macOS desktop apps must switch on that Mac.

## Continue threads after restarts

**Settings → Maintenance → Continue threads after restarts** is enabled by default. After an update, crash, or reboot (once ADCode Studio starts again), supported active threads automatically resume—and threads waiting on subagents or monitors are woken and notified that background work stopped.

- Threads waiting for your approval/answer/secret—or archived, snoozed, or settled—are not auto-resumed.
- After 3 consecutive crash recoveries of an unfinished turn, the thread waits for your next message.
- Updating from V1? Read [Threads from older ADCode Studio versions](./thread-migration.md).
- Updating from ADCode 2.9? Read [what comes over from 2.9](./adcode-coverage.md#coming-from-adcode-29).

## Update a connected server manually

| Situation                           | Action                                                                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Background service / desktop server | Click **Update server** in **Settings → Environments** (desktop hosts relaunch automatically).                              |
| Installed `adcode-studio` CLI       | Run `adcode-studio update <version>` on the host (then `adcode-studio service restart` if you declined the restart prompt). |
| `npx` server                        | Stop the server and relaunch with `npx adcode-studio@<version>` and your usual flags.                                       |
| Package manager (Nix, AUR)          | Update via your package manager.                                                                                            |

Each server checks npm/Homebrew/pnpm using its own local registry and proxy settings.

## Update providers

Open **Settings → Providers** and click **Update now** on individual providers or **Update all** across connected environments. Running chats keep using their current CLI until they end; new sessions and model catalogs refresh automatically. (Provider update checks in **Settings → Maintenance** must be enabled to fetch model catalog updates.)

## Mobile updates

- Update connected environments and providers from **Settings → Environments** on mobile.
- Update the mobile app via the App Store or Google Play (background over-the-air updates apply on next app switch and preserve drafts/queued messages).

## Troubleshooting

- **Version mismatch**: Update whichever side (app or server) the connection notice names.
- **Failed update**: Retry once; confirm you updated the host machine (not just the client) and that only one server owns the ADCode home directory.
- **macOS Alpha → Beta**: Open `/Applications/ADCode Studio (Beta).app` manually and re-pin it to the Dock.
- **Desktop won't start?** If the recovery window reports an incompatible migration history, use the build that last wrote to the database or install a compatible update. Select **Update** if available or **Copy details** for a bug report.
