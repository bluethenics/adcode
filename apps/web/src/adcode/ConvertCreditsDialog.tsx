import {
  blockedMessage,
  conversionErrorMessage,
  dollarInputText,
  formatUsd,
  heldEarningsMessage,
  previewConversion,
  reconcileQuoteAfterInsufficientFunds,
  type CreditConversionQuote,
} from "@adcode/ads/credits";
import { T, useGT } from "gt-react";
import { ArrowRightIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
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
import { adcode } from "./client";

type Phase =
  | { readonly step: "loading" }
  | { readonly step: "offline" }
  | { readonly step: "signed-out" }
  | { readonly step: "ready"; readonly quote: CreditConversionQuote }
  | { readonly step: "done"; readonly credits: string; readonly balance: string };

/** One request id per confirmation, kept across retries, so a retry can never pay twice. */
// oxlint-disable-next-line effecttsgo/crypto-random-uuid -- A request id only needs to be unique; it is not a secret.
const newRequestId = (): string => crypto.randomUUID();

export function ConvertCreditsDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const gt = useGT();
  const [phase, setPhase] = useState<Phase>({ step: "loading" });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestId = useRef(newRequestId());
  const quoteEpoch = useRef(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Loads the live quote from the main process once per mounted dialog.
  useEffect(() => {
    let live = true;
    void adcode.quote().then((result) => {
      if (!live) return;
      if (result === null || (!result.ok && result.reason === "offline"))
        return setPhase({ step: "offline" });
      if (!result.ok) return setPhase({ step: "signed-out" });
      setPhase({ step: "ready", quote: result.quote });
      setText(
        result.quote.convertibleMaxMicros === "0"
          ? ""
          : dollarInputText(result.quote.convertibleMaxMicros),
      );
    });
    return () => {
      live = false;
    };
  }, []);

  const quote = phase.step === "ready" ? phase.quote : null;
  const preview = quote === null ? null : previewConversion(quote, text);
  const blocked = quote?.blocked ?? null;
  const heldNote = quote === null ? null : heldEarningsMessage(quote);

  const updateText = (next: string) => {
    quoteEpoch.current += 1;
    setText(next);
    setFailure(null);
    requestId.current = newRequestId();
  };

  const refreshQuote = async (maxAvailableMicros?: string) => {
    const epoch = quoteEpoch.current;
    const fresh = await adcode.quote();
    if (epoch !== quoteEpoch.current || fresh === null || !fresh.ok) return;
    // If an older server's GET quote still reports gross balance above POST's spendable balance,
    // keep the lower authoritative spendable figure so the dialog doesn't snap back.
    if (
      maxAvailableMicros !== undefined &&
      BigInt(fresh.quote.availableMicros) > BigInt(maxAvailableMicros)
    ) {
      return;
    }
    setPhase({ step: "ready", quote: fresh.quote });
    setText(
      fresh.quote.convertibleMaxMicros === "0"
        ? ""
        : dollarInputText(fresh.quote.convertibleMaxMicros),
    );
  };

  const submit = async () => {
    if (preview === null || !preview.ok || busy) return;
    quoteEpoch.current += 1;
    setBusy(true);
    setFailure(null);
    const result = await adcode.convert({
      requestId: requestId.current,
      amountMicros: preview.amountMicros,
    });
    setBusy(false);
    if (result === null) return setFailure(conversionErrorMessage("offline"));
    if (!result.ok) {
      if (!result.retryable) requestId.current = newRequestId();
      setFailure(conversionErrorMessage(result.error, result.availableMicros));
      if (result.error === "insufficient-funds" && quote !== null) {
        if (result.availableMicros !== undefined) {
          const reconciled = reconcileQuoteAfterInsufficientFunds(quote, result.availableMicros);
          setPhase({ step: "ready", quote: reconciled });
          setText(
            reconciled.convertibleMaxMicros === "0"
              ? ""
              : dollarInputText(reconciled.convertibleMaxMicros),
          );
          void refreshQuote(result.availableMicros);
        } else {
          void refreshQuote();
        }
      } else if (!result.retryable) {
        void refreshQuote();
      }
      return;
    }
    setPhase({
      step: "done",
      credits: formatUsd(result.creditMicros),
      balance: formatUsd(result.creditBalanceMicros),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <T>Convert earnings to AI credits</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Spend what sponsored cards earned on any paid model. The move is instant and cannot be
              undone.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4">
            {phase.step === "loading" ? (
              <div className="flex h-24 items-center justify-center text-muted-foreground">
                <Spinner className="size-4" />
              </div>
            ) : null}
            {phase.step === "offline" ? (
              <p className="text-sm text-muted-foreground">
                <T>Couldn't reach ADCode. Check your connection and try again.</T>
              </p>
            ) : null}
            {phase.step === "signed-out" ? (
              <p className="text-sm text-muted-foreground">
                <T>Sign in from Settings → ADCode to convert earnings.</T>
              </p>
            ) : null}
            {quote !== null ? (
              <>
                <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm">
                  <div className="bg-card p-3">
                    <dt className="text-xs text-muted-foreground">
                      <T>Available earnings</T>
                    </dt>
                    <dd className="mt-1 text-base font-medium tabular-nums">
                      {formatUsd(quote.availableMicros)}
                    </dd>
                  </div>
                  <div className="bg-card p-3">
                    <dt className="text-xs text-muted-foreground">
                      <T>AI credits</T>
                    </dt>
                    <dd className="mt-1 text-base font-medium tabular-nums">
                      {formatUsd(quote.creditBalanceMicros)}
                    </dd>
                  </div>
                </dl>
                {heldNote !== null && blocked !== "review" ? (
                  <p className="text-xs text-muted-foreground">{heldNote}</p>
                ) : null}
                {blocked !== null ? (
                  <p className="rounded-lg border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
                    {blockedMessage(blocked, quote)}
                  </p>
                ) : (
                  <div className="grid gap-2">
                    <label
                      htmlFor="adcode-convert-amount"
                      className="text-xs text-muted-foreground"
                    >
                      <T>Amount to convert (USD)</T>
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <Input
                          id="adcode-convert-amount"
                          inputMode="decimal"
                          autoComplete="off"
                          value={text}
                          onChange={(event) => updateText(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") void submit();
                          }}
                        />
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => updateText(dollarInputText(quote.convertibleMaxMicros))}
                      >
                        <T>Max</T>
                      </Button>
                    </div>
                    <p
                      aria-live="polite"
                      className={
                        preview !== null && preview.ok
                          ? "flex items-center gap-1.5 text-sm text-foreground"
                          : "text-sm text-muted-foreground"
                      }
                    >
                      {preview !== null && preview.ok ? (
                        <>
                          <span className="tabular-nums">{preview.amountLabel}</span>
                          <ArrowRightIcon className="size-3.5 text-muted-foreground" aria-hidden />
                          <span className="font-medium tabular-nums">{preview.creditLabel}</span>
                          <T>in AI credits</T>
                        </>
                      ) : (
                        (preview?.message ?? "")
                      )}
                    </p>
                  </div>
                )}
              </>
            ) : null}
            {phase.step === "done" ? (
              <div className="grid gap-1 py-2 text-center">
                <p className="text-2xl font-semibold tabular-nums">{phase.credits}</p>
                <p className="text-sm text-muted-foreground">
                  <T>added to your AI credits. Your balance is</T>{" "}
                  <span className="tabular-nums">{phase.balance}</span>.
                </p>
              </div>
            ) : null}
            {failure === null ? null : (
              <p role="alert" className="text-sm text-destructive-foreground">
                {failure}
              </p>
            )}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {phase.step === "done" ? gt`Done` : gt`Cancel`}
          </Button>
          {quote !== null && blocked === null ? (
            <Button
              disabled={preview === null || !preview.ok || busy}
              onClick={() => void submit()}
            >
              {busy ? <Spinner className="size-3.5" /> : null}
              <T>Convert</T>
            </Button>
          ) : null}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
