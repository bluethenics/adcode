"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Expand,
  FileCode,
  GitBranch,
  Pause,
  Play,
  Shrink,
  Undo2,
} from "lucide";
import { HomeCtas } from "@/components/HomeCtas";
import { Icon } from "@/components/Icon";
import { Mark } from "@/components/Mark";
import { MOTION_EVENT, motionAllowed } from "@/components/ascii/motion";
import type { HeroLead } from "@/lib/siteHome";
import { AgentPad } from "./AgentPad";
import { ProviderStrip } from "./ProviderStrip";
import { TrafficChart } from "./TrafficChart";
import { demos, type Changes } from "./demos";

const stops = [0, 1200, 2460, 4140, 5850] as const;

export function Studio({ lead }: { lead: HeroLead }) {
  const [active, setActive] = useState(0);
  const [changes, setChanges] = useState<Changes>({
    claude: false,
    codex: false,
    cursor: false,
    opencode: false,
  });
  const [focus, setFocus] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const desk = useRef<HTMLElement>(null);
  const tour = useRef<HTMLButtonElement>(null);
  const clock = useRef(0);
  const item = demos[active] ?? demos[0];
  const applied = changes[item.icon];
  const running = playing || elapsed > 0;
  const label = playing ? "Pause" : running ? "Resume" : "Run";
  const phase = stops.filter((t) => elapsed >= t).length - 1;

  function select(index: number) {
    setPlaying(false);
    setElapsed(0);
    setActive(index);
  }
  function apply(value: boolean) {
    setChanges((current) => ({ ...current, [item.icon]: value }));
  }
  function advance(ms: number) {
    if (ms >= stops[2] && !applied) apply(true);
    if (ms >= stops[4]) {
      setPlaying(false);
      setElapsed(0);
    } else setElapsed(ms);
  }
  function pause() {
    setElapsed(Math.max(1, Math.min(stops[4] - 1, performance.now() - clock.current)));
    setPlaying(false);
  }
  function play(useKeyboard: boolean) {
    if (playing) {
      pause();
      return;
    }
    desk.current?.scrollIntoView({
      block: "nearest",
      behavior: !useKeyboard && motionAllowed() ? "smooth" : "instant",
    });
    if (useKeyboard) tour.current?.focus({ preventScroll: true });
    if (!motionAllowed()) {
      apply(true);
      setPlaying(false);
      setElapsed(0);
      return;
    }
    if (!running) apply(false);
    setPlaying(true);
  }

  useEffect(() => {
    if (!playing) return;
    clock.current = performance.now() - elapsed;
    let seen = false;
    const hide = () => {
      if (document.hidden) pause();
    };
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const tick = setTimeout(
      () => advance(performance.now() - clock.current),
      Math.max(1, (stops[phase + 1] ?? stops[4]) - elapsed),
    );
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            // The hero scrolls the demo into view. Its first observation can be off screen.
            if (entry?.isIntersecting) seen = true;
            else if (seen) pause();
          });
    if (desk.current) observer?.observe(desk.current);
    document.addEventListener("visibilitychange", hide);
    media.addEventListener("change", pause);
    window.addEventListener(MOTION_EVENT, pause);
    return () => {
      observer?.disconnect();
      clearTimeout(tick);
      media.removeEventListener("change", pause);
      window.removeEventListener(MOTION_EVENT, pause);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [playing, elapsed, phase, item.icon]);
  useEffect(() => {
    if (!focus) return;
    const exit = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setFocus(false);
    };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [focus]);
  return (
    <div
      className={"ac studio" + (focus ? " focused" : "") + (keyboard ? " kbd" : "")}
      onKeyDownCapture={() => setKeyboard(true)}
      onPointerDownCapture={() => setKeyboard(false)}
    >
      <section className="ac-hero ac-wrap" id="earn">
        <div className="lead">
          <h1>
            Run coding agents
            <br />
            side by side.
          </h1>
          <p>Build with free AI, Claude Code, Codex and OpenCode in one workspace.</p>
          <HomeCtas place="hero" lead={lead}>
            <button className="textbtn" onClick={(e) => play(!e.detail)}>
              <Icon node={playing ? Pause : Play} className="ic" /> {running ? label : "Play"} demo
            </button>
          </HomeCtas>
        </div>
        <AgentPad active={active} select={select} label={label} run={play} />
      </section>
      <ProviderStrip />
      <div className="ac-wrap" id="desk">
        <section
          className="workspace"
          id="product"
          ref={desk}
          aria-label="Interactive editor demo with sample data"
        >
          <div className="deskhead between">
            <div className="ac-row">
              <Mark />
              <b>ADCode</b>
              <i>/</i> Atlas{" "}
              <span className="ac-row git">
                <Icon node={GitBranch} />
                main
              </span>
            </div>
            <div className="ac-row dtools">
              <button id="tour" ref={tour} onClick={(e) => play(!e.detail)}>
                <Icon node={playing ? Pause : Play} /> {running ? label : "Demo"}
              </button>
              {running && (
                <button
                  id="step"
                  aria-label="Next demo step"
                  title="Next demo step"
                  onClick={() => {
                    setPlaying(false);
                    advance(stops[phase + 1] ?? stops[4]);
                  }}
                >
                  <Icon node={ChevronRight} />
                </button>
              )}
              <button
                id="enlarge"
                aria-label={focus ? "Exit focus view" : "Focus editor"}
                aria-pressed={focus}
                onClick={() => {
                  setFocus(!focus);
                  requestAnimationFrame(() => desk.current?.scrollIntoView({ block: "nearest" }));
                }}
              >
                <Icon node={focus ? Shrink : Expand} className="ic" />
              </button>
            </div>
          </div>
          <div className="stage">
            <div className="threads">
              <span>Threads</span>
              {demos.map((job, i) => (
                <button
                  key={job.icon}
                  title={job.agent + " · " + job.title}
                  aria-label={job.agent + ", " + job.title + (changes[job.icon] ? ", applied" : "")}
                  aria-pressed={i === active}
                  onClick={() => select(i)}
                >
                  <img alt="" src={"/agents/" + job.icon + ".svg"} />
                  <span>{job.title}</span>
                  {changes[job.icon] && <i />}
                </button>
              ))}
            </div>
            <div className="thread">
              <div className="who ac-row">
                <img src={"/agents/" + item.icon + ".svg"} className={active ? "invert" : ""} alt="" />
                <b>{item.agent}</b>
              </div>
              <div id="dialog" key={active} className="ac-enter">
                <p>{item.prompt}</p>
                <div className="proposal">
                  <div className="between">
                    <span className="ac-row">
                      <Icon node={FileCode} /> Traffic.tsx
                    </span>
                    {!applied && (
                      <span className="counts">
                        +1 <i>−1</i>
                      </span>
                    )}
                  </div>
                  <pre id="diff">
                    {!applied && <span className="minus">− {item.before}</span>}
                    <span key={phase} className={(applied ? "passed" : "plus") + " ac-enter"}>
                      {applied ? "  " : "+ "}
                      {item.after}
                    </span>
                  </pre>
                </div>
              </div>
              <div className="between ops">
                <button
                  className={applied ? "applied" : ""}
                  onClick={() => {
                    select(active);
                    apply(!applied);
                  }}
                >
                  {applied ? (
                    <>
                      <Icon node={Undo2} /> Undo
                    </>
                  ) : (
                    <>
                      Apply change <Icon node={ArrowRight} />
                    </>
                  )}
                </button>
                <span id="result" className="ac-row" role="status">
                  {phase === 1 ? (
                    "Reviewing…"
                  ) : phase === 2 ? (
                    "Updating…"
                  ) : applied ? (
                    <>
                      <Icon node={Check} />
                      Applied
                    </>
                  ) : null}
                </span>
              </div>
            </div>
            <TrafficChart changes={changes} />
          </div>
          {running && (
            <div className="progress" aria-hidden="true">
              <i
                key={elapsed}
                style={{
                  animationDelay: "-" + elapsed + "ms",
                  animationPlayState: playing ? "running" : "paused",
                }}
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
