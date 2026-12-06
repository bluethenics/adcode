/**
 * POST /v1/receipts - the only place in the system where money is created.
 *
 * Two properties matter more than anything else here.
 *
 * Idempotency: the receipt id is the key, and creation is create-if-absent, so a client
 * replaying its queue after a dropped response is paid exactly once.
 *
 * Every receipt is acked, whether or not it earned. The client must be able to clear its
 * queue - a receipt it keeps retrying forever is a client that never stops sending - and
 * telling an attacker precisely which forgeries were detected helps only the attacker.
 */
import { settleAdNetworkReceipt, type AdNetworkRuntime } from "./adNetworks.ts";
import type { ReceiptsRequestBody, ReceiptsResponseBody, SubmittedReceipt } from "./contract.ts";
import type { Clock, IdGen, Store } from "./store.ts";
import { checkReceipt, CLOCK_SKEW_MS, RECEIPT_UPLOAD_GRACE_MS } from "./plausibility.ts";
import { userCreditMicros } from "./money.ts";
import type { LedgerEntry } from "./ledger.ts";
import { paidReceiptAllowed } from "./ownPace.ts";
import { earningsHeld, reviewAccount } from "./earningReview.ts";

/** Receipts refused for pace in a UTC day, at which the account goes into the earnings review. */
export const OWN_REFUSED_FOR_REVIEW = 20;

export interface ReceiptDeps extends AdNetworkRuntime {
  store: Store;
  clock: Clock;
  ids: IdGen;
  /** Server-side diagnostics only; clients still receive the same opaque acknowledgement. */
  onResult?: (result: { creativeId: string; status: string; reason?: string }) => void;
}

/** "Ad from Acme, 4.2s" - resolved server-side so user and admin views cannot diverge. */
function describeEntry(advertiser: string, receipt: SubmittedReceipt): string {
  const seconds = (receipt.dwellMs / 1000).toFixed(1);
  return `Ad from ${advertiser}, ${seconds}s`;
}

export async function handleReceipts(
  deps: ReceiptDeps,
  uid: string,
  body: ReceiptsRequestBody,
): Promise<ReceiptsResponseBody> {
  const acked: string[] = [];
  const now = deps.clock.now();
  const config = await deps.store.getConfig();

  // Released desktops upload their entire disk queue with a 3 s deadline. Verify small
  // waves in parallel and acknowledge completed work; the rest stays queued for the next flush.
  if (deps.store.adNetworks) {
    const pending = body.receipts.filter(receipt => receipt.creativeId.startsWith("an_"));
    const deadline = Date.now() + 600;
    for (let offset = 0; offset < pending.length && Date.now() < deadline; offset += 4) {
      const wave = pending.slice(offset, offset + 4);
      const results = await Promise.all(wave.map(receipt => settleAdNetworkReceipt(deps, uid, receipt)));
      for (let index = 0; index < wave.length; index++) {
        const receipt = wave[index]!; const network = results[index]!;
        deps.onResult?.({ creativeId: receipt.creativeId, status: `network-${network}` });
        if (network !== "unavailable") acked.push(receipt.receiptId);
      }
    }
  }

  for (const receipt of body.receipts) {
    if (deps.store.adNetworks && receipt.creativeId.startsWith("an_")) {
      // Unprocessed events deliberately remain unacknowledged after the deadline.
      continue;
    }
    // A view must start while its creative is valid. Allow the normal upload timer
    // to finish after expiry, and never match a newer prefetch to an older view.
    const serve = await deps.store.findServe(
      uid,
      receipt.creativeId,
      Math.max(receipt.shownAt, now - RECEIPT_UPLOAD_GRACE_MS),
      receipt.shownAt + CLOCK_SKEW_MS,
    );
    const verdict = checkReceipt(receipt, serve, now);

    // `checkReceipt` returns `no-serve` when there is none, so passing implies one
    // exists - but that is a guarantee of its logic, not of its type. Narrowed here
    // rather than asserted, so a future change to that contract fails compilation.
    if (!verdict.ok || serve === null) {
      deps.onResult?.({ creativeId: receipt.creativeId, status: "rejected", reason: verdict.ok ? "no-serve" : verdict.reason });
      acked.push(receipt.receiptId);
      continue;
    }

    const creative = await deps.store.getCreative(receipt.creativeId);
    if (creative === null) {
      deps.onResult?.({ creativeId: receipt.creativeId, status: "rejected", reason: "missing-creative" });
      acked.push(receipt.receiptId);
      continue;
    }

    /*
     * A test serve is acknowledged and recorded, but worth nothing.
     *
     * Zeroing the amounts rather than skipping the receipt keeps the idempotency record,
     * so a replayed test receipt still cannot become a real one later.
     */
    const isTest = serve.test === true;
    /*
     * Past the account's daily views or clicks (ownPace.ts), or held in the earnings review: the
     * receipt is kept, so it can never be paid later, but it is worth nothing - not to the person,
     * and not charged to the advertiser.
     */
    const refused = isTest ? null
      : (await earningsHeld(deps.store.earningReviews, uid)) ? "held"
      : await paidReceiptAllowed(deps.store, config, uid, receipt.outcome === "click" ? "click" : "impression", now);
    const worthless = isTest || refused !== null;
    // An account that keeps going past its limits all day is not a person reading cards: look at it.
    if (refused === "daily-cap" || refused === "click-cap") {
      const refusedToday = await deps.store.bumpRequestCount(`own-refused:${uid}`, Math.floor(now / 86_400_000) * 86_400_000).catch(() => 0);
      if (refusedToday === OWN_REFUSED_FOR_REVIEW && deps.store.earningReviews !== undefined) {
        await reviewAccount({ reviews: deps.store.earningReviews, getUser: (id) => deps.store.getUser(id), now }, uid, { reasons: ["too-fast"] });
      }
    }
    const cost = worthless ? 0n : serve.costMicros;
    const credit = worthless ? 0n : userCreditMicros(cost, config.revSharePercent);

    /*
     * One serve settles at most once per outcome: one view and one click.
     *
     * The client chooses its receipt ids, so keying settlement on them made every forged id
     * "new": on 28 October 2026 one account billed 82,070 clicks against 2,532 serves and
     * spent most of three advertisers' budgets. The record is keyed on the serve this server
     * issued instead. An honest editor reports each card once, so it loses nothing; the
     * client's own id is still the one acked, so its queue clears.
     */
    const settlementId = `${serve.serveId}:${receipt.outcome}`;

    const receiptRecord = {
      receiptId: settlementId,
      uid,
      creativeId: receipt.creativeId,
      campaignId: creative.campaignId,
      outcome: receipt.outcome,
      creditedMicros: credit,
      costMicros: cost,
      // Verification time, not the client's claimed view time. The client controls the
      // latter, and a receipt that could date itself could move spend into a day the
      // advertiser has already been billed for.
      createdAt: now,
    };

    const entry: LedgerEntry = {
      entryId: deps.ids.next("e"),
      uid,
      kind: receipt.outcome === "click" ? "click" : "impression",
      micros: credit,
      refId: settlementId,
      createdAt: now,
      description: describeEntry(creative.advertiser, receipt),
    };

    const created = worthless
      ? await deps.store.createReceiptIfAbsent(receiptRecord)
      : await deps.store.settleReceipt({ receipt: receiptRecord, earning: entry });
    deps.onResult?.({ creativeId: receipt.creativeId, status: !created ? "duplicate" : isTest ? "test" : refused !== null ? `refused-${refused}` : "settled", ...(refused === null ? {} : { reason: refused }) });

    acked.push(receipt.receiptId);
  }

  return { acked };
}
