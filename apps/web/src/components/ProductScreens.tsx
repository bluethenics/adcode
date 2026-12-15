"use client";
import { useState } from "react";
import { Expand } from "lucide";
import { Icon } from "./Icon";

const screens = [
  {
    tab: "Editor",
    image: "editor-lsp",
    alt: "TypeScript errors listed beside a thread and the open source file in ADCode",
    caption: "Inspect the reported line and type mismatch before asking an agent for a fix.",
  },
  {
    tab: "Git history",
    image: "git-blame",
    alt: "Git line history in the right-hand editor beside the agent thread",
    caption: "See who last changed the line and read the commit message before editing it.",
  },
  {
    tab: "Models",
    image: "free-models-cards",
    alt: "ADCode settings with the available OpenCode models and credit options",
    caption: "Check the model and its billing option before starting a long task.",
  },
] as const;

export function ProductScreens() {
  const [index, setIndex] = useState(0);
  const selected = screens[index]!;
  const src = "/images/adcode3/" + selected.image + ".png";
  return (
    <figure className="product-screens">
      <div className="between">
        <div role="group" className="toggle" aria-label="Product screenshots">
          {screens.map((screen, i) => (
            <button type="button" key={screen.image} aria-pressed={index === i} onClick={() => setIndex(i)}>
              {screen.tab}
            </button>
          ))}
        </div>
        <a
          className="textbtn"
          aria-label="Open full-size screenshot in a new tab"
          target="_blank"
          rel="noopener"
          href={src}
        >
          <Icon node={Expand} />
          <span>Full size</span>
        </a>
      </div>
      <img
        key={src}
        className="ac-enter"
        src={src}
        loading="lazy"
        decoding="async"
        width="1920"
        height="1079"
        alt={selected.alt}
      />
      <figcaption aria-live="polite">{selected.caption}</figcaption>
    </figure>
  );
}
