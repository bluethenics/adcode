/**
 * The time under a chat message.
 *
 * It used to be relative - "just now", "3m ago" - but the label is drawn once, when the bubble
 * is made, and nothing redraws it, so every message read "just now" for as long as the chat
 * stayed open. A clock time is true for ever: 14:32 today, Yesterday 14:32, Mon 14:32 within
 * the week, 12 Nov, 14:32 before that (with the year once it is not this one). The full date
 * is on hover.
 */

const DAY_MS = 86_400_000;

/*
 * `toLocaleString` with options builds a new formatter on every call; a reopened chat stamps
 * 120 messages, so the formatters are made once per locale and kept (2026-12-04).
 */
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(locales: string | string[] | undefined, name: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${String(locales ?? "")}|${name}`;
  let made = formatters.get(key);
  if (made === undefined) {
    made = new Intl.DateTimeFormat(locales, options);
    formatters.set(key, made);
  }
  return made;
}

export function formatMessageTime(at: number, now: number = Date.now(), locales?: string | string[]): { text: string; title: string } {
  const date = new Date(at);
  const title = formatter(locales, "title", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
  const clock = formatter(locales, "clock", { hour: "2-digit", minute: "2-digit" }).format(date);
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  // A clock a little ahead of this machine's (a message from the phone) still reads as today.
  if (at >= startOfToday) return { text: clock, title };
  if (at >= startOfToday - DAY_MS) return { text: `Yesterday ${clock}`, title };
  if (at >= startOfToday - 6 * DAY_MS) return { text: `${formatter(locales, "weekday", { weekday: "short" }).format(date)} ${clock}`, title };
  const sameYear = date.getFullYear() === today.getFullYear();
  const day = formatter(locales, sameYear ? "day" : "dayYear", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
  return { text: `${day}, ${clock}`, title };
}
