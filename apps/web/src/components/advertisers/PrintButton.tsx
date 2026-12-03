"use client";

import { Printer } from "lucide";
import { Icon } from "@/components/Icon";
import { trackWebsiteEvent } from "@/lib/websiteAnalytics";

/**
 * Opens the browser's print dialog, where "Save as PDF" is one of the destinations. The page's
 * print stylesheet does the rest, so the PDF is the page, not a separately kept document that
 * drifts from it.
 */
export function PrintButton({ className, label = "Save as PDF" }: { className?: string; label?: string }) {
  return (
    <button
      type="button"
      className={className}
      data-tracked=""
      onClick={() => {
        trackWebsiteEvent("advertise_click", 0, undefined, "media-kit-pdf");
        window.print();
      }}
    >
      <Icon node={Printer} /> {label}
    </button>
  );
}
