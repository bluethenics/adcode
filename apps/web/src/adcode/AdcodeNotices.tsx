import { T, useGT } from "gt-react";
import { MegaphoneIcon, TriangleAlertIcon, XIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { adcode } from "./client";
import { useAdcodeStore } from "./store";

/**
 * What the team sends everyone from the admin panel: an in-app notice (Content > In-app notices)
 * or the card for a release marked Announce (Content > Releases). One card at a time, bottom
 * left, so it never covers the sponsored card on the right. Each stays until it is closed.
 */
export function AdcodeNotices() {
  const gt = useGT();
  const notice = useAdcodeStore((state) => state.notices[0] ?? null);
  const announcement = useAdcodeStore((state) => state.announcement);

  if (notice !== null) {
    const warning = notice.severity === "warning";
    return (
      <aside
        aria-live="polite"
        aria-label={gt`Message from the ADCode team`}
        className={cn(
          "pointer-events-auto fixed bottom-4 left-4 z-[60] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-xl/25",
          warning ? "border-warning/60" : "border-border/90",
        )}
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

  if (announcement === null) return null;
  return (
    <aside
      aria-live="polite"
      aria-label={gt`What's new in ADCode`}
      className="pointer-events-auto fixed bottom-4 left-4 z-[60] w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-border/90 bg-popover p-3.5 text-popover-foreground shadow-xl/25"
    >
      <div className="flex items-start gap-2.5">
        <MegaphoneIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="text-sm font-medium">{announcement.title}</p>
          {announcement.highlights.length === 0 ? null : (
            <ul className="list-disc pl-4 text-sm text-muted-foreground">
              {announcement.highlights.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <div className="mt-1.5">
            <Button
              size="compact"
              variant="outline"
              onClick={() => {
                void adcode.openSite("/versions");
                void adcode.dismissAnnouncement(announcement.version);
              }}
            >
              <T>Read the release notes</T>
            </Button>
          </div>
        </div>
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Close`}
          onClick={() => void adcode.dismissAnnouncement(announcement.version)}
        >
          <XIcon />
        </Button>
      </div>
    </aside>
  );
}
