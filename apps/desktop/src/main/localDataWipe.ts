/**
 * "Clear ADCode's data on this computer", offered once an account is deleted.
 *
 * Everything ADCode keeps lives in its user-data folder: settings, chat history, sessions,
 * caches, the saved sign-in, API keys (encrypted by the OS), and Chromium's own storage. Most of
 * those files are open while the app runs, so the wipe is asked for now and done at the very
 * start of the next launch (`profileBootstrap.ts`), before any module opens a file there - then
 * the app restarts into a first launch.
 *
 * Project folders are never inside it, and are never touched.
 */
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const WIPE_MARKER = "adcode-wipe-on-start";

/** Ask for the wipe; the caller then relaunches. */
export function askToWipeLocalData(userData: string): void {
  writeFileSync(join(userData, WIPE_MARKER), String(Date.now()), "utf8");
}

/**
 * At startup: when asked, remove everything in the folder. A file the OS still holds (a lock
 * from a process that has not quite exited) is skipped rather than failing the launch. Returns
 * how many entries were removed, or null when no wipe was asked for.
 */
export function wipeLocalDataIfAsked(userData: string): number | null {
  const marker = join(userData, WIPE_MARKER);
  if (!existsSync(marker)) return null;
  let removed = 0;
  for (const name of readdirSync(userData)) {
    if (name === WIPE_MARKER) continue;
    try { rmSync(join(userData, name), { recursive: true, force: true, maxRetries: 3 }); removed++; } catch { /* Held open; harmless. */ }
  }
  rmSync(marker, { force: true });
  return removed;
}
