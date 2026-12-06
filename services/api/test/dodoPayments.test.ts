import { afterEach, describe, expect, it, vi } from "vitest";
import { createDodoProvider, expectedPlanPrice } from "../adapters/dodoPayments.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env["DODO_API_KEY"];
  delete process.env["DODO_PRODUCT_ID"];
  delete process.env["DODO_PLAN_WEEKLY_ID"];
  delete process.env["DODO_PLAN_MONTHLY_ID"];
  delete process.env["DODO_PLAN_PRO_ID"];
});

describe("Dodo Checkout Sessions adapter", () => {
  it("reads the provider subscription for payment recovery and retries unavailable reads", async () => {
    process.env["DODO_API_KEY"] = "test_replacement_key";
    const subscription = { subscription_id: "sub_paid", next_billing_date: "2026-11-05T07:50:17Z" };
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json(subscription));
    vi.stubGlobal("fetch", fetchMock);
    expect(await createDodoProvider().getSubscription!("sub_paid")).toEqual(subscription);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://test.dodopayments.com/subscriptions/sub_paid");
    expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe("manual");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(await createDodoProvider().getSubscription!("sub_paid")).toBeNull();
  });
  it("posts a dynamic-price cart to /checkouts and maps the hosted checkout URL", async () => {
    process.env["DODO_API_KEY"] = "test_replacement_key";
    process.env["DODO_PRODUCT_ID"] = "pdt_credits";
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ session_id: "chk_1", checkout_url: "https://checkout.dodo/1" }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createDodoProvider().createCheckout({
      orderId: "ord-1",
      advertiserId: "adv-1",
      advertiserName: "Acme",
      advertiserEmail: "billing@acme.test",
      billingCountry: "US",
      amountMicros: 50_000_000n,
      returnUrl: "https://adcode.dev/portal/billing?checkout=success",
      cancelUrl: "https://adcode.dev/portal/billing?checkout=cancelled",
    });

    expect(result).toEqual({ sessionId: "chk_1", checkoutUrl: "https://checkout.dodo/1" });
    const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
    const [url, init] = calls[0] ?? ["", {}];
    expect(url).toBe("https://test.dodopayments.com/checkouts");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      product_cart: [{ product_id: "pdt_credits", quantity: 1, amount: 5000 }],
      billing_address: { country: "US" },
      metadata: { orderId: "ord-1" },
    });
  });

  it("logs why a checkout was refused, without the customer's details", async () => {
    process.env["DODO_API_KEY"] = "test_replacement_key";
    process.env["DODO_PRODUCT_ID"] = "pdt_credits";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "INVALID_REQUEST_BODY", message: "billing@acme.test: bad country" }, { status: 422 })));
    const request = {
      orderId: "ord-1", advertiserId: "adv-1", advertiserName: "Acme", advertiserEmail: "billing@acme.test", billingCountry: "GB",
      amountMicros: 50_000_000n, returnUrl: "https://adcode.dev/r", cancelUrl: "https://adcode.dev/c",
    };
    try {
      expect(await createDodoProvider().createCheckout(request)).toBeNull();
      expect(warn).toHaveBeenCalledWith("Dodo checkout refused", { product: "advertiser", status: 422, code: "INVALID_REQUEST_BODY", country: "GB" });
      expect(JSON.stringify(warn.mock.calls)).not.toContain("acme.test");

      vi.stubGlobal("fetch", vi.fn(async () => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); }));
      expect(await createDodoProvider().createCheckout(request)).toBeNull();
      expect(warn).toHaveBeenLastCalledWith("Dodo checkout unavailable", { product: "advertiser", reason: "timeout" });
    } finally {
      warn.mockRestore();
    }
  });
});


