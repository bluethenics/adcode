import type { AdcodeLegacyImport } from "@adcode/ads/bridge";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { ArchiveRestoreIcon, MegaphoneIcon, TriangleAlertIcon, XIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useDesktopUpdateState } from "~/state/desktopUpdate";
import { adcode } from "./client";
import { ExternalUpdateButton } from "./ExternalUpdateButton";
import { useAdcodeStore } from "./store";

// Leave the composer, Settings and update controls reachable until a notice is dismissed.
const noticeClassName =
  "pointer-events-auto fixed bottom-[min(11rem,36dvh)] left-4 z-[60] in-data-[base-ui-inert]:hidden max-[52rem]:[.adcode-card~&]:hidden max-h-[50dvh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border bg-popover text-popover-foreground shadow-xl/25 [overflow-wrap:anywhere]";

/** Once, after the update from ADCode 2.9: what came over, or where 2.9's earnings still are. */
function LegacyImportCard({ legacy }: { legacy: AdcodeLegacyImport }) {
  const gt = useGT();
  const navigate = useNavigate();
  const items = [
    legacy.account === "carried" ? gt`Your account and earnings` : null,
    legacy.receipts > 0 ? gt`Sponsored card views that had not synced yet` : null,
    legacy.adSettings ? gt`Your sponsored message settings` : null,
    legacy.usageStatsOff ? gt`Help improve ADCode stays off, as you had it` : null,
  ].filter((item) => item !== null);
  const dismiss = () => {
    useAdcodeStore.setState({ legacyImport: null });
    void adcode.dismissLegacyImport();
  };

  return (
    <aside
      aria-live="polite"
      aria-label={gt`Brought over from ADCode 2.9`}
      className={cn(noticeClassName, "border-border/90 p-3.5")}
    >
      <div className="flex items-start gap-2.5">
        <ArchiveRestoreIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="text-sm font-medium">
            {items.length > 0 ? (
              <T>Brought over from ADCode 2.9</T>
            ) : (
              <T>Your ADCode 2.9 earnings</T>
            )}
          </p>
          {items.length === 0 ? null : (
            <ul className="list-disc pl-4 text-sm text-muted-foreground">
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {legacy.account === "kept" ? (
            <>
              <p className="text-sm text-muted-foreground">
                <T>
                  Earnings stay on the account that earned them. If you signed in to ADCode 2.9,
                  sign in with that account here to see them.
                </T>
              </p>
              <div className="mt-1.5">
                <Button
                  size="compact"
                  variant="outline"
                  onClick={() => {
                    dismiss();
                    void navigate({ to: "/settings/adcode" });
                  }}
                >
                  <T>Sign in</T>
                </Button>
              </div>
            </>
          ) : null}
        </div>
        <Button size="icon-sm" variant="ghost-muted" aria-label={gt`Close`} onClick={dismiss}>
          <XIcon />
        </Button>
      </div>
    </aside>
  );
}

/**
 * What the team sends everyone from the admin panel: an in-app notice (Content > In-app notices)
 * or the card for a release marked Announce (Content > Releases). One card at a time, bottom
 * left, so it never covers the sponsored card on the right. Each stays until it is closed.
 */
export function AdcodeNotices() {
  const gt = useGT();
  const notice = useAdcodeStore((state) => state.notices[0] ?? null);
  const announcement = useAdcodeStore((state) => state.announcement);
  const legacyImport = useAdcodeStore((state) => state.legacyImport);
  const updates = useDesktopUpdateState();
  const onWelcome = useLocation({ select: (location) => /^\/welcome\/?$/.test(location.pathname) });

  // The welcome page ends with the usage-sharing disclosure, which a corner card would cover.
  if (onWelcome) return null;

  if (notice !== null) {
    const warning = notice.severity === "warning";
    return (
      <aside
        aria-live="polite"
        aria-label={gt`Message from the ADCode team`}
        className={cn(noticeClassName, warning ? "border-warning/60" : "border-border/90")}
      >
        {notice.imageUrl === undefined ? null : (
          <img
            src={notice.imageUrl}
            alt={notice.imageAlt ?? ""}
            className="max-h-40 w-full object-cover"
          />
        )}
        <div className="flex items-start gap-2.5 p-3.5">
          {warning ? (
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          ) : (
            <MegaphoneIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <div className="grid min-w-0 flex-1 gap-1">
            <p className="text-sm font-medium">{notice.title}</p>
            <p className="text-sm whitespace-pre-line text-muted-foreground">{notice.body}</p>
            {notice.buttons === undefined ? null : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {notice.buttons.map((label, index) => (
                  <Button
                    key={label}
                    size="compact"
                    variant={index === 0 ? "default" : "outline"}
                    onClick={() => void adcode.openNotice(notice.noticeId, index)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Close`}
            onClick={() => void adcode.dismissNotice(notice.noticeId)}
          >
            <XIcon />
          </Button>
        </div>
      </aside>
    );
  }

  if (legacyImport !== null) return <LegacyImportCard legacy={legacyImport} />;
  if (announcement === null || !updates) return null;
  if (announcement.updateVia ? !updates.automaticUpdates : !updates.showReleaseNotes) return null;
  const dismiss = () => void adcode.dismissAnnouncement(announcement.version);
  return (
    <aside
      aria-live="polite"
      aria-label={gt`What's new in ADCode`}
      className={cn(noticeClassName, "border-border/90 p-3.5")}
    >
      <div className="flex items-start gap-2.5">
        <MegaphoneIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="grid min-w-0 flex-1 gap-1">
          {announcement.critical ? (
            <p className="text-xs font-semibold text-warning">
              <T>Important update</T>
            </p>
          ) : null}
          <p className="text-sm font-medium">{announcement.title}</p>
          {announcement.highlights.length === 0 ? null : (
            <ul className="list-disc pl-4 text-sm text-muted-foreground">
              {announcement.highlights.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <div className="mt-1.5">
            {announcement.updateVia ? (
              <ExternalUpdateButton via={announcement.updateVia} size="compact" onOpen={dismiss} />
            ) : (
              <Button
                size="compact"
                variant="outline"
                onClick={() => {
                  void adcode.openSite(`/versions#release-${announcement.version}`);
                  dismiss();
                }}
              >
                <T>Read the release notes</T>
              </Button>
            )}
          </div>
        </div>
        <Button size="icon-sm" variant="ghost-muted" aria-label={gt`Close`} onClick={dismiss}>
          <XIcon />
        </Button>
      </div>
    </aside>
  );
}
