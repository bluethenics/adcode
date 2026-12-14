"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Link from "@/components/IntentLink";
import { Icon } from "@/components/Icon";
import { ArrowUpRight, GitBranch, Layers } from "lucide";
import "./homeNewFeatures.css";

/**
 * What is new in ADCode 3, shown live in motion.
 */

function reducedMotion(): boolean {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}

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

const THREADS = [
  "Claude Code · fix/oauth-refresh",
  "Codex · feat/billing-export",
  "OpenCode (Free) · docs/api-guide",
] as const;

const FRAMES: readonly { readonly rows: readonly [Row, Row, Row]; readonly note: string }[] = [
  { note: "Creating isolated git worktrees for each thread…", rows: [{ step: "Starting worktree", tone: "work", progress: 1 }, { step: "Starting worktree", tone: "work", progress: 1 }, { step: "Starting worktree", tone: "work", progress: 1 }] },
  { note: "Each agent works in its own branch with zero file conflicts.", rows: [{ step: "Editing auth.ts", tone: "work", progress: 2 }, { step: "Adding CSV export", tone: "work", progress: 2 }, { step: "Updating README.md", tone: "work", progress: 3 }] },
  { note: "Checkpoints saved automatically after every turn.", rows: [{ step: "Running vitest", tone: "work", progress: 4 }, { step: "Writing unit tests", tone: "work", progress: 3 }, { step: "Checkpoint #2 saved", tone: "done", progress: 5 }] },
  { note: "TypeScript LSP & tests verified across all worktrees.", rows: [{ step: "18 tests passed", tone: "done", progress: 5 }, { step: "Running typecheck", tone: "work", progress: 4 }, { step: "Ready to merge", tone: "done", progress: 5 }] },
  { note: "3 threads finished cleanly on separate branches.", rows: [{ step: "Done · +42 −8", tone: "done", progress: 5 }, { step: "Done · +96 −12", tone: "done", progress: 5 }, { step: "Done · +31 −4", tone: "done", progress: 5 }] },
];

function bar(progress: number): string {
  return "▰".repeat(progress) + "▱".repeat(5 - progress);
}

function MultiAgentDemo() {
  const box = useRef<HTMLDivElement>(null);
  const { frame, replay, done } = useTimeline(box, FRAMES.length, 950);
  const now = FRAMES[frame] ?? FRAMES[0]!;
  const running = now.rows.filter((row) => row.tone !== "done").length;
  return (
    <div className="nf-panel" ref={box} role="img" aria-label="Three coding agents (Claude Code, Codex, and OpenCode Free) running in parallel in isolated git worktrees">
      <div className="nf-panel-bar">
        <span><strong>Parallel worktrees</strong><small>{running === 0 ? "All finished" : `${running} of 3 working`}</small></span>
        <span className="nf-panel-end">{done && !reducedMotion() && <button type="button" className="nf-replay" onClick={replay}>Play again</button>}<span className="nf-panel-dots" aria-hidden="true"><i /><i /><i /></span></span>
      </div>
      <ul className="nf-runs">
        {now.rows.map((row, index) => (
          <li key={THREADS[index]} className="nf-run" data-tone={row.tone}>
            <span className="nf-run-dot" aria-hidden="true" />
            <span className="nf-run-name">{THREADS[index]}</span>
            <span className="nf-run-bar" aria-hidden="true">{bar(row.progress)}</span>
            <span className="nf-run-step">{row.step}</span>
          </li>
        ))}
      </ul>
      <p className="nf-panel-foot" aria-live="polite">{now.note}</p>
    </div>
  );
}

const FEED: readonly { readonly who: string; readonly text: string; readonly tone: "mate" | "you" | "sync" | "wait" }[] = [
  { who: "Desktop · local", text: "started Claude Code on feat/payments in a fresh worktree", tone: "you" },
  { who: "Built-in LSP", text: "checked 0 TypeScript errors and 48 passing tests", tone: "sync" },
  { who: "Browser panel", text: "verified checkout preview live inside ADCode", tone: "mate" },
  { who: "Remote · mobile", text: "reviewed the diff and approved push from your phone", tone: "sync" },
  { who: "Sponsored card", text: "credited 50% of view revenue to your ADCode balance", tone: "you" },
];

function StudioWorkflowDemo() {
  const box = useRef<HTMLDivElement>(null);
  const { frame, replay, done } = useTimeline(box, FEED.length + 1, 1050);
  return (
    <div className="nf-panel" ref={box} role="img" aria-label="ADCode 3.0 workflow showing desktop worktree, built-in LSP verification, browser preview, remote mobile approval, and live earnings">
      <div className="nf-panel-bar">
        <span><strong>ADCode 3 Studio</strong><small>Desktop · Web · Mobile</small></span>
        <span className="nf-panel-end">{done && !reducedMotion() && <button type="button" className="nf-replay" onClick={replay}>Play again</button>}<span className="nf-team" aria-hidden="true"><b>D</b><b>W</b><b>M</b></span></span>
      </div>
      <ol className="nf-feed">
        {FEED.slice(0, frame).map((item) => (
          <li key={item.who + item.text} className="nf-feed-item" data-tone={item.tone}>
            <strong>{item.who}</strong> {item.text}
          </li>
        ))}
      </ol>
      <p className="nf-panel-foot">Drive your local machine securely from desktop, web, or mobile.</p>
    </div>
  );
}

export function HomeNewFeatures() {
  return (
    <section className="nf marketplace-wrap" aria-labelledby="nf-heading" data-home-reveal>
      <header className="nf-head">
        <p className="marketplace-eyebrow">New in ADCode 3</p>
        <h2 id="nf-heading">Every coding agent.<br /><span>One fast studio.</span></h2>
      </header>
      <div className="nf-grid">
        <article className="nf-card">
          <MultiAgentDemo />
          <div className="nf-copy">
            <h3><Icon node={Layers} /> Multi-agent threads in isolated worktrees</h3>
            <p>Run Claude Code, Codex, OpenCode, Cursor, Antigravity, Grok, Kiro, and Pi side by side. Each thread can spin up its own git worktree with instant checkpoints and clean diffs.</p>
            <Link className="home-text-link" href="/versions">Download ADCode 3 <Icon node={ArrowUpRight} /></Link>
          </div>
        </article>
        <article className="nf-card">
          <StudioWorkflowDemo />
          <div className="nf-copy">
            <h3><Icon node={GitBranch} /> Built-in editor, LSP, browser &amp; remote control</h3>
            <p>Edit files with live TypeScript diagnostics and inline Git blame, preview web and mobile builds inside the app, and steer your local threads remotely from the browser or mobile.</p>
            <Link className="home-text-link" href="/docs">Explore the docs <Icon node={ArrowUpRight} /></Link>
          </div>
        </article>
      </div>
      <p className="nf-also">
        Also in ADCode 3: one-click OpenCode setup with free Tagflow models, voice input, scheduled tasks, apps for Windows, macOS and Linux, the Microsoft Store, and sponsored cards that share 50% of revenue with you.{" "}
        <Link className="home-text-link" href="/docs/whats-new-3-1">What&apos;s new in 3.1 <Icon node={ArrowUpRight} /></Link>
      </p>
    </section>
  );
}
