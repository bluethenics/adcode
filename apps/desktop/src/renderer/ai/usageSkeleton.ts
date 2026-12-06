/**
 * Placeholders shaped like what is loading in the Usage pop-up, so the first read does not
 * jump from one line of text to a full page. Shown only before there is anything to show: a
 * refresh keeps the last figures on screen and marks them busy instead.
 */
import { el } from "../dialogs/formDialog.ts";

export type UsageSkeletonKind = "usage" | "clis" | "quota";

export function usageSkeleton(kind: UsageSkeletonKind, label: string): HTMLElement {
  const root = el("div", "usage-skeleton");
  root.dataset["kind"] = kind;
  root.setAttribute("role", "status");
  root.setAttribute("aria-busy", "true");
  root.setAttribute("aria-label", label);
  const block = (name: string) => el("span", `usage-skeleton-block usage-skeleton-${name}`);
  if (kind === "quota") {
    const chips = el("div", "usage-skeleton-row");
    chips.append(block("chip"), block("chip"), block("chip"));
    root.append(chips, block("headline"), block("chart"));
  } else {
    const stats = el("div", "usage-skeleton-stats");
    for (let index = 0; index < 4; index++) stats.append(block("stat"));
    root.append(stats, block("chart"));
  }
  const rows = el("div", "usage-skeleton-rows");
  for (let index = 0; index < 3; index++) rows.append(block("line"));
  root.append(rows, el("span", "usage-skeleton-text", label));
  return root;
}
