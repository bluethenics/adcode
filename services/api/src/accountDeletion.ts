/**
 * Deleting an ADCode account, from the person who owns it.
 *
 * Two routes. `GET /v1/account/deletion` says what deleting would cost - earnings not yet paid,
 * AI credits, a subscription, an advertiser balance - so the screen can say it in money before
 * anyone types the confirmation. `POST /v1/account/delete` does it.
 *
 * **The order is the design.** Everything that can fail and be retried comes first, while
 * nothing has been lost yet:
 *
 *   1. refusals - wrong confirmation, a sign-in too old, a withdrawal in flight, an admin;
 *   2. stop every subscription renewing at Dodo (no further charges);
 *   3. the relay: hand shared projects on, delete what only this person owned, remove
 *      published plugins and artifacts (apps/collab-relay, `POST /account/delete`);
 *   4. the database, in one transaction (`delete_account`, migration 20261129120000);
 *   5. the Firebase Auth user itself, with the person's own token (`accounts:delete`).
 *
 * Step 4 leaves a tombstone - the `users` row with status `deleted` and no email, name or
 * photo - so a token that is still valid for up to an hour cannot recreate the account, and
 * so a failure at step 5 can be retried: this route alone still answers a deleted account,
 * and only to finish the job.
 *
 * What is kept, and why, is written once in the migration and repeated on /privacy: the
 * money ledger and payment records (bookkeeping law and chargeback evidence), with no name or
 * email on them.
 */
import { bearerFrom, type TokenVerifier } from "./auth.ts";
import type { AccountIdentity } from "./accountIdentity.ts";
import type { PaymentProvider } from "./payments.ts";
import type { Store } from "./store.ts";
import { isHeld } from "./earningReview.ts";
import { BANNED_HEADERS, bannedBody } from "./accountBan.ts";
import { readStanding, refusal } from "./abuse.ts";

/** What the person types. Plain capitals: the same on every keyboard layout. */
export const DELETE_CONFIRMATION = "DELETE";

/**
 * How recent the sign-in must be. Firebase refuses `accounts:delete` after five minutes
 * (CREDENTIAL_TOO_OLD_LOGIN_AGAIN), so asking here first means that refusal can never arrive
 * after the data is already gone.
 */
export const REAUTH_WINDOW_MS = 5 * 60_000;

export type { AccountDeletionStore, ErasedCounts } from "./accountDeletionTypes.ts";

/** The relay's half: shared projects, published plugins and artifacts, the phone link. */
export interface RelayAccountCleaner {
  forget(authorization: string): Promise<{ ok: true; summary: Record<string, number> } | { ok: false; status: number }>;
}

export function createRelayCleaner(origin: () => string | undefined, fetchImpl: typeof fetch = fetch): RelayAccountCleaner {
  return {
    async forget(authorization) {
      const base = origin()?.trim().replace(/\/+$/, "");
      if (!base) return { ok: true, summary: {} };
      try {
        const response = await fetchImpl(`${base}/account/delete`, {
          method: "POST",
          headers: { authorization, "content-type": "application/json" },
          body: "{}",
          signal: AbortSignal.timeout(20_000),
        });
        if (!response.ok) return { ok: false, status: response.status };
        const body = await response.json().catch(() => ({})) as { summary?: Record<string, unknown> };
        const summary: Record<string, number> = {};
        for (const [key, value] of Object.entries(body.summary ?? {})) if (typeof value === "number") summary[key] = value;
        return { ok: true, summary };
      } catch {
        return { ok: false, status: 0 };
      }
    },
  };
}

export interface AccountDeletionDeps {
  store: Store;
  verifier: TokenVerifier;
  clock: { now(): number };
  payments?: PaymentProvider;
  identity?: AccountIdentity;
  relay?: RelayAccountCleaner;
}

export interface DeletionResult { status: number; body: Record<string, unknown>; headers?: Record<string, string> }

