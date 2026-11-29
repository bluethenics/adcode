// Bundles bench.ts for plain Node, as the 14 November harness did: local packages by alias,
// Electron and native modules stubbed (the benchmark never opens a window or a terminal).
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const { build } = createRequire(resolve(root, "package.json"))("esbuild");
const alias = {};
for (const p of ["ai", "ads", "collab", "community", "connect", "debug", "diagnostics", "format", "git", "help", "highlight", "lsp", "memory", "release", "retention", "search", "settings", "spell", "structure"]) alias[`@adcode/${p}`] = `${root}/packages/${p}/src/index.ts`;
const STUB = "const p = new Proxy(function(){}, { get: () => p, apply: () => p, construct: () => p }); export default p; export const app = p, BrowserWindow = p, ipcMain = p, shell = p, dialog = p, nativeTheme = p, safeStorage = p, net = p, session = p, webContents = p, Menu = p, clipboard = p, screen = p, powerMonitor = p, protocol = p, crashReporter = p, utilityProcess = p, MessageChannelMain = p, Notification = p, Tray = p, nativeImage = p, globalShortcut = p, autoUpdater = p, systemPreferences = p, powerSaveBlocker = p, contentTracing = p, desktopCapturer = p, inAppPurchase = p, pushNotifications = p, TouchBar = p, BrowserView = p, WebContentsView = p, BaseWindow = p, View = p, ImageView = p, ShareMenu = p, WebSocket = p, WebSocketServer = p;";
await build({
  entryPoints: [resolve(here, "bench.ts")], bundle: true, platform: "node", format: "esm", outfile: resolve(here, "out/bench.mjs"),
  logLevel: "error",
  define: { "import.meta.glob": "__glob" },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url); const __glob = () => ({});" },
  plugins: [{ name: "stub", setup(b) {
    b.onResolve({ filter: /^@adcode\/[a-z]+\/.+/ }, (a) => { const [, pkg, sub] = /^@adcode\/([a-z]+)\/(.+)$/.exec(a.path); return { path: `${root}/packages/${pkg}/src/${sub}.ts` }; });
    b.onResolve({ filter: /^@adcode\/[a-z]+$/ }, (a) => ({ path: alias[a.path] }));
    b.onResolve({ filter: /^(electron|ws|node-pty|keytar|@vscode\/.*|chokidar)$/ }, (a) => ({ path: a.path, namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: STUB }));
  } }],
});
console.log("built out/bench.mjs");
