import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentIdentificationMode } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useId } from "react";

import type { AdcodeMascotMood } from "../adcode/mascot/adcodeMascot.ts";
import { AdcodeMascotView } from "../adcode/mascot/AdcodeMascotView.tsx";
import { APP_STAGE_LABEL } from "../branding";
import { resolveServerBackedAppStageLabel } from "../branding.logic";
import { primaryServerConfigAtom } from "../state/server";

export type SidebarStageBackdropVariant = "nightly" | "dev";
export type EnvironmentIdentificationPillLabel = "Dev" | "Nightly";

export function resolveSidebarStageBackdropVariant(
  stageLabel: string,
  mode: EnvironmentIdentificationMode = "artwork",
): SidebarStageBackdropVariant | null {
  if (mode === "nightly-artwork") return "nightly";
  if (mode === "dev-artwork") return "dev";
  if (mode !== "artwork") return null;
  const normalized = stageLabel.trim().toLowerCase();
  if (normalized === "nightly") return "nightly";
  if (normalized === "dev") return "dev";
  return null;
}

export function resolveEnvironmentIdentificationPillLabel(
  stageLabel: string,
): EnvironmentIdentificationPillLabel | null {
  const normalized = stageLabel.trim().toLowerCase();
  // oxlint-disable-next-line t3code/no-untranslated-copy -- release channel names
  if (normalized === "dev") return "Dev";
  // oxlint-disable-next-line t3code/no-untranslated-copy -- release channel names
  if (normalized === "nightly") return "Nightly";
  return null;
}

export function useEnvironmentStageLabel(): string {
  const primaryServerVersion =
    useAtomValue(primaryServerConfigAtom)?.environment.serverVersion ?? null;

  return resolveServerBackedAppStageLabel({
    primaryServerVersion,
    fallbackStageLabel: APP_STAGE_LABEL,
  });
}

export function useSidebarStageBackdropVariant(
  mode: EnvironmentIdentificationMode,
): SidebarStageBackdropVariant | null {
  return resolveSidebarStageBackdropVariant(useEnvironmentStageLabel(), mode);
}

/** What Buck does, in turn, each time he is poked. */
const BUCK_REACTIONS: readonly AdcodeMascotMood[] = [
  "wink",
  "dancing",
  "surprised",
  "celebrating",
  "proud",
  "earning",
];

export function SidebarStageBackdrop({ variant }: { variant: SidebarStageBackdropVariant }) {
  const gt = useGT();
  return (
    <div className="sidebar-stage-backdrop pointer-events-none absolute inset-x-0 top-0 z-0 h-20 select-none overflow-hidden">
      <div aria-hidden className="h-full w-full">
        <StageBackdropArt variant={variant} />
      </div>
      <div className="pointer-events-auto absolute right-3 top-0.5 z-0 h-11 w-11 [-webkit-app-region:no-drag]">
        <AdcodeMascotView
          size={44}
          greet
          reactions={BUCK_REACTIONS}
          label={gt`Buck, the ADCode mascot. Press for a reaction.`}
        />
      </div>
    </div>
  );
}

function StageBackdropArt({ variant }: { variant: SidebarStageBackdropVariant }) {
  return <PlaygroundArt variant={variant} />;
}

export function StageBackdropButtonArt({ variant }: { variant: SidebarStageBackdropVariant }) {
  return <PlaygroundArt variant={variant} compact />;
}

/** Four-point sparkle centred on the origin; `r` is its reach. */
const sparklePath = (r: number) =>
  `M0 ${-r}C${r * 0.12} ${-r * 0.12} ${r * 0.12} ${-r * 0.12} ${r} 0C${r * 0.12} ${r * 0.12} ${r * 0.12} ${r * 0.12} 0 ${r}C${-r * 0.12} ${r * 0.12} ${-r * 0.12} ${r * 0.12} ${-r} 0C${-r * 0.12} ${-r * 0.12} ${-r * 0.12} ${-r * 0.12} 0 ${-r}Z`;

const SPARKLES: ReadonlyArray<{ x: number; y: number; r: number; delay: number }> = [
  { x: 40, y: 9, r: 4, delay: 0 },
  { x: 96, y: 49, r: 3, delay: 0.9 },
  { x: 176, y: 8, r: 4.5, delay: 1.7 },
  { x: 232, y: 54, r: 3.4, delay: 0.4 },
  { x: 268, y: 8, r: 3.6, delay: 2.2 },
  { x: 330, y: 40, r: 4, delay: 1.2 },
  { x: 402, y: 14, r: 3.4, delay: 0.6 },
];

const COINS: ReadonlyArray<{ x: number; y: number; r: number; delay: number }> = [
  { x: 18, y: 50, r: 4.6, delay: 0.3 },
  { x: 138, y: 52, r: 4, delay: 1.4 },
  { x: 296, y: 56, r: 5.2, delay: 0.8 },
  { x: 372, y: 48, r: 5, delay: 1.9 },
];

const CONFETTI: ReadonlyArray<
  readonly [number, number, number, "pink" | "teal" | "violet" | "gold"]
