"use client";

import { useInView } from "./motion";

export interface DiffLine {
  sign: "-" | "+";
  text: string;
}

/**
 * A before-and-after written as a diff, which is how the people reading it compare things
 * all day. Lines type in once, in order, when the block scrolls into view. It is a list, so
 * a screen reader hears each line with "removed" or "added" in front of it.
 */
export function AsciiDiff({ file, lines, label }: { file: string; lines: readonly DiffLine[]; label: string }) {
  const ref = useInView<HTMLUListElement>(0.3);
  const added = lines.filter((line) => line.sign === "+").length;
  const removed = lines.length - added;
  return (
    <ul className="ascii-diff" ref={ref} aria-label={label}>
      <li className="ascii-diff-head" aria-hidden="true">
        <span>{file}</span>
        <span><b>+{added}</b> -{removed}</span>
      </li>
      {lines.map((line, index) => (
        <li key={`${line.sign}${line.text}`} data-sign={line.sign} style={{ "--i": index } as React.CSSProperties}>
          <span aria-hidden="true">{line.sign}</span>
          <span><span className="sr-only">{line.sign === "+" ? "Added: " : "Removed: "}</span>{line.text}</span>
        </li>
      ))}
    </ul>
  );
}
