/**
 * What ADCode recorded of each Claude Code and Codex plan's limits, each time it read them
 * (shared/cliQuota.ts). Only the figures the provider already sent - account key, window,
 * percent used, reset time, when - kept on this computer for 14 days and sent nowhere. The
 * Usage pop-up's quota curve and drain rate are drawn from these points and nothing else.
 */
import { app } from "electron";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CliAccountLimits } from "../shared/cliLimits.ts";
import { mergeSamples, parseSamples, samplesFrom, type QuotaSample } from "../shared/cliQuota.ts";
import { atomicReplace } from "./atomicReplace.ts";

let samples: QuotaSample[] | null = null;
let writing: Promise<void> = Promise.resolve();

const file = (): string => join(app.getPath("userData"), "cli-limits-history.json");

async function load(): Promise<QuotaSample[]> {
  if (samples !== null) return samples;
  try {
    const raw = JSON.parse(await readFile(file(), "utf8")) as { samples?: unknown };
    samples = parseSamples(raw.samples);
  } catch {
    samples = [];
  }
  return samples;
}

/** Every recorded point, oldest first. */
export async function cliLimitsHistory(): Promise<readonly QuotaSample[]> {
  return mergeSamples(await load(), [], Date.now());
}

/** Records one reading; a failure to write costs the curve a point, never the reading. */
export async function recordCliLimits(limits: readonly CliAccountLimits[]): Promise<void> {
  const fresh = samplesFrom(limits);
  if (fresh.length === 0) return;
  samples = mergeSamples(await load(), fresh, Date.now());
  const snapshot = samples;
  writing = writing.then(async () => {
    try {
      await mkdir(app.getPath("userData"), { recursive: true });
      await writeFile(`${file()}.tmp`, JSON.stringify({ version: 1, samples: snapshot }), "utf8");
      await atomicReplace(`${file()}.tmp`, file());
    } catch {
      // A full disk loses this point only.
    }
  });
  await writing;
}
