"use client";

import { useMemo, useState } from "react";
import { ArrowRight } from "lucide";
import { REGION_GROUPS } from "@adcode/api/src/regions.ts";
import { Icon } from "@/components/Icon";
import { AsciiWorld } from "@/components/ascii/AsciiWorld";
import { MAP_REGIONS } from "@/components/ascii/world";
import { TARGET_GROUPS } from "@/lib/advertisers";
import { seedCampaignDraft } from "@/lib/campaignDraft";
import { AdvertiseLink } from "./AdvertiseLink";

const LABEL = new Map(TARGET_GROUPS.flatMap((group) => group.tags.map(([id, label]) => [id, label] as const)));

function list(items: readonly string[], joiner: "or" | "and"): string {
  if (items.length <= 2) return items.join(` ${joiner} `);
  return `${items.slice(0, -1).join(", ")} ${joiner} ${items[items.length - 1]}`;
}

/**
 * Pick project categories and a part of the world, watch the map light up, carry the audience into
 * the builder. The tags and regions are the builder's own vocabulary (`TagPicker`,
 * `REGION_GROUPS`), so what is picked here arrives there exactly as picked.
 */
export function TargetingExplorer() {
  const [tags, setTags] = useState<string[]>([]);
  const [regions, setRegions] = useState<string[]>([]);

  const toggle = (value: string, current: string[], set: (next: string[]) => void) =>
    set(current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);

  const summary = useMemo(() => {
    const stack = tags.map((tag) => LABEL.get(tag) ?? tag);
    const places = MAP_REGIONS.filter((region) => regions.includes(region.id)).map((region) => region.label);
    const who = stack.length === 0 ? "any eligible audience" : `projects matching ${list(stack, "or")}`;
    const where = places.length === 0 ? "anywhere in the world" : `in ${list(places, "or")}`;
    return `Your card can reach ${who} ${where}.`;
  }, [tags, regions]);

  const carry = () => {
    const countries = [...new Set(REGION_GROUPS.filter((group) => regions.includes(group.id)).flatMap((group) => group.countries))];
    seedCampaignDraft({
      audience: tags.length === 0 ? "everyone" : "stack",
      tags,
      where: countries.length === 0 ? "world" : "regions",
      regions: countries,
    });
  };

  return (
    <div className="adv-target">
      <div className="adv-target-picks">
        {TARGET_GROUPS.map((group) => (
          <fieldset key={group.group} className="adv-chips">
            <legend>{group.group}</legend>
            {group.tags.map(([id, label]) => (
              <button key={id} type="button" className="adv-chip" aria-pressed={tags.includes(id)} onClick={() => toggle(id, tags, setTags)}>
                {label}
              </button>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="adv-target-map">
        <div className="ascii-panel adv-map-panel">
          <AsciiWorld selected={regions} />
        </div>
        <fieldset className="adv-chips adv-region-chips">
          <legend>Regions</legend>
          {MAP_REGIONS.map((region) => (
            <button key={region.id} type="button" className="adv-chip" aria-pressed={regions.includes(region.id)} onClick={() => toggle(region.id, regions, setRegions)}>
              {region.label}
            </button>
          ))}
        </fieldset>
        <p className="adv-target-summary" aria-live="polite">{summary}</p>
        <p className="adv-target-code" aria-hidden="true">
          {tags.length === 0 ? "targets: *" : `targets: ${tags.join(" | ")}`}
        </p>
        <AdvertiseLink placement="targeting-explorer" href="/portal/campaigns/new" className="adv-primary" onClick={carry}>
          Use this audience <Icon node={ArrowRight} />
        </AdvertiseLink>
      </div>
    </div>
  );
}
