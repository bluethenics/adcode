import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

/** Deviation D6: no npm workspaces on FAT32, so local packages resolve by alias. */
export const alias = {
  "@adcode/ads": resolve(import.meta.dirname, "../../packages/ads/src/index.ts"),
  "@adcode/memory": resolve(import.meta.dirname, "../../packages/memory/src/index.ts"),
  "@adcode/settings": resolve(import.meta.dirname, "../../packages/settings/src/index.ts"),
  // Above the bare alias, for the same reason `@adcode/git/conflicts` is: the renderer
  // wants the agent-name parser without dragging the provider SDKs into the bundle.
  "@adcode/ai/connections": resolve(import.meta.dirname, "../../packages/ai/src/connections.ts"),
  "@adcode/ai/agents": resolve(import.meta.dirname, "../../packages/ai/src/agents.ts"),
  "@adcode/ai/toolAccess": resolve(import.meta.dirname, "../../packages/ai/src/toolAccess.ts"),
  "@adcode/ai/taskAgents": resolve(import.meta.dirname, "../../packages/ai/src/taskAgents.ts"),
  "@adcode/ai/adapter": resolve(import.meta.dirname, "../../packages/ai/src/adapter.ts"),
  "@adcode/ai/continuation": resolve(import.meta.dirname, "../../packages/ai/src/continuation.ts"),
  "@adcode/ai/terminalTeam": resolve(import.meta.dirname, "../../packages/ai/src/terminalTeam.ts"),
  "@adcode/ai/completion": resolve(import.meta.dirname, "../../packages/ai/src/completion.ts"),
  "@adcode/ai/agentFlow": resolve(import.meta.dirname, "../../packages/ai/src/agentFlow.ts"),
  "@adcode/ai": resolve(import.meta.dirname, "../../packages/ai/src/index.ts"),
  "@adcode/diagnostics": resolve(import.meta.dirname, "../../packages/diagnostics/src/index.ts"),
  "@adcode/lsp": resolve(import.meta.dirname, "../../packages/lsp/src/index.ts"),
  // The renderer wants the conflict parser without dragging in the exec adapter, which
  // reaches for node:child_process and has no business in a sandboxed window. This entry
  // sits above the bare `@adcode/git` alias because the resolver takes the first key that
  // matches, and a prefix match on the shorter key would rewrite the path to nonsense.
  "@adcode/git/conflicts": resolve(import.meta.dirname, "../../packages/git/src/conflicts.ts"),
  "@adcode/git": resolve(import.meta.dirname, "../../packages/git/src/index.ts"),
  // Same reasoning as the git alias above: the renderer wants the fuzzy matcher without
  // the workspace walker, which imports node:fs and cannot run in a sandboxed window.
  "@adcode/search/fuzzy": resolve(import.meta.dirname, "../../packages/search/src/fuzzy.ts"),
  "@adcode/search/universal": resolve(import.meta.dirname, "../../packages/search/src/universal.ts"),
  "@adcode/search": resolve(import.meta.dirname, "../../packages/search/src/index.ts"),
  "@adcode/collab": resolve(import.meta.dirname, "../../packages/collab/src/index.ts"),
  "@adcode/release/downloadAssets": resolve(import.meta.dirname, "../../packages/release/src/downloadAssets.ts"),
  "@adcode/release/indexnow": resolve(import.meta.dirname, "../../packages/release/src/indexnow.ts"),
  "@adcode/release": resolve(import.meta.dirname, "../../packages/release/src/index.ts"),
  "@adcode/structure": resolve(import.meta.dirname, "../../packages/structure/src/index.ts"),
  "@adcode/spell": resolve(import.meta.dirname, "../../packages/spell/src/index.ts"),
  "@adcode/help/accountBan": resolve(import.meta.dirname, "../../packages/help/src/accountBan.ts"),
  "@adcode/help/accountDeletion": resolve(import.meta.dirname, "../../packages/help/src/accountDeletion.ts"),
  "@adcode/help": resolve(import.meta.dirname, "../../packages/help/src/index.ts"),
  "@adcode/format": resolve(import.meta.dirname, "../../packages/format/src/index.ts"),
  "@adcode/highlight": resolve(import.meta.dirname, "../../packages/highlight/src/index.ts"),
  "@adcode/debug": resolve(import.meta.dirname, "../../packages/debug/src/index.ts"),
  "@adcode/connect": resolve(import.meta.dirname, "../../packages/connect/src/index.ts"),
  "@adcode/community": resolve(import.meta.dirname, "../../packages/community/src/index.ts"),
  "@adcode/retention": resolve(import.meta.dirname, "../../packages/retention/src/index.ts"),
};

