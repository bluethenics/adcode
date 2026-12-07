import { ExternalLink, X } from "lucide";
import { Icon } from "@/components/Icon";

export type PreviewTheme = "dark" | "light";

/**
 * The sponsored card, exactly as the desktop editor renders it.
 *
 * Same DOM order, same grid, same measurements as `showSponsored` in
 * `apps/desktop/src/renderer/notifications/notifications.ts` with the `.toast-sponsored`
 * rules in `apps/desktop/src/renderer/styles/notifications.css`: a 380px card, a 36px
 * logo beside the "Sponsored" pill and the developer's share, the advertiser on its own
 * line above the headline, two lines of body at most, the "Visit site" button, and the
 * hairline that drains over the eight seconds the card stays. The styles live beside it
 * as `.toast-desktop*` in `globals.css`, with the desktop theme tokens copied verbatim
 * for both themes, so a portal preview and the real card cannot drift apart without it
 * being visible here first.
 *
 * The editor shows `darkLogo` in its dark theme and `logo` in its light one
 * (`packages/ads/src/renderer.ts`), so the preview does the same.
 *
 * The dismiss and visit controls are inert decoration: they show where the buttons sit
 * without stealing clicks or focus from the form around the preview.
 */
export function SponsoredToastPreview({
  brand,
  headline,
  body,
  logo,
  darkLogo = null,
  theme = "dark",
  animate = false,
}: {
  brand: string;
  headline: string;
  body: string;
  logo: string | null;
  darkLogo?: string | null;
  theme?: PreviewTheme;
  /** Slide in and drain the timer once, as the card does in the editor. */
  animate?: boolean;
}) {
  const name = brand.trim() || "Your brand";
  const line = headline.trim() || "Your message";
  const picture = theme === "dark" ? darkLogo ?? logo : logo;

  return (
    <article
      className="toast-desktop"
      data-theme={theme}
      data-animate={animate || undefined}
      aria-label={`Sponsored message from ${name}`}
    >
      <div className="toast-desktop-logo" aria-hidden="true">
        {picture !== null ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL at its
          // rendered size; next/image would proxy it for nothing.
          <img src={picture} alt="" width={36} height={36} />
        ) : (
          name.slice(0, 1).toUpperCase()
        )}
      </div>
      <div className="toast-desktop-meta">
        <span className="toast-desktop-label">Sponsored</span>
        <span className="toast-desktop-earn">Half of what it earns is yours</span>
      </div>
      <span className="toast-desktop-close" aria-hidden="true">
        <Icon node={X} size={10} strokeWidth={1.6} />
      </span>
      <div className="toast-desktop-content">
        <p className="toast-desktop-title">
          <span className="toast-desktop-advertiser">{name}</span>{" "}
          <span className="toast-desktop-headline">{line}</span>
        </p>
        {body.trim().length > 0 && <p className="toast-desktop-body">{body}</p>}
        <div className="toast-desktop-actions" aria-hidden="true">
          <span className="toast-desktop-cta">
            Visit site
            <Icon node={ExternalLink} size={12} strokeWidth={1.6} />
          </span>
        </div>
      </div>
      <div className="toast-desktop-timer" aria-hidden="true" />
    </article>
  );
}
