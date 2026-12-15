"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide";
import { Icon } from "./Icon";
import Link from "./IntentLink";
import type { ReleaseNote } from "@/lib/releases";

type Entry = Pick<ReleaseNote, "version" | "title" | "published" | "highlights">;

export function ReleaseIndex({ entries }: { entries: readonly Entry[] }) {
  const [query, setQuery] = useState("");
  const terms = query
    .trim()
    .toLowerCase()
    .replace(/^v(?=\d)/, "")
    .split(/\s+/);
  const matches = entries.filter((entry) => {
    const version = /^\d+\.\d+$/.test(entry.version) ? entry.version + ".0" : entry.version;
    const text = [version, entry.title, entry.published, ...entry.highlights].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  return (
    <>
      <div className="reader-filter">
        <label>
          Search release history
          <input
            type="search"
            value={query}
            placeholder="Version, feature or date"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span role="status">
          {matches.length} {matches.length === 1 ? "release" : "releases"}
        </span>
        {query && (
          <button type="button" className="textbtn" onClick={() => setQuery("")}>
            Clear
          </button>
        )}
      </div>
      {!matches.length && <p>No matching releases. Try a shorter phrase or a version number.</p>}
      <ol className="edition-list">
        {matches.map((entry) => (
          <li id={"v" + entry.version} key={entry.version}>
            <Link id={"release-" + entry.version} href={"/versions/" + encodeURIComponent(entry.version)}>
              <span>
                <b>v{entry.version}</b>
                <time dateTime={entry.published}>{entry.published}</time>
              </span>
              <strong>{entry.title}</strong>
              <Icon node={ArrowUpRight} />
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}
