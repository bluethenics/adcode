/**
 * Who is calling, and are they allowed to?
 *
 * Spec §7: identity comes from the token, never from a body field. Ban status comes from
 * the store, because a ban has to take effect on the next request rather than whenever the
 * token happens to refresh (decision #6).
 *
 * Admin used to come from a Firebase custom claim, which was free to read but could only
 * be *written* from Google Cloud Shell - so there was no way to build a screen for
 * appointing administrators without handing this service a service-account private key.
 * It now comes from the `admins` table instead. That costs nothing extra: the ban check
 * above already reads this database on every single request.
 */
import type { Clock, Store, UserRecord } from "./store.ts";
import { readStanding, refusal } from "./abuse.ts";

export interface VerifiedToken {
  uid: string;
  claims: Record<string, unknown>;
}

export interface TokenVerifier {
  verify(idToken: string): Promise<VerifiedToken | null>;
}

export interface AuthDeps {
  store: Store;
  verifier: TokenVerifier;
  clock: Clock;
}

/** `account-banned` is the wire code too (`accountBan.ts`): every route sends it unchanged. */
export type AuthFailure = "missing-token" | "bad-token" | "account-banned" | "account-deleted" | "not-admin";

export type AuthResult =
  | { ok: true; uid: string; isAdmin: boolean }
  /** `until`: when a suspension (abuse.ts) ends; absent for a permanent ban and every other failure. */
  | { ok: false; failure: AuthFailure; until?: number };

