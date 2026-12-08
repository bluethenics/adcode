import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { ChevronRightIcon, CoinsIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { useAdcodeStore } from "./store";

/** Earnings at a glance, one click from the account page. Absent in a plain browser tab. */
export function SidebarAdcodeChip() {
  const gt = useGT();
  const navigate = useNavigate();
  const available = useAdcodeStore((state) => state.available);
  const earnings = useAdcodeStore((state) => state.earnings);

  if (!available) return null;

  return (
    <button
      type="button"
      aria-label={gt`Earnings and credits`}
      onClick={() => void navigate({ to: "/settings/adcode" })}
      className={cn(
        "group flex h-9 w-full items-center gap-2.5 rounded-lg border border-border/70 bg-card/50 px-2.5 text-left outline-none",
        "transition-[background-color,border-color,scale] duration-150 hover:border-border hover:bg-accent/60",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-[0.99]",
      )}
    >
      <CoinsIcon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground transition-colors group-hover:text-foreground">
        <span className="font-medium text-foreground tabular-nums">
          {earnings?.availableLabel ?? "…"}
        </span>{" "}
        <T>earned</T>
      </span>
      <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground/60 transition-[translate,color] duration-150 group-hover:translate-x-0.5 group-hover:text-foreground" />
    </button>
  );
}
