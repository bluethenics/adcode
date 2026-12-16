import type { ProjectEntry, ProjectLanguageCompletion } from "@t3tools/contracts";
import { isHostPath } from "@t3tools/shared/path";

import { fileBreadcrumbChildren } from "./filePath";

export interface EditorPosition {
  readonly line: number;
  readonly character: number;
}

export type EditorCompletion = ProjectLanguageCompletion & { readonly cursor?: EditorPosition };

export function pathToComplete(relativePath: string, line: string, caret: EditorPosition) {
  if (isHostPath(relativePath) || relativePath.includes("\\") || relativePath.includes(":"))
    return null;
  let quote = "";
  let start = 0;
  for (let i = 0; i < caret.character; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = "";
    } else if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      start = i + 1;
    }
  }
  if (!quote) return null;
  const prefix = line.slice(start, caret.character);
  if (
    /[\\:?#"'`<>]|\$\{|\/\//.test(prefix) ||
    prefix.startsWith("~") ||
    (!/^(?:\.\.?\/|\/)/.test(prefix) &&
      !/(?:^|\s)(?:src|href|poster|action)\s*=\s*$/i.test(line.slice(0, start - 1)))
  )
    return null;

  const parts = prefix.split("/");
  const partial = parts.pop() ?? "";
  const directory = prefix.startsWith("/") ? [] : relativePath.split("/").slice(0, -1);
  for (const part of parts) {
    if (part === "..") {
      if (!directory.pop()) return null;
    } else if (part !== "." && part !== "") {
      directory.push(part);
    }
  }
  if (
    directory.some(
      (part) => !part || part === "." || part === ".." || part === "~" || hidden.has(part),
    )
  )
    return null;
  const after = line.slice(caret.character);
  const closing = after.indexOf(quote);
  if (after && (closing < 0 || /[\\/:?#"'`<>\s]|\$\{/.test(after.slice(0, closing)))) return null;
  return {
    directoryPath: directory.join("/"),
    partial: partial.toLowerCase(),
    replace: {
      startLine: caret.line + 1,
      endLine: caret.line + 1,
      startColumn: caret.character + 1 - partial.length,
      endColumn: caret.character + 1 + Math.max(0, closing),
    },
  };
}

const hidden = new Set([".git", "node_modules", ".next", ".DS_Store"]);

export function pathCompletions(
  target: NonNullable<ReturnType<typeof pathToComplete>>,
  entries: readonly ProjectEntry[],
  labels: { readonly file: string; readonly directory: string },
): EditorCompletion[] {
  return fileBreadcrumbChildren(entries, target.directoryPath)
    .filter(
      ({ ignored, label }) =>
        !ignored &&
        !hidden.has(label) &&
        label !== "." &&
        label !== ".." &&
        !/[\\:?#"'`<>\r\n]|\$\{/.test(label) &&
        label.toLowerCase().startsWith(target.partial),
    )
    .slice(0, 100)
    .map(({ kind, label }) => {
      const insertText = kind === "directory" ? label + "/" : label;
      return {
        label: insertText,
        kind: labels[kind],
        insertText,
        replace: target.replace,
        cursor: {
          line: target.replace.startLine - 1,
          character: target.replace.startColumn - 1 + insertText.length,
        },
      };
    });
}

// The marker is removed before applying one undoable edit. Keep filenames out of executable code.
const templates = [
  [
    "HTML",
    ["html", "htm"],
    '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <title>$0</title>\n  </head>\n  <body>\n  </body>\n</html>\n',
  ],
  ["CSS", ["css"], ":root {\n  $0\n}\n\n* {\n  box-sizing: border-box;\n}\n"],
  ["JavaScript", ["js", "jsx", "mjs"], "export function main() {\n  $0\n}\n"],
  ["TypeScript", ["ts", "tsx", "mts"], "export function main(): void {\n  $0\n}\n"],
  [
    "Python",
    ["py"],
    'def main() -> None:\n    $0pass\n\n\nif __name__ == "__main__":\n    main()\n',
  ],
  ["C", ["c"], "#include <stdio.h>\n\nint main(void) {\n    $0\n    return 0;\n}\n"],
  ["C++", ["cc", "cpp", "cxx"], "#include <iostream>\n\nint main() {\n    $0\n    return 0;\n}\n"],
  [
    "Java",
    ["java"],
    "class Main {\n    public static void main(String[] args) {\n        $0\n    }\n}\n",
  ],
  [
    "C#",
    ["cs"],
    "using System;\n\nclass Program\n{\n    static void Main()\n    {\n        $0\n    }\n}\n",
  ],
  ["Go", ["go"], "package main\n\nfunc main() {\n\t$0\n}\n"],
  ["Rust", ["rs"], "fn main() {\n    $0\n}\n"],
  ["PHP", ["php"], "<?php\n\ndeclare(strict_types=1);\n\n$0\n"],
  ["Ruby", ["rb"], "def main\n  $0\nend\n\nmain if __FILE__ == $PROGRAM_NAME\n"],
  ["Bash", ["bash"], "#!/usr/bin/env bash\nset -euo pipefail\n\n$0\n"],
  ["Shell", ["sh"], "#!/bin/sh\nset -eu\n\n$0\n"],
  ["PowerShell", ["ps1"], "$ErrorActionPreference = 'Stop'\n\n$0\n"],
  ["JSON", ["json"], "{\n  $0\n}\n"],
  ["Markdown", ["md", "markdown"], "# $0\n\n"],
  ["Lua", ["lua"], "local function main()\n    $0\nend\n\nmain()\n"],
  ["Swift", ["swift"], "import Foundation\n\n$0\n"],
  ["Kotlin", ["kt"], "fun main() {\n    $0\n}\n"],
  ["Dart", ["dart"], "void main() {\n  $0\n}\n"],
  ["R", ["r"], "main <- function() {\n  $0\n}\n\nmain()\n"],
  ["Perl", ["pl"], "#!/usr/bin/env perl\nuse strict;\nuse warnings;\n\n$0\n"],
] satisfies [string, string[], string][];

export function emptyFileTemplate(relativePath: string, kind: string): EditorCompletion | null {
  const ext = /[^/\\]\.(\w+)$/.exec(relativePath)?.[1]?.toLowerCase();
  if (!ext || /\.d\.m?ts$/i.test(relativePath)) return null;
  const match = templates.find(([, extensions]) => extensions.includes(ext));
  if (!match) return null;
  const [label, , text] = match;
  const before = text.slice(0, text.indexOf("$0")).split("\n");
  return {
    kind,
    label,
    insertText: text.replace("$0", ""),
    cursor: { line: before.length - 1, character: before.at(-1)?.length ?? 0 },
  };
}
