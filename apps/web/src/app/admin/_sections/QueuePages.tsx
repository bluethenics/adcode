"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { apiFetch, MESSAGES } from "@/lib/api";

interface Page<Row> {
  rows: Row[];
  nextCursor?: string | null;
  repliedAt?: Record<string, number>;
}

export function useQueuePages<Row>(path: string, key: keyof Row) {
  const { token } = useAuth();
  const request = useRef<AbortController | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [repliedAt, setRepliedAt] = useState<Record<string, number>>({});
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [countedAt, setCountedAt] = useState<number | null>(null);
  const [scope, setScope] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  const load = useCallback(async (cursor: string | null) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setBusy(true);
    setError(null);
    if (cursor === null) {
      setRows([]);
      setRepliedAt({});
      setCountedAt(null);
      setNextCursor(null);
    }
    const result = await apiFetch<Page<Row>>({
      path: cursor === null ? path : `${path}&cursor=${encodeURIComponent(cursor)}`,
      token: await token(),
      signal,
    });
    if (signal.aborted) return;
    setScope(path);
    setBusy(false);
    if (!result.ok) {
      setError(MESSAGES[result.error]);
      return;
    }

    const page = result.value;
    if (cursor !== null && page.nextCursor === cursor) {
      setError("The queue changed. Try again to start from the latest entries.");
      setCountedAt(null);
      setNextCursor(null);
      return;
    }
    setRows((previous) => {
      if (cursor === null) return page.rows;
      const seen = new Set(previous.map((row) => row[key]));
      return [...previous, ...page.rows.filter((row) => !seen.has(row[key]))];
    });
    if (page.repliedAt) setRepliedAt((previous) => ({ ...previous, ...page.repliedAt }));
    setNextCursor(page.nextCursor ?? null);
    if (cursor === null) setCountedAt(Date.now());
  }, [path, key, token]);

  useEffect(() => {
    void load(null);
    return () => request.current?.abort();
  }, [load, revision]);

  return {
    rows, setRows, repliedAt, setRepliedAt, countedAt, nextCursor, error, busy,
    loading: scope !== path || (busy && countedAt === null),
    refresh: () => setRevision((n) => n + 1),
    more: () => void load(nextCursor),
  };
}

export function QueuePages({ name, page, disabled }: {
  name: "reports" | "withdrawals";
  page: { error: string | null; busy: boolean; more: () => void; nextCursor: string | null };
  disabled?: boolean;
}) {
  if (page.nextCursor === null && page.error === null) return null;
  return (
    <div className="adm-stack-list">
      {page.error !== null && <div className="notice" data-tone="error" role="alert">{page.error}</div>}
      <div className="actions">
        <button type="button" className="btn btn-outline btn-small" disabled={disabled || page.busy} onClick={page.more}>
          {page.busy ? "Loading…" : page.nextCursor === null ? "Try again" : `Show older ${name}`}
        </button>
      </div>
    </div>
  );
}
