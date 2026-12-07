"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowRight } from "lucide";
import { Icon } from "@/components/Icon";

export interface BuilderStep {
  /** The panel's id, so the page's old anchors (#try, #targeting, #start) still land on it. */
  id: string;
  label: string;
  hint: string;
  content: ReactNode;
}

/**
 * The page's walk through the builder, one step per tab: write the card, choose who sees
 * it, launch and track. Every panel is in the markup (search engines and the no-script
 * page read all three); the ones not chosen are `hidden`, so what was typed into the card
 * survives a switch. A link to any panel's id opens its tab.
 */
export function BuilderTabs({ steps, label }: { steps: readonly BuilderStep[]; label: string }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const root = useRef<HTMLDivElement | null>(null);

  const open = useCallback((index: number, focus = false) => {
    setActive(index);
    if (focus) tabs.current[index]?.focus();
  }, []);

  // A hash naming a panel, on arrival or from a link on the page, opens that tab and
  // brings the tabs into view (the browser cannot scroll to a panel that was hidden).
  useEffect(() => {
    const follow = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id.length === 0) return;
      const index = steps.findIndex((step) => step.id === id);
      if (index < 0) return;
      setActive(index);
      requestAnimationFrame(() => root.current?.scrollIntoView({ block: "start" }));
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [steps]);

  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = steps.length - 1;
    const next = event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
        : event.key === "Home" ? 0
          : event.key === "End" ? last
            : -1;
    if (next < 0) return;
    event.preventDefault();
    open(next, true);
  };

  return (
    <div className="adv-builder" ref={root}>
      <div className="adv-builder-tabs" role="tablist" aria-label={label}>
        {steps.map((step, index) => (
          <button
            key={step.id}
            ref={(element) => { tabs.current[index] = element; }}
            type="button"
            role="tab"
            id={`${step.id}-tab`}
            aria-controls={step.id}
            aria-selected={index === active}
            tabIndex={index === active ? 0 : -1}
            className="adv-builder-tab"
            onClick={() => open(index)}
            onKeyDown={(event) => onKey(event, index)}
          >
            <span className="adv-builder-num" aria-hidden="true">{index + 1}</span>
            <span className="adv-builder-label">{step.label}</span>
            <span className="adv-builder-hint">{step.hint}</span>
          </button>
        ))}
      </div>
      {steps.map((step, index) => (
        <div
          key={step.id}
          role="tabpanel"
          id={step.id}
          aria-labelledby={`${step.id}-tab`}
          className="adv-builder-panel"
          hidden={index !== active}
        >
          {step.content}
          {index < steps.length - 1 && (
            <button type="button" className="adv-builder-next" onClick={() => { open(index + 1, true); root.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }}>
              Next: {steps[index + 1]?.label} <Icon node={ArrowRight} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
