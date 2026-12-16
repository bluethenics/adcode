import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirected away from documentation");
  },
  usePathname: () => "/docs/workbench-all-features",
}));

import DocsIndex from "../src/app/docs/page";
import sitemap from "../src/app/sitemap";
import { DocsSearch, docsSearchKeyAction } from "../src/components/DocsSearch";
import { Nav } from "../src/components/Nav";
import { allDocs, getDoc, recentDocs, type DocSection } from "../src/lib/docs";
import { allPosts } from "../src/lib/posts";

const SEARCH_SECTIONS: DocSection[] = [
  {
    title: "Languages",
    pages: [
      {
        slug: "python-debugging",
        title: "Debug Python",
        section: "Languages",
        description: "Pause a Python program at a breakpoint and inspect every value.",
        body: "",
        related: [],
        order: 0,
        authored: false,
      },
      {
        slug: "typescript-intelligence",
        title: "TypeScript intelligence",
        section: "Languages",
        description: "Accurate suggestions and navigation for TypeScript projects.",
        body: "",
        related: [],
        order: 1,
        authored: false,
      },
    ],
  },
  {
    title: "Git",
    pages: [
      {
        slug: "git-history",
        title: "File history",
        section: "Git",
        description: "Open earlier versions of the current file.",
        body: "",
        related: [],
        order: 0,
        authored: false,
      },
    ],
  },
];

function renderSearch(query: string): string {
  return renderToStaticMarkup(
    <DocsSearch sections={SEARCH_SECTIONS} initialQuery={query} />,
  );
}

/**
 * `?q=` is read on the server so the `SearchAction` in `webSite()` is a true claim, which
 * makes `searchParams` a required prop. Passing an empty object here is the bare `/docs`
 * request; `renderDocsIndex("terminal")` is the URL a crawler builds from the template.
 */
async function renderDocsIndex(query?: string): Promise<string> {
  const searchParams = Promise.resolve(query === undefined ? {} : { q: query });
  const stream = await renderToReadableStream(await DocsIndex({ searchParams }));
  return new Response(stream).text();
}

