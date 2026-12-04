/**
 * Accounts, in Connect a model: more than one Claude Code or Codex sign-in, and which one each
 * CLI runs as.
 *
 * Every fact on this panel is copied from the CLI's own files by the main process
 * (main/cliAccounts.ts) and each account says which files and when they last changed. Where a
 * CLI did not record something - Claude Code's plan on macOS, where it sits in the keychain -
 * the panel says it was not recorded rather than guessing.
 *
 * What is left of each plan comes from the provider itself (main/cliLimits.ts): the account's
 * own sign-in asks Anthropic or OpenAI, as the CLI's own /usage does. Shown as bars per window.
 */
import type { CliAccountView, CliAccountsView } from "../../shared/api.ts";
import { cliAccountKey, resetsIn, type CliAccountLimits } from "../../shared/cliLimits.ts";

export interface CliAccountsDeps {
  readonly list: () => Promise<CliAccountsView>;
  readonly add: (cli: "claude" | "codex", label: string) => Promise<{ readonly id: string; readonly view: CliAccountsView }>;
  readonly use: (cli: "claude" | "codex", id: string) => Promise<CliAccountsView>;
  readonly rename: (id: string, label: string) => Promise<CliAccountsView>;
  readonly remove: (id: string) => Promise<CliAccountsView>;
  /** A terminal tab running as this account, with the CLI's sign-in started in it. */
  readonly signIn: (account: CliAccountView, command: string) => void;
  /** Every account's plan limits, from its provider. Absent where there is no computer (web). */
  readonly limits?: (refresh?: boolean) => Promise<readonly CliAccountLimits[]>;
}

/**
 * One account's limits: a bar per window ("5-hour", "Weekly"), how much is left and when it
 * resets, or the one line that says why there are none.
 */
export function limitsBlock(limits: CliAccountLimits | undefined, loading: boolean, now = Date.now()): HTMLElement {
  const block = document.createElement("div");
  block.className = "connect-account-limits";
  const line = (text: string, tone?: string): HTMLElement => {
    const node = document.createElement("p");
    node.className = "connect-account-limit-note";
    if (tone !== undefined) node.dataset["tone"] = tone;
    node.textContent = text;
    return node;
  };
  if (limits === undefined) {
    block.append(line(loading ? "Asking for this plan's limits…" : "Limits not read yet."));
    block.dataset["state"] = "loading";
    return block;
  }
  block.dataset["state"] = limits.status;
  if (limits.status !== "ok") {
    block.append(line(limits.message, limits.status === "error" || limits.status === "expired" ? "warn" : undefined));
    return block;
  }
  for (const bar of limits.bars) {
    const row = document.createElement("div");
    row.className = "connect-limit";
    const used = Math.max(0, Math.min(100, bar.usedPercent));
    row.dataset["level"] = used >= 90 ? "high" : used >= 70 ? "mid" : "low";
    const head = document.createElement("div");
    head.className = "connect-limit-head";
    const name = document.createElement("span");
    name.textContent = bar.label;
    const left = document.createElement("strong");
    left.textContent = `${String(Math.round(100 - used))}% left`;
    head.append(name, left);
    const track = document.createElement("div");
    track.className = "connect-limit-track";
    track.setAttribute("role", "meter");
    track.setAttribute("aria-label", `${bar.label} limit used`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(Math.round(used)));
    const fill = document.createElement("span");
    fill.style.width = `${String(used)}%`;
    track.append(fill);
    const reset = resetsIn(bar.resetsAt, now);
    const foot = document.createElement("span");
    foot.className = "connect-limit-foot";
    foot.textContent = `${String(Math.round(used))}% used${reset === null ? "" : ` · resets in ${reset}`}`;
    row.append(head, track, foot);
    block.append(row);
  }
  if (limits.extra !== null) block.append(line(limits.extra));
  if (limits.limited) block.append(line("At the limit now: this account answers again after the reset.", "warn"));
  return block;
}

