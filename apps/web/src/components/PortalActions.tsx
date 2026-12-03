import Link from "@/components/IntentLink";
import { Icon } from "@/components/Icon";
import { ArrowUpRight } from "lucide";

export function PortalActions() {
  return (
    <span className="glass-portal-rail" role="group" aria-label="Advertise on ADCode">
      <Link href="/advertisers" className="glass-portal-button header-advertise">
        {/* The price is the reason to click: "from $1" answers the first question a buyer has. */}
        <span>Advertise</span><small className="header-advertise-from">from $1</small><i aria-hidden="true"><Icon node={ArrowUpRight} /></i>
      </Link>
    </span>
  );
}
