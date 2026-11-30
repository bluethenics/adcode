/**
 * Settings rows to Monaco editor options.
 *
 * Split out of `editorHost.ts` and deliberately Monaco-free, so the mapping can be tested
 * without a window - the same reason `layoutSizes.ts` and `fileNames.ts` are separate from
 * the shell they serve. The return type is declared here rather than imported from Monaco
 * so this file has no `monaco-editor` dependency at all; it is checked structurally where
 * `updateOptions` is called.
 *
 * The mapping earns its own file because it is where a settings row quietly becomes a lie.
 * "Multi-cursor and column select" used to be wired straight to Monaco's `columnSelection`
 * and defaulted to on, so every install shipped in column-select mode and dragging the
 * mouse across a line selected a rectangular block rather than the line. Monaco's own note
 * on the option reads "Enable that the selection with the mouse and keys is doing column
 * selection. Defaults to false" - false by default because it is a mode you enter for a
 * particular edit, not a preference that rides along with something else.
 */

import { codeFontStack, editorFont, TEXT_SIZE_SETTING } from "../appearanceModel.ts";

export interface EditorOptions {
  /** Appearance > Code font, as a CSS font-family list. */
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly lineHeight: number;
  /** Pinned to the editor's own metrics - see the note on these in `editorHost.ts`. */
  readonly suggestFontSize: number;
  readonly suggestLineHeight: number;
  readonly minimap: { readonly enabled: boolean; readonly renderCharacters: boolean };
  readonly stickyScroll: { readonly enabled: boolean };
  readonly bracketPairColorization: { readonly enabled: boolean };
  readonly guides: { readonly indentation: boolean; readonly bracketPairs: boolean };
  readonly renderWhitespace: "none" | "trailing";
  readonly folding: boolean;
  readonly multiCursorModifier: "ctrlCmd" | "alt";
  readonly multiCursorLimit: number;
  readonly columnSelection: boolean;
  readonly quickSuggestions: boolean;
  readonly suggestOnTriggerCharacters: boolean;
  readonly acceptSuggestionOnEnter: "on" | "smart" | "off";
  readonly tabCompletion: "on" | "off";
  readonly wordBasedSuggestions: "off" | "currentDocument";
  readonly suggestSelection: "first";
  readonly wordWrap: "on" | "off";
  readonly lineNumbers: "on" | "relative" | "off";
  readonly fontLigatures: boolean;
  readonly cursorBlinking: "blink" | "smooth" | "solid";
  /** The indent for new files; a file that is already indented keeps its own (detectIndentation). */
  readonly tabSize: number;
  readonly detectIndentation: true;
}

/** An enum row read defensively: a value off the disk that is not an option falls back. */
function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Monaco's own default cap. Only the lower bound of one is load-bearing. */
const MANY_CURSORS = 10000;

export function editorOptionsFor(values: Record<string, boolean | string>): EditorOptions {
  // Missing reads as on, except for the rows that default to off: a fresh profile has no
  // keys at all, and reading that as "off" would launch the editor with no folding and
  // no guides. The opt-in rows (minimap, sticky scroll, Enter-to-accept) read missing as
  // off instead, matching their schema defaults.
  const OFF_BY_DEFAULT = new Set([
    "adcode.editing.minimap",
    "adcode.editing.stickyScroll",
    "adcode.editing.acceptOnEnter",
  ]);
  const on = (id: string): boolean =>
    OFF_BY_DEFAULT.has(id) ? values[id] === true : values[id] !== false;

  // Appearance > Text size: the code gets bigger, the editor around it does not.
  const font = editorFont(values[TEXT_SIZE_SETTING]);

  return {
    // Appearance > Code font, with ADCode's own stack behind it.
    fontFamily: codeFontStack(values),
    fontSize: font.fontSize,
    lineHeight: font.lineHeight,
    suggestFontSize: font.fontSize,
    suggestLineHeight: font.lineHeight,
    minimap: { enabled: on("adcode.editing.minimap"), renderCharacters: false },
    stickyScroll: { enabled: on("adcode.editing.stickyScroll") },
    bracketPairColorization: { enabled: on("adcode.editing.bracketPairColorization") },
    guides: {
      indentation: on("adcode.editing.indentGuides"),
      bracketPairs: on("adcode.editing.bracketPairColorization"),
    },
    renderWhitespace: values["adcode.editing.trailingWhitespace"] === true ? "trailing" : "none",
    folding: on("adcode.editing.codeFolding"),
    multiCursorModifier: "ctrlCmd",

    // Monaco has no on/off for multi-cursor, but `multiCursorLimit` is a real cap, and a
    // cap of one is exactly "no second cursor". That is what the row always claimed to do.
    multiCursorLimit: on("adcode.editing.multiCursor") ? MANY_CURSORS : 1,

    // Its own row, and off unless asked for. Anything else and a preference nobody set
    // changes what dragging the mouse means.
    columnSelection: values["adcode.editing.columnSelection"] === true,

    /*
     * Suggestions.
     *
     * `acceptSuggestionOnEnter` is the row with a real cost, and it is worth being precise
     * about what it buys and what it takes. With the widget open, Enter takes the
     * highlighted suggestion rather than starting a new line - which is the whole point,
     * and is also the single most common reason someone turns completions off in disgust
     * after a stray Enter rewrote their line. Monaco's `"smart"` only accepts when the
     * completion would change the text, and that is the compromise VS Code ships.
     *
     * Enter was asked for explicitly, so `"on"` is the default. `"smart"` is what the row
     * degrades to when switched off rather than `"off"`, because Tab still needs to work
     * and a user who wanted "Enter should be a newline" wants that, not "no completions".
     */
    quickSuggestions: on("adcode.editing.suggestions"),
    suggestOnTriggerCharacters: on("adcode.editing.suggestions"),
    acceptSuggestionOnEnter: on("adcode.editing.acceptOnEnter") ? "on" : "smart",
    tabCompletion: on("adcode.editing.suggestions") ? "on" : "off",

    /*
     * Words from the current file only, never `allDocuments`.
     *
     * `allDocuments` scans every open model on every keystroke, and in a workspace with
     * thirty tabs open that is a per-character cost on the one code path §7 says nothing
     * may ever wait on. Words from the file being typed in are also simply better
     * suggestions - the identifier the user wants is nearly always one they just wrote.
     */
    wordBasedSuggestions: on("adcode.editing.wordSuggestions") ? "currentDocument" : "off",

    // Pre-select the first entry so Enter has something to take without an arrow press.
    suggestSelection: "first",

    // Layout rows. Word wrap is a setting rather than only a menu toggle, because applying
    // settings re-sends every option here - a toggle that lived only in the editor was undone
    // by the next unrelated settings change.
    wordWrap: values["adcode.editing.wordWrap"] === true ? "on" : "off",
    lineNumbers: pick(values["adcode.editing.lineNumbers"], ["on", "relative", "off"], "on"),
    fontLigatures: values["adcode.editing.fontLigatures"] !== false,
    cursorBlinking: pick(values["adcode.editing.cursorBlinking"], ["blink", "smooth", "solid"], "blink"),
    tabSize: Number(pick(values["adcode.editing.tabSize"], ["2", "4", "8"], "4")),
    detectIndentation: true,
  };
}

/**
 * How long typing must pause before auto-save writes the file (Session > Auto-save delay).
 * Long enough that it fires in a pause, short enough to be worth having; 1.2 s unless chosen.
 */
export function autoSaveDelayMs(values: Record<string, boolean | string>): number {
  return Number(pick(values["adcode.session.autoSaveDelay"], ["500", "1200", "3000", "10000"], "1200"));
}
