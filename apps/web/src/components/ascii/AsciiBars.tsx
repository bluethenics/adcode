"use client";

import { useInView } from "./motion";

export interface BarRow {
  label: string;
  /** The number the bar's length is drawn from. */
  value: number;
  /** What the reader sees, e.g. "$1,000" or "Not published". */
  display: string;
  /** The row this chart is about. */
  ours?: boolean;
  /** No number to draw: the bar is left empty and the display explains why. */
  unknown?: boolean;
}

/**
 * A comparison as a real table, with each value drawn as a bar of block characters that
 * types itself out, in character steps, the first time the table scrolls into view.
 * Linear on purpose: when one price is a thousand times another, the picture should say so.
 */
export function AsciiBars({ rows, caption, width = 34, unit }: { rows: readonly BarRow[]; caption: string; width?: number; unit?: string }) {
  const ref = useInView<HTMLTableElement>(0.4);
  const max = Math.max(...rows.filter((row) => row.unknown !== true).map((row) => row.value), 1);
  return (
    <table className="ascii-bars" ref={ref}>
      <caption>{caption}</caption>
      <thead className="sr-only">
        <tr><th scope="col">Option</th><th scope="col">{unit ?? "Value"}</th></tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const cells = row.unknown === true ? 0 : Math.max(1, Math.round((row.value / max) * width));
          return (
            <tr key={row.label} data-ours={row.ours === true ? "true" : undefined}>
              <th scope="row">{row.label}</th>
              <td>
                <div className="ascii-bar-cell">
                <span className="ascii-bar" aria-hidden="true" style={{ "--n": cells, "--w": width, "--i": index } as React.CSSProperties}>
                  <span className="ascii-bar-fill">{row.unknown === true ? "" : "█".repeat(cells)}</span>
                  <span className="ascii-bar-rest">{row.unknown === true ? "? ".repeat(Math.ceil(width / 2)).slice(0, width) : "·".repeat(Math.max(0, width - cells))}</span>
                </span>
                <span className="ascii-bar-value">{row.display}</span>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
