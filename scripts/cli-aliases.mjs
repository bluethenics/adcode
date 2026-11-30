/**
 * `@adcode/*` imports for the terminal app.
 *
 * The CLI runs its TypeScript straight through Node, which strips types but knows nothing of
 * tsconfig `paths`. Without this hook the terminal could only reach packages that import each
 * other by relative path - which left it unable to load the feature catalogue, memory, the
 * agent's tool runner and everything else the desktop app is built from.
 *
 * The table is read from tsconfig.json, the same list the type checker, Vitest and the desktop
 * build use, so a new package never needs adding here. Longest key first: `@adcode/ai/agents`
 * must win over `@adcode/ai`, the trap CLAUDE.md warns about for the other two alias lists.
 */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** tsconfig.json is JSON with comments; strip line comments outside strings, then parse. */
function readPaths() {
  try {
    const text = readFileSync(join(ROOT, "tsconfig.json"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const paths = JSON.parse(text)?.compilerOptions?.paths ?? {};
    return Object.entries(paths)
      .filter(([key, targets]) => key.startsWith("@adcode/") && Array.isArray(targets) && typeof targets[0] === "string")
      .map(([key, targets]) => [key, pathToFileURL(join(ROOT, targets[0])).href])
      .sort((a, b) => b[0].length - a[0].length);
  } catch {
    return [];
  }
}

const ALIASES = new Map(readPaths());

if (!globalThis.__adcodeCliAliases && ALIASES.size > 0) {
  globalThis.__adcodeCliAliases = true;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const target = specifier.startsWith("@adcode/") ? ALIASES.get(specifier) : undefined;
      return nextResolve(target ?? specifier, context);
    },
  });
}

export const aliasCount = ALIASES.size;
