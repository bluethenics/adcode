/**
 * What Enter does in the chat composer, with and without modifiers.
 *
 * Enter sends, and while a turn runs it queues what was typed for when the turn finishes -
 * the safe default, because a follow-up written mid-build is usually about that build. The
 * opposite is sometimes what is wanted: the agent is going the wrong way and the correction
 * should land now. T3 Code gives that its own key (the "opposite action" on Ctrl+Enter) and
 * one more for the oldest queued message; ADCode does the same, as its own implementation:
 *
 * - Enter: send; while a turn runs, queue (or stop, with nothing typed).
 * - Ctrl+Enter (Cmd+Enter on a Mac): send; while a turn runs, stop it and send this now.
 * - Ctrl+Shift+Enter: send the oldest queued message now.
 * - Shift+Enter: a new line, as everywhere.
 *
 * Plain TypeScript, so the table is tested without a window.
 */

export type ComposerEnterAction =
  /** What Enter has always done: `submit(true)`. */
  | "submit"
  /** Stop the running turn and send what is typed straight after. */
  | "sendNow"
  /** Send the oldest queued message now, stopping the running turn if there is one. */
  | "sendFirstQueued"
  /** A key the composer swallows: there is nothing for it to act on. */
  | "nothing";

export interface ComposerEnterKey {
  readonly shift: boolean;
  /** Ctrl on Windows and Linux, Cmd on a Mac. */
  readonly mod: boolean;
}

export interface ComposerEnterState {
  /** A turn is running in the chat on screen. */
  readonly running: boolean;
  /** Text or attachments are in the composer. */
  readonly typed: boolean;
  /** Follow-ups waiting in the queue. */
  readonly queued: number;
}

/** The action for an Enter press, or null to leave the key alone (a new line). */
export function composerEnterAction(key: ComposerEnterKey, state: ComposerEnterState): ComposerEnterAction | null {
  if (key.mod && key.shift) return state.queued > 0 ? "sendFirstQueued" : "nothing";
  if (key.shift) return null;
  if (key.mod && state.running && state.typed) return "sendNow";
  return "submit";
}

/** The stop button's tooltip: what each key would do right now. */
export function stopButtonTitle(typed: boolean, modifier: "Ctrl" | "Cmd"): string {
  return typed
    ? `Stop this turn - Enter queues your message for when it finishes, ${modifier}+Enter stops and sends it now`
    : "Stop this turn";
}
