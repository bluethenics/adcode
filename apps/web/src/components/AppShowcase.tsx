"use client";

import { useState } from "react";
import { ADCODE3_SHOTS } from "@/lib/showcase";
import "./adcode3Showcase.css";

type ViewId = "studio" | "editor" | "git" | "models";

const PROVIDERS = [
  { id: "claude", label: "Claude Code · Sonnet", badge: "worktree · feat/streaks" },
  { id: "codex", label: "Codex · GPT-5", badge: "worktree · fix/oauth" },
  { id: "opencode", label: "OpenCode · Tagflow 27B (Free)", badge: "main · free model" },
  { id: "antigravity", label: "Antigravity · Gemini", badge: "worktree · ui-polish" },
] as const;

const CODE_LINES = [
  { n: 1, text: "export function HabitCard({ habit }: Props) {", add: false },
  { n: 2, text: "  const streak = computeStreak(habit.days);", add: true },
  { n: 3, text: "  const hot = streak >= 7;", add: true },
  { n: 4, text: "  return (", add: false },
  { n: 5, text: "    <Card title={habit.name}>", add: false },
  { n: 6, text: "      <StreakBadge days={streak} flame={hot} />", add: true },
  { n: 7, text: "    </Card>", add: false },
  { n: 8, text: "  );", add: false },
  { n: 9, text: "}", add: false },
] as const;

/**
 * The hero's product showcase for ADCode 3.0.
 *
 * Opens on an interactive obsidian ADCode 3.0 studio frame (multi-provider threads, isolated
 * worktrees, built-in LSP editor, checkpoints, live earnings chip, and sponsored card) with tabs
 * to inspect real 1920x1080 screenshots captured directly from ADCode 3.0.
 */
