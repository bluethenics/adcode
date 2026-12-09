import type { EnvironmentId, ProjectDiagnoseResult } from "@t3tools/contracts";
import { useEffect, useState } from "react";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";

/** Typing pauses this long before the text is sent to the language server. */
const DEBOUNCE_MS = 700;

export type FileDiagnosticsState =
  | { readonly phase: "idle" }
  | { readonly phase: "checking"; readonly previous: ProjectDiagnoseResult | null }
  | { readonly phase: "ready"; readonly result: ProjectDiagnoseResult };

const IDLE: FileDiagnosticsState = { phase: "idle" };

/**
 * What the project's language server says about the text in the editor, refreshed as it
 * changes. "unsupported" and request failures both resolve to `idle`: a file type with no
 * server, or a server that is simply not reachable, must not put anything on screen.
 */
export function useFileDiagnostics(input: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly relativePath: string;
  readonly contents: string;
}): FileDiagnosticsState {
  const { environmentId, cwd, relativePath, contents } = input;
  const [state, setState] = useState<FileDiagnosticsState>(IDLE);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Sends the edited text to the server's language host after typing pauses and mirrors the answer.
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      setState((current) => ({
        phase: "checking",
        previous: current.phase === "ready" ? current.result : null,
      }));
      void runAtomCommand(appAtomRegistry, projectEnvironment.diagnose, {
        environmentId,
        input: { cwd, relativePath, contents },
      }).then((result) => {
        if (!live) return;
        if (result._tag !== "Success" || result.value.status === "unsupported") {
          return setState(IDLE);
        }
        setState({ phase: "ready", result: result.value });
      });
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [environmentId, cwd, relativePath, contents]);

  return state;
}
