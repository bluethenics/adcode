import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide";
import { Icon } from "@/components/Icon";

// The monochrome marks need a light variant on dark backgrounds.
const providers = [
  { name: "Claude Code", icon: "claude", mono: false },
  { name: "Codex", icon: "codex", mono: true },
  { name: "Grok Build", icon: "cursor", mono: true },
  { name: "OpenCode", icon: "opencode", mono: true },
  { name: "Antigravity", icon: "antigravity", mono: false },
  { name: "Kiro", icon: "kiro", mono: false },
  { name: "Muse Code", icon: "muse", mono: false },
  { name: "Pi", icon: "pi", mono: true },
  { name: "fx", icon: "fx", mono: true },
] as const;

function Logos({ copy }: { copy?: boolean }) {
  return (
    <ul
      className={copy ? "copy" : undefined}
      aria-hidden={copy || undefined}
      aria-label={copy ? undefined : "Supported coding agents"}
    >
      {providers.map((p) => (
        <li key={p.icon}>
          <img
            src={"/agents/" + p.icon + ".svg"}
            className={p.mono ? "mono" : undefined}
            alt=""
            width={24}
            height={24}
            draggable={false}
          />
          {p.name}
        </li>
      ))}
    </ul>
  );
}

/** The logo row loops for longer than five seconds, so it has its own pause and stops off screen. */
export function ProviderStrip() {
  const [paused, setPaused] = useState(false);
  const strip = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    let onScreen = true;
    const sync = () => {
      if (onScreen && !document.hidden) delete el.dataset["idle"];
      else el.dataset["idle"] = "";
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            onScreen = entry?.isIntersecting ?? true;
            sync();
          });
    sync();
    observer?.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <section
      ref={strip}
      className="ac-wrap strip"
      aria-labelledby="works-with"
      data-paused={paused || undefined}
    >
      <h2 id="works-with">Works with</h2>
      <div className="view">
        <div className="track">
          <Logos />
          <Logos copy />
        </div>
      </div>
      <button
        type="button"
        className="stop"
        aria-label={paused ? "Play logo animation" : "Pause logo animation"}
        title={paused ? "Play" : "Pause"}
        onClick={() => setPaused(!paused)}
      >
        <Icon node={paused ? Play : Pause} />
      </button>
    </section>
  );
}