describe("Dodo token packs", () => {
  it("charges a token pack in USD so its fulfilment amount can match", async () => {
    vi.stubEnv("DODO_API_KEY", "test-key"); vi.stubEnv("DODO_AI_PRODUCT_ID", "pdt_tokens"); vi.stubEnv("DODO_PRODUCT_ID", "pdt_credits");
    const mock = vi.fn(async () => Response.json({ session_id: "chk", checkout_url: "https://checkout.dodo/t" }));
    vi.stubGlobal("fetch", mock);
    await createDodoProvider().createCheckout({ orderId: "ait_1", advertiserId: "u", advertiserName: "U", advertiserEmail: "u@example.test", billingCountry: "BR", amountMicros: 10_000_000n, returnUrl: "https://a.test/r", cancelUrl: "https://a.test/c", product: "ai-tokens" });
    const body = JSON.parse(String((mock.mock.calls as unknown as Array<[string, RequestInit]>)[0]![1].body));
    expect(body).toMatchObject({ billing_currency: "USD", feature_flags: { allow_currency_selection: false } });
  });

  it.each([[undefined, "ord-1"], ["ai-wallet", "aiw_1"]] as const)("charges a %s top-up in USD, the only currency its webhook credits", async (product, orderId) => {
    vi.stubEnv("DODO_API_KEY", "test-key"); vi.stubEnv("DODO_PRODUCT_ID", "pdt_credits"); vi.stubEnv("DODO_WALLET_PRODUCT_ID", "pdt_wallet");
    const mock = vi.fn(async () => Response.json({ session_id: "chk", checkout_url: "https://checkout.dodo/t" }));
    vi.stubGlobal("fetch", mock);
    await createDodoProvider().createCheckout({ orderId, advertiserId: "a", advertiserName: "A", advertiserEmail: "a@example.test", billingCountry: "DE", amountMicros: 25_000_000n, returnUrl: "https://a.test/r", cancelUrl: "https://a.test/c", ...(product ? { product } : {}) });
    const body = JSON.parse(String((mock.mock.calls as unknown as Array<[string, RequestInit]>)[0]![1].body));
    expect(body).toMatchObject({ billing_currency: "USD", feature_flags: { allow_currency_selection: false } });
    if (product === "ai-wallet") expect(body.feature_flags.allow_discount_code).toBe(false);
  });
});

