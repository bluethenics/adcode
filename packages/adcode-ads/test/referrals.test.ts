import { describe, expect, it } from "vite-plus/test";
import {
  inviteLink,
  microsOrZero,
  parseInviteInput,
  parseInviteText,
  readClaimReply,
  shareUrl,
} from "../src/referrals.ts";

describe("parseInviteText", () => {
  it("reads the invite line and an invite link, in any case", () => {
    expect(parseInviteText("ADCode invite: Ada-7x")).toBe("ada-7x");
    expect(parseInviteText("https://adcode.bluethenics.com/i/ada-7x?from=x")).toBe("ada-7x");
    expect(parseInviteText("www.adcode.bluethenics.com/i/ada-7x/")).toBe("ada-7x");
  });

  it("ignores a bare word, which on a clipboard is more likely a password than an invite", () => {
    expect(parseInviteText("hunter2abc")).toBeNull();
    expect(parseInviteText("")).toBeNull();
    expect(parseInviteText("x".repeat(301))).toBeNull();
  });

  it("refuses a link on another host", () => {
    expect(parseInviteText("https://evil.example/i/ada-7x")).toBeNull();
    expect(parseInviteText("https://adcode.bluethenics.com.evil.example/i/ada-7x")).toBeNull();
  });
});

describe("parseInviteInput", () => {
  it("accepts a bare code typed on purpose", () => {
    expect(parseInviteInput("  Ada-7x ")).toBe("ada-7x");
  });

  it("refuses text that cannot be a code", () => {
    expect(parseInviteInput("ab")).toBeNull();
    expect(parseInviteInput("has space")).toBeNull();
    expect(parseInviteInput("-leading")).toBeNull();
    expect(parseInviteInput("a".repeat(33))).toBeNull();
  });
});

describe("links", () => {
  it("builds the invite link, tagged with where it was shared from", () => {
    expect(inviteLink("ada-7x")).toBe("https://adcode.bluethenics.com/i/ada-7x");
    expect(inviteLink("ada-7x", "x")).toBe("https://adcode.bluethenics.com/i/ada-7x?from=x");
  });

  it("builds each share target from the link alone", () => {
    const link = inviteLink("ada-7x", "email");
    expect(shareUrl("x", link)).toMatch(/^https:\/\/x\.com\/intent\/post\?text=/);
    expect(shareUrl("threads", link)).toMatch(/^https:\/\/www\.threads\.com\/intent\/post\?text=/);
    expect(shareUrl("email", link)).toMatch(/^mailto:\?subject=.*&body=/);
    expect(decodeURIComponent(shareUrl("x", link))).toContain(link);
  });
});

describe("readClaimReply", () => {
  it("reads a success with and without a name", () => {
    expect(readClaimReply(200, { ok: true, inviterName: "Ada" })).toEqual({
      ok: true,
      inviterName: "Ada",
    });
    expect(readClaimReply(200, { ok: true })).toEqual({ ok: true, inviterName: null });
  });

  it("keeps the four reasons the server can give and maps the rest", () => {
    for (const error of ["unknown-code", "already-claimed", "too-late", "own-code"]) {
      expect(readClaimReply(409, { error })).toEqual({ ok: false, error });
    }
    expect(readClaimReply(409, { error: "something-new" })).toEqual({
      ok: false,
      error: "unavailable",
    });
    expect(readClaimReply(400, {})).toEqual({ ok: false, error: "invalid" });
    expect(readClaimReply(500, null)).toEqual({ ok: false, error: "unavailable" });
  });
});

describe("microsOrZero", () => {
  it("reads a string of micros and never throws", () => {
    expect(microsOrZero("1250000")).toBe(1_250_000n);
    expect(microsOrZero("1.5")).toBe(0n);
    expect(microsOrZero(undefined)).toBe(0n);
  });
});
