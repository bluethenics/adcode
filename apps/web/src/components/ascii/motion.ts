"use client";

import { useEffect, useRef } from "react";

/**
 * When the site may animate.
 *
 * Three things stop every loop: the visitor's reduced-motion setting, the "Pause
 * animations" switch in the footer (kept in localStorage, mirrored as
 * `<html data-motion="off">`), and the animation being off screen or in a hidden tab. The
 * switch exists because these loops run for longer than five seconds, and a reader who finds
 * movement beside text distracting needs a way to stop it that is not an OS setting.
 */
export const MOTION_KEY = "adcode-motion";
export const MOTION_EVENT = "adcode-motion-change";

export function motionAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return document.documentElement.dataset["motion"] !== "off";
}

export function setMotion(on: boolean): void {
  try {
    if (on) localStorage.removeItem(MOTION_KEY);
    else localStorage.setItem(MOTION_KEY, "off");
  } catch {
    // Blocked storage: the switch still works for this page.
  }
  if (on) delete document.documentElement.dataset["motion"];
  else document.documentElement.dataset["motion"] = "off";
  window.dispatchEvent(new Event(MOTION_EVENT));
}

/**
 * Calls `draw(elapsed)` about `fps` times a second while the element is on screen and motion
 * is allowed; otherwise draws `still` once. `elapsed` only advances while running, so a loop
 * scrolled away and back resumes where it stopped instead of jumping.
 */
export function useFrameLoop<T extends HTMLElement>(draw: (elapsed: number) => void, options: { fps?: number; still?: number; hoverPause?: boolean } = {}) {
  const ref = useRef<T>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const { fps = 20, still, hoverPause = true } = options;

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const step = 1000 / fps;
    let raf = 0;
    let last = 0;
    let elapsed = 0;
    let onScreen = false;
    let hovered = false;

    const tick = (now: number) => {
      if (last === 0) last = now;
      const delta = now - last;
      if (delta >= step) {
        elapsed += Math.min(delta, 200);
        last = now;
        drawRef.current(elapsed);
      }
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    };
    const sync = () => {
      const allowed = motionAllowed();
      if (!allowed) {
        stop();
        drawRef.current(still ?? elapsed);
        return;
      }
      if (onScreen && !hovered && document.visibilityState === "visible") {
        if (raf === 0) raf = requestAnimationFrame(tick);
      } else stop();
    };

    const observer = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      sync();
    }, { rootMargin: "60px" });
    observer.observe(element);
    const enter = () => { hovered = hoverPause; sync(); };
    const leave = () => { hovered = false; sync(); };
    element.addEventListener("pointerenter", enter);
    element.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", sync);
    reduce.addEventListener("change", sync);
    window.addEventListener(MOTION_EVENT, sync);
    sync();

    return () => {
      stop();
      observer.disconnect();
      element.removeEventListener("pointerenter", enter);
      element.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", sync);
      reduce.removeEventListener("change", sync);
      window.removeEventListener(MOTION_EVENT, sync);
    };
  }, [fps, still, hoverPause]);

  return ref;
}

/**
 * Plays once when the element first scrolls into view: sets `data-in` so CSS can run a
 * one-shot animation (bars growing in steps, a diff typing in). Without JavaScript, or with
 * motion off, the element simply shows its final state.
 */
export function useInView<T extends HTMLElement>(threshold = 0.25) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    if (!motionAllowed() || !("IntersectionObserver" in window)) {
      element.dataset["in"] = "done";
      return;
    }
    element.dataset["in"] = "waiting";
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      element.dataset["in"] = "playing";
      observer.disconnect();
    }, { threshold });
    observer.observe(element);
    return () => observer.disconnect();
  }, [threshold]);
  return ref;
}