export const ACCOUNT_CLIS = [
  { id: "claude", name: "Claude Code", provider: "cli-claude", signIn: "claude", signInHint: "Claude Code opens in the terminal tab: choose Log in, finish in the browser, then come back." },
  { id: "codex", name: "Codex CLI", provider: "cli-codex", signIn: "codex login", signInHint: "Codex opens its sign-in page in your browser: finish there, then come back." },
] as const;

/** The line that names an account's sign-in: its email, or what is true when there is none. */
export function accountWho(account: CliAccountView): string {
  if (account.email !== null) return account.email;
  if (!account.signedIn) return "Not signed in";
  return account.method === "api-key" ? "Signed in with an API key" : "Signed in (no email recorded)";
}

/** Plan and method, only as recorded. */
export function accountFacts(account: CliAccountView): string[] {
  if (!account.signedIn) return [];
  const facts: string[] = [];
  if (account.method === "api-key") facts.push("API key");
  else if (account.plan !== null) facts.push(`${account.plan} plan`);
  else facts.push("Plan not recorded on this computer");
  if (account.planUntil !== null) facts.push(`active until ${shortDate(account.planUntil, false)}`);
  if (account.organization !== null && account.email !== null && !account.organization.toLowerCase().startsWith(account.email.toLowerCase())) facts.push(account.organization);
  return facts;
}

function shortDate(value: number | string, time = true): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, time ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric" });
}

/** "~/.claude.json, changed 2 Dec, 17:24" - or "not found" - for each file the facts came from. */
export function accountSources(account: CliAccountView): string[] {
  return account.sources.map((source) => `${source.path} · ${source.found ? (source.changedAt === null ? "found" : `changed ${shortDate(source.changedAt)}`) : "not found"}`);
}

/** Everything searchable about an account, for Connect a model's search. */
export function accountSearchText(account: CliAccountView): string {
  const cli = ACCOUNT_CLIS.find((item) => item.id === account.cli)?.name ?? account.cli;
  return [cli, account.label, account.email, account.name, account.plan, account.organization, account.location, "account"].filter((part) => part !== null).join(" ").toLowerCase();
}

export interface AccountsPanel {
  readonly element: HTMLElement;
  /** Read every account again from the CLIs' files. */
  refresh(): Promise<void>;
  /** The last accounts read, for search and the CLI cards. */
  accounts(): readonly CliAccountView[];
  /** Whether each CLI is installed, from Connect a model's status. */
  setInstalled(installed: Readonly<Record<string, boolean>>): void;
}

