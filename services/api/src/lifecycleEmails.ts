/**
 * Lifecycle email (2026-12-02): every message an account's own history calls for, from
 * "your first card is a few minutes away" to "your payment didn't go through".
 *
 * The database decides who is due (`email_lifecycle_prepare`, migration
 * 20261202150000_lifecycle_emails.sql): each kind is one rule over tables that already
 * exist (advertisers, campaigns, creatives, credit orders, plan subscriptions), written once
 * per event under a dedupe key, re-checked before sending, and never backfilled. This file
 * owns the catalogue both sides agree on, the bounded send loop, and the one idempotent
 * Resend call per job.
 *
 * Two kinds of mail, two sets of rules:
 *   - `account`: about money or an ad the person already has. It ignores the marketing
 *     switch and the daily campaign budget, like a receipt, and only a bounce or a complaint
 *     stops it.
 *   - `updates`: the call-backs and the weekly report. These wait for the sending switch,
 *     share the bulk daily budget, carry a one-click unsubscribe, and stop the moment the
 *     person does what the email was asking (a campaign, a payment, a plan).
 */
import { resendEmail, type RenderedMail } from "./mailingDelivery.ts";
import { LIFECYCLE_KINDS, lifecycleActionUrl, lifecycleUnsubscribeUrl, type LifecycleRenderInput, type LifecycleStore } from "./lifecycleKinds.ts";

export * from "./lifecycleKinds.ts";

/** A bounded batch: at most ten emails a run, under two a second, stopping at the first 429. */
export async function runLifecycleBatch(options: {
  store: LifecycleStore;
  settings(): Promise<{ senderVerified: boolean; postalAddress: string | null }>;
  apiKey?: string;
  webhookSecret?: string;
  siteOrigin: string;
  render(input: LifecycleRenderInput): Promise<RenderedMail>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  pauseMs?: number;
}): Promise<{ status: string; sent: number; failed: number }> {
  const settings = await options.settings();
  if (!options.apiKey || !options.webhookSecret || !settings.senderVerified || !settings.postalAddress || settings.postalAddress.trim().length < 10) {
    return { status: "configuration-required", sent: 0, failed: 0 };
  }
  const origin = new URL(options.siteOrigin);
  if (origin.protocol !== "https:") return { status: "https-required", sent: 0, failed: 0 };

  const now = options.now ?? Date.now;
  await options.store.prepare(now());
  const jobs = await options.store.claim(now(), 10);
  let sent = 0, failed = 0;
  for (const job of jobs) {
    // The person may have done what the email asks since it was queued: then it never goes.
    if (!await options.store.eligible(job.id, job.leaseToken, now())) {
      await options.store.finish(job.id, job.leaseToken, { retry: false, code: "no-longer-due" }, now());
      continue;
    }
    const info = LIFECYCLE_KINDS[job.kind];
    const unsubscribeUrl = info.category === "updates" && job.unsubscribeToken !== null ? lifecycleUnsubscribeUrl(origin, job.unsubscribeToken) : null;
    if (info.category === "updates" && unsubscribeUrl === null) {
      await options.store.finish(job.id, job.leaseToken, { retry: false, code: "no-unsubscribe-token" }, now());
      continue;
    }
    const mail = await options.render({
      job, actionUrl: lifecycleActionUrl(origin, job.kind, job.data), unsubscribeUrl, postalAddress: settings.postalAddress, siteOrigin: origin.origin,
    });
    const result = await resendEmail(options.fetchImpl ?? fetch, options.apiKey, "lifecycle/" + job.id, {
      to: [job.email], ...mail,
      ...(unsubscribeUrl === null ? {} : { headers: { "List-Unsubscribe": "<" + unsubscribeUrl + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }),
      tags: [{ name: "campaign", value: "lifecycle" }, { name: "kind", value: job.kind }],
    });
    // Persistence stays outside the network catch: an accepted send is not a rejection.
    await options.store.finish(job.id, job.leaseToken, result, now());
    if ("providerId" in result) sent++;
    else failed++;
    if (!("providerId" in result) && result.code === "provider-429") break;
    await new Promise((resolve) => setTimeout(resolve, options.pauseMs ?? 600));
  }
  return { status: "complete", sent, failed };
}
