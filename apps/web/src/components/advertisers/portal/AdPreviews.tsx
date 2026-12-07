"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide";
import { Icon } from "@/components/Icon";
import { PlacementPreview, type PreviewCard } from "@/components/advertisers/PlacementPreview";

export type PreviewAd = PreviewCard;

/**
 * Every ad in every place it serves, one ad at a time with an "Ad 1 of N" pager.
 *
 * One large editor frame with two switches (desktop app or browser editor, dark or light
 * theme) instead of two frames side by side, which squeezed a 380px card into half the
 * column and laid it over the code. The card is `SponsoredToastPreview`, the markup that
 * mirrors the editor's own, at the same size.
 */
export function AdPreviews({ ads, compact = false }: { ads: readonly PreviewAd[]; compact?: boolean }) {
  const [index, setIndex] = useState(0);
  const count = Math.max(ads.length, 1);
  const at = Math.min(index, count - 1);
  const ad = ads[at] ?? { brand: "", headline: "", body: "", logo: null };

  const pager = count > 1 ? (
    <div className="ap-pager" role="group" aria-label="Choose an ad to preview">
      <button type="button" className="ap-icon-button" aria-label="Previous ad" disabled={at === 0} onClick={() => setIndex(at - 1)}>
        <Icon node={ChevronLeft} />
      </button>
      <span aria-live="polite">Ad {at + 1} of {count}</span>
      <button type="button" className="ap-icon-button" aria-label="Next ad" disabled={at === count - 1} onClick={() => setIndex(at + 1)}>
        <Icon node={ChevronRight} />
      </button>
    </div>
  ) : undefined;

  return (
    <section className="ap-previews" data-compact={compact || undefined} aria-label="Ad previews">
      <header className="ap-previews-head">
        <h2>Ad previews</h2>
        <p>Your card at its real size, where developers see it. Switch the place and the editor theme to check both.</p>
      </header>
      <PlacementPreview card={ad} aside={pager} label="Ad preview" />
    </section>
  );
}
