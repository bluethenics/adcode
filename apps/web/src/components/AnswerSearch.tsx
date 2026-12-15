"use client";
import { useState } from "react";
import { Plus } from "lucide";
import { Icon } from "./Icon";
import Link from "./IntentLink";

export function AnswerSearch({ items }: { items: readonly { q: string; a: string }[] }) {
  const [query, setQuery] = useState("");
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = items.filter(({ q, a }) =>
    terms.every((term) => (q + " " + a).toLowerCase().includes(term)),
  );
  return (
    <div className="answer-search">
      <div className="reader-filter">
        <label>
          Search questions and answers
          <input
            value={query}
            type="search"
            placeholder="Try “worktrees” or “AI credits”"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <span role="status">
          {matches.length} {matches.length === 1 ? "answer" : "answers"}
        </span>
        {query && (
          <button className="textbtn" type="button" onClick={() => setQuery("")}>
            Clear
          </button>
        )}
      </div>
      {matches.length === 0 && (
        <p>
          No answers match that search.{" "}
          <Link href={"/docs?q=" + encodeURIComponent(query.slice(0, 120))}>Search the full guides</Link>.
        </p>
      )}
      {matches.map((item) => (
        <details key={item.q}>
          <summary>
            {item.q}
            <Icon node={Plus} />
          </summary>
          <p>{item.a}</p>
        </details>
      ))}
    </div>
  );
}
