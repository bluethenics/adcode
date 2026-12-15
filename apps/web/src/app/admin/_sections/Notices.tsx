"use client";

import { useCallback, useEffect, useState } from "react";
import { HelpNote } from "@/components/HelpNote";
import { AdminFootnote, AdminPanel, AdminWorkspace } from "@/components/AdminUI";
import { useAuth } from "@/components/AuthProvider";
import { apiFetch, MESSAGES } from "@/lib/api";
import { when } from "@/components/money";
import { MAX_DATA_URL_CHARS, toWebImage } from "@/components/MarkdownEditor";
import { AdminLoader } from "@/components/AdminLoader";

interface NoticeButton { label: string; url: string }

interface NoticeRow {
  noticeId: string;
  severity: "info" | "warning";
  title: string;
  body: string;
  imageUrl?: string;
  imageAlt?: string;
  buttons?: NoticeButton[];
  active: boolean;
  createdAt: number;
}

/**
 * Starting points, so the common notices take one click and read the same way each time.
 * The two "New" ones announce the latest features with a door straight into their guides.
 */
const TEMPLATES: readonly { readonly name: string; readonly severity: "info" | "warning"; readonly title: string; readonly body: string; readonly buttons: readonly NoticeButton[] }[] = [
  { name: "Outage", severity: "warning", title: "Some AI models aren't answering right now", body: "We're on it. Chats with other models still work, and nothing you've built or earned is affected. We'll post here when it's fixed.", buttons: [{ label: "Status page", url: "https://adcode.bluethenics.com/status" }] },
  { name: "Maintenance", severity: "info", title: "Short maintenance tonight", body: "Sign-in and included AI may pause for a few minutes around 02:00 UTC. Your projects stay on your computer and keep working offline.", buttons: [] },
  { name: "Phone remote", severity: "info", title: "Continue a chat from your phone", body: "In ADCode 3.1, connect your phone and computer to the same Wi-Fi. Type /remote on your computer, then scan the QR code with your phone to follow a thread or answer an agent.", buttons: [{ label: "How it works", url: "https://adcode.bluethenics.com/docs/adcode-3-phone-remote" }] },
  { name: "Sleep when done", severity: "info", title: "Let your computer sleep when the work is done", body: "In ADCode 3.1, open Settings → Labs → Power & background. Choose sleep or shutdown after the last agent finishes. You can cancel during the countdown.", buttons: [{ label: "Set it up", url: "https://adcode.bluethenics.com/docs/adcode-3-power-and-background" }] },
];

const isHttps = (value: string): boolean => {
  try { return new URL(value.trim()).protocol === "https:"; } catch { return false; }
};

/**
 * Telling everyone running ADCode that something is wrong.
 *
 * The app's ad client fails silently by design, so when serving breaks nobody is told
 * anything. This is the way to tell them — written by a person, sent on purpose. The app
 * checks every 30 minutes and shows an active notice as a card until the person closes it.
 */