export function bearerFrom(header: string | undefined): string | null {
  if (typeof header !== "string") return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

export async function authenticate(
  deps: AuthDeps,
  header: string | undefined,
): Promise<AuthResult> {
  const token = bearerFrom(header);
  if (token === null) return { ok: false, failure: "missing-token" };

  const verified = await deps.verifier.verify(token);
  if (verified === null) return { ok: false, failure: "bad-token" };

  /*
   * The user ensure and the admin check go out together. They touch different tables
   * (`users` vs `admins`) and neither reads the other's result - the admin verdict
   * comes from the token's verified claims, not from the user row - so sequencing
   * them costs a round trip for nothing. Serve has to fit inside the editor's
   * 3,000ms timeout and was measured at ~5,000ms with every read sequential.
   */
  /*
   * The abuse guard's ban and email-domain block (abuse.ts) go out in the same batch: one more
   * read, no more waiting. It reads its own tables rather than the user row, so nothing that
   * writes the user row back can undo a ban, and it decides expiry itself, so a ban ends the
   * moment it is due. The token's address decides the domain: a new account on a blocked
   * domain is refused on its first request, before it has a user row worth anything.
   */
  const claimed = typeof verified.claims["email"] === "string" ? verified.claims["email"] : null;
  const [user, isAdmin, standing] = await Promise.all([
    ensureUser(deps, verified),
    adminFromEmail(deps, verified),
    readStanding(deps.store.abuse, verified.uid, claimed, deps.clock.now()),
  ]);

  if (user.status === "banned") return { ok: false, failure: "account-banned" };
  // Deleted by its owner (accountDeletion.ts). A token minted before then stays valid for up to an
  // hour, and must not bring the account back.
  if (user.status === "deleted") return { ok: false, failure: "account-deleted" };
  // Never an administrator: a domain block must not lock out the people who would lift it.
  const suspended = isAdmin ? null : refusal(standing);
  if (suspended !== null) return { ok: false, failure: "account-banned", ...(suspended.until === null ? {} : { until: suspended.until }) };

  return { ok: true, uid: verified.uid, isAdmin };
}

/**
 * First sight of an anonymous UID creates its record. Brief §8.4 promises first launch
 * performs anonymous auth "with no UI and no wall", so there is no signup call in which
 * to do this.
 */
async function ensureUser(deps: AuthDeps, verified: VerifiedToken): Promise<UserRecord> {
  let user = await deps.store.getUser(verified.uid);
  // A deleted account keeps no identity: never write the token's email and name back onto it.
  if (user?.status === "deleted") return user;
  if (user === null) {
    user = { uid: verified.uid, status: "active", createdAt: deps.clock.now(), ...identityOf(verified) };
    await deps.store.putUser(user);
    return user;
  }

  /*
   * Keep the identity in step with the token.
   *
   * The admin panel could only ever show a uid, because a uid was the only thing stored.
   * The token has carried the address and name all along - this is where that stops
   * being thrown away.
   *
   * Written only when something actually changed. Every authenticated request passes
   * through here, so an unconditional write would turn every read in the API into a
   * read plus a write, on the busiest path there is.
   */
  const identity = identityOf(verified);
  /*
   * A verified address stays verified while it is the same address.
   *
   * A token's claim is a snapshot from when it was minted. The included-AI gate marks an account
   * verified the moment Firebase says so (read live with the person's own token), and the
   * desktop's next request may still carry an hour-old token saying `false` - which used to write
   * the account straight back to unverified. Changing the address is what resets verification at
   * Firebase, so a different email still takes the token's word.
   */
  if (user.emailVerified === true && identity.emailVerified === false && (identity.email === undefined || identity.email === user.email)) {
    identity.emailVerified = true;
  }
  if (differs(user, identity)) {
    user = { ...user, ...identity };
    await deps.store.putUser(user);
  }
  return user;
}

/**
 * Whether this token belongs to an administrator.
 *
 * Two conditions, and the second is the one that matters. The address must be in the
 * `admins` table, **and the token must say the provider verified it**. Email/Password
 * sign-up is enabled, so without that check anyone could register an account claiming the
 * founding administrator's address and be handed the admin panel - the account would be
 * useless for reading that person's mail and perfectly sufficient for taking over the site.
 *
 * Strict equality against `true` throughout: a claim of the string `"true"` is not a
 * verified email, and a truthiness check here would make it one.
 */
async function adminFromEmail(deps: AuthDeps, verified: VerifiedToken): Promise<boolean> {
  if (verified.claims["email_verified"] !== true) return false;

  const claimed = verified.claims["email"];
  if (typeof claimed !== "string" || claimed.length === 0) return false;

  return deps.store.isAdmin(claimed.toLowerCase());
}

/**
 * The identity claims, if the provider supplied any.
 *
 * An anonymous sign-in has none, and that is the normal case rather than an edge one -
 * which is why absent fields are left absent instead of written as empty strings. The
 * repo runs with `exactOptionalPropertyTypes`, so an optional field cannot be set to
 * `undefined`; it has to not be there, hence the conditional spreads.
 */
function identityOf(verified: VerifiedToken): Partial<UserRecord> {
  const text = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    // Bounded, because these are rendered in the admin panel and arrive from a third
    // party. A verified token is trustworthy about *who* signed in, not about how long
    // they decided to make their display name.
    return trimmed.length === 0 || trimmed.length > 320 ? null : trimmed;
  };

  const email = text(verified.claims["email"]);
  const displayName = text(verified.claims["name"]);
  const photoUrl = text(verified.claims["picture"]);

  return {
    ...(email === null ? {} : { email: email.toLowerCase() }),
    ...(displayName === null ? {} : { displayName }),
    ...(photoUrl === null ? {} : { photoUrl }),
    /*
     * Always written, including as `false`.
     *
     * The others are absent when the provider said nothing, because "never been told" and
     * "told us nothing" are different facts. This one is not like them: it decides whether
     * an account may be paid, and an absent value would have to be read as "unverified"
     * anyway. Writing it makes that reading explicit instead of implied - and strict
     * equality against `true`, because a claim of the string "true" is not a verified
     * address and a truthiness check here would make it one.
     */
    emailVerified: verified.claims["email_verified"] === true,
  };
}

/** True when the token says something the stored record does not already say. */
function differs(user: UserRecord, identity: Partial<UserRecord>): boolean {
  return (
    (identity.email !== undefined && identity.email !== user.email) ||
    (identity.displayName !== undefined && identity.displayName !== user.displayName) ||
    (identity.photoUrl !== undefined && identity.photoUrl !== user.photoUrl) ||
    identity.emailVerified !== user.emailVerified
  );
}
