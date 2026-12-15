import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "@/components/IntentLink";
import { JsonLd } from "@/components/JsonLd";
import { Reader } from "@/components/Reader";
import { allReleases, type ReleaseNote } from "@/lib/releases";
import { renderMarkdown } from "@/lib/markdown";
import { metaDescription, pageMetadata } from "@/lib/seo";
import { url } from "@/lib/site";
import { cache } from "react";

export const revalidate = 60;
type Props = { params: Promise<{ version: string }> };

const findEdition = cache(async (version: string) => {
  const releases = await allReleases();
  if (!releases.length) redirect("/versions");
  const index = releases.findIndex((item) => item.version === version);
  const note = releases[index];
  if (!note) notFound();
  return { note, newer: releases[index - 1], older: releases[index + 1] };
});

function describe(note: ReleaseNote) {
  const path = "/versions/" + encodeURIComponent(note.version);
  const title = "ADCode " + note.version + " release notes";
  const summary = (note.highlights[0] || note.body || note.title)
    .replace(/^ADCode [\d.]+\s*\n/i, "")
    .replace(/^[-#]\s*/, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_#`]/g, "");
  return { path, title, description: metaDescription(`${title} (${note.published}) — ${summary}`) };
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { note } = await findEdition((await params).version);
  const page = describe(note);
  return pageMetadata({
    ...page,
    title: { absolute: page.title },
    socialTitle: note.title,
    type: "article",
    section: "Release notes",
    publishedTime: note.published,
    modifiedTime: note.updated ?? note.published,
  });
}
export default async function Edition({ params }: Props) {
  const { note, newer, older } = await findEdition((await params).version);
  const page = describe(note);
  return (
    <Reader name={"v" + note.version} parent={{ name: "Versions", path: "/versions" }} page={page}>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "TechArticle",
          mainEntityOfPage: { "@id": url(page.path + "#page") },
          headline: note.title,
          datePublished: note.published,
          dateModified: note.updated ?? note.published,
          author: { "@id": url("/#organization") },
          publisher: { "@id": url("/#organization") },
          about: { "@id": url("/#app") },
          description: page.description,
          image: url("/opengraph-image.png"),
        }}
      />
      <article className="edition-page">
        <header className="reader-head">
          <p className="edition-meta">
            ADCode {note.version} · <time dateTime={note.published}>{note.published}</time>
          </p>
          <h1>{note.title}</h1>
          {newer && (
            <p>
              These notes describe an earlier release. <Link href="/versions">See the current download</Link>.
            </p>
          )}
        </header>
        {note.highlights.length > 0 && (
          <section className="edition-highlights">
            <h2>Highlights</h2>
            <ul>
              {note.highlights.map((highlight) => (
                <li key={highlight}>{highlight}</li>
              ))}
            </ul>
          </section>
        )}
        <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(note.body) }} />
      </article>
      <nav className="reader-next" aria-label="Browse releases">
        {older && (
          <Link href={"/versions/" + encodeURIComponent(older.version)}>← Older · {older.version}</Link>
        )}
        <Link href="/versions#releases">All releases</Link>
        {newer ? (
          <Link href={"/versions/" + encodeURIComponent(newer.version)}>Newer · {newer.version} →</Link>
        ) : (
          <Link href="/versions">Get ADCode →</Link>
        )}
      </nav>
    </Reader>
  );
}
