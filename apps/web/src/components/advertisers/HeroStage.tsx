"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide";
import { Icon } from "@/components/Icon";
import { SponsoredToastPreview, type PreviewTheme } from "@/components/SponsoredToastPreview";
import { HERO_EXAMPLES } from "@/lib/advertiserExamples";
import { showcase } from "@/lib/showcase";

/* The editor's own timing: the card enters, counts at four seconds on screen, leaves at eight. */
const COUNT_MS = 4_400;
const LEAVE_MS = 8_400;
const NEXT_MS = 9_100;

/**
 * The hero picture: ADCode itself (the real screenshot, in the visitor's theme) with the
 * real sponsored card arriving in its corner, at its real size, hanging over the window's
 * edge so it reads at a glance.
 *
 * The card plays the editor's timeline: it slides in, its timer drains, and at four
 * seconds on screen it is marked as a verified view, the moment an advertiser starts
 * paying. Then the next example arrives. It runs only while the hero is on screen, and
 * for anyone who asked for less motion it is one still card, already counted.
 */
export function HeroStage() {
  const root = useRef<HTMLElement | null>(null);
  const [at, setAt] = useState(0);
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<"showing" | "counted" | "leaving">("showing");
  const [playing, setPlaying] = useState(false);
  // Unknown until the browser says which theme the site is in; the card waits for it.
  const [theme, setTheme] = useState<PreviewTheme | null>(null);

  // The card follows the site's theme, as the screenshot does.
  useEffect(() => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const chosen = document.documentElement.dataset["theme"];
      setTheme(chosen === "light" || chosen === "dark" ? chosen : dark.matches ? "dark" : "light");
    };
    sync();
    const watch = new MutationObserver(sync);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    dark.addEventListener("change", sync);
    return () => {
      watch.disconnect();
      dark.removeEventListener("change", sync);
    };
  }, []);

  // Plays only on screen, and never for reduced motion.
  useEffect(() => {
    const element = root.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (element === null || still.matches) {
      setPhase("counted");
      return;
    }
    let was = false;
    const observer = new IntersectionObserver(([entry]) => {
      const visible = entry?.isIntersecting === true;
      if (visible === was) return;
      was = visible;
      setPlaying(visible);
      // Coming back into view starts the card again from its entrance.
      if (visible) {
        setPhase("showing");
        setRun((count) => count + 1);
      }
    }, { threshold: 0.35 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timers = [
      window.setTimeout(() => setPhase("counted"), COUNT_MS),
      window.setTimeout(() => setPhase("leaving"), LEAVE_MS),
      window.setTimeout(() => {
        setAt((index) => (index + 1) % HERO_EXAMPLES.length);
        setPhase("showing");
        setRun((count) => count + 1);
      }, NEXT_MS),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [playing, run]);

  const card = HERO_EXAMPLES[at] ?? HERO_EXAMPLES[0];

  return (
    <figure className="adv-stage" ref={root}>
      <div className="adv-stage-shot">
        {/* eslint-disable-next-line @next/next/no-img-element -- real ADCode 3.0 desktop screenshot. */}
        <img className="adv-shot-light" src={showcase.light.poster} width={showcase.light.width} height={showcase.light.height} alt="ADCode 3.0 desktop workspace where your sponsored card appears" fetchPriority="high" />
        {/* eslint-disable-next-line @next/next/no-img-element -- real ADCode 3.0 desktop screenshot. */}
        <img className="adv-shot-dark" src={showcase.dark.poster} width={showcase.dark.width} height={showcase.dark.height} alt="ADCode 3.0 desktop workspace where your sponsored card appears" fetchPriority="high" />
      </div>
      <div className="adv-stage-card" data-phase={phase} data-ready={theme !== null || undefined}>
        <p className="adv-stage-count" aria-hidden={phase !== "counted"}>
          <Icon node={Check} size={13} strokeWidth={2.4} />
          Verified view, 4 s on screen
        </p>
        <SponsoredToastPreview
          key={run}
          brand={card.brand}
          headline={card.headline}
          body={card.body}
          logo={null}
          theme={theme ?? "dark"}
          animate={playing}
        />
      </div>
      <figcaption>Your card, at its real size, in the corner of the editor. It bills only after four seconds on screen in a focused window. Example brands.</figcaption>
    </figure>
  );
}
