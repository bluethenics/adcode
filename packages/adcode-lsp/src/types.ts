/**
 * The one shape every diagnostic source produces. Positions are one-based, matching editors
 * and every compiler a person has read output from.
 */
export type Severity = "error" | "warning" | "info";

export interface Diagnostic {
  /** Workspace-relative, forward-slashed. */
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly severity: Severity;
  /** The id of the server that reported it. */
  readonly source: string;
  /** The compiler's own code, as a string. Empty when the source does not supply one. */
  readonly code: string;
  readonly message: string;
}
