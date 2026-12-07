"use client";

import { useState, type ReactNode } from "react";
import { Globe, Monitor, Moon, Sun } from "lucide";
import { Icon } from "@/components/Icon";
import { SponsoredToastPreview, type PreviewTheme } from "@/components/SponsoredToastPreview";
import { EditorFrame, PLACEMENT_NAMES, type Placement } from "./EditorFrame";

export interface PreviewCard {
  brand: string;
  headline: string;
  body: string;
  logo: string | null;
  darkLogo?: string | null;
}

const PLACES: readonly { key: Placement; icon: typeof Monitor }[] = [
  { key: "desktop", icon: Monitor },
  { key: "browser", icon: Globe },
];
const THEMES: readonly { key: PreviewTheme; name: string; icon: typeof Moon }[] = [
  { key: "dark", name: "Dark", icon: Moon },
  { key: "light", name: "Light", icon: Sun },
];

/**
 * A card in the editor, in both places it serves and both editor themes.
 *
 * Two small switches over one large frame, rather than two cramped frames side by side:
 * the card is shown at its real size, and an advertiser can check that their logo and
 * line read on a dark editor and a light one before paying for either. Switching slides
 * the card in again (when `animate` is on), the way it arrives in the editor.
 */
export function PlacementPreview({
  card,
  animate = false,
  aside,
  label = "Preview your card",
}: {
  card: PreviewCard;
  animate?: boolean;
  /** Anything that belongs on the switch row, such as an "Ad 1 of 3" pager. */
  aside?: ReactNode;
  label?: string;
}) {
  const [place, setPlace] = useState<Placement>("desktop");
  const [theme, setTheme] = useState<PreviewTheme>("dark");

  return (
    <div className="pp" aria-label={label} role="group">
      <div className="pp-bar">
        <div className="pp-seg" role="group" aria-label="Where the card appears">
          {PLACES.map(({ key, icon }) => (
            <button key={key} type="button" aria-pressed={place === key} onClick={() => setPlace(key)}>
              <Icon node={icon} size={14} />
              {PLACEMENT_NAMES[key]}
            </button>
          ))}
        </div>
        <div className="pp-seg" role="group" aria-label="Editor theme">
          {THEMES.map(({ key, name, icon }) => (
            <button key={key} type="button" aria-pressed={theme === key} onClick={() => setTheme(key)}>
              <Icon node={icon} size={14} />
              {name}
            </button>
          ))}
        </div>
        {aside}
      </div>
      <EditorFrame kind={place} theme={theme}>
        <SponsoredToastPreview
          key={animate ? `${place}-${theme}` : undefined}
          brand={card.brand}
          headline={card.headline}
          body={card.body}
          logo={card.logo}
          darkLogo={card.darkLogo ?? null}
          theme={theme}
          animate={animate}
        />
      </EditorFrame>
    </div>
  );
}

/**
 * The card alone on the editor's background, with a Dark and Light switch: the builder's
 * live preview beside the form, where a whole editor frame would not fit.
 */
export function CardPreviewPanel({ card }: { card: PreviewCard }) {
  const [theme, setTheme] = useState<PreviewTheme>("dark");
  return (
    <div className="pp pp-panel">
      <div className="pp-seg" role="group" aria-label="Editor theme">
        {THEMES.map(({ key, name, icon }) => (
          <button key={key} type="button" aria-pressed={theme === key} onClick={() => setTheme(key)}>
            <Icon node={icon} size={14} />
            {name}
          </button>
        ))}
      </div>
      <div className="pp-ground" data-theme={theme}>
        <SponsoredToastPreview
          brand={card.brand}
          headline={card.headline}
          body={card.body}
          logo={card.logo}
          darkLogo={card.darkLogo ?? null}
          theme={theme}
        />
      </div>
    </div>
  );
}
