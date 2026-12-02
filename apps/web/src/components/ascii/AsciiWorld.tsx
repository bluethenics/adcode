"use client";

import { useMemo, useRef, type CSSProperties } from "react";
import { frameToHtml } from "./grid";
import { useFrameLoop } from "./motion";
import { MAP_REGIONS, WORLD, worldFrame } from "./world";

/** The targeting map. `selected` is a list of region ids; empty means worldwide. */
export function AsciiWorld({ selected, className }: { selected: readonly string[]; className?: string }) {
  const initial = useMemo(() => frameToHtml(worldFrame(0, selected)), [selected]);
  const shown = useRef(initial);
  const picked = useRef(selected);
  picked.current = selected;
  const ref = useFrameLoop<HTMLPreElement>(
    (elapsed) => {
      const element = ref.current;
      if (element === null) return;
      const html = frameToHtml(worldFrame(elapsed, picked.current));
      if (html === shown.current) return;
      shown.current = html;
      element.innerHTML = html;
    },
    { fps: 10, still: 1000, hoverPause: false },
  );
  const names = MAP_REGIONS.filter((region) => selected.includes(region.id)).map((region) => region.label);
  const label = names.length === 0 ? "World map: every region lit, worldwide targeting." : `World map with these regions lit: ${names.join(", ")}.`;

  return <pre ref={ref} className={["ascii", "ascii-fit", "ascii-world", className].filter(Boolean).join(" ")} style={{ "--cols": WORLD.width } as CSSProperties} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: initial }} />;
}
