export const demos = [
  {
    agent: "Claude Code",
    icon: "claude",
    title: "Add a 7-day view",
    prompt: "Add a 7-day view to the traffic chart.",
    before: "const data = visits;",
    after: "const data = visits.slice(-days);",
  },
  {
    agent: "Codex",
    icon: "codex",
    title: "Filter by source",
    prompt: "Filter visits by traffic source.",
    before: "const data = visits;",
    after: "const data = bySource(visits, source);",
  },
  {
    agent: "Grok Build",
    icon: "cursor",
    title: "Compare periods",
    prompt: "Compare traffic with the previous period.",
    before: "const series = [visits];",
    after: "const series = [visits, previous];",
  },
  {
    agent: "OpenCode",
    icon: "opencode",
    title: "Add a bar chart",
    prompt: "Let me switch to a bar chart.",
    before: "return <Line data={data} />;",
    after: "return <Chart type={type} data={data} />;",
  },
] as const;
export type Demo = (typeof demos)[number]["icon"];
export type Changes = Record<Demo, boolean>;
