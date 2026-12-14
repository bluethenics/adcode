// oxlint-disable effecttsgo/global-date -- Plain TypeScript package with no Effect runtime; formats a UTC calendar day for display.
/**
 * Deleting an ADCode account: what the desktop app, the web version and the website show, and
 * the small state machine the three screens share.
 *
 * The server is `services/api/src/accountDeletion.ts` (`GET /v1/account/deletion` for the
 * preview, `POST /v1/account/delete` to do it). It cannot import this package - the dependency
 * firewall keeps the API free of client code - so the confirmation word is repeated there and
 * `packages/help/test/accountDeletion.test.ts` keeps the two equal.
 */

/** What the person types. Plain capitals: the same on every keyboard layout. */
export const DELETE_CONFIRMATION = "DELETE";

export interface DeletionPreview {
  account: {
    email: string | null;
    anonymous: boolean;
    provider: string | null;
    reauthRequired: boolean;
  };
  earnings: { availableMicros: bigint; pendingWithdrawalMicros: bigint; underReview: boolean };
  credits: { walletMicros: bigint; tokens: number };
  subscription: { plan: string; renews: boolean; periodEnd: number } | null;
  advertiser: {
    name: string;
    unspentMicros: bigint;
    activeCampaigns: number;
    otherOwners: number;
  } | null;
  blockers: { code: string; message: string }[];
}

const object = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const micros = (value: unknown): bigint => {
  if (typeof value !== "string" || !/^-?\d{1,19}$/.test(value)) return 0n;
  return BigInt(value);
};
const text = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;
const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

/** The preview as the server sends it, or null when it is not one. Unknown fields are ignored. */
export function parseDeletionPreview(raw: unknown): DeletionPreview | null {
  const body = object(raw);
  const account = object(body?.["account"]);
  const earnings = object(body?.["earnings"]);
  if (body === null || account === null || earnings === null) return null;
  const credits = object(body["credits"]) ?? {};
  const subscription = object(body["subscription"]);
  const advertiser = object(body["advertiser"]);
  const blockers = Array.isArray(body["blockers"]) ? body["blockers"] : [];
  return {
    account: {
      email: text(account["email"]),
      anonymous: account["anonymous"] === true,
      provider: text(account["provider"]),
      reauthRequired: account["reauthRequired"] === true,
    },
    earnings: {
      availableMicros: micros(earnings["availableMicros"]),
      pendingWithdrawalMicros: micros(earnings["pendingWithdrawalMicros"]),
      underReview: earnings["underReview"] === true,
    },
    credits: { walletMicros: micros(credits["walletMicros"]), tokens: count(credits["tokens"]) },
    subscription:
      subscription === null
        ? null
        : {
            plan: text(subscription["plan"]) ?? "plan",
            renews: subscription["renews"] === true,
            periodEnd:
              typeof subscription["periodEnd"] === "number" ? subscription["periodEnd"] : 0,
          },
    advertiser:
      advertiser === null
        ? null
        : {
            name: text(advertiser["name"]) ?? "Your advertiser account",
            unspentMicros: micros(advertiser["unspentMicros"]),
            activeCampaigns: count(advertiser["activeCampaigns"]),
            otherOwners: count(advertiser["otherOwners"]),
          },
    blockers: blockers
      .map(object)
      .filter((one): one is Record<string, unknown> => one !== null)
      .map((one) => ({
        code: text(one["code"]) ?? "blocked",
        message: text(one["message"]) ?? "This account can't be deleted yet.",
      })),
  };
}

/** US dollars from micros, to the cent, rounded down: never promise more than is there. */
export function dollars(value: bigint): string {
  const cents = (value < 0n ? -value : value) / 10_000n;
  const whole = cents / 100n,
    rest = (cents % 100n).toString().padStart(2, "0");
  return `${value < 0n ? "-" : ""}$${whole.toLocaleString("en-US")}.${rest}`;
}

const PLAN_NAMES: Record<string, string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  pro: "Pro",
  max: "Max",
  unlimited: "Unlimited",
};
const day = (ms: number): string =>
  // oxlint-disable-next-line effecttsgo/global-date -- Formats a stored timestamp for display; this package is plain TypeScript, outside Effect.
  new Date(ms).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export interface DeletionLine {
  label: string;
  detail: string;
}