/**
 * The Google OAuth client secret, which cannot live in the source.
 *
 * Google's token endpoint requires it even with PKCE, so a build without it produces an
 * app whose Google button does not work. But GitHub's push protection rejects any commit
 * containing one, and a credential in a public repository is published whatever the
 * vendor's threat model says. So it is substituted here, at build time, from the
 * environment or from a gitignored `.env` beside this file - reaching the installer
 * without ever reaching git.
 *
 * Absent, account sign-in uses the hosted browser flow. Google MCP connections still
 * require native desktop credentials because they request additional service scopes.
 */
function googleClientSecret(): string {
  const fromEnv = process.env["ADCODE_GOOGLE_CLIENT_SECRET"];
  if (typeof fromEnv === "string" && fromEnv.length > 0) return fromEnv;

  try {
    const file = readFileSync(resolve(import.meta.dirname, ".env"), "utf8");
    const found = /^\s*ADCODE_GOOGLE_CLIENT_SECRET\s*=\s*(.+?)\s*$/m.exec(file);
    return found?.[1]?.replace(/^["']|["']$/g, "") ?? "";
  } catch {
    return "";
  }
}

// ws probes these native accelerators inside try/catch and has JavaScript fallbacks.
// Converting those probes into imports lets Vite's missing-peer stub throw before the
// catch can run. Leave the optional requires inside their original guarded blocks.
export const mainCommonjsOptions = { ignore: ["bufferutil", "utf-8-validate"] };

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias },
    define: {
      __ADCODE_GOOGLE_CLIENT_SECRET__: JSON.stringify(googleClientSecret()),
    },
    build: {
      commonjsOptions: mainCommonjsOptions,
      rollupOptions: {
        input: { index: resolve(import.meta.dirname, "src/main/index.ts") },
        // node-pty loads a `.node` binary by building a path at runtime. Bundled, that
        // path resolves relative to `out/main` and the native module is not found - the
        // build succeeds and the terminal fails on first use, which is exactly the class
        // of bug `npm run smoke` exists to catch. It stays external and is resolved from
        // node_modules like any other dependency.
        external: ["node-pty"],
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(import.meta.dirname, "src/preload/index.ts") },
        // A sandboxed preload is not an ES module - Electron loads it in a restricted
        // CommonJS scope, and an `import` statement there fails with "Cannot use import
        // statement outside a module", leaving the contextBridge unexposed. The `.cjs`
        // extension is required because this package is `"type": "module"`.
        output: { format: "cjs", entryFileNames: "[name].cjs" },
      },
    },
  },
  renderer: {
    root: resolve(import.meta.dirname, "src/renderer"),
    resolve: {
      alias: [
        // Monaco vendors its own DOMPurify copy, so updating its npm dependency alone
        // does not patch the editor. Resolve that import to our audited lockfile version.
        // Resolved the way Node would, so a worktree that shares the main checkout's node_modules builds too.
        { find: "./dompurify/dompurify.js", replacement: resolve(dirname(createRequire(import.meta.url).resolve("dompurify")), "purify.es.mjs") },
        ...Object.entries(alias).map(([find, replacement]) => ({ find, replacement })),
      ],
    },
    build: {
      rollupOptions: {
        input: { index: resolve(import.meta.dirname, "src/renderer/index.html") },
        output: {
          // Monaco is large and splits into language chunks. Keeping them as separate
          // files rather than one bundle is what keeps cold-start-to-editable inside
          // the §7 budget: only the languages actually opened get parsed.
          manualChunks: {
            monaco: ["monaco-editor"],
          },
        },
      },
      chunkSizeWarningLimit: 4000,
    },
    worker: {
      format: "es",
    },
  },
});
