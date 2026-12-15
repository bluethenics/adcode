import { PARENT, TEAM } from "./site";
import { FLOOR } from "./advertisers";

export const publicPages = {
  product: {
    path: "/product",
    title: "AI code editor for parallel coding agents",
    description:
      "Run Claude Code, Codex, Grok Build or OpenCode in separate Git worktrees. Review diffs, inspect diagnostics and test a change before merging it.",
  },
  about: {
    path: "/about",
    title: "About ADCode and the team at Bluethenics",
    description: `ADCode is an open-source editor published by ${PARENT.name}. Meet founder ${TEAM.founder}, see how the editor is funded and contact the team.`,
  },
  faq: {
    path: "/faq",
    title: "Questions about ADCode, AI credits and ads",
    description:
      "Find answers about installing ADCode, choosing a coding agent, using AI credits, controlling sponsored cards and measuring an ad campaign.",
  },
  campaign: {
    path: "/advertisers/guide",
    title: "How to advertise to developers in ADCode",
    description: `Plan a developer campaign at ${FLOOR.block} per ${FLOOR.views} verified views. See a sample brief, estimate a budget, choose targeting and measure signups.`,
  },
} as const;
