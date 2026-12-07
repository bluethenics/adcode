/*
 * The example cards the advertiser page shows. Made-up brands, because a real one would
 * read as an endorsement. The copy is the kind a developer tool actually runs: one
 * concrete promise, one line of proof.
 *
 * A plain module, not part of a "use client" file: the server-rendered page reads these
 * too, and a value exported from a client module is only a reference on the server.
 */
export const HERO_EXAMPLES = [
  { brand: "Tracewell", headline: "Find the line that broke prod", body: "Error tracking that opens the failing commit for you. Free for small teams." },
  { brand: "Patchbay", headline: "Webhooks that retry until they land", body: "Queue, replay and inspect every delivery. 14-day free trial." },
  { brand: "Driftlog", headline: "Catch schema drift before your users do", body: "Diffs staging and production databases on every pull request." },
] as const;
