import { useGT } from "gt-react";
import { XIcon } from "lucide-react";

import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";
import type { LanguagePanelState } from "./useLanguageActions";

/**
 * The answer to a hover, go-to-definition, completion or format request, shown between the
 * editor and the Problems bar. Nothing renders until one is asked for.
 */
export function LanguagePanel({
  state,
  onPick,
  onPickSymbol,
  onPickLocation,
  onClose,
}: {
  readonly state: LanguagePanelState;
  readonly onPick: (
    item: Extract<LanguagePanelState, { kind: "completions" }>["items"][number],
  ) => void;
  readonly onPickSymbol: (
    item: Extract<LanguagePanelState, { kind: "symbols" }>["items"][number],
  ) => void;
  readonly onPickLocation: (
    item: Extract<LanguagePanelState, { kind: "locations" }>["items"][number],
  ) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  if (state.kind === "none") return null;

  return (
    <div
      role="status"
      className="relative border-t border-border/60 bg-popover/60 text-xs backdrop-blur-sm"
    >
      <button
        type="button"
        aria-label={gt`Close`}
        onClick={onClose}
        className="absolute right-1.5 top-1.5 rounded p-0.5 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <XIcon className="size-3.5" />
      </button>

      {state.kind === "working" ? (
        <div className="flex items-center gap-2 px-3 py-2 text-muted-foreground">
          <Spinner className="size-3" />
          <span>{state.label}…</span>
        </div>
      ) : null}

      {state.kind === "message" ? (
        <div className="px-3 py-2 pr-8 text-muted-foreground">
          {state.text}
          {state.installHint === undefined ? null : (
            <>
              {" "}
              <code className="rounded bg-muted px-1 py-0.5">{state.installHint}</code>
            </>
          )}
        </div>
      ) : null}

      {state.kind === "hover" ? (
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap px-3 py-2 pr-8 font-mono text-2xs leading-relaxed text-foreground">
          {withoutCodeFences(state.text)}
        </pre>
      ) : null}

      {state.kind === "locations" ? (
        <ul role="listbox" aria-label={gt`References`} className="max-h-48 overflow-auto py-1">
          {state.items.map((item, index) => (
            <li
              key={`${item.path}:${item.line}:${item.column}`}
              role="option"
              aria-selected={index === state.index}
            >
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPickLocation(item)}
                className={cn(
                  "flex w-full items-baseline gap-2 py-1 pl-3 pr-8 text-left outline-none transition-colors duration-100",
                  index === state.index ? "bg-accent text-accent-foreground" : "hover:bg-accent/40",
                )}
              >
                <span className="truncate font-mono">{item.relativePath ?? item.path}</span>
                <span className="ml-auto text-muted-foreground tabular-nums">
                  {item.line}:{item.column}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {state.kind === "history" ? (
        <div className="max-h-56 overflow-auto py-1">
          <p className="px-3 py-1 pr-8 text-foreground">
            {state.uncommitted
              ? gt`Line ${state.line} has changes that are not committed yet.`
              : state.blame === null
                ? gt`Line ${state.line} has no commit.`
                : gt`Line ${state.line} last changed by ${state.blame.author}, ${ago(state.blame.date)}: ${state.blame.subject}`}
          </p>
          <ul aria-label={gt`Commits that changed this file`}>
            {state.commits.map((commit) => (
              <li
                key={commit.hash}
                className={cn(
                  "flex items-baseline gap-2 py-0.5 pl-3 pr-8",
                  commit.hash === state.blame?.hash ? "bg-accent text-accent-foreground" : "",
                )}
              >
                <span className="font-mono text-muted-foreground">{commit.shortHash}</span>
                <span className="truncate">{commit.subject}</span>
                <span className="ml-auto shrink-0 text-muted-foreground">
                  {commit.author}, {ago(commit.date)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {state.kind === "symbols" ? (
        <ul role="listbox" aria-label={gt`Outline`} className="max-h-48 overflow-auto py-1">
          {state.items.map((item, index) => (
            <li
              key={`${item.line}:${item.column}:${item.name}`}
              role="option"
              aria-selected={index === state.index}
            >
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPickSymbol(item)}
                style={{ paddingLeft: 12 + item.depth * 12 }}
                className={cn(
                  "flex w-full items-baseline gap-2 py-1 pr-8 text-left outline-none transition-colors duration-100",
                  index === state.index ? "bg-accent text-accent-foreground" : "hover:bg-accent/40",
                )}
              >
                <span className="font-mono">{item.name}</span>
                <span className="text-muted-foreground/70">{item.kind}</span>
                <span className="ml-auto text-muted-foreground tabular-nums">{item.line}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {state.kind === "completions" ? (
        <ul role="listbox" aria-label={gt`Completions`} className="max-h-48 overflow-auto py-1">
          {state.items.map((item, index) => (
            <li
              key={`${item.label}:${item.kind}:${item.detail ?? ""}`}
              role="option"
              aria-selected={index === state.index}
            >
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(item)}
                className={cn(
                  "flex w-full items-baseline gap-2 py-1 pl-3 pr-8 text-left outline-none transition-colors duration-100",
                  index === state.index ? "bg-accent text-accent-foreground" : "hover:bg-accent/40",
                )}
              >
                <span className="font-mono">{item.label}</span>
                <span className="text-muted-foreground/70">{item.kind}</span>
                {item.detail === undefined ? null : (
                  <span className="ml-auto max-w-[50%] truncate text-muted-foreground">
                    {item.detail}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** "3 days ago", in the person's language. An unreadable date gives an empty string. */
function ago(iso: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const seconds = Math.round((then - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return formatter.format(0, "minute");
}

/** A signature arrives as a fenced block; the strip shows monospace already, so the fence goes. */
function withoutCodeFences(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("```"))
    .join("\n")
    .trim();
}
