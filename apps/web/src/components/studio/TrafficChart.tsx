import { ChartColumn, Eye } from "lucide";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import type { Changes } from "./demos";

const visits = [
  445, 498, 472, 608, 598, 535, 701, 672, 695, 726, 645, 562, 736, 782, 717, 875, 898, 758, 697, 725, 804,
  1020, 974, 1140, 830, 893, 931, 1215, 1150, 1396,
];
const previous = [
  380, 402, 390, 415, 442, 399, 531, 492, 568, 672, 624, 609, 540, 513, 549, 679, 634, 669, 751, 630, 627,
  737, 705, 794, 882, 770, 742, 866, 731, 953,
];
const total = (points: number[]) => points.reduce((a, b) => a + b, 0);
function filtered(points: number[], source: string, days: number) {
  return points
    .map((v, i) => {
      const direct = Math.round(v * (0.39 + 0.13 * Math.sin(i * 2.47)));
      return source === "all" ? v : source === "direct" ? direct : v - direct;
    })
    .slice(-days);
}

export function TrafficChart({ changes }: { changes: Changes }) {
  const [range, setRange] = useState(7);
  const [channel, setChannel] = useState("search");
  const [showBars, setBars] = useState(true);
  const [showCompare, setCompare] = useState(true);
  const [point, setPoint] = useState<number | null>(null);
  const days = changes.claude ? range : 30;
  const source = changes.codex ? channel : "all";
  const bars = changes.opencode && showBars,
    compare = changes.cursor && showCompare;
  const a = filtered(visits, source, days);
  const b = filtered(days === 7 ? visits.slice(0, -7) : previous, source, days);
  const high = Math.max(...a, ...(compare ? b : [])),
    low = bars ? 0 : Math.min(...a, ...(compare ? b : [])) * 0.79;
  const x = (i: number) => (bars ? (360 * (i + 0.5)) / days : (360 * i) / (days - 1));
  const y = (n: number) => Math.round(99 - (90 * (n - low)) / Math.max(high - low, 1));
  const path = (series: number[]) =>
    series.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v)).join(" ");
  const delta = Math.round((total(a) / total(b) - 1) * 100);
  const selected = Math.min(point ?? days - 1, days - 1);
  const dateValue =
    "Nov " + (31 - days + selected) + " · " + a[selected]?.toLocaleString("en-US") + " visits";
  const metric = total(a).toLocaleString("en-US");
  const pos = x(selected) / 3.6 + "%";
  return (
    <div className="live">
      <div className="between minihead">
        <span className="ac-row">
          <Icon node={Eye} className="ic" />
          Preview
        </span>
        <div className="ac-row">
          {changes.cursor && (
            <button id="compare" aria-pressed={compare} onClick={() => setCompare(!compare)}>
              Compare
            </button>
          )}
          {changes.opencode && (
            <button aria-label="Bar chart" aria-pressed={bars} onClick={() => setBars(!bars)}>
              <Icon node={ChartColumn} />
            </button>
          )}
        </div>
      </div>
      <div className="ac-chart">
        <div className="between">
          <div className="ac-row">
            <span className="ac-label">Visits</span>
            {changes.codex && (
              <select
                aria-label="Filter visits by source"
                value={source}
                onChange={(e) => setChannel(e.target.value)}
              >
                <option value="all">All</option>
                <option value="direct">Direct</option>
                <option value="search">Search</option>
              </select>
            )}
          </div>
          <div className="ac-row" id="ranges">
            {(changes.claude ? [7, 30] : [30]).map((n) => (
              <button
                key={n}
                disabled={!changes.claude}
                aria-pressed={n === days}
                onClick={() => setRange(n)}
              >
                {n}D
              </button>
            ))}
          </div>
        </div>
        <div className="between values">
          <b key={metric} className="ac-enter">
            {metric}
          </b>
          {compare && (
            <span id="flag">
              {delta > 0 ? "+" : ""}
              {delta}%
            </span>
          )}
        </div>
        <div className="plot">
          <svg
            key={[days, source, bars, compare].join("-")}
            viewBox="0 0 360 112"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="ac-ink" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#ff713b" stopOpacity=".34" />
                <stop offset="1" stopColor="#ef551e" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <path
              stroke="#383839"
              fill="none"
              d="M0 13H360M0 43H360M0 73H360M0 103H360"
              strokeDasharray="3 4"
            />
            {bars ? (
              a.map((v, i) => (
                <rect
                  fill="#ff7545"
                  key={i}
                  x={x(i) - 115.2 / days}
                  y={y(v)}
                  width={230.4 / days}
                  height={105 - y(v)}
                  rx={2}
                />
              ))
            ) : (
              <>
                <path fill="url(#ac-ink)" d={path(a) + "L360 111H0Z"} />
                <path
                  d={path(a)}
                  fill="none"
                  stroke="#ff6b34"
                  strokeWidth="2.25"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
            {compare && (
              <path
                d={path(b)}
                fill="none"
                stroke="#bcbcc2"
                strokeWidth="1.6"
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {point !== null && (
            <>
              <span className="cursor" style={{ left: pos }} />
              <output id="tip" style={{ left: "clamp(0px, calc(" + pos + " - 6.5em), 100% - 13em)" }}>
                {dateValue}
              </output>
            </>
          )}
          <input
            id="inspect"
            type="range"
            min="0"
            max={days - 1}
            value={selected}
            aria-label="Inspect sample traffic"
            aria-valuetext={dateValue}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") {
                const r = e.currentTarget.getBoundingClientRect();
                setPoint(Math.round(((e.clientX - r.left) / r.width) * (days - 1)));
              }
            }}
            onChange={(e) => setPoint(e.target.valueAsNumber)}
            onFocus={() => setPoint(selected)}
            onBlur={() => setPoint(null)}
            onPointerLeave={() => setPoint(null)}
          />
        </div>
        <div className="between ends">
          <span>Nov {31 - days}</span>
          <span>{compare ? "– – Previous " + days + " days" : ""}</span>
          <span>Nov 30</span>
        </div>
      </div>
    </div>
  );
}
