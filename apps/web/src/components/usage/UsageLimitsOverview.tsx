import type { ServerProvider } from "@t3tools/contracts";
import type { LimitPool } from "@t3tools/shared/usageLimits";
import { formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { TicketIcon } from "lucide-react";
import { T, part, plural, useGT, useMessages } from "gt-react";

import { usePrimarySettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { Badge } from "../ui/badge";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { barColor } from "./UsageLimits";
import {
  nextRefill,
  type PoolStatus,
  poolResetCredits,
  poolResetEvents,
  poolStatus,
  type ResetEvent,
} from "./usageLimitsAnalysis";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function limitsSectionId(driver: ServerProvider["driver"]): string {
  return `usage-limits-${driver}`;
}

export function providerLabel(driver: ServerProvider["driver"]): string {
  return providerClients.get(driver)?.label ?? String(driver);
}

const STATUS_BADGE = {
  ok: "success",
  low: "warning",
  partial: "warning",
  empty: "error",
} as const satisfies Record<PoolStatus["kind"], "success" | "warning" | "error">;

function LimitStatusBadge({ status }: { readonly status: PoolStatus }) {
  const gt = useGT();
  const text =
    status.kind === "empty"
      ? gt({ context: "usage limit status: a window is used up" })`Limited`
      : status.kind === "partial"
        ? gt({
            context: "usage limit status: some models are used up, others still work",
          })`Partly limited`
        : status.kind === "low"
          ? gt({ context: "usage limit status" })`Running low`
          : gt({ context: "usage limit status: quota left" })`Available`;
  return (
    <Badge variant={STATUS_BADGE[status.kind]} size="sm">
      {text}
    </Badge>
  );
}

/** What the status means for the window the tile shows: when it comes back, runs out, or resets. */
function LimitStatusDetail({ status, now }: { readonly status: PoolStatus; readonly now: number }) {
  const gt = useGT();
  const m = useMessages();
  if (status.kind === "empty" || status.kind === "partial") {
    return (
      <span className="text-destructive">
        {status.backAt === null
          ? gt`Used up`
          : gt`Used up · back in ${{ duration: formatDuration(status.backAt - now, m) }}`}
      </span>
    );
  }
  if (status.kind === "low" && status.runsOutAt !== null) {
    const duration = formatDuration(status.runsOutAt - now, m);
    return (
      <span className="text-warning">
        {status.window.members.length > 1
          ? gt`First account empty in ~${{ duration }} at this pace`
          : gt`Empty in ~${{ duration }} at this pace`}
      </span>
    );
  }
  const refill = status.window ? nextRefill(status.window, now) : null;
  return (
    <span className="text-muted-foreground">
      {refill
        ? gt`Resets in ${{ duration: formatDuration(refill.at - now, m) }}`
        : gt`No reset time reported`}
    </span>
  );
}

/** One provider in the summary list, laid out like a provider row on the Usage overview. */
function ProviderSummary({ pool, now }: { readonly pool: LimitPool; readonly now: number }) {
  const gt = useGT();
  const label = providerLabel(pool.driver);
  const status = poolStatus(pool, now);
  const focus = status.window;
  const { banked } = poolResetCredits(pool);
  return (
    <button
      type="button"
      aria-label={gt`Show ${{ provider: label }} limits`}
      onClick={() =>
        document
          .getElementById(limitsSectionId(pool.driver))
          ?.scrollIntoView({ block: "start", behavior: "smooth" })
      }
      className="-mx-2 flex min-w-0 cursor-pointer flex-col gap-1 rounded-md px-2 py-1.5 text-start outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="flex items-baseline justify-between gap-4">
        <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: barColor(pool.driver) }}
          />
          <ProviderInstanceIcon
            driverKind={pool.driver}
            displayName={label}
            indicatorBackground="var(--background)"
            className="size-4"
            iconClassName="size-3.5 text-foreground/80"
          />
          <span className="truncate">{label}</span>
          <LimitStatusBadge status={status} />
        </span>
        {/* A partly limited provider still has quota elsewhere, so its used-up window's 0% would mislead. */}
        {focus && status.kind !== "partial" ? (
          <span className="shrink-0 text-sm font-medium text-foreground tabular-nums">
            {gt`${{ remaining: focus.remainingPercent }}% left`}
          </span>
        ) : null}
      </span>
      {focus ? (
        <span className="text-xs text-muted-foreground tabular-nums">
          {focus.label} · <LimitStatusDetail status={status} now={now} />
        </span>
      ) : null}
      {/* Only a positive count earns a line here; the provider's section says when there is none. */}
      {banked > 0 ? (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <TicketIcon className="size-3 shrink-0" aria-hidden />
          {gt`${plural(
            { count: banked },
            {
              one: part`${{ count: banked }} reset credit banked`,
              other: part`${{ count: banked }} reset credits banked`,
            },
          )}`}
        </span>
      ) : null}
    </button>
  );
}

