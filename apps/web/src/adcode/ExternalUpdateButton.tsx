import type { DesktopUpdateState } from "@t3tools/contracts";
import { T } from "gt-react";

import { Button } from "~/components/ui/button";
import { adcode } from "./client";

export function ExternalUpdateButton({
  via,
  size,
  onOpen,
}: {
  via: NonNullable<DesktopUpdateState["externalUpdateVia"]>;
  size: "compact" | "sm";
  onOpen?: () => void;
}) {
  if (via === "store") {
    return (
      <Button
        render={
          <a
            href="https://apps.microsoft.com/detail/9MSW2N027GJX"
            target="_blank"
            rel="noopener noreferrer"
          />
        }
        size={size}
        variant="outline"
        onClick={onOpen}
      >
        <T>Check Microsoft Store</T>
      </Button>
    );
  }
  return (
    <Button
      size={size}
      variant="outline"
      onClick={() => {
        void adcode.openSite("/versions#portable");
        onOpen?.();
      }}
    >
      <T>View portable download</T>
    </Button>
  );
}