/** A banned account is refused here exactly as everywhere else (accountBan.ts); support deletes it on request. */
const BANNED: DeletionResult = { status: 403, body: bannedBody() as unknown as Record<string, unknown>, headers: BANNED_HEADERS };

/** A suspension or email-domain block (abuse.ts) is refused the same way, with when it ends. */
async function suspension(deps: AccountDeletionDeps, uid: string, email: string | undefined): Promise<DeletionResult | null> {
  const refused = refusal(await readStanding(deps.store.abuse, uid, email, deps.clock.now()));
  if (refused === null) return null;
  if (email !== undefined && await deps.store.isAdmin(email.toLowerCase()).catch(() => false)) return null;
  return { status: 403, body: bannedBody(refused.until) as unknown as Record<string, unknown>, headers: BANNED_HEADERS };
}

interface Caller { uid: string; token: string; claims: Record<string, unknown> }

async function caller(deps: AccountDeletionDeps, header: string | undefined): Promise<Caller | DeletionResult> {
  const token = bearerFrom(header);
  if (token === null) return { status: 401, body: { error: "missing-token" } };
  const verified = await deps.verifier.verify(token);
  if (verified === null) return { status: 401, body: { error: "bad-token" } };
  return { uid: verified.uid, token, claims: verified.claims };
}

const isResult = (value: Caller | DeletionResult): value is DeletionResult => "status" in value;

/** `firebase.sign_in_provider`, which is `anonymous` for an account nobody ever linked. */
function provider(claims: Record<string, unknown>): string | null {
  const firebase = claims["firebase"];
  if (typeof firebase !== "object" || firebase === null) return null;
  const value = (firebase as Record<string, unknown>)["sign_in_provider"];
  return typeof value === "string" ? value : null;
}

/**
 * Whether the sign-in is recent enough to delete with.
 *
 * An anonymous account has no credential to sign in with again - holding its token is the only
 * proof there is - so it is never asked.
 */
export function signInIsFresh(claims: Record<string, unknown>, now: number): boolean {
  if (provider(claims) === "anonymous") return true;
  const authTime = claims["auth_time"];
  return typeof authTime === "number" && Number.isFinite(authTime) && now - authTime * 1000 <= REAUTH_WINDOW_MS;
}

async function isAdministrator(deps: AccountDeletionDeps, claims: Record<string, unknown>): Promise<boolean> {
  const email = claims["email"];
  if (claims["email_verified"] !== true || typeof email !== "string" || email === "") return false;
  return deps.store.isAdmin(email.toLowerCase());
}

interface Blocker { code: "withdrawal-in-progress" | "administrator"; message: string }

async function blockers(deps: AccountDeletionDeps, uid: string, claims: Record<string, unknown>): Promise<Blocker[]> {
  const found: Blocker[] = [];
  const withdrawals = await deps.store.withdrawalsForUser(uid);
  if (withdrawals.some((one) => one.status === "requested" || one.status === "approved")) {
    found.push({ code: "withdrawal-in-progress", message: "A withdrawal is on its way to you. Wait until it is paid, or cancel it, then delete your account - deleting now would lose it." });
  }
  if (await isAdministrator(deps, claims)) {
    found.push({ code: "administrator", message: "This account is an ADCode administrator. Another administrator has to remove it from Admin > Admins first." });
  }
  return found;
}

const micros = (value: bigint | number): string => BigInt(value).toString();