describe("Dodo subscriptions adapter", () => {
  it.each([["max", 14900], ["unlimited", 29900]] as const)("checks %s price and uses its dedicated product", async (id, price) => {
    vi.stubEnv("DODO_API_KEY", "test-key"); vi.stubEnv(`DODO_PLAN_${id.toUpperCase()}_ID`, `pdt_${id}`);
    const mock = vi.fn(async (url: unknown) => String(url).includes("/products/") ? Response.json({ price: { type: "recurring_price", currency: "USD", price, payment_frequency_count: 1, payment_frequency_interval: "month" } }) : Response.json({ session_id: "session", checkout_url: "https://checkout.dodo/plan" }));
    vi.stubGlobal("fetch", mock);
    expect(await createDodoProvider().canCreateCheckout!(`plan-${id}`)).toBe(true);
  });
  it("refuses an old Pro price or wrong billing interval before opening checkout", async () => {
    process.env["DODO_API_KEY"] = "test_key";
    process.env["DODO_PLAN_PRO_ID"] = "pdt_pro";
    for (const price of [2900, 3900]) {
      const mock = vi.fn(async () => Response.json({ price: { type: "recurring_price", currency: "USD", price, payment_frequency_count: 1, payment_frequency_interval: price === 3900 ? "week" : "month" } }));
      vi.stubGlobal("fetch", mock);
      expect(await createDodoProvider().createCheckout({ product: "plan-pro", orderId: "aip_1", advertiserId: "user", advertiserName: "User", advertiserEmail: "user@test.dev", billingCountry: "US", amountMicros: 29_000_000n, returnUrl: "https://adcode.test/ai-tokens", cancelUrl: "https://adcode.test/ai-tokens" })).toBeNull();
      expect(mock).toHaveBeenCalledTimes(1);
    }
  });
  it("uses the configured subscription product without a dynamic price and preserves identity", async () => {
    process.env["DODO_API_KEY"] = "test_replacement_key";
    process.env["DODO_PLAN_PRO_ID"] = "pdt_pro";
    const mock = vi.fn(async (url: unknown) => String(url).includes("/products/") ? Response.json({ price: { type: "recurring_price", currency: "USD", price: 3900, payment_frequency_count: 1, payment_frequency_interval: "Month" } }) : Response.json({ session_id: "chk_plan", checkout_url: "https://checkout.dodo/plan" }));
    vi.stubGlobal("fetch", mock);
    expect(await createDodoProvider().createCheckout({ product: "plan-pro", orderId: "aip_1", advertiserId: "user", advertiserName: "User", advertiserEmail: "user@test.dev", billingCountry: "US", amountMicros: 29_000_000n, returnUrl: "https://adcode.test/ai-tokens", cancelUrl: "https://adcode.test/ai-tokens", metadata: { uid: "user", plan: "pro", orderId: "untrusted-override" } })).toMatchObject({ sessionId: "chk_plan" });
    const init = (mock.mock.calls as unknown as [string, RequestInit][])[1]![1];
    expect((mock.mock.calls as unknown as [string, RequestInit][])[0]![1].redirect).toBe("manual");
    const body = JSON.parse(String(init.body));
    expect(body.product_cart).toEqual([{ product_id: "pdt_pro", quantity: 1 }]);
    expect(body.metadata).toEqual({ uid: "user", plan: "pro", orderId: "aip_1" });
  });

  it("checks a yearly plan on its own product at ten months' price, billed every year", async () => {
    vi.stubEnv("DODO_API_KEY", "test-key"); vi.stubEnv("DODO_PLAN_PRO_YEAR_ID", "pdt_pro_year");
    expect(expectedPlanPrice("plan-pro-year")).toEqual({ priceCents: 39000, interval: "year" });
    expect(expectedPlanPrice("plan-pro")).toEqual({ priceCents: 3900, interval: "month" });
    expect(expectedPlanPrice("plan-weekly-year")).toBeNull();
    for (const [price, interval, ok] of [[39000, "Year", true], [3900, "Year", false], [39000, "Month", false]] as const) {
      const mock = vi.fn(async (url: unknown) => { expect(String(url)).toContain("/products/pdt_pro_year"); return Response.json({ price: { type: "recurring_price", currency: "USD", price, payment_frequency_count: 1, payment_frequency_interval: interval } }); });
      vi.stubGlobal("fetch", mock);
      expect(await createDodoProvider().canCreateCheckout!("plan-pro-year")).toBe(ok);
    }
  });
  it("answers not configured for a yearly plan until its product id is set", async () => {
    vi.stubEnv("DODO_API_KEY", "test-key"); vi.stubEnv("DODO_PLAN_MAX_YEAR_ID", "");
    expect(await createDodoProvider().canCreateCheckout!("plan-max-year")).toBe(false);
  });

  it("does not fall back to advertiser products when a plan product is missing", async () => {
    process.env["DODO_API_KEY"] = "test_replacement_key";
    process.env["DODO_PRODUCT_ID"] = "pdt_advertiser";
    expect(await createDodoProvider().canCreateCheckout!("plan-weekly")).toBe(false);
    const mock = vi.fn(); vi.stubGlobal("fetch", mock);
    expect(await createDodoProvider().createCheckout({ product: "plan-weekly", orderId: "aip_1", advertiserId: "user", advertiserName: "User", advertiserEmail: "user@test.dev", billingCountry: "US", amountMicros: 3_000_000n, returnUrl: "https://adcode.test/ai-tokens", cancelUrl: "https://adcode.test/ai-tokens" })).toBeNull();
    expect(mock).not.toHaveBeenCalled();
  });

  it("opens a short-lived portal session with an encoded customer and return URL", async () => {
    process.env["DODO_API_KEY"] = "test_replacement_key";
    const mock = vi.fn(async () => new Response(JSON.stringify({ link: "https://customer.dodo/portal" })));
    vi.stubGlobal("fetch", mock);
    const returnUrl = "https://adcode.test/ai-tokens?from=portal";
    expect(await createDodoProvider().customerPortal!("cus_1/path", returnUrl)).toBe("https://customer.dodo/portal");
    expect(mock).toHaveBeenCalledWith(`https://test.dodopayments.com/customers/cus_1%2Fpath/customer-portal/session?return_url=${encodeURIComponent(returnUrl)}`, expect.objectContaining({ method: "POST" }));
  });
});
