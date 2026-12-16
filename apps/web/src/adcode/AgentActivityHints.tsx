import { useState } from "react";
import { useAtomValue } from "@effect/atom-react";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import type { ScopedProjectRef, ThreadId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { GitBranchIcon, ListRestartIcon, TerminalIcon } from "lucide-react";
import { environmentThreadShells } from "~/state/threads";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Textarea } from "~/components/ui/textarea";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";

type Brief = {
  project: string;
  title: string;
  branch: string | null;
  objective: string | undefined;
};

function EditableBrief({ info }: { info: Brief }) {
  const gt = useGT();
  const clipboard = useCopyToClipboard();
  const [text, setText] = useState(() =>
    [info.project, info.title, info.branch, info.objective].filter(Boolean).join("\n"),
  );
  return (
    <DialogPanel>
      <Textarea
        aria-label={gt`Project brief`}
        rows={6}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button disabled={!text.trim()} onClick={() => clipboard.copyToClipboard(text)}>
        {clipboard.isCopied ? gt`Copied` : gt`Copy brief`}
      </Button>
    </DialogPanel>
  );
}

function BriefButton({ info }: { info: Brief }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button size="xs" variant="ghost" />}>
        <T>Review brief</T>
      </DialogTrigger>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>Project brief</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Remove private details, then copy and paste into the terminal yourself. Nothing is
              sent automatically.
            </T>
          </DialogDescription>
        </DialogHeader>
        <EditableBrief info={info} />
      </DialogPopup>
    </Dialog>
  );
}

export function useAgentActivityHints(input: {
  project: ScopedProjectRef | null;
  threadId: ThreadId | null;
  worktreePath: string | null;
  skipPeers: boolean;
  onOpen: (threadId: ThreadId) => void;
  onSeparate: (() => void) | null;
  terminal: { id: string; name: string; info: Brief } | null;
  followUp: { id: string; insert: () => boolean } | null;
}): ComposerBannerStackItem[] {
  const gt = useGT();
  const [dismissals, dismiss] = useState<Record<string, string>>({});
  const projectRefs = !input.skipPeers && input.project ? [input.project] : [];
  const peer = useAtomValue(
    environmentThreadShells.threadShellsForProjectRefsAtom(projectRefs),
    (threads) =>
      threads.find(
        (thread) =>
          thread.id !== input.threadId &&
          thread.archivedAt == null &&
          thread.lineage.relationshipToParent !== "subagent" &&
          thread.worktreePath === input.worktreePath &&
          (thread.runtime?.activeRunId != null || threadRuntimeIsActive(thread.runtime)),
      )?.id,
  );
  const items: ComposerBannerStackItem[] = [];
  const hintId = (kind: string, key: string) =>
    [input.project?.environmentId, input.threadId, kind, key].join(":");
  function offer(kind: string, key: string, item: Omit<ComposerBannerStackItem, "id">) {
    const id = hintId(kind, key);
    if (dismissals[kind] === id) return;
    items.push({
      ...item,
      id,
      dismissLabel: gt`Dismiss hint`,
      onDismiss: () => dismiss((previous) => ({ ...previous, [kind]: id })),
    });
  }
  if (peer && input.project && !input.skipPeers) {
    offer("peer", peer, {
      variant: "warning",
      icon: <GitBranchIcon />,
      title: gt`Another chat is working in this folder`,
      description: gt`Check for overlapping edits before sending.`,
      actions: (
        <>
          {input.onSeparate ? (
            <Button size="xs" variant="outline" onClick={input.onSeparate}>
              <T>Use worktree</T>
            </Button>
          ) : null}
          <Button size="xs" variant="ghost" onClick={() => input.onOpen(peer)}>
            <T>Open chat</T>
          </Button>
        </>
      ),
    });
  }
  const { terminal, followUp } = input;
  if (terminal) {
    const name = terminal.name;
    offer("terminal", terminal.id + name, {
      variant: "info",
      icon: <TerminalIcon />,
      title: gt`${{ name }} is running in the terminal`,
      actions: <BriefButton info={terminal.info} />,
    });
  }
  if (followUp) {
    offer("continue", followUp.id, {
      variant: "info",
      icon: <ListRestartIcon />,
      title: gt`The last reply may have stopped early`,
      actions: (
        <Button
          size="xs"
          variant="ghost"
          onClick={() => {
            if (followUp.insert())
              dismiss((previous) => ({ ...previous, continue: hintId("continue", followUp.id) }));
          }}
        >
          <T>Add follow-up</T>
        </Button>
      ),
    });
  }
  return items;
}
