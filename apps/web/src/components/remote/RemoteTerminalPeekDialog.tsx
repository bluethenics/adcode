import { useAtomValue } from "@effect/atom-react";
import { terminalOutputText } from "@t3tools/client-runtime/state/terminal";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { CheckIcon, CopyIcon, SquareIcon, TerminalIcon } from "lucide-react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { terminalEnvironment } from "~/state/terminal";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Spinner } from "../ui/spinner";

const ANSI_ESCAPE_PATTERN =
  /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;

function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_PATTERN, "");
}

export function RemoteTerminalPeekDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly terminalId: string;
  readonly title: string;
  readonly pid: number | null;
  readonly canOperate: boolean;
  readonly busy: boolean;
  readonly onInterrupt: () => void;
  readonly onCloseTerminal: () => void;
}) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const observed = useAtomValue(
    terminalEnvironment.observe({
      environmentId: props.environmentId,
      input: { threadId: props.threadId, terminalId: props.terminalId },
    }),
  );

  const rawText = AsyncResult.isSuccess(observed) ? terminalOutputText(observed.value.output) : "";
  const cleanText = stripAnsi(rawText).trimEnd();
  const displayLines = cleanText.split("\n").slice(-160).join("\n");

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <div className="flex min-w-0 items-center gap-2">
            <TerminalIcon aria-hidden className="size-4 shrink-0 text-info" />
            <DialogTitle>{props.title}</DialogTitle>
          </div>
          <DialogDescription>
            {props.pid !== null
              ? gt`Live terminal output · PID ${{ pid: props.pid }}`
              : gt`Live terminal output`}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="max-h-[55dvh] overflow-auto rounded-xl border border-border/70 bg-code p-3 font-mono text-2xs leading-relaxed text-foreground">
            {observed._tag === "Initial" ? (
              <div className="flex items-center gap-2 py-6 text-muted-foreground">
                <Spinner aria-hidden size="xs" />
                <span>
                  <T>Connecting to terminal output…</T>
                </span>
              </div>
            ) : displayLines.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground">
                <T>No output captured yet.</T>
              </p>
            ) : (
              <pre className="m-0 whitespace-pre-wrap break-all">{displayLines}</pre>
            )}
          </div>
        </DialogPanel>

        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            disabled={displayLines.length === 0}
            onClick={() => copyToClipboard(displayLines)}
          >
            {isCopied ? (
              <CheckIcon aria-hidden className="size-3.5 text-success" />
            ) : (
              <CopyIcon aria-hidden className="size-3.5" />
            )}
            {isCopied ? <T>Copied</T> : <T>Copy</T>}
          </Button>

          {props.canOperate ? (
            <>
              <Button size="sm" variant="outline" disabled={props.busy} onClick={props.onInterrupt}>
                <span className="font-mono text-xs font-semibold">^C</span>
                <T>Interrupt</T>
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={props.busy}
                onClick={props.onCloseTerminal}
              >
                {props.busy ? (
                  <Spinner aria-hidden size="xs" />
                ) : (
                  <SquareIcon aria-hidden className="size-3 fill-current" />
                )}
                <T>Stop</T>
              </Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
