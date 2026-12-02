"use client";

import { useEffect, useState } from "react";
import { fetchDemand, type DemandView } from "@/lib/demand";
import { cpmMicrosToBlockMicros } from "@/lib/site";

const usd = (micros: bigint) => `$${(Number(micros / 10_000n) / 100).toFixed(2)}`;

/**
 * The auction's mood right now, in one line, from `/v1/demand`.
 *
 * When demand is low the floor bid wins most slots, which is the single best reason to
 * start today and a true one. It never says how many campaigns are running (that is not
 * this page's to say), only what a bid would pay this minute. Nothing renders until the
 * API answers.
 */
export function EarlyAdvantage() {
  const [demand, setDemand] = useState<DemandView | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchDemand(controller.signal).then((next) => { if (next !== null) setDemand(next); });
    return () => controller.abort();
  }, []);

  if (demand === null) return null;
  const block = usd(cpmMicrosToBlockMicros(BigInt(demand.clearingCpmMicros)));
  const message =
    demand.demandLevel === "low"
      ? `The auction is quiet right now. A ${block} bid per 500 views wins most card slots, so early campaigns get the most views for the least.`
      : demand.demandLevel === "medium"
        ? `Demand is steady. Slots are clearing at about ${block} per 500 views.`
        : `Demand is high. Slots are clearing at about ${block} per 500 views; bid above it to stay in rotation.`;

  return (
    <p className="adv-early" role="status" data-level={demand.demandLevel}>
      <span className="ascii-spin" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}
