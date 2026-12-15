"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useAdminQueueRefresh } from "@/lib/adminCache";
import { CopyField } from "@/components/CopyField";
import { money, moneyExact, moneyProgress, when } from "@/components/money";
import { countryName } from "@/lib/payoutOptions";
import { AdminSummary } from "@/components/AdminUI";
import {
  apiFetch,
  MESSAGES,
  type AdminWithdrawalView,
  type PayoutDestinationView,
} from "@/lib/api";
import { AdminLoader } from "@/components/AdminLoader";
import { QueuePages, useQueuePages } from "./QueuePages";

type Filter = "requested" | "approved" | "paid" | "rejected" | "failed" | "returned" | "all";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "requested", label: "Needs review" },
  { id: "approved", label: "Ready to send" },
  { id: "paid", label: "Paid" },
  { id: "rejected", label: "Rejected" },
  { id: "failed", label: "Failed" },
  { id: "returned", label: "Returned" },
  { id: "all", label: "All" },
];

const STATUS_TONE: Record<AdminWithdrawalView["status"], string> = {
  requested: "pending",
  approved: "pending",
  paid: "live",
  rejected: "ended",
  failed: "ended",
  cancelled: "ended",
  returned: "ended",
};

const STATUS_LABEL: Record<AdminWithdrawalView["status"], string> = {
  requested: "Needs review",
  approved: "Approved — send manually",
  paid: "Paid",
  rejected: "Rejected",
  failed: "Transfer failed",
  cancelled: "Cancelled by user",
  returned: "Returned — funds released",
};

export function Withdrawals({ initialQuery = "" }: { initialQuery?: string }) {
  const queueChanged = useAdminQueueRefresh();
  const [filter, setFilter] = useState<Filter>(initialQuery === "" ? "requested" : "all");
  const [query, setQuery] = useState(initialQuery);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const path = filter === "all" ? "/admin/withdrawals?limit=100" : `/admin/withdrawals?status=${filter}&limit=100`;
  const page = useQueuePages<AdminWithdrawalView>(path, "withdrawalId");
  const { rows, loading, countedAt } = page;

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === "") return rows;
    return rows.filter((row) =>
      [row.withdrawalId, row.uid, row.email, row.displayName, row.destination.accountHint]
        .filter((field): field is string => typeof field === "string")
        .some((field) => field.toLowerCase().includes(needle)),
    );
  }, [rows, query]);

  const inQueue = rows.filter((row) => row.status === "requested" || row.status === "approved");
  const held = inQueue.reduce((total, row) => total + BigInt(row.amountMicros), 0n);

  return (
    <>
      {error !== null && <div className="notice" data-tone="error" role="alert">{error}</div>}

      <div className="admin-toolbar">
        <div className="admin-filters admin-queue-filters" role="group" aria-label="Filter by status">
          {FILTERS.map((option) => (
            <button
              key={option.id}
              aria-pressed={filter === option.id}
              className={`btn btn-small ${filter === option.id ? "btn-primary" : "btn-outline"}`}
              onClick={() => { setFilter(option.id); setOpen(null); setError(null); }}
            >
              {option.label}
            </button>
          ))}
        </div>
        <input
          className="input admin-toolbar-search"
          type="search"
          value={query}
          placeholder="Filter by name, email or id"
          aria-label="Filter withdrawals"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {!loading && page.nextCursor !== null && (
        <p className="field-hint" role="status">{rows.length} withdrawals loaded. Totals and search cover these withdrawals only.</p>
      )}
      {(filter === "requested" || filter === "approved") && !loading && countedAt !== null && (
        <AdminSummary countedAt={countedAt} items={[
          { label: filter === "requested" ? "To review" : "To send", value: inQueue.length, hint: inQueue.length === 1 ? "request" : "requests", ...(inQueue.length > 0 ? { tone: "warn" as const } : {}) },
          { label: "Held for them", value: <span className="money">{money(held.toString())}</span>, hint: "Released if rejected or failed" },
          { label: page.nextCursor ? "Oldest loaded" : "Oldest waiting", value: inQueue.length === 0 ? "—" : when(Math.min(...inQueue.map((row) => row.createdAt))), hint: page.nextCursor ? "Older requests are available" : "Answer the oldest first" },
        ]} />
      )}

      {loading ? (
        <AdminLoader label="Loading payouts" />
      ) : countedAt === null ? null : shown.length === 0 ? (
        <div className="empty">
          <h3>{page.nextCursor ? "No matches in loaded withdrawals" : "Nothing here"}</h3>
          <p>{page.nextCursor ? "Load older withdrawals to keep looking." : filter === "requested" && !query.trim() ? "No requests need review. Check Ready to send for approved payouts." : "No payout requests match this filter."}</p>
        </div>
      ) : <div className="adm-stack-list">{shown.map((row) => (
        <WithdrawalRow
          key={row.withdrawalId}
          row={row}
          expanded={open === row.withdrawalId}
          onToggle={() => setOpen((current) => current === row.withdrawalId ? null : row.withdrawalId)}
          onDone={() => { setOpen(null); setError(null); queueChanged(); page.refresh(); }}
          onError={setError}
        />
      ))}</div>}
      {!loading && <QueuePages name="withdrawals" page={page} />}
    </>
  );
}

