"use client";

import { useRef, useState, type KeyboardEvent } from "react";

/**
 * ADCode 3.0's two core workflows side by side — Agent Threads and Built-in Editor/LSP —
 * illustrated with real screenshots captured directly from ADCode 3.0.
 */
type Mode = "agents" | "editor";

const MODES: Record<
  Mode,
  {
    label: string;
    icon: string;
    title: string;
    lead: string;
    points: string[];
    image: string;
    alt: string;
  }
> = {
  agents: {
    label: "Agent threads",
    icon: "✦",
    title: "Bring every coding agent you use.",
    lead: "Run Claude Code, Codex, OpenCode, Cursor, Antigravity, Grok, Kiro, and Pi inside one minimal studio — or start immediately with ADCode's free built-in models.",
    points: [
      "Isolated git worktrees and automatic checkpoints on every turn.",
      "One-click OpenCode setup with free Tagflow Code models included.",
      "Earn 50% of eligible sponsored card revenue, convertible to AI credits or cash.",
    ],
    image: "/images/adcode3/free-models-cards.png",
    alt: "ADCode 3.0 settings showing OpenCode free models, credit-backed models, and sponsored card frequency controls",
  },
  editor: {
    label: "Editor & Git",
    icon: "</>",
    title: "Inspect code, LSP errors, and Git side by side.",
    lead: "Open any file directly beside your active thread. No context-switching between terminal tabs and a separate IDE.",
    points: [
      "Built-in code editor with live TypeScript Language Server diagnostics and autocomplete.",
      "Inline Git blame, commit history, visual diffs, and pull request checks.",
      "Built-in browser preview, terminal, and remote control from web or mobile.",
    ],
    image: "/images/adcode3/editor-lsp.png",
    alt: "ADCode 3.0 split workspace showing an agent thread next to the built-in editor with live TypeScript Language Server errors",
  },
};

const ORDER: readonly Mode[] = ["agents", "editor"];

export function ModeShowcase() {
  const [mode, setMode] = useState<Mode>("agents");
  const [animateChange, setAnimateChange] = useState(false);
  const tabs = useRef<Record<Mode, HTMLButtonElement | null>>({ agents: null, editor: null });

  const onKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    setAnimateChange(false);
    const next = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length]!;
    setMode(next);
    tabs.current[next]?.focus();
  };

  const copy = MODES[mode];
  return (
    <section className="modes marketplace-wrap" id="how-it-works" aria-labelledby="modes-heading" data-home-reveal>
      <div className="modes-intro">
        <p className="marketplace-eyebrow">Built for ADCode 3.0</p>
        <h2 id="modes-heading">Your agents.<br />Your code. One screen.</h2>
        <p>Start with a thread, open the built-in editor whenever you want, and keep full control over every diff.</p>
        <div className="modes-switch" role="tablist" aria-label="ADCode 3.0 views">
          {ORDER.map((value) => (
            <button
              key={value}
              ref={(element) => { tabs.current[value] = element; }}
              type="button"
              role="tab"
              id={`modes-tab-${value}`}
              aria-selected={mode === value}
              aria-controls="modes-panel"
              tabIndex={mode === value ? 0 : -1}
              data-mode={value === "agents" ? "vibe" : "code"}
              onClick={(event) => { setAnimateChange(event.detail > 0); setMode(value); }}
              onKeyDown={onKey}
            >
              <span aria-hidden="true">{MODES[value].icon}</span> {MODES[value].label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="modes-body"
        id="modes-panel"
        role="tabpanel"
        aria-labelledby={`modes-tab-${mode}`}
        data-mode={mode === "agents" ? "vibe" : "code"}
        data-animate={animateChange}
      >
        <div className="modes-copy" key={mode}>
          <h3>{copy.title}</h3>
          <p>{copy.lead}</p>
          <ul>{copy.points.map((point) => <li key={point}>{point}</li>)}</ul>
        </div>
        <figure className="modes-stage" key={"stage-" + mode}>
          <div className="a3-shot-frame">
            <img
              className="a3-shot-img"
              src={copy.image}
              width={1920}
              height={1080}
              alt={copy.alt}
            />
          </div>
        </figure>
      </div>
    </section>
  );
}
