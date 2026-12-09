import { useEffect, useRef } from "react";

import { createAdcodeMascot, type AdcodeMascotMood } from "./adcodeMascot.ts";
import "./adcodeMascot.css";

/**
 * Buck, the ADCode mascot, drawn by the plain-DOM module beside this file. Give `reactions`
 * and each press plays the next one, so a poked mascot does something different every time.
 */
export function AdcodeMascotView({
  mood = "idle",
  size,
  label,
  reactions,
  greet = false,
  className,
}: {
  readonly mood?: AdcodeMascotMood;
  readonly size: number;
  /** Said to a screen reader. Without one the mascot is decoration and stays silent. */
  readonly label?: string;
  readonly reactions?: readonly AdcodeMascotMood[];
  /** Wave hello once, when it first appears. */
  readonly greet?: boolean;
  readonly className?: string;
}) {
  const hostRef = useRef<HTMLSpanElement>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps a DOM-drawn mascot, its listener and timers in step with these props while mounted
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
    const interactive = label !== undefined;
    const mascot = createAdcodeMascot({
      size,
      interactive,
      mood: greet ? "greeting" : mood,
      ...(label === undefined ? {} : { label }),
    });
    host.append(mascot.element);
    let presses = 0;
    const react = () => {
      const next = reactions?.[presses % (reactions.length || 1)];
      presses += 1;
      if (next !== undefined) mascot.play(next);
    };
    if (interactive) mascot.element.addEventListener("click", react);
    const settle = greet ? window.setTimeout(() => mascot.setMood(mood), 2800) : undefined;
    return () => {
      if (settle !== undefined) window.clearTimeout(settle);
      mascot.element.removeEventListener("click", react);
      mascot.destroy();
    };
  }, [mood, size, label, reactions, greet]);

  return <span ref={hostRef} className={className} />;
}
