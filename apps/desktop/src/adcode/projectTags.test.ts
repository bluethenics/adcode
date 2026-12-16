// oxlint-disable effecttsgo/node-builtin-import -- Real junctions exercise the Electron host's symlink boundary.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { MAX_TAGS } from "@adcode/ads";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { projectTags } from "./projectTags.ts";

describe("project matching", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "adcode-project-"));
  });
  afterEach(async () => {
    await NodeFSP.rm(dir, { recursive: true, force: true });
  });
  const mark = async (...names: string[]) => {
    for (const name of names) {
      const file = NodePath.join(dir, name);
      await NodeFSP.mkdir(NodePath.dirname(file), { recursive: true });
      await NodeFSP.writeFile(file, "private-project, lang:ruby, fw:rails, geo:XX");
    }
  };

  it("ignores source files, nested projects, unrelated names and marker contents", async () => {
    await mark("contract.py", "src/private.ts", ".env", "other/next.config.js");
    expect(await projectTags(dir)).toEqual([]);
    await mark("vite.config.ts");
    expect(await projectTags(dir)).toEqual(["lang:typescript", "platform:web", "tool:vite"]);
  });

  it("keeps project types first when many independent setup markers match", async () => {
    await mark(
      "next.config.ts",
      "nuxt.config.ts",
      "metro.config.js",
      "src-tauri/tauri.conf.json",
      "manage.py",
      "Cargo.toml",
      "package.json",
    );
    const result = await projectTags(dir);
    expect(result).toHaveLength(MAX_TAGS);
    expect(result).toEqual(
      expect.arrayContaining([
        "platform:web",
        "platform:desktop",
        "platform:mobile",
        "platform:backend",
      ]),
    );
    expect(new Set(result).size).toBe(result.length);
  });

  it("skips relative, network and system roots and does not follow linked marker directories", async () => {
    await mark("unrelated/tauri.conf.json");
    await NodeFSP.symlink(
      NodePath.join(dir, "unrelated"),
      NodePath.join(dir, "src-tauri"),
      "junction",
    );
    for (const root of [dir, ".", "//host/share", NodePath.parse(dir).root]) {
      expect(await projectTags(root)).toEqual([]);
    }
  });
});
