import type {
  EnvironmentId,
  ProjectFileCommit,
  ProjectLanguageLocation,
  ProjectLanguageQueryInput,
  ProjectLanguageResult,
  ProjectLanguageSymbol,
} from "@t3tools/contracts";
import { executeAtomQuery, runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { msg } from "gt-react";
import { useRef, useState, type KeyboardEvent } from "react";

import { getClientSettings } from "~/hooks/useSettings";
import { m } from "~/i18n/messages";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";

import {
  type EditorCompletion,
  type EditorPosition,
  emptyFileTemplate,
  pathCompletions,
  pathToComplete,
} from "./editorCompletions";

/** The slice of the editor these actions use; the real editor satisfies it. */
export interface LanguageEditorHandle {
  getText(): string;
  getViewState(): {
    readonly selections?: readonly {
      readonly start: { readonly line: number; readonly character: number };
      readonly end: { readonly line: number; readonly character: number };
    }[];
  };
  setSelections(
    selections: { start: EditorPosition; end: EditorPosition; direction: "none" }[],
  ): void;
  applyEdits(
    edits: {
      readonly range: {
        readonly start: { readonly line: number; readonly character: number };
        readonly end: { readonly line: number; readonly character: number };
      };
      readonly newText: string;
    }[],
  ): void;
}

export type LanguagePanelState =
  | { readonly kind: "none" }
  | { readonly kind: "working"; readonly label: string }
  | { readonly kind: "hover"; readonly text: string }
  | { readonly kind: "message"; readonly text: string; readonly installHint?: string }
  | {
      readonly kind: "completions";
      readonly items: readonly EditorCompletion[];
      readonly at: CompletionSnapshot;
      readonly index: number;
    }
  | {
      readonly kind: "locations";
      readonly items: readonly ProjectLanguageLocation[];
      readonly index: number;
    }
  | {
      readonly kind: "history";
      readonly line: number;
      readonly blame: ProjectFileCommit | null;
      readonly uncommitted: boolean;
      readonly commits: readonly ProjectFileCommit[];
    }
  | {
      readonly kind: "symbols";
      readonly items: readonly ProjectLanguageSymbol[];
      readonly index: number;
    };

interface CompletionSnapshot {
  readonly editor: LanguageEditorHandle;
  readonly contents: string;
  readonly caret: EditorPosition;
}

function singleCaret(editor: LanguageEditorHandle) {
  const selections = editor.getViewState().selections;
  if (selections && selections.length > 1) return null;
  const selection = selections?.[0];
  if (!selection) return { line: 0, character: 0 };
  const { start, end } = selection;
  return start.line === end.line && start.character === end.character ? start : null;
}

function isCurrent(editor: LanguageEditorHandle | null, at: CompletionSnapshot) {
  if (editor !== at.editor || editor.getText() !== at.contents) return false;
  const caret = singleCaret(editor);
  return caret?.line === at.caret.line && caret.character === at.caret.character;
}

const NONE: LanguagePanelState = { kind: "none" };

type Kind = ProjectLanguageQueryInput["kind"];

const message = (text: string): LanguagePanelState => ({ kind: "message", text });

function editorEdits(result: ProjectLanguageResult) {
  return result.edits.map((edit) => ({
    range: {
      start: { line: edit.startLine - 1, character: edit.startColumn - 1 },
      end: { line: edit.endLine - 1, character: edit.endColumn - 1 },
    },
    newText: edit.text,
  }));
}

/** Why a query produced nothing to show, in the words a person needs. */
function messageFor(result: ProjectLanguageResult): LanguagePanelState | null {
  switch (result.status) {
    case "ok":
      return null;
    case "unsupported":
      return message(m(msg("No language server covers this kind of file.")));
    case "not-installed":
      return {
        kind: "message",
        text: `${m(msg("Not installed:"))} ${result.server ?? ""}`.trim(),
        ...(result.installHint === undefined ? {} : { installHint: result.installHint }),
      };
    case "failed":
      return message(result.message ?? m(msg("The language server did not answer.")));
  }
}

/**
 * Hover, go to definition, completion and format for the file in the editor.
 *
 * Keys, chosen to match what people already press: F1 shows information about the symbol at
 * the cursor, F12 goes to its definition, Ctrl/Cmd+Space lists completions, Shift+Alt+F formats
 * the file. They are caught before the editor sees them, and only while this file is open.
 */
export function useLanguageActions(input: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly relativePath: string;
  readonly getEditor: () => LanguageEditorHandle | null;
  readonly openLocation: (relativePath: string, line: number) => void;
}) {
  const { environmentId, cwd, relativePath, getEditor, openLocation } = input;
  const [panel, setPanel] = useState<LanguagePanelState>(NONE);

  const request = useRef(0);
  const close = () => {
    request.current++;
    setPanel(NONE);
  };

  const query = async (kind: Kind, quiet = false): Promise<ProjectLanguageResult | null> => {
    const editor = getEditor();
    if (editor === null) return null;
    const id = quiet ? undefined : ++request.current;
    const contents = editor.getText();
    const caret = editor.getViewState().selections?.[0]?.start ?? { line: 0, character: 0 };
    const outcome = await runAtomCommand(appAtomRegistry, projectEnvironment.language, {
      environmentId,
      input: {
        cwd,
        relativePath,
        contents,
        kind,
        line: caret.line + 1,
        column: caret.character + 1,
        tabSize: 2,
        insertSpaces: true,
      },
    });
    if (id !== undefined && request.current !== id) return null;
    if (getEditor() !== editor || editor.getText() !== contents) {
      if (!quiet) setPanel(NONE);
      return null;
    }
    if (outcome._tag !== "Success") {
      if (!quiet) setPanel(message(m(msg("The language server could not be reached."))));
      return null;
    }
    return outcome.value;
  };

  const draft = useRef<{ contents: string; handled: boolean } | null>(null);
  const applying = useRef(false);
  const onEdit = (contents: string) => {
    if (panel.kind === "completions" || panel.kind === "working") close();
    if (!applying.current && draft.current?.contents !== contents) {
      draft.current = { contents, handled: false };
    }
  };
  const onSaved = async () => {
    const saved = draft.current;
    if (!saved || saved.handled) return;
    saved.handled = true;
    const editor = getEditor();
    if (!editor) return;
    // Save the user's text first. Only apply a response to the precise draft it was requested for.
    for (const kind of ["organize", "format"] as const) {
      const setting = kind === "organize" ? "organizeImportsOnSave" : "formatOnSave";
      if (!getClientSettings()[setting]) continue;
      if (draft.current !== saved || getEditor() !== editor || editor.getText() !== saved.contents)
        return;
      const result = await query(kind, true);
      if (draft.current !== saved || getEditor() !== editor || editor.getText() !== saved.contents)
        return;
      if (result?.status !== "ok" || !result.edits.length || !getClientSettings()[setting])
        continue;
      // Editors may report the resulting edit synchronously or on their next render.
      applying.current = true;
      try {
        editor.applyEdits(editorEdits(result));
        saved.contents = editor.getText();
      } finally {
        applying.current = false;
      }
    }
  };

  const hover = async () => {
    setPanel({ kind: "working", label: m(msg("Looking up")) });
    const result = await query("hover");
    if (result === null) return;
    const problem = messageFor(result);
    if (problem !== null) return setPanel(problem);
    setPanel(
      result.hover === undefined
        ? message(m(msg("Nothing is known about what is under the cursor.")))
        : { kind: "hover", text: result.hover },
    );
  };

  const goToDefinition = async () => {
    setPanel({ kind: "working", label: m(msg("Finding the definition")) });
    const result = await query("definition");
    if (result === null) return;
    const problem = messageFor(result);
    if (problem !== null) return setPanel(problem);
    const inside = result.definitions.find((one) => one.relativePath !== undefined);
    if (inside?.relativePath !== undefined) {
      setPanel(NONE);
      return openLocation(inside.relativePath, inside.line);
    }
    const outside = result.definitions[0];
    setPanel(
      message(
        outside === undefined
          ? m(msg("No definition was found."))
          : `${m(msg("Defined outside this project:"))} ${outside.path}`,
      ),
    );
  };

  const complete = async () => {
    const editor = getEditor();
    if (editor === null) return;
    const caret = singleCaret(editor);
    if (!caret) return close();
    const contents = editor.getText();
    const at = { editor, contents, caret };
    const id = ++request.current;
    const show = (items: readonly EditorCompletion[]) => {
      if (id !== request.current) return;
      if (!isCurrent(getEditor(), at)) return close();
      setPanel(
        items.length === 0
          ? message(m(msg("No completions here.")))
          : { kind: "completions", items, index: 0, at },
      );
    };

    if (contents === "") {
      const template = emptyFileTemplate(relativePath, m(msg("File template")));
      if (template) return show([template]);
    }
    setPanel({ kind: "working", label: m(msg("Asking for completions")) });
    const line = contents.split("\n")[caret.line]?.replace(/\r$/, "") ?? "";
    const target = pathToComplete(relativePath, line, caret);
    if (target) {
      const atom = projectEnvironment.listEntries({
        environmentId,
        input: { cwd, directoryPath: target.directoryPath },
      });
      const listing = await executeAtomQuery(appAtomRegistry, atom, {
        refresh: true,
        reportFailure: false,
        reportDefect: false,
      });
      if (id !== request.current) return;
      if (!isCurrent(getEditor(), at)) return close();
      if (listing._tag === "Success") {
        return show(
          pathCompletions(target, listing.value.entries, {
            file: m(msg("File")),
            directory: m(msg("Folder")),
          }),
        );
      }
    }
    const result = await query("completion", true);
    if (id !== request.current) return;
    if (!isCurrent(getEditor(), at)) return close();
    if (!result) return setPanel(message(m(msg("The language server could not be reached."))));
    const problem = messageFor(result);
    if (problem !== null) return setPanel(problem);
    show(result.completions);
  };

  const format = async () => {
    setPanel({ kind: "working", label: m(msg("Formatting")) });
    const result = await query("format");
    const editor = getEditor();
    if (result === null || editor === null) return;
    const problem = messageFor(result);
    if (problem !== null) return setPanel(problem);
    if (result.edits.length === 0) return setPanel(message(m(msg("Already formatted."))));
    editor.applyEdits(editorEdits(result));
    setPanel(message(m(msg("Formatted."))));
  };

  const findReferences = async () => {
    setPanel({ kind: "working", label: m(msg("Finding references")) });
    const result = await query("references");
    if (result === null) return;
    const problem = messageFor(result);
    if (problem !== null) return setPanel(problem);
    setPanel(
      result.definitions.length === 0
        ? message(m(msg("No references found.")))
        : { kind: "locations", items: result.definitions, index: 0 },
    );
  };

  const jumpToLocation = (item: ProjectLanguageLocation) => {
    if (item.relativePath === undefined) {
      return setPanel(message(`${m(msg("Defined outside this project:"))} ${item.path}`));
    }
    setPanel(NONE);
    openLocation(item.relativePath, item.line);
  };

  const organizeImports = async () => {
    setPanel({ kind: "working", label: m(msg("Organizing imports")) });
    const result = await query("organize");
    const editor = getEditor();
    if (result === null || editor === null) return;
    const problem = messageFor(result);
    if (problem !== null) return setPanel(problem);
    if (result.edits.length === 0)
      return setPanel(message(m(msg("Imports are already in order."))));
    editor.applyEdits(editorEdits(result));
    setPanel(message(m(msg("Imports organized."))));
  };

  const history = async () => {
    const editor = getEditor();
    if (editor === null) return;
    const caret = editor.getViewState().selections?.[0]?.start ?? { line: 0, character: 0 };
    setPanel({ kind: "working", label: m(msg("Reading the file's history")) });
    const id = ++request.current;
    const outcome = await runAtomCommand(appAtomRegistry, projectEnvironment.fileHistory, {
      environmentId,
      input: { cwd, relativePath, line: caret.line + 1 },
    });
    if (id !== request.current || getEditor() !== editor) return;
    if (outcome._tag !== "Success") {
      return setPanel(message(m(msg("Git could not be reached."))));
    }
    const result = outcome.value;
    if (result.status === "no-git") {
      return setPanel(message(m(msg("This folder is not a git repository."))));
    }
    if (result.status === "untracked") {
      return setPanel(message(m(msg("Git has not recorded this file yet."))));
    }
    if (result.status === "failed") {
      return setPanel(message(result.message ?? m(msg("Git could not read this file's history."))));
    }
    setPanel({
      kind: "history",
      line: caret.line + 1,
      blame: result.blame ?? null,
      uncommitted: result.uncommitted,
      commits: result.commits,
    });
  };

  const outline = async () => {
    setPanel({ kind: "working", label: m(msg("Reading the outline")) });
    const result = await query("symbols");
    if (result === null) return;
    const problem = messageFor(result);
    if (problem !== null) return setPanel(problem);
    setPanel(
      result.symbols.length === 0
        ? message(m(msg("This file has no symbols.")))
        : { kind: "symbols", items: result.symbols, index: 0 },
    );
  };

  const jumpToSymbol = (item: ProjectLanguageSymbol) => {
    setPanel(NONE);
    openLocation(relativePath, item.line);
  };

  const accept = (item: EditorCompletion) => {
    if (
      panel.kind !== "completions" ||
      !panel.items.includes(item) ||
      !isCurrent(getEditor(), panel.at)
    )
      return close();
    const { editor, caret } = panel.at;
    const range =
      item.replace === undefined
        ? wordBefore(editor.getText(), caret)
        : {
            start: { line: item.replace.startLine - 1, character: item.replace.startColumn - 1 },
            end: { line: item.replace.endLine - 1, character: item.replace.endColumn - 1 },
          };
    close();
    editor.applyEdits([{ range, newText: item.insertText }]);
    if (item.cursor && getEditor() === editor) {
      editor.setSelections([{ start: item.cursor, end: item.cursor, direction: "none" }]);
    }
  };

  const onKeyDownCapture = (event: KeyboardEvent) => {
    const mod = event.ctrlKey || event.metaKey;
    const take = (run: () => void) => {
      event.preventDefault();
      event.stopPropagation();
      run();
    };

    if (panel.kind === "locations") {
      const count = panel.items.length;
      if (event.key === "ArrowDown") {
        return take(() => setPanel({ ...panel, index: (panel.index + 1) % count }));
      }
      if (event.key === "ArrowUp") {
        return take(() => setPanel({ ...panel, index: (panel.index - 1 + count) % count }));
      }
      if (event.key === "Enter") {
        const chosen = panel.items[panel.index];
        return take(() => (chosen === undefined ? setPanel(NONE) : jumpToLocation(chosen)));
      }
    }
    if (panel.kind === "symbols") {
      const count = panel.items.length;
      if (event.key === "ArrowDown") {
        return take(() => setPanel({ ...panel, index: (panel.index + 1) % count }));
      }
      if (event.key === "ArrowUp") {
        return take(() => setPanel({ ...panel, index: (panel.index - 1 + count) % count }));
      }
      if (event.key === "Enter") {
        const chosen = panel.items[panel.index];
        return take(() => (chosen === undefined ? setPanel(NONE) : jumpToSymbol(chosen)));
      }
    }
    if (panel.kind === "completions") {
      const count = panel.items.length;
      if (event.key === "ArrowDown") {
        return take(() => setPanel({ ...panel, index: (panel.index + 1) % count }));
      }
      if (event.key === "ArrowUp") {
        return take(() => setPanel({ ...panel, index: (panel.index - 1 + count) % count }));
      }
      if (event.key === "Enter" || event.key === "Tab") {
        const chosen = panel.items[panel.index];
        return take(() => (chosen === undefined ? setPanel(NONE) : accept(chosen)));
      }
    }
    if (panel.kind !== "none" && event.key === "Escape") return take(close);
    if (panel.kind === "completions" && !["Control", "Shift", "Alt", "Meta"].includes(event.key))
      close();

    if (event.key === "F1") return take(() => void hover());
    if (event.key === "F12" && event.shiftKey) return take(() => void findReferences());
    if (event.key === "F12") return take(() => void goToDefinition());
    if (event.shiftKey && event.altKey && event.code === "KeyO") {
      return take(() => void organizeImports());
    }
    if (event.shiftKey && event.altKey && event.code === "KeyH") return take(() => void history());
    if (mod && event.shiftKey && event.code === "KeyO") return take(() => void outline());
    if (mod && event.code === "Space") return take(() => void complete());
    if (event.shiftKey && event.altKey && event.code === "KeyF") return take(() => void format());
    // Any other key means the person has moved on from a hover or message.
    if (panel.kind === "hover" || panel.kind === "message") setPanel(NONE);
  };

  return {
    panel,
    onEdit,
    onSaved,
    close,
    pick: accept,
    pickSymbol: jumpToSymbol,
    pickLocation: jumpToLocation,
    onKeyDownCapture,
    actions: {
      hover,
      goToDefinition,
      complete,
      format,
      outline,
      findReferences,
      organizeImports,
      history,
    },
  };
}

/** The identifier characters immediately before the caret, which a completion replaces. */
function wordBefore(
  text: string,
  caret: { readonly line: number; readonly character: number },
): {
  readonly start: { readonly line: number; readonly character: number };
  readonly end: { readonly line: number; readonly character: number };
} {
  const line = text.split("\n")[caret.line] ?? "";
  let start = caret.character;
  while (start > 0 && /[\w$]/.test(line[start - 1] ?? "")) start -= 1;
  return {
    start: { line: caret.line, character: start },
    end: { line: caret.line, character: caret.character },
  };
}
