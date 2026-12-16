"use client";

import { useEffect, useRef, useState } from "react";
import type { DocOutlineItem } from "@/lib/docsToc";

export function DocsToc({ items }: { items: DocOutlineItem[] }) {
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState<string | null>(items[0]?.id ?? null);

  useEffect(() => {
    const headings = items
      .map((item) => document.getElementById(item.id))
      .filter((element): element is HTMLElement => element !== null);
    // A shared fragment can arrive before the streamed guide has any headings.
    const anchor = window.location.hash.slice(1);
    if (anchor && window.scrollY === 0) {
      headings.find((heading) => heading.id === anchor)?.scrollIntoView({ behavior: "instant" });
    }

    const outline = nav.current;
    const first = headings[0];
    if (!outline || !first) return;

    // A jump can skip every heading in an intersection band. Measure on layout
    // changes and leave a small allowance for rounding and the entrance motion.
    let starts: { id: string; top: number }[] = [];
    let current: string | undefined;
    const update = () => {
      if (!starts.length) return;
      const y = window.scrollY;
      let next = first.id;
      for (const { id, top } of starts) {
        if (top > y) break;
        next = id;
      }
      if (next !== current) {
        current = next;
        setActive(next);
      }
    };
    const measure = () => {
      if (!outline.getClientRects().length) {
        starts = [];
        return;
      }
      const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(first).scrollMarginTop) || 0;
      const line = padding + margin + 16;
      const y = window.scrollY;
      starts = headings.map((heading) => ({
        id: heading.id,
        top: heading.getBoundingClientRect().top + y - line,
      }));
      update();
    };

    const observer = new ResizeObserver(measure);
    observer.observe(outline);
    observer.observe(first.closest("article") ?? first);
    observer.observe(document.body);
    measure();
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
    };
  }, [items]);

  if (items.length < 2) return null;

  return (
    <nav ref={nav} className="dx-toc" aria-label="On this page">
      <p className="dx-toc-title">On this page</p>
      <ol>
        {items.map((item) => (
          <li key={item.id} className={item.level === 3 ? "dx-toc-sub" : undefined}>
            <a href={`#${item.id}`} aria-current={item.id === active ? "location" : undefined}>
              {item.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