/** What deleting would cost, in the units the screens already format (micros, as strings). */
export async function readDeletionPreview(deps: AccountDeletionDeps, header: string | undefined): Promise<DeletionResult> {
  const who = await caller(deps, header);
  if (isResult(who)) return who;
  const { uid, claims } = who;
  const now = deps.clock.now();
  const user = await deps.store.getUser(uid);
  if (user?.status === "banned") return BANNED;
  const suspended = user?.status === "deleted" ? null : await suspension(deps, uid, user?.email);
  if (suspended !== null) return suspended;
  if (user?.status === "deleted") return { status: 410, body: { error: "account-deleted" } };

  const [balance, wallet, paid, subscription, renewing, advertiser, found, held] = await Promise.all([
    deps.store.getBalance(uid),
    deps.store.getModelWallet(uid, now).catch(() => null),
    deps.store.getPaidTokens(uid).catch(() => null),
    deps.store.getSubscription(uid).catch(() => null),
    deps.store.accountDeletion?.renewingSubscriptions(uid, now).catch(() => []) ?? Promise.resolve([]),
    deps.store.advertiserForOwner(uid),
    blockers(deps, uid, claims),
    deps.store.earningReviews === undefined ? Promise.resolve(null) : deps.store.earningReviews.get(uid).catch(() => null),
  ]);

  let advertiserView: Record<string, unknown> | null = null;
  if (advertiser !== null) {
    const campaigns = await deps.store.campaignsForAdvertiser(advertiser.advertiserId);
    let spent = 0n;
    for (const campaign of campaigns) spent += await deps.store.getSpend(campaign.campaignId);
    const unspent = advertiser.fundedMicros > spent ? advertiser.fundedMicros - spent : 0n;
    advertiserView = {
      name: advertiser.name,
      unspentMicros: micros(unspent),
      activeCampaigns: campaigns.filter((one) => one.status === "active").length,
      // Shared with someone else: they keep it. Owned alone: it is suspended and its campaigns end.
      otherOwners: advertiser.ownerUids.filter((one) => one !== uid).length,
    };
  }

  const tokens = paid === null ? 0 : Math.max(0, Number(paid.balance.purchased) - Number(paid.balance.reserved));
  const live = subscription !== null && subscription.periodEnd > now && !["cancelled", "expired", "failed"].includes(subscription.status);

  return {
    status: 200,
    body: {
      account: {
        email: user?.email ?? (typeof claims["email"] === "string" ? claims["email"] : null),
        anonymous: provider(claims) === "anonymous",
        provider: provider(claims),
        reauthRequired: !signInIsFresh(claims, now),
      },
      earnings: {
        availableMicros: micros(balance.availableMicros),
        pendingWithdrawalMicros: micros(balance.pendingWithdrawalMicros),
        underReview: isHeld(held),
      },
      credits: { walletMicros: micros(wallet?.balanceMicros ?? 0), tokens },
      subscription: live ? { plan: subscription.plan, renews: renewing.length > 0, periodEnd: subscription.periodEnd } : null,
      advertiser: advertiserView,
      blockers: found,
      confirmation: DELETE_CONFIRMATION,
    },
  };
}

