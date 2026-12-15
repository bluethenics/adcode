import type { ReactNode } from "react";
import { Breadcrumbs } from "./Breadcrumbs";
import { JsonLd } from "./JsonLd";
import { breadcrumbs } from "@/lib/schema";
import { url } from "@/lib/site";

interface Props {
  page: { title: string; description: string; path: string };
  name: string;
  parent?: { name: string; path: string };
  type?: "AboutPage" | "WebPage";
  children: ReactNode;
}

export function Reader({ page, name, parent, type = "WebPage", children }: Props) {
  const trail = [{ name: "Home", path: "/" }, ...(parent ? [parent] : []), { name, path: page.path }];
  return (
    <div className="ac ac-reader">
      <JsonLd data={breadcrumbs(trail)} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": type,
          "@id": url(page.path + "#page"),
          url: url(page.path),
          name: page.title,
          description: page.description,
          inLanguage: "en",
          isPartOf: { "@id": url("/#website") },
          publisher: { "@id": url("/#organization") },
          about: { "@id": url(type === "AboutPage" ? "/#organization" : "/#app") },
        }}
      />
      <div className="ac-wrap">
        <Breadcrumbs
          items={trail.map((item, i) =>
            i === trail.length - 1 ? { name: item.name } : { name: item.name, href: item.path },
          )}
        />
        {children}
      </div>
    </div>
  );
}
