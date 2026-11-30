/**
 * Delete account, from the account panel (workbench/accountMenu.ts).
 *
 * The steps and every sentence come from `@adcode/help/accountDeletion`, which the website and
 * the web version use too: review what is lost (in money), offer to withdraw or convert first,
 * type DELETE, sign in again if the sign-in is older than five minutes, delete, then offer to
 * clear this computer. The main process carries the requests (main/accountDeletion.ts).
 */
import {
  ACCOUNT_DELETION_COPY as COPY, DELETED_FOR_EVERYONE, INITIAL_DELETION, KEPT_ANONYMOUSLY,
  beforeYouGo, canDelete, deletionReducer, parseDeletionPreview, whatYouLose,
  type DeletionEvent, type DeletionState,
} from "@adcode/help/accountDeletion";
import { bindBackdropDismissal } from "./backdropDismissal.ts";
import { OPEN_CREDIT_CONVERSION_EVENT } from "../surface.ts";

const PAYOUTS_URL = "https://adcode.bluethenics.com/dashboard#payouts";

let active: HTMLDialogElement | null = null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const list = (items: readonly string[]): HTMLUListElement => {
  const ul = el("ul", "account-delete-list");
  for (const item of items) ul.append(el("li", "", item));
  return ul;
};

export function openAccountDeletion(): void {
  if (active !== null) { active.focus(); return; }
  const dialog = el("dialog", "result-dialog confirm-dialog account-delete-dialog");
  dialog.setAttribute("aria-label", COPY.title);
  const card = el("div", "result-card account-delete-card");
  dialog.append(card);
  document.body.append(dialog);
  active = dialog;

  let state: DeletionState = INITIAL_DELETION;
  let busy = false;
  const close = (): void => { if (dialog.open) dialog.close(); };
  dialog.addEventListener("close", () => { dialog.remove(); active = null; });
  bindBackdropDismissal(dialog, card, () => { if (state.step !== "deleting") close(); });
  dialog.addEventListener("cancel", (event) => { if (state.step === "deleting") event.preventDefault(); });

  const dispatch = (event: DeletionEvent): void => {
    state = deletionReducer(state, event);
    render();
    if (state.step === "deleting" && !busy) void send();
  };

  async function load(): Promise<void> {
    const answer = await window.adcode.account.deletionPreview().catch(() => null);
    const preview = answer !== null && answer.status === 200 ? parseDeletionPreview(answer.body) : null;
    if (preview === null) {
      const message = (answer?.body as { message?: unknown } | null)?.message;
      dispatch({ type: "load-failed", message: typeof message === "string" ? message : "Couldn't check your account just now. Nothing was deleted. Try again." });
    } else dispatch({ type: "loaded", preview });
  }

  async function send(): Promise<void> {
    busy = true;
    try {
      const answer = await window.adcode.account.deleteAccount(state.typed || "DELETE");
      dispatch(answer.status === 0 ? { type: "network-failed" } : { type: "answered", status: answer.status, body: answer.body });
    } catch { dispatch({ type: "network-failed" }); }
    finally { busy = false; }
  }

  const heading = (text: string): HTMLHeadingElement => { const h = el("h2", "result-title", text); h.id = "account-delete-title"; return h; };
  const buttons = (...items: HTMLButtonElement[]): HTMLDivElement => { const row = el("div", "confirm-buttons"); row.append(...items); return row; };
  const secondary = (text: string, onClick: () => void): HTMLButtonElement => { const b = el("button", "confirm-cancel", text); b.type = "button"; b.addEventListener("click", onClick); return b; };
  const primary = (text: string, onClick: () => void): HTMLButtonElement => { const b = el("button", "result-close", text); b.type = "button"; b.addEventListener("click", onClick); return b; };

  function section(title: string, body: HTMLElement): HTMLElement {
    const box = el("section", "account-delete-section");
    box.append(el("h3", "account-delete-heading", title), body);
    return box;
  }

  function render(): void {
    dialog.dataset["danger"] = String(state.step === "confirm");
    dialog.dataset["step"] = state.step;
    card.replaceChildren();
    const preview = state.preview;
    switch (state.step) {
      case "loading":
        card.append(heading(COPY.title), el("p", "result-summary", "Checking what your account holds…"));
        return;
      case "review": {
        if (preview === null) return;
        card.append(heading(COPY.title), el("p", "result-summary", COPY.intro));
        const lose = whatYouLose(preview);
        const loseBody = el("div", "account-delete-lose");
        if (lose.length === 0) loseBody.append(el("p", "account-delete-note", COPY.nothingToLose));
        for (const line of lose) {
          const row = el("div", "account-delete-loss");
          row.append(el("strong", "", line.label), el("span", "", line.detail));
          loseBody.append(row);
        }
        card.append(section(COPY.loseHeading, loseBody));
        const steps = beforeYouGo(preview);
        if (steps.length > 0) {
          const row = el("div", "account-delete-before");
          for (const step of steps) {
            const b = secondary(step.label, () => {
              close();
              if (step.action === "withdraw") window.open(PAYOUTS_URL, "_blank", "noopener");
              else window.setTimeout(() => document.dispatchEvent(new CustomEvent(OPEN_CREDIT_CONVERSION_EVENT)), 0);
            });
            b.title = step.detail;
            row.append(b);
          }
          card.append(section(COPY.beforeHeading, row));
        }
        card.append(section(COPY.deletedHeading, list(DELETED_FOR_EVERYONE)), section(COPY.keptHeading, list(KEPT_ANONYMOUSLY)));
        for (const blocker of preview.blockers) card.append(el("p", "account-delete-blocker", blocker.message));
        const go = primary(COPY.continue, () => dispatch({ type: "continue" }));
        go.disabled = preview.blockers.length > 0;
        card.append(buttons(secondary(COPY.cancel, close), go));
        return;
      }
      case "confirm": {
        card.append(heading(COPY.title), el("p", "result-summary", "This can't be undone."));
        const label = el("label", "account-delete-label", COPY.confirmLabel);
        const input = el("input", "prompt-input account-delete-input");
        input.autocomplete = "off"; input.spellcheck = false; input.value = state.typed;
        input.setAttribute("aria-describedby", "account-delete-title");
        label.append(input);
        const go = primary(COPY.confirmButton, () => dispatch({ type: "submit" }));
        go.disabled = !canDelete(state);
        input.addEventListener("input", () => { state = deletionReducer(state, { type: "type", text: input.value }); go.disabled = !canDelete(state); });
        input.addEventListener("keydown", (event) => { if (event.key === "Enter" && canDelete(state)) dispatch({ type: "submit" }); });
        card.append(label, buttons(secondary("Back", () => dispatch({ type: "back" })), go));
        queueMicrotask(() => input.focus());
        return;
      }
      case "reauth": {
        card.append(heading(COPY.reauthTitle), el("p", "result-summary", state.message ?? COPY.reauthBody));
        const status = el("p", "account-delete-note");
        status.setAttribute("role", "status");
        const provider = preview?.account.provider ?? null;
        const run = (method: Parameters<typeof window.adcode.account.reauth>[0]): void => {
          status.textContent = method === "google" || method === "github" ? "Waiting for you to finish in your browser…" : "Signing in…";
          for (const b of card.querySelectorAll("button")) b.disabled = true;
          void window.adcode.account.reauth(method).then((outcome) => {
            if (outcome.ok) { dispatch({ type: "reauthed" }); return; }
            status.textContent = outcome.message;
            for (const b of card.querySelectorAll("button")) b.disabled = false;
          });
        };
        const options = el("div", "account-delete-reauth");
        if (provider === null || provider === "google.com") options.append(secondary("Continue with Google", () => run("google")));
        if (provider === null || provider === "github.com") options.append(secondary("Continue with GitHub", () => run("github")));
        if (provider === null || provider === "password") {
          const form = el("form", "account-delete-password");
          const email = el("input", "prompt-input"); email.type = "email"; email.placeholder = "Email"; email.value = preview?.account.email ?? ""; email.autocomplete = "username";
          const password = el("input", "prompt-input"); password.type = "password"; password.placeholder = "Password"; password.autocomplete = "current-password";
          const submit = el("button", "confirm-cancel", "Sign in"); submit.type = "submit";
          form.append(email, password, submit);
          form.addEventListener("submit", (event) => { event.preventDefault(); run({ email: email.value, password: password.value }); });
          options.append(form);
        }
        card.append(options, status, buttons(secondary("Back", () => dispatch({ type: "back" }))));
        return;
      }
      case "deleting":
        card.append(heading(COPY.title), el("p", "result-summary", COPY.deleting));
        return;
      case "done": {
        card.append(heading(COPY.doneTitle), el("p", "result-summary", COPY.doneBody));
        const local = el("div", "account-delete-local");
        local.append(el("p", "account-delete-note", COPY.clearLocalBody));
        card.append(section(COPY.clearLocalTitle, local), buttons(
          secondary(COPY.keepLocal, close),
          primary(COPY.clearLocal, () => { void window.adcode.account.clearLocalData(); }),
        ));
        return;
      }
      case "error": {
        card.append(heading(COPY.title), el("p", "account-delete-blocker", state.message ?? "Something went wrong."));
        const retry = state.partial
          ? primary(COPY.retry, () => dispatch({ type: "submit" }))
          : primary(COPY.retry, () => { if (state.preview === null) { state = INITIAL_DELETION; render(); void load(); } else dispatch({ type: "back" }); });
        card.append(buttons(secondary("Close", close), retry));
        return;
      }
    }
  }

  render();
  dialog.showModal();
  void load();
}
