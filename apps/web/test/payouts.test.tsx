import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EligibilityCard } from "../src/components/PayoutPanel";
import { jumpTarget, ADMIN_NAV } from "../src/components/AdminShell";
import {
  countryName,
  dollarsToPayoutMicros,
  microsToDollarsInput,
} from "../src/lib/payoutOptions";
import type { PayoutsView } from "../src/lib/api";

const render = (node: React.ReactElement): string => renderToStaticMarkup(node);

const rules: PayoutsView["rules"] = [
  { id: "minimum", ok: false, label: "At least $10.00 available", detail: "You have $3.50. $6.50 to go." },
  { id: "verified-email", ok: true, label: "A confirmed email address", detail: "Confirmed as ada@example.com." },
  { id: "account-age", ok: true, label: "Account at least 7 days old", detail: "Opened 30 days ago." },
  { id: "payout-details", ok: false, label: "Payout details on file", detail: "Tell us where the money goes." },
  { id: "no-pending", ok: true, label: "No request already in progress", detail: "Nothing waiting on us." },
];

const view: PayoutsView = {
  minMicros: "10000000",
  availableMicros: "3500000",
  pendingMicros: "0",
  lifetimeMicros: "3500000",
  eligible: false,
  rules,
  profile: null,
  withdrawals: [],
};

describe("the eligibility checklist", () => {
  /*
   * The point of the whole screen. A bare "not eligible" sends somebody to support to ask
   * why; showing the rule they failed *and* the ones they passed answers it in place. So
   * the count of rendered rows is exactly the count of rules, whatever their verdict.
   */
  it("shows every rule, met and unmet alike", () => {
    const markup = render(<EligibilityCard view={view} />);
    for (const rule of rules) expect(markup).toContain(rule.label);
    expect([...markup.matchAll(/<li /g)]).toHaveLength(rules.length);
  });

  it("carries the server's own explanation rather than restating the rule", () => {
    expect(render(<EligibilityCard view={view} />)).toContain("$6.50 to go");
  });

  it("marks each row so the state is visible and announced, not only coloured", () => {
    const markup = render(<EligibilityCard view={view} />);
    expect(markup).toContain('data-ok="false"');
    expect(markup).toContain('data-ok="true"');
    expect(markup).toContain("Not met");
  });

  it("says how many are left when it cannot pay yet", () => {
    expect(render(<EligibilityCard view={view} />)).toContain("3 of 5 conditions met");
  });

  it("leads with the amount once every rule passes", () => {
    const ready: PayoutsView = {
      ...view,
      eligible: true,
      availableMicros: "24500000",
      rules: rules.map((rule) => ({ ...rule, ok: true })),
    };
    const markup = render(<EligibilityCard view={ready} />);
    expect(markup).toContain("You can withdraw");
    expect(markup).toContain("$24.50");
  });

  it("explains a held balance rather than letting it look like money that vanished", () => {
    const holding: PayoutsView = { ...view, pendingMicros: "20000000" };
    expect(render(<EligibilityCard view={holding} />)).toContain("$20.00");
  });
});

describe("the admin jump box", () => {
  it("routes each kind of id to the screen that shows it", () => {
    expect(jumpTarget("wd-42")).toBe("/admin/money?q=wd-42");
    expect(jumpTarget("rep-9")).toBe("/admin/review?tab=feedback&q=rep-9");
    expect(jumpTarget("adv-3")).toBe("/admin/money?tab=advertisers&q=adv-3");
    expect(jumpTarget("camp-3")).toBe("/admin/money?tab=advertisers&q=camp-3");
  });

  it("sends anything else to People, where most pasted strings belong", () => {
    expect(jumpTarget("ada@example.com")).toBe("/admin/people?q=ada%40example.com");
    expect(jumpTarget("gGx8kQ2")).toBe("/admin/people?q=gGx8kQ2");
  });

  it("does nothing on an empty box", () => {
    expect(jumpTarget("   ")).toBeNull();
  });
});

