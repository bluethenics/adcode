import { mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { pictureFileName, saveCliPictures } from "../src/main/cliPictures.ts";
import type { ImageBlock } from "@adcode/ai";

const picture: ImageBlock = { type: "image", mediaType: "image/jpeg", data: Buffer.from("a jpeg").toString("base64") };
let folder = "";

afterEach(async () => { if (folder !== "") await rm(folder, { recursive: true, force: true }); });

describe("saving chat pictures for a coding CLI", () => {
  it("writes each picture into the project's ignored attachments folder", async () => {
    folder = await mkdtemp(join(tmpdir(), "adcode-pictures-"));
    const [path] = await saveCliPictures([picture], folder);
    expect(path).toBe(join(folder, ".adcode", "attachments", pictureFileName(picture)));
    expect(path!.endsWith(".jpg")).toBe(true);
    expect((await readFile(path!)).toString()).toBe("a jpeg");
    expect(await readFile(join(folder, ".adcode", "attachments", ".gitignore"), "utf8")).toContain("*");
  });

  it("clears copies older than a week", async () => {
    folder = await mkdtemp(join(tmpdir(), "adcode-pictures-"));
    const attachments = join(folder, ".adcode", "attachments");
    await saveCliPictures([picture], folder);
    const old = join(attachments, "old.png");
    await writeFile(old, "x");
    const weekAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await utimes(old, weekAgo, weekAgo);
    await saveCliPictures([picture], folder);
    expect(await stat(old).catch(() => null)).toBeNull();
    expect((await readdir(attachments)).sort()).toEqual([".gitignore", pictureFileName(picture)].sort());
  });
});
