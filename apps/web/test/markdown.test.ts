import { describe, expect, it } from "vitest";
import { renderMarkdown } from "../src/lib/markdown";

/**
 * The renderer behind every docs page, the admin preview, and the legal pages.
 * New block types must earn their place the same way the old ones did: exact HTML
 * for the happy path, and source text - never markup - for anything hostile.
 */
describe("fenced code boxes", () => {
  it("renders a labelled box with a copy button", () => {
    const html = renderMarkdown("```bash\nadcode open .\n```");
    expect(html).toContain('class="codebox"');
    expect(html).toContain('class="codebox-lang">bash</span>');
    expect(html).toContain('data-codebox-copy');
    expect(html).toContain("adcode open .");
  });

  it("names prompt blocks Prompt", () => {
    expect(renderMarkdown("```prompt\nDo the thing.\n```")).toContain(">Prompt</span>");
  });

  it("labels an unlanguaged block Code", () => {
    expect(renderMarkdown("```\nplain\n```")).toContain(">Code</span>");
  });

  it("escapes code instead of executing it", () => {
    const html = renderMarkdown("```html\n<script>alert(1)</script>\n```");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("still renders an unclosed fence rather than swallowing the page", () => {
    const html = renderMarkdown("```js\nconst a = 1;");
    expect(html).toContain('class="codebox"');
    expect(html).toContain("const a = 1;");
  });
});

describe("indented code boxes", () => {
  it("makes installer blocks copyable even at the start of a document", () => {
    const html = renderMarkdown("    curl -fsSL https://example.com/install.sh | sh\n\nWindows\n\n    irm https://example.com/install.ps1 | iex");
    expect(html.match(/data-codebox-copy/g)).toHaveLength(2);
    expect(html).toContain("<pre tabindex=\"0\"><code>curl -fsSL https://example.com/install.sh | sh</code></pre>");
    expect(html).toContain("<p>Windows</p>");
  });

  it("preserves nested indentation and internal blank lines, and escapes code", () => {
    const html = renderMarkdown("    if (ready) {\n        <script>\n\n        run();\n    }\n\n## Next");
    expect(html).toContain("if (ready) {\n    &lt;script&gt;\n\n    run();\n}");
    expect(html).not.toContain("<script>");
    expect(html).toContain("<h2>Next</h2>");
  });

  it("accepts a tab indent without turning paragraph continuations into code", () => {
    expect(renderMarkdown("\tadcode open .")).toContain("<pre tabindex=\"0\"><code>adcode open .</code></pre>");
    expect(renderMarkdown("A paragraph\n    continued on the next line")).toBe("<p>A paragraph continued on the next line</p>");
  });
});

describe("images", () => {
  it("figures a lone https image with its alt as caption", () => {
    const html = renderMarkdown("![The editor at work](https://example.com/shot.png)");
    expect(html).toContain('class="prose-media"');
    expect(html).toContain('src="https://example.com/shot.png"');
    expect(html).toContain("<figcaption>The editor at work</figcaption>");
  });

  it("accepts site-relative sources", () => {
    expect(renderMarkdown("![](/assets/post-pa-1.png)")).toContain('src="/assets/post-pa-1.png"');
  });

  it("omits the caption when there is no alt text", () => {
    const html = renderMarkdown("![](https://example.com/shot.png)");
    expect(html).toContain("<figure");
    expect(html).not.toContain("figcaption");
  });

  it("refuses data: and javascript: sources as text, never as images", () => {
    expect(renderMarkdown("![x](data:image/png;base64,AAA)")).not.toContain("<img");
    expect(renderMarkdown("![x](javascript:alert(1))")).not.toContain("<img");
  });

  it("renders an inline image inside a sentence", () => {
    const html = renderMarkdown("See the toggle ![on](https://example.com/on.png) above.");
    expect(html).toContain("<p>");
    expect(html).toContain('class="prose-img"');
  });
});

describe("video embeds", () => {
  it("embeds a bare YouTube id on the privacy host", () => {
    const html = renderMarkdown("@[youtube](dQw4w9WgXcQ)");
    expect(html).toContain('class="video-embed"');
    expect(html).toContain("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(html).not.toContain("youtube.com/watch");
  });

  it("accepts watch, share, and shorts links", () => {
    expect(renderMarkdown("@[youtube](https://www.youtube.com/watch?v=dQw4w9WgXcQ)")).toContain(
      "/embed/dQw4w9WgXcQ",
    );
    expect(renderMarkdown("@[youtube](https://youtu.be/dQw4w9WgXcQ)")).toContain(
      "/embed/dQw4w9WgXcQ",
    );
    expect(renderMarkdown("@[youtube](https://www.youtube.com/shorts/dQw4w9WgXcQ)")).toContain(
      "/embed/dQw4w9WgXcQ",
    );
  });

  it("embeds Vimeo ids and links", () => {
    expect(renderMarkdown("@[vimeo](123456789)")).toContain(
      "https://player.vimeo.com/video/123456789",
    );
    expect(renderMarkdown("@[vimeo](https://vimeo.com/123456789)")).toContain(
      "https://player.vimeo.com/video/123456789",
    );
  });

  it("renders unknown hosts and bad ids as text, never as frames", () => {
    expect(renderMarkdown("@[youtube](https://evil.test/x)")).not.toContain("<iframe");
    expect(renderMarkdown("@[youtube](not-an-id!!)")).not.toContain("<iframe");
    expect(renderMarkdown("@[daily](12345)")).not.toContain("<iframe");
  });
});

describe("quotes and the old contract", () => {
  it("renders consecutive quote lines as one blockquote", () => {
    const html = renderMarkdown("> First.\n> Second.");
    expect(html).toContain("<blockquote>");
    expect(html).toContain("First. Second.");
  });

  it("keeps headings, lists, links, and escaping as they were", () => {
    const html = renderMarkdown("## Title\n\n- a\n- b\n\n[Docs](/docs) and **bold**.");
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<ul><li>a</li><li>b</li></ul>");
    expect(html).toContain('<a href="/docs">Docs</a>');
    expect(html).toContain("<strong>bold</strong>");
    expect(renderMarkdown("<img src=x onerror=alert(1)>")).not.toContain("<img");
  });
});

describe("heading anchors", () => {
  it("gives a heading an id from a trailing {#anchor}, and leaves other headings alone", () => {
    expect(renderMarkdown("### Sponsored cards {#sponsored-cards}")).toBe('<h3 id="sponsored-cards">Sponsored cards</h3>');
    expect(renderMarkdown("## Plain")).toBe("<h2>Plain</h2>");
    expect(renderMarkdown('## Bad {#"><script>}')).not.toContain("<script>");
  });
});

describe("tables", () => {
  it("renders a pipe table with column headers, row headers and escaped cells", () => {
    const html = renderMarkdown(["| | ADCode | Codex |", "|---|---|:---:|", "| Price | **$0** | $20 |", "| Note | <b>x</b> | [plans](/pricing) |"].join("\n"));
    expect(html).toContain('<div class="table-scroll" role="region" aria-label="Table" tabindex="0"><table>');
    expect(html).toContain('<th scope="col">ADCode</th>');
    expect(html).toContain('<th scope="row">Price</th><td><strong>$0</strong></td><td>$20</td>');
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain('<a href="/pricing"');
    expect(html).not.toContain("<b>x</b>");
  });

  it("ends the table at the first line that is not a row, and needs its divider", () => {
    const html = renderMarkdown(["| a | b |", "|---|---|", "| 1 | 2 |", "After the table."].join("\n"));
    expect(html).toContain("</table></div>\n<p>After the table.</p>");
    expect(renderMarkdown("| not | a table |")).toBe("<p>| not | a table |</p>");
  });
});