/** The deletion. Every refusal before step 4 leaves the account exactly as it was. */
export async function deleteAccount(deps: AccountDeletionDeps, header: string | undefined, raw: unknown): Promise<DeletionResult> {
  const who = await caller(deps, header);
  if (isResult(who)) return who;
  const { uid, token, claims } = who;
  const now = deps.clock.now();
  const user = await deps.store.getUser(uid);
  if (user?.status === "banned") return BANNED;
  const suspended = user?.status === "deleted" ? null : await suspension(deps, uid, user?.email);
  if (suspended !== null) return suspended;

  // A tombstone: the data went in an earlier attempt, the sign-in record did not. Finish that.
  if (user?.status === "deleted") return finishFirebase(deps, token, { resumed: true });

  const confirm = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>)["confirm"] : undefined;
  if (typeof confirm !== "string" || confirm.trim().toUpperCase() !== DELETE_CONFIRMATION) {
    return { status: 400, body: { error: "confirmation-mismatch", message: `Type ${DELETE_CONFIRMATION} to confirm.` } };
  }
  if (!signInIsFresh(claims, now)) {
    return { status: 403, body: { error: "reauth-required", message: "For your safety, sign in again to confirm it's you, then delete within five minutes." } };
  }
  const found = await blockers(deps, uid, claims);
  if (found.length > 0) return { status: 409, body: { error: found[0]!.code, message: found[0]!.message, blockers: found } };

  // 2. No further charges.
  const renewing = await deps.store.accountDeletion?.renewingSubscriptions(uid, now) ?? [];
  if (renewing.length > 0) {
    if (deps.payments?.cancelAtPeriodEnd === undefined) {
      return { status: 503, body: { error: "subscription-not-cancelled", message: "Your subscription couldn't be stopped from here. Nothing was deleted. Please try again later." } };
    }
    for (const subscriptionId of renewing) {
      if (!await deps.payments.cancelAtPeriodEnd(subscriptionId)) {
        return { status: 502, body: { error: "subscription-not-cancelled", message: "The payment provider didn't stop your subscription renewing. Nothing was deleted. Please try again." } };
      }
    }
  }

  // 3. Shared projects and published work, with the person's own token.
  let relay: Record<string, number> = {};
  if (deps.relay !== undefined) {
    const cleaned = await deps.relay.forget(`Bearer ${token}`);
    if (!cleaned.ok) {
      return { status: 502, body: { error: "projects-not-cleared", message: `Your shared projects couldn't be cleared just now.${renewing.length > 0 ? " Your subscription has already been stopped from renewing." : ""} Nothing else was deleted. Please try again.` } };
    }
    relay = cleaned.summary;
  }

  // 4. The database, in one transaction.
  if (deps.store.accountDeletion === undefined) {
    return { status: 503, body: { error: "not-configured", message: "Account deletion isn't available on this server." } };
  }
  // The erase reads the advertiser's owners (to blank its payment email), so it goes first.
  const counts = await deps.store.accountDeletion.erase(uid, now);
  const erased = { ...counts, ...await releaseAdvertiser(deps.store, uid) };

  // 5. The sign-in record.
  return finishFirebase(deps, token, { erased, relay, subscriptionsStopped: renewing.length });
}

/**
 * An advertiser account the person owns.
 *
 * Shared with somebody else: they keep it, and this person is taken off it. Owned alone: its
 * campaigns end through the same transition the portal uses (so reserved budget is released
 * exactly as it would be by hand) and the advertiser is suspended with no owner. Its payment
 * records stay - they are money - and its unspent prepaid balance is not refunded.
 */
async function releaseAdvertiser(store: Store, uid: string): Promise<Record<string, number>> {
  const advertiser = await store.advertiserForOwner(uid);
  if (advertiser === null) return {};
  const others = advertiser.ownerUids.filter((one) => one !== uid);
  if (others.length > 0) {
    await store.putAdvertiser({ ...advertiser, ownerUids: others });
    return { advertiser_left: 1 };
  }
  let ended = 0;
  for (const campaign of await store.campaignsForAdvertiser(advertiser.advertiserId)) {
    if (campaign.status === "ended") continue;
    await store.transitionCampaignCommitment({ advertiserId: advertiser.advertiserId, campaignId: campaign.campaignId, next: "ended", spentMicros: await store.getSpend(campaign.campaignId) });
    ended++;
  }
  const fresh = await store.getAdvertiser(advertiser.advertiserId) ?? advertiser;
  await store.putAdvertiser({ ...fresh, ownerUids: [], status: "suspended" });
  return { advertiser_suspended: 1, campaigns_ended: ended };
}

async function finishFirebase(deps: AccountDeletionDeps, token: string, extra: Record<string, unknown>): Promise<DeletionResult> {
  const answer = deps.identity?.deleteAccount === undefined ? "not-configured" : await deps.identity.deleteAccount(token);
  /*
   * "too-old" can only reach here for an anonymous account (a linked one was refused above):
   * it has no credential to sign in with again. Its sign-in record holds no email or name, and
   * this machine forgets it on sign-out; Firebase's anonymous-account clean-up removes it.
   */
  const signIn = answer === "too-old" ? "left-anonymous" : answer;
  if (signIn === "failed") {
    return { status: 502, body: { error: "sign-in-not-deleted", deleted: true, message: "Your ADCode data is deleted, but the sign-in record wasn't removed yet. Try again to finish.", ...extra } };
  }
  return { status: 200, body: { deleted: true, signIn, ...extra } };
}
