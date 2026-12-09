/**
 * Invites: what a code and an invite link look like, and what the account's invite view holds.
 *
 * Pure rules, no Electron and no network, so every promise here is held by a test. The service
 * has its own copy of the code rules and checks whatever arrives again; this side only decides
 * what is worth sending.
 *
 * The box someone types into is a deliberate act, so a bare code is fine there as well as the
 * invite line or a full link. This port does not read the clipboard for an invite on its own:
 * Studio asks the person to paste.
 */

export const INVITE_ORIGIN = "https://adcode.bluethenics.com";
export const INVITE_PREFIX = "ADCode invite: ";

const CODE = /^[a-z0-9][a-z0-9-]{2,31}$/;
const LINE = /^adcode invite:\s*([a-z0-9-]+)$/i;
const LINK = /^(?:https?:\/\/)?(?:www\.)?adcode\.bluethenics\.com\/i\/([a-z0-9-]+)\/?(?:[?#].*)?$/i;
const BARE = /^[a-z0-9-]+$/i;

const valid = (found: string | undefined): string | null => {
  const code = found?.toLowerCase();
  return code !== undefined && CODE.test(code) ? code : null;
};

/** The code in an invite line or link and nothing else, or null. */
export function parseInviteText(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length > 300) return null;
  return valid(LINE.exec(trimmed)?.[1] ?? LINK.exec(trimmed)?.[1]);
}

/** The code in something a person typed into the invite box: the line, a link, or the bare code. */
export function parseInviteInput(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length > 300) return null;
  return parseInviteText(trimmed) ?? (BARE.test(trimmed) ? valid(trimmed) : null);
}

/** `https://adcode.bluethenics.com/i/<code>`, with `?from=` naming where it was shared from. */
export function inviteLink(code: string, from?: string): string {
  return `${INVITE_ORIGIN}/i/${code}${from === undefined ? "" : `?from=${encodeURIComponent(from)}`}`;
}

export type ShareTarget = "x" | "threads" | "email";

/** The line that goes with a shared link. */
export const SHARE_TEXT = "I code in ADCode - the AI is free and the ads pay me. Here's my invite:";

/** Where each share button goes. Built in main from the account's own code, never from the renderer. */
export function shareUrl(target: ShareTarget, link: string): string {
  const text = encodeURIComponent(`${SHARE_TEXT} ${link}`);
  if (target === "x") return `https://x.com/intent/post?text=${text}`;
  if (target === "threads") return `https://www.threads.com/intent/post?text=${text}`;
  return `mailto:?subject=${encodeURIComponent("Try ADCode with me")}&body=${encodeURIComponent(`${SHARE_TEXT}\n\n${link}`)}`;
}

/** The account's invite view as the service answers it, with money formatted for display. */
export interface ReferralView {
  readonly code: string;
  readonly link: string;
  readonly showName: boolean;
  /** Exactly what this account's invite page says at the top. */
  readonly inviterPreview: string;
  /** Whether this account came in through an invite. */
  readonly claimed: boolean;
  /** The first name of whoever invited it, when they let it show. */
  readonly invitedBy: string | null;
  readonly canClaim: boolean;
  readonly claimEndsAt: number;
  readonly people: { readonly claimed: number; readonly seen: number; readonly cameBack: number };
  readonly advertisers: number;
  readonly earnedMicros: string;
  readonly last30Micros: string;
  readonly earnedLabel: string;
  readonly last30Label: string;
  readonly rates: {
    readonly userPercent: number;
    readonly advertiserPercent: number;
    readonly windowDays: number;
  };
}

/**
 * Why a claim did not go through. The first four are the server's; `invalid` is text that is
 * not a code, `offline` is no answer, `unavailable` is a service without invites yet.
 */
export type InviteClaimError =
  | "unknown-code"
  | "already-claimed"
  | "too-late"
  | "own-code"
  | "invalid"
  | "offline"
  | "unavailable";

export type InviteClaimResult =
  | { readonly ok: true; readonly inviterName: string | null }
  | { readonly ok: false; readonly error: InviteClaimError };

const SERVER_ERRORS: ReadonlySet<string> = new Set([
  "unknown-code",
  "already-claimed",
  "too-late",
  "own-code",
]);

/** The claim endpoint's reply, read the way the editor reads it. */
export function readClaimReply(status: number, json: unknown): InviteClaimResult {
  const body = (json ?? {}) as Record<string, unknown>;
  if (status === 200 && body["ok"] === true) {
    return {
      ok: true,
      inviterName: typeof body["inviterName"] === "string" ? body["inviterName"] : null,
    };
  }
  const error = body["error"];
  if (status === 409 && typeof error === "string" && SERVER_ERRORS.has(error)) {
    return { ok: false, error: error as InviteClaimError };
  }
  return { ok: false, error: status === 400 ? "invalid" : "unavailable" };
}

/** The view as the service sent it, minus the labels main adds. */
export type ServerReferralView = Omit<ReferralView, "earnedLabel" | "last30Label">;

/** A money amount as a string of micros; anything else counts as zero rather than throwing. */
export function microsOrZero(raw: unknown): bigint {
  try {
    return BigInt(typeof raw === "string" ? raw : "0");
  } catch {
    return 0n;
  }
}
