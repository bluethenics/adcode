import { createFileRoute } from "@tanstack/react-router";

import { AdcodeSettings } from "../adcode/AdcodeSettings";

export const Route = createFileRoute("/_chat/settings/adcode")({
  component: AdcodeSettings,
});