export function createAccountsPanel(deps: CliAccountsDeps, hooks: { readonly changed: () => void; readonly openCli: () => void }): AccountsPanel {
  const element = document.createElement("section");
  element.className = "connect-accounts-panel";
  let accounts: CliAccountView[] = [];
  let installed: Readonly<Record<string, boolean>> = {};
  let error = "";
  let loaded = false;
  let readAt = 0;
  /** The CLI whose add form is open, and a removal waiting for its second click. */
  let adding: string | null = null;
  let confirming: string | null = null;
  let renaming: string | null = null;
  let confirmTimer: ReturnType<typeof setTimeout> | undefined;
  const notes = new Map<string, string>();
  const limits = new Map<string, CliAccountLimits>();
  let limitsLoading = false;
  let limitsAt = 0;

  async function readLimits(refresh = false): Promise<void> {
    if (deps.limits === undefined || limitsLoading) return;
    limitsLoading = true;
    render();
    try {
      for (const one of await deps.limits(refresh)) limits.set(one.account, one);
      limitsAt = Date.now();
    } catch { /* Each account says why on its own row next time. */ }
    limitsLoading = false;
    render();
  }

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    if (className !== undefined) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (label: string, className: string, run: (self: HTMLButtonElement) => void): HTMLButtonElement => {
    const node = make("button", className, label);
    node.type = "button";
    node.addEventListener("click", () => run(node));
    return node;
  };

  async function apply(work: Promise<CliAccountsView>, note?: [string, string]): Promise<void> {
    try {
      const view = await work;
      accounts = [...view.accounts];
      readAt = Date.now();
      error = "";
      if (note !== undefined) notes.set(note[0], note[1]);
      hooks.changed();
    } catch (reason) {
      error = reason instanceof Error ? reason.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "That did not work. Try again.";
    }
    render();
  }

  function accountRow(account: CliAccountView, cli: (typeof ACCOUNT_CLIS)[number]): HTMLElement {
    const row = make("li", "connect-account");
    row.dataset["active"] = String(account.active);
    row.dataset["signedIn"] = String(account.signedIn);
    const main = make("div", "connect-account-main");
    const mark = make("span", "connect-account-mark");
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = (account.email ?? account.label).slice(0, 1).toUpperCase();
    const copy = make("div", "connect-account-copy");
    const top = make("div", "connect-account-top");
    if (renaming === account.id) {
      const form = make("form", "connect-account-rename");
      const input = make("input", "ad-input connect-input");
      input.value = account.label;
      input.maxLength = 40;
      input.setAttribute("aria-label", `New name for ${account.label}`);
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        renaming = null;
        render();
      });
      form.append(input, button("Cancel", "ad-btn ad-btn-tertiary", () => { renaming = null; render(); }));
      const save = make("button", "ad-btn", "Save");
      save.type = "submit";
      form.insertBefore(save, form.lastChild);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        renaming = null;
        void apply(deps.rename(account.id, input.value));
      });
      top.append(form);
      requestAnimationFrame(() => { input.focus(); input.select(); });
    } else {
      top.append(make("strong", undefined, account.label));
      if (account.active) top.append(make("span", "connect-account-badge", "In use"));
    }
    const who = make("p", "connect-account-who", accountWho(account));
    if (account.name !== null && account.email !== null) who.title = account.name;
    copy.append(top, who);
    const facts = accountFacts(account);
    if (facts.length > 0) copy.append(make("p", "connect-account-facts", facts.join(" · ")));
    main.append(mark, copy);
    if (deps.limits !== undefined && account.signedIn) copy.append(limitsBlock(limits.get(cliAccountKey(account.cli, account.id)), limitsLoading));

    const actions = make("div", "connect-account-actions");
    if (!account.active) {
      actions.append(button("Use", account.signedIn ? "ad-btn connect-account-use" : "ad-btn ad-btn-tertiary connect-account-use", (self) => {
        self.disabled = true;
        void apply(deps.use(account.cli, account.id), [account.cli, `${cli.name} now runs as ${account.label} from your next message.`]);
      }));
    }
    actions.append(button(account.signedIn ? "Sign in again" : "Sign in", account.signedIn ? "ad-btn ad-btn-tertiary" : "ad-btn", () => {
      deps.signIn(account, cli.signIn);
      notes.set(account.cli, `${cli.signInHint} This panel reads the account again when you return.`);
      render();
    }));
    if (account.id !== "default") {
      actions.append(button("Rename", "ad-btn ad-btn-tertiary", () => { renaming = account.id; render(); }));
      const remove = button(confirming === account.id ? "Remove for good?" : "Remove", "ad-btn ad-btn-tertiary connect-account-remove", (self) => {
        if (confirming !== account.id) {
          confirming = account.id;
          clearTimeout(confirmTimer);
          confirmTimer = setTimeout(() => { confirming = null; render(); }, 5000);
          render();
          return;
        }
        self.disabled = true;
        confirming = null;
        void apply(deps.remove(account.id), [account.cli, `Removed ${account.label}, with its sign-in and ${cli.name} history on this computer.`]);
      });
      if (confirming === account.id) {
        remove.dataset["danger"] = "true";
        remove.title = `Deletes this account's folder: its ${cli.name} sign-in and history. The account itself is not closed.`;
      }
      actions.append(remove);
    }

    const where = make("details", "connect-account-source");
    where.append(make("summary", undefined, "Where this comes from"));
    for (const line of accountSources(account)) where.append(make("p", undefined, line));
    where.append(make("p", undefined, `Folder: ${account.location}`));
    where.append(make("p", undefined, `Read ${shortDate(account.readAt)}. Nothing here is estimated: a field ${cli.name} did not write is shown as not recorded.`));
    row.append(main, actions, where);
    return row;
  }

  function group(cli: (typeof ACCOUNT_CLIS)[number]): HTMLElement {
    const section = make("section", "connect-account-group");
    section.dataset["cli"] = cli.id;
    const mine = accounts.filter((account) => account.cli === cli.id);
    const head = make("header", "connect-account-head");
    const title = make("div");
    title.append(make("h3", undefined, cli.name), make("span", undefined, mine.length === 1 ? "1 account" : `${String(mine.length)} accounts`));
    head.append(title);
    if (installed[cli.provider] !== false) {
      head.append(button("+ Add account", "ad-btn", () => { adding = adding === cli.id ? null : cli.id; render(); }));
    }
    section.append(head);
    if (installed[cli.provider] === false) {
      const missing = make("div", "connect-account-missing");
      missing.append(make("p", undefined, `${cli.name} is not installed on this computer. Install it first; accounts appear here once it is.`), button("Open Coding CLIs", "ad-btn ad-btn-tertiary", () => hooks.openCli()));
      section.append(missing);
    }
    if (adding === cli.id) {
      const form = make("form", "connect-account-add");
      const input = make("input", "ad-input connect-input");
      input.placeholder = "Name, such as Work or Personal";
      input.maxLength = 40;
      input.required = true;
      input.setAttribute("aria-label", `Name for the new ${cli.name} account`);
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        adding = null;
        render();
      });
      const submit = make("button", "ad-btn", "Add and sign in");
      submit.type = "submit";
      form.append(input, submit, button("Cancel", "ad-btn ad-btn-tertiary", () => { adding = null; render(); }));
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        submit.disabled = true;
        void (async () => {
          try {
            const { id, view } = await deps.add(cli.id, input.value);
            accounts = [...view.accounts];
            adding = null;
            error = "";
            const added = accounts.find((account) => account.id === id);
            if (added !== undefined) {
              deps.signIn(added, cli.signIn);
              notes.set(cli.id, `Added ${added.label}. ${cli.signInHint} Then press Use on it.`);
            }
            hooks.changed();
          } catch (reason) {
            error = reason instanceof Error ? reason.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Could not add the account.";
          }
          render();
        })();
      });
      section.append(form);
      requestAnimationFrame(() => input.focus());
    }
    const note = notes.get(cli.id);
    if (note !== undefined) {
      const said = make("p", "connect-account-note", note);
      said.setAttribute("role", "status");
      section.append(said);
    }
    const list = make("ul", "connect-account-list");
    list.setAttribute("aria-label", `${cli.name} accounts`);
    for (const account of mine) list.append(accountRow(account, cli));
    section.append(list);
    return section;
  }

  function render(): void {
    const intro = make("p", "connect-free-intro", "Sign in to more than one Claude Code or Codex account and choose which one answers. Each account is its own folder, and ADCode runs the CLI with that folder. To show what is left of each plan, ADCode asks Anthropic or OpenAI with that account's own sign-in - the same request as the CLI's own /usage - and sends it nowhere else.");
    const bar = make("div", "connect-cli-bar");
    const said = make("p", "connect-cli-summary", !loaded ? "Reading accounts…" : `Read from each CLI's own files ${readAt === 0 ? "" : shortDate(readAt)}`.trim());
    said.setAttribute("role", "status");
    bar.append(said, button("Read again", "ad-btn", (self) => { self.disabled = true; void api.refresh(); void readLimits(true); }));
    if (deps.limits !== undefined && limitsAt > 0) said.textContent += ` · limits checked ${shortDate(limitsAt)}`;
    const children: HTMLElement[] = [intro, bar];
    if (error !== "") {
      const alert = make("p", "connect-result", error);
      alert.dataset["tone"] = "error";
      alert.setAttribute("role", "alert");
      children.push(alert);
    }
    if (loaded) for (const cli of ACCOUNT_CLIS) children.push(group(cli));
    element.replaceChildren(...children);
  }

  const api: AccountsPanel = {
    element,
    async refresh() {
      await apply(deps.list());
      loaded = true;
      render();
      void readLimits();
    },
    accounts: () => accounts,
    setInstalled(next) {
      const changed = JSON.stringify(next) !== JSON.stringify(installed);
      installed = next;
      if (changed && loaded) render();
    },
  };
  render();
  return api;
}
