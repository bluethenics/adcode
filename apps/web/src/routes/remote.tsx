import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";

import { RemoteControlPwa, type RemoteTab } from "../components/remote/RemoteControlPwa";

function parseRemoteTab(raw: unknown): RemoteTab | undefined {
  if (raw === "threads" || raw === "processes" || raw === "inbox" || raw === "host") {
    return raw;
  }
  return undefined;
}

export const Route = createFileRoute("/remote")({
  validateSearch: (search: Record<string, unknown>): { tab?: RemoteTab } => {
    const tab = parseRemoteTab(search.tab);
    return tab ? { tab } : {};
  },
  beforeLoad: async ({ context }) => {
    if (
      context.authGateState.status !== "authenticated" &&
      context.authGateState.status !== "hosted-static"
    ) {
      throw redirect({ href: "/pair?next=/remote", replace: true });
    }
  },
  component: RemoteRouteView,
});

function RemoteRouteView() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate();

  return (
    <RemoteControlPwa
      {...(tab ? { initialTab: tab } : {})}
      onTabChange={(nextTab) => {
        void navigate({
          to: "/remote",
          search: nextTab === "threads" ? {} : { tab: nextTab },
          replace: true,
        });
      }}
    />
  );
}
