"use client";

import { useMemo, useRef } from "react";
import { escapeHtml } from "./grid";
import { useFrameLoop } from "./motion";

export interface TerminalLine {
  /** A command is typed after a prompt; output appears whole. */
  kind: "cmd" | "out";
  text: string;
  /** Output tone: plain, quiet, or the money green for a result worth noticing. */
  tone?: "plain" | "dim" | "good";
}

const TYPE_MS_PER_CHAR = 38;
const OUTPUT_PAUSE_MS = 340;
const HOLD_MS = 3200;

/** When each line starts and how long it takes, so a frame is a pure function of time. */
function schedule(lines: readonly TerminalLine[]) {
  let at = 260;
  const marks = lines.map((line) => {
    const start = at;
    const length = line.kind === "cmd" ? line.text.length * TYPE_MS_PER_CHAR + 260 : OUTPUT_PAUSE_MS;
    at += length;
    return { start, length };
  });
  return { marks, total: at + HOLD_MS };
}

function render(lines: readonly TerminalLine[], marks: readonly { start: number; length: number }[], t: number, prompt: string): string {
  const out: string[] = [];
  lines.forEach((line, index) => {
    const mark = marks[index];
    if (mark === undefined || t < mark.start) return;
    if (line.kind === "cmd") {
      const typed = Math.min(line.text.length, Math.floor((t - mark.start) / TYPE_MS_PER_CHAR));
      const typing = typed < line.text.length;
      out.push(`<span class="a-money">${escapeHtml(prompt)}</span><span class="a-hl">${escapeHtml(line.text.slice(0, typed))}</span>${typing ? '<span class="a-caret">█</span>' : ""}`);
    } else {
      const tone = line.tone === "good" ? "a-money" : line.tone === "dim" ? "a-dim" : "a-txt";
      out.push(`<span class="${tone}">${escapeHtml(line.text)}</span>`);
    }
  });
  const lastMark = marks[marks.length - 1];
  if (lastMark !== undefined && t >= lastMark.start + lastMark.length) out.push(`<span class="a-money">${escapeHtml(prompt)}</span><span class="a-caret a-blink">█</span>`);
  return out.join("\n");
}

/**
 * A terminal session that types itself, then holds and starts again. The whole transcript
 * is in the server-rendered markup (as its final frame), so nothing is hidden from a reader
 * whose browser never runs the animation.
 */
export function AsciiTerminal({ lines, title, label, prompt = "$ ", className }: { lines: readonly TerminalLine[]; title: string; label: string; prompt?: string; className?: string }) {
  const { marks, total } = useMemo(() => schedule(lines), [lines]);
  const final = useMemo(() => render(lines, marks, total - 1, prompt), [lines, marks, total, prompt]);
  const shown = useRef(final);
  const ref = useFrameLoop<HTMLPreElement>(
    (elapsed) => {
      const element = ref.current;
      if (element === null) return;
      const html = render(lines, marks, elapsed % total, prompt);
      if (html === shown.current) return;
      shown.current = html;
      element.innerHTML = html;
    },
    { fps: 30, still: total - 1 },
  );

  return (
    <figure className={["ascii-terminal", className].filter(Boolean).join(" ")}>
      <figcaption className="ascii-terminal-bar"><span aria-hidden="true">┌─</span>{title}<span aria-hidden="true">─┐</span></figcaption>
      {/* Sized for the whole transcript, so typing it out never moves the page below. */}
      <pre ref={ref} className="ascii" role="img" aria-label={label} style={{ minHeight: `${(lines.length + 1) * 1.5}em` }} dangerouslySetInnerHTML={{ __html: final }} />
    </figure>
  );
}
