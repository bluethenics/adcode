"use client";

import { useMemo, useRef, type CSSProperties } from "react";
import { frameToHtml, frameToText, type Frame } from "./grid";
import { useFrameLoop } from "./motion";
import {
  AUCTION_ROUND_MS,
  CHECKS_STILL_MS,
  STAGE_START_MS,
  STAGE_STILL_MS,
  auctionFrame,
  checksFrame,
  donutFrame,
  flowFrame,
  stageFrame,
} from "./scenes";

/*
 * Scenes are chosen by name, not passed as functions: the pages that show them are server
 * components, and a function cannot cross into a client component as a prop.
 */
const SCENES = {
  stage: { draw: stageFrame, start: STAGE_START_MS, still: STAGE_STILL_MS - STAGE_START_MS, fps: 24 },
  auction: { draw: auctionFrame, start: 0, still: AUCTION_ROUND_MS - 1, fps: 20 },
  checks: { draw: checksFrame, start: 0, still: CHECKS_STILL_MS, fps: 12 },
  flow: { draw: flowFrame, start: 0, still: 2400, fps: 20 },
  donut: { draw: donutFrame, start: 0, still: 900, fps: 24 },
} satisfies Record<string, { draw: (elapsed: number) => Frame; start: number; still: number; fps: number }>;

export type SceneName = keyof typeof SCENES;

/**
 * One ASCII scene in a `<pre>`. The server renders its first frame, so the picture is there
 * before any script runs; the browser then redraws it only while it is on screen.
 *
 * `label` is what a screen reader hears instead of a grid of box-drawing characters.
 */
export function AsciiScene({ scene, label, className }: { scene: SceneName; label: string; className?: string }) {
  const spec = SCENES[scene];
  const [initial, columns] = useMemo(() => {
    const frame = spec.draw(spec.start);
    return [frameToHtml(frame), Math.max(...frameToText(frame).split("\n").map((line) => line.length))] as const;
  }, [spec]);
  const shown = useRef(initial);
  const ref = useFrameLoop<HTMLPreElement>(
    (elapsed) => {
      const element = ref.current;
      if (element === null) return;
      const html = frameToHtml(spec.draw(spec.start + elapsed));
      if (html === shown.current) return;
      shown.current = html;
      element.innerHTML = html;
    },
    { fps: spec.fps, still: spec.still },
  );

  return (
    <pre
      ref={ref}
      className={["ascii", "ascii-fit", `ascii-${scene}`, className].filter(Boolean).join(" ")}
      style={{ "--cols": columns } as CSSProperties}
      role="img"
      aria-label={label}
      dangerouslySetInnerHTML={{ __html: initial }}
    />
  );
}
