import { createFileRoute } from "@tanstack/react-router";

import { TeamPage } from "../adcode/TeamPage";

export const Route = createFileRoute("/_chat/settings/team")({
  component: TeamPage,
});
