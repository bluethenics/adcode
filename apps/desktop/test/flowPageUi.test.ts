import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("runs the Flow page in real Chromium: cards, give a task, stop, pause, why it cannot start, folding panels", () => {
  const require = createRequire(import.meta.url);
  const env = { ...process.env };
  delete env["ELECTRON_RUN_AS_NODE"];
  const run = spawnSync(require("electron") as string, [fileURLToPath(new URL("./fixtures/flowPage.cjs", import.meta.url))], { env, encoding: "utf8", timeout: 40_000, windowsHide: true });
  expect(run.status, run.stderr || String(run.error)).toBe(0);
  const line = run.stdout.split(/\r?\n/).find((entry) => entry.startsWith("FLOW_PAGE_RESULTS="));
  expect(line, run.stdout + run.stderr).toBeDefined();
  expect(JSON.parse(line!.slice("FLOW_PAGE_RESULTS=".length))).toEqual({
    cardsRead: true,
    assignFocusesTask: true,
    startShowsStarting: true,
    workingWithProgress: true,
    stopAsksThenCancels: true,
    pauseResume: true,
    blockedSaysWhy: true,
    enterRunsPrimary: true,
    sectionFolds: true,
    sideFoldsAndCanvasGrows: true,
    keyboardFolds: true,
    collapseAll: true,
    rememberedPerProject: true,
    rosterWhenNothingSelected: true,
    noOverflow: true,
    narrow: true,
  });
}, 45_000);
