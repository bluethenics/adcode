import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { AtomRegistry } from "effect/reactivity";

import { environmentThreadShells } from "../state/threads";
import { adcode, hasAdcodeBridge } from "./client";

/**
 * Turns, as the admin panel's Retention funnel counts them: a run starting is a message sent, and
 * how it settles is a working answer, a failure or a stop. Only the event names leave; the main
 * process caps them per day and drops them when Help improve ADCode is off.
 *
 * Environments can connect well after the first empty snapshot. Restored runs are not new turns.
 */
export function startAdcodeTurnEvents(registry: AtomRegistry.AtomRegistry): () => void {
  if (!hasAdcodeBridge()) return () => undefined;
  const seen = new Map<string, { readonly runId: string; readonly status: string }>();
  const openedAt = Date.now();
  const observe = (threads: ReadonlyArray<EnvironmentThreadShell>) => {
    for (const thread of threads) {
      const run = thread.latestRun;
      if (run === null || run.requestedAt === null) continue;
      const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
      const before = seen.get(key);
      if (before?.runId === run.runId && before.status === run.status) continue;
      seen.set(key, { runId: run.runId, status: run.status });
      // A pre-existing run can finish after this window opens. Ignore both ends of it.
      const requestedAt = Date.parse(run.requestedAt);
      if (!Number.isFinite(requestedAt) || requestedAt < openedAt) continue;
      if (before?.runId !== run.runId) {
        // Every thread lives in a project, so a run means one is open; counted once a day.
        void adcode.event("project_opened");
        void adcode.event("ai_message");
      }
      if (run.status === "completed") void adcode.event("ai_turn_ok");
      else if (run.status === "failed") void adcode.event("turn_failed");
      else if (run.status === "interrupted" || run.status === "cancelled")
        void adcode.event("turn_cancelled");
    }
  };
  return registry.subscribe(environmentThreadShells.threadShellsAtom, observe, {
    immediate: true,
  });
}
