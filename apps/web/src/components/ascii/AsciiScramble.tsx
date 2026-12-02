"use client";

import { useEffect, useRef } from "react";
import { motionAllowed } from "./motion";

const GLYPHS = "#%&*+=<>/\\|{}[]$@01";

/**
 * Text that decodes into place, character by character, the first time it scrolls into
 * view. The real words are in the markup from the start (and in `aria-label`), so search
 * engines, screen readers and visitors with motion off read them as they are.
 */
export function AsciiScramble({ text, className, duration = 900 }: { text: string; className?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (element === null || !motionAllowed() || !("IntersectionObserver" in window)) return;
    let raf = 0;
    const play = () => {
      const began = performance.now();
      const characters = [...text];
      const tick = (now: number) => {
        const progress = Math.min((now - began) / duration, 1);
        const settled = Math.floor(progress * characters.length);
        element.textContent = characters
          .map((character, index) => {
            if (index < settled || character === " ") return character;
            return GLYPHS[Math.floor(Math.random() * GLYPHS.length)] ?? character;
          })
          .join("");
        if (progress < 1) raf = requestAnimationFrame(tick);
        else element.textContent = text;
      };
      raf = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      play();
    }, { threshold: 0.6 });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      element.textContent = text;
    };
  }, [text, duration]);

  return (
    <span className={["ascii-scramble", className].filter(Boolean).join(" ")}>
      <span className="sr-only">{text}</span>
      <span ref={ref} aria-hidden="true">{text}</span>
    </span>
  );
}
