/**
 * Every lifecycle email renders (emails/Lifecycle.tsx): a real subject, the button to the
 * right page, an unsubscribe link only on updates, the match only while it is live, and no
 * em dashes in the copy.
 */
import { describe, expect, it } from "vitest";
import { LIFECYCLE_KINDS, LIFECYCLE_KIND_KEYS } from "@adcode/api/src/lifecycleKinds.ts";
import { LIFECYCLE_SAMPLES, lifecycleContent, renderLifecycleSample } from "../src/emails/Lifecycle";

const ORIGIN = "https://adcode.example";
const ADDRESS = "1 Example Street, Example City";

describe("lifecycle emails", () => {
  it.each(LIFECYCLE_KIND_KEYS)("%s renders with its button, footer and the right unsubscribe rule", async (kind) => {
    const mail = await renderLifecycleSample(kind, ORIGIN, ADDRESS);
    expect(mail.subject.length).toBeGreaterThan(10);
    expect(mail.subject.length).toBeLessThanOrEqual(90);
    expect(mail.html).toContain(`utm_content=${kind}`);
    expect(mail.html).toContain(ADDRESS);
    // The plain-text part sets the headline in capitals, as text mail does.
    expect(mail.text.toUpperCase()).toContain(lifecycleContent({ kind, ...LIFECYCLE_SAMPLES[kind] }).title.toUpperCase());
    const updates = LIFECYCLE_KINDS[kind].category === "updates";
    expect(mail.html.includes("topic=advertiser"), "unsubscribe link").toBe(updates);
    expect(mail.html.includes("isn&#x27;t marketing") || mail.html.includes("isn't marketing"), "service-email footer").toBe(!updates);
  });

  it("writes every line without an em dash", () => {
    for (const kind of LIFECYCLE_KIND_KEYS) {
      const content = lifecycleContent({ kind, ...LIFECYCLE_SAMPLES[kind] });
      const words = [content.subject, content.preview, content.title, ...content.intro, ...(content.after ?? []), ...(content.list?.items ?? []), content.cta, content.offer ?? ""].join(" ");
      expect(words, kind).not.toMatch(/—/);
    }
  });

  it("offers the match only while it is live, and only to advertisers", () => {
    const sample = LIFECYCLE_SAMPLES["adv-start-1d"];
    expect(lifecycleContent({ kind: "adv-start-1d", ...sample }).offer).toBe("First-deposit match: add $50 or more and we add $50 of credit on top.");
    expect(lifecycleContent({ kind: "adv-start-1d", ...sample, offer: { ...sample.offer!, live: false } }).offer).toBeNull();
    expect(lifecycleContent({ kind: "adv-start-1d", ...sample, offer: null }).offer).toBeNull();
  });


  it("reports results with real arithmetic", () => {
    const spent = lifecycleContent({ kind: "adv-budget-spent", ...LIFECYCLE_SAMPLES["adv-budget-spent"] });
    expect(spent.subject).toBe("Tracewell launch finished: 49,550 views, 611 clicks");
    expect(spent.tiles?.map((tile) => tile.value)).toEqual(["49,550", "611", "1.2%", "$99.10"]);
    const week = lifecycleContent({ kind: "adv-weekly-report", ...LIFECYCLE_SAMPLES["adv-weekly-report"] });
    expect(week.tiles?.[0]?.note).toBe("+22% on the week before");
  });
});
