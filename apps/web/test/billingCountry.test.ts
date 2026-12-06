import { describe, expect, it } from "vitest";
import { billingCountryCode } from "../src/lib/billingCountry";
import { MESSAGES } from "../src/lib/api";

describe("billing country in checkout forms", () => {
  it("sends the United Kingdom as GB, however it was typed", () => {
    for (const typed of ["UK", "uk", " Uk ", "GB", "gb"]) expect(billingCountryCode(typed)).toBe("GB");
    expect(billingCountryCode(" de ")).toBe("DE");
    expect(billingCountryCode("EL")).toBe("GR");
  });

  it("tells somebody whose country was refused which field to fix, not that the provider is down", () => {
    expect(MESSAGES["bad-country"]).toContain("GB (United Kingdom)");
    expect(MESSAGES["bad-country"]).not.toMatch(/respond/i);
  });
});
