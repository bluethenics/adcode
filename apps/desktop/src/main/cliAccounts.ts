/**
 * Claude Code and Codex accounts (packages/ai/src/cliAccounts.ts says why a folder is an account).
 *
 * The list lives in ADCode's own folder, `cli-accounts.json`, beside one folder per added
 * account under `cli-accounts/`. The default account is the CLI's folder as it is without
 * ADCode - honouring `CLAUDE_CONFIG_DIR` / `CODEX_HOME` if the person already set them.
 *
 * Reading an account means reading the CLI's own files for the few fields the screen shows,
 * every time it is asked (cached only until a file changes), so the screen is never older than
 * the files. Tokens are never read into anything that leaves this module.
 */
import { app } from "electron";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative, resolve, isAbsolute } from "node:path";
import {
  CLI_ACCOUNT_AGENTS, DEFAULT_CLI_ACCOUNT, EMPTY_CLI_ACCOUNTS, MAX_CLI_ACCOUNTS,
  activeCliAccount, claudeIdentity, cleanAccountLabel, cliAccountEnv, codexIdentity, isCliAccountAgent, parseCliAccountsFile, planLabel,
  type CliAccountAgent, type CliAccountIdentity, type CliAccountRecord, type CliAccountsFile, type CliRunAccount,
} from "@adcode/ai";
import type { CliAccountView, CliAccountsView } from "../shared/api.ts";

const root = (): string => join(app.getPath("userData"), "cli-accounts");
const listFile = (): string => join(app.getPath("userData"), "cli-accounts.json");

let cached: CliAccountsFile | null = null;

function load(): CliAccountsFile {
  if (cached !== null) return cached;
  try {
    cached = parseCliAccountsFile(JSON.parse(readFileSync(listFile(), "utf8")));
  } catch {
    cached = EMPTY_CLI_ACCOUNTS;
  }
  return cached;
}

async function save(next: CliAccountsFile): Promise<void> {
  cached = next;
  await mkdir(app.getPath("userData"), { recursive: true });
  await writeFile(listFile(), `${JSON.stringify(next, null, 2)}\n`, "utf8");
}

function tilde(path: string): string {
  const home = homedir();
  const inside = relative(home, path);
  return inside !== "" && !inside.startsWith("..") && !isAbsolute(inside) ? `~/${inside.replace(/\\/g, "/")}` : path.replace(/\\/g, "/");
}

/** The folder of the CLI's own default account. */
function defaultHome(cli: CliAccountAgent): string {
  if (cli === "claude") return process.env["CLAUDE_CONFIG_DIR"]?.split(",")[0]?.trim() || join(homedir(), ".claude");
  return process.env["CODEX_HOME"]?.trim() || join(homedir(), ".codex");
}

/**
 * The files each CLI writes its sign-in to. Claude Code keeps `.claude.json` in the home folder
 * by default but inside `CLAUDE_CONFIG_DIR` when that is set; its credentials sit in the config
 * folder either way (the macOS keychain instead, where the plan then cannot be read).
 */
function identityFiles(cli: CliAccountAgent, account: CliAccountRecord | null): string[] {
  if (cli === "codex") return [join(account?.home ?? defaultHome("codex"), "auth.json")];
  const moved = account !== null || (process.env["CLAUDE_CONFIG_DIR"]?.trim() ?? "") !== "";
  const folder = account?.home ?? defaultHome("claude");
  return [moved ? join(folder, ".claude.json") : join(homedir(), ".claude.json"), join(folder, ".credentials.json")];
}

const reads = new Map<string, { stamp: string; value: unknown }>();

/** A JSON file's contents, re-read only when its size or time changed. Null when missing or unreadable. */
async function readJson(path: string): Promise<{ value: unknown; found: boolean; changedAt: number | null }> {
  let stamp: string;
  let changedAt: number;
  try {
    const info = statSync(path);
    if (!info.isFile() || info.size > 20_000_000) return { value: null, found: false, changedAt: null };
    stamp = `${String(info.size)}:${String(info.mtimeMs)}`;
    changedAt = Math.round(info.mtimeMs);
  } catch {
    reads.delete(path);
    return { value: null, found: false, changedAt: null };
  }
  const known = reads.get(path);
  if (known?.stamp === stamp) return { value: known.value, found: true, changedAt };
  let value: unknown = null;
  try { value = JSON.parse(await readFile(path, "utf8")); } catch { value = null; }
  reads.set(path, { stamp, value });
  return { value, found: true, changedAt };
}

async function viewOf(cli: CliAccountAgent, account: CliAccountRecord | null, file: CliAccountsFile): Promise<CliAccountView> {
  const paths = identityFiles(cli, account);
  const files = await Promise.all(paths.map(readJson));
  const identity: CliAccountIdentity = cli === "claude" ? claudeIdentity(files[0]!.value, files[1]!.value) : codexIdentity(files[0]!.value);
  const id = account?.id ?? DEFAULT_CLI_ACCOUNT;
  return {
    id,
    cli,
    label: account?.label ?? "Default",
    location: tilde(account?.home ?? defaultHome(cli)),
    active: (file.active[cli] ?? DEFAULT_CLI_ACCOUNT) === id,
    signedIn: identity.signedIn,
    method: identity.method,
    email: identity.email,
    name: identity.name,
    organization: identity.organization,
    plan: planLabel(identity.plan),
    planUntil: identity.planUntil,
    sources: paths.map((path, index) => ({ path: tilde(path), found: files[index]!.found, changedAt: files[index]!.changedAt })),
    readAt: Date.now(),
  };
}