function fieldLabel(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function WithdrawalRow({ row, expanded, onToggle, onDone, onError }: {
  row: AdminWithdrawalView;
  expanded: boolean;
  onToggle: () => void;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const { token } = useAuth();
  const [providerRef, setProviderRef] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [destination, setDestination] = useState<PayoutDestinationView | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const decide = async (action: "approve" | "paid" | "reject" | "failed" | "returned", body: unknown = {}) => {
    setBusy(true);
    const result = await apiFetch<unknown>({
      path: `/admin/withdrawals/${encodeURIComponent(row.withdrawalId)}/${action}`,
      token: await token(),
      method: "POST",
      body,
    });
    setBusy(false);
    if (result.ok) onDone();
    else onError(MESSAGES[result.error]);
  };

  /*
   * The account is fetched here, not with the list.
   *
   * The queue carries a masked hint for every row; opening one row is what decrypts a
   * destination, and that request writes its own audit line naming this withdrawal. So
   * "who looked at this person's bank details, and when" has an answer, which it did not
   * when every page load decrypted a hundred of them under one audit entry.
   */
  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const { signal } = controller;
    setDetailError(null);
    void (async () => {
      const auth = await token();
      if (signal.aborted) return;
      const found = await apiFetch<PayoutDestinationView>({
        path: `/admin/withdrawals/${encodeURIComponent(row.withdrawalId)}/destination`,
        token: auth,
        signal,
      });
      if (signal.aborted) return;
      if (found.ok) setDestination(found.value);
      else setDetailError(MESSAGES[found.error]);
    })();
    return () => {
      controller.abort();
      setDestination(null);
    };
  }, [expanded, attempt, row.withdrawalId, token]);

  const summary = row.destination;
  const detailFields = Object.entries(destination?.fields ?? {});
  const block = destination === null ? "" : [
    `Amount: ${moneyExact(row.amountMicros)} USD`,
    `Recipient currency: ${summary.currency}`,
    `Method: ${destination.method === "wise-email" ? "Wise account (email)" : "Bank transfer"}`,
    `Legal name: ${destination.legalName}`,
    `Country: ${countryName(summary.country)} (${summary.country})`,
    ...(destination.email === null ? [] : [`Wise email: ${destination.email}`]),
    ...detailFields.map(([key, value]) => `${fieldLabel(key)}: ${value}`),
    `Reference: ${row.withdrawalId}`,
  ].join("\n");

  const canAct = row.status === "requested" || row.status === "approved";

  return (
    <div className="card admin-card" style={{ marginBottom: 12 }}>
      <div className="admin-card-head">
        <div style={{ minWidth: 0 }}>
          <h3 className="money">{money(row.amountMicros)}</h3>
          <p className="row-sub">
            {row.displayName ?? row.email ?? "Anonymous account"}
            {row.email !== null && row.displayName !== null && <> · {row.email}</>} · {when(row.createdAt)}
          </p>
        </div>
        <span className="pill" data-tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</span>
      </div>

      <dl className="admin-facts">
        <div><dt>Method</dt><dd>{summary.method === "wise-email" ? "Wise account" : "Bank transfer"}</dd></div>
        <div><dt>Destination</dt><dd className="mono">{summary.accountHint}</dd></div>
        <div><dt>Recipient currency</dt><dd>{summary.currency}</dd></div>
        <div><dt>Country</dt><dd>{countryName(summary.country)}</dd></div>
        <div><dt>Available after hold</dt><dd className="money" title={moneyExact(row.availableMicros)}>{moneyProgress(row.availableMicros)}</dd></div>
        <div><dt>Earned all time</dt><dd className="money" title={moneyExact(row.lifetimeMicros)}>{moneyProgress(row.lifetimeMicros)}</dd></div>
      </dl>

      {row.status === "paid" && row.providerRef !== null && (
        <p className="field-hint">Sent {row.decidedAt === null ? "" : when(row.decidedAt)} · reference <span className="mono">{row.providerRef}</span></p>
      )}
      {row.note !== null && <p className="field-hint">Outcome note: {row.note}</p>}

      {/*
        * A sent transfer can still come back. `paid` used to be terminal, which meant a
        * bounce or a recall had no route back into the product at all.
        */}
      {row.status === "paid" && (
        <div className="admin-decide">
          <div className="field">
            <label htmlFor={`returned-${row.withdrawalId}`}>Transfer came back</label>
            <input
              id={`returned-${row.withdrawalId}`}
              className="input"
              value={note}
              maxLength={400}
              placeholder="Why it bounced. The user will see this."
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <button
            className="btn btn-outline btn-small"
            disabled={busy || note.trim() === ""}
            onClick={() => void decide("returned", { note: note.trim() })}
          >
            Return funds to the user
          </button>
        </div>
      )}

      {canAct && (
        <>
          <div className="actions">
            <button className={`btn btn-small ${expanded ? "btn-outline" : "btn-primary"}`} onClick={onToggle}>
              {expanded ? "Hide details" : row.status === "requested" ? "Review request" : "Transfer details"}
            </button>
          </div>

          {expanded && (
            <div className="admin-payout">
              {row.status === "requested" ? (
                <p className="field-hint">Verify the account, destination corridor, and bank details. Approval does not send money.</p>
              ) : (
                <p className="field-hint">Open Wise and make this transfer manually. Return here only after Wise accepts or rejects it.</p>
              )}

              {detailError !== null ? (
                <div className="notice" data-tone="error" role="alert">
                  {detailError}{" "}
                  <button className="btn btn-outline btn-small" onClick={() => setAttempt((n) => n + 1)}>Retry details</button>
                </div>
              ) : destination === null ? (
                <div className="skeleton skeleton-line" aria-label="Loading payout details" />
              ) : (
                <>
                  <CopyField label="Legal name" value={destination.legalName} />
                  {destination.email !== null && <CopyField label="Wise email" value={destination.email} />}
                  {detailFields.map(([key, value]) => <CopyField key={key} label={fieldLabel(key)} value={value} />)}
                  <CopyField label="Amount (USD)" value={moneyExact(row.amountMicros)} />
                  <CopyField label="Everything, for one paste" value={block} />
                </>
              )}

              {row.status === "requested" && (
                <button className="btn btn-primary btn-small" disabled={busy || destination === null} onClick={() => void decide("approve")}>
                  Approve for manual transfer
                </button>
              )}

              {row.status === "approved" && (
                <div className="admin-decide">
                  <div className="field">
                    <label htmlFor={`ref-${row.withdrawalId}`}>Wise transfer reference</label>
                    <input
                      id={`ref-${row.withdrawalId}`}
                      className="input"
                      value={providerRef}
                      maxLength={120}
                      placeholder="Reference shown after sending"
                      onChange={(event) => setProviderRef(event.target.value)}
                    />
                  </div>
                  <button
                    className="btn btn-primary btn-small"
                    disabled={busy || providerRef.trim() === ""}
                    onClick={() => void decide("paid", { providerRef: providerRef.trim() })}
                  >
                    Mark as paid
                  </button>
                </div>
              )}

              <div className="admin-decide">
                <div className="field">
                  <label htmlFor={`note-${row.withdrawalId}`}>
                    {row.status === "requested" ? "Reject with a reason" : "Transfer failed reason"}
                  </label>
                  <input
                    id={`note-${row.withdrawalId}`}
                    className="input"
                    value={note}
                    maxLength={400}
                    placeholder="The user will see this note"
                    onChange={(event) => setNote(event.target.value)}
                  />
                </div>
                <button
                  className="btn btn-outline btn-small"
                  disabled={busy || note.trim() === ""}
                  onClick={() => void decide(row.status === "requested" ? "reject" : "failed", { note: note.trim() })}
                >
                  {row.status === "requested" ? "Reject and release funds" : "Mark failed and release funds"}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
