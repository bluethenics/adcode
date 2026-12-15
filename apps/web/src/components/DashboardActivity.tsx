import { Donut } from "./charts/Donut";
import { StackedBars } from "./charts/StackedBars";
import { TimeChart } from "./charts/TimeChart";
import { seriesColor } from "./charts/palette";
import { calendar } from "./earningsMath";
import type { ActivityView } from "../lib/api";

const duration = (ms: number): string => {
  if (ms > 0 && ms < 1_000) return "<1s";
  if (ms > 0 && ms < 60_000) return `${Math.floor(ms / 1_000)}s`;
  const total = Math.round(ms / 60_000);
  return total < 60 ? `${total}m` : `${Math.floor(total / 60)}h ${total % 60}m`;
};

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="ios-tile">
      <span className="ios-tile-label">{label}</span>
      <span className="ios-tile-value">{value}</span>
      <span className="ios-tile-hint">{hint}</span>
    </div>
  );
}

export function DashboardActivity({ activity }: { activity: ActivityView | null }) {
  return (
    <section className="workspace-section" id="activity" aria-labelledby="activity-title">
      <h2 className="workspace-section-title" id="activity-title">Coding activity</h2>
      {activity === null ? (
        <p className="field-hint">Activity is unavailable. Refresh to try again.</p>
      ) : activity.days.length === 0 ? (
        <div className="empty">
          <h3>No activity shared in the last 30 days</h3>
          <p>To share session counts and active time, turn on Help improve ADCode in Settings → ADCode account on your computer.</p>
        </div>
      ) : (
        <ActivityCharts activity={activity} />
      )}
    </section>
  );
}

function ActivityCharts({ activity }: { activity: ActivityView }) {
  const { totals } = activity;
  const days = calendar(30);
  const byDay = new Map(activity.days.map((row) => [row.day, row]));
  const values = (key: "manualChars" | "agentChars" | "activeMs" | "filesTouched") =>
    days.map((day) => byDay.get(day)?.[key] ?? 0);

  // 3.1 sends sessions and active time. Older editors also reported editing counters.
  const editing = totals.manualChars + totals.agentChars > 0;
  const files = values("filesTouched");
  const hasFiles = files.some((count) => count > 0);
  const proposals = totals.acceptedEdits + totals.rejectedEdits > 0;

  return (
    <>
      <section className="ios-card">
        <header className="ios-card-head">
          <h2>Time in ADCode</h2>
          <p>Last 30 days, including today. Days start at midnight UTC.</p>
        </header>
        <div className="ios-tiles ios-tiles-tight">
          <Tile label="Sessions" value={totals.sessions.toLocaleString("en-US")} hint="Times you opened ADCode" />
          <Tile label="Active time" value={duration(totals.activeMs)} hint="Time working in the editor" />
        </div>
        {totals.activeMs > 0 && (
          <TimeChart
            days={days}
            height={200}
            summary="Active minutes in ADCode per day, over the last 30 days."
            series={[{ label: "Active minutes", color: seriesColor(0), values: values("activeMs").map((ms) => ms / 60_000), format: (minutes) => duration(Math.round(minutes * 60_000)) }]}
          />
        )}
      </section>

      {(editing || proposals || hasFiles) && (
        <p className="field-hint">The editing figures below include only reports from earlier versions that counted edits. ADCode 3.1 reports sessions and active time here.</p>
      )}

      {(editing || proposals) && (
        <div className={editing && proposals ? "ios-split" : undefined}>
          {editing && (
            <section className="ios-card">
              <header className="ios-card-head">
                <h2>Who wrote it</h2>
                <p>Characters over the last 30 days.</p>
              </header>
              <Donut
                summary={`${totals.agentPercent}% of characters written by the AI agent.`}
                centerValue={`${100 - (totals.agentPercent ?? 0)}%`}
                centerLabel="by hand"
                slices={[
                  { label: "You typed", value: totals.manualChars, display: totals.manualChars.toLocaleString("en-US") },
                  { label: "AI agent wrote", value: totals.agentChars, display: totals.agentChars.toLocaleString("en-US") },
                ]}
              />
            </section>
          )}
          {proposals && (
            <section className="ios-card">
              <header className="ios-card-head"><h2>Agent proposals</h2></header>
              <div className="ios-tiles ios-tiles-tight">
                <Tile label="Accepted" value={totals.acceptedEdits.toLocaleString("en-US")} hint="Changes you applied" />
                <Tile label="Rejected" value={totals.rejectedEdits.toLocaleString("en-US")} hint="Changes you declined" />
              </div>
            </section>
          )}
        </div>
      )}
      {editing && (
        <section className="ios-card">
          <header className="ios-card-head"><h2>Characters written each day</h2></header>
          <StackedBars
            days={days}
            height={210}
            summary="Characters written per day, split between you and the AI agent."
            series={[
              { label: "You typed", color: seriesColor(0), values: values("manualChars") },
              { label: "AI agent wrote", color: seriesColor(1), values: values("agentChars") },
            ]}
          />
        </section>
      )}
      {hasFiles && (
        <section className="ios-card">
          <header className="ios-card-head"><h2>Files touched</h2></header>
          <TimeChart
            days={days}
            height={200}
            summary="Files touched per day, over 30 days."
            series={[{ label: "Files touched", color: seriesColor(2), values: files }]}
          />
        </section>
      )}
      <p className="field-hint">Activity reports contain counts and durations. They exclude file names, paths, prompts and code.</p>
    </>
  );
}
