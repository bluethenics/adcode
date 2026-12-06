/**
 * A billing country as typed into a checkout form, made into the code the payment provider takes.
 *
 * People write "UK" for the United Kingdom, whose ISO code is GB. The provider refused "UK" with no
 * reason we could show, and on 5 December 2026 a new advertiser hit that four times on a first
 * deposit. The API maps it too (services/api/src/payments.ts `parseCountry`, which also checks
 * the code is a real country); mapping it here as well means the form shows what is sent.
 */
const ALIASES: Readonly<Record<string, string>> = { UK: "GB", EL: "GR" };

export function billingCountryCode(typed: string): string {
  const code = typed.trim().toUpperCase();
  return ALIASES[code] ?? code;
}

/** The sentence shown when the country is not a two-letter code. */
export const BILLING_COUNTRY_HINT = "Use your two-letter billing country code, such as US, GB (United Kingdom) or DE.";
