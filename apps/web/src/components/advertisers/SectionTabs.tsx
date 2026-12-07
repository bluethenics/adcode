"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide";
import { Icon } from "@/components/Icon";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { offerHeadline, useAdvertiserOffer } from "@/components/advertisers/MatchOffer";
import type { AdvertiserOfferView } from "@/lib/advertiserOffer";

export interface PageSection {
  id: string;
  label: string;
}

/**
 * The advertiser page's tab bar: one row that sticks under the site header, naming each
 * part of the page, marking the one being read, and keeping "Start a campaign" in reach.
 *
 * It replaces the floating bar that used to rise from the bottom of the screen over the
 * content. The current section is watched with IntersectionObserver, not a scroll
 * listener; the tabs are plain links, so they work before scripts run.
 */
export function SectionTabs({ sections, offer: initial = null }: { sections: readonly PageSection[]; offer?: AdvertiserOfferView | null }) {
  const [current, setCurrent] = useState<string | null>(null);
  const list = useRef<HTMLUListElement | null>(null);
  const offer = useAdvertiserOffer(initial);

  useEffect(() => {
    const targets = sections
      .map((section) => document.getElementById(section.id))
      .filter((element): element is HTMLElement => element !== null);
    const seen = new Map<string, boolean>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) seen.set(entry.target.id, entry.isIntersecting);
      // The first section, in page order, that crosses the reading line.
      const reading = sections.find((section) => seen.get(section.id) === true);
      setCurrent(reading?.id ?? null);
    }, { rootMargin: "-35% 0px -55% 0px" });
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [sections]);

  // On a phone the row scrolls sideways; keep the section being read in view inside it.
  useEffect(() => {
    const row = list.current;
    const link = row?.querySelector<HTMLElement>("a[aria-current]") ?? null;
    if (row === null || link === null) return;
    const left = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
    row.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [current]);

  return (
    <nav className="adv-tabs" aria-label="On this page">
      <div className="adv-wrap adv-tabs-inner">
        <ul className="adv-tabs-list" ref={list}>
          {sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} aria-current={current === section.id ? "location" : undefined}>{section.label}</a>
            </li>
          ))}
        </ul>
        <div className="adv-tabs-cta">
          {offer !== null && <span className="adv-tabs-offer">{offerHeadline(offer)}</span>}
          <AdvertiseLink placement="advertisers-tabs" className="adv-primary adv-tabs-start" href="/portal/campaigns/new">
            <span>Start<span className="adv-tabs-long"> a campaign</span></span> <Icon node={ArrowRight} />
          </AdvertiseLink>
        </div>
      </div>
    </nav>
  );
}
