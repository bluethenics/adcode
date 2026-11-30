"use client";

/**
 * Delete account, at the end of the account page (DashboardBody) - and so also in the web
 * version's account panel, which mounts the same body.
 *
 * Every step and sentence comes from `@adcode/help/accountDeletion`, shared with the desktop
 * app: what is lost in money, withdraw or convert first, type DELETE, sign in again when the
 * sign-in is older than five minutes, delete, then sign out and offer to clear this browser.
 * The server does the deleting (services/api/src/accountDeletion.ts).
 */
import { useEffect, useReducer, useState } from "react";
import {
  EmailAuthProvider, GithubAuthProvider, GoogleAuthProvider, reauthenticateWithCredential,
  reauthenticateWithPopup, type User,
} from "firebase/auth";
import {
  ACCOUNT_DELETION_COPY as COPY, DELETED_FOR_EVERYONE, INITIAL_DELETION, KEPT_ANONYMOUSLY,
  beforeYouGo, canDelete, deletionReducer, parseDeletionPreview, whatYouLose,
} from "@adcode/help/accountDeletion";
import { useAuth } from "./AuthContext";
import { apiUrl } from "@/lib/api";
import { authMessage, signOutNow } from "@/lib/firebase";

/**
 * Sent when the account is gone and the person chose what to keep. The web version's account
 * panel (apps/desktop/src/web/accountPanel.tsx) cancels it and signs out its own session; on the
 * website nobody does, and this page signs out of the site.
 */
export const ACCOUNT_DELETED_EVENT = "adcode:account-deleted";

