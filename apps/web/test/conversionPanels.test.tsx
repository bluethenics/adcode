import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { conversionFromEvents, conversionReport } from "@adcode/api/src/websiteConversion.ts";
import type { ActivationSummary } from "@adcode/api/src/activation.ts";
import type { WebsiteEvent } from "@adcode/api/src/websiteAnalytics.ts";

/** The two new admin reports render from the shapes the API sends, empty or full. */
vi.mock("../src/components/AuthProvider", () => ({ useAuth: () => ({ token: async () => null }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin", useRouter: () => ({ push: () => undefined }) }));

const { ConversionReportView } = await import("../src/components/ConversionPanel");
const { ActivationView } = await import("../src/components/ActivationPanel");

const NOW = Date.parse("2026-12-06T15:00:00Z"), DAY = 86_400_000;
const ev = (session: string, name: string, at: number, extra: Partial<WebsiteEvent> = {}): WebsiteEvent =>
  ({ id: `${session}-${name}-${at}`, session, name, path: "/", source: "t.co", campaign: "", device: "desktop", value: 0, placement: "", country: "DE", occurredAt: at, receivedAt: at, ...extra });

describe("admin conversion and activation views", () => {
  it("show the funnel, buttons by place and every breakdown", () => {
    const start = NOW - 7 * DAY;
    const raw = conversionFromEvents([ev("a", "page_view", NOW - 2 * DAY), ev("a", "web_app_open", NOW - 2 * DAY + 1, { placement: "hero-desktop-first" }), ev("b", "page_view", NOW - DAY)], start, NOW + 1);
    const html = renderToStaticMarkup(<ConversionReportView report={{ ...conversionReport(raw, start, start + 8 * DAY, NOW), days: 7 }} />);
    expect(html).toContain("Where visits drop");
    expect(html).toContain("hero desktop first");
    expect(html).toContain("By channel");
    const empty = renderToStaticMarkup(<ConversionReportView report={{ ...conversionReport({ totals: { landed: 0, cta: 0, browser: 0, desktop: 0, advertise: 0, account: 0, campaign: 0 }, breakdowns: {}, buttons: [] }, start, start + DAY, NOW), days: 1 }} />);
    expect(empty).toContain("No button presses in this period.");
  });

  it("show activation, its time to each step and where installs stop", () => {
    const report: ActivationSummary = {
      builtAt: NOW, days: 30, installs: 4, activeUsers: 9, platforms: [{ code: "desktop", users: 3 }, { code: "web", users: 1 }],
      funnel: [{ step: "first_launch", users: 4 }, { step: "ai_turn_ok", users: 2 }],
      timeTo: [{ step: "ai_turn_ok", users: 2, medianMs: 300_000, p75Ms: 900_000 }, { step: "preview_opened", users: 0, medianMs: null, p75Ms: null }],
      connected: { users: 1, byCode: [{ code: "key", users: 1 }], failed: [{ code: "local", users: 1 }] }, agents: [{ code: "cli.claude", users: 1 }],
      features: [{ feature: "ai.exportchat", users: 3, adopters: { eligible: 2, retained: 1 }, others: { eligible: 0, retained: 0 } }],
      stuck: [{ step: "ai_message", users: 2, silent: 1, friction: [{ key: "turn_failed:network", users: 1 }] }, { step: null, users: 1, silent: 1, friction: [] }],
    };
    const html = renderToStaticMarkup(<ActivationView report={report} />);
    expect(html).toContain("How far new installs get");
    expect(html).toContain("Claude Code");
    expect(html).toContain("ai.exportchat");
    expect(html).toContain("50% of 2");
    expect(renderToStaticMarkup(<ActivationView report={{ ...report, installs: 0, funnel: [], timeTo: [], features: [], stuck: [], platforms: [] }} />)).toContain("No new installs");
  });
});