export async function cliAccountsView(): Promise<CliAccountsView> {
  const file = load();
  const accounts: CliAccountView[] = [];
  for (const cli of CLI_ACCOUNT_AGENTS) {
    accounts.push(await viewOf(cli, null, file));
    for (const account of file.accounts.filter((item) => item.cli === cli)) accounts.push(await viewOf(cli, account, file));
  }
  return { accounts };
}

/** The account a CLI runs as now, for its card in Connect a model. */
export async function activeCliAccountView(cli: string): Promise<CliAccountView | undefined> {
  if (!isCliAccountAgent(cli)) return undefined;
  const file = load();
  return viewOf(cli, activeCliAccount(file, cli), file);
}

/** What a turn of this CLI runs as: null for any other CLI, or the default account. */
export function cliRunAccount(cli: string): CliRunAccount | null {
  if (!isCliAccountAgent(cli)) return null;
  const account = activeCliAccount(load(), cli);
  return account === null ? null : { id: account.id, env: cliAccountEnv(cli, account) };
}

/** The environment for a terminal opened to sign in to an account. Unknown ids get nothing. */
export function cliAccountTerminalEnv(id: string): Record<string, string> {
  const account = load().accounts.find((item) => item.id === id);
  return account === undefined ? {} : cliAccountEnv(account.cli, account);
}

export async function addCliAccount(cli: unknown, label: unknown): Promise<{ id: string; view: CliAccountsView }> {
  if (!isCliAccountAgent(cli)) throw new Error("Accounts are for Claude Code and Codex.");
  const name = cleanAccountLabel(label);
  if (name === "") throw new Error("Give the account a name, such as Work or Personal.");
  const file = load();
  if (file.accounts.filter((account) => account.cli === cli).length >= MAX_CLI_ACCOUNTS) throw new Error(`That is ${String(MAX_CLI_ACCOUNTS)} accounts already. Remove one first.`);
  const id = `${cli}-${randomUUID().slice(0, 8)}`;
  const home = join(root(), id);
  await mkdir(home, { recursive: true });
  await save({ ...file, accounts: [...file.accounts, { id, cli, label: name, home }] });
  return { id, view: await cliAccountsView() };
}

export async function useCliAccount(cli: unknown, id: unknown): Promise<CliAccountsView> {
  if (!isCliAccountAgent(cli) || typeof id !== "string") throw new Error("Unknown account.");
  const file = load();
  if (id !== DEFAULT_CLI_ACCOUNT && !file.accounts.some((account) => account.id === id && account.cli === cli)) throw new Error("That account is gone. Look again.");
  const active = { ...file.active };
  if (id === DEFAULT_CLI_ACCOUNT) delete active[cli]; else active[cli] = id;
  await save({ ...file, active });
  return cliAccountsView();
}

export async function renameCliAccount(id: unknown, label: unknown): Promise<CliAccountsView> {
  const name = cleanAccountLabel(label);
  const file = load();
  if (typeof id !== "string" || name === "" || !file.accounts.some((account) => account.id === id)) throw new Error("Could not rename that account.");
  await save({ ...file, accounts: file.accounts.map((account) => (account.id === id ? { ...account, label: name } : account)) });
  return cliAccountsView();
}

/** Forget an added account and delete its folder - only ever a folder ADCode made, under its own. */
export async function removeCliAccount(id: unknown): Promise<CliAccountsView> {
  const file = load();
  const account = typeof id === "string" ? file.accounts.find((item) => item.id === id) : undefined;
  if (account === undefined) throw new Error("That account is not one ADCode added.");
  const active = { ...file.active };
  if (active[account.cli] === account.id) delete active[account.cli];
  await save({ accounts: file.accounts.filter((item) => item.id !== account.id), active });
  const inside = relative(root(), resolve(account.home));
  if (inside !== "" && !inside.startsWith("..") && !isAbsolute(inside) && existsSync(account.home)) {
    await rm(account.home, { recursive: true, force: true });
  }
  return cliAccountsView();
}

/** Every account's folder, the default ones included: where its history and sign-in live. */
export function cliAccountHomes(): { readonly cli: CliAccountAgent; readonly id: string; readonly label: string; readonly home: string }[] {
  const file = load();
  const homes: { cli: CliAccountAgent; id: string; label: string; home: string }[] = [];
  for (const cli of CLI_ACCOUNT_AGENTS) {
    homes.push({ cli, id: DEFAULT_CLI_ACCOUNT, label: "Default", home: defaultHome(cli) });
    for (const account of file.accounts.filter((item) => item.cli === cli)) homes.push({ cli, id: account.id, label: account.label, home: account.home });
  }
  return homes;
}
