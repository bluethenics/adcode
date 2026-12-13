import { describe, expect, it } from "vite-plus/test";
import {
  INITIAL_DELETION,
  beforeYouGo,
  canDelete,
  confirmationMatches,
  deletionReducer,
  dollars,
  parseDeletionPreview,
  whatYouLose,
  type DeletionEvent,
  type DeletionState,
} from "../src/accountDeletion.ts";

const wire = (patch: Record<string, unknown> = {}) => ({
  account: {
    email: "ada@example.com",
    anonymous: false,
    provider: "google.com",
    reauthRequired: false,
  },
  earnings: { availableMicros: "4250000", pendingWithdrawalMicros: "0", underReview: false },
  credits: { walletMicros: "1500000", tokens: 0 },
  subscription: { plan: "pro", renews: true, periodEnd: Date.parse("2026-12-20T00:00:00Z") },
  advertiser: null,
  blockers: [],
  confirmation: "DELETE",
  ...patch,
});

const run = (events: DeletionEvent[], from: DeletionState = INITIAL_DELETION): DeletionState =>
  events.reduce(deletionReducer, from);

describe("the preview", () => {
  it("reads the server's answer and refuses anything else", () => {
    const preview = parseDeletionPreview(wire())!;
    expect(preview.earnings.availableMicros).toBe(4_250_000n);
    expect(preview.credits.walletMicros).toBe(1_500_000n);
    expect(preview.subscription).toMatchObject({ plan: "pro", renews: true });
    expect(parseDeletionPreview(null)).toBeNull();
    expect(parseDeletionPreview({ error: "bad-token" })).toBeNull();
  });

  it("says what is lost in money, and only what this account has", () => {
    const lines = whatYouLose(parseDeletionPreview(wire())!).map((line) => line.label);
    expect(lines).toEqual(["$4.25 of unpaid earnings", "$1.50 of AI credits", "Your Pro plan"]);
    const plan = whatYouLose(parseDeletionPreview(wire())!)[2]!;
    expect(plan.detail).toMatch(/not charged again.*20 December 2026/);
    expect(
      whatYouLose(
        parseDeletionPreview(
          wire({ earnings: { availableMicros: "0" }, credits: {}, subscription: null }),
        )!,
      ),
    ).toEqual([]);
  });

  it("offers to withdraw or convert first only when there are earnings to save", () => {
    expect(beforeYouGo(parseDeletionPreview(wire())!).map((one) => one.action)).toEqual([
      "withdraw",
      "convert",
    ]);
    expect(
      beforeYouGo(parseDeletionPreview(wire({ earnings: { availableMicros: "0" } }))!),
    ).toEqual([]);
  });

  it("rounds money down to the cent", () => {
    expect(dollars(4_259_999n)).toBe("$4.25");
    expect(dollars(1_234_567_890_000n)).toBe("$1,234,567.89");
  });
});

describe("the flow", () => {
  const loaded = (patch: Record<string, unknown> = {}): DeletionEvent => ({
    type: "loaded",
    preview: parseDeletionPreview(wire(patch))!,
  });

  it("needs the typed word before it will delete", () => {
    let state = run([loaded(), { type: "continue" }]);
    expect(state.step).toBe("confirm");
    expect(canDelete(state)).toBe(false);
    expect(deletionReducer(state, { type: "submit" }).step).toBe("confirm");
    state = run([{ type: "type", text: " delete " }], state);
    expect(canDelete(state)).toBe(true);
    expect(run([{ type: "submit" }], state).step).toBe("deleting");
  });

  it("stops at a blocker and never reaches the confirmation", () => {
    const state = run([
      loaded({ blockers: [{ code: "withdrawal-in-progress", message: "Wait for it." }] }),
      { type: "continue" },
    ]);
    expect(state.step).toBe("review");
  });

  it("asks for a fresh sign-in first when the preview says so, then deletes", () => {
    const state = run([
      loaded({ account: { reauthRequired: true } }),
      { type: "continue" },
      { type: "type", text: "DELETE" },
      { type: "submit" },
    ]);
    expect(state.step).toBe("reauth");
    expect(run([{ type: "reauthed" }], state).step).toBe("deleting");
  });

  it("goes back to signing in when the server says the sign-in got old", () => {
    const deleting = run([
      loaded(),
      { type: "continue" },
      { type: "type", text: "DELETE" },
      { type: "submit" },
    ]);
    const state = run(
      [
        {
          type: "answered",
          status: 403,
          body: { error: "reauth-required", message: "Sign in again." },
        },
      ],
      deleting,
    );
    expect(state.step).toBe("reauth");
    expect(state.message).toBe("Sign in again.");
  });

  it("finishes, or remembers a half-finished deletion so Try again completes it", () => {
    const deleting = run([
      loaded(),
      { type: "continue" },
      { type: "type", text: "DELETE" },
      { type: "submit" },
    ]);
    expect(
      run([{ type: "answered", status: 200, body: { deleted: true, signIn: "deleted" } }], deleting)
        .step,
    ).toBe("done");
    const partial = run(
      [
        {
          type: "answered",
          status: 502,
          body: { error: "sign-in-not-deleted", deleted: true, message: "Try again to finish." },
        },
      ],
      deleting,
    );
    expect(partial).toMatchObject({ step: "error", partial: true });
    expect(run([{ type: "submit" }], partial).step).toBe("deleting");
  });

  it("says nothing was deleted when a refusal came before any data went", () => {
    const deleting = run([
      loaded(),
      { type: "continue" },
      { type: "type", text: "DELETE" },
      { type: "submit" },
    ]);
    const state = run(
      [
        {
          type: "answered",
          status: 502,
          body: {
            error: "projects-not-cleared",
            message: "Your shared projects couldn't be cleared just now. Nothing else was deleted.",
          },
        },
      ],
      deleting,
    );
    expect(state).toMatchObject({ step: "error", partial: false });
    expect(run([{ type: "back" }], state).step).toBe("confirm");
    expect(run([{ type: "network-failed" }], deleting).message).toMatch(/Nothing was deleted/);
  });
});

describe("the confirmation word", () => {
  it("is DELETE, typed in any case", () => {
    expect(confirmationMatches("DELETE")).toBe(true);
    expect(confirmationMatches("delete")).toBe(true);
    expect(confirmationMatches("DELETE MY")).toBe(false);
  });
});
