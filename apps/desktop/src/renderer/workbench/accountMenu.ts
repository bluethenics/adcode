import { isWebSurface, openWebAccount } from "../surface.ts";
/**
 * The account button in the title bar, and the panel it opens.
 *
 * Anonymous, it is a bust outline and the panel offers Google and GitHub. Linked, it
 * becomes the provider's photo and the panel says whose account this is.
 *
 * The startup account gate embeds these same controls. After sign-in, this remains
 * the familiar account popover for verification, plan details and signing out.
 */
import type { ConfirmDialog } from "../dialogs/confirmDialog.ts";
import type { AccountState, LinkOutcome } from "../../shared/api.ts";
import { BUY_TOKENS_URL, aiPlanName } from "../../shared/tagflow.ts";
import { openAccountDeletion } from "../dialogs/accountDeletionDialog.ts";

export interface AccountMenu {
  isOpen(): boolean;
  attachTo(host: HTMLElement | null): void;
  /** `free-ai` explains the sign-in in terms of what the person was trying to do. */
  open(reason?: "free-ai"): void;
  close(): void;
}

export function createAccountMenu(
  button: HTMLButtonElement,
  host: HTMLElement,
  confirm: ConfirmDialog,
): AccountMenu {
  const photo = document.getElementById("account-photo") as HTMLImageElement | null;
  /*
   * The icon is not named here on purpose. The web rail swaps the button's glyph for its own
   * account icon (vibeSidebar moves the title-bar controls into the rail and re-icons them),
   * so hiding `#account-glyph` by id would leave that icon showing beside the photo on the
   * web - a stacked pair inside a 40px button. The button carries the state and CSS hides
   * whichever icon it holds.
   */

  const panel = document.createElement("div");
  panel.className = "account-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Account");
  panel.hidden = true;

  const heading = document.createElement("h2");
  heading.className = "account-panel-title";

  const body = document.createElement("p");
  body.className = "account-panel-body";

  const actions = document.createElement("div");
  actions.className = "account-panel-actions";

  const google = document.createElement("button");
  google.type = "button";
  google.className = "account-provider";
  google.textContent = "Continue with Google";

  const github = document.createElement("button");
  github.type = "button";
  github.className = "account-provider";
  github.textContent = "Continue with GitHub";

  actions.append(google, github);

  /**
   * The GitHub code, shown as something you can read and copy.
   *
   * It used to be a sentence - "Enter code A9B0-E0C1 at https://github.com/…" - which is
   * everything you need and none of it findable at a glance, while a browser tab is already
   * open waiting for the code. Large, monospaced, and one click to copy.
   */
  const codeBox = document.createElement("div");
  codeBox.className = "account-device-code";
  codeBox.hidden = true;

  const codeValue = document.createElement("code");
  codeValue.className = "account-device-code-value";

  const codeCopy = document.createElement("button");
  codeCopy.type = "button";
  codeCopy.className = "account-device-code-copy";
  codeCopy.textContent = "Copy";

  const codeHint = document.createElement("p");
  codeHint.className = "account-device-code-hint";

  codeBox.append(codeValue, codeCopy, codeHint);

  /**
   * Shown only when a link was refused because the account already exists.
   *
   * The refusal used to end the conversation - it advised signing in with that account
   * instead, and offered no way to. This is that way. It appears only when there is
   * something to weigh: with nothing unclaimed on this machine, the main process signs
   * in without asking and this button is never needed.
   */
  const signInInstead = document.createElement("button");
  signInInstead.type = "button";
  signInInstead.className = "account-provider account-signin-instead";
  signInInstead.textContent = "Sign in to that account";
  signInInstead.hidden = true;

  /** Shown only while a sign-in is waiting on the browser. */
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "account-cancel";
  cancel.textContent = "Cancel";
  cancel.hidden = true;

  const signOut = document.createElement("button");
  signOut.type = "button";
  signOut.className = "account-signout";
  signOut.textContent = "Sign out";
  signOut.hidden = true;

  /*
   * Delete account. Quiet on purpose - it is not what anyone opens this panel for - but always
   * there for a linked account, so nobody has to email to find it. The dialog says what is lost.
   */
  const deleteAccount = document.createElement("button");
  deleteAccount.type = "button";
  deleteAccount.className = "account-signout account-delete";
  deleteAccount.textContent = "Delete account…";
  deleteAccount.hidden = true;
  deleteAccount.addEventListener("click", () => { setOpen(false); openAccountDeletion(); });

  const verificationBox = document.createElement("section");
  verificationBox.className = "account-plan"; verificationBox.hidden = true;
  const verificationTitle = document.createElement("strong"); verificationTitle.textContent = "Verify your email";
  const verificationStatus = document.createElement("p"); verificationStatus.className = "account-plan-detail"; verificationStatus.setAttribute("role", "status");
  const sendVerification = document.createElement("button"); sendVerification.type = "button"; sendVerification.className = "account-plan-action"; sendVerification.textContent = "Send verification link";
  const checkVerification = document.createElement("button"); checkVerification.type = "button"; checkVerification.className = "account-plan-action"; checkVerification.textContent = "I've verified";
  verificationBox.append(verificationTitle, verificationStatus, sendVerification, checkVerification);
  let verificationBusy = false, verificationCooldown = 0;
  async function refreshVerification(send = false): Promise<void> {
    if (verificationBusy || state.state !== "linked") return;
    verificationBusy = true; sendVerification.disabled = true; checkVerification.disabled = true;
    try {
      const result = await window.adcode.account.verification(send);
      verificationBox.hidden = result.verified === true || state.state !== "linked";
      verificationStatus.textContent = result.message;
      if (result.retryAfter) {
        verificationCooldown = Date.now() + result.retryAfter * 1000;
        window.setTimeout(() => { if (!verificationBusy) sendVerification.disabled = false; }, result.retryAfter * 1000);
      }
    } catch { verificationBox.hidden = false; verificationStatus.textContent = "Verification could not connect. Please try again."; }
    finally { verificationBusy = false; sendVerification.disabled = Date.now() < verificationCooldown; checkVerification.disabled = false; }
  }
  sendVerification.addEventListener("click", () => { void refreshVerification(true); });
  checkVerification.addEventListener("click", () => { void refreshVerification(); });

  /*
   * The account's AI plan, where people look for their account (asked for 2026-10-27):
   * which plan, how much of this week's Heabsy allowance is left, and the way to change it.
   */
  const planBox = document.createElement("section");
  planBox.className = "account-plan";
  planBox.hidden = true;
  const planName = document.createElement("strong");
  planName.className = "account-plan-name";
  const planDetail = document.createElement("span");
  planDetail.className = "account-plan-detail";
  const planAction = document.createElement("button");
  planAction.type = "button";
  planAction.className = "account-plan-action";
  // A paid plan opens the management box (change, cancel, invoices); a free one the plan list.
  // Reported 4 and 28 November 2026: people paying weekly could not find how to stop renewing.
  planAction.addEventListener("click", () => void window.open(`${BUY_TOKENS_URL}${planBox.dataset["plan"] === "free" ? "#plans" : "#manage"}`, "_blank", "noopener"));
  planBox.append(planName, planDetail, planAction);
  let planRequest = 0;
  async function refreshPlan(): Promise<void> {
    const mine = ++planRequest;
    const view = await window.adcode.aiUsage.allowance().catch(() => null);
    if (mine !== planRequest) return;
    const tokens = view?.tokens;
    if (state.state !== "linked" || tokens?.enabled !== true) { planBox.hidden = true; return; }
    const now = Date.now();
    const plan = aiPlanName(tokens.plan, now);
    planBox.hidden = false;
    planBox.dataset["plan"] = plan === null ? "free" : plan.toLowerCase();
    planName.textContent = plan === null ? "Free plan" : `${plan} plan`;
    const ends = plan !== null && tokens.plan ? ` · ${tokens.plan.source === "gift" ? "gift ends" : "renews"} ${new Date(tokens.plan.endsAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "";
    planDetail.textContent = `Daily AI credits refill automatically${ends}. Open usage for your current balance. Sponsored Tagflow does not consume credits.`;
    planAction.textContent = plan === null ? "Upgrade plan" : "Manage or cancel plan";
  }

  const footnote = document.createElement("p");
  footnote.className = "account-panel-foot";
  footnote.textContent = "Opens your browser. We never see your password.";

  /*
   * Above the providers, not below them.
   *
   * When this button is showing, it is the answer - the two provider buttons underneath
   * are the thing that just failed. Reading order should put the way forward first, and
   * the accent fill separates it from the row of neutral buttons it would otherwise be
   * mistaken for a third member of.
   */
  panel.append(heading, body, verificationBox, planBox, codeBox, signInInstead, actions, cancel, signOut, deleteAccount, footnote);
  host.append(panel);

  let state: AccountState = { state: "anonymous" };
  let open = false;
  let embedded = false;
  let reason: "free-ai" | null = null;

  function place(): void {
    if (embedded) return;
    const rect = button.getBoundingClientRect();
    /*
     * Right-aligned to the button, then pulled back inside the window.
     *
     * The button is in the title bar in the Code window and in the frame's rail in Vibe, where it
     * sits against the window's left edge: "right of the button" there would be most of the width
     * of the window away, and the panel would open against the far right of the screen it was
     * asked from. Clamped both ways, so the button can be anywhere and the panel stays on screen.
     */
    const right = Math.min(
      Math.max(Math.round(window.innerWidth - rect.right), 8),
      Math.max(8, window.innerWidth - panel.offsetWidth - 8),
    );
    panel.style.right = `${right}px`;

    // Below the button, unless there is no room - the rail's button is at the bottom of the
    // window, so there usually is not.
    const below = Math.round(rect.bottom + 6);
    const top = below + panel.offsetHeight > window.innerHeight - 8
      ? Math.round(rect.top - panel.offsetHeight - 6)
      : below;
    panel.style.top = `${Math.max(8, top)}px`;
  }

  function render(): void {
    if (state.state === "unavailable") {
      button.hidden = true;
      return;
    }

    button.hidden = false;

    if (state.state === "linked") {
      void refreshVerification();
      const who = state.displayName ?? state.email ?? "your account";
      button.title = `Signed in as ${who}`;
      button.setAttribute("aria-label", button.title);

      heading.textContent = who;
      body.textContent =
        state.email !== null && state.email !== who
          ? `${state.email} — your earnings follow this account.`
          : "Your earnings follow this account.";
      actions.hidden = true;
      footnote.hidden = true;
      codeBox.hidden = true;
      cancel.hidden = true;
      signInInstead.hidden = true;
      signOut.hidden = false;
      deleteAccount.hidden = embedded;

      if (photo !== null && state.photoUrl !== null) {
        photo.src = state.photoUrl;
        photo.hidden = false;
        button.dataset["photo"] = "shown";
      } else {
        // Signed in without a picture: the icon stands, and no stale photo is left behind.
        if (photo !== null) photo.hidden = true;
        delete button.dataset["photo"];
      }
      return;
    }

    button.title = "Sign in";
    verificationBox.hidden = true;
    button.setAttribute("aria-label", "Sign in");
    // Opened from a free AI request, the panel speaks to that; otherwise to earnings.
    heading.textContent = reason === "free-ai" ? "Sign in for free AI" : "Keep your earnings";
    body.textContent = embedded ? "" : reason === "free-ai"
      ? "Free AI needs an account with a verified email. It takes a few seconds, and your message carries on once you're in. Your earnings come with you."
      : "You're already earning — no account needed for that. Sign in to see your balance on the web and to withdraw it later.";
    actions.hidden = false;
    footnote.hidden = false;
    signInInstead.hidden = true;
    signOut.hidden = true;
    deleteAccount.hidden = true;

    if (photo !== null) photo.hidden = true;
    delete button.dataset["photo"];
  }

  function setOpen(next: boolean, why: "free-ai" | null = null): void {
    if (embedded && !next) return;
    open = next;
    if (next) void refreshPlan();
    if (reason !== why) { reason = why; render(); }
    panel.hidden = !next;
    button.setAttribute("aria-expanded", next ? "true" : "false");
    if (next) place();
  }

  /** Back to the state the panel is in when nothing is happening. */
  const idle = (): void => {
    google.disabled = false;
    github.disabled = false;
    signInInstead.disabled = false;
    cancel.hidden = true;
    codeBox.hidden = true;
  };

  /**
   * Show whatever an attempt came back as.
   *
   * Three outcomes, not two: as well as done and refused there is now "the credential is
   * fine, but the account already exists and switching to it costs this machine's
   * unclaimed balance", which is a question rather than a failure and needs a button to
   * answer it.
   */
  const settle = (outcome: LinkOutcome): void => {
    idle();

    if (outcome.ok) {
      signInInstead.hidden = true;
      state = outcome.state;
      render();
      return;
    }

    body.textContent = outcome.message;
    signInInstead.hidden = !("decide" in outcome);
  };

  let attemptVersion = 0;
  const attempt = (provider: "google" | "github") => {
    const request = ++attemptVersion;
    google.disabled = true;
    github.disabled = true;
    signInInstead.hidden = true;
    cancel.hidden = false;
    codeBox.hidden = true;
    body.textContent =
      provider === "google"
        ? "Waiting for you to finish in your browser…"
        : "Getting a code from GitHub…";

    void window.adcode.account
      .link(provider)
      .then(outcome => { if (request === attemptVersion) settle(outcome); })
      .catch(() => {
        if (request !== attemptVersion) return;
        idle();
        signInInstead.hidden = true;
        body.textContent = "Sign-in didn't complete. Try again.";
      });
  };

  signInInstead.addEventListener("click", () => {
    const request = ++attemptVersion;
    signInInstead.disabled = true;
    google.disabled = true;
    github.disabled = true;
    body.textContent = "Signing in…";

    void window.adcode.account
      .signInInstead()
      .then(outcome => { if (request === attemptVersion) settle(outcome); })
      .catch(() => {
        if (request !== attemptVersion) return;
        idle();
        signInInstead.hidden = true;
        body.textContent = "Sign-in didn't complete. Try again.";
      });
  });

  google.addEventListener("click", () => attempt("google"));
  github.addEventListener("click", () => attempt("github"));

  cancel.addEventListener("click", () => {
    attemptVersion++;
    // Optimistic: the flow resolves as cancelled a moment later and calls `idle()` itself,
    // but the button has to stop looking stuck the instant it is pressed.
    idle();
    signInInstead.hidden = true;
    body.textContent = "Sign-in cancelled.";
    void window.adcode.account.cancelLink();
  });

  codeCopy.addEventListener("click", () => {
    void window.adcode.clipboard.writeText(codeValue.textContent ?? "");
    codeCopy.textContent = "Copied";
    setTimeout(() => {
      codeCopy.textContent = "Copy";
    }, 1500);
  });

  signOut.addEventListener("click", () => {
    // One confirmation, because it is not obvious that signing out of a linked account is
    // recoverable and signing out of an anonymous one is not. The app's own dialog, not
    // `window.confirm` - that one is unstyled, and in this Electron it has been measured
    // returning without waiting for an answer at all.
    const who = state.state === "linked" ? (state.email ?? state.displayName ?? "this account") : "this account";

    void confirm
      .ask({
        title: `Sign out of ${who}?`,
        body: "Your earnings stay with the account. Sign in with the same provider, on this or any machine, to get them back.",
        confirmLabel: "Sign out",
      })
      .then((ok) => {
        if (!ok) return;

        signOut.disabled = true;
        return window.adcode.account
          .signOut()
          .then((next) => {
            state = next;
            render();
          })
          .finally(() => {
            signOut.disabled = false;
          });
      });
  });

  button.addEventListener("click", (event) => {
    event.stopPropagation();
    if (isWebSurface()) { openWebAccount(); return; }
    setOpen(!open);
  });

  // Dismissal: a click anywhere else, or Escape. Both converge on `setOpen(false)` so
  // there is no route out that leaves `aria-expanded` lying.
  document.addEventListener("pointerdown", (event) => {
    if (!open) return;
    if (panel.contains(event.target as Node) || button.contains(event.target as Node)) return;
    setOpen(false);
  });

  document.addEventListener("keydown", (event) => {
    if (open && event.key === "Escape") {
      setOpen(false);
      button.focus();
    }
  });

  window.addEventListener("resize", () => {
    if (open) place();
  });

  window.adcode.account.onDeviceCode((code) => {
    body.textContent = "Type this code into the page that just opened:";
    codeValue.textContent = code.userCode;
    codeHint.textContent = code.verificationUri;
    codeBox.hidden = false;
  });

  window.adcode.account.onChanged((next) => {
    state = next;
    render();
  });

  void window.adcode.account.status().then((next) => {
    state = next;
    render();
  });

  render();

  return {
    isOpen: () => open,
    attachTo: (target) => {
      if (panel.parentElement === (target ?? host) && embedded === (target !== null)) return;
      embedded = target !== null; (target ?? host).append(panel); panel.classList.toggle("account-embedded", embedded);
      panel.setAttribute("role", embedded ? "group" : "dialog"); render(); setOpen(embedded);
    },
    open: (why) => setOpen(true, why ?? null),
    close: () => setOpen(false),
  };
}
