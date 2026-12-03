"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Link from "@/components/IntentLink";
import { Icon } from "@/components/Icon";
import { ArrowUpRight, GitBranch, Layers } from "lucide";
import "./homeNewFeatures.css";

/**
 * What is new in ADCode 2.8, each shown working rather than described.
 *
 * Run in parallel: the Running now box plays three chats on one project, and the second waits
 * for a file the first has claimed instead of editing it at the same time. Team on GitHub: a
 * shared repo's feed, where your agent pauses before a teammate's file and Keep in step pulls
 * and pushes around the turn. Both start when they scroll into view, replay on request, and
 * settle on their last frame with Reduce motion on. Example names are invented.
 */

function reducedMotion(): boolean {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}

/** Steps through `count` frames, one every `every` ms, once the box is half on screen. */
function useTimeline(box: RefObject<HTMLElement | null>, count: number, every: number): { frame: number; replay: () => void; done: boolean } {
  const [frame, setFrame] = useState(0);
  const [run, setRun] = useState(0);
  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    if (reducedMotion()) { setFrame(count - 1); return; }
    const timers: number[] = [];
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      setFrame(0);
      for (let index = 1; index < count; index += 1) timers.push(window.setTimeout(() => setFrame(index), index * every));
    }, { threshold: 0.45 });
    seen.observe(element);
    return () => { seen.disconnect(); for (const timer of timers) window.clearTimeout(timer); };
  }, [box, count, every, run]);
  return { frame, replay: () => setRun((value) => value + 1), done: frame === count - 1 };
}

type Tone = "work" | "wait" | "done";
interface Row { readonly step: string; readonly tone: Tone; readonly progress: number }

const CHATS = ["Fix the login redirect", "Test the billing page", "Update the README"] as const;
/** Each frame is what the three rows say at that moment; `claim` is the file held, if any. */
const FRAMES: readonly { readonly rows: readonly [Row, Row, Row]; readonly claim: string | null }[] = [
  { claim: null, rows: [{ step: "Starting", tone: "work", progress: 0 }, { step: "Starting", tone: "work", progress: 0 }, { step: "Starting", tone: "work", progress: 0 }] },
  { claim: null, rows: [{ step: "Reading login.ts", tone: "work", progress: 1 }, { step: "Reading billing.test.ts", tone: "work", progress: 1 }, { step: "Reading README.md", tone: "work", progress: 1 }] },
  { claim: "auth.ts", rows: [{ step: "Editing auth.ts", tone: "work", progress: 2 }, { step: "Writing billing.test.ts", tone: "work", progress: 2 }, { step: "Editing README.md", tone: "work", progress: 3 }] },
  { claim: "auth.ts", rows: [{ step: "Editing auth.ts", tone: "work", progress: 3 }, { step: "Waiting for auth.ts", tone: "wait", progress: 2 }, { step: "Done", tone: "done", progress: 5 }] },
  { claim: "auth.ts", rows: [{ step: "Running the tests", tone: "work", progress: 4 }, { step: "Waiting for auth.ts", tone: "wait", progress: 2 }, { step: "Done", tone: "done", progress: 5 }] },
  { claim: null, rows: [{ step: "Done", tone: "done", progress: 5 }, { step: "Editing auth.ts", tone: "work", progress: 3 }, { step: "Done", tone: "done", progress: 5 }] },
  { claim: null, rows: [{ step: "Done", tone: "done", progress: 5 }, { step: "Running the tests", tone: "work", progress: 4 }, { step: "Done", tone: "done", progress: 5 }] },
  { claim: null, rows: [{ step: "Done", tone: "done", progress: 5 }, { step: "Done", tone: "done", progress: 5 }, { step: "Done", tone: "done", progress: 5 }] },
];

function bar(progress: number): string {
  return "▰".repeat(progress) + "▱".repeat(5 - progress);
}