/** What this particular account would lose, in money. Empty when it has nothing at stake. */
export function whatYouLose(preview: DeletionPreview): DeletionLine[] {
  const lines: DeletionLine[] = [];
  if (preview.earnings.availableMicros > 0n) {
    lines.push({
      label: `${dollars(preview.earnings.availableMicros)} of unpaid earnings`,
      detail: preview.earnings.underReview
        ? "Under review now, and forfeited if you delete."
        : "Forfeited. Withdraw it or turn it into AI credits first.",
    });
  }
  if (preview.credits.walletMicros > 0n)
    lines.push({
      label: `${dollars(preview.credits.walletMicros)} of AI credits`,
      detail: "Forfeited, and not refunded.",
    });
  if (preview.credits.tokens > 0)
    lines.push({
      label: `${preview.credits.tokens.toLocaleString("en-US")} purchased AI tokens`,
      detail: "Forfeited, and not refunded.",
    });
  if (preview.subscription !== null) {
    const name = PLAN_NAMES[preview.subscription.plan] ?? preview.subscription.plan;
    lines.push({
      label: `Your ${name} plan`,
      detail: preview.subscription.renews
        ? `Stopped from renewing, so you are not charged again. The time already paid for${preview.subscription.periodEnd > 0 ? ` (to ${day(preview.subscription.periodEnd)})` : ""} is not refunded and can't be used once the account is gone.`
        : "Already set to end. The time left on it can't be used once the account is gone.",
    });
  }
  if (preview.advertiser !== null) {
    lines.push({
      label: `Advertiser account "${preview.advertiser.name}"`,
      detail:
        preview.advertiser.otherOwners > 0
          ? "Its other owners keep it; you are taken off it."
          : `Suspended, and its ${preview.advertiser.activeCampaigns === 1 ? "campaign ends" : "campaigns end"}.${preview.advertiser.unspentMicros > 0n ? ` The ${dollars(preview.advertiser.unspentMicros)} not yet spent is not refunded.` : ""}`,
    });
  }
  return lines;
}

/** Said to everyone, whatever the account holds. Kept in step with /privacy. */
export const DELETED_FOR_EVERYONE: readonly string[] = [
  "Your sign-in, email address, name and photo",
  "Your activity, usage and AI limits, email preferences and queued emails",
  "Bug reports you sent and the replies to them",
  "Your payout (bank) details",
  "Plugins and artifacts you published",
  'Shared projects only you are in. Projects with other members pass to the member who joined first; your messages there stay, shown as "Former member".',
];

export const KEPT_ANONYMOUSLY: readonly string[] = [
  "Payment, payout and earnings records, which bookkeeping law and refund disputes need. They keep an account number that no longer leads to anyone, and no name, email or bank details.",
];

/** What to do before deleting, so nothing owed is lost by accident. */
export function beforeYouGo(
  preview: DeletionPreview,
): { action: "withdraw" | "convert"; label: string; detail: string }[] {
  if (preview.earnings.availableMicros <= 0n || preview.earnings.underReview) return [];
  return [
    {
      action: "withdraw",
      label: "Withdraw earnings",
      detail: `Send ${dollars(preview.earnings.availableMicros)} to your bank first, then come back once it's paid.`,
    },
    {
      action: "convert",
      label: "Turn into AI credits",
      detail:
        "Spend them on paid models now. Credits are lost with the account too, so only do this if you'll use them first.",
    },
  ];
}

export function confirmationMatches(typed: string): boolean {
  return typed.trim().toUpperCase() === DELETE_CONFIRMATION;
}

/**
 * The flow's steps. `review` shows the preview; `confirm` the typed word; `reauth` a fresh
 * sign-in; `deleting` the request; `done` the end; `error` a refusal that can be retried.
 */
export type DeletionStep =
  | "loading"
  | "review"
  | "confirm"
  | "reauth"
  | "deleting"
  | "done"
  | "error";

export interface DeletionState {
  step: DeletionStep;
  preview: DeletionPreview | null;
  typed: string;
  message: string | null;
  /** The data is gone but the sign-in record is not: "Try again" finishes it. */
  partial: boolean;
}

export type DeletionEvent =
  | { type: "loaded"; preview: DeletionPreview }
  | { type: "load-failed"; message: string }
  | { type: "continue" }
  | { type: "type"; text: string }
  | { type: "submit" }
  | { type: "reauthed" }
  | { type: "answered"; status: number; body: unknown }
  | { type: "network-failed" }
  | { type: "back" };