export function ProviderSummaries({
  pools,
  now,
}: {
  readonly pools: readonly LimitPool[];
  readonly now: number;
}) {
  return (
    <section className="grid gap-x-12 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
      {pools.map((pool) => (
        <ProviderSummary key={pool.driver} pool={pool} now={now} />
      ))}
    </section>
  );
}

// Resets cluster in the first hours and spread over days, so the axis is logarithmic in hours.
function axisPosition(ms: number, horizon: number): number {
  return Math.log1p(Math.max(0, ms) / HOUR) / Math.log1p(horizon / HOUR);
}

const TICKS = [HOUR, 6 * HOUR, DAY, 3 * DAY, 7 * DAY, 14 * DAY, 30 * DAY];

function TickLabel({ ms }: { readonly ms: number }) {
  const gt = useGT();
  return ms < DAY
    ? gt({ context: "timeline tick, hours from now" })`${{ count: ms / HOUR }}h`
    : gt({ context: "timeline tick, days from now" })`${{ count: ms / DAY }}d`;
}

function describeEvent(
  event: ResetEvent,
  now: number,
  timestampFormat: Parameters<typeof formatUpcomingTimestamp>[1],
  gt: ReturnType<typeof useGT>,
  m: ReturnType<typeof useMessages>,
): string {
  const time = formatUpcomingTimestamp(
    new Date(event.at).toISOString(),
    timestampFormat,
    now,
    undefined,
    m,
  );
  const duration = formatDuration(event.at - now, m);
  // Emails stay out of tooltips; the page redacts them until revealed.
  const account = event.account.displayName;
  if (event.kind === "credit") {
    const credits = event.banked;
    const text = gt`${plural(
      { count: credits },
      {
        one: part`${{ count: credits }} banked reset · next expires ${{ time }} (in ${{ duration }})`,
        other: part`${{ count: credits }} banked resets · next expires ${{ time }} (in ${{ duration }})`,
      },
    )}`;
    return account ? `${text} · ${account}` : text;
  }
  const label = event.window.label;
  const text =
    event.window.remainingPercent === 0
      ? gt`${{ label }} refills ${{ time }} (in ${{ duration }})`
      : gt`${{ label }} resets ${{ time }} (in ${{ duration }})`;
  return account && event.window.members.length > 1 ? `${text} · ${account}` : text;
}

