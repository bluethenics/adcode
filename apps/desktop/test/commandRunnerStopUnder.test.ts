import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createCommandRunner } from "../src/main/aiCommands.ts";

/*
 * Leaving a project (1 December 2026) stops only that project's background commands - a dev
 * server in another project, or one whose chat is still working elsewhere, keeps running.
 */
const runner = createCommandRunner();
afterEach(() => runner.stopAll());

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("stops the commands started in a folder or below it, and nothing else", async () => {
  const base = mkdtempSync(join(tmpdir(), "adcode-stop-under-"));
  const shop = join(base, "shop"), shopApi = join(shop, "api"), blog = join(base, "blog"), shopping = join(base, "shopping");
  for (const dir of [shop, shopApi, blog, shopping]) mkdirSync(dir, { recursive: true });
  const forever = `node -e "setInterval(() => {}, 1000)"`;
  const started = [shop, shopApi, blog, shopping].map((cwd) => runner.startBackground(forever, cwd));
  for (const one of started) expect(typeof one, String(one)).toBe("object");
  const ids = started.map((one) => (one as { id: string }).id);

  runner.stopUnder(shop);
  let running = new Map<string, boolean>();
  for (let i = 0; i < 40; i++) {
    await wait(150);
    running = new Map(runner.list().map((view) => [view.id, view.running]));
    if (!running.get(ids[0]!) && !running.get(ids[1]!)) break;
  }
  expect(running.get(ids[0]!)).toBe(false);
  expect(running.get(ids[1]!)).toBe(false);
  // A sibling folder and one whose name only starts the same way are other projects.
  expect(running.get(ids[2]!)).toBe(true);
  expect(running.get(ids[3]!)).toBe(true);
}, 20_000);
