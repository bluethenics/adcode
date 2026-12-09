import type { ProjectDiagnostic } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ChevronUpIcon, CircleAlertIcon, TriangleAlertIcon, InfoIcon } from "lucide-react";
import { useState } from "react";

import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";
import type { FileDiagnosticsState } from "./useFileDiagnostics";

const ICONS = {
  error: CircleAlertIcon,
  warning: TriangleAlertIcon,
  info: InfoIcon,
} as const;

const TONES = {
  error: "text-destructive-foreground",
  warning: "text-warning-foreground",
  info: "text-info-foreground",
} as const;

/** Worst first, then in file order, so the list does not reshuffle while typing. */
const sortProblems = (list: readonly ProjectDiagnostic[]): ProjectDiagnostic[] => {
  const rank = { error: 0, warning: 1, info: 2 } as const;
  return [...list].sort(
    (a, b) => rank[a.severity] - rank[b.severity] || a.line - b.line || a.column - b.column,
  );
};

/**
 * What the language server found in this file: a one-line summary under the editor that opens
 * into the list. Clicking a problem jumps to its line.
 */
export function FileProblemsBar({
  state,
  onReveal,
}: {
  readonly state: FileDiagnosticsState;
  readonly onReveal: (line: number) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  if (state.phase === "idle") return null;
  const result = state.phase === "ready" ? state.result : state.previous;

  if (result !== null && result.status === "not-installed") {
    return (
      <div className="border-t border-border/60 px-3 py-1.5 text-xs text-muted-foreground">
        {gt`${result.server ?? "A language server"} isn't installed, so this file has no checks.`}{" "}
        <code className="rounded bg-muted px-1 py-0.5">{result.installHint ?? ""}</code>
      </div>
    );
  }
  if (result !== null && result.status === "failed") {
    return (
      <div className="border-t border-border/60 px-3 py-1.5 text-xs text-muted-foreground">
        {result.message ?? gt`The language server stopped.`}
      </div>
    );
  }

  const problems = sortProblems(result?.diagnostics ?? []);
  const errors = problems.filter((problem) => problem.severity === "error").length;
  const warnings = problems.filter((problem) => problem.severity === "warning").length;
  const checking = state.phase === "checking";
  const summary =
    result === null
      ? gt`Checking…`
      : problems.length === 0
        ? gt`No problems`
        : [
            errors > 0 ? (errors === 1 ? gt`1 error` : gt`${errors} errors`) : null,
            warnings > 0 ? (warnings === 1 ? gt`1 warning` : gt`${warnings} warnings`) : null,
            problems.length - errors - warnings > 0
              ? gt`${problems.length - errors - warnings} notes`
              : null,
          ]
            .filter((part) => part !== null)
            .join(", ");

  return (
    <div className="border-t border-border/60 text-xs">
      <button
        type="button"
        aria-expanded={open}
        disabled={problems.length === 0}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          "flex w-full items-center gap-2 px-3 py-1.5 text-left outline-none",
          "transition-colors duration-150 enabled:hover:bg-accent/40",
          "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          errors > 0 ? "text-destructive-foreground" : "text-muted-foreground",
        )}
      >
        {checking ? <Spinner className="size-3" /> : null}
        <span>{summary}</span>
        {result?.server === undefined ? null : (
          <span className="ml-auto text-muted-foreground/70">{result.server}</span>
        )}
        {problems.length > 0 ? (
          <ChevronUpIcon
            aria-hidden
            className={cn("size-3.5 transition-transform duration-200", !open && "rotate-180")}
          />
        ) : null}
      </button>
      {open && problems.length > 0 ? (
        <ul className="max-h-44 overflow-auto border-t border-border/60 py-1">
          {problems.map((problem) => {
            const Icon = ICONS[problem.severity];
            return (
              <li
                key={`${problem.line}:${problem.column}:${problem.endLine}:${problem.endColumn}:${problem.code ?? ""}:${problem.message}`}
              >
                <button
                  type="button"
                  onClick={() => onReveal(problem.line)}
                  className="flex w-full items-start gap-2 px-3 py-1 text-left outline-none transition-colors duration-150 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <Icon
                    aria-hidden
                    className={cn("mt-0.5 size-3.5 shrink-0", TONES[problem.severity])}
                  />
                  <span className="min-w-0 flex-1 break-words text-foreground">
                    {problem.message}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {problem.code === "" ? "" : `${problem.code} · `}
                    {problem.line}:{problem.column}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
