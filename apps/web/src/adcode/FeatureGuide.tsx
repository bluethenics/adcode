import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { CheckIcon, ChevronRightIcon, CopyIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { cn } from "~/lib/utils";
import {
  SettingsPageContainer,
  SettingsSearchTarget,
  SettingsSection,
  useSettingsSearchTargetId,
} from "../components/settings/settingsLayout";
import {
  ADCODE_FEATURES,
  FEATURE_GROUPS,
  featureSearchId,
  type AdcodeFeature,
  type FeatureGroup,
} from "./featureTable";

function CopyPrompt({ text }: { readonly text: string }) {
  const gt = useGT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 py-1.5 pr-1.5 pl-3 text-sm">
      <span className="min-w-0 flex-1 text-foreground">{text}</span>
      <Button
        variant="ghost-muted"
        size="icon-sm"
        aria-label={copied ? gt`Copied` : gt`Copy this sentence`}
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  );
}

function FeatureRow({ feature }: { readonly feature: AdcodeFeature }) {
  const navigate = useNavigate();
  const m = useMessages();
  const target = feature.to;
  const id = featureSearchId(feature);
  const isSearchTarget = useSettingsSearchTargetId() === id;
  const [open, setOpen] = useState(false);
  const [wasSearchTarget, setWasSearchTarget] = useState(false);
  if (wasSearchTarget !== isSearchTarget) {
    setWasSearchTarget(isSearchTarget);
    if (isSearchTarget) setOpen(true);
  }
  return (
    <SettingsSearchTarget id={id} className="border-b border-border/60 last:border-b-0">
      <Collapsible className="group/feature" open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger
          className={cn(
            "flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none sm:px-5",
            "transition-colors duration-150 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          )}
        >
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[open]/feature:rotate-90" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-foreground">{m(feature.title)}</span>
            <span className="block text-xs text-muted-foreground">{m(feature.plain)}</span>
          </span>
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="grid gap-3 px-4 pb-4 pl-11 sm:px-5 sm:pl-12">
            <p className="text-sm text-muted-foreground">{m(feature.why)}</p>
            <ol className="grid list-decimal gap-1.5 pl-5 text-sm text-foreground marker:text-muted-foreground">
              {feature.how.map((step) => (
                <li key={m(step)}>{m(step)}</li>
              ))}
            </ol>
            {feature.tryIt === undefined ? null : <CopyPrompt text={m(feature.tryIt)} />}
            {target === undefined ? null : (
              <div>
                <Button variant="outline" size="sm" onClick={() => void navigate({ to: target })}>
                  <T>Open it</T>
                </Button>
              </div>
            )}
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </SettingsSearchTarget>
  );
}

export function FeatureGuide() {
  const m = useMessages();
  const groups = Object.keys(FEATURE_GROUPS) as FeatureGroup[];
  return (
    <SettingsPageContainer>
      <SettingsSearchTarget
        id="adcode-feature-guide"
        className="max-w-prose text-sm text-muted-foreground"
      >
        <T>
          What ADCode Studio adds to the chat and agent app, and how to use each part. Everything
          here is also in the settings search.
        </T>
      </SettingsSearchTarget>
      {groups.map((group) => (
        <SettingsSection key={group} title={m(FEATURE_GROUPS[group])}>
          {ADCODE_FEATURES.filter((feature) => feature.group === group).map((feature) => (
            <FeatureRow key={feature.id} feature={feature} />
          ))}
        </SettingsSection>
      ))}
    </SettingsPageContainer>
  );
}
