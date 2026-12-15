"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MOTION_EVENT, MOTION_KEY, motionAllowed, setMotion } from "./motion";

/** Runs in <head>, before paint, so a visitor who paused animations never sees one start. */
export const MOTION_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(MOTION_KEY)})==="off")document.documentElement.dataset.motion="off"}catch(e){}`;

/**
 * Sections marked `data-reveal` rise into place as they scroll into view, on every page.
 *
 * Progressive: nothing is hidden until this has run, anything already on screen at that
 * moment is marked revealed first (so the top of the page never blinks), and with motion off
 * every section simply stays put.
 */
export function SiteMotion() {
  const pathname = usePathname();

  useEffect(() => {
    if (!motionAllowed() || !("IntersectionObserver" in window)) return;
    const root = document.documentElement;
    const targets = [...document.querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed])")];
    const fold = window.innerHeight * 0.92;
    for (const target of targets) if (target.getBoundingClientRect().top < fold) target.dataset["revealed"] = "";
    root.dataset["revealReady"] = "";
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset["revealed"] = "";
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    let live = true;
    const watch = (target: HTMLElement) => { if (live && !("revealed" in target.dataset)) observer.observe(target); };
    for (const target of targets) watch(target);
    // A page that streams in after this runs (behind loading.tsx, or on a client-side
    // navigation) brings its sections later; without this they would stay hidden. They are
    // picked up once the browser is idle, by when React has normally hydrated them, so
    // marking one revealed does not trip a hydration warning.
    const idle = (run: () => void) => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(run, { timeout: 500 }) : setTimeout(run, 150));
    const late = new MutationObserver((records) => {
      const found: HTMLElement[] = [];
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.matches("[data-reveal]")) found.push(node);
          found.push(...node.querySelectorAll<HTMLElement>("[data-reveal]"));
        }
      }
      if (found.length > 0) idle(() => { for (const target of found) if (target.isConnected) watch(target); });
    });
    late.observe(document.body, { childList: true, subtree: true });
    return () => {
      live = false;
      observer.disconnect();
      late.disconnect();
      delete root.dataset["revealReady"];
    };
  }, [pathname]);

  return null;
}

/** The footer's "Pause animations" switch. */
export function MotionSwitch() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => setOn(document.documentElement.dataset["motion"] !== "off");
    read();
    window.addEventListener(MOTION_EVENT, read);
    return () => window.removeEventListener(MOTION_EVENT, read);
  }, []);
  return (
    <button type="button" className="motion-switch" aria-pressed={!on} onClick={() => setMotion(!on)}>
      <span aria-hidden="true">{on ? "||" : "|>"}</span>
      {on ? "Pause animations" : "Play animations"}
    </button>
  );
}