export function AppShowcase() {
  const [view, setView] = useState<ViewId>("studio");
  const [provider, setProvider] = useState<(typeof PROVIDERS)[number]["id"]>("claude");

  const activeProvider = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];
  const activeShot = ADCODE3_SHOTS.find((s) => s.id === view) ?? null;

  return (
    <figure className="app-showcase" id="product">
      <div className="a3-tabs" role="tablist" aria-label="ADCode 3.0 workspace views">
        <button
          type="button"
          role="tab"
          className="a3-tab"
          aria-selected={view === "studio"}
          onClick={() => setView("studio")}
        >
          Agent studio
        </button>
        {ADCODE3_SHOTS.map((shot) => (
          <button
            key={shot.id}
            type="button"
            role="tab"
            className="a3-tab"
            aria-selected={view === shot.id}
            onClick={() => setView(shot.id)}
          >
            {shot.label}
          </button>
        ))}
      </div>

      <div className="showcase-stage">
        <div className="home-demo-heading">
          <span>ADCode 3.0</span>
          <span>Threads · Worktrees · Built-in Editor · Free AI</span>
        </div>

        {activeShot !== null ? (
          <div className="a3-shot-frame">
            <img
              className="a3-shot-img"
              src={activeShot.src}
              width={activeShot.width}
              height={activeShot.height}
              alt={activeShot.alt}
            />
          </div>
        ) : (
          <div
            className="a3-win"
            role="img"
            aria-label="ADCode 3.0 desktop workspace showing project threads on the left with a live earnings counter, an active multi-provider agent thread in the center, a TypeScript LSP editor panel on the right, and a sponsored card in the bottom-right corner."
          >
            <aside className="a3-sidebar" aria-hidden="true">
              <div className="a3-brand-head">
                <span className="a3-brand-logo">
                  <span className="a3-brand-badge">&lt;$&gt;</span> Code
                </span>
                <span className="a3-nav-arrows">← →</span>
              </div>
              <div className="a3-search-row">
                <span>Search</span>
                <span>⌘K</span>
              </div>
              <div className="a3-projects">
                <div className="a3-proj-group">
                  <span className="a3-proj-title">
                    <span>habit-tracker</span>
                    <span>2</span>
                  </span>
                  <span className="a3-thread-item is-active">
                    <span className="a3-thread-dot" />
                    <span>Add streak badges</span>
                    <small>now</small>
                  </span>
                  <span className="a3-thread-item">
                    <span>Fix OAuth refresh</span>
                    <small>14m</small>
                  </span>
                </div>
                <div className="a3-proj-group">
                  <span className="a3-proj-title">
                    <span>api-server</span>
                    <span>1</span>
                  </span>
                  <span className="a3-thread-item">
                    <span>Rate limit metrics</span>
                    <small>2h</small>
                  </span>
                </div>
              </div>
              <div className="a3-sidebar-foot">
                <div className="a3-earn-chip">
                  <span>$0.58 earned</span>
                  <small>50% share</small>
                </div>
              </div>
            </aside>

            <div className="a3-main">
              <div className="a3-topbar">
                <span className="a3-crumb">
                  <span>habit-tracker</span>
                  <span>/</span>
                  <strong>Add streak badges</strong>
                </span>
                <span className="a3-branch-pill">{activeProvider.badge}</span>
              </div>

              <div className="a3-conversation">
                <p className="a3-user-msg">
                  Add a streak counter to each habit card, light up a flame at 7+ days, and add unit tests.
                </p>
                <div className="a3-worked">
                  <span className="a3-worked-head">Worked for 11.4s · {activeProvider.label}</span>
                  <span className="a3-step">
                    <span className="a3-step-check">✓</span> Read <code>src/habits.ts</code>
                  </span>
                  <span className="a3-step">
                    <span className="a3-step-check">✓</span> Edited <code>HabitCard.tsx</code>
                    <small>+28 −4</small>
                  </span>
                  <span className="a3-step">
                    <span className="a3-step-check">✓</span> Ran <code>vitest run</code>
                    <small>18 passed</small>
                  </span>
                </div>
                <p className="a3-reply">
                  Done. Every habit card now computes its active streak, highlights streaks of 7+ days, and passes all 18 tests with zero TypeScript errors.
                </p>
                <div className="a3-checkpoint">
                  <span>
                    Checkpoint #4 · <strong>3 files (+41 −6)</strong>
                  </span>
                  <span className="a3-checkpoint-btn">Restore</span>
                </div>
              </div>

              <div className="a3-composer-wrap">
                <div className="a3-composer">
                  <span className="a3-composer-placeholder">Ask anything. @ files, $ skills, / commands</span>
                  <div className="a3-composer-bar">
                    <div className="a3-providers" role="group" aria-label="Switch agent provider preview">
                      {PROVIDERS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="a3-prov-btn"
                          aria-pressed={provider === item.id}
                          onClick={() => setProvider(item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    <span className="a3-send-circle" aria-hidden="true">↑</span>
                  </div>
                </div>
              </div>
            </div>

            <aside className="a3-editor-pane" aria-hidden="true">
              <div className="a3-editor-tabs">
                <span className="a3-ed-tab is-active">HabitCard.tsx</span>
                <span className="a3-ed-tab">habits.ts</span>
                <span className="a3-ed-tab">Diff</span>
              </div>
              <div className="a3-code-lines">
                {CODE_LINES.map((line) => (
                  <div key={line.n} className={`a3-code-line${line.add ? " is-add" : ""}`}>
                    <span className="a3-ln">{line.n}</span>
                    <span>{line.text}</span>
                  </div>
                ))}
              </div>
              <div className="a3-lsp-bar">
                <span className="a3-lsp-ok">✓ No problems</span>
                <span>TypeScript LSP</span>
              </div>
            </aside>

            <div className="a3-sponsor-card" aria-hidden="true">
              <span className="a3-sponsor-meta">
                <span>DevTool</span>
                <span>·</span>
                <span className="a3-sponsor-pill">Sponsored</span>
              </span>
              <strong>Ship faster with instant preview environments</strong>
              <small>Half of every verified view is credited directly to your account.</small>
              <span className="a3-sponsor-cta">Open in browser ↗</span>
            </div>
          </div>
        )}
      </div>

      <figcaption>
        <span>
          {activeShot !== null
            ? activeShot.caption
            : "One minimal workspace for Claude Code, Codex, OpenCode, Cursor, Antigravity, and free built-in models."}
        </span>
        <span>
          {activeShot !== null
            ? "Captured directly from ADCode 3.0."
            : "Switch tabs above to inspect real ADCode 3.0 desktop screenshots."}
        </span>
      </figcaption>
    </figure>
  );
}
