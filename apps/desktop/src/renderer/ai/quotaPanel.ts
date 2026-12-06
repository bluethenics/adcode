/**
 * Usage → Coding CLIs → Quota: every Claude Code and Codex plan together - what is left now,
 * the curve ADCode recorded, the drain rate over the last hours, and when that rate would run
 * out (shared/cliQuota.ts). Choices stay for the rest of the session.
 */
import type { CliAccountView } from "../../shared/api.ts";
import { cliAccountKey, type CliAccountLimits } from "../../shared/cliLimits.ts";
import { formatResetIn } from "../../shared/cliUsage.ts";
import {
  QUOTA_SPAN_MS,
  QUOTA_WINDOW_LABEL,
  summarizeQuota,
  type QuotaFuture,
  type QuotaPoint,
  type QuotaProvider,
  type QuotaSample,
  type QuotaSummary,
  type QuotaWindow,
} from "../../shared/cliQuota.ts";
import { button, el } from "../dialogs/formDialog.ts";
import { usageSkeleton } from "./usageSkeleton.ts";

export interface QuotaPanelOptions {
  /** Null while the providers are still being asked. */
  readonly limits: readonly CliAccountLimits[] | null;
  readonly failed: boolean;
  readonly samples: readonly QuotaSample[];
  readonly accounts: readonly CliAccountView[];
  readonly now: number;
  readonly onRetry: () => void;
}

type QuotaMode = "remaining" | "drain";
const state: { provider: QuotaProvider; window: QuotaWindow; mode: QuotaMode; burn: 1 | 3 | 6; future: QuotaFuture } = {
  provider: "all", window: "weekly", mode: "remaining", burn: 6, future: "same",
};

const PROVIDER_LABEL: Readonly<Record<QuotaProvider, string>> = { all: "All", claude: "Claude Code", codex: "Codex" };
const FUTURE_LABEL: Readonly<Record<QuotaFuture, string>> = { same: "Same as now", half: "Half as much", double: "Twice as much" };
const FUTURE_RATE_TEXT: Readonly<Record<QuotaFuture, string>> = { same: "your current rate", half: "half your current rate", double: "twice your current rate" };
const SVG = "http://www.w3.org/2000/svg";