describe("the admin rail", () => {
  /*
   * The panel used to be six pages with a second level hidden inside them; it then
   * spent a while as one page of disclosures. It is now twenty destinations in seven
   * groups - one row per real job, each with its own URL, so the rail reads like a
   * table of contents and the browser's back button works inside the panel.
   */
  const items = ADMIN_NAV.flatMap((group) => group.items);

  it("keeps every destination in six groups, one row per page with tabs", () => {
    expect(ADMIN_NAV.map((group) => group.label)).toEqual([
      "Today",
      "People",
      "AI",
      "Ads",
      "Money",
      "Grow and publish",
    ]);
    expect(items.map((item) => item.href)).toEqual([
      "/admin",
      "/admin/analytics",
      "/admin/review?tab=feedback",
      "/admin/status",
      "/admin/people",
      "/admin/abuse",
      "/admin/retention",
      "/admin/campaigns",
      "/admin/people?tab=admins",
      "/admin/tagflow",
      "/admin/models",
      "/admin/ad-networks",
      "/admin/safety",
      "/admin/review",
      "/admin/money?tab=advertisers",
      "/admin/money?tab=active",
      "/admin/money?tab=behaviour",
      "/admin/tools",
      "/admin/money",
      "/admin/money?tab=review",
      "/admin/money?tab=countries",
      "/admin/growth",
      "/admin/content",
    ]);
    // Growth and Content stand for every tab on their page.
    expect(items.filter((item) => item.wholePage === true).map((item) => item.href)).toEqual(["/admin/analytics", "/admin/retention", "/admin/growth", "/admin/content"]);
  });

  it("counts the three queues that can block somebody else", () => {
    const counts = {
      creativesWaiting: 2,
      withdrawalsPending: 3,
      reportsOpen: 4,
      advertisers: 9,
      noticesActive: 1,
      pendingWithdrawalMicros: "0",
    };
    const badged = items.filter((item) => item.badge !== undefined);
    expect(badged.map((item) => item.href)).toEqual([
      "/admin/review?tab=feedback",
      "/admin/review",
      "/admin/money",
    ]);
    expect(badged.map((item) => item.badge?.(counts))).toEqual([4, 2, 3]);
  });

  it("marks each destination with the tab its page shows by default", () => {
    /*
     * The rail highlights a row by comparing its `tab` to the page's current one. A
     * destination without this would never light up - or the wrong one would.
     */
    expect(items.filter((item) => item.href === "/admin").map((i) => i.tab)).toEqual([undefined]);
    expect(items.find((i) => i.href === "/admin/review")?.tab).toBe("creatives");
    expect(items.find((i) => i.href === "/admin/money")?.tab).toBe("payouts");
    expect(items.find((i) => i.href === "/admin/growth")?.tab).toBe("overview");
    expect(items.find((i) => i.href === "/admin/people")?.tab).toBe("users");
    expect(items.find((i) => i.href === "/admin/content")?.tab).toBe("writing");
  });
});

describe("money in and out of the amount box", () => {
  it("takes what people actually type", () => {
    expect(dollarsToPayoutMicros("12.34")).toBe("12340000");
    expect(dollarsToPayoutMicros("$12")).toBe("12000000");
    expect(dollarsToPayoutMicros("  7.5 ")).toBe("7500000");
  });

  it("refuses a fraction of a cent, which a bank cannot move", () => {
    expect(dollarsToPayoutMicros("12.345")).toBeNull();
  });

  it("refuses anything that is not an amount", () => {
    expect(dollarsToPayoutMicros("")).toBeNull();
    expect(dollarsToPayoutMicros("-5")).toBeNull();
    expect(dollarsToPayoutMicros("1e6")).toBeNull();
  });

  it("rounds the prefilled amount down, never up past the balance", () => {
    // 12.349999 dollars: offering 12.35 would be offering money that is not there.
    expect(microsToDollarsInput("12349999")).toBe("12.34");
    expect(microsToDollarsInput("0")).toBe("0.00");
  });

  it("names a country rather than showing a code to type back in", () => {
    expect(countryName("GB")).toBe("United Kingdom");
  });

  it("falls back to the code rather than throwing on one it cannot name", () => {
    // `Intl.DisplayNames` throws a RangeError on a structurally invalid code, and this
    // runs during static generation as well as in the browser - a throw there fails the
    // build for a value that only ever decides a label.
    expect(countryName("nope")).toBe("nope");
  });
});
