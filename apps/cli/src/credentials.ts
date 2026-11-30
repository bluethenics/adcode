import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cliDataDir } from "./util/paths.ts";

/**
 * Provider keys the person gave the terminal itself, with `adcode auth login <provider>`.
 *
 * On Windows each key is wrapped with DPAPI for the current user - the same protection the
 * desktop's keys have underneath - so the file is useless copied to another account or
 * machine. Elsewhere the file is written readable by its owner only, as other coding CLIs do;
 * an environment variable or the desktop's keychain still wins over it.
 */

interface StoredKey {
  readonly dpapi?: string;
  readonly plain?: string;
  readonly savedAt: number;
}

export const credentialsPath = (): string => join(cliDataDir(), "credentials.json");

function readStore(): Record<string, StoredKey> {
  try {
    const parsed = JSON.parse(readFileSync(credentialsPath(), "utf8")) as unknown;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, StoredKey>) : {};
  } catch {
    return {};
  }
}

function writeStore(store: Record<string, StoredKey>): void {
  const path = credentialsPath();
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(store, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  renameSync(temporary, path);
  try {
    chmodSync(path, 0o600);
  } catch {
    // Windows ignores POSIX modes; DPAPI protects the values there.
  }
}

function dpapi(direction: "Protect" | "Unprotect", payload: string): Promise<string | null> {
  const script = [
    "Add-Type -AssemblyName System.Security",
    "$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())",
    `$p=[System.Security.Cryptography.ProtectedData]::${direction}($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)`,
    "[Convert]::ToBase64String($p)",
  ].join("; ");
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    } catch {
      resolve(null);
      return;
    }
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      child.kill();
      resolve(null);
    }, 10_000);
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.once("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      const text = Buffer.concat(chunks).toString("utf8").trim();
      resolve(code === 0 && /^[A-Za-z0-9+/=]+$/.test(text) ? text : null);
    });
    child.stdin.end(payload);
  });
}

export async function storeProviderKey(providerId: string, key: string): Promise<"dpapi" | "file"> {
  const store = readStore();
  if (process.platform === "win32") {
    const wrapped = await dpapi("Protect", Buffer.from(key, "utf8").toString("base64"));
    if (wrapped !== null) {
      writeStore({ ...store, [providerId]: { dpapi: wrapped, savedAt: Date.now() } });
      return "dpapi";
    }
  }
  writeStore({ ...store, [providerId]: { plain: key, savedAt: Date.now() } });
  return "file";
}

export function forgetProviderKey(providerId: string): boolean {
  const store = readStore();
  if (!(providerId in store)) return false;
  const { [providerId]: _removed, ...rest } = store;
  writeStore(rest);
  return true;
}

export function storedProviders(): Array<{ readonly provider: string; readonly savedAt: number; readonly protection: "dpapi" | "file" }> {
  return Object.entries(readStore()).map(([provider, entry]) => ({ provider, savedAt: entry.savedAt ?? 0, protection: entry.dpapi !== undefined ? "dpapi" : "file" }));
}

const cache = new Map<string, string | null>();

export async function storedProviderKey(providerId: string): Promise<string | null> {
  if (cache.has(providerId)) return cache.get(providerId) ?? null;
  const entry = readStore()[providerId];
  let value: string | null = null;
  if (entry?.plain !== undefined && entry.plain.length > 0) value = entry.plain;
  else if (entry?.dpapi !== undefined && process.platform === "win32") {
    const clear = await dpapi("Unprotect", entry.dpapi);
    value = clear === null ? null : Buffer.from(clear, "base64").toString("utf8");
  }
  cache.set(providerId, value);
  return value;
}
