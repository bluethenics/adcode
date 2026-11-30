/**
 * Deleting the ADCode account from the desktop app's account panel.
 *
 * The server does the deleting (`services/api/src/accountDeletion.ts`); this process only
 * carries the person's token there, gets a fresh sign-in when the server wants one, signs this
 * machine out afterwards, and - only if asked - clears ADCode's data on this computer.
 *
 * The fresh sign-in goes through `reauthenticate*`, which keeps the new tokens only when they
 * belong to the account already here: signing in with somebody else's Google account by mistake
 * leaves this machine exactly as it was instead of switching it to that account.
 */
import { app, BrowserWindow, ipcMain } from "electron";
import { CHANNELS, type AccountDeletionAnswer, type AccountReauthOutcome } from "../shared/api.ts";
import { apiBaseUrl } from "./backend.ts";
import { backendAuth, broadcastAccount, currentAccount } from "./accountIpc.ts";
import { linkWithGitHub, linkWithGoogle } from "./oauth.ts";
import { askToWipeLocalData } from "./localDataWipe.ts";

const TIMEOUT_MS = 30_000;

async function call(method: "GET" | "POST", path: string, body?: unknown): Promise<AccountDeletionAnswer> {
  const auth = backendAuth();
  const token = await auth?.getToken();
  if (!token?.ok) return { status: 0, body: { error: "no-account", message: "Sign in before deleting your account." } };
  try {
    const response = await fetch(`${apiBaseUrl()}${path}`, {
      method,
      headers: { authorization: `Bearer ${token.value}`, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const parsed: unknown = await response.json().catch(() => ({}));
    return { status: response.status, body: parsed };
  } catch {
    return { status: 0, body: { error: "unreachable", message: "Couldn't reach ADCode. Nothing was deleted. Check your connection and try again." } };
  }
}

async function reauthenticate(method: unknown): Promise<AccountReauthOutcome> {
  const auth = backendAuth();
  if (auth === null) return { ok: false, message: "Sign-in isn't configured in this build." };
  if (typeof method === "object" && method !== null) {
    const { email, password } = method as { email?: unknown; password?: unknown };
    if (typeof email !== "string" || typeof password !== "string" || password.length === 0) return { ok: false, message: "Enter your email and password." };
    const result = await auth.reauthenticatePassword(email.trim(), password);
    return result.ok ? { ok: true } : { ok: false, message: result.error.detail };
  }
  if (method !== "google" && method !== "github") return { ok: false, message: "Unknown sign-in method." };
  const flow = method === "google" ? await linkWithGoogle() : await linkWithGitHub((code) => {
    for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send(CHANNELS.accountDeviceCode, code);
  });
  if (!flow.ok) return { ok: false, message: flow.reason };
  const result = flow.provider === "google.com" ? await auth.reauthenticateGoogle(flow.idToken) : await auth.reauthenticateGitHub(flow.accessToken);
  return result.ok ? { ok: true } : { ok: false, message: result.error.detail };
}

export function registerAccountDeletionIpc(): void {
  ipcMain.handle(CHANNELS.accountDeletionPreview, async () => call("GET", "/account/deletion"));
  ipcMain.handle(CHANNELS.accountReauth, async (_event, method: unknown) => reauthenticate(method));
  ipcMain.handle(CHANNELS.accountDelete, async (_event, confirm: unknown): Promise<AccountDeletionAnswer> => {
    if (typeof confirm !== "string" || confirm.length > 40) return { status: 400, body: { error: "confirmation-mismatch" } };
    const answer = await call("POST", "/account/delete", { confirm });
    const body = answer.body as { deleted?: unknown } | null;
    // Gone from the server: sign this machine out, so it stops presenting a deleted account. A
    // half-finished deletion keeps the sign-in, because finishing it needs this token.
    if (answer.status === 200 && body?.deleted === true) {
      await backendAuth()?.reset();
      broadcastAccount(await currentAccount());
    }
    return answer;
  });
  ipcMain.handle(CHANNELS.accountClearLocalData, async (): Promise<boolean> => {
    askToWipeLocalData(app.getPath("userData"));
    // Let the reply reach the window before it closes.
    setTimeout(() => { app.relaunch(); app.exit(0); }, 250);
    return true;
  });
}
