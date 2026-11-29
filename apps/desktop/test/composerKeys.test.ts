import { describe, expect, it } from "vitest";
import { composerEnterAction, stopButtonTitle } from "../src/renderer/ai/composerKeys.ts";

const plain = { shift: false, mod: false };
const mod = { shift: false, mod: true };
const shift = { shift: true, mod: false };
const modShift = { shift: true, mod: true };

const idle = { running: false, typed: true, queued: 0 };
const working = { running: true, typed: true, queued: 0 };

/**
 * Enter in the chat composer. Enter keeps its meaning (send, or queue while a turn runs);
 * Ctrl+Enter is the opposite while a turn runs - stop and send now - and Ctrl+Shift+Enter
 * sends the oldest queued message. Idea from T3 Code's follow-up keys.
 */
describe("what Enter does in the composer", () => {
  it("sends with Enter, and leaves Shift+Enter to make a new line", () => {
    expect(composerEnterAction(plain, idle)).toBe("submit");
    expect(composerEnterAction(shift, idle)).toBeNull();
    expect(composerEnterAction(shift, working)).toBeNull();
  });

  it("keeps Enter's queue-or-stop behaviour while a turn runs", () => {
    expect(composerEnterAction(plain, working)).toBe("submit");
    expect(composerEnterAction(plain, { ...working, typed: false })).toBe("submit");
  });

  it("makes Ctrl+Enter send now while a turn runs, and send as usual otherwise", () => {
    expect(composerEnterAction(mod, working)).toBe("sendNow");
    expect(composerEnterAction(mod, idle)).toBe("submit");
    // Nothing typed: there is nothing to send now, so it stops the turn like Enter.
    expect(composerEnterAction(mod, { ...working, typed: false })).toBe("submit");
  });

  it("sends the oldest queued message with Ctrl+Shift+Enter, and does nothing with none", () => {
    expect(composerEnterAction(modShift, { ...working, queued: 2 })).toBe("sendFirstQueued");
    expect(composerEnterAction(modShift, { ...idle, queued: 1 })).toBe("sendFirstQueued");
    expect(composerEnterAction(modShift, working)).toBe("nothing");
  });

  it("names both keys on the stop button once something is typed", () => {
    expect(stopButtonTitle(false, "Ctrl")).toBe("Stop this turn");
    expect(stopButtonTitle(true, "Cmd")).toContain("Cmd+Enter stops and sends it now");
    expect(stopButtonTitle(true, "Ctrl")).toContain("Enter queues your message");
  });
});
