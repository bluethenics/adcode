/**
 * Export and import of settings, minus the dialogs.
 *
 * `ipc.ts` asks the person for a path with the system dialog and hands it here, so the part
 * that reads, writes and validates files has no Electron import and is tested on its own.
 * Both functions resolve to an outcome the Settings footer can say in words; neither throws.
 */
import { readFile, writeFile } from "node:fs/promises";
import { exportSettings, parseSettingsImport, type SettingsValues } from "@adcode/settings";
import type { SettingsFileOutcome } from "../shared/api.ts";

const canceled: SettingsFileOutcome = { ok: false, canceled: true, message: "" };

const reason = (error: unknown): string => (error as NodeJS.ErrnoException | null)?.code ?? (error instanceof Error ? error.message : "unknown error");

export async function settingsExportFile(path: string | null, values: SettingsValues, now: Date = new Date()): Promise<SettingsFileOutcome> {
  if (path === null) return canceled;
  const file = exportSettings(values, now);
  try {
    await writeFile(path, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  } catch (error) {
    return { ok: false, canceled: false, message: `Could not write the file (${reason(error)}).` };
  }
  return { ok: true, path, count: Object.keys(file.values).length, skipped: [] };
}

export async function settingsImportFile(
  path: string | null,
  apply: (values: SettingsValues) => Promise<SettingsValues>,
): Promise<SettingsFileOutcome> {
  if (path === null) return canceled;
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    return { ok: false, canceled: false, message: error instanceof SyntaxError ? "That file is not valid JSON." : `Could not read the file (${reason(error)}).` };
  }
  const parsed = parseSettingsImport(raw);
  if (!parsed.ok) return { ok: false, canceled: false, message: parsed.message };
  await apply(parsed.values);
  return { ok: true, path, count: Object.keys(parsed.values).length, skipped: parsed.skipped };
}
