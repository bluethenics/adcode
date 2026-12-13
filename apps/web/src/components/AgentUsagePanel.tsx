"use client";

/**
 * Admin > Analytics > Agents and providers: how ADCode 3.x is used across every install that
 * shares anonymous usage stats - which coding agents and models people run, how many requests
 * and tokens go through them, which features and agent tools they use - with a post to share.
 *
 * Figures are daily totals from the app's product analytics (services/api productAnalytics.ts).
 * People are counted by hashed install id, never by account.
 */
import { useMemo, useState } from "react";
import { RefreshStamp } from "@/components/RefreshStamp";
import { TimeChart } from "@/components/charts/TimeChart";
import { seriesColor } from "@/components/charts/palette";
import { ChartSkeleton, InsightEmpty, InsightProblem, InsightStat, Loading, RangeSelect, StatSkeleton, TableSkeleton, useInsightResource } from "@/components/AdminInsightsUI";
import { compact, count, presetRange, rangeLabel, type RangePreset } from "@/lib/adminInsights";
import { xIntentUrl } from "@/lib/growth";
import { providerLabel, type ProductNamedCount, type ProductUsageSummary } from "@adcode/api/src/productAnalytics.ts";

type Summary = ProductUsageSummary;
type Named = ProductNamedCount;

const REQUEST_KINDS: Record<string, string> = { user: "Asked by a person", scheduled: "Scheduled task", t3_child: "Delegated to a sub-agent", provider_continuation: "Agent continued on its own", unknown: "Unknown" };

