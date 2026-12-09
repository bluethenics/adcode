import {
  ACCOUNT_DELETION_COPY as COPY,
  DELETED_FOR_EVERYONE,
  INITIAL_DELETION,
  KEPT_ANONYMOUSLY,
  beforeYouGo,
  canDelete,
  deletionReducer,
  parseDeletionPreview,
  whatYouLose,
  type DeletionEvent,
  type DeletionState,
} from "@adcode/ads/accountDeletion";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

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

const PAYOUTS_PATH = "/dashboard#payouts";

function Bullets({ items }: { readonly items: readonly string[] }) {
  return (
    <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function Heading({ children }: { readonly children: string }) {
  return <p className="text-xs font-medium text-foreground">{children}</p>;
}

/** What the preview request amounted to, as the event the state machine takes. */
async function fetchPreviewEvent(offlineMessage: string): Promise<DeletionEvent> {
  const answer = await adcode.deletionPreview();
  const preview =
    answer !== null && answer.status === 200 ? parseDeletionPreview(answer.body) : null;
  if (preview !== null) return { type: "loaded", preview };
  const message = (answer?.body as { message?: unknown } | null)?.message;
  return { type: "load-failed", message: typeof message === "string" ? message : offlineMessage };
}

/**
 * Delete the ADCode account. The steps and every sentence come from `@adcode/ads/accountDeletion`
 * (the same words the website uses): review what is lost, type DELETE, sign in again if the
 * sign-in is old, delete. The server does the deleting; the main process only carries the token.
 */
export function DeleteAccountDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const gt = useGT();
  const offlineMessage = gt`Couldn't reach ADCode. Nothing was deleted. Check your connection and try again.`;
  const [state, setState] = useState<DeletionState>(INITIAL_DELETION);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  const send = async () => {
    const answer = await adcode.deleteAccount("DELETE");
    setState((current) =>
      deletionReducer(
        current,
        answer === null ? { type: "network-failed" } : { type: "answered", ...answer },
      ),
    );
  };

  const dispatch = (event: DeletionEvent) => {
    const next = deletionReducer(state, event);
    setState(next);
    if (next.step === "deleting" && state.step !== "deleting") void send();
  };

  const load = (isLive: () => boolean) =>
    void fetchPreviewEvent(offlineMessage).then((event) => {
      if (isLive()) setState(deletionReducer(INITIAL_DELETION, event));
    });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Loads the preview from the main process once per mounted dialog.
  useEffect(() => {
    let live = true;
    void fetchPreviewEvent(offlineMessage).then((event) => {
      if (live) setState(deletionReducer(INITIAL_DELETION, event));
    });
    return () => {
      live = false;
    };
  }, [offlineMessage]);

  const reauth = async (method: "google" | "github" | { email: string; password: string }) => {
    setSigningIn(true);
    const outcome = await adcode.reauth(method);
    setSigningIn(false);
    if (outcome?.ok === true) return dispatch({ type: "reauthed" });
    setState((current) => ({
      ...current,
      message: outcome === null ? gt`Sign-in isn't available here.` : outcome.message,
    }));
  };

  const { preview } = state;
  const provider = preview?.account.provider ?? null;
  const losses = preview === null ? [] : whatYouLose(preview);
  const before = preview === null ? [] : beforeYouGo(preview);
  const busy = state.step === "deleting";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{state.step === "done" ? COPY.doneTitle : COPY.title}</DialogTitle>
          <DialogDescription>
            {state.step === "done" ? COPY.doneBody : COPY.intro}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4">
            {state.step === "loading" || busy ? (
              <div className="flex h-24 items-center justify-center gap-2 text-sm text-muted-foreground">
                <Spinner className="size-4" />
                {busy ? COPY.deleting : null}
              </div>
            ) : null}

            {state.step === "review" && preview !== null ? (
              <>
                <div className="grid gap-1.5">
                  <Heading>{COPY.loseHeading}</Heading>
                  {losses.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{COPY.nothingToLose}</p>
                  ) : (
                    <ul className="grid gap-2">
                      {losses.map((line) => (
                        <li key={line.label} className="rounded-lg border border-border p-2.5">
                          <p className="text-sm font-medium">{line.label}</p>
                          <p className="text-xs text-muted-foreground">{line.detail}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {preview.blockers.length > 0 ? (
                  <div className="grid gap-1" role="alert">
                    {preview.blockers.map((blocker) => (
                      <p key={blocker.code} className="text-sm text-destructive-foreground">
                        {blocker.message}
                      </p>
                    ))}
                  </div>
                ) : null}
                {before.length > 0 ? (
                  <div className="grid gap-1.5">
                    <Heading>{COPY.beforeHeading}</Heading>
                    {before.map((step) => (
                      <div
                        key={step.action}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{step.label}</p>
                          <p className="text-xs text-muted-foreground">{step.detail}</p>
                        </div>
                        {step.action === "withdraw" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void adcode.openSite(PAYOUTS_PATH)}
                          >
                            {step.label}
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="grid gap-1.5">
                  <Heading>{COPY.deletedHeading}</Heading>
                  <Bullets items={DELETED_FOR_EVERYONE} />
                </div>
                <div className="grid gap-1.5">
                  <Heading>{COPY.keptHeading}</Heading>
                  <Bullets items={KEPT_ANONYMOUSLY} />
                </div>
              </>
            ) : null}

            {state.step === "confirm" ? (
              <div className="grid gap-2">
                <label htmlFor="adcode-delete-confirm" className="text-sm">
                  {COPY.confirmLabel}
                </label>
                <Input
                  id="adcode-delete-confirm"
                  autoComplete="off"
                  autoCapitalize="characters"
                  value={state.typed}
                  onChange={(event) => dispatch({ type: "type", text: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && canDelete(state)) dispatch({ type: "submit" });
                  }}
                />
              </div>
            ) : null}

            {state.step === "reauth" ? (
              <div className="grid gap-3">
                <p className="text-sm font-medium">{COPY.reauthTitle}</p>
                <p className="text-sm text-muted-foreground">{COPY.reauthBody}</p>
                <div className="flex flex-wrap gap-2">
                  {provider === null || provider === "google.com" ? (
                    <Button
                      variant="outline"
                      disabled={signingIn}
                      onClick={() => void reauth("google")}
                    >
                      <T>Continue with Google</T>
                    </Button>
                  ) : null}
                  {provider === null || provider === "github.com" ? (
                    <Button
                      variant="outline"
                      disabled={signingIn}
                      onClick={() => void reauth("github")}
                    >
                      <T>Continue with GitHub</T>
                    </Button>
                  ) : null}
                </div>
                {provider === null || provider === "password" ? (
                  <form
                    className="grid gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void reauth({ email, password });
                    }}
                  >
                    <Input
                      type="email"
                      autoComplete="email"
                      aria-label={gt`Email`}
                      placeholder={gt`Email`}
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                    <Input
                      type="password"
                      autoComplete="current-password"
                      aria-label={gt`Password`}
                      placeholder={gt`Password`}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <div>
                      <Button
                        type="submit"
                        variant="outline"
                        disabled={signingIn || password.length === 0}
                      >
                        {signingIn ? <Spinner className="size-3.5" /> : null}
                        <T>Sign in again</T>
                      </Button>
                    </div>
                  </form>
                ) : null}
              </div>
            ) : null}

            {state.step === "error" ? (
              <p role="alert" className="text-sm text-destructive-foreground">
                {state.message}
              </p>
            ) : null}
            {state.step !== "error" && state.message !== null ? (
              <p role="alert" className="text-sm text-destructive-foreground">
                {state.message}
              </p>
            ) : null}
            {state.step === "error" ? (
              <p className="text-xs text-muted-foreground">{COPY.support}</p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          {state.step === "done" ? (
            <Button onClick={() => onOpenChange(false)}>
              <T>Close</T>
            </Button>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
                {COPY.cancel}
              </Button>
              {state.step === "review" && preview !== null && preview.blockers.length === 0 ? (
                <Button
                  variant="destructive-outline"
                  onClick={() => dispatch({ type: "continue" })}
                >
                  {COPY.continue}
                </Button>
              ) : null}
              {state.step === "confirm" ? (
                <Button
                  variant="destructive"
                  disabled={!canDelete(state)}
                  onClick={() => dispatch({ type: "submit" })}
                >
                  {COPY.confirmButton}
                </Button>
              ) : null}
              {state.step === "error" ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    if (state.preview === null) {
                      setState(INITIAL_DELETION);
                      return load(() => true);
                    }
                    dispatch({ type: state.partial ? "submit" : "back" });
                  }}
                >
                  {COPY.retry}
                </Button>
              ) : null}
            </>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
