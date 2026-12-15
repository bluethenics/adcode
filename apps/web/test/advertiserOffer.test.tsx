import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdvertisersPage from "../src/app/advertisers/page";
import { MatchOffer, offerHeadline } from "../src/components/advertisers/MatchOffer";
import { bonusViews, liveOffer, offerDollars, offerTerms, parseAdvertiserOffer } from "../src/lib/advertiserOffer";
import { readApi } from "../src/lib/apiRead";

vi.mock("../src/lib/apiRead", () => ({ readApi: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const ON = { live: true, minimumMicros: "50000000", bonusMicros: "50000000", endsAt: null };
const STATS = { impressions: 20_116, clicks: 84_093, activeCampaigns: 3, developers: 11_391, developersThisWeek: 7_027, asOf: 1_793_710_707_801 };
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

/** The API as the page reads it: the network figures, and the offer in the state given. */
function api(offer: unknown) {
  vi.mocked(readApi).mockImplementation(async (path) => (path === "/v1/advertiser-offer" ? Response.json(offer) : Response.json(STATS)));
}

describe("the first-deposit match, as the site reads it", () => {
  it("is shown only while the API says it is live and has not ended", () => {
    expect(liveOffer(parseAdvertiserOffer(ON))).toEqual(ON);
    expect(liveOffer(parseAdvertiserOffer({ ...ON, live: false }))).toBeNull();
    expect(liveOffer(parseAdvertiserOffer({ ...ON, endsAt: Date.now() - 1 }))).toBeNull();
    expect(liveOffer(parseAdvertiserOffer({ ...ON, bonusMicros: "0" }))).toBeNull();
    expect(parseAdvertiserOffer({ ...ON, bonusMicros: 50 })).toBeNull();
    expect(parseAdvertiserOffer(null)).toBeNull();
  });

  it("states the amounts in plain dollars, and what the bonus buys at the floor", () => {
    expect(offerDollars("50000000")).toBe("$50");
    expect(offerDollars("12500000")).toBe("$12.50");
    expect(offerHeadline(ON)).toBe("Add $50, get $50 more");
    expect(offerHeadline({ ...ON, minimumMicros: "100000000" })).toBe("Deposit $100 or more, get $50 more");
    expect(bonusViews(ON)).toBe(25_000);
    expect(offerTerms(ON)).toContain("taken back if the deposit is refunded");
  });

  it("renders nothing at all while it is off", () => {
    expect(renderToStaticMarkup(<MatchOffer />)).toBe("");
    expect(renderToStaticMarkup(<MatchOffer variant="panel" />)).toBe("");
  });

  it("puts the offer and its terms in the first paint when the page read it live", () => {
    const html = text(renderToStaticMarkup(<MatchOffer initial={ON} variant="panel" />));
    expect(html).toContain("First deposit matched");
    expect(html).toContain("Add $50, get $50 more in ad credit");
    expect(html).toContain("25,000 more verified views");
    expect(html).toContain("never refunded or paid out");
  });
});

describe("the advertiser page with the offer", () => {
  it("says nothing about a match, and answers no question about one, while it is off", async () => {
    api({ ...ON, live: false });
    const html = text(renderToStaticMarkup(await AdvertisersPage()));
    expect(readApi).toHaveBeenCalledWith("/v1/advertiser-offer", 60);
    expect(html).not.toContain("First deposit matched");
    expect(html).not.toContain("first-deposit match work");
  });

  it("leads with the match, prices it, and answers how it works, while it is live", async () => {
    api(ON);
    const html = text(renderToStaticMarkup(await AdvertisersPage()));
    expect(html).toContain("First deposit matched. Add $50, get $50 more in ad credit.");
    expect(html).toContain("25,000 more verified views at the standard rate");
    expect(html).toContain("How does the first-deposit match work?");
    // The network figures still arrive beside it.
    expect(html).toContain("Reach 11,391 developers while they build.");
  });
});