function ParallelDemo() {
  const box = useRef<HTMLDivElement>(null);
  const { frame, replay, done } = useTimeline(box, FRAMES.length, 900);
  const now = FRAMES[frame] ?? FRAMES[0]!;
  const running = now.rows.filter((row) => row.tone !== "done").length;
  return (
    <div className="nf-panel" ref={box} role="img" aria-label="Three chats running on one project at once, the second waiting for a file the first is editing">
      <div className="nf-panel-bar">
        <span><strong>Running now</strong><small>{running === 0 ? "All finished" : `${running} of 3 working`}</small></span>
        <span className="nf-panel-end">{done && !reducedMotion() && <button type="button" className="nf-replay" onClick={replay}>Play again</button>}<span className="nf-panel-dots" aria-hidden="true"><i /><i /><i /></span></span>
      </div>
      <ul className="nf-runs">
        {now.rows.map((row, index) => (
          <li key={CHATS[index]} className="nf-run" data-tone={row.tone}>
            <span className="nf-run-dot" aria-hidden="true" />
            <span className="nf-run-name">{CHATS[index]}</span>
            <span className="nf-run-bar" aria-hidden="true">{bar(row.progress)}</span>
            <span className="nf-run-step">{row.step}</span>
          </li>
        ))}
      </ul>
      <p className="nf-panel-foot" aria-live="polite">
        {now.claim !== null
          ? <><span className="nf-claim">claimed</span> {now.claim} by {CHATS[0]}</>
          : done ? "3 chats finished. No file was edited by two at once." : "Each chat claims a file before it edits it."}
      </p>
    </div>
  );
}

const FEED: readonly { readonly who: string; readonly text: string; readonly tone: "mate" | "you" | "sync" | "wait" }[] = [
  { who: "Maya's agent", text: "is editing src/billing.ts", tone: "mate" },
  { who: "Your agent", text: "paused before src/billing.ts until Maya's agent is done", tone: "wait" },
  { who: "Keep in step", text: "pulled 2 commits from Maya", tone: "sync" },
  { who: "Your agent", text: "finished src/billing.ts on top of her change", tone: "you" },
  { who: "Keep in step", text: "pushed 1 commit to main", tone: "sync" },
];

function TeamDemo() {
  const box = useRef<HTMLDivElement>(null);
  const { frame, replay, done } = useTimeline(box, FEED.length + 1, 1100);
  return (
    <div className="nf-panel" ref={box} role="img" aria-label="A shared GitHub project where your agent waits for a teammate's file and stays in step with their commits">
      <div className="nf-panel-bar">
        <span><strong>tracewell/api</strong><small>Team on GitHub</small></span>
        <span className="nf-panel-end">{done && !reducedMotion() && <button type="button" className="nf-replay" onClick={replay}>Play again</button>}<span className="nf-team" aria-hidden="true"><b>Y</b><b>M</b><b>S</b></span></span>
      </div>
      <ol className="nf-feed">
        {FEED.slice(0, frame).map((item) => (
          <li key={item.who + item.text} className="nf-feed-item" data-tone={item.tone}>
            <strong>{item.who}</strong> {item.text}
          </li>
        ))}
      </ol>
      <p className="nf-panel-foot">Everyone with push access to the repo is on the team.</p>
    </div>
  );
}

export function HomeNewFeatures() {
  return (
    <section className="nf marketplace-wrap" aria-labelledby="nf-heading" data-home-reveal>
      <header className="nf-head">
        <p className="marketplace-eyebrow">New in ADCode 2.8</p>
        <h2 id="nf-heading">Several agents at once.<br /><span>Your whole team in step.</span></h2>
      </header>
      <div className="nf-grid">
        <article className="nf-card">
          <ParallelDemo />
          <div className="nf-copy">
            <h3><Icon node={Layers} /> Run agents in parallel</h3>
            <p>Start several chats on one project at once. Running now shows each one live, and file claims stop two agents from editing the same file, so parallel work doesn&apos;t turn into a merge.</p>
            <Link className="home-text-link" href="/docs/ai-run-parallel">How Run in parallel works <Icon node={ArrowUpRight} /></Link>
          </div>
        </article>
        <article className="nf-card">
          <TeamDemo />
          <div className="nf-copy">
            <h3><Icon node={GitBranch} /> Team on GitHub</h3>
            <p>A project&apos;s GitHub repo is the team. Each person&apos;s agent sees what the others are doing, pauses before a file a teammate&apos;s agent is changing, and Keep in step pulls and pushes around every turn.</p>
            <Link className="home-text-link" href="/docs/workbench-team">Set up a team <Icon node={ArrowUpRight} /></Link>
          </div>
        </article>
      </div>
      <p className="nf-also">
        Also in 2.8: several Claude Code and Codex accounts with one search, Code mode for fewer tokens, plugins with your OK before they run, and deleting your account from anywhere.{" "}
        <Link className="home-text-link" href="/versions">Everything in 2.8.0 <Icon node={ArrowUpRight} /></Link>
      </p>
    </section>
  );
}
