"use client";

import { useEffect, useRef } from "react";
import { MOTION_EVENT, motionAllowed } from "./motion";

const RAMP = " .:-=+*#%@";
const CODE = "{}()<>[];=+-*/&|!?$#@01";

/**
 * A quiet field of characters behind a section: a slow interference pattern drawn with a
 * density ramp, with the odd code glyph flickering through. Decoration only, so it is
 * `aria-hidden`, sits under the content, draws at 12 frames a second and stops when it
 * leaves the screen. With motion off it draws one still frame.
 */
export function AsciiField({ className, density = 1 }: { className?: string; density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (canvas === null || canvas === undefined || context === null || context === undefined) return;
    let raf = 0;
    let last = 0;
    let time = 0;
    let onScreen = false;
    let cell = 14;
    let columns = 0;
    let rows = 0;
    let color = "rgba(128,128,128,.5)";
    let accent = "rgba(104,214,177,.6)";

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      cell = width < 640 ? 12 : 14;
      columns = Math.ceil(width / (cell * 0.62));
      rows = Math.ceil(height / cell);
      const style = getComputedStyle(canvas);
      color = style.color || color;
      accent = style.outlineColor || color;
      draw();
    };

    const draw = () => {
      const { width, height } = canvas.getBoundingClientRect();
      context.clearRect(0, 0, width, height);
      context.font = `${cell}px ui-monospace, Menlo, Consolas, monospace`;
      context.textBaseline = "top";
      const step = width / columns;
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const x = column / columns;
          const y = row / rows;
          const wave = Math.sin(x * 9 * density + time * 0.7) + Math.sin(y * 7 + time * 0.45) + Math.sin((x + y) * 6 - time * 0.3);
          const level = (wave + 3) / 6;
          const index = Math.floor(level * level * (RAMP.length - 1));
          let glyph = RAMP[index] ?? " ";
          if (glyph === " ") continue;
          const flicker = Math.sin(column * 12.9898 + row * 78.233 + Math.floor(time * 2)) * 43758.5453;
          const lucky = flicker - Math.floor(flicker) > 0.985;
          if (lucky) glyph = CODE[(column * 7 + row * 3) % CODE.length] ?? glyph;
          context.fillStyle = lucky ? accent : color;
          context.globalAlpha = lucky ? 0.9 : 0.25 + level * 0.55;
          context.fillText(glyph, column * step, row * cell);
        }
      }
      context.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (now - last >= 1000 / 12) {
        time += Math.min(last === 0 ? 0 : now - last, 200) / 1000;
        last = now;
        draw();
      }
      raf = requestAnimationFrame(tick);
    };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; };
    const sync = () => {
      if (onScreen && motionAllowed() && document.visibilityState === "visible") {
        if (raf === 0) raf = requestAnimationFrame(tick);
      } else {
        stop();
        draw();
      }
    };

    const observer = new IntersectionObserver((entries) => { onScreen = entries.some((entry) => entry.isIntersecting); sync(); });
    observer.observe(canvas);
    const sizer = new ResizeObserver(resize);
    sizer.observe(canvas);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const scheme = new MutationObserver(resize);
    scheme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", sync);
    reduce.addEventListener("change", sync);
    window.addEventListener(MOTION_EVENT, sync);
    resize();

    return () => {
      stop();
      observer.disconnect();
      sizer.disconnect();
      scheme.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduce.removeEventListener("change", sync);
      window.removeEventListener(MOTION_EVENT, sync);
    };
  }, [density]);

  return <canvas ref={ref} className={["ascii-field", className].filter(Boolean).join(" ")} aria-hidden="true" />;
}
