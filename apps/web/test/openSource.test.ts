import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { FAQ } from "../src/lib/schema";
import { SOURCE } from "../src/lib/site";
import { GET as llms } from "../src/app/llms.txt/route";
import { GET as llmsFull } from "../src/app/llms-full.txt/route";

const read = (relative: string): string =>
  readFileSync(new URL(`../src/${relative}`, import.meta.url), "utf8");

describe("the site says ADCode is open source", () => {
  it("keeps the facts in one place", () => {
    expect(SOURCE).toEqual({
      repo: "https://github.com/bluethenics/adcode",
      licence: "MIT",
      websiteLicence: "Apache-2.0",
      websiteLicenceUrl: "https://github.com/bluethenics/adcode/blob/website/main/LICENSE",
      licenceUrl: "https://github.com/bluethenics/adcode/blob/main/LICENSE",
    });
  });

  it("links to the source from the footer, from the shared constant", () => {
    const footer = read("components/Footer.tsx");
    expect(footer).toContain("SOURCE.repo");
    expect(footer).toContain("SOURCE.licence");
    expect(footer).toContain("Source code");
  });

  it("answers the question in the FAQ", () => {
    const item = FAQ.find((one) => /open source/i.test(one.q));
    expect(item).toBeDefined();
    expect(item!.a).toContain("MIT License");
    expect(item!.a).toContain("Apache License 2.0");
    expect(item!.a).toContain("github.com/bluethenics/adcode");
  });

  it("tells language models too, in both files", async () => {
    // Offline: the routes also list posts and releases from the API, and this is about the
    // licence lines, not about whether production answered today.
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline in tests"); });
    vi.stubEnv("SUPABASE_URL", "");
    for (const route of [llms, llmsFull]) {
      const text = await (await route()).text();
      expect(text).toContain(SOURCE.licenceUrl);
      expect(text).toContain(SOURCE.websiteLicenceUrl);
      expect(text).toContain("Apache-2.0");
      expect(text).toContain(SOURCE.repo);
    }
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});

describe("the terms no longer contradict the licence", () => {
  const terms = read("app/terms/page.tsx");

  it("links to the desktop and website licences on their own branches", () => {
    expect(terms).toContain(SOURCE.licenceUrl);
    expect(terms).toContain(SOURCE.websiteLicenceUrl);
    expect(terms).toContain("Apache License 2.0");
  });

  it("does not claim a revocable licence or forbid resale of the code", () => {
    expect(terms).not.toContain("revocable licence");
    expect(terms).not.toContain("resell or sublicense the editor");
  });

  it("keeps the rules that protect the service", () => {
    expect(terms).toContain("as though it were official");
    expect(terms).toContain("record receipts");
  });
});

describe("the FAQ does not over-claim", () => {
  it("does not say only official builds can earn", () => {
    // A build from source talks to the same server and earns the same way; what the server
    // checks is the receipt, not which build sent it.
    const item = FAQ.find((one) => /open source/i.test(one.q));
    expect(item?.a).not.toContain("apply to the official builds");
    expect(item?.a).toContain("receipt");
  });
});
