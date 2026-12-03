/**
 * The character grid every ASCII animation on the site draws into.
 *
 * A scene is a pure function of time that writes characters and a colour class into a
 * fixed-size grid; the grid then folds each row into runs of one class. Keeping scenes pure
 * means the server can render the same first frame the browser animates from (no jump on
 * hydration), reduced motion can show one honest still frame, and tests can read a frame as
 * plain text.
 *
 * Only code page 437 characters are drawn (box drawing ┌─┐│└┘├┤┬┴┼, blocks █▓▒░■, √ · •
 * ►◄▲▼). Those exist in Consolas, Menlo, SF Mono, DejaVu and Liberation Mono alike, so a
 * row lines up in every monospace font a visitor might fall back to. Rounded corners, ✓ and
 * the eighth blocks do not, and one fallback glyph a few pixels wider breaks the whole box.
 */

export type Segment = readonly [text: string, className?: string];
export type Line = readonly Segment[];
export type Frame = readonly Line[];

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (character) => ESCAPES[character] ?? character);
}

/** A frame as markup for a `<pre>`: one span per coloured run, newlines between rows. */
export function frameToHtml(frame: Frame): string {
  return frame
    .map((line) =>
      line
        .map(([text, className]) => (className === undefined ? escapeHtml(text) : `<span class="${className}">${escapeHtml(text)}</span>`))
        .join(""),
    )
    .join("\n");
}

/** A frame as plain text, for tests and for the accessible fallback. */
export function frameToText(frame: Frame): string {
  return frame.map((line) => line.map(([text]) => text).join("")).join("\n");
}

export class Grid {
  readonly width: number;
  readonly height: number;
  private readonly characters: string[];
  private readonly classes: (string | undefined)[];
  private clipLeft = 0;
  private clipRight: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.characters = new Array<string>(width * height).fill(" ");
    this.classes = new Array<string | undefined>(width * height).fill(undefined);
    this.clipRight = width - 1;
  }

  /** Columns outside [left, right] are left untouched by every write until `unclip`. */
  clip(left: number, right: number): this {
    this.clipLeft = Math.max(0, left);
    this.clipRight = Math.min(this.width - 1, right);
    return this;
  }

  unclip(): this {
    this.clipLeft = 0;
    this.clipRight = this.width - 1;
    return this;
  }

  /** Writes `text` from column `x` on row `y`, clipped to the grid and the clip window. */
  put(x: number, y: number, text: string, className?: string): this {
    if (y < 0 || y >= this.height) return this;
    let column = x;
    for (const character of text) {
      if (column >= this.clipLeft && column <= this.clipRight) {
        const index = y * this.width + column;
        this.characters[index] = character;
        this.classes[index] = className;
      }
      column += 1;
    }
    return this;
  }

  /** Blanks a rectangle, so whatever is drawn next sits on clean ground. */
  clear(x: number, y: number, width: number, height: number): this {
    for (let row = y; row < y + height; row++) this.put(x, row, " ".repeat(width));
    return this;
  }

  /** A single-line box. A title, when given, sits in the top edge after two dashes. */
  box(x: number, y: number, width: number, height: number, className?: string, title?: string, titleClass?: string): this {
    const inner = Math.max(0, width - 2);
    this.put(x, y, `┌${"─".repeat(inner)}┐`, className);
    for (let row = y + 1; row < y + height - 1; row++) {
      this.put(x, row, "│", className);
      this.put(x + width - 1, row, "│", className);
    }
    this.put(x, y + height - 1, `└${"─".repeat(inner)}┘`, className);
    if (title !== undefined && title.length > 0 && inner > 4) this.put(x + 2, y, ` ${title.slice(0, inner - 4)} `, titleClass ?? className);
    return this;
  }

  /** The grid folded into rows of same-class runs. */
  frame(): Frame {
    const rows: Line[] = [];
    for (let row = 0; row < this.height; row++) {
      const line: Segment[] = [];
      let text = "";
      let current: string | undefined;
      for (let column = 0; column < this.width; column++) {
        const index = row * this.width + column;
        const className = this.classes[index];
        if (column > 0 && className !== current) {
          line.push(current === undefined ? [text] : [text, current]);
          text = "";
        }
        current = className;
        text += this.characters[index];
      }
      line.push(current === undefined ? [text] : [text, current]);
      rows.push(line);
    }
    return rows;
  }
}

/** Words wrapped to `width` columns; a word longer than the width is cut, never overflowed. */
export function wrap(text: string, width: number, maxLines = Infinity): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const piece = word.length > width ? word.slice(0, width) : word;
    if (current.length === 0) current = piece;
    else if (current.length + 1 + piece.length <= width) current += ` ${piece}`;
    else {
      lines.push(current);
      current = piece;
    }
  }
  if (current.length > 0) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const last = kept[maxLines - 1] ?? "";
    kept[maxLines - 1] = last.length >= width ? `${last.slice(0, width - 1)}.` : `${last}.`;
    return kept;
  }
  return lines;
}

/** Eases 0..1 the way a card settles: fast, then gently. */
export const easeOut = (progress: number): number => 1 - Math.pow(1 - Math.min(Math.max(progress, 0), 1), 3);

/** A bar of `width` cells, `filled` of them solid. */
export function bar(filled: number, width: number, solid = "█", empty = "░"): string {
  const count = Math.max(0, Math.min(width, Math.round(filled)));
  return solid.repeat(count) + empty.repeat(width - count);
}

/** Colours a line of code: keywords, strings and comments, the way the editor would. */
const TOKEN = /(\/\/.*$|#.*$|"[^"]*"?|'[^']*'?|\b(?:export|async|function|const|await|return|fn|let|def|import|from|pub|use|impl|if|for|in|mut|match|class|self|type|interface|package|func|go)\b)/g;

export function highlight(code: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of code.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) segments.push([code.slice(last, index)]);
    const token = match[0];
    const kind = token.startsWith("//") || token.startsWith("#") ? "a-dim" : token.startsWith('"') || token.startsWith("'") ? "a-str" : "a-kw";
    segments.push([token, kind]);
    last = index + token.length;
  }
  if (last < code.length) segments.push([code.slice(last)]);
  return segments;
}
