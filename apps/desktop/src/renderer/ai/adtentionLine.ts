import type { AdtentionLineView } from "../../shared/api.ts";
import { adFloor, clickTooSoon } from "./sponsoredReply.ts";

/**
 * ADtention's sponsor line in the chat's working row (2026-11-29): "Sponsored · <line> · Open"
 * beside "Thinking" while the assistant works, gone when the answer is done.
 *
 * A wait state is what ADtention sells, and the working row is where somebody waiting looks.
 * The line is ADCode's own drawing - plain text set with `textContent`, no partner script, no
 * HTML from anyone - so it can sit in the editor's window, and its link stays in the main
 * process: a click asks main to open the line by its id (main/adtentionAds.ts).
 *
 * ADtention counts a line when it serves it, so this asks only when the line will be seen: the
 * window on screen, the row showing for this conversation, and no other ad holding the floor -
 * not beside Gravity's card, which may share the screen with no other ad, nor while a direct
 * ADCode advertiser's card has the strip. It waits a moment first, so a turn that is over in a
 * second asks nothing at all.
 */
export const ADTENTION_ASK_DELAY_MS = 1_500;

export interface AdtentionLineDeps {
  /** Asks main for this message's line; null when there is none. */
  readonly fetchLine: (sessionId: string) => Promise<AdtentionLineView | null>;
  readonly open: (impressionId: string) => void;
  /** The conversation whose working row is on screen now, or null when no row shows. */
  readonly workingFor: () => string | null;
  /** Whether a direct ADCode advertiser's card has the strip (sponsorStrip.yieldTo). */
  readonly yielding: () => boolean;
  readonly visible?: () => boolean;
  readonly now?: () => number;
  readonly delayMs?: number;
}

export function createAdtentionLine(deps: AdtentionLineDeps): { readonly element: HTMLElement; ask(sessionId: string): void; clear(): void } {
  const now = deps.now ?? Date.now;
  const visible = deps.visible ?? (() => document.visibilityState === "visible");
  const element = document.createElement("span");
  element.className = "chat-working-sponsor";
  element.hidden = true;
  let shownAt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped by every ask and clear, so a late answer for an old turn is dropped. */
  let generation = 0;

  const clear = (): void => {
    generation += 1;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    element.hidden = true;
    element.replaceChildren();
    adFloor.adtention = false;
  };

  const may = (sessionId: string): boolean => visible() && deps.workingFor() === sessionId && !adFloor.gravity && !adFloor.toast && !deps.yielding();

  const paint = (line: AdtentionLineView): void => {
    const label = document.createElement("span");
    label.className = "chat-working-sponsor-label";
    label.textContent = line.test ? "Sponsored · test" : "Sponsored";
    const text = document.createElement("span");
    text.className = "chat-working-sponsor-text";
    text.textContent = line.text;
    text.title = line.text;
    element.replaceChildren(label, text);
    if (line.opens) {
      const open = document.createElement("button");
      open.type = "button";
      open.className = "chat-working-sponsor-open";
      open.textContent = "Open ↗";
      open.setAttribute("aria-label", `Open the sponsor: ${line.text}`);
      open.addEventListener("click", (event) => {
        // A real click, and not one that landed as the line slid in under a moving pointer.
        if (!event.isTrusted || clickTooSoon(shownAt, now())) return;
        deps.open(line.impressionId);
      });
      element.append(open);
    }
    shownAt = now();
    element.hidden = false;
    adFloor.adtention = true;
  };

  return {
    element,
    ask(sessionId) {
      clear();
      const mine = generation;
      timer = setTimeout(() => {
        timer = null;
        if (mine !== generation || !may(sessionId)) return;
        void deps.fetchLine(sessionId).then((line) => {
          // The turn may have ended, or another ad taken the floor, while the line was on its way.
          if (line === null || mine !== generation || !may(sessionId)) return;
          paint(line);
        }).catch(() => undefined);
      }, deps.delayMs ?? ADTENTION_ASK_DELAY_MS);
    },
    clear,
  };
}
