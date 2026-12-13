/**
 * The API, assembled for this deployment.
 *
 * `services/api` is transport-neutral and adapter-neutral by design: it takes a `Store`, a
 * `TokenVerifier` and a `PaymentProvider` and knows nothing about which ones it got. This
 * file is the single place where those choices are made for production, and it is
 * deliberately the only file in `apps/web` that reaches across into `services/`.
 *
 * **Why the API lives inside the site.** One deployment, one origin, one set of secrets.
 * `adcode.bluethenics.com` serves the marketing site and `adcode.bluethenics.com/v1/*`
 * serves the API, which means there is no CORS preflight on the common path, no second
 * host to keep alive, and no free-tier service that sleeps between requests.
 *
 * **Why these three adapters.** Supabase Postgres holds the data. Firebase still issues
 * the tokens, verified here with Web Crypto rather than `firebase-admin`, which cannot run
 * on Cloudflare's runtime. Dodo takes advertiser payments.
 *
 * Construction is cheap and safe at module load: the Supabase client and the Firebase key
 * set are both created on first use, so importing this during a build - where no secret is
 * set - does not throw.
 */
import { createFetchHandler } from "@adcode/api/src/fetchHandler.ts";
import { createSupabaseStore } from "@adcode/api/adapters/supabaseStore.ts";
import { createFirebaseJwksVerifier } from "@adcode/api/adapters/firebaseJwks.ts";
import { createDodoProvider } from "@adcode/api/adapters/dodoPayments.ts";
import { createWebsiteAnalyticsStore } from "@adcode/api/adapters/websiteAnalyticsStore.ts";
import { createAppUsageStore } from "@adcode/api/adapters/appUsageStore.ts";
import { createProductAnalyticsStore } from "@adcode/api/adapters/productAnalyticsStore.ts";
import { createRetentionStore } from "@adcode/api/adapters/retentionStore.ts";
import { createAdminInsightsStore } from "@adcode/api/adapters/adminInsightsStore.ts";
import { createProviderApplicationStore } from "@adcode/api/adapters/providerApplicationStore.ts";
import { createProviderModelStore } from "@adcode/api/adapters/providerModelStore.ts";
import { createFirebaseIdentity } from "@adcode/api/src/accountIdentity.ts";
import { accountEmailProof, adminConsoleStore, lifecycleStore, mailingStore, sendCampaignTest, sendLifecycleTest, sendReportReplyEmail, sendStatusConfirmationEmail, statusAlertStore } from "./mailing";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { accountRequestPriority } from "./priorityQueue";

export const handleApiRequest = createFetchHandler({
  tagflow: {
    modelMetadata: true,
    priority: accountRequestPriority,
    emailProof: accountEmailProof,
    country: () => getCloudflareContext().cf?.country,
    // The network the request came from, for the card traffic rules (services/api adTraffic.ts).
    network: () => {
      const cf = getCloudflareContext().cf as { asn?: unknown; asOrganization?: unknown } | undefined;
      return { asn: typeof cf?.asn === "number" ? cf.asn : null, org: typeof cf?.asOrganization === "string" ? cf.asOrganization : null };
    },
    // The project's public web API key - the one every browser that signs in already holds.
    // This is a public Firebase project identifier, also shipped in the desktop client.
    // Public Next build variables need not exist in the Worker's runtime environment.
    identity: createFirebaseIdentity(() => process.env["FIREBASE_WEB_API_KEY"]?.trim() || process.env["NEXT_PUBLIC_FIREBASE_API_KEY"]?.trim() || "AIzaSyATZzX5Fw2HjR34VxB3UQWTmljprA5uXqE"),
  },
  websiteAnalytics: createWebsiteAnalyticsStore(),
  appUsage: createAppUsageStore(),
  productAnalytics: createProductAnalyticsStore(),
  retention: createRetentionStore(),
  adminInsights: createAdminInsightsStore(),
  providerApplications: createProviderApplicationStore(),
  providerModels: createProviderModelStore(),
  mailing: mailingStore,
  adminConsole: { console: adminConsoleStore, sendTest: sendCampaignTest },
  lifecycleEmails: { admin: lifecycleStore, sendTest: (kind, to) => sendLifecycleTest(kind, to) },
  mailingWebhookSecret: () => process.env["RESEND_WEBHOOK_SECRET"],
  // Gravity's server key (`wrangler secret put GRAVITY_API_KEY`). Never sent to any client.
  gravity: { apiKey: () => process.env["GRAVITY_API_KEY"] },
  // ADtention's publisher id (`wrangler secret put ADTENTION_PUBLISHER_ID`). Never sent to any client;
  // unused until ADTENTION_LIVE is switched on in services/api/src/adtentionAds.ts.
  adtention: { publisherId: () => process.env["ADTENTION_PUBLISHER_ID"] },
  reportReplyMailer: sendReportReplyEmail,
  statusAlerts: statusAlertStore,
  statusConfirmationMailer: sendStatusConfirmationEmail,
  store: createSupabaseStore(),
  verifier: createFirebaseJwksVerifier(),
  payments: createDodoProvider(),
  siteOrigin: process.env["NEXT_PUBLIC_SITE_ORIGIN"] ?? "https://adcode.bluethenics.com",
  // Account deletion clears shared projects and published work on the collab relay with the
  // person's own token (accountDeletion.ts). The relay must be deployed with `/account/delete` first.
  relayOrigin: () => process.env["COLLAB_RELAY_ORIGIN"]?.trim() || "https://projects.bluethenics.com",
});
