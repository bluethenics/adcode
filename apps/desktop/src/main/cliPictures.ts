/**
 * Pictures attached to a coding-CLI chat, saved where the CLI can open them.
 *
 * Claude Code, Codex, OpenCode and Gemini CLI read their prompt as text, so a screenshot the
 * person dropped into the chat used to reach them as the word "[image]" (reported 29 November
 * 2026: "the agents cannot see the images I sent"). Each picture is now written once into the
 * project's `.adcode/attachments/` folder - inside the project, so no CLI asks for permission to
 * read outside it - and the prompt names the file. A `.gitignore` in the folder keeps the copies
 * out of every commit, and copies older than a week are cleared on the next save.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ImageBlock } from "@adcode/ai";

const FOLDER = join(".adcode", "attachments");
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const EXTENSIONS: Readonly<Record<ImageBlock["mediaType"], string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** The file name a picture is saved under: its content hash, so the same picture is saved once. */
export function pictureFileName(image: ImageBlock): string {
  const hash = createHash("sha256").update(image.data).digest("hex").slice(0, 20);
  return `${hash}.${EXTENSIONS[image.mediaType]}`;
}

async function clearOld(folder: string, now: number): Promise<void> {
  const names = await readdir(folder).catch(() => [] as string[]);
  await Promise.all(names.filter((name) => name !== ".gitignore").map(async (name) => {
    const path = join(folder, name);
    const info = await stat(path).catch(() => null);
    if (info !== null && info.isFile() && now - info.mtimeMs > KEEP_MS) await unlink(path).catch(() => undefined);
  }));
}

/** Saves each picture in `<cwd>/.adcode/attachments/` and returns their full paths, in order. */
export async function saveCliPictures(images: readonly ImageBlock[], cwd: string, now = Date.now()): Promise<readonly string[]> {
  const folder = join(cwd, FOLDER);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, ".gitignore"), "# Pictures attached to ADCode chats - never commit them.\n*\n", { flag: "wx" }).catch(() => undefined);
  await clearOld(folder, now);
  const paths: string[] = [];
  for (const image of images) {
    const path = join(folder, pictureFileName(image));
    try {
      await writeFile(path, Buffer.from(image.data, "base64"));
      paths.push(path);
    } catch {
      // One picture that cannot be written is reported to the agent as lost; the rest still go.
    }
  }
  return paths;
}
