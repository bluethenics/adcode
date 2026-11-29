import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

// The static engine needs no process; the dev engine's terminal is never started here.
vi.mock("node-pty", () => ({ default: { spawn: () => { throw new Error("not in these tests"); } } }));

const { MAX_PREVIEWS, previewKey, previewStatus, runningPreviews, sameProject, startPreview, stopAllPreviews, stopPreview } = await import("../src/main/preview.ts");
const { freePort } = await import("../src/main/devServer.ts");
import type { PreviewStatus } from "../src/shared/api.ts";

const folders: string[] = [];
async function site(text: string): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "adcode-preview-"));
  await writeFile(join(folder, "index.html"), `<!doctype html><title>${text}</title><p>${text}</p>`);
  folders.push(folder);
  return folder;
}
const quiet = { onStatus: (_status: PreviewStatus) => undefined, onOutput: () => undefined };

afterEach(async () => {
  await stopAllPreviews();
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

describe("one preview per project (2026-11-30)", () => {
  it("runs two projects at once, each on its own address with its own pages", async () => {
    const a = await site("Project A");
    const b = await site("Project B");
    const first = await startPreview(a, "static", quiet);
    const second = await startPreview(b, "static", quiet);
    expect(first.running && second.running).toBe(true);
    expect(first.url).not.toBe(second.url);
    // Starting B left A alone - the old single preview stopped A here.
    expect(previewStatus(a).running).toBe(true);
    expect(await (await fetch(first.url!)).text()).toContain("Project A");
    expect(await (await fetch(second.url!)).text()).toContain("Project B");
    expect(runningPreviews().map((status) => status.root).sort()).toEqual([a, b].sort());
  });

  it("stops only the project asked about", async () => {
    const a = await site("A");
    const b = await site("B");
    await startPreview(a, "static", quiet);
    const kept = await startPreview(b, "static", quiet);
    const stopped = await stopPreview(a);
    expect(stopped).toMatchObject({ running: false, root: a });
    expect(previewStatus(a).running).toBe(false);
    expect(previewStatus(b)).toMatchObject({ running: true, url: kept.url, root: b });
  });

  it("names the folder on every status, stopped or failed too, so no window takes another's", async () => {
    const a = await site("A");
    expect(previewStatus(a)).toMatchObject({ running: false, root: a });
    expect((await startPreview(a, "static", quiet)).root).toBe(a);
    expect((await stopPreview(a)).root).toBe(a);
    expect(previewStatus(null).root).toBeNull();
  });

  it("restarting a project's preview replaces its own server, not another's", async () => {
    const a = await site("A");
    const b = await site("B");
    const other = await startPreview(b, "static", quiet);
    await startPreview(a, "static", quiet);
    const again = await startPreview(a, "static", quiet);
    expect(again.running).toBe(true);
    expect(previewStatus(b).url).toBe(other.url);
    expect(runningPreviews()).toHaveLength(2);
  });

  it(`keeps ${MAX_PREVIEWS} running at most, stopping the one used longest ago and saying why`, async () => {
    const roots = await Promise.all(Array.from({ length: MAX_PREVIEWS + 1 }, (_, index) => site(`Site ${index}`)));
    const told: PreviewStatus[] = [];
    for (const root of roots) await startPreview(root, "static", { onStatus: (status) => told.push(status), onOutput: () => undefined });
    expect(runningPreviews()).toHaveLength(MAX_PREVIEWS);
    expect(previewStatus(roots[0]!).running).toBe(false);
    expect(told.find((status) => status.root === roots[0])?.error).toContain("make room");
    expect(previewStatus(roots.at(-1)!).running).toBe(true);
  });

  it("treats one folder written two ways as one project", () => {
    expect(previewKey("C:\\Work\\Site\\", "win32")).toBe(previewKey("c:/work/site", "win32"));
    expect(previewKey("/home/me/Site", "linux")).not.toBe(previewKey("/home/me/site", "linux"));
    expect(sameProject(null, "/x")).toBe(false);
  });

  it("finds a free port to offer a project's dev server", async () => {
    const port = await freePort();
    expect(port).toBeGreaterThan(0);
  });
});
