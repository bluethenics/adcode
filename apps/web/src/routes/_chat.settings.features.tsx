import { createFileRoute } from "@tanstack/react-router";

import { FeatureGuide } from "../adcode/FeatureGuide";

export const Route = createFileRoute("/_chat/settings/features")({
  component: FeatureGuide,
});
