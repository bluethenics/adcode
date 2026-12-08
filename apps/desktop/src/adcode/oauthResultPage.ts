/**
 * The page the sign-in browser tab lands on once the loopback server has its answer.
 *
 * Self-contained: no script, no network, nothing to load after the listener closes. It uses
 * the same near-black, hairline look as the app, so the round trip reads as one product.
 */

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** `ab***@example.com`: enough to recognise, not enough to harvest. */
export function maskEmail(email: string | undefined): string {
  if (email === undefined) return "";
  const at = email.indexOf("@");
  if (at < 1) return "";
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}

export function resultPage(
  heading: string,
  detail: string,
  ok: boolean,
  provider = "Google",
  extra: { account?: string | undefined } = {},
): string {
  const account = maskEmail(extra.account);
  const accent = ok ? "#6ea8fe" : "#e5a64b";
  const mark = ok
    ? `<path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="M12 7v6m0 3.5v.01" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(heading)}</title>
<style>
  :root{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0a0a;color:#ededed;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
  main{width:min(92vw,400px);padding:32px;background:#161616;border:1px solid #232323;border-radius:14px;animation:rise .24s cubic-bezier(.2,0,0,1) both}
  .badge{width:44px;height:44px;display:grid;place-items:center;border-radius:12px;background:#1c1c1c;border:1px solid #232323;margin-bottom:20px}
  h1{margin:0 0 8px;font-size:18px;font-weight:600;letter-spacing:-.01em}
  p{margin:0;color:#a1a1a1}
  dl{margin:24px 0 0;border-top:1px solid #232323}
  dl div{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-bottom:1px solid #232323;font-size:13px}
  dt{color:#7a7a7a} dd{margin:0}
  small{display:block;margin-top:20px;color:#7a7a7a;font-size:12px}
  @keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  @media (prefers-reduced-motion:reduce){main{animation:none}}
</style></head>
<body><main>
  <div class="badge"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">${mark}</svg></div>
  <h1>${escapeHtml(heading)}</h1>
  <p>${escapeHtml(detail)}</p>
  <dl>
    ${account === "" ? "" : `<div><dt>Account</dt><dd>${escapeHtml(account)}</dd></div>`}
    <div><dt>Provider</dt><dd>${escapeHtml(provider)}</dd></div>
    <div><dt>Status</dt><dd>${ok ? "Connected to ADCode" : "Not connected"}</dd></div>
  </dl>
  <small>${ok ? "You can close this tab." : "If you didn't start this in ADCode, close this tab."}</small>
</main></body></html>`;
}

/**
 * The email in a Google ID token, for the result page to show masked.
 * Display only: the token is verified later, by the API, before anything trusts it.
 */
export function emailFromIdToken(idToken: string): string | undefined {
  try {
    const payload = JSON.parse(
      Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"),
    ) as { email?: unknown };
    return typeof payload.email === "string" ? payload.email : undefined;
  } catch {
    return undefined;
  }
}

export const RESULT_PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
