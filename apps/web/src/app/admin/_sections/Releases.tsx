"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { useAuth } from "@/components/AuthProvider";
import { apiFetch, MESSAGES } from "@/lib/api";
import { when } from "@/components/money";
import { AdminFootnote, AdminPanel, AdminWorkspace } from "@/components/AdminUI";
import { AdminLoader } from "@/components/AdminLoader";

interface ReleaseRow {
  version: string;
  title: string;
  body: string;
  highlights: string[];
  announce: boolean;
  critical: boolean;
  status: "draft" | "published";
  authoredBy: "human" | "agent";
  authorUid: string;
  publishedAt: number | null;
  updatedAt: number;
}

const EMPTY = {
  version: "",
  title: "",
  body: "",
  highlights: "",
  announce: false,
  critical: false,
};

/**
 * Release notes: what shipped, and who gets told about it.
 *
 * Two switches on this page decide whether anybody is interrupted, and they are worth
 * understanding before you use them. **Publish** puts a note on the website changelog — quiet,
 * and the right setting for almost everything. **Announce** additionally shows a card in the
 * app, once per machine, to people already running that version or newer. **Important** is
 * for security fixes and data loss, nothing else.
 *
 * Drafts written by the release script land here marked as such. Nothing a tool writes
 * reaches a user until a person on this page publishes it.
 */