export const INITIAL_DELETION: DeletionState = {
  step: "loading",
  preview: null,
  typed: "",
  message: null,
  partial: false,
};

/** True when the delete button may be pressed: confirmed, nothing in the way. */
export function canDelete(state: DeletionState): boolean {
  return (
    state.step === "confirm" &&
    state.preview !== null &&
    state.preview.blockers.length === 0 &&
    confirmationMatches(state.typed)
  );
}

export function deletionReducer(state: DeletionState, event: DeletionEvent): DeletionState {
  switch (event.type) {
    case "loaded":
      return { ...INITIAL_DELETION, step: "review", preview: event.preview };
    case "load-failed":
      return { ...state, step: "error", message: event.message };
    case "continue":
      if (state.step !== "review" || state.preview === null || state.preview.blockers.length > 0)
        return state;
      return { ...state, step: "confirm", message: null };
    case "type":
      return state.step === "confirm" ? { ...state, typed: event.text } : state;
    case "submit":
      if (state.partial) return { ...state, step: "deleting", message: null };
      if (!canDelete(state)) return state;
      // Ask for the fresh sign-in before sending anything the server would only refuse.
      return {
        ...state,
        step: state.preview!.account.reauthRequired ? "reauth" : "deleting",
        message: null,
      };
    case "reauthed":
      return state.step === "reauth"
        ? {
            ...state,
            step: "deleting",
            preview:
              state.preview === null
                ? null
                : {
                    ...state.preview,
                    account: { ...state.preview.account, reauthRequired: false },
                  },
          }
        : state;
    case "answered":
      return answer(state, event.status, event.body);
    case "network-failed":
      return {
        ...state,
        step: "error",
        message: "Couldn't reach ADCode. Nothing was deleted. Check your connection and try again.",
      };
    case "back":
      if (state.step === "confirm" || state.step === "reauth")
        return { ...state, step: "review", typed: "", message: null };
      if (state.step === "error")
        return {
          ...state,
          step: state.partial ? "error" : state.preview === null ? "loading" : "confirm",
          message: state.partial ? state.message : null,
        };
      return state;
  }
}

function answer(state: DeletionState, status: number, raw: unknown): DeletionState {
  const body = object(raw) ?? {};
  const message = text(body["message"]);
  if (status >= 200 && status < 300 && body["deleted"] === true)
    return { ...state, step: "done", message: null, partial: false };
  if (body["error"] === "reauth-required") {
    return {
      ...state,
      step: "reauth",
      message: message ?? "Sign in again to confirm it's you.",
      preview:
        state.preview === null
          ? null
          : { ...state.preview, account: { ...state.preview.account, reauthRequired: true } },
    };
  }
  if (body["deleted"] === true)
    return {
      ...state,
      step: "error",
      partial: true,
      message:
        message ??
        "Your data is deleted, but the sign-in record wasn't removed yet. Try again to finish.",
    };
  if (status === 410) return { ...state, step: "done", partial: false, message: null };
  return {
    ...state,
    step: "error",
    message:
      message ?? "Your account couldn't be deleted just now. Nothing was deleted. Try again.",
  };
}

export const ACCOUNT_DELETION_COPY = {
  title: "Delete your ADCode account",
  intro: "This can't be undone. Here is exactly what goes and what you would lose.",
  loseHeading: "You would lose",
  nothingToLose: "Nothing with money on it: no earnings, credits, plan or advertiser balance.",
  deletedHeading: "Deleted",
  keptHeading: "Kept, with nothing that names you",
  beforeHeading: "Before you go",
  continue: "Continue",
  cancel: "Keep my account",
  confirmLabel: `Type ${DELETE_CONFIRMATION} to confirm`,
  confirmButton: "Delete my account",
  reauthTitle: "Confirm it's you",
  reauthBody:
    "Sign in again with the same account. Deleting has to happen within five minutes of signing in.",
  deleting: "Deleting your account…",
  doneTitle: "Your account is deleted",
  doneBody: "You've been signed out. Thanks for trying ADCode.",
  clearLocalTitle: "This computer",
  clearLocalBody:
    "ADCode still keeps settings, chat history and caches on this computer. Your project folders are yours and are never touched.",
  clearLocal: "Clear ADCode's data on this computer",
  keepLocal: "Keep it",
  retry: "Try again",
  support: "adcode.support@gmail.com",
} as const;