function TimelineMarker({
  events,
  position,
  color,
  now,
}: {
  readonly events: readonly ResetEvent[];
  readonly position: number;
  readonly color: string;
  readonly now: number;
}) {
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const gt = useGT();
  const m = useMessages();
  const lines = [
    ...new Set(events.map((event) => describeEvent(event, now, timestampFormat, gt, m))),
  ];
  const credit = events.every((event) => event.kind === "credit");
  const refills = events.some(
    (event) => event.kind === "window" && event.window.remainingPercent === 0,
  );
  return (
    <SharedTooltipTrigger
      render={
        <span
          role="img"
          tabIndex={0}
          aria-label={lines.join("; ")}
          className="absolute top-1/2 flex size-4 -translate-x-1/2 -translate-y-1/2 cursor-default items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          style={{ left: `${position * 100}%` }}
        />
      }
      label={
        <span className="flex flex-col gap-0.5 tabular-nums">
          {lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </span>
      }
    >
      {credit ? (
        <TicketIcon aria-hidden className="size-3.5 text-foreground" />
      ) : (
        <span
          aria-hidden
          className={cn("rounded-full", refills ? "size-3 border-2 bg-background" : "size-2.5")}
          style={refills ? { borderColor: color } : { backgroundColor: color }}
        />
      )}
    </SharedTooltipTrigger>
  );
}

/** Groups markers that would overlap on the axis into one with every event in its tooltip. */
function clusterEvents(events: readonly ResetEvent[], now: number, horizon: number) {
  const clusters: { position: number; events: ResetEvent[] }[] = [];
  for (const event of events) {
    const position = axisPosition(event.at - now, horizon);
    const last = clusters.at(-1);
    if (last && position - last.position < 0.025) last.events.push(event);
    else clusters.push({ position, events: [event] });
  }
  return clusters;
}

export function ResetTimeline({
  pools,
  now,
}: {
  readonly pools: readonly LimitPool[];
  readonly now: number;
}) {
  const gt = useGT();
  const lanes = pools
    .map((pool) => ({ pool, events: poolResetEvents(pool, now) }))
    .filter((lane) => lane.events.length > 0);
  if (lanes.length === 0) return null;
  const farthest = Math.max(...lanes.flatMap((lane) => lane.events.map((event) => event.at - now)));
  const horizon = Math.min(35 * DAY, Math.max(DAY, farthest * 1.05));
  const ticks = TICKS.filter((tick) => tick <= horizon);
  return (
    <section aria-label={gt`Upcoming resets`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="text-sm font-medium text-foreground">
          <T>Upcoming resets</T>
        </h2>
        <span className="ms-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="size-2 rounded-full bg-muted-foreground" />
            <T>Window resets</T>
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="size-2.5 rounded-full border-2 border-muted-foreground" />
            <T>Used-up window refills</T>
          </span>
          <span className="inline-flex items-center gap-1">
            <TicketIcon aria-hidden className="size-3" />
            <T>Banked reset expires</T>
          </span>
        </span>
      </div>
      <div className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5">
        {lanes.map(({ pool, events }) => {
          const color = barColor(pool.driver);
          return (
            <div key={pool.driver} className="contents">
              <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                <ProviderInstanceIcon
                  driverKind={pool.driver}
                  displayName={providerLabel(pool.driver)}
                  indicatorBackground="var(--background)"
                  className="size-4"
                  iconClassName="size-3.5 text-foreground/80"
                />
                <span className="truncate">{providerLabel(pool.driver)}</span>
              </span>
              <div className="relative mx-2 h-6">
                <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-border" />
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    aria-hidden
                    className="absolute inset-y-1 w-px bg-border/60"
                    style={{ left: `${axisPosition(tick, horizon) * 100}%` }}
                  />
                ))}
                {clusterEvents(events, now, horizon).map((cluster) => (
                  <TimelineMarker
                    key={cluster.events[0]!.at}
                    events={cluster.events}
                    position={cluster.position}
                    color={color}
                    now={now}
                  />
                ))}
              </div>
            </div>
          );
        })}
        <span />
        <div aria-hidden className="relative mx-2 h-4 text-2xs text-muted-foreground tabular-nums">
          <span className="absolute left-0">
            <T context="timeline start">Now</T>
          </span>
          {ticks.map((tick) => {
            const position = axisPosition(tick, horizon);
            return (
              <span
                key={tick}
                className={cn(
                  "absolute whitespace-nowrap",
                  position > 0.94 ? "-translate-x-full" : "-translate-x-1/2",
                )}
                style={{ left: `${position * 100}%` }}
              >
                <TickLabel ms={tick} />
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
}