> = [
  [66, 14, 1.6, "pink"],
  [124, 8, 1.3, "teal"],
  [158, 50, 1.5, "violet"],
  [204, 12, 1.4, "gold"],
  [214, 52, 1.2, "pink"],
  [254, 30, 1.5, "teal"],
  [316, 10, 1.5, "violet"],
  [350, 22, 1.3, "pink"],
  [392, 40, 1.6, "teal"],
  [430, 18, 1.4, "gold"],
  [452, 46, 1.3, "violet"],
];

/**
 * The header's backdrop: the theme's own colours with ADCode's playground drifting over them,
 * a few coins, sparkles and the `<$>` mark. Buck stands in front of it, in the sidebar.
 */
function PlaygroundArt({
  variant,
  compact = false,
}: {
  variant: SidebarStageBackdropVariant;
  compact?: boolean;
}) {
  const idPrefix = useId().replaceAll(":", "");
  const baseId = `${idPrefix}-adcode-art-base`;
  const glowId = `${idPrefix}-adcode-art-glow`;
  const goldId = `${idPrefix}-adcode-art-gold`;
  const coinId = `${idPrefix}-adcode-art-coin`;
  const softId = `${idPrefix}-adcode-art-soft`;

  return (
    <svg
      data-stage-art={variant === "nightly" ? "playground-night" : "playground"}
      className="h-full w-full"
      fill="none"
      preserveAspectRatio="xMinYMin slice"
      viewBox={compact ? "0 0 96 96" : "0 0 480 96"}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={baseId} x1="0" y1="0" x2="480" y2="96" gradientUnits="userSpaceOnUse">
          <stop style={{ stopColor: "var(--stage-art-top)" }} />
          <stop offset="0.5" style={{ stopColor: "var(--stage-art-mid)" }} />
          <stop offset="1" style={{ stopColor: "var(--stage-art-bottom)" }} />
        </linearGradient>
        <radialGradient
          id={glowId}
          cx="0"
          cy="0"
          r="1"
          gradientTransform="translate(400 6) rotate(150) scale(200 96)"
          gradientUnits="userSpaceOnUse"
        >
          <stop style={{ stopColor: "var(--adcode-art-sky)" }} stopOpacity="0.55" />
          <stop offset="1" style={{ stopColor: "var(--stage-art-bottom)" }} stopOpacity="0" />
        </radialGradient>
        <radialGradient
          id={goldId}
          cx="0"
          cy="0"
          r="1"
          gradientTransform="translate(40 96) rotate(-20) scale(190 70)"
          gradientUnits="userSpaceOnUse"
        >
          <stop style={{ stopColor: "var(--adcode-coin-mid)" }} stopOpacity="0.5" />
          <stop offset="1" style={{ stopColor: "var(--adcode-coin-mid)" }} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={coinId} x1="0" y1="0" x2="1" y2="1">
          <stop style={{ stopColor: "var(--adcode-coin-light)" }} />
          <stop offset="0.55" style={{ stopColor: "var(--adcode-coin-mid)" }} />
          <stop offset="1" style={{ stopColor: "var(--adcode-coin-dark)" }} />
        </linearGradient>
        <filter id={softId} x="-30" y="-30" width="540" height="160" filterUnits="userSpaceOnUse">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>

      <rect width="480" height="96" fill={`url(#${baseId})`} />
      <rect width="480" height="96" fill={`url(#${glowId})`} />
      <rect width="480" height="96" fill={`url(#${goldId})`} />

      <g
        filter={`url(#${softId})`}
        style={{ fill: "var(--stage-art-highlight)" }}
        fillOpacity="0.16"
      >
        <ellipse cx="90" cy="100" rx="120" ry="26" />
        <ellipse cx="330" cy="104" rx="150" ry="30" />
      </g>

      {CONFETTI.map(([cx, cy, r, tint]) => (
        <circle
          key={`${cx}-${cy}`}
          cx={cx}
          cy={cy}
          r={r}
          style={{ fill: `var(--adcode-art-${tint})` }}
          fillOpacity="0.85"
        />
      ))}

      {SPARKLES.map((sparkle) => (
        <path
          key={`${sparkle.x}-${sparkle.y}`}
          className="adcode-art-twinkle"
          d={sparklePath(sparkle.r)}
          style={{
            fill: "var(--stage-art-line)",
            transform: `translate(${sparkle.x}px, ${sparkle.y}px)`,
            animationDelay: `${sparkle.delay}s`,
          }}
        />
      ))}

      {COINS.map((coin) => (
        <g
          key={`${coin.x}-${coin.y}`}
          className="adcode-art-bob"
          style={{ animationDelay: `${coin.delay}s` }}
        >
          <circle cx={coin.x} cy={coin.y} r={coin.r} fill={`url(#${coinId})`} />
          <circle
            cx={coin.x}
            cy={coin.y}
            r={coin.r * 0.68}
            style={{ stroke: "var(--adcode-coin-shine)" }}
            strokeOpacity="0.45"
            strokeWidth="0.7"
          />
          <path
            d={`M${coin.x} ${coin.y - coin.r * 0.38}V${coin.y + coin.r * 0.38}`}
            style={{ stroke: "var(--adcode-coin-ink)" }}
            strokeLinecap="round"
            strokeWidth={coin.r * 0.26}
          />
        </g>
      ))}
    </svg>
  );
}
