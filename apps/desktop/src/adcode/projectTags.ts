// oxlint-disable effecttsgo/node-builtin-import -- The plain Electron host needs lstat to reject symlink markers without reading their targets.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import { MAX_TAGS, type Tag } from "@adcode/ads";

// Fixed setup markers only. No source directory listing, manifest contents or user-defined names.
const PROJECT_MARKERS = [
  ["next.config.js", "platform:web", "fw:next", "fw:react"],
  ["next.config.mjs", "platform:web", "fw:next", "fw:react"],
  ["next.config.ts", "platform:web", "fw:next", "fw:react", "lang:typescript"],
  ["nuxt.config.ts", "platform:web", "fw:nuxt", "fw:vue", "lang:typescript"],
  ["nuxt.config.js", "platform:web", "fw:nuxt", "fw:vue"],
  ["vue.config.js", "platform:web", "fw:vue"],
  ["angular.json", "platform:web", "fw:angular"],
  ["svelte.config.js", "platform:web", "fw:svelte"],
  ["vite.config.ts", "platform:web", "tool:vite", "lang:typescript"],
  ["vite.config.js", "platform:web", "tool:vite"],
  ["vite.config.mts", "platform:web", "tool:vite", "lang:typescript"],
  ["webpack.config.js", "tool:webpack"],
  ["metro.config.js", "platform:mobile", "fw:react"],
  ["react-native.config.js", "platform:mobile", "fw:react"],
  ["android/app/build.gradle", "platform:mobile", "tool:gradle"],
  ["android/app/build.gradle.kts", "platform:mobile", "tool:gradle", "lang:kotlin"],
  ["electron-builder.yml", "platform:desktop"],
  ["electron.vite.config.ts", "platform:desktop", "tool:vite", "lang:typescript"],
  ["electron.vite.config.js", "platform:desktop", "tool:vite"],
  ["forge.config.ts", "platform:desktop", "lang:typescript"],
  ["forge.config.js", "platform:desktop"],
  ["src-tauri/tauri.conf.json", "platform:desktop", "lang:rust"],
  ["manage.py", "platform:backend", "fw:django", "lang:python"],
  ["artisan", "platform:backend", "fw:laravel", "lang:php"],
  ["config/application.rb", "platform:backend", "fw:rails", "lang:ruby"],
  ["tsconfig.json", "lang:typescript"],
  ["package.json", "tool:npm"],
  ["Cargo.toml", "lang:rust", "tool:cargo"],
  ["go.mod", "lang:go"],
  ["requirements.txt", "lang:python"],
  ["pyproject.toml", "lang:python"],
  ["composer.json", "lang:php"],
  ["Gemfile", "lang:ruby"],
  ["Package.swift", "lang:swift"],
  ["pom.xml", "tool:maven"],
  ["build.gradle", "tool:gradle"],
  ["build.gradle.kts", "tool:gradle", "lang:kotlin"],
  ["Dockerfile", "tool:docker"],
  ["compose.yaml", "tool:docker"],
  ["kustomization.yaml", "tool:kubernetes"],
  [".terraform.lock.hcl", "tool:terraform"],
] as const satisfies ReadonlyArray<readonly [string, ...Tag[]]>;

export async function projectTags(root: string): Promise<readonly Tag[]> {
  if (
    !NodePath.isAbsolute(root) ||
    root.startsWith("\\\\") ||
    root.startsWith("//") ||
    NodePath.parse(root).root === NodePath.resolve(root)
  ) {
    return [];
  }
  const found = new Set<Tag>();
  // Bound concurrent filesystem calls and never traverse a linked setup directory.
  const checks = new Map<string, ReturnType<typeof NodeFSP.lstat>>();
  const exists = (path: string) => {
    const prior = checks.get(path);
    if (prior) return prior;
    const check = NodeFSP.lstat(path, { bigint: false });
    checks.set(path, check);
    return check;
  };
  const directory = await exists(root).catch(() => null);
  if (!directory?.isDirectory()) return [];
  for (let i = 0; i < PROJECT_MARKERS.length; i += 6) {
    const matches = await Promise.all(
      PROJECT_MARKERS.slice(i, i + 6).map(async ([marker, ...tags]) => {
        let dir = root;
        const parts = marker.split("/");
        const name = parts.pop()!;
        for (const part of parts) {
          dir = NodePath.join(dir, part);
          if (!(await exists(dir).catch(() => null))?.isDirectory()) return [];
        }
        return (await exists(NodePath.join(dir, name)).catch(() => null))?.isFile() ? tags : [];
      }),
    );
    for (const tags of matches) for (const tag of tags) found.add(tag);
  }
  const rank = (tag: Tag) => (tag.startsWith("platform:") ? 0 : tag.startsWith("fw:") ? 1 : 2);
  return [...found]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MAX_TAGS)
    .sort();
}