const when = (at: number): string => new Date(at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const pct = (value: number): string => `${Math.round(value).toLocaleString()}%`;

function segmented<T extends string | number>(label: string, options: readonly { value: T; text: string; disabled?: boolean }[], current: T, pick: (value: T) => void): HTMLElement {
  const group = el("div", "ad-tabs quota-segmented");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  for (const option of options) {
    const item = button(option.text, "ad-tab quota-segment", () => pick(option.value));
    item.setAttribute("role", "radio");
    item.setAttribute("aria-checked", String(option.value === current));
    item.disabled = option.disabled === true;
    group.append(item);
  }
  return group;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

/** The remaining curve: recorded points solid, the projection dashed, now and empty marked. */
function chart(summary: QuotaSummary, now: number): SVGSVGElement {
  const width = 720, height = 230, left = 48, right = 14, top = 22, bottom = 30;
  const span = QUOTA_SPAN_MS[summary.window];
  const start = now - span, end = now + span;
  const cap = Math.max(100, summary.capacity);
  const x = (at: number) => left + ((Math.min(end, Math.max(start, at)) - start) / (end - start)) * (width - left - right);
  const y = (value: number) => top + (1 - Math.max(0, Math.min(cap, value)) / cap) * (height - top - bottom);
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, class: "quota-chart", role: "img", preserveAspectRatio: "none" });
  root.setAttribute("aria-label", summary.emptyAt === null
    ? `${pct(summary.remaining)} of ${pct(summary.capacity)} left.`
    : `${pct(summary.remaining)} of ${pct(summary.capacity)} left; at this rate empty ${when(summary.emptyAt)}.`);

  const defs = svg("defs", {});
  const gradient = svg("linearGradient", { id: "quota-fill", x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient.append(svg("stop", { offset: "0%", "stop-color": "currentColor", "stop-opacity": 0.28 }), svg("stop", { offset: "100%", "stop-color": "currentColor", "stop-opacity": 0 }));
  defs.append(gradient);
  root.append(defs);

  for (const value of [0, cap / 2, cap]) {
    root.append(svg("line", { x1: left, x2: width - right, y1: y(value), y2: y(value), class: "quota-grid" }));
    const label = svg("text", { x: left - 8, y: y(value) + 4, class: "quota-axis", "text-anchor": "end" });
    label.textContent = pct(value);
    root.append(label);
  }
  // Ticks: each midnight for the weekly window, every three hours for the 5-hour one.
  const tick = new Date(start);
  if (summary.window === "weekly") { tick.setHours(24, 0, 0, 0); } else { tick.setMinutes(0, 0, 0); tick.setHours(Math.ceil((tick.getHours() + 1) / 3) * 3); }
  for (let at = tick.getTime(); at < end; at += summary.window === "weekly" ? 86_400_000 : 3 * 3_600_000) {
    root.append(svg("line", { x1: x(at), x2: x(at), y1: top, y2: height - bottom, class: "quota-grid quota-grid-day" }));
    const label = svg("text", { x: summary.window === "weekly" ? x(at + 43_200_000) : x(at), y: height - 10, class: "quota-axis", "text-anchor": "middle" });
    label.textContent = summary.window === "weekly"
      ? `${new Date(at).toLocaleDateString(undefined, { weekday: "short" })} ${new Date(at).getDate()}`
      : new Date(at).toLocaleTimeString(undefined, { hour: "numeric" });
    root.append(label);
  }

  const line = (points: readonly QuotaPoint[]) => points.map((point, index) => `${index === 0 ? "M" : "L"}${x(point.at).toFixed(1)} ${y(point.remaining).toFixed(1)}`).join(" ");
  const past = summary.history.filter((point) => point.at >= start);
  if (past.length > 1) {
    root.append(svg("path", { d: `${line(past)} L${x(past.at(-1)!.at)} ${y(0)} L${x(past[0]!.at)} ${y(0)} Z`, class: "quota-area", fill: "url(#quota-fill)" }));
    root.append(svg("path", { d: line(past), class: "quota-line" }));
  }
  if (summary.projection.length > 1) root.append(svg("path", { d: line(summary.projection), class: "quota-line quota-projection" }));

  root.append(svg("line", { x1: x(now), x2: x(now), y1: top - 6, y2: height - bottom, class: "quota-now" }));
  const nowLabel = svg("text", { x: x(now), y: top - 10, class: "quota-axis quota-now-label", "text-anchor": "middle" });
  nowLabel.textContent = "Now";
  root.append(nowLabel, svg("circle", { cx: x(now), cy: y(summary.remaining), r: 4.5, class: "quota-dot" }));

  if (summary.emptyAt !== null) {
    root.append(svg("circle", { cx: x(summary.emptyAt), cy: y(0), r: 5, class: "quota-empty-dot" }));
    const label = svg("text", { x: Math.min(width - right - 4, Math.max(left + 70, x(summary.emptyAt))), y: y(0) - 12, class: "quota-empty-label", "text-anchor": "middle" });
    label.textContent = `Empty ${when(summary.emptyAt)}`;
    root.append(label);
  }
  return root;
}

function accountRows(summary: QuotaSummary, names: ReadonlyMap<string, string>, now: number): HTMLElement {
  const list = el("ul", "quota-accounts");
  const rows = [...summary.accounts].sort((a, b) => state.mode === "drain"
    ? (b.drainPerHour ?? -1) - (a.drainPerHour ?? -1)
    : (a.remaining ?? 101) - (b.remaining ?? 101));
  for (const row of rows) {
    const item = el("li", "quota-account");
    item.dataset["cli"] = row.cli;
    const name = el("span", "quota-account-name");
    name.append(el("strong", "", names.get(row.account) ?? row.account), el("small", "", row.cli === "claude" ? "Claude Code" : "Codex"));
    item.append(name);
    if (row.remaining === null) {
      item.dataset["state"] = row.status;
      item.append(el("span", "quota-account-note", row.status === "ok" ? `No ${QUOTA_WINDOW_LABEL[summary.window].toLowerCase()} limit reported` : row.message));
      list.append(item);
      continue;
    }
    const meter = el("span", "quota-meter");
    meter.setAttribute("role", "meter");
    meter.setAttribute("aria-valuemin", "0");
    meter.setAttribute("aria-valuemax", "100");
    meter.setAttribute("aria-valuenow", String(Math.round(row.remaining)));
    meter.setAttribute("aria-label", `${names.get(row.account) ?? row.account}: ${pct(row.remaining)} left`);
    meter.dataset["level"] = row.remaining <= 10 ? "low" : row.remaining <= 30 ? "mid" : "ok";
    const fill = el("i", "");
    fill.style.width = `${row.remaining}%`;
    meter.append(fill);
    const detail = [
      row.resetsAt === null ? "reset not reported" : `resets ${formatResetIn(row.resetsAt, now)}`,
      row.drainPerHour === null ? null : `${row.drainPerHour.toFixed(1)}% an hour`,
      row.emptyAt === null ? null : `empty ${when(row.emptyAt)}`,
    ].filter((part): part is string => part !== null).join(" · ");
    item.append(meter, el("strong", "quota-account-left", `${pct(row.remaining)} left`), el("span", "quota-account-note", detail));
    if (row.emptyAt !== null) item.dataset["warn"] = "true";
    list.append(item);
  }
  return list;
}

/** The Quota section of Usage → Coding CLIs. */
export function renderQuotaPanel(options: QuotaPanelOptions): HTMLElement {
  const host = el("section", "quota");
  host.setAttribute("aria-label", "Quota");
  const paint = (): void => {
    const head = el("div", "quota-head");
    const titles = el("div", "quota-titles");
    titles.append(el("h4", "cli-usage-heading", "Quota"), el("p", "usage-panel-note", "What is left of every Claude Code and Codex plan, asked of Anthropic and OpenAI with each account's own sign-in."));
    head.append(titles);
    if (options.limits === null) {
      if (options.failed) {
        const failed = el("div", "usage-empty quota-failed");
        failed.append(el("strong", "", "The plans' limits could not be read"), el("p", "", "History below is unaffected. Check your connection, then try again."), button("Try again", "ad-btn ad-btn-tertiary", options.onRetry));
        host.replaceChildren(head, failed);
      } else {
        host.replaceChildren(head, usageSkeleton("quota", "Asking each plan for its limits"));
      }
      return;
    }
    const names = new Map(options.accounts.map((account) => [cliAccountKey(account.cli, account.id), account.label] as const));
    const probe = summarizeQuota({ limits: options.limits, samples: options.samples, provider: state.provider, window: state.window, now: options.now, burnHours: state.burn, future: state.future });
    if (!probe.windows[state.window] && probe.windows[state.window === "weekly" ? "short" : "weekly"]) state.window = state.window === "weekly" ? "short" : "weekly";
    const summary = summarizeQuota({ limits: options.limits, samples: options.samples, provider: state.provider, window: state.window, now: options.now, burnHours: state.burn, future: state.future });

    if (summary.counts.all === 0) {
      const empty = el("div", "usage-empty");
      empty.append(el("strong", "", "No Claude Code or Codex plan signed in"), el("p", "", options.limits.length === 0 ? "Sign in to Claude Code or Codex from Connect a model, and what is left of each plan shows here." : "The accounts below have no subscription sign-in. Sign in from Connect a model, then press Refresh."));
      host.replaceChildren(head, empty);
      return;
    }

    const repaint = (change: () => void) => () => { change(); paint(); };
    const filters = el("div", "ad-tabs quota-filters");
    filters.setAttribute("role", "radiogroup");
    filters.setAttribute("aria-label", "Provider");
    for (const provider of ["all", "claude", "codex"] as const) {
      if (provider !== "all" && summary.counts[provider] === 0) continue;
      const chip = button("", "ad-tab quota-filter", repaint(() => { state.provider = provider; }));
      chip.dataset["provider"] = provider;
      chip.setAttribute("role", "radio");
      chip.setAttribute("aria-checked", String(state.provider === provider));
      chip.append(el("span", "quota-filter-dot"), el("span", "", PROVIDER_LABEL[provider]), el("span", "quota-filter-count", String(summary.counts[provider])));
      filters.append(chip);
    }

    const controls = el("div", "quota-controls");
    const future = document.createElement("select");
    future.className = "ad-select quota-select";
    future.setAttribute("aria-label", "Future use");
    for (const value of ["same", "half", "double"] as const) future.append(new Option(FUTURE_LABEL[value], value, false, value === state.future));
    future.addEventListener("change", () => { state.future = future.value as QuotaFuture; paint(); });
    const labelled = (text: string, control: HTMLElement) => { const box = el("div", "quota-control"); box.append(el("span", "quota-control-label", text), control); return box; };
    controls.append(
      segmented("Show", [{ value: "remaining" as const, text: "Remaining" }, { value: "drain" as const, text: "Drain rate" }], state.mode, (value) => { state.mode = value; paint(); }),
      labelled("Window", segmented("Window", (["short", "weekly"] as const).map((value) => ({ value, text: QUOTA_WINDOW_LABEL[value], disabled: !summary.windows[value] })), state.window, (value) => { state.window = value; paint(); })),
      labelled("Burn rate", segmented("Burn rate over", ([1, 3, 6] as const).map((value) => ({ value, text: `${value}h` })), state.burn, (value) => { state.burn = value; paint(); })),
      labelled("Future use", future),
    );

    const card = el("div", "ad-card quota-card");
    card.dataset["provider"] = state.provider;
    const cardHead = el("div", "quota-card-head");
    const reporting = summary.accounts.filter((row) => row.remaining !== null).length;
    cardHead.append(el("strong", "", PROVIDER_LABEL[state.provider] === "All" ? "All plans" : PROVIDER_LABEL[state.provider]), el("span", "", `${reporting} of ${summary.accounts.length} account${summary.accounts.length === 1 ? "" : "s"} reporting · ${QUOTA_WINDOW_LABEL[state.window]}`));
    const headline = el("div", "quota-headline");
    if (state.mode === "remaining") headline.append(el("strong", "", pct(summary.remaining)), el("span", "", `of ${pct(summary.capacity)} left`));
    else headline.append(el("strong", "", summary.drainPerHour === null ? "-" : `${summary.drainPerHour.toFixed(1)}%`), el("span", "", summary.drainPerHour === null ? "an hour: not enough recorded yet" : `an hour, over the last ${state.burn} h`));
    const forecast = el("p", "quota-forecast");
    if (summary.drainPerHour === null) {
      forecast.textContent = summary.recordedSince === null
        ? "ADCode starts recording these figures now, each time it reads them. The curve, the drain rate and when it runs out appear once there are a few readings."
        : `Recorded since ${when(summary.recordedSince)}. Not enough readings in the last ${state.burn} h for a rate - try a longer burn window.`;
    } else if (summary.emptyAt !== null) {
      forecast.dataset["tone"] = "warn";
      forecast.textContent = `At ${FUTURE_RATE_TEXT[state.future]}, every plan shown runs out ${when(summary.emptyAt)}.`;
    } else {
      forecast.textContent = `At ${FUTURE_RATE_TEXT[state.future]}, the plans shown last until their resets.${summary.recordedSince === null ? "" : ` Recorded since ${when(summary.recordedSince)}.`}`;
    }
    card.append(cardHead, headline, forecast);
    if (summary.capacity > 0 && state.mode === "remaining" && (summary.history.length > 1 || summary.projection.length > 1)) card.append(chart(summary, options.now));
    card.append(accountRows(summary, names, options.now));
    host.replaceChildren(head, filters, controls, card);
  };
  paint();
  return host;
}
