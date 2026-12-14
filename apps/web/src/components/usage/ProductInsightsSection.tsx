import type { MergedUsage } from "@t3tools/shared/usageMerge";
import { T, useGT, Var } from "gt-react";
import { CheckIcon, CopyIcon, RotateCcwIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import {
  resetProductUsageTracker,
  type TrackedFeatureCategory,
  useProductUsageTracker,
} from "~/lib/usageTracker";
import { useThreadShells } from "~/state/entities";

type InsightsTab = "models" | "clis" | "features";
type AdoptionTier = "core" | "active" | "low";

interface RankedInsightRow {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly score: number;
  readonly detail: string;
  readonly sharePercent: number;
  readonly tier: AdoptionTier;
}

function classifyTier(sharePercent: number): AdoptionTier {
  if (sharePercent >= 25) return "core";
  if (sharePercent >= 8) return "active";
  return "low";
}

function computeShares<
  T extends {
    readonly id: string;
    readonly label: string;
    readonly subtitle: string;
    readonly score: number;
    readonly detail: string;
  },
>(rows: ReadonlyArray<T>): ReadonlyArray<RankedInsightRow> {
  const sorted = rows.toSorted((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  const total = sorted.reduce((sum, row) => sum + row.score, 0);
  return sorted.map((row) => {
    const sharePercent = total > 0 ? Math.round((row.score / total) * 100) : 0;
    return {
      ...row,
      sharePercent,
      tier: classifyTier(sharePercent),
    };
  });
}

function formatCategoryLabel(
  category: TrackedFeatureCategory,
  gt: ReturnType<typeof useGT>,
): string {
  switch (category) {
    case "remote":
      return gt`Remote PWA`;
    case "processes":
      return gt`Processes`;
    case "composer":
      return gt`Composer`;
    case "navigation":
      return gt`Navigation`;
    case "git":
      return gt`Git`;
    case "terminal":
      return gt`Terminal`;
    case "preview":
      return gt`Preview`;
    case "agents":
      return gt`Agents`;
    case "workflows":
      return gt`Workflows`;
  }
}

export function ProductInsightsSection(props: { readonly mergedUsage: MergedUsage | null }) {
  const gt = useGT();
  const tracker = useProductUsageTracker();
  const threads = useThreadShells();
  const [tab, setTab] = useState<InsightsTab>("models");
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  // Combine real thread history + provider usage summary + live tracker events.
  const modelMap = new Map<
    string,
    {
      label: string;
      provider: string;
      threadCount: number;
      trackedRuns: number;
      usageTurns: number;
    }
  >();
  const cliMap = new Map<
    string,
    { id: string; threadCount: number; trackedRuns: number; usageTurns: number }
  >();

  for (const thread of threads) {
    const provider = (thread.runtime?.providerName ?? thread.providerInstanceId).toLowerCase();
    const model = thread.modelSelection.model;
    const modelKey = `${provider}:${model}`;
    const existingModel = modelMap.get(modelKey) ?? {
      label: model,
      provider,
      threadCount: 0,
      trackedRuns: 0,
      usageTurns: 0,
    };
    existingModel.threadCount += 1;
    modelMap.set(modelKey, existingModel);

    const existingCli = cliMap.get(provider) ?? {
      id: provider,
      threadCount: 0,
      trackedRuns: 0,
      usageTurns: 0,
    };
    existingCli.threadCount += 1;
    cliMap.set(provider, existingCli);
  }

  for (const modelRow of props.mergedUsage?.models ?? []) {
    const provider = modelRow.provider.toLowerCase();
    const modelKey = `${provider}:${modelRow.model}`;
    const existingModel = modelMap.get(modelKey) ?? {
      label: modelRow.model,
      provider,
      threadCount: 0,
      trackedRuns: 0,
      usageTurns: 0,
    };
    existingModel.usageTurns += modelRow.records;
    modelMap.set(modelKey, existingModel);

    const existingCli = cliMap.get(provider) ?? {
      id: provider,
      threadCount: 0,
      trackedRuns: 0,
      usageTurns: 0,
    };
    existingCli.usageTurns += modelRow.records;
    cliMap.set(provider, existingCli);
  }

  for (const entry of Object.values(tracker.models)) {
    const provider = entry.provider.toLowerCase();
    const modelKey = `${provider}:${entry.id}`;
    const existingModel = modelMap.get(modelKey) ?? {
      label: entry.id,
      provider,
      threadCount: 0,
      trackedRuns: 0,
      usageTurns: 0,
    };
    existingModel.trackedRuns += entry.count;
    modelMap.set(modelKey, existingModel);
  }

  for (const entry of Object.values(tracker.clis)) {
    const provider = entry.id.toLowerCase();
    const existingCli = cliMap.get(provider) ?? {
      id: provider,
      threadCount: 0,
      trackedRuns: 0,
      usageTurns: 0,
    };
    existingCli.trackedRuns += entry.count;
    cliMap.set(provider, existingCli);
  }

  const rankedModels = computeShares(
    Array.from(modelMap.entries()).map(([key, row]) => {
      const score = row.usageTurns + row.trackedRuns + row.threadCount;
      return {
        id: key,
        label: row.label,
        subtitle: row.provider,
        score,
        detail: gt`${{ threads: row.threadCount }} threads · ${{ runs: row.usageTurns + row.trackedRuns }} runs`,
      };
    }),
  );

  const rankedClis = computeShares(
    Array.from(cliMap.values()).map((row) => {
      const score = row.usageTurns + row.trackedRuns + row.threadCount;
      return {
        id: row.id,
        label: row.id,
        subtitle: gt`CLI / Provider`,
        score,
        detail: gt`${{ threads: row.threadCount }} threads · ${{ runs: row.usageTurns + row.trackedRuns }} runs`,
      };
    }),
  );

  const rankedFeatures = computeShares(
    Object.values(tracker.features).map((entry) => ({
      id: entry.id,
      label: entry.id,
      subtitle: formatCategoryLabel(entry.category, gt),
      score: entry.count,
      detail: gt`${{ count: entry.count }} uses`,
    })),
  );

  const activeRows = tab === "models" ? rankedModels : tab === "clis" ? rankedClis : rankedFeatures;

  const handleCopyReport = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      trackerStartedAt: tracker.startedAt ? new Date(tracker.startedAt).toISOString() : null,
      models: rankedModels.map(({ label, subtitle, score, sharePercent, tier }) => ({
        model: label,
        provider: subtitle,
        score,
        sharePercent,
        recommendation: tier,
      })),
      clis: rankedClis.map(({ label, score, sharePercent, tier }) => ({
        cli: label,
        score,
        sharePercent,
        recommendation: tier,
      })),
      features: rankedFeatures.map(({ label, subtitle, score, sharePercent, tier }) => ({
        feature: label,
        category: subtitle,
        uses: score,
        sharePercent,
        recommendation: tier,
      })),
    };
    copyToClipboard(JSON.stringify(payload, null, 2));
  };

  const renderTierBadge = (tier: AdoptionTier) => {
    if (tier === "core") {
      return (
        <Badge variant="success" size="sm">
          <T context="feature adoption tier">Keep · Core</T>
        </Badge>
      );
    }
    if (tier === "active") {
      return (
        <Badge variant="info" size="sm">
          <T context="feature adoption tier">Active</T>
        </Badge>
      );
    }
    return (
      <Badge variant="outline" size="sm">
        <T context="feature adoption tier">Low use</T>
      </Badge>
    );
  };

  return (
    <section className="flex flex-col gap-3 border-t border-border/70 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-foreground">
            <T>Product tracker · Models, CLIs &amp; features</T>
          </h2>
          <p className="text-xs text-muted-foreground">
            <T>
              Ranked adoption signals combining threads, provider turns, and live feature trackers
              to decide what to keep or trim.
            </T>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            aria-label={gt`Product tracker category`}
            variant="segmented"
            value={[tab]}
            onValueChange={(next) => {
              const value = next[0];
              if (value === "models" || value === "clis" || value === "features") setTab(value);
            }}
          >
            <Toggle value="models">
              <T>
                Models (<Var>{rankedModels.length}</Var>)
              </T>
            </Toggle>
            <Toggle value="clis">
              <T>
                CLIs (<Var>{rankedClis.length}</Var>)
              </T>
            </Toggle>
            <Toggle value="features">
              <T>
                Features (<Var>{rankedFeatures.length}</Var>)
              </T>
            </Toggle>
          </ToggleGroup>

          <Button size="xs" variant="outline" onClick={handleCopyReport}>
            {isCopied ? (
              <CheckIcon aria-hidden className="size-3.5 text-success" />
            ) : (
              <CopyIcon aria-hidden className="size-3.5" />
            )}
            {isCopied ? <T>Copied JSON</T> : <T>Export JSON</T>}
          </Button>

          <Button size="xs" variant="ghost" onClick={resetProductUsageTracker}>
            <RotateCcwIcon aria-hidden className="size-3.5" />
            <T>Reset</T>
          </Button>
        </div>
      </div>

      {activeRows.length === 0 ? (
        <div className="rounded-xl border border-border/60 bg-card/60 px-4 py-8 text-center text-xs text-muted-foreground">
          {tab === "features" ? (
            <T>
              No feature interactions recorded yet. Use slash commands, processes, sidebar actions,
              or the Remote PWA to populate this tracker.
            </T>
          ) : (
            <T>No model or CLI usage recorded yet.</T>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/65 bg-card/60">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 pl-3 font-normal">#</th>
                <th className="w-full py-2 font-normal">
                  {tab === "models" ? (
                    <T>Model</T>
                  ) : tab === "clis" ? (
                    <T>CLI / Provider</T>
                  ) : (
                    <T>Feature</T>
                  )}
                </th>
                <th className="hidden py-2 pl-4 text-right font-normal sm:table-cell">
                  <T>Activity</T>
                </th>
                <th className="py-2 pl-4 text-right font-normal">
                  <T context="column heading, percentage share">Share</T>
                </th>
                <th className="py-2 pr-3 pl-4 text-right font-normal">
                  <T>Signal</T>
                </th>
              </tr>
            </thead>
            <tbody>
              {activeRows.slice(0, 25).map((row, index) => (
                <tr
                  key={row.id}
                  className="border-b border-border/45 text-xs last:border-b-0 hover:bg-muted/40"
                >
                  <td className="py-2.5 pr-3 pl-3 text-muted-foreground tabular-nums">
                    {index + 1}
                  </td>
                  <td className="max-w-0 py-2.5">
                    <div className="flex flex-col gap-0.5">
                      <span className="truncate font-mono text-xs font-medium text-foreground">
                        {row.label}
                      </span>
                      <span className="truncate text-2xs text-muted-foreground">
                        {row.subtitle}
                      </span>
                    </div>
                  </td>
                  <td className="hidden py-2.5 pl-4 text-right whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                    {row.detail}
                  </td>
                  <td className="py-2.5 pl-4 text-right whitespace-nowrap font-medium text-foreground tabular-nums">
                    {row.sharePercent}%
                  </td>
                  <td className="py-2.5 pr-3 pl-4 text-right whitespace-nowrap">
                    {renderTierBadge(row.tier)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