async function call(method: "GET" | "POST", path: string, token: string | null, body?: unknown): Promise<{ status: number; body: unknown }> {
  if (token === null) return { status: 401, body: { message: "Sign in again to manage your account." } };
  const response = await fetch(apiUrl(path), {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}

/** Everything this site keeps in the browser: preferences, the web version's workspace, caches. */
async function clearThisBrowser(): Promise<void> {
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* Storage switched off. */ }
  try {
    const databases = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
    await Promise.all(databases.map((db) => db.name === undefined ? null : new Promise((done) => {
      const request = indexedDB.deleteDatabase(db.name!);
      request.onsuccess = request.onerror = request.onblocked = () => done(null);
    })));
  } catch { /* Not available. */ }
  try { if ("caches" in window) for (const key of await caches.keys()) await caches.delete(key); } catch { /* Not available. */ }
}

export function DeleteAccount() {
  const { user, token } = useAuth();
  const [state, dispatch] = useReducer(deletionReducer, INITIAL_DELETION);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  // The preview is read when the section is opened, not with the page: it is several reads.
  useEffect(() => {
    if (!open || state.step !== "loading") return;
    let live = true;
    void (async () => {
      try {
        const answer = await call("GET", "/account/deletion", await token());
        if (!live) return;
        const preview = answer.status === 200 ? parseDeletionPreview(answer.body) : null;
        if (preview !== null) dispatch({ type: "loaded", preview });
        else dispatch({ type: "load-failed", message: (answer.body as { message?: string })?.message ?? "Couldn't check your account just now. Nothing was deleted. Try again." });
      } catch { if (live) dispatch({ type: "network-failed" }); }
    })();
    return () => { live = false; };
  }, [open, state.step, token]);

  // Sending happens once the reducer reaches `deleting`, whichever way it got there.
  useEffect(() => {
    if (state.step !== "deleting" || working) return;
    setWorking(true);
    void (async () => {
      try {
        // A fresh token: a re-authentication just changed it.
        const fresh = user === null ? null : await user.getIdToken(true).catch(() => null);
        const answer = await call("POST", "/account/delete", fresh ?? await token(), { confirm: state.typed || "DELETE" });
        dispatch({ type: "answered", status: answer.status, body: answer.body });
      } catch { dispatch({ type: "network-failed" }); }
      finally { setWorking(false); }
    })();
  }, [state.step, state.typed, token, user, working]);

  async function reauthenticate(current: User, method: "google" | "github" | "password"): Promise<void> {
    setReauthError(null);
    try {
      if (method === "password") {
        if (current.email === null) throw new Error("no-email");
        await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, password));
      } else {
        await reauthenticateWithPopup(current, method === "google" ? new GoogleAuthProvider() : new GithubAuthProvider());
      }
      setPassword("");
      dispatch({ type: "reauthed" });
    } catch (error) {
      const code = String((error as { code?: unknown } | null)?.code ?? "");
      setReauthError(code === "auth/user-mismatch" ? "That's a different account. Sign in with the account you're deleting." : authMessage(error));
    }
  }

  async function finish(clear: boolean): Promise<void> {
    if (clear) await clearThisBrowser();
    const event = new CustomEvent(ACCOUNT_DELETED_EVENT, { cancelable: true });
    if (!window.dispatchEvent(event)) return;
    await signOutNow().catch(() => undefined);
    window.location.assign("/");
  }

  const preview = state.preview;
  const providers = user?.providerData.map((one) => one.providerId) ?? [];

  return (
    <section className="workspace-section" id="delete-account" aria-labelledby="delete-account-title">
      <h2 className="workspace-section-title" id="delete-account-title">Delete account</h2>
      {!open ? (
        <div className="delete-account">
          <p className="field-hint" style={{ maxWidth: "60ch" }}>
            Permanently delete your ADCode account and the data tied to it. You'll see exactly what goes and what you'd lose before anything happens.
          </p>
          <button type="button" className="btn btn-outline btn-small" onClick={() => setOpen(true)}>Delete my account…</button>
        </div>
      ) : (
        <div className="delete-account" role="region" aria-live="polite">
          {state.step === "loading" && <p className="field-hint">Checking what your account holds…</p>}

          {state.step === "review" && preview !== null && <>
            <p>{COPY.intro}</p>
            <h3>{COPY.loseHeading}</h3>
            {whatYouLose(preview).length === 0 ? <p className="field-hint">{COPY.nothingToLose}</p> : (
              <ul className="delete-account-losses">
                {whatYouLose(preview).map((line) => <li key={line.label}><strong>{line.label}</strong><span>{line.detail}</span></li>)}
              </ul>
            )}
            {beforeYouGo(preview).length > 0 && <>
              <h3>{COPY.beforeHeading}</h3>
              <div className="actions">
                {beforeYouGo(preview).map((step) => (
                  <a key={step.action} className="btn btn-outline btn-small" href={step.action === "withdraw" ? "#payouts" : "#earnings"} title={step.detail}>{step.label}</a>
                ))}
              </div>
            </>}
            <h3>{COPY.deletedHeading}</h3>
            <ul>{DELETED_FOR_EVERYONE.map((line) => <li key={line}>{line}</li>)}</ul>
            <h3>{COPY.keptHeading}</h3>
            <ul>{KEPT_ANONYMOUSLY.map((line) => <li key={line}>{line}</li>)}</ul>
            {preview.blockers.map((blocker) => <p key={blocker.code} className="delete-account-blocker" role="alert">{blocker.message}</p>)}
            <div className="actions">
              <button type="button" className="btn btn-outline btn-small" onClick={() => { setOpen(false); dispatch({ type: "back" }); }}>{COPY.cancel}</button>
              <button type="button" className="btn btn-primary btn-small" disabled={preview.blockers.length > 0} onClick={() => dispatch({ type: "continue" })}>{COPY.continue}</button>
            </div>
          </>}

          {state.step === "confirm" && (
            <form onSubmit={(event) => { event.preventDefault(); dispatch({ type: "submit" }); }}>
              <p>This can't be undone.</p>
              <div className="field">
                <label htmlFor="delete-account-confirm">{COPY.confirmLabel}</label>
                <input id="delete-account-confirm" className="input" autoComplete="off" spellCheck={false} value={state.typed} onChange={(event) => dispatch({ type: "type", text: event.target.value })} autoFocus />
              </div>
              <div className="actions">
                <button type="button" className="btn btn-outline btn-small" onClick={() => dispatch({ type: "back" })}>Back</button>
                <button type="submit" className="btn btn-danger btn-small" disabled={!canDelete(state)}>{COPY.confirmButton}</button>
              </div>
            </form>
          )}

          {state.step === "reauth" && user !== null && <>
            <h3>{COPY.reauthTitle}</h3>
            <p className="field-hint">{state.message ?? COPY.reauthBody}</p>
            <div className="actions">
              {providers.includes("google.com") && <button type="button" className="btn btn-outline btn-small" onClick={() => void reauthenticate(user, "google")}>Continue with Google</button>}
              {providers.includes("github.com") && <button type="button" className="btn btn-outline btn-small" onClick={() => void reauthenticate(user, "github")}>Continue with GitHub</button>}
            </div>
            {providers.includes("password") && (
              <form onSubmit={(event) => { event.preventDefault(); void reauthenticate(user, "password"); }}>
                <div className="field">
                  <label htmlFor="delete-account-password">Password for {user.email}</label>
                  <input id="delete-account-password" className="input" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                </div>
                <button type="submit" className="btn btn-outline btn-small" disabled={password.length === 0}>Sign in</button>
              </form>
            )}
            {reauthError !== null && <p className="delete-account-blocker" role="alert">{reauthError}</p>}
            <div className="actions"><button type="button" className="btn btn-outline btn-small" onClick={() => dispatch({ type: "back" })}>Back</button></div>
          </>}

          {state.step === "deleting" && <p className="field-hint">{COPY.deleting}</p>}

          {state.step === "done" && <>
            <h3>{COPY.doneTitle}</h3>
            <p>{COPY.doneBody.replace("You've been signed out. ", "")}</p>
            <p className="field-hint">This browser still keeps ADCode&apos;s preferences and, if you used the web version, its workspace. Clear them, or keep them.</p>
            <div className="actions">
              <button type="button" className="btn btn-outline btn-small" onClick={() => void finish(false)}>Sign out and keep them</button>
              <button type="button" className="btn btn-primary btn-small" onClick={() => void finish(true)}>Clear this browser and sign out</button>
            </div>
          </>}

          {state.step === "error" && <>
            <p className="delete-account-blocker" role="alert">{state.message}</p>
            <div className="actions">
              <button type="button" className="btn btn-outline btn-small" onClick={() => { setOpen(false); }}>Close</button>
              <button type="button" className="btn btn-primary btn-small" onClick={() => dispatch(state.partial ? { type: "submit" } : { type: "back" })}>{COPY.retry}</button>
            </div>
          </>}
        </div>
      )}
    </section>
  );
}
