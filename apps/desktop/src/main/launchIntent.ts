import { stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { SessionState } from "./sessionStore.ts";

const OPEN_MARKER = "--adcode-open";
const COMMAND_MARKER = "--adcode-command";

/** A command id as the registry spells them: `ai.showUsage`, `tools.open`, `git.commit`. */
const COMMAND_ID = /^[A-Za-z][A-Za-z0-9._-]{0,79}$/;

/**
 * The command `adcode features open <feature>` asked the window to run once it is ready.
 *
 * The terminal app reaches every feature this way, including the ones that only exist as
 * part of the workbench (the minimap, the Tools page). Only the shape is checked here: the
 * renderer's registry runs known ids and ignores anything else, exactly as it does for a
 * menu item, so an unknown id opens the app and does nothing more.
 */
export function launchCommandFromArguments(arguments_: readonly string[]): string | null {
  const marker = arguments_.indexOf(COMMAND_MARKER);
  const requested = marker < 0 ? undefined : arguments_[marker + 1];
  return requested !== undefined && COMMAND_ID.test(requested) ? requested : null;
}

/** Resolve the optional path passed by `adcode open` into the normal session shape. */
export async function launchSessionFromArguments(
  arguments_: readonly string[],
  cwd: string,
): Promise<SessionState | null> {
  const marker = arguments_.indexOf(OPEN_MARKER);
  const requested = marker < 0 ? undefined : arguments_[marker + 1];
  if (requested === undefined || requested.length === 0) return null;

  const target = resolve(cwd, requested);
  try {
    const info = await stat(target);
    if (info.isDirectory()) return { root: target, openFiles: [], activeFile: null };
    if (info.isFile()) {
      return { root: dirname(target), openFiles: [target], activeFile: target };
    }
  } catch {
    // A missing command-line target must not prevent ADCode from opening normally.
  }
  return null;
}