describe("public documentation navigation", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline test")));
  });

  it("offers Guides in the shared header and marks every docs article as current", () => {
    const markup = renderToStaticMarkup(<Nav />);

    expect(markup).toContain('href="/docs"');
    expect(markup).toContain('aria-current="page"');
    expect(markup).toContain(">Guides</a>");
  });

  it("renders the generated feature guide instead of redirecting readers home", async () => {
    const markup = await renderDocsIndex();

    expect(markup).toContain("Find a guide for your version");
    const search = markup.indexOf('id="docs-search-input"');
    expect(search).toBeGreaterThan(-1);
    expect(markup.indexOf('aria-label="Getting started"')).toBeGreaterThan(search);
    expect(markup).toContain('href="/docs/workbench-all-features"');
    expect(markup).toContain("All Features");
    expect(markup).toContain('href="/docs/whats-new-3-1"');
    expect(markup).toContain("ADCode 2.9 reference");
    for (const path of ["adcode-3-studio-guide", "adcode-3-moving-from-2-9", "adcode-in-your-browser", "design-with-an-agent"]) {
      expect(markup).toContain(`href="/docs/${path}"`);
    }
    expect(markup).toContain("Settings → About");
    expect(markup).not.toContain("adcode open .");
  });

  it("exposes a compact section rail and distinct entries to the responsive stylesheet", async () => {
    const markup = await renderDocsIndex();

    expect(markup).toContain('class="dx-nav"');
    expect(markup).toContain('class="dx-item"');
  });

  it("keeps sidebar groups independent so hydration matches the server HTML", async () => {
    // A shared `name` makes <details> an exclusive native accordion: the browser
    // closes all but the first open group while parsing, and React hydrates a
    // mismatch on every docs page. Groups must carry no name.
    const markup = await renderDocsIndex();

    expect(markup).toContain("<details");
    expect(markup).not.toContain('name="docs-section"');
  });

  it("offers an accessible search for the documentation index", async () => {
    const markup = await renderDocsIndex();

    expect(markup).toContain('role="search"');
    expect(markup).toContain('type="search"');
    expect(markup).toContain('placeholder="Search documentation"');
    expect(markup).toContain("Press <kbd>/</kbd> to search");
  });

  it("matches every search word and preserves the matching section", () => {
    const markup = renderSearch("python breakpoint");

    expect(markup).toContain("Languages");
    expect(markup).toContain('href="/docs/python-debugging"');
    expect(markup).toContain("1 page found");
    expect(markup).not.toContain("typescript-intelligence");
    expect(markup).not.toContain("git-history");
  });

  it("directs readers when no documentation matches", () => {
    const markup = renderSearch("cobol payments");

    expect(markup).toContain("No documentation found");
    expect(markup).toContain("Try a feature name or describe what you want to do.");
    expect(markup).not.toContain('class="dx-item"');
  });

  it("maps documentation search shortcuts without stealing keys from other fields", () => {
    expect(docsSearchKeyAction({ key: "/", isTyping: false, isSearchFocused: false })).toBe("focus");
    expect(docsSearchKeyAction({ key: "/", isTyping: true, isSearchFocused: false })).toBeNull();
    expect(docsSearchKeyAction({ key: "Escape", isTyping: true, isSearchFocused: true })).toBe("clear");
    expect(docsSearchKeyAction({ key: "Escape", isTyping: false, isSearchFocused: false })).toBeNull();
  });

  it("keeps internal command and implementation language out of public documentation", async () => {
    const pages = await allDocs();
    const publicBodies = pages.map((page) => page.body).join("\n");
    for (const page of pages) {
      expect(page.body.startsWith(`# ${page.title}\n`), page.slug).toBe(false);
    }

    expect(publicBodies).not.toMatch(/\((?:command|setting):/i);
    expect(publicBodies).not.toMatch(/Settings\s*→\s*adcode\.|CmdOrCtrl/i);
    expect(publicBodies).not.toMatch(/developer tools|internal adapters?|registration contract/i);
  });

  it("gives users availability guidance without operator rationale", async () => {
    const installation = await getDoc("installing-adcode");

    expect(installation?.body).toContain("choose **Open Anyway**");
    expect(installation?.body).not.toMatch(
      /paid Apple Developer|notaris|notariz|code-sign|Mark of the Web|zone tag/i,
    );
  });

  it("publishes the docs index and feature guides in the sitemap", async () => {
    const locations = (await sitemap()).map((entry) => entry.url);

    expect(locations).toContainEqual(expect.stringMatching(/\/docs$/));
    expect(locations).toContainEqual(
      expect.stringMatching(/\/docs\/workbench-all-features$/),
    );
  });

  it("connects the prompt library guide, blog walkthrough and 3.1 release notes", async () => {
    const guide = await getDoc("adcode-3-prompt-library");
    const walkthrough = (await allPosts({ surface: "blog" })).find(
      (post) => post.slug === "adcode-3-review-a-project-brief",
    );
    const release = await getDoc("whats-new-3-1");

    expect(guide?.related).toContain("adcode-3-review-a-project-brief");
    expect(walkthrough?.related).toContain("adcode-3-prompt-library");
    expect((await getDoc("adcode-3-review-a-project-brief"))?.body).toContain("Review context for my agent");
    expect(release?.body).toContain("/docs/adcode-3-prompt-library");
    expect(release?.body).toContain("/docs/adcode-3-review-a-project-brief");
  });

  it("returns the newest authored docs first, preserving the guide order within each day", async () => {
    const recent = await recentDocs(6);

    expect(recent.length).toBe(6);
    expect(recent.every((page) => page.authored)).toBe(true);
    expect(recent.map((page) => page.slug)).toEqual([
      "adcode-3-prompt-library",
      "adcode-3-review-a-project-brief",
      "whats-new-3-1",
      "adcode-3-studio-guide",
      "multi-agent-worktrees-and-providers",
      "built-in-editor-lsp-and-git-blame",
    ]);
  });

  it("shelves the newest docs ahead of the reference, newest first", async () => {
    const markup = await renderDocsIndex();

    expect(markup).toContain("New in the docs");
    expect(markup).toContain("Dec 16, 2026");
    expect(markup).toContain("Dec 15, 2026");
    // The sidebar links older pages earlier in the document, so compare positions
    // inside the shelf itself rather than across the whole page.
    const shelf = markup.slice(markup.indexOf("New in the docs"));
    const first = shelf.indexOf("/docs/adcode-3-prompt-library");
    const second = shelf.indexOf("/docs/adcode-3-review-a-project-brief");
    const release = shelf.indexOf("/docs/whats-new-3-1");
    const tour = shelf.indexOf("/docs/adcode-3-studio-guide");
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(release).toBeGreaterThan(second);
    expect(tour).toBeGreaterThan(release);
  });
});
