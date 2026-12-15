import { REPORT_LIMITS, type ReportKind } from "@adcode/ads/engagement";
import { T, useGT, Var } from "gt-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { downloadFile } from "~/lib/downloadFile";
import { useDesktopUpdateState } from "~/state/desktopUpdate";
import { adcode } from "./client";
import { ADCODE_ISSUES_URL, ADCODE_SUPPORT_EMAIL, useAdcodeStore } from "./store";

/** Mounted once at the root; every entry point opens it through `openReportDialog`. */
export function ReportProblemDialogHost() {
  const open = useAdcodeStore((state) => state.reportOpen);
  const setOpen = (next: boolean) => useAdcodeStore.setState({ reportOpen: next });
  return open ? <ReportProblemDialog onOpenChange={setOpen} /> : null;
}

function ReportProblemDialog({ onOpenChange }: { readonly onOpenChange: (open: boolean) => void }) {
  const gt = useGT();
  const [kind, setKind] = useState<ReportKind>("bug");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [diagnostics, setDiagnostics] = useState<string | null>(null);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(false);
  const updates = useDesktopUpdateState();
  const gateway = useAdcodeStore((state) => state.gateway?.status);
  const clipboard = useCopyToClipboard({ onError: (error) => setFailure(error.message) });

  const toggleDiagnostics = () => {
    setIncludeDiagnostics(false);
    if (diagnostics !== null) return setDiagnostics(null);
    // Freeze only these fields so the sent text matches the preview. Raw errors can contain paths.
    setDiagnostics(
      JSON.stringify(
        {
          app: "ADCode",
          version: updates?.currentVersion,
          platform: window.desktopBridge?.getClientPlatform(),
          hostArch: updates?.hostArch,
          appArch: updates?.appArch,
          translated: updates?.runningUnderArm64Translation,
          updateVia: updates?.externalUpdateVia ?? (updates?.enabled ? "app" : "disabled"),
          updateChannel: updates?.channel,
          updateStatus: updates?.status,
          updateErrorStage: updates?.errorContext,
          gatewayListening: gateway?.listening,
          catalogAvailable: gateway?.available,
          modelCount: gateway?.models.length,
        },
        null,
        2,
      ),
    );
  };

  const kinds: readonly { readonly id: ReportKind; readonly label: string }[] = [
    { id: "bug", label: gt`Something's broken` },
    { id: "feature", label: gt`Idea or request` },
    { id: "help", label: gt`I need help` },
    { id: "other", label: gt`Other` },
  ];
  const reportBody = includeDiagnostics && diagnostics ? `${body.trim()}\n\n${diagnostics}` : body;
  const tooLong = reportBody.length > REPORT_LIMITS.body;
  const ready = title.trim().length > 0 && body.trim().length > 0 && !tooLong;

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setFailure(null);
    const outcome = await adcode.report({ kind, title, body: reportBody });
    setBusy(false);
    if (outcome === null) return setFailure(gt`Couldn't reach ADCode. Try again in a moment.`);
    if (!outcome.ok) return setFailure(outcome.message);
    setSent(true);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {sent ? gt`Thanks, it's sent` : gt`Report a problem or send feedback`}
          </DialogTitle>
          <DialogDescription>
            {sent ? (
              <T>
                The ADCode team reads every report. If we need more detail, we'll email the address
                on your account.
              </T>
            ) : (
              <T>
                Goes straight to the ADCode team with your app version and operating system. No
                files, paths or chats are attached.
              </T>
            )}
          </DialogDescription>
        </DialogHeader>
        {sent ? null : (
          <DialogPanel>
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={gt`Kind`}>
                {kinds.map((option) => (
                  <Button
                    key={option.id}
                    size="compact"
                    role="radio"
                    aria-checked={kind === option.id}
                    variant={kind === option.id ? "default" : "outline"}
                    onClick={() => setKind(option.id)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="adcode-report-title" className="text-xs text-muted-foreground">
                  <T>Title</T>
                </label>
                <Input
                  id="adcode-report-title"
                  autoFocus
                  maxLength={REPORT_LIMITS.title}
                  value={title}
                  placeholder={gt`Short summary`}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="adcode-report-body" className="text-xs text-muted-foreground">
                  <T>Details</T>
                </label>
                <Textarea
                  id="adcode-report-body"
                  rows={6}
                  maxLength={REPORT_LIMITS.body}
                  value={body}
                  placeholder={gt`What did you do, what did you expect, and what happened instead?`}
                  onChange={(event) => setBody(event.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="compact"
                    variant="outline"
                    aria-expanded={diagnostics !== null}
                    disabled={busy}
                    onClick={toggleDiagnostics}
                  >
                    {diagnostics === null ? <T>Review diagnostics</T> : <T>Hide diagnostics</T>}
                  </Button>
                  {diagnostics === null ? null : (
                    <>
                      <Button
                        size="compact"
                        variant="ghost-muted"
                        onClick={() => clipboard.copyToClipboard(diagnostics)}
                      >
                        {clipboard.isCopied ? <T>Copied</T> : <T>Copy diagnostics</T>}
                      </Button>
                      <Button
                        size="compact"
                        variant="ghost-muted"
                        onClick={() =>
                          downloadFile(
                            new File([diagnostics], "adcode-diagnostics.json", {
                              type: "application/json",
                            }),
                          )
                        }
                      >
                        <T>Save diagnostics</T>
                      </Button>
                    </>
                  )}
                </div>
                {diagnostics === null ? null : (
                  <>
                    <pre
                      className="max-h-40 overflow-auto rounded-lg bg-muted p-3 text-xs"
                      tabIndex={0}
                    >
                      {diagnostics}
                    </pre>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={includeDiagnostics}
                        disabled={busy}
                        onCheckedChange={(checked) => setIncludeDiagnostics(Boolean(checked))}
                      />
                      <T>Include these diagnostics in my report</T>
                    </label>
                    {tooLong ? (
                      <p role="alert" className="text-sm text-destructive-foreground">
                        <T>Shorten the details or uncheck diagnostics to send this report.</T>
                      </p>
                    ) : null}
                  </>
                )}
              </div>
              {failure === null ? null : (
                <p role="alert" className="text-sm text-destructive-foreground">
                  {failure}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                <T>
                  Prefer GitHub? Open an issue at{" "}
                  <a
                    className="underline"
                    href={ADCODE_ISSUES_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    github.com/bluethenics/adcode
                  </a>{" "}
                  or email <Var>{ADCODE_SUPPORT_EMAIL}</Var>.
                </T>
              </p>
            </div>
          </DialogPanel>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {sent ? gt`Done` : gt`Cancel`}
          </Button>
          {sent ? null : (
            <Button disabled={!ready || busy} onClick={() => void submit()}>
              {busy ? <Spinner className="size-3.5" /> : null}
              <T>Send</T>
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
