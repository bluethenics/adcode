/**
 * What ADCode Studio adds on top of the chat and agent app, in one table.
 *
 * The Feature guide page and docs/user/adcode-features.md both read from here, so a feature
 * is documented everywhere or nowhere. Add a row when you add a feature; featureTable.test.ts
 * fails if the written guide is out of date.
 */
import { msg } from "gt-react";

import { m } from "../i18n/messages";

export type FeatureGroup = "earn" | "models" | "agents";

export interface AdcodeFeature {
  readonly id: string;
  readonly group: FeatureGroup;
  readonly title: string;
  /** One sentence for somebody who has never seen it. */
  readonly plain: string;
  /** Why this beats what they would otherwise do. */
  readonly why: string;
  readonly how: readonly string[];
  /** A settings page that opens it, when the feature has one. */
  readonly to?: "/settings/adcode" | "/settings/providers";
  /** A sentence to paste into a chat, for features that live in the agent's tools. */
  readonly tryIt?: string;
}

export const FEATURE_GROUPS: Readonly<Record<FeatureGroup, string>> = {
  earn: msg("Earn and spend"),
  models: msg("Models and accounts"),
  agents: msg("Agents"),
};

export const ADCODE_FEATURES: readonly AdcodeFeature[] = [
  {
    id: "account",
    group: "earn",
    title: msg("Sign in and keep what you earn"),
    plain: msg("Link a Google, GitHub or email sign-in so your earnings and credits follow you."),
    why: msg(
      "Without a sign-in your earnings belong to this device alone. With one you can use them anywhere and nothing is lost when you reinstall.",
    ),
    how: [
      msg("Open Settings and choose ADCode account."),
      msg("Pick Continue with Google, Continue with GitHub, or Use email."),
      msg("Finish in the browser tab that opens. The app signs in by itself when you come back."),
    ],
    to: "/settings/adcode",
  },
  {
    id: "cards",
    group: "earn",
    title: msg("Sponsored cards that pay you"),
    plain: msg("A small card now and then. Each one you see pays you a fraction of a cent."),
    why: msg(
      "It is the trade for free models: you see an occasional card, you get paid, and you can turn the cards off whenever you like.",
    ),
    how: [
      msg("Open Settings, then ADCode account, then Sponsored cards."),
      msg(
        "Choose how often cards appear: Off, Light, Standard or Max. The amount under each choice is what it can earn a day.",
      ),
      msg("Dismiss a card with its close button. Hovering a card pauses its timer."),
    ],
    to: "/settings/adcode",
  },
  {
    id: "credits",
    group: "earn",
    title: msg("Turn earnings into AI credits"),
    plain: msg(
      "Convert what the cards paid you into credits for the paid models, or withdraw it on the website.",
    ),
    why: msg(
      "Your attention pays for the models you use, so a heavy week of coding can cost nothing.",
    ),
    how: [
      msg("Open Settings, then ADCode account, then Earnings & credits."),
      msg("Press Convert, choose how much to convert, and read the quote."),
      msg("Confirm. The credits show up on your account straight away."),
    ],
    to: "/settings/adcode",
  },
  {
    id: "models",
    group: "models",
    title: msg("ADCode models in OpenCode"),
    plain: msg("Run OpenCode on ADCode's free and credit-paid models without an API key."),
    why: msg(
      "OpenCode normally needs a key for every provider. This gives it one provider that works with your ADCode account, with the free models first.",
    ),
    how: [
      msg("Sign in under Settings, ADCode account."),
      msg("Scroll to ADCode models and press Add to OpenCode."),
      msg(
        "Start a thread and pick a model from ADCode models. Press Update there after the model list changes.",
      ),
    ],
    to: "/settings/adcode",
  },
  {
    id: "accounts",
    group: "models",
    title: msg("Several Claude Code and Codex accounts"),
    plain: msg(
      "Add more than one sign-in for Claude Code or Codex and pick which one a thread uses.",
    ),
    why: msg(
      "When one account hits its limit you switch to another instead of waiting, and work and personal accounts stay apart.",
    ),
    how: [
      msg("Open Settings, then Providers."),
      msg("Press Add provider and choose Claude or Codex."),
      msg("Name it, sign in, and select it from the model picker when you start a thread."),
    ],
    to: "/settings/providers",
  },
  {
    id: "memory",
    group: "agents",
    title: msg("One memory for every agent"),
    plain: msg(
      "Agents write down decisions and conventions, and every other agent in the project reads them.",
    ),
    why: msg(
      "Switching from Claude Code to Codex to OpenCode no longer resets what the project knows. The notes are plain markdown in your project folder, so you can read, edit and commit them.",
    ),
    how: [
      msg(
        "Nothing to switch on. Agents in a thread have four tools: adcode_memory_context, adcode_memory_search, adcode_memory_read and adcode_memory_write.",
      ),
      msg(
        "Ask an agent to start with the project memory, or to record a decision when you make one.",
      ),
      msg("Find the notes in .adcode/memory inside the project. Edit them like any other file."),
    ],
    tryIt: msg("Read the project memory first, and record any decision we make in this thread."),
  },
];

/** The guide as markdown, kept in docs/user/adcode-features.md by featureTable.test.ts. */
export function renderFeatureGuideMarkdown(
  features: readonly AdcodeFeature[] = ADCODE_FEATURES,
): string {
  const lines = [
    "# What ADCode Studio adds",
    "",
    "Generated from `apps/web/src/adcode/featureTable.ts`. Edit the table, not this file.",
    "",
  ];
  for (const group of Object.keys(FEATURE_GROUPS) as FeatureGroup[]) {
    const inGroup = features.filter((feature) => feature.group === group);
    if (inGroup.length === 0) continue;
    lines.push(`## ${m(FEATURE_GROUPS[group])}`, "");
    for (const feature of inGroup) {
      lines.push(
        `### ${m(feature.title)}`,
        "",
        m(feature.plain),
        "",
        `**Why it is better.** ${m(feature.why)}`,
        "",
      );
      feature.how.forEach((step, index) => lines.push(`${index + 1}. ${m(step)}`));
      if (feature.tryIt !== undefined) lines.push("", `Try saying: "${m(feature.tryIt)}"`);
      lines.push("");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
