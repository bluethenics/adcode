import { parseInviteInput } from "@adcode/ads/referrals";
import type { InviteClaimError, ReferralView, ShareTarget } from "@adcode/ads/referrals";
import { T, Var, useGT } from "gt-react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Switch } from "~/components/ui/switch";
import { SettingsRow } from "../components/settings/settingsLayout";
import { adcode } from "./client";

/**
 * Invite and earn: your link, who has used it, and a box for the code of whoever invited you.
 *
 * People come before money here on purpose. At today's volume an invite earns fractions of a
 * cent, so the lines lead with who joined, and an amount is shown exactly as the runtime
 * formatted it, never rounded to a zero.
 */
export function InviteRows() {
  const gt = useGT();
  const shareTargets: readonly { readonly target: ShareTarget; readonly label: string }[] = [
    { target: "x", label: gt`X` },
    { target: "threads", label: gt`Threads` },
    { target: "email", label: gt`Email` },
  ];
  const [view, setView] = useState<ReferralView | null | "unavailable">(null);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Asks the main process for this account's invite view once on mount; the view lives there, not in an atom.
  useEffect(() => {
    let live = true;
    void adcode.referrals().then((next) => {
      if (live) setView(next ?? "unavailable");
    });
    return () => {
      live = false;
    };
  }, []);

  if (view === null) {
    return <Skeleton className="m-3 h-16 sm:m-4" />;
  }
  if (view === "unavailable") {
    return (
      <SettingsRow
        title={<T>Invite and earn</T>}
        description={<T>Invites could not be loaded. Check your connection and try again later.</T>}
      />
    );
  }

  const refusal = (error: InviteClaimError): string => {
    switch (error) {
      case "unknown-code":
        return gt`That code isn't one we know. Check it and try again.`;
      case "own-code":
        return gt`That's your own code - send it to someone else.`;
      case "too-late":
        return gt`Codes can only be added in an account's first 14 days.`;
      case "already-claimed":
        return gt`This account already has an invite.`;
      case "invalid":
        return gt`Paste the code or the whole invite link.`;
      case "offline":
        return gt`Couldn't reach ADCode. Check your connection and try again.`;
      case "unavailable":
        return gt`Invites aren't available right now. Try again later.`;
    }
  };

  const { people, advertisers, rates } = view;
  const span = rates.windowDays === 365 ? gt`a year` : gt`${rates.windowDays} days`;
  const nobody = people.claimed === 0 && advertisers === 0;

  return (
    <>
      <SettingsRow
        title={<T>Your invite link</T>}
        description={
          <T>
            Send it to someone. You get <Var>{rates.userPercent}</Var>% of what ADCode earns from
            the ads they see, for <Var>{span}</Var>. It comes out of ADCode's half; they keep all of
            theirs.
          </T>
        }
        control={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(view.link).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                });
              }}
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? <T>Copied</T> : <T>Copy link</T>}
            </Button>
            {shareTargets.map(({ target, label }) => (
              <Button
                key={target}
                variant="ghost-muted"
                onClick={() => void adcode.shareInvite(target)}
              >
                {label}
              </Button>
            ))}
          </div>
        }
      />
      <SettingsRow
        title={<T>Who has joined</T>}
        description={
          nobody ? (
            <T>Nobody has used your link yet.</T>
          ) : (
            <>
              {people.claimed > 0
                ? gt`${people.claimed} joined with your link, ${people.seen} using ADCode now.`
                : null}{" "}
              {advertisers > 0 ? gt`${advertisers} advertiser(s) joined with your link.` : null}
              {view.earnedMicros === "0"
                ? null
                : ` ${gt`${view.earnedLabel} earned from invites`}${
                    view.last30Micros === "0" ? "" : gt`, ${view.last30Label} in the last 30 days`
                  }.`}
            </>
          )
        }
      />
      <SettingsRow
        title={<T>Show my first name</T>}
        description={
          <T>
            Your invite page says: “<Var>{view.inviterPreview}</Var>”. Turn this off to stay
            anonymous.
          </T>
        }
        control={
          <Switch
            checked={view.showName}
            onCheckedChange={(show) => {
              void adcode.setShowName(show).then((next) => {
                if (next !== null) setView(next);
              });
            }}
            aria-label={gt`Show my first name on my invite page`}
          />
        }
      />
      {view.claimed ? (
        <SettingsRow
          title={<T>You joined with an invite</T>}
          description={
            view.invitedBy === null ? (
              <T>Thanks for coming in through a friend.</T>
            ) : (
              <T>
                Invited by <Var>{view.invitedBy}</Var>.
              </T>
            )
          }
        />
      ) : view.canClaim ? (
        <SettingsRow
          title={<T>Were you invited?</T>}
          description={
            claimMessage ??
            gt`Paste the code or link you were sent. It works in an account's first 14 days.`
          }
          control={
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (parseInviteInput(code) === null) {
                  setClaimMessage(refusal("invalid"));
                  return;
                }
                setClaiming(true);
                void adcode.claimInvite(code).then((result) => {
                  setClaiming(false);
                  if (result === null) return setClaimMessage(refusal("offline"));
                  if (!result.ok) return setClaimMessage(refusal(result.error));
                  setClaimMessage(
                    result.inviterName === null
                      ? gt`Invite linked - you're connected.`
                      : gt`Invited by ${result.inviterName} - you're connected.`,
                  );
                  void adcode.referrals().then((next) => next !== null && setView(next));
                });
              }}
            >
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder={gt`Invite code or link`}
                aria-label={gt`Invite code or link`}
                className="w-48"
              />
              <Button type="submit" disabled={claiming || code.trim().length === 0}>
                <T>Add</T>
              </Button>
            </form>
          }
        />
      ) : null}
    </>
  );
}