export function NoticesBody() {
  const { token } = useAuth();
  const [rows, setRows] = useState<NoticeRow[]>([]);
  const [severity, setSeverity] = useState<"info" | "warning">("warning");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageAlt, setImageAlt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [buttons, setButtons] = useState<NoticeButton[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<"dark" | "light">("dark");

  const applyTemplate = (name: string) => {
    const template = TEMPLATES.find((one) => one.name === name);
    if (template === undefined) return;
    setSeverity(template.severity);
    setTitle(template.title);
    setBody(template.body);
    setButtons(template.buttons.map((button) => ({ ...button })));
    setError(null);
    setConfirmation(null);
  };

  const load = useCallback(async () => {
    const found = await apiFetch<{ notices: NoticeRow[] }>({
      path: "/admin/notices",
      token: await token(),
    });
    if (found.ok) setRows(found.value.notices);
    else setError(MESSAGES[found.error]);
    setLoading(false);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setConfirmation(null);

    if (title.trim().length === 0 || body.trim().length === 0) {
      setError("A notice needs a headline and a sentence.");
      return;
    }
    if (imageUrl.trim() !== "" && !isHttps(imageUrl)) {
      setError("The image address must start with https://. Or upload the image instead.");
      return;
    }
    const filled = buttons.filter((button) => button.label.trim() !== "" || button.url.trim() !== "");
    if (filled.some((button) => button.label.trim() === "" || !isHttps(button.url))) {
      setError("Each button needs a label and an https:// link.");
      return;
    }

    setBusy(true);
    setError(null);

    const result = await apiFetch<NoticeRow>({
      path: "/admin/notices",
      token: await token(),
      method: "POST",
      body: {
        severity, title: title.trim(), body: body.trim(),
        ...(imageUrl.trim() === "" ? {} : { imageUrl: imageUrl.trim(), imageAlt: imageAlt.trim() }),
        buttons: filled.map((button) => ({ label: button.label.trim(), url: button.url.trim() })),
      },
    });

    if (!result.ok) {
      setBusy(false);
      setError(MESSAGES[result.error]);
      return;
    }

    setConfirmation("Published. Connected apps will see the notice on their next check.");
    setTitle("");
    setBody("");
    setImageUrl("");
    setImageAlt("");
    setButtons([]);
    await load();
    setBusy(false);
  };

  const upload = async (file: File | undefined) => {
    if (file === undefined) return;
    setUploading(true);
    setConfirmation(null);
    setError(null);
    try {
      const image = await toWebImage(file);
      if (image.dataUrl.length > MAX_DATA_URL_CHARS) {
        setError("That image is still too large after resizing. Try a smaller one.");
        return;
      }
      const uploaded = await apiFetch<{ url: string }>({ path: "/admin/post-assets", token: await token(), method: "POST", body: { dataUrl: image.dataUrl } });
      if (!uploaded.ok) {
        setError(uploaded.error === "unauthenticated" ? "Your session expired. Sign in again, then retry the upload." : "The upload wasn't accepted. Try a smaller image.");
        return;
      }
      setImageUrl(uploaded.value.url);
    } catch {
      setError("That file could not be read as an image.");
    } finally {
      setUploading(false);
    }
  };
  /** An image dropped on, or pasted into, the form uploads as if picked with Upload. */
  const imageFrom = (items: DataTransferItemList | null | undefined): File | undefined => {
    for (const item of Array.from(items ?? [])) {
      if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile() ?? undefined;
    }
    return undefined;
  };
  const onDrop = (event: React.DragEvent) => {
    const file = imageFrom(event.dataTransfer?.items);
    setDragging(false);
    if (file === undefined) return;
    event.preventDefault();
    void upload(file);
  };
  const onPaste = (event: React.ClipboardEvent) => {
    const file = imageFrom(event.clipboardData?.items);
    if (file === undefined) return;
    event.preventDefault();
    void upload(file);
  };

  const editButton = (index: number, patch: Partial<NoticeButton>) =>
    setButtons((current) => current.map((button, at) => (at === index ? { ...button, ...patch } : button)));

  const retract = async (noticeId: string) => {
    if (busy) return;
    setBusy(true);
    setConfirmation(null);
    setError(null);
    const result = await apiFetch<NoticeRow>({
      path: `/admin/notices/${encodeURIComponent(noticeId)}/retract`,
      token: await token(),
      method: "POST",
    });
    if (!result.ok) {
      setBusy(false);
      setError(MESSAGES[result.error]);
      return;
    }
    setConfirmation("Retracted. New checks will no longer include this notice.");
    setRows((current) => current.map((row) => row.noticeId === noticeId ? { ...row, active: false } : row));
    await load();
    setBusy(false);
  };

  if (loading) return <AdminLoader label="Loading notices" />;

  return (
    <>
      {error !== null && (
        <div className="notice" data-tone="error" role="alert">
          {error}
        </div>
      )}
      {confirmation !== null && (
        <div className="notice" data-tone="ok" role="status">{confirmation}</div>
      )}

      <HelpNote id="admin-notices">
        Use a warning for an outage that needs attention. Use an information notice for planned
        maintenance or a product tip. ADCode 3.1 keeps notices off the setup screen and holds
        information notices for the first 30 minutes of a new installation.
      </HelpNote>

      <AdminWorkspace compose={
      <AdminPanel title="Send a notice" hint="ADCode 3.1 checks after startup and every 30 minutes while connected. Dismissed notices stay hidden on that device." onSubmit={publish}>

        <div className="field">
          <label>Start from</label>
          <span className="field-hint">Fills the form; change anything before sending.</span>
          <div className="adm-template-row">
            {TEMPLATES.map((template) => (
              <button key={template.name} type="button" className="btn btn-outline btn-small" data-tone={template.severity} onClick={() => applyTemplate(template.name)}>{template.name}</button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="n-sev">Severity</label>
          <select
            id="n-sev"
            className="select"
            value={severity}
            onChange={(e) => setSeverity(e.target.value === "info" ? "info" : "warning")}
          >
            <option value="warning">Warning — something is wrong right now</option>
            <option value="info">Info — worth knowing, nothing is broken</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="n-title">Headline</label>
          <span className="field-hint">{title.length}/100. Say what is happening, not that you are sorry.</span>
          <input
            id="n-title"
            className="input"
            maxLength={100}
            placeholder="Ads aren't loading right now"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="n-body">Detail</label>
          <span className="field-hint">
            {body.length}/500. What it affects, and what they should do — even if that is
            &ldquo;nothing, we&apos;re fixing it&rdquo;.
          </span>
          <textarea
            id="n-body"
            className="textarea"
            maxLength={500}
            placeholder="Your earnings aren't affected — anything you've already earned is safe. New ads will start again once we've fixed it."
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>

        <div
          className="field adm-image-drop"
          data-dragging={dragging ? "true" : undefined}
          onDragOver={(event) => { if (Array.from(event.dataTransfer.items).some((item) => item.type.startsWith("image/"))) { event.preventDefault(); setDragging(true); } }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onPaste={onPaste}
        >
          <label htmlFor="n-image">Image</label>
          <span className="field-hint">Optional. Shown above the text in the app's card, up to 160px tall. Drop or paste an image here, upload one, or paste an https:// address. Wide images (about 2:1) read best.</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input id="n-image" className="input" style={{ flex: 1, minWidth: 220 }} maxLength={500} placeholder="https://" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
            <label className="btn btn-outline" style={{ cursor: uploading ? "progress" : "pointer" }}>
              {uploading ? "Uploading…" : "Upload"}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden disabled={uploading} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {imageUrl !== "" && <button type="button" className="btn btn-outline" onClick={() => { setImageUrl(""); setImageAlt(""); }}>Remove</button>}
          </div>
          {imageUrl !== "" && (
            <input aria-label="Image description" className="input" style={{ marginTop: 8 }} maxLength={200} placeholder="What the image shows, for screen readers" value={imageAlt} onChange={(e) => setImageAlt(e.target.value)} />
          )}
        </div>

        <div className="field">
          <label>Buttons</label>
          <span className="field-hint">Optional, up to two. Each opens its link in the reader&apos;s browser; the first is the main one.</span>
          {buttons.map((button, index) => (
            <div key={index} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <input aria-label={`Button ${index + 1} label`} className="input" style={{ width: 160 }} maxLength={30} placeholder={index === 0 ? "Read more" : "Status page"} value={button.label} onChange={(e) => editButton(index, { label: e.target.value })} />
              <input aria-label={`Button ${index + 1} link`} className="input" style={{ flex: 1, minWidth: 200 }} maxLength={500} placeholder="https://" value={button.url} onChange={(e) => editButton(index, { url: e.target.value })} />
              <button type="button" className="btn btn-outline" onClick={() => setButtons((current) => current.filter((_, at) => at !== index))}>Remove</button>
            </div>
          ))}
          {buttons.length < 2 && (
            <button type="button" className="btn btn-outline btn-small" style={{ marginTop: 8, justifySelf: "start" }} onClick={() => setButtons((current) => [...current, { label: "", url: "" }])}>Add a button</button>
          )}
        </div>

        <div className="field">
          <label>Preview</label>
          <div className="adm-preview-toolbar" role="radiogroup" aria-label="Preview theme">
            {(["dark", "light"] as const).map((theme) => (
              <button key={theme} type="button" role="radio" aria-checked={previewTheme === theme} className="btn btn-outline btn-small" onClick={() => setPreviewTheme(theme)}>{theme === "dark" ? "Dark editor" : "Light editor"}</button>
            ))}
          </div>
          <div className="adm-preview-stage" data-theme={previewTheme}>
            <div
              className="toast"
              style={{
                position: "static",
                animation: "none",
                borderLeft: severity === "warning" ? "3px solid var(--warn)" : undefined,
              }}
            >
              <span className="toast-head" style={{ color: severity === "warning" ? "var(--warn)" : undefined }}>
                {title || "Your headline"}
              </span>
              {isHttps(imageUrl) && (
                // eslint-disable-next-line @next/next/no-img-element -- an admin preview of any https image
                <img src={imageUrl.trim()} alt={imageAlt} style={{ display: "block", width: "100%", maxHeight: 160, objectFit: "cover", borderRadius: 8, margin: "6px 0" }} />
              )}
              <span className="toast-body">{body || "Your detail."}</span>
              {buttons.some((button) => button.label.trim() !== "") && (
                <span style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  {buttons.filter((button) => button.label.trim() !== "").map((button, index) => (
                    <span key={index} className={index === 0 ? "btn btn-primary btn-small" : "btn btn-outline btn-small"}>{button.label}</span>
                  ))}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Send to everyone
          </button>
        </div>
      </AdminPanel>
      }>
      <AdminPanel title="Sent" bare actions={`${rows.filter((row) => row.active).length} showing`}>

      {rows.length === 0 ? (
        <div className="empty">
          <h3>Nothing sent</h3>
          <p>Notices you send appear here, including ones you later retract.</p>
        </div>
      ) : (
        <div className="rows">
          {rows.map((row) => (
            <div className="row" key={row.noticeId}>
              <span className="row-main">
                <span className="row-title">{row.title}</span>
                <span className="row-sub">
                  <span className="pill" data-tone={row.active ? "live" : "ended"}>
                    {row.active ? "Showing" : "Retracted"}
                  </span>{" "}
                  {row.severity} · {when(row.createdAt)}{row.imageUrl ? ", with image" : ""}{row.buttons?.length ? `, ${row.buttons.length} button${row.buttons.length === 1 ? "" : "s"}` : ""}
                </span>
              </span>
              {row.active && (
                <button className="btn btn-outline btn-small" disabled={busy} onClick={() => void retract(row.noticeId)}>
                  Retract
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <AdminFootnote>
        Retracting stops new machines seeing it. Anyone already shown it keeps what they
        saw — there is no way to un-tell someone something.
      </AdminFootnote>
      </AdminPanel>
      </AdminWorkspace>
    </>
  );
}
