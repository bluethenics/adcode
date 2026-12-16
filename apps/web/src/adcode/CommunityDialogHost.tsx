import { lazy, Suspense } from "react";
import { useAdcodeStore } from "./store";

const CommunityDialog = lazy(() => import("./CommunityDialog"));

export function CommunityDialogHost() {
  const draft = useAdcodeStore((state) => state.community);
  return draft ? (
    <Suspense fallback={null}>
      <CommunityDialog draft={draft} onClose={() => useAdcodeStore.setState({ community: null })} />
    </Suspense>
  ) : null;
}