function Bars({ rows, label, empty, valueLabel = "Count", failures = false }: { rows: readonly Named[]; label: string; empty: string; valueLabel?: string; failures?: boolean }) {
  if (rows.length === 0) return <p className="lede">{empty}</p>;
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className="ai-token-table-scroll" role="region" tabIndex={0} aria-label={label}>
      <table className="table">
        <thead><tr><th>{label}</th><th>{valueLabel}</th><th>Share</th>{failures && <th>Failed</th>}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td><code>{row.name}</code></td>
              <td>{count(row.count)}</td>
              <td>{total === 0 ? "-" : `${Math.round((row.count / total) * 1000) / 10}%`}</td>
              {failures && <td>{count(row.failures)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InstallTable({ rows, label }: { rows: Summary["platforms"]; label: string }) {
  if (rows.length === 0) return <p className="lede">Nothing reported yet.</p>;
  return (
    <div className="ai-token-table-scroll" role="region" tabIndex={0} aria-label={label}>
      <table className="table">
        <thead><tr><th>{label}</th><th>Installs</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.name}><td>{row.name}</td><td>{count(row.installs)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function SharePost({ post }: { post: string }) {
  const [text, setText] = useState(post);
  const [copied, setCopied] = useState(false);
  if (post === "") return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className="website-analytics-card growth-share" aria-labelledby="agent-share-heading">
      <h2 id="agent-share-heading">Share on X and socials</h2>
      <p className="website-analytics-note">Aggregate numbers only. Edit freely before posting.</p>
      <div className="growth-share-post">
        <label htmlFor="agent-post">Post text</label>
        <textarea id="agent-post" value={text} rows={9} onChange={(event) => setText(event.target.value)} />
        <small>{text.length} / 280 characters</small>
        <div className="growth-share-actions">
          <button type="button" className="btn btn-small" onClick={() => void copy()} aria-live="polite">{copied ? "Copied" : "Copy text"}</button>
          <a className="btn btn-small btn-primary" href={xIntentUrl(text)} target="_blank" rel="noreferrer">Post on X</a>
        </div>
      </div>
    </section>
  );
}

export function AgentUsagePanel() {
  const [preset, setPreset] = useState<RangePreset>("30");
  const days = Number(preset);
  const range = useMemo(() => presetRange(days, Date.now()), [days]);
  const data = useInsightResource<Summary>(`/admin/product-usage?days=${days}`);
  const summary = data.value;
  const kinds = useMemo(() => (summary?.requestKinds ?? []).map((row) => ({ ...row, name: REQUEST_KINDS[row.name] ?? row.name })), [summary]);

  return (
    <section aria-label="Agents and providers">
      <div className="insight-toolbar">
        <div className="insight-toolbar-group"><RangeSelect value={preset} onChange={setPreset} /></div>
        <div className="insight-toolbar-group">
          <RefreshStamp asOf={data.asOf} refreshing={data.refreshing} fromCache={data.fromCache} onRefresh={() => void data.refresh()} />
        </div>
      </div>
      <p className="insight-range"><strong>{rangeLabel(range)}</strong>. From ADCode 3.x installs that share anonymous usage stats. No prompts, code, file paths or accounts are ever sent.</p>
      {data.failure !== null && <InsightProblem {...data.failure} onRetry={() => void data.refresh()} fills="These figures come from the product usage tables that migration 20261213120000 adds. Once it is applied, every ADCode 3.x install that shares usage stats reports into them." />}
      {summary === null && data.failure === null && <Loading label="Loading agent usage"><StatSkeleton count={8} /><ChartSkeleton /><TableSkeleton rows={6} columns={7} /></Loading>}
      {summary !== null && summary.totals.turns === 0 && summary.totals.requests === 0 && summary.totals.activeInstalls === 0 && (
        <InsightEmpty>No ADCode 3.x usage stats in this range yet. Installs report as soon as they run a release that sends them.</InsightEmpty>
      )}
      {summary !== null && (summary.totals.turns > 0 || summary.totals.requests > 0 || summary.totals.activeInstalls > 0) && <>
        <dl className="insight-stats">
          <InsightStat label="Active installs" value={count(summary.totals.activeInstalls)} note={` ${count(summary.totals.averageDailyInstalls)} on an average day`} />
          <InsightStat label="Messages sent" value={count(summary.totals.turns)} note=" by people, all surfaces" />
          <InsightStat label="Agent requests" value={count(summary.totals.requests)} note=" finished, every provider" />
          <InsightStat label="New threads" value={count(summary.totals.threads)} />
          <InsightStat label="Tokens in" value={compact(summary.totals.inputTokens)} note={` ${compact(summary.totals.cachedInputTokens)} from cache`} />
          <InsightStat label="Tokens out" value={compact(summary.totals.outputTokens)} note={` ${compact(summary.totals.reasoningTokens)} reasoning`} />
          <InsightStat label="Delegated tasks" value={count(summary.totals.delegatedTasks)} />
          <InsightStat label="Agent tool failures" value={count(summary.totals.toolFailures)} />
        </dl>
        <section className="insight-card">
          <header><div><h2>Installs, messages and requests per day</h2><p>UTC days. Installs are distinct hashed install ids that day.</p></div></header>
          <TimeChart days={summary.daily.map((day) => day.day)} series={[
            { label: "Agent requests", color: seriesColor(0), values: summary.daily.map((day) => day.requests) },
            { label: "Messages", color: seriesColor(1), values: summary.daily.map((day) => day.turns) },
            { label: "Installs", color: seriesColor(2), values: summary.daily.map((day) => day.installs) },
          ]} summary={`${summary.totals.requests} agent requests from ${summary.totals.activeInstalls} installs.`} />
        </section>
        <section className="insight-card">
          <header><div><h2>Tokens per day</h2><p>Input plus output across every provider.</p></div></header>
          <TimeChart days={summary.daily.map((day) => day.day)} area series={[{ label: "Tokens", color: seriesColor(0), values: summary.daily.map((day) => day.tokens), format: (v) => compact(v) }]} summary={`${compact(summary.totals.inputTokens + summary.totals.outputTokens)} tokens.`} />
        </section>
        <h2>Providers</h2>
        <p className="lede">Every coding agent people run through ADCode, by finished request. Installs counts each install that used the provider at least once in the range.</p>
        {summary.providers.length === 0 ? <p className="lede">No finished agent requests yet.</p> : (
          <div className="ai-token-table-scroll" role="region" tabIndex={0} aria-label="Providers">
            <table className="table">
              <thead><tr><th>Provider</th><th>Requests</th><th>Share</th><th>Installs</th><th>Tokens in</th><th>Tokens out</th><th>Avg time</th><th>Failed</th></tr></thead>
              <tbody>
                {summary.providers.map((row) => (
                  <tr key={row.provider}>
                    <td>{providerLabel(row.provider)}</td>
                    <td>{count(row.requests)}</td>
                    <td>{row.share}%</td>
                    <td>{count(row.installs)}</td>
                    <td>{compact(row.inputTokens)}</td>
                    <td>{compact(row.outputTokens)}</td>
                    <td>{row.averageSeconds === null ? "-" : `${row.averageSeconds}s`}</td>
                    <td>{row.failureRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <h2>Models</h2>
        <p className="lede">Catalog model ids; a model outside a provider&apos;s own list shows as <code>custom:&lt;provider&gt;</code>.</p>
        {summary.models.length === 0 ? <p className="lede">No models reported yet.</p> : (
          <div className="ai-token-table-scroll" role="region" tabIndex={0} aria-label="Models">
            <table className="table">
              <thead><tr><th>Model</th><th>Provider</th><th>Requests</th><th>Share</th><th>Tokens in</th><th>Tokens out</th></tr></thead>
              <tbody>
                {summary.models.map((row) => (
                  <tr key={`${row.provider}:${row.model}`}>
                    <td><code>{row.model || "not reported"}</code></td>
                    <td>{providerLabel(row.provider)}</td>
                    <td>{count(row.requests)}</td>
                    <td>{row.share}%</td>
                    <td>{compact(row.inputTokens)}</td>
                    <td>{compact(row.outputTokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <SharePost key={summary.post} post={summary.post} />
        <h2>Who asked</h2>
        <Bars rows={kinds} label="Request kind" valueLabel="Requests" empty="Nothing yet." />
        <h2>Where messages come from</h2>
        <Bars rows={summary.surfaces} label="App" valueLabel="Messages" empty="Nothing yet." />
        <h2>Features</h2>
        <Bars rows={summary.features} label="Feature" valueLabel="Uses" empty="No feature use reported yet." />
        <h2>Agent tools</h2>
        <p className="lede">Hand-offs between agents and every failed ADCode tool call; successful ordinary calls are not reported.</p>
        <Bars rows={summary.tools} label="Tool" valueLabel="Calls" failures empty="No tool reports yet." />
        <h2>New threads by workspace</h2>
        <Bars rows={summary.workspaces} label="Workspace" valueLabel="Threads" empty="Nothing yet." />
        <h2>Platforms and versions</h2>
        <InstallTable rows={summary.platforms} label="Platform" />
        <InstallTable rows={summary.versions} label="App version" />
      </>}
    </section>
  );
}
