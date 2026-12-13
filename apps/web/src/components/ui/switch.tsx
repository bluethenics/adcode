import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { cn } from "~/lib/utils";

/**
 * An iOS-style switch: a pill with a white round thumb that squashes wider while pressed,
 * green when on. Proportions follow the iPhone control (51 x 31, thumb 27, 2px inset), driven
 * by one variable, `--sw-h`, the track height.
 */
function Switch({
  className,
  size = "default",
  mixed = false,
  ...props
}: SwitchPrimitive.Root.Props & { size?: "default" | "sm"; mixed?: boolean }) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "inline-flex h-(--sw-h) w-[calc(var(--sw-h)*1.645)] shrink-0 cursor-pointer items-center rounded-full p-[2px] outline-none transition-[background-color,box-shadow] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-checked:bg-[#34c759] dark:data-checked:bg-[#30d158] data-unchecked:bg-foreground/20 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[mixed]:bg-foreground/20 forced-colors:border forced-colors:p-px forced-colors:data-checked:bg-[Highlight]",
        size === "sm"
          ? "[--sw-h:--spacing(5)] sm:[--sw-h:--spacing(4.5)]"
          : "[--sw-h:--spacing(7)] sm:[--sw-h:--spacing(6)]",
        className,
      )}
      data-size={size}
      data-slot="switch"
      data-mixed={mixed ? "" : undefined}
      // Base UI overwrites aria-checked even with undefined; pass it only for mixed state.
      {...(mixed ? { "aria-checked": "mixed" as const } : {})}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block size-[calc(var(--sw-h)-4px)] shrink-0 origin-left rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.16),0_3px_1px_rgba(0,0,0,0.1)] [transition:translate_.3s_cubic-bezier(0.32,0.72,0,1),scale_.2s_cubic-bezier(0.32,0.72,0,1),transform-origin_.3s] data-checked:origin-right data-checked:translate-x-[calc(var(--sw-h)*0.645)] in-[[role=switch]:active,[data-slot=label]:active,[data-slot=field-label]:active]:not-data-disabled:scale-x-[1.18] motion-reduce:transition-none forced-colors:bg-[CanvasText]! forced-colors:data-checked:bg-[HighlightText]!",
          mixed &&
            "translate-x-[calc(var(--sw-h)*0.3225)] data-checked:translate-x-[calc(var(--sw-h)*0.3225)]",
        )}
        data-slot="switch-thumb"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
