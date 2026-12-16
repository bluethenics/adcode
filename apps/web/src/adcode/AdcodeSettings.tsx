import { ACCOUNT_BANNED_COPY, appealMailto } from "@adcode/ads/accountBan";
import type { AdcodeAdSettings, AdcodeFrequency } from "@adcode/ads/bridge";
import { T, useGT } from "gt-react";
import { CoinsIcon, LogOutIcon, MailIcon, RefreshCwIcon, UserRoundIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { cn } from "~/lib/utils";
import {
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "../components/settings/settingsLayout";
import { adcode } from "./client";
import { ConvertCreditsDialog } from "./ConvertCreditsDialog";
import { DeleteAccountDialog } from "./DeleteAccountDialog";
import { InviteRows } from "./InviteRows";
import { ModelsSection } from "./ModelsSection";
import { openCommunity, openReportDialog, useAdcodeStore } from "./store";

const FREQUENCY_ORDER: readonly AdcodeFrequency[] = ["off", "light", "standard", "max"];

/** Shown when the API has refused this account as banned; the same words as everywhere else. */
function BanNotice() {
  const ban = useAdcodeStore((state) => state.ban);
  const [checking, setChecking] = useState(false);
  if (!ban.banned) return null;
  return (
    <div
      role="alert"
      className="grid gap-2 border-b border-destructive/30 bg-destructive/8 px-3 py-3.5 sm:px-4"
    >
      <p className="text-sm font-medium text-destructive-foreground">{ACCOUNT_BANNED_COPY.title}</p>
      <p className="text-xs text-muted-foreground">{ACCOUNT_BANNED_COPY.message}</p>
      <p className="text-xs text-muted-foreground">{ACCOUNT_BANNED_COPY.kept}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={checking}
          onClick={() => {
            setChecking(true);
            void adcode.ban(true).finally(() => setChecking(false));
          }}
        >
          {checking ? <Spinner className="size-3.5" /> : null}
          {ACCOUNT_BANNED_COPY.checkAgain}
        </Button>
        <Button variant="outline" size="sm" render={<a href={appealMailto(ban.uid)} />}>
          {ACCOUNT_BANNED_COPY.emailSupport}
        </Button>
      </div>
    </div>
  );
}

function AccountSection() {
  const gt = useGT();
  const account = useAdcodeStore((state) => state.account);
  const available = useAdcodeStore((state) => state.available);
  const deviceCode = useAdcodeStore((state) => state.deviceCode);
  const [busy, setBusy] = useState<null | "google" | "github" | "email" | "out" | "instead">(null);
  const [message, setMessage] = useState<string | null>(null);
  const [decision, setDecision] = useState<{ message: string; unclaimed: string } | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const run = async (kind: NonNullable<typeof busy>, task: () => Promise<unknown>) => {
    setBusy(kind);
    setMessage(null);
    setDecision(null);
    const outcome = (await task()) as {
      ok?: boolean;
      message?: string;
      decide?: string;
      unclaimed?: string;
    } | null;
    setBusy(null);
    if (outcome === null) return setMessage(gt`ADCode isn't reachable right now.`);
    if (outcome.ok === false && outcome.decide === "sign-in-instead") {
      return setDecision({ message: outcome.message ?? "", unclaimed: outcome.unclaimed ?? "" });
    }
    if (outcome.ok === false) setMessage(outcome.message ?? gt`That didn't work.`);
    if (outcome.ok === true) setEmailOpen(false);
  };

  if (account === null && available) {
    return (
      <div className="flex items-center gap-3 px-3 py-3.5 sm:px-4" aria-busy>
        <Skeleton className="size-10" />
        <div className="grid flex-1 gap-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-3 w-56" />
        </div>
      </div>
    );
  }

  if (account === null || account.state === "unavailable") {
    return (
      <SettingsRow
        title={<T>Account</T>}
        description={<T>Sign-in is only available in the ADCode desktop app.</T>}
      />
    );
  }

  const linked = account.state === "linked";

  return (
    <div className="grid gap-0">
      <BanNotice />
      <div className="flex items-center gap-3 px-3 py-3.5 sm:px-4">
        <span
          aria-hidden
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-full border border-border text-sm font-medium",
            linked ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
          )}
        >
          {linked ? (
            (account.displayName ?? account.email ?? "?").slice(0, 1).toUpperCase()
          ) : (
            <UserRoundIcon className="size-4.5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">
            {linked ? (account.displayName ?? account.email ?? gt`Signed in`) : gt`This device`}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {linked
              ? (account.email ?? "")
              : gt`Earning anonymously. Sign in to keep your earnings and use them anywhere.`}
          </p>
        </div>
        {linked ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() => void run("out", () => adcode.signOut())}
          >
            {busy === "out" ? <Spinner className="size-3.5" /> : <LogOutIcon />}
            <T>Sign out</T>
          </Button>
        ) : null}
      </div>
      {linked ? (
        <div className="flex items-center justify-between gap-3 border-t border-border/60 px-3 py-3.5 sm:px-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              <T>Delete account</T>
            </p>
            <p className="text-xs text-muted-foreground">
              <T>Removes your sign-in and data from ADCode. It can't be undone.</T>
            </p>
          </div>
          <Button variant="destructive-outline" size="sm" onClick={() => setDeleteOpen(true)}>
            <T>Delete account</T>
          </Button>
          {deleteOpen ? (
            <DeleteAccountDialog open={deleteOpen} onOpenChange={setDeleteOpen} />
          ) : null}
        </div>
      ) : null}
      {linked ? null : (
        <div className="grid gap-3 border-t border-border/60 px-3 py-3.5 sm:px-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() => void run("google", () => adcode.link("google"))}
            >
              {busy === "google" ? <Spinner className="size-3.5" /> : null}
              <T>Continue with Google</T>
            </Button>
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() => void run("github", () => adcode.link("github"))}
            >
              {busy === "github" ? <Spinner className="size-3.5" /> : null}
              <T>Continue with GitHub</T>
            </Button>
            <Button
              variant="ghost"
              disabled={busy !== null}
              onClick={() => setEmailOpen((value) => !value)}
            >
              <MailIcon />
              <T>Use email</T>
            </Button>
            {busy === "google" || busy === "github" ? (
              <Button variant="ghost-muted" onClick={() => void adcode.cancelLink()}>
                <T>Cancel</T>
              </Button>
            ) : null}
          </div>
          {deviceCode !== null ? (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <p className="text-muted-foreground">
                <T>Enter this code on GitHub to finish signing in:</T>
              </p>
              <p className="mt-1 font-mono text-lg font-medium tracking-widest select-all">
                {deviceCode.userCode}
              </p>
            </div>
          ) : null}
          {emailOpen ? (
            <form
              className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
              onSubmit={(event) => {
                event.preventDefault();
                void run("email", () => adcode.linkEmail(email, password));
              }}
            >
              <Input
                type="email"
                autoComplete="email"
                aria-label={gt`Email`}
                placeholder={gt`Email`}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <Input
                type="password"
                autoComplete="new-password"
                aria-label={gt`Password`}
                placeholder={gt`Password`}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <Button type="submit" disabled={busy !== null || email === "" || password === ""}>
                {busy === "email" ? <Spinner className="size-3.5" /> : null}
                <T>Link</T>
              </Button>
            </form>
          ) : null}
          {decision !== null ? (
            <div className="grid gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <p>{decision.message}</p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void run("instead", () => adcode.signInInstead())}
                >
                  {busy === "instead" ? <Spinner className="size-3.5" /> : null}
                  <T>Sign in as that account</T>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDecision(null)}>
                  <T>Keep this device</T>
                </Button>
              </div>
            </div>
          ) : null}
          {message === null ? null : (
            <p role="alert" className="text-sm text-destructive-foreground">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function EarningsRows() {
  const gt = useGT();
  const earnings = useAdcodeStore((state) => state.earnings);
  const [converting, setConverting] = useState(false);
  const [session, setSession] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  return (
    <>
      <SettingsRow
        title={<T>Available earnings</T>}
        description={
          earnings?.cardRateLabel ?? gt`What sponsored cards have paid and you haven't spent yet.`
        }
        control={
          <div className="flex items-center gap-2">
            <span className="min-w-16 text-right text-base font-medium tabular-nums">
              {earnings?.availableLabel ?? "…"}
            </span>
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label={gt`Refresh earnings`}
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                await adcode.refreshEarnings();
                setRefreshing(false);
              }}
            >
              <RefreshCwIcon className={cn(refreshing && "animate-spin")} />
            </Button>
          </div>
        }
      />
      <SettingsRow
        title={<T>Lifetime earned</T>}
        description={
          earnings !== null && earnings.pendingReceipts > 0
            ? gt`${earnings.pendingReceipts} waiting to sync`
            : undefined
        }
        control={
          <span className="text-sm tabular-nums text-muted-foreground">
            {earnings?.lifetimeLabel ?? "…"}
          </span>
        }
      />
      <SettingsRow
        title={<T>AI credits</T>}
        description={
          <T>Turn earnings into credits for any paid model, or withdraw them on the website.</T>
        }
        control={
          <div className="flex items-center gap-2">
            <Button
              onClick={() => {
                setSession((count) => count + 1);
                setConverting(true);
              }}
            >
              <CoinsIcon />
              <T>Convert</T>
            </Button>
            <Button variant="outline" onClick={() => void adcode.openSite("/dashboard#payouts")}>
              <T>Withdraw</T>
            </Button>
          </div>
        }
      />
      {session > 0 ? (
        <ConvertCreditsDialog key={session} open={converting} onOpenChange={setConverting} />
      ) : null}
    </>
  );
}

function AdsRows() {
  const gt = useGT();
  const settings = useAdcodeStore((state) => state.adSettings);
  const earnings = useAdcodeStore((state) => state.earnings);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const configure = async (patch: Partial<AdcodeAdSettings>) => {
    if (saving || !settings) return;
    setSaving(true);
    const next = await adcode.configureAds(patch);
    const current = next ?? (await adcode.adSettings());
    if (current !== null) useAdcodeStore.setState({ adSettings: current });
    setFailed(next === null);
    setSaving(false);
  };
  const enabled = settings?.enabled === true && settings.frequency !== "off";
  const labels = {
    off: gt`Off`,
    light: <T context="Sponsored card frequency">Light</T>,
    standard: gt`Standard`,
    max: gt`Max`,
  };
  const presets = new Map(earnings?.presets.map((preset) => [preset.preset, preset]));

  return (
    <>
      <SettingsRow
        title={<T>Sponsored cards</T>}
        description={
          <T>
            Show occasional cards in chat. Eligible views can earn you a share of ad revenue.
            Service notices and updates are separate.
          </T>
        }
        control={
          <Switch
            aria-label={gt`Sponsored cards`}
            checked={enabled}
            disabled={saving || settings === null}
            onCheckedChange={(checked) => void configure({ enabled: Boolean(checked) })}
          />
        }
      />
      <SettingsRow
        title={<T>Match cards to this project</T>}
        description={
          <T>
            Send only broad categories like web or mobile from the active local project for
            matching. No project names, paths, filenames, code or prompts. Turn this off for general
            cards.
          </T>
        }
        control={
          <Switch
            aria-label={gt`Match cards to this project`}
            checked={settings?.matchProject ?? false}
            disabled={saving || settings === null}
            onCheckedChange={(checked) => void configure({ matchProject: Boolean(checked) })}
          />
        }
      />
      <div className="grid gap-2 px-3 py-3.5 sm:px-4">
        {failed ? (
          <p role="alert" className="text-xs text-destructive">
            <T>Couldn’t save your card preferences. Try again before restarting ADCode.</T>
          </p>
        ) : null}
        <p className="text-sm font-medium text-foreground">
          <T>How often</T>
        </p>
        <div
          role="radiogroup"
          aria-label={gt`How often`}
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {FREQUENCY_ORDER.map((frequency) => {
            const active = (enabled ? settings.frequency : "off") === frequency;
            const detail = presets.get(frequency)?.projectionLabel;
            return (
              <button
                key={frequency}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={saving || settings === null}
                onClick={() => void configure({ enabled: frequency !== "off", frequency })}
                className={cn(
                  "grid min-h-14 content-center gap-0.5 rounded-lg border px-3 py-2 text-left outline-none",
                  "transition-[background-color,border-color,scale] duration-150 active:scale-[0.98]",
                  "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                  active
                    ? "border-primary/60 bg-primary/10"
                    : "border-border bg-card hover:border-foreground/20 hover:bg-accent/50",
                )}
              >
                <span className="text-sm font-medium text-foreground">{labels[frequency]}</span>
                {detail === undefined || detail === null ? null : (
                  <span className="truncate text-2xs leading-4 text-muted-foreground">
                    {gt`Est. ${detail}/hour`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {enabled &&
        earnings?.suppressedReason &&
        earnings.suppressedReason !== "window-unfocused" ? (
          <p className="text-xs text-muted-foreground">
            <T>Waiting for the next moment:</T> {earnings.suppressedReason.replaceAll("-", " ")}
          </p>
        ) : null}
      </div>
    </>
  );
}

function SupportRows() {
  const gt = useGT();
  const available = useAdcodeStore((state) => state.available);
  const insights = useAdcodeStore((state) => state.insights);
  const setHelpImprove = async (helpImprove: boolean) => {
    const next = await adcode.configureInsights({ helpImprove });
    if (next !== null) useAdcodeStore.setState({ insights: next });
  };

  return (
    <>
      <SettingsRow
        title={<T>Report a problem or send feedback</T>}
        description={
          available ? (
            <T>Goes straight to the ADCode team's inbox, with your app version and system.</T>
          ) : (
            <T>Opens an issue on ADCode's GitHub.</T>
          )
        }
        control={
          <Button size="compact" variant="outline" onClick={openReportDialog}>
            <T>Write to us</T>
          </Button>
        }
      />
      <SettingsRow
        title={<T>Model status and email alerts</T>}
        description={<T>Check for outages and subscribe to updates about ADCode models.</T>}
        control={
          <Button
            size="compact"
            variant="outline"
            render={
              <a
                href="https://adcode.bluethenics.com/status"
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            <T>Check status</T>
          </Button>
        }
      />
      <SettingsRow
        title={<T>ADCode on the web</T>}
        description={<T>Open a separate browser workspace. Desktop chats stay on this computer.</T>}
        control={
          <Button
            size="compact"
            variant="outline"
            render={
              <a href="https://web.bluethenics.com" target="_blank" rel="noopener noreferrer" />
            }
          >
            <T>Open web app</T>
          </Button>
        }
      />
      {available ? (
        <SettingsRow
          title={<T>Help improve ADCode</T>}
          description={
            insights?.locked ? (
              <T>Usage sharing is disabled by a system setting or your organization.</T>
            ) : (
              <T>
                Shares active time, session counts, milestones and errors with your account ID, plus
                tool counts and model results. Never your prompts, files or code.
              </T>
            )
          }
          control={
            <Switch
              aria-label={gt`Help improve ADCode`}
              disabled={!insights || insights.locked}
              checked={insights?.helpImprove ?? false}
              onCheckedChange={(checked) => void setHelpImprove(Boolean(checked))}
            />
          }
        />
      ) : null}
    </>
  );
}

export function AdcodeSettings() {
  const available = useAdcodeStore((state) => state.available);
  const linked = useAdcodeStore((state) => state.account?.state === "linked");
  const gt = useGT();

  return (
    <SettingsPageContainer>
      <SettingsSection title={gt`Account`}>
        <AccountSection />
      </SettingsSection>
      {available ? (
        <>
          <SettingsSection title={gt`Earnings & credits`}>
            <EarningsRows />
          </SettingsSection>
          {linked ? (
            <SettingsSection title={gt`Invite and earn`}>
              <InviteRows />
            </SettingsSection>
          ) : null}
          <ModelsSection />
          <SettingsSection title={gt`Sponsored cards`}>
            <AdsRows />
          </SettingsSection>
        </>
      ) : null}
      <SettingsSection title={gt`Community`}>
        <SettingsRow
          id="adcode-community"
          title={gt`Prompt library`}
          description={
            available
              ? gt`Save prompts, explore plugins or join a shared project.`
              : gt`Keep reusable prompts on this device.`
          }
          control={
            <Button size="compact" variant="outline" onClick={() => openCommunity()}>
              <T>Open library</T>
            </Button>
          }
        />
      </SettingsSection>
      <SettingsSection title={gt`Help & feedback`}>
        <SupportRows />
      </SettingsSection>
    </SettingsPageContainer>
  );
}
