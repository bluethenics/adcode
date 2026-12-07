"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, KeyRound } from "lucide";
import { Icon } from "@/components/Icon";
import { CopyField } from "@/components/CopyField";
import { apiFetch, MESSAGES } from "@/lib/api";

/**
 * The advertiser API's keys (services/api/src/advertiserApi.ts): list, create, revoke.
 *
 * A key's secret is shown once, straight after it is made, and never again - the server keeps
 * only its hash. Keys are only ever managed here, signed in: no key can make or revoke another.
 */
export type ApiScope = "read" | "manage" | "ingest";

export interface ApiKeyView {
  keyId: string;
  name: string;
  prefix: string;
  scopes: ApiScope[];
  mode: "live" | "test";
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

interface KeyList { keys: ApiKeyView[]; limits: { maxActiveKeys: number; requestsPerMinute: number } }

const SCOPES: { id: ApiScope; label: string; hint: string }[] = [
  { id: "read", label: "Read", hint: "reports, campaigns and balance" },
  { id: "manage", label: "Manage", hint: "create, edit, pause and resume campaigns and cards" },
  { id: "ingest", label: "Report conversions", hint: "send sign-ups and sales from your server" },
];

const when = (ms: number | null): string => (ms === null ? "Never" : new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }));

export function ApiKeys({ token, preview }: { token: () => Promise<string | null>; preview: boolean }) {
  const [list, setList] = useState<KeyList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>(["read"]);
  const [mode, setMode] = useState<"live" | "test">("live");
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<{ name: string; value: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = useCallback(async () => {
    const found = await apiFetch<KeyList>({ path: "/portal/api-keys", token: await token() });
    if (found.ok) { setList(found.value); setError(null); } else setError(MESSAGES[found.error]);
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const toggle = (scope: ApiScope): void => setScopes((now) => (now.includes(scope) ? now.filter((one) => one !== scope) : [...now, scope]));

  const create = async (): Promise<void> => {
    if (name.trim() === "" || scopes.length === 0) { setError("Name the key and give it at least one permission."); return; }
    setBusy(true);
    const made = await apiFetch<{ key: ApiKeyView; secret: string }>({ path: "/portal/api-keys", token: await token(), method: "POST", body: { name: name.trim(), scopes, mode } });
    setBusy(false);
    if (!made.ok) { setError(made.error === "invalid-state" ? "You have the most keys allowed. Revoke one you no longer use." : MESSAGES[made.error]); return; }
    setSecret({ name: made.value.key.name, value: made.value.secret });
    setName("");
    setError(null);
    await load();
  };

  const revoke = async (keyId: string): Promise<void> => {
    setBusy(true);
    const done = await apiFetch<unknown>({ path: `/portal/api-keys/${keyId}/revoke`, token: await token(), method: "POST" });
    setBusy(false);
    setConfirming(null);
    if (!done.ok) { setError(MESSAGES[done.error]); return; }
    await load();
  };

  const active = list?.keys.filter((key) => key.revokedAt === null) ?? [];
  const revoked = list?.keys.filter((key) => key.revokedAt !== null) ?? [];

  return (
    <section className="ap-panel ap-keys" aria-labelledby="ap-keys-title">
      <div className="ap-panel-head">
        <h2 id="ap-keys-title">API keys</h2>
        <Link href="/advertisers/api" className="ap-link">API and MCP docs<Icon node={ArrowUpRight} /></Link>
      </div>
      <p className="ap-keys-lead">
        Run campaigns, read reports and send conversions from your own code or from an AI agent over MCP. Each key does only what you tick, works for this account only, and can be revoked at any time.
        No key can add credits, pay, or make other keys.
      </p>

      {secret !== null && (
        <div className="ap-key-secret" role="status">
          <strong><Icon node={KeyRound} />Copy “{secret.name}” now</strong>
          <p>This is the only time the key is shown. Keep it in your server's secrets, never in a web page or a repository. If you lose it, revoke it and make another.</p>
          <CopyField label="Your API key" value={secret.value} />
          <button type="button" className="ap-btn ap-btn-small" onClick={() => setSecret(null)}>I've saved it</button>
        </div>
      )}

      {active.length > 0 && (
        <div className="ap-table-wrap">
          <table className="ap-table">
            <thead><tr><th scope="col">Name</th><th scope="col">Key</th><th scope="col">Can</th><th scope="col">Created</th><th scope="col">Last used</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {active.map((key) => (
                <tr key={key.keyId}>
                  <th scope="row">{key.name}{key.mode === "test" && <span className="ap-key-test">Test</span>}</th>
                  <td className="mono">{key.prefix}…</td>
                  <td>{key.scopes.map((scope) => SCOPES.find((one) => one.id === scope)?.label ?? scope).join(", ")}</td>
                  <td>{when(key.createdAt)}</td>
                  <td>{when(key.lastUsedAt)}</td>
                  <td className="num">
                    {confirming === key.keyId ? (
                      <span className="ap-key-confirm">
                        <button type="button" className="ap-btn ap-btn-small ap-btn-danger" disabled={busy || preview} onClick={() => void revoke(key.keyId)}>Revoke now</button>
                        <button type="button" className="ap-btn ap-btn-small ap-btn-ghost" onClick={() => setConfirming(null)}>Keep</button>
                      </span>
                    ) : (
                      <button type="button" className="ap-btn ap-btn-small" disabled={busy} onClick={() => setConfirming(key.keyId)}>Revoke</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list !== null && active.length === 0 && <p className="ap-note">No keys yet.</p>}

      <form className="ap-key-form" onSubmit={(event) => { event.preventDefault(); void create(); }}>
        <div className="field">
          <label htmlFor="ap-key-name">New key name <small>where it will be used, e.g. “Checkout server”</small></label>
          <input id="ap-key-name" className="input" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <fieldset className="ap-key-scopes">
          <legend>It can</legend>
          {SCOPES.map((scope) => (
            <label key={scope.id}>
              <input type="checkbox" checked={scopes.includes(scope.id)} onChange={() => toggle(scope.id)} />
              <span><strong>{scope.label}</strong> {scope.hint}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="ap-key-scopes">
          <legend>Mode</legend>
          <label><input type="radio" name="ap-key-mode" checked={mode === "live"} onChange={() => setMode("live")} /><span><strong>Live</strong> your real campaigns and figures</span></label>
          <label><input type="radio" name="ap-key-mode" checked={mode === "test"} onChange={() => setMode("test")} /><span><strong>Test</strong> only reports conversions on test clicks, to check an integration</span></label>
        </fieldset>
        {error !== null && <p className="ap-field-error" role="alert">{error}</p>}
        <button type="submit" className="ap-btn ap-btn-primary" disabled={busy}>Create key</button>
      </form>

      {revoked.length > 0 && (
        <details className="ap-more ap-keys-revoked">
          <summary>{revoked.length} revoked</summary>
          <ul>{revoked.map((key) => <li key={key.keyId}><span>{key.name}</span> <span className="mono">{key.prefix}…</span> <span>revoked {when(key.revokedAt)}</span></li>)}</ul>
        </details>
      )}
      {list !== null && <p className="ap-note">Up to {list.limits.maxActiveKeys} keys, {list.limits.requestsPerMinute} requests a minute each.</p>}
    </section>
  );
}
