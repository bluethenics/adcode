import { describe, expect, it } from "vite-plus/test";

import { diagnosticMarkers } from "./useFileDiagnostics";

const result = {
  status: "ok" as const,
  diagnostics: [
    {
      line: 3,
      column: 7,
      endLine: 3,
      endColumn: 12,
      severity: "error" as const,
      source: "typescript",
      code: "2322",
      message: "Type 'string' is not assignable to type 'number'.",
    },
  ],
};

describe("diagnosticMarkers", () => {
  it("turns one-based diagnostics into zero-based editor markers with the code in the message", () => {
    expect(diagnosticMarkers({ phase: "ready", result })).toEqual([
      {
        severity: "error",
        message: "Type 'string' is not assignable to type 'number'. (2322)",
        source: "typescript",
        start: { line: 2, character: 6 },
        end: { line: 2, character: 11 },
      },
    ]);
  });

  it("keeps the last answer on screen while a new check runs", () => {
    expect(diagnosticMarkers({ phase: "checking", previous: result })).toHaveLength(1);
  });

  it("shows nothing when there is nothing to show", () => {
    expect(diagnosticMarkers({ phase: "idle" })).toEqual([]);
    expect(diagnosticMarkers({ phase: "checking", previous: null })).toEqual([]);
  });
});
