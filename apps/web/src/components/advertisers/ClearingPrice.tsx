"use client";

import { useEffect, useState } from "react";
import { fetchDemand, type DemandView } from "@/lib/demand";
import { blockMicrosToCpmMicros, cpmMicrosToBlockMicros } from "@/lib/site";

const usd = (micros: bigint) => `$${(Number(micros / 10_000n) / 100).toFixed(2)}`;

/**
 * The flat network rate per 500 verified views, from `/v1/demand`.
 */
export function ClearingPrice() {
  const [demand, setDemand] = useState<DemandView | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => void fetchDemand(controller.signal).then((next) => { if (next !== null) setDemand(next); });
    load();
    const timer = setInterval(load, 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);

  if (demand === null) return null;
  const block = cpmMicrosToBlockMicros(BigInt(demand.floorCpmMicros));
  const cpm = blockMicrosToCpmMicros(block);

  return (
    <div className="adv-clearing" role="status">
      <span className="adv-clearing-label"><i aria-hidden="true" />Flat network rate</span>
      <strong className="money">{usd(block)}<small> per 500 views</small></strong>
      <span className="adv-clearing-cpm">{usd(cpm)} CPM</span>
      <p>No bidding. Every active advertiser rotates with equal priority.</p>
    </div>
  );
}
