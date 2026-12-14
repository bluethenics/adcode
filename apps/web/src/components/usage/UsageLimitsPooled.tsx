import {
  CHATGPT_USAGE_URL,
  collectHttpQuotaSources,
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  type LimitAccount,
  type LimitPool,
  type LimitPoolMember,
  type LimitPoolWindow,
  paceRemainingPercent,
  projectLimitWindow,
  remainingPercent,
  usageLimitDisplayPercent,
  type ResetCreditChoice,
} from "@t3tools/shared/usageLimits";
import type { ServerProviderResetCredits } from "@t3tools/contracts";
import { T, Var, msg, useGT, useMessages, plural, part, type Msg } from "gt-react";
import type { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  AlertTriangleIcon,
  ExternalLinkIcon,
  InfoIcon,
  SlidersHorizontalIcon,
  TicketIcon,
} from "lucide-react";
import {
  createContext,
  Fragment,
  type ReactNode,
  type RefObject,
  use,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { ensureLocalApi } from "../../localApi";
import { useClientSettings, usePrimarySettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { RedactedSensitiveText } from "../settings/RedactedSensitiveText";
import { SettingsGroup } from "../settings/SettingsGroup";
import { Button } from "../ui/button";
import { OpenAI } from "../Icons";
import { Alert, AlertTitle } from "../ui/alert";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { Popover, PopoverCreateHandle, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { PaceIcon, ResetCreditDialog, barColor, usePaceMark, useResetCredit } from "./UsageLimits";
import {
  limitsSectionId,
  ProviderSummaries,
  providerLabel,
  ResetTimeline,
} from "./UsageLimitsOverview";
import { nextRefill, oldestCheck, poolProjection, sortPools } from "./usageLimitsAnalysis";
import type { LimitsSort, LimitsView } from "./usagePagePreferences";
import {
  collectExternalUsageLinks,
  collectLimitNotices,
  cursorUsageWindowDetails,
  formatDuration,
  formatResetsIn,
  resetCreditChoices,
} from "@t3tools/shared/usageLimitsCopy";

function accountInitials(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local[0] ?? ""}${domain[0] ?? ""}`.toUpperCase() || "?";
}

function accountHue(email: string): number {
  let hash = 0;
  for (let index = 0; index < email.length; index += 1) {
    hash = (hash * 31 + email.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 360;
}

function AccountChip({ email }: { readonly email: string }) {
  const hue = accountHue(email);
  const gt = useGT();
  return (
    <span
      role="img"
      aria-label={gt`Account ${{ initials: accountInitials(email) }}`}
      className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-3xs leading-none font-semibold"
      style={{ backgroundColor: `oklch(0.85 0.08 ${hue})`, color: `oklch(0.35 0.1 ${hue})` }}
    >
      {accountInitials(email)}
    </span>
  );
}

function AccountAvatar({
  account,
  className,
}: {
  readonly account: LimitAccount;
  readonly className?: string;
}) {
  if (account.redeem) {
    return (
      <ProviderInstanceIcon
        driverKind={account.driver}
        displayName={
          account.displayName ??
          providerClients.get(account.driver)?.label ??
          String(account.driver)
        }
        accentColor={account.accentColor}
        showBadge={Boolean(account.displayName)}
        indicatorBackground="var(--popover)"
        className={cn("size-5", className)}
        iconClassName="size-4 text-foreground/80"
      />
    );
  }
  return account.email ? <AccountChip email={account.email} /> : null;
}

function AccountName({
  account,
  className,
}: {
  readonly account: LimitAccount;
  readonly className?: string;
}) {
  if (account.displayName) return <span className={className}>{account.displayName}</span>;
  if (account.email) {
    return (
      <span className={cn("inline-flex min-w-0 items-center", className)}>
        <AccountChip email={account.email} />
      </span>
    );
  }
  return (
    <span className={className}>
      {providerClients.get(account.driver)?.label ?? String(account.driver)}
    </span>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 text-foreground tabular-nums">{children}</span>
    </div>
  );
}

function SegmentPopover({
  account,
  window,
  reset,
  now,
  redeem,
  onRedeem,
}: {
  readonly account: LimitAccount;
  readonly window: LimitPoolMember["window"];
  readonly reset: LimitPoolWindow["resets"][number] | undefined;
  readonly now: number;
  readonly redeem: ReturnType<typeof useResetCredit> | null;
  readonly onRedeem: (choice: ResetCreditChoice) => void;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const gt = useGT();
  const m = useMessages();
  const remaining = remainingPercent(window);
  const displayed = usageLimitDisplayPercent(remaining, showUsed);
  const timeLeft = paceRemainingPercent(window, now);
  const resetsIn = formatResetsIn(window, now, m, "in");
  const projection = projectLimitWindow(window, now);
  const where =
    account.environments.length > 0
      ? account.environments.map((environment) => environment.label).join(", ")
      : account.sourceLabel;
  const choices =
    redeem && account.redeem && account.limits.resetCredits?.availableCount
      ? resetCreditChoices(account.limits.resetCredits, account.redeem.input, now, true, m)
      : [];
  return (
    <div className="flex w-72 max-w-[calc(100vw-3rem)] flex-col gap-2.5 text-xs">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <AccountAvatar account={account} />
          <span className="truncate">
            {account.displayName ?? providerClients.get(account.driver)?.label ?? account.driver}
          </span>
        </span>
        {account.email ? (
          <RedactedSensitiveText
            value={account.email}
            ariaLabel={gt`Toggle account email visibility`}
            revealTooltip={gt`Click to reveal email`}
            hideTooltip={gt`Click to hide email`}
            className="w-fit"
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1 border-t border-border/60 pt-2.5">
        {account.plan ? (
          <Row label={gt({ context: "subscription plan" })`Plan`}>{account.plan}</Row>
        ) : null}
        {where ? (
          <Row
            label={
              account.environments.length > 0
                ? gt`Signed in`
                : gt({ context: "signed in through a source" })`Via`
            }
          >
            {where}
          </Row>
        ) : null}
      </div>
      <div className="flex flex-col gap-1 border-t border-border/60 pt-2.5">
        <Row
          label={
            showUsed
              ? gt({ context: "consumed usage" })`Used`
              : gt({ context: "remaining usage" })`Left`
          }
        >
          {displayed}%
        </Row>
        {window.resetsAt ? (
          <Row label={gt({ context: "when the usage window resets" })`Resets`}>
            {formatUpcomingTimestamp(window.resetsAt, timestampFormat, now, undefined, m)}
            {resetsIn ? ` · ${resetsIn}` : ""}
          </Row>
        ) : null}
        {timeLeft !== null ? (
          <Row label={gt`Even pace`}>
            {showUsed
              ? gt`${{ elapsed: usageLimitDisplayPercent(timeLeft, true) }}% used by now`
              : gt`${{ timeLeft }}% left by now`}
          </Row>
        ) : null}
        {projection ? (
          <Row label={gt({ context: "where the current spend rate leads" })`Forecast`}>
            <ProjectionText projection={projection} now={now} />
          </Row>
        ) : null}
        {reset && reset.restoresPercent > 0 ? (
          <Row label={gt({ context: "a reset credit restores part of the pool" })`Restores`}>
            {gt`+${{ percent: reset.restoresPercent }}% of pool`}
          </Row>
        ) : null}
      </div>
      {choices.length > 0 && redeem ? (
        <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5 text-muted-foreground">
          {choices.map((choice) => (
            <span key={choice.key} className="flex items-center gap-3">
              <span className="tabular-nums">{choice.summary}</span>
              {choice.availableCount > 0 ? (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={redeem.busy || !redeem.canManageProviders}
                  className="ms-auto"
                  onClick={() => onRedeem(choice)}
                >
                  {redeem.busy ? gt`Using…` : choice.actionLabel}
                </Button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Every segment on the page shares one popover, so hovering or clicking another
 * segment moves it instead of opening a second one. The payload is the segment
 * it currently describes.
 */
type SegmentPayload = Omit<Parameters<typeof SegmentPopover>[0], "now" | "onRedeem">;
const SegmentPopoverContext = createContext<ReturnType<
  typeof PopoverCreateHandle<SegmentPayload>
> | null>(null);

function ActiveSegmentPopover({
  handle,
  actions,
  payload,
  pools,
  now,
}: {
  readonly handle: ReturnType<typeof PopoverCreateHandle<SegmentPayload>>;
  readonly actions: RefObject<PopoverPrimitive.Root.Actions | null>;
  readonly payload: SegmentPayload;
  readonly pools: readonly LimitPool[];
  readonly now: number;
}) {
  const available = pools.some((pool) =>
    displayLimitWindows(pool).some((window) =>
      window.members.some(
        (member) =>
          member.account.key === payload.account.key &&
          member.window.id === payload.window.id &&
          member.window.kind === payload.window.kind &&
          Boolean(member.account.redeem) === Boolean(payload.redeem),
      ),
    ),
  );
  // The trigger is gone, so the popup has nothing to anchor to: an exit transition would
  // slide it to the viewport origin. Unmount it outright, which also clears Base UI's
  // active-trigger bookkeeping so the segment can open again when it comes back.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- closes the popover handle and unmounts the Base UI popup before paint when its trigger is gone
  useLayoutEffect(() => {
    if (available) return;
    handle.close();
    actions.current?.unmount();
  }, [available, handle, actions]);
  return (
    <PopoverPopup side="top" sideOffset={6}>
      <SegmentPopover
        {...payload}
        now={now}
        onRedeem={(choice) => {
          handle.close();
          payload.redeem?.confirm(choice);
        }}
      />
    </PopoverPopup>
  );
}

/**
 * The confirm is a sibling of the popover, not a child: dialogs stack under
 * popovers, and the popover closes as the confirm opens.
 */
function PoolSegment({
  account,
  ...props
}: {
  readonly account: LimitAccount;
  readonly window: LimitPoolMember["window"];
  readonly reset: LimitPoolWindow["resets"][number] | undefined;
  readonly refillPercent: number;
  readonly color: string;
  readonly now: number;
  readonly index: number;
  readonly showAccountName: boolean;
  readonly compact: boolean;
}) {
  return account.redeem ? (
    <RedeemableSegment account={account} redeemAt={account.redeem} {...props} />
  ) : (
    <SegmentTriggers account={account} redeem={null} {...props} />
  );
}

function RedeemableSegment({
  redeemAt,
  ...props
}: Omit<Parameters<typeof SegmentTriggers>[0], "redeem"> & {
  readonly redeemAt: NonNullable<LimitAccount["redeem"]>;
}) {
  const redeem = useResetCredit(redeemAt.environmentId);
  const gt = useGT();
  return (
    <>
      <SegmentTriggers redeem={redeem} {...props} />
      <ResetCreditDialog
        open={redeem.confirming}
        onOpenChange={redeem.setConfirming}
        choice={redeem.choice}
        onConfirm={() => void redeem.redeem()}
        disabled={!redeem.canManageProviders}
      />
      {/* The popover closed before the confirm, so progress and the outcome need a home outside it. */}
      {redeem.busy || redeem.status ? (
        <span role="status" className="col-span-full text-xs text-muted-foreground">
          <AccountName account={props.account} className="font-medium text-foreground" />{" "}
          {redeem.busy ? gt`Using reset credit…` : redeem.status}
        </span>
      ) : null}
    </>
  );
}

function SegmentTriggers({
  account,
  window,
  reset,
  redeem,
  refillPercent,
  color,
  now,
  index,
  showAccountName,
  compact,
}: SegmentPayload & {
  readonly refillPercent: number;
  readonly color: string;
  readonly now: number;
  readonly index: number;
  readonly showAccountName: boolean;
  readonly compact: boolean;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const popover = use(SegmentPopoverContext) ?? undefined;
  const payload: SegmentPayload = { account, window, reset, redeem };
  const remaining = remainingPercent(window);
  const displayed = usageLimitDisplayPercent(remaining, showUsed);
  const timeLeft = paceRemainingPercent(window, now);
  // Compact rows put a projected run-out into words, so the bare mark would only need explaining.
  const [segmentRef, paceMark] = usePaceMark(
    compact || timeLeft === null ? null : usageLimitDisplayPercent(timeLeft, showUsed),
  );
  const m = useMessages();
  const resetsIn = formatResetsIn(window, now, m);
  const refillIn = formatResetsIn(window, now, m, "refill");
  const credits = account.limits.resetCredits?.availableCount ?? 0;
  const gt = useGT();
  const name =
    account.displayName ?? (account.email ? accountInitials(account.email) : account.driver);
  const segmentLabel = [
    showUsed
      ? gt`${{ name }}: ${{ used: displayed }}% used`
      : gt`${{ name }}: ${{ remaining }}% left`,
    resetsIn,
    timeLeft === null ? null : gt`${{ timeLeft }}% of the window left`,
    credits
      ? gt`${plural(
          { count: credits },
          {
            one: part`${{ count: credits }} reset credit banked`,
            other: part`${{ count: credits }} reset credits banked`,
          },
        )}`
      : null,
  ]
    .filter(Boolean)
    .join(", ");
  const showRefillHatch = remaining < 100 && Boolean(reset) && refillPercent > 0;
  const hatchWidth = Math.min(100 - remaining, refillPercent);
  // A bare 45° gradient repeats every 5√2px, so some stripes rasterize thinner; a whole-pixel tile doesn't.
  const hatchPattern = {
    backgroundImage: `repeating-linear-gradient(135deg, transparent 0 1px, ${color} 1px 2px, transparent 2px 50%)`,
    backgroundSize: "7px 7px",
  };
  return (
    <>
      <PopoverTrigger
        handle={popover}
        payload={payload}
        openOnHover
        render={
          <button
            ref={segmentRef}
            type="button"
            style={{ gridColumn: index, gridRow: 1, ...paceMark?.gappedTrack }}
            aria-label={segmentLabel}
            className={cn(
              "relative min-w-0 cursor-pointer bg-muted text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[popup-open]:ring-1 data-[popup-open]:ring-inset data-[popup-open]:ring-border",
              compact ? "h-2 rounded-full" : "h-5 rounded-md @lg/pool:h-8",
            )}
          />
        }
      >
        <div
          aria-hidden
          className={cn(
            "absolute inset-0 overflow-hidden",
            compact ? "rounded-full" : "rounded-md",
          )}
        >
          {/* Clipped inside the rounded clip so the bar's own corners keep their antialiasing. */}
          <div className="absolute inset-0" style={paceMark?.gap}>
            <div
              aria-hidden
              className={cn(
                "absolute inset-y-0 left-0 overflow-hidden",
                compact ? "rounded-full" : "rounded-md",
              )}
              style={{ width: `${displayed}%` }}
            >
              <div
                className={cn("absolute inset-0", !compact && "opacity-35")}
                style={{ backgroundColor: color }}
              />
              {!compact && showUsed && showRefillHatch && displayed > 0 ? (
                <div
                  aria-hidden
                  className="absolute inset-y-0 right-0 opacity-20"
                  style={{
                    width: `${(hatchWidth / displayed) * 100}%`,
                    ...hatchPattern,
                  }}
                />
              ) : null}
            </div>
            {!compact && !showUsed && showRefillHatch ? (
              <div
                aria-hidden
                className="absolute inset-y-0 right-0 opacity-20"
                style={{
                  width: `${hatchWidth}%`,
                  ...hatchPattern,
                }}
              />
            ) : null}
          </div>
        </div>
        {paceMark ? (
          <span
            aria-hidden
            className={cn(
              "absolute w-0.5 -translate-x-1/2 rounded-full bg-foreground",
              compact ? "-inset-y-1" : "inset-y-0.5",
            )}
            style={paceMark.tick}
          />
        ) : null}
        {compact ? null : (
          <span
            aria-hidden
            className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-md text-3xs leading-none font-semibold text-foreground/80 tabular-nums @lg/pool:hidden"
          >
            {index}
          </span>
        )}
        <div
          className={cn(
            "relative hidden h-full min-w-0 items-center gap-1.5 overflow-hidden rounded-md px-2 text-xs",
            !compact && "@lg/pool:flex",
          )}
        >
          {showAccountName ? (
            <AccountName
              account={account}
              className="min-w-0 truncate font-medium text-foreground"
            />
          ) : null}
          {/* A single-account bar repeats the headline percentage. */}
          {showAccountName ? (
            <span className="shrink-0 font-semibold text-foreground tabular-nums">
              {usageLimitDisplayPercent(remaining, showUsed)}%
            </span>
          ) : null}
          {resetsIn || credits ? (
            <span className="ms-auto flex min-w-0 items-center gap-1.5 overflow-hidden rounded-sm bg-background/85 px-1.5 py-0.5 text-2xs whitespace-nowrap text-foreground tabular-nums">
              {refillIn ?? ""}
              {credits ? (
                <>
                  {resetsIn ? (
                    <span aria-hidden className="text-muted-foreground">
                      ·
                    </span>
                  ) : null}
                  <span aria-hidden className="inline-flex items-center gap-0.5 font-semibold">
                    <TicketIcon className="size-3" aria-hidden />
                    {credits}
                  </span>
                </>
              ) : null}
            </span>
          ) : null}
        </div>
      </PopoverTrigger>
      {compact ? null : <LegendRow payload={payload} color={color} now={now} index={index} />}
    </>
  );
}

function LegendRow({
  payload,
  color,
  now,
  index,
}: {
  readonly payload: SegmentPayload;
  readonly color: string;
  readonly now: number;
  readonly index: number;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const popover = use(SegmentPopoverContext) ?? undefined;
  const { account, window } = payload;
  const remaining = remainingPercent(window);
  const m = useMessages();
  const resetsIn = formatResetsIn(window, now, m, "refill");
  const credits = account.limits.resetCredits?.availableCount ?? 0;
  const gt = useGT();
  return (
    <PopoverTrigger
      handle={popover}
      payload={payload}
      style={{ gridColumn: "1 / -1", gridRow: index + 1 }}
      render={<Button variant="ghost" size="compact" />}
      className="min-w-0 @lg/pool:hidden"
    >
      <span className="relative inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-3xs leading-none font-semibold text-foreground/80 tabular-nums">
        <span
          aria-hidden
          className="absolute inset-0 rounded-sm opacity-35"
          style={{ backgroundColor: color }}
        />
        <span className="sr-only">{`${gt`Segment`} `}</span>
        <span className="relative">{index}</span>
      </span>
      <AccountName account={account} className="min-w-0 truncate font-medium text-foreground" />
      <span className="shrink-0 font-semibold text-foreground tabular-nums">
        {usageLimitDisplayPercent(remaining, showUsed)}%
      </span>
      <span className="ms-auto flex shrink-0 items-center gap-1.5 text-2xs text-muted-foreground tabular-nums">
        {resetsIn ?? ""}
        {credits ? (
          <>
            {resetsIn ? <span aria-hidden>·</span> : null}
            <span
              aria-hidden
              className="inline-flex items-center gap-0.5 font-semibold text-foreground"
            >
              <TicketIcon className="size-3" aria-hidden />
              {credits}
            </span>
            <span className="sr-only">
              {gt`${plural(
                { count: credits },
                {
                  one: part`${{ count: credits }} reset credit banked`,
                  other: part`${{ count: credits }} reset credits banked`,
                },
              )}`}
            </span>
          </>
        ) : null}
      </span>
    </PopoverTrigger>
  );
}

function PoolBar({
  pool,
  color,
  now,
  compact,
}: {
  readonly pool: LimitPoolWindow;
  readonly color: string;
  readonly now: number;
  readonly compact: boolean;
}) {
  const restores = new Map(pool.resets.map((reset) => [reset.member.account.key, reset]));
  const gt = useGT();
  return (
    <div className="@container/pool min-w-0">
      <div
        className={cn("grid gap-y-1", compact ? "gap-x-0.5" : "gap-x-1")}
        style={{ gridTemplateColumns: `repeat(${pool.columns.length}, minmax(0, 1fr))` }}
      >
        {pool.columns.map((member, position) =>
          member.window ? (
            <PoolSegment
              key={member.account.key}
              account={member.account}
              window={member.window}
              reset={restores.get(member.account.key)}
              refillPercent={member.refillPercent}
              color={normalizeProviderAccentColor(member.account.accentColor) ?? color}
              now={now}
              index={position + 1}
              showAccountName={pool.columns.length > 1}
              compact={compact}
            />
          ) : pool.kind === "monthly" && member.account.limits.zeroSpendCap ? (
            <div
              key={member.account.key}
              style={{ gridColumn: position + 1, gridRow: 1 }}
              className={cn(
                "flex min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-md border border-dashed border-border text-3xs whitespace-nowrap text-muted-foreground",
                compact
                  ? "h-4"
                  : "h-5 @lg/pool:h-8 @lg/pool:justify-start @lg/pool:px-2 @lg/pool:text-xs",
              )}
            >
              <AccountName
                account={member.account}
                className="hidden min-w-0 truncate @lg/pool:inline-flex"
              />
              {gt`$0 cap`}
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

/** `pooled`: the projection is the worst of several accounts, so the others may still have quota. */
function ProjectionText({
  projection,
  now,
  pooled = false,
}: {
  readonly projection: NonNullable<ReturnType<typeof projectLimitWindow>>;
  readonly now: number;
  readonly pooled?: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  if (projection.kind === "lasts") {
    return <span>{gt`~${{ percent: projection.spareAtResetPercent }}% spare at reset`}</span>;
  }
  const duration = formatDuration(projection.at - now, m);
  return (
    <span className="text-warning">
      {pooled
        ? gt`First account empty in ~${{ duration }} at this pace`
        : gt`Empty in ~${{ duration }} at this pace`}
    </span>
  );
}

/**
 * One line per window: name, bar, share left, and when it resets. Only a used-up window or a
 * projected run-out adds color, and the run-out gets its own line under the bar.
 */
function CompactWindowRow({
  pool,
  color,
  now,
  label,
  description,
}: {
  readonly pool: LimitPoolWindow;
  readonly color: string;
  readonly now: number;
  readonly label?: string | null | undefined;
  readonly description?: string | undefined;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const m = useMessages();
  const empty = pool.remainingPercent === 0;
  const refill = nextRefill(pool, now);
  const projection = empty ? null : poolProjection(pool, now);
  const runsOut = projection?.kind === "runsOut" ? projection : null;
  // A full window has nothing to get back, so its clock is noise.
  const reset = empty
    ? refill
    : pool.remainingPercent === 100
      ? null
      : pool.resets.find((candidate) => candidate.at > now);
  const resetIn = reset ? formatDuration(reset.at - now, m) : null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1 px-4 py-2 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_5rem_minmax(0,9rem)]">
      <span className="order-1 min-w-0 truncate text-sm text-foreground">
        {label !== null ? (label ?? pool.label) : null}
      </span>
      <span
        className={cn(
          "order-2 text-end text-sm font-medium tabular-nums md:order-3",
          empty ? "text-destructive" : runsOut ? "text-warning" : "text-foreground",
        )}
      >
        {showUsed
          ? gt`${{ used: usageLimitDisplayPercent(pool.remainingPercent, true) }}% used`
          : gt`${{ remaining: pool.remainingPercent }}% left`}
      </span>
      <div className="order-3 col-span-2 md:order-2 md:col-span-1">
        <PoolBar pool={pool} color={color} now={now} compact />
      </div>
      {runsOut ? (
        <span className="order-4 col-span-2 text-xs text-warning tabular-nums md:order-5 md:col-span-1 md:col-start-2">
          <ProjectionText projection={runsOut} now={now} pooled={pool.members.length > 1} />
        </span>
      ) : null}
      <span
        className={cn(
          "order-5 col-span-2 text-xs tabular-nums md:order-4 md:col-span-1 md:text-end",
          empty ? "font-medium text-destructive" : "text-muted-foreground",
        )}
      >
        {resetIn
          ? empty
            ? gt`Back in ${{ duration: resetIn }}`
            : gt`Resets in ${{ duration: resetIn }}`
          : empty
            ? gt`Used up`
            : null}
      </span>
      {description ? (
        <p className="order-6 col-span-2 text-xs text-muted-foreground md:col-span-4">
          {description}
        </p>
      ) : null}
    </div>
  );
}

function PoolWindowRow({
  pool,
  color,
  now,
  label,
  description,
  view,
}: {
  readonly pool: LimitPoolWindow;
  readonly color: string;
  readonly now: number;
  readonly label?: string | null | undefined;
  readonly description?: string | undefined;
  readonly view: LimitsView;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const gt = useGT();
  const m = useMessages();
  if (view === "compact") {
    return (
      <CompactWindowRow
        pool={pool}
        color={color}
        now={now}
        label={label}
        description={description}
      />
    );
  }
  const refill = nextRefill(pool, now);
  const projection = poolProjection(pool, now);
  const title = label ?? pool.label;
  const empty = pool.remainingPercent === 0;
  const refillIn = refill ? formatDuration(refill.at - now, m) : null;
  // A window with nothing spent refills nothing, but its clock still turns over.
  const reset = empty ? refill : pool.resets.find((candidate) => candidate.at > now);
  const resetIn = reset ? formatDuration(reset.at - now, m) : null;
  const resetAt = reset
    ? formatUpcomingTimestamp(new Date(reset.at).toISOString(), timestampFormat, now, undefined, m)
    : null;
  return (
    <div className="grid items-center gap-x-5 gap-y-2 px-4 py-4 md:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_minmax(0,13rem)]">
      <div className="flex min-w-0 flex-col gap-1">
        {label !== null ? (
          <span className="text-sm font-medium text-foreground">{title}</span>
        ) : null}
        <span className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold text-foreground tabular-nums">
            {usageLimitDisplayPercent(pool.remainingPercent, showUsed)}%
          </span>
          <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <span>
              {showUsed ? (
                <T context="consumed usage percentage">used</T>
              ) : (
                <T context="remaining usage percentage">left</T>
              )}
            </span>
            {pool.pace ? <PaceIcon pace={pool.pace} /> : null}
          </span>
        </span>
        {refill && pool.columns.length > 1 ? (
          <span className="text-xs text-muted-foreground tabular-nums">
            <T context="usage limit refill">
              <span className="font-medium text-foreground">
                ↻ +<Var>{refill.restoresPercent}</Var>%
              </span>{" "}
              in <Var>{refillIn}</Var>
            </T>
          </span>
        ) : null}
      </div>
      <PoolBar pool={pool} color={color} now={now} compact={false} />
      <div className="flex min-w-0 flex-col gap-0.5 text-xs text-muted-foreground tabular-nums md:items-end md:text-end">
        {empty ? (
          <span className="font-medium text-destructive">{gt`Used up`}</span>
        ) : projection ? (
          <ProjectionText projection={projection} now={now} pooled={pool.members.length > 1} />
        ) : null}
        {resetIn && resetAt ? (
          <span className="text-foreground">
            {empty
              ? gt`Back ${{ time: resetAt }} (in ${{ duration: resetIn }})`
              : gt`Resets ${{ time: resetAt }} (in ${{ duration: resetIn }})`}
          </span>
        ) : null}
        {pool.paceRemainingPercent !== null ? (
          <span>
            {gt`${{ used: pool.usedPercent }}% used · ${{ elapsed: 100 - pool.paceRemainingPercent }}% of the window gone`}
          </span>
        ) : null}
      </div>
      {description ? (
        <p className="text-xs text-muted-foreground md:col-span-3">{description}</p>
      ) : null}
    </div>
  );
}

type ExternalUsageLink = ReturnType<typeof collectExternalUsageLinks>[number];

function ExternalUsageMessage({ link }: { readonly link: ExternalUsageLink }) {
  return link.url === CHATGPT_USAGE_URL ? (
    <T>
      ADCode cannot show limits for ChatGPT connections. View your usage in ChatGPT, or use a Codex
      CLI subscription login to see limits here.
    </T>
  ) : (
    (link.message ?? null)
  );
}

function ManageUsageButton({ link }: { readonly link: ExternalUsageLink }) {
  const gt = useGT();
  return (
    <Button
      variant="ghost-muted"
      size="xs"
      onClick={() => void ensureLocalApi().shell.openExternal(link.url)}
    >
      {gt`Manage usage`}
      <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

/** A provider that already has limit bars keeps its external usage note behind an info button. */
function ExternalUsageInfo({ link }: { readonly link: ExternalUsageLink }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        render={<Button size="icon-micro" variant="ghost-muted" aria-label={link.label} />}
      >
        <InfoIcon className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup
        side="bottom"
        align="start"
        width="md"
        padding="compact"
        aria-label={link.label}
      >
        <div className="flex flex-col items-start gap-1.5 text-xs">
          <p className="text-foreground">
            <ExternalUsageMessage link={link} />
          </p>
          <p className="break-words text-muted-foreground">{link.accounts.join(", ")}</p>
          <span className="-ms-2">
            <ManageUsageButton link={link} />
          </span>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function CreditsCount({ credits }: { readonly credits: ServerProviderResetCredits }) {
  const gt = useGT();
  const count = credits.availableCount;
  return count === 0
    ? gt`No reset credits banked`
    : gt`${plural(
        { count: count },
        {
          one: part`${{ count: count }} reset credit banked`,
          other: part`${{ count: count }} reset credits banked`,
        },
      )}`;
}

function RedeemableResets({
  credits,
  redeemAt,
  now,
  name,
}: {
  readonly credits: ServerProviderResetCredits;
  readonly redeemAt: NonNullable<LimitAccount["redeem"]>;
  readonly now: number;
  readonly name: ReactNode;
}) {
  const redeem = useResetCredit(redeemAt.environmentId);
  const gt = useGT();
  const m = useMessages();
  return (
    <div className="flex flex-col gap-1">
      {resetCreditChoices(credits, redeemAt.input, now, true, m).map((choice) => (
        <div key={choice.key} className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1">
          {name}
          <span
            className={cn(
              "tabular-nums",
              choice.availableCount > 0 ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {choice.summary}
          </span>
          {choice.availableCount > 0 ? (
            <Button
              size="xs"
              variant="outline"
              disabled={redeem.busy || !redeem.canManageProviders}
              onClick={() => redeem.confirm(choice)}
            >
              {redeem.busy ? gt`Using…` : choice.actionLabel}
            </Button>
          ) : null}
        </div>
      ))}
      {redeem.status ? (
        <span role="status" className="text-foreground">
          {redeem.status}
        </span>
      ) : null}
      <ResetCreditDialog
        open={redeem.confirming}
        onOpenChange={redeem.setConfirming}
        choice={redeem.choice}
        onConfirm={() => void redeem.redeem()}
        disabled={!redeem.canManageProviders}
      />
    </div>
  );
}

/**
 * Always shown, so a provider that banks nothing or reports nothing says so rather than looking
 * like it was forgotten.
 */
function PoolResetsRow({
  pool,
  now,
  view,
}: {
  readonly pool: LimitPool;
  readonly now: number;
  readonly view: LimitsView;
}) {
  const multiple = pool.accounts.length > 1;
  return (
    <div
      className={cn(
        "grid items-start gap-x-5 gap-y-1.5 px-4 py-2.5 text-xs",
        view === "compact"
          ? "md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]"
          : "md:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]",
      )}
    >
      <span className="flex min-h-6 items-center gap-2 text-sm text-muted-foreground">
        <TicketIcon className="size-3.5 shrink-0" aria-hidden />
        <T>Banked resets</T>
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        {pool.accounts.map((account) => {
          const credits = account.limits.resetCredits;
          const name = multiple ? (
            <AccountName
              account={account}
              className="min-w-0 truncate font-medium text-foreground"
            />
          ) : null;
          if (credits && account.redeem) {
            return (
              <RedeemableResets
                key={account.key}
                credits={credits}
                redeemAt={account.redeem}
                now={now}
                name={name}
              />
            );
          }
          return (
            <span
              key={account.key}
              className="flex min-h-6 flex-wrap items-center gap-x-3 text-muted-foreground"
            >
              {name}
              {credits ? <CreditsCount credits={credits} /> : <T>No banked resets reported</T>}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function PoolSection({
  pool,
  now,
  view,
  links,
}: {
  readonly pool: LimitPool;
  readonly now: number;
  readonly view: LimitsView;
  readonly links: readonly ExternalUsageLink[];
}) {
  const color = barColor(pool.driver);
  const label = providerLabel(pool.driver);
  const windows = displayLimitWindows(pool);
  const accounts = pool.accounts.length;
  const plan = accounts === 1 ? pool.accounts[0]!.plan : undefined;
  const gt = useGT();
  const m = useMessages();
  return (
    <section id={limitsSectionId(pool.driver)} className="flex scroll-mt-4 flex-col gap-2">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
          <ProviderInstanceIcon
            driverKind={pool.driver}
            displayName={label}
            indicatorBackground="var(--background)"
            className="size-5"
            iconClassName="size-4 text-foreground/80"
          />
          {label}
        </h2>
        {links.map((link) => (
          <ExternalUsageInfo key={`${link.driver}:${link.url}`} link={link} />
        ))}
        {plan ? <span className="text-xs text-muted-foreground">{plan}</span> : null}
        {accounts > 1 ? (
          <span className="text-xs text-muted-foreground tabular-nums">
            {gt`${plural(
              { count: accounts },
              {
                one: part`${{ count: accounts }} account pooled`,
                other: part`${{ count: accounts }} accounts pooled`,
              },
            )}`}
          </span>
        ) : null}
      </header>
      <SettingsGroup>
        <div className={view === "compact" ? "py-1.5" : "divide-y divide-border/50"}>
          {windows.map((window) => {
            const details =
              pool.driver === "cursor" ? cursorUsageWindowDetails(window.id, pool, m) : undefined;
            return (
              <PoolWindowRow
                key={`${window.kind}:${window.id}`}
                pool={window}
                color={color}
                now={now}
                label={details?.label}
                description={details?.description}
                view={view}
              />
            );
          })}
        </div>
        <PoolResetsRow pool={pool} now={now} view={view} />
      </SettingsGroup>
    </section>
  );
}

const SORT_OPTIONS = [
  { value: "provider", label: msg("Provider order") },
  { value: "leastLeft", label: msg("Least left first") },
  { value: "soonestReset", label: msg("Soonest reset first") },
] as const satisfies ReadonlyArray<{ readonly value: LimitsSort; readonly label: string }>;

function isLimitsSort(value: unknown): value is LimitsSort {
  return SORT_OPTIONS.some((option) => option.value === value);
}

const VIEW_OPTIONS = [
  { value: "compact", label: msg({ context: "dense layout" })`Compact` },
  { value: "detailed", label: msg({ context: "layout with more detail" })`Detailed` },
] as const satisfies ReadonlyArray<{ readonly value: LimitsView; readonly label: string | Msg }>;

function isLimitsView(value: unknown): value is LimitsView {
  return VIEW_OPTIONS.some((option) => option.value === value);
}

/**
 * Sort and layout for the Limits tab. They sit in the Usage header where the other tabs keep their
 * period. A narrow header has no room beside its filters, so there both fold into one menu.
 */
export function LimitsControls({
  view,
  sort,
  onViewChange,
  onSortChange,
  narrow = false,
}: {
  readonly view: LimitsView;
  readonly sort: LimitsSort;
  readonly onViewChange: (view: LimitsView) => void;
  readonly onSortChange: (sort: LimitsSort) => void;
  readonly narrow?: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const pickSort = (value: unknown) => {
    if (isLimitsSort(value)) onSortChange(value);
  };
  const pickView = (value: unknown) => {
    if (isLimitsView(value)) onViewChange(value);
  };
  if (narrow) {
    return (
      <Menu>
        <MenuTrigger
          render={<Button size="icon-sm" variant="ghost" />}
          aria-label={gt`Limits view`}
        >
          <SlidersHorizontalIcon aria-hidden />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuGroup>
            <MenuGroupLabel>{gt`Sort providers`}</MenuGroupLabel>
            <MenuRadioGroup value={sort} onValueChange={pickSort}>
              {SORT_OPTIONS.map((option) => (
                <MenuRadioItem key={option.value} value={option.value} closeOnClick>
                  {m(option.label)}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>
          <MenuSeparator />
          <MenuGroup>
            <MenuGroupLabel>{gt`Limits view`}</MenuGroupLabel>
            <MenuRadioGroup value={view} onValueChange={pickView}>
              {VIEW_OPTIONS.map((option) => (
                <MenuRadioItem key={option.value} value={option.value} closeOnClick>
                  {m(option.label)}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>
        </MenuPopup>
      </Menu>
    );
  }
  const sortLabel = SORT_OPTIONS.find((option) => option.value === sort)?.label;
  return (
    <>
      <Select value={sort} onValueChange={pickSort}>
        <SelectTrigger
          aria-label={gt`Sort providers`}
          size="compact"
          variant="ghost"
          className="w-auto min-w-0"
        >
          <SelectValue>{sortLabel && m(sortLabel)}</SelectValue>
        </SelectTrigger>
        <SelectPopup align="end" alignItemWithTrigger={false}>
          {SORT_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {m(option.label)}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
      <ToggleGroup
        aria-label={gt`Limits view`}
        variant="segmented"
        value={[view]}
        onValueChange={(next) => pickView(next[0])}
      >
        {VIEW_OPTIONS.map((option) => (
          <Toggle key={option.value} value={option.value}>
            {m(option.label)}
          </Toggle>
        ))}
      </ToggleGroup>
    </>
  );
}

function LimitsChecked({
  pools,
  now,
}: {
  readonly pools: readonly LimitPool[];
  readonly now: number;
}) {
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const gt = useGT();
  const m = useMessages();
  const checked = oldestCheck(pools);
  if (!checked) return null;
  return (
    <p className="text-xs text-muted-foreground tabular-nums">
      {gt`Checked ${{ time: formatUpcomingTimestamp(checked, timestampFormat, now, undefined, m) }}`}
    </p>
  );
}

export function UsageLimitsPooled({
  presentations,
  now,
  view,
  sort,
}: {
  readonly presentations: Parameters<typeof collectLimitAccounts>[0];
  readonly now: number;
  readonly view: LimitsView;
  readonly sort: LimitsSort;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const m = useMessages();
  const [segmentPopover] = useState(() => PopoverCreateHandle<SegmentPayload>());
  const segmentPopoverActions = useRef<PopoverPrimitive.Root.Actions | null>(null);
  const pools = collectLimitPools(collectLimitAccounts(presentations), now);
  const sortedPools = sortPools(pools, sort, now);
  const quotaSources = collectHttpQuotaSources(presentations);
  const notices = collectLimitNotices(presentations, m);
  const externalLinks = collectExternalUsageLinks(presentations, m);
  const unplacedLinks = externalLinks.filter(
    (link) => !pools.some((pool) => pool.driver === link.driver),
  );
  return (
    <div className="flex flex-col gap-6">
      {pools.length === 0 &&
      notices.length === 0 &&
      externalLinks.length === 0 &&
      quotaSources.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          <T>No provider on the selected environments reports subscription limits.</T>
        </p>
      ) : null}
      {pools.length > 0 ? (
        <div className="flex flex-col gap-2">
          <LimitsChecked pools={pools} now={now} />
          <ProviderSummaries pools={sortedPools} now={now} />
        </div>
      ) : null}
      {pools.length > 0 && view === "detailed" ? (
        <ResetTimeline pools={sortedPools} now={now} />
      ) : null}
      <SegmentPopoverContext value={segmentPopover}>
        {sortedPools.map((pool) => (
          <Fragment key={pool.driver}>
            <PoolSection
              pool={pool}
              now={now}
              view={view}
              links={externalLinks.filter((link) => link.driver === pool.driver)}
            />
          </Fragment>
        ))}
      </SegmentPopoverContext>
      <Popover handle={segmentPopover} actionsRef={segmentPopoverActions}>
        {({ payload }) =>
          payload ? (
            <ActiveSegmentPopover
              handle={segmentPopover}
              actions={segmentPopoverActions}
              payload={payload}
              pools={pools}
              now={now}
            />
          ) : null
        }
      </Popover>
      {quotaSources.map((source) => (
        <section key={source.key} className="space-y-3 rounded-xl border p-4">
          <h2 className="text-sm font-medium">{source.label}</h2>
          {source.quotaAccounts?.map((account) => (
            <div key={account.id} className="space-y-1">
              <h3 className="text-sm font-medium">{account.label}</h3>
              {account.windows.map((window) => {
                const remaining = remainingPercent(window);
                const reset = formatResetsIn(window, now, m);
                return (
                  <div
                    key={window.id}
                    className="flex justify-between gap-3 text-sm text-muted-foreground"
                  >
                    <span>{window.label}</span>
                    <span>
                      {showUsed
                        ? gt`${{ used: usageLimitDisplayPercent(remaining, true) }}% used`
                        : gt`${{ remaining }}% left`}
                      {reset ? ` · ${reset}` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      ))}
      {unplacedLinks.map((link) => (
        <section
          key={`${link.driver}:${link.url}`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {link.url === CHATGPT_USAGE_URL ? (
              <OpenAI className="size-5 shrink-0" aria-hidden="true" />
            ) : null}
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-medium">{link.label}</h2>
              <p className="text-xs break-words text-muted-foreground">
                {link.accounts.join(", ")}
              </p>
              <p className="max-w-xl text-xs text-muted-foreground empty:hidden">
                <ExternalUsageMessage link={link} />
              </p>
            </div>
          </div>
          <ManageUsageButton link={link} />
        </section>
      ))}
      <LimitNotices notices={notices} />
    </div>
  );
}

function LimitNotices({ notices }: { readonly notices: readonly string[] }) {
  if (notices.length === 0) return null;
  return (
    <Alert variant="warning" controlAlignment="first-line">
      <AlertTriangleIcon />
      {notices.map((notice) => (
        <AlertTitle key={notice} className="break-words">
          {notice}
        </AlertTitle>
      ))}
    </Alert>
  );
}