export function ReleasesBody() {
  const { token } = useAuth();
  const [rows, setRows] = useState<ReleaseRow[]>([]);
  const [draft, setDraft] = useState({ ...EMPTY });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [docsDraft, setDocsDraft] = useState({ path: "", title: "", summary: "" });
  const [announced, setAnnounced] = useState<string | null>(null);

  /** Queues a release or docs announcement for people who said yes to ADCode updates. */
  const announce = async (body: Record<string, unknown>, what: string): Promise<void> => {
    setBusy(true);
    setAnnounced(null);
    const result = await apiFetch<{ queued: number; sendingEnabled: boolean }>({ path: "/admin/email/announce", token: await token(), method: "POST", body });
    setBusy(false);
    if (!result.ok) {
      setAnnounced(result.error === "invalid-state" ? `${what} was already emailed, or the note is not published yet.` : `Could not queue ${what}. Check the page path and try again.`);
      return;
    }
    setAnnounced(result.value.sendingEnabled
      ? `${what}: queued for ${result.value.queued} ${result.value.queued === 1 ? "person" : "people"}; the hourly sender delivers it.`
      : `${what}: queued for ${result.value.queued}, but sending is switched off until a postal address is set.`);
    if (body["docs"] !== undefined) setDocsDraft({ path: "", title: "", summary: "" });
  };

  const load = useCallback(async () => {
    const found = await apiFetch<{ releases: ReleaseRow[] }>({
      path: "/admin/releases",
      token: await token(),
    });
    if (found.ok) setRows(found.value.releases);
    else setError(MESSAGES[found.error]);
    setLoading(false);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const highlightList = useMemo(
    () =>
      draft.highlights
        .split("\n")
        .map((one) => one.trim())
        .filter((one) => one.length > 0)
        .slice(0, 6),
    [draft.highlights],
  );

  const save = async (status: "draft" | "published") => {
    if (busy) return;

    if (draft.version.trim().length === 0 || draft.title.trim().length === 0) {
      setError("A release note needs a version and a headline.");
      return;
    }
    const known = rows.some((row) => row.version === draft.version.trim());
    if (!known && !/^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(draft.version.trim())) {
      setError("Write the version as three numbers, such as 3.1.0. The app skips notes for versions like 3.0.");
      return;
    }

    setBusy(true);
    setError(null);
    setSaved(null);

    const result = await apiFetch<ReleaseRow>({
      path: "/admin/releases",
      token: await token(),
      method: "POST",
      body: {
        version: draft.version.trim(),
        title: draft.title.trim(),
        body: draft.body.trim(),
        highlights: highlightList,
        announce: draft.announce,
        critical: draft.critical,
        status,
      },
    });

    setBusy(false);
    if (!result.ok) {
      setError(MESSAGES[result.error]);
      return;
    }

    setSaved(
      status === "draft"
        ? "Saved as a draft. Nobody sees it yet."
        : draft.announce
          ? "Published. Editors pick it up within a few hours and each person sees the card once."
          : "Published to the changelog. No card, no interruption.",
    );
    setDraft({ ...EMPTY });
    void load();
  };

  const edit = (row: ReleaseRow) => {
    setDraft({
      version: row.version,
      title: row.title,
      body: row.body,
      highlights: row.highlights.join("\n"),
      announce: row.announce,
      critical: row.critical,
    });
    setSaved(null);
    setError(null);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loading) return <AdminLoader label="Loading releases" />;

  return (
    <>
      {error !== null && (
        <div className="notice" data-tone="error" role="alert">
          {error}
        </div>
      )}
      {saved !== null && (
        <div className="notice" data-tone="ok">
          {saved}
        </div>
      )}

      <div className="notice" data-tone="info">
        Publishing puts a note on the website changelog. That is all it does. Ticking
        <strong> Announce</strong> additionally shows a card in the ADCode app — once per
        machine, to people already on that version or newer. Most releases should be
        published without it.
      </div>

      <AdminWorkspace editor compose={
      <AdminPanel
        title="Write a release note"
        hint="Goes on the website changelog. Saving a version again edits its note."
        onSubmit={(event) => {
          event.preventDefault();
          void save("published");
        }}
      >

        <div className="field">
          <label htmlFor="r-version">Version</label>
          <span className="field-hint">
            The version this note is about, as three numbers such as 3.1.0. Saving the same
            version twice edits that note rather than adding a second one. ADCode 3 shows
            its What&apos;s new card only in apps already on this version or newer.
          </span>
          <input
            id="r-version"
            className="input"
            maxLength={32}
            placeholder="3.1.0"
            value={draft.version}
            onChange={(e) => setDraft({ ...draft, version: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="r-title">Headline</label>
          <span className="field-hint">
            {draft.title.length}/140. What somebody got, in their words — &ldquo;Search is
            twice as fast&rdquo;, not &ldquo;Refactored the search index&rdquo;.
          </span>
          <input
            id="r-title"
            className="input"
            maxLength={140}
            placeholder="Search is twice as fast"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="r-highlights">Highlights</label>
          <span className="field-hint">
            One per line. The card in the app shows the first three, so keep them to a line
            each.
          </span>
          <textarea
            id="r-highlights"
            className="textarea"
            rows={4}
            placeholder={"Search is twice as fast\nThe debugger stops on exceptions\nTerminal paste works everywhere"}
            value={draft.highlights}
            onChange={(e) => setDraft({ ...draft, highlights: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="r-body">The full note</label>
          <span className="field-hint">
            Shown on the changelog and in What&apos;s New. Markdown headings and bullet
            lists are understood; everything else is a paragraph.
          </span>
          <MarkdownEditor
            id="r-body"
            rows={10}
            placeholder="## Faster search"
            value={draft.body}
            onChange={(body) => setDraft({ ...draft, body })}
          />
        </div>

        <div className="field">
          <label>Who gets told</label>
          <label className="check">
            <input
              type="checkbox"
              checked={draft.announce}
              onChange={(e) => setDraft({ ...draft, announce: e.target.checked, critical: e.target.checked ? draft.critical : false })}
            />
            <span>
              <strong>Announce it in the app.</strong> A card, once per machine, for people
              already running this version or newer; it stays until they close it. Leave
              this off for fixes nobody needs to read about.
            </span>
          </label>

          <label className="check" data-disabled={!draft.announce}>
            <input
              type="checkbox"
              checked={draft.critical}
              disabled={!draft.announce}
              onChange={(e) => setDraft({ ...draft, critical: e.target.checked })}
            />
            <span>
              <strong>Important — do not wait for a quiet moment.</strong> The card appears
              even mid-keystroke. For security fixes and data loss only. It still respects
              a user who has turned announcements off, and it is still shown only once.
            </span>
          </label>
        </div>

        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Publish
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={() => void save("draft")}
          >
            Save draft
          </button>
        </div>
      </AdminPanel>
      }>
      <AdminPanel title="Notes" bare actions={`${rows.filter((row) => row.status === "published").length} published · ${rows.filter((row) => row.status !== "published").length} drafts`}>

      {rows.length === 0 ? (
        <div className="empty">
          <h3>No release notes yet</h3>
          <p>
            Notes you write appear here, along with any the release script has drafted for
            you to look over.
          </p>
        </div>
      ) : (
        <div className="rows">
          {rows.map((row) => (
            <div className="row" key={row.version}>
              <span className="row-main">
                <span className="row-title">
                  {row.version} — {row.title}
                </span>
                <span className="row-sub">
                  <span className="pill" data-tone={row.status === "published" ? "live" : "ended"}>
                    {row.status === "published" ? "Published" : "Draft"}
                  </span>{" "}
                  {row.announce ? "announced" : "changelog only"}
                  {row.critical ? " · important" : ""}
                  {row.authoredBy === "agent" ? " · drafted by a tool" : ""} ·{" "}
                  {when(row.publishedAt ?? row.updatedAt)}
                </span>
              </span>
              {row.status === "published" && (
                <button className="btn btn-outline btn-small" disabled={busy} onClick={() => void announce({ topic: "product", release: row.version }, row.version)}>
                  Email subscribers
                </button>
              )}
              <button className="btn btn-outline btn-small" disabled={busy} onClick={() => edit(row)}>
                Edit
              </button>
            </div>
          ))}
        </div>
      )}

      </AdminPanel>

      {/* New docs are code, not admin content, so their announcement names the page and says what it is. */}
      <AdminPanel
        title="Announce new docs"
        hint="Emails people who said yes to ADCode updates - once per docs page. Nothing is sent while email sending is switched off."
        onSubmit={(event) => {
          event.preventDefault();
          void announce({ topic: "product", docs: { path: docsDraft.path.trim(), title: docsDraft.title.trim(), summary: docsDraft.summary.trim() } }, docsDraft.path.trim());
        }}
      >
        <div className="field">
          <label htmlFor="d-path">Docs page</label>
          <input id="d-path" className="input" placeholder="/docs/background-chats" value={docsDraft.path} onChange={(e) => setDocsDraft({ ...docsDraft, path: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="d-title">Title</label>
          <input id="d-title" className="input" maxLength={120} placeholder="Run several chats at once" value={docsDraft.title} onChange={(e) => setDocsDraft({ ...docsDraft, title: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="d-summary">What it helps with</label>
          <textarea id="d-summary" className="textarea" rows={3} maxLength={600} value={docsDraft.summary} onChange={(e) => setDocsDraft({ ...docsDraft, summary: e.target.value })} />
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-outline" disabled={busy || docsDraft.path.trim() === "" || docsDraft.title.trim() === "" || docsDraft.summary.trim() === ""}>
            Email subscribers about these docs
          </button>
        </div>
        {announced !== null && <p className="field-hint" role="status" style={{ marginTop: 10 }}>{announced}</p>}
      </AdminPanel>

      <AdminFootnote>
        Editing a published note changes what the changelog says, but not who has already
        been shown the card. Each person sees a given version once and there is no way to
        show it to them again — which is the point.
      </AdminFootnote>
      </AdminWorkspace>
    </>
  );
}
