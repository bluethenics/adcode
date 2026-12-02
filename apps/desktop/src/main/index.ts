/**
 * Window lifecycle and the security posture.
 *
 * Brief §1: "Electron security posture is non-negotiable: contextIsolation: true,
 * nodeIntegration: false, sandbox: true, a strict CSP, and all privileged operations
 * behind an explicit contextBridge API. The renderer opens untrusted content (repo
 * files, model output, ad creatives) and must be treated as hostile."
 *
 * Everything below follows from treating the renderer as an attacker who has already
 * won: it cannot require Node, cannot navigate anywhere, cannot open a window, cannot
 * be granted a permission, and can only reach the disk through handlers that confine
 * every path to the opened workspace.
 */
import "./profileBootstrap.ts";
// Install its ipcMain.handle wrapper before any module registers a handler.
import { describeDebugContext, registerDebugLogIpc } from "./debugLog.ts";
// Then run every IPC handler as the window that called it (one project per window group).
import "./windowScope.ts";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { homedir } from "node:os";
import { isSafeCliToken } from "@adcode/ai";
import { BrowserWindow, app, ipcMain, shell } from "electron";
import { registerAddonProtocol, registerAppProtocol, registerSchemePrivileges, RENDERER_ORIGIN } from "./protocol.ts";
import { installedAddon } from "./community.ts";
import { registerIpc } from "./ipc.ts";
import { disposeTeam } from "./team/teamIpc.ts";
import { closeAssistantControls } from "./assistantControls.ts";
import { configureToolBridge, stopToolBridge } from "./toolBridge.ts";
import { registerSupportIpc } from "./supportIpc.ts";
import { registerActivityIpc } from "./activity.ts";
import { registerOnboardingIpc } from "./onboarding.ts";
import { registerMilestoneIpc } from "./milestones.ts";
import { registerReferralIpc } from "./referrals.ts";
import { registerRatingIpc } from "./ratingAsk.ts";
import { registerPowerIpc } from "./powerAfterTasks.ts";
import { startPhoneLink } from "./phoneLink.ts";
import { registerPinPromptIpc } from "./pinPrompt.ts";
import { onUpdateStatus, registerUpdateIpc, startAutoUpdate } from "./autoUpdate.ts";
import { startNoticePolling } from "./notices.ts";
import { startReleasePolling } from "./releases.ts";
import { registerLicenceIpc } from "./licences.ts";
import { refreshMcpServer } from "./memory.ts";
import { registerAccountIpc } from "./accountIpc.ts";
import { registerAccountDeletionIpc } from "./accountDeletion.ts";
import { installApplicationMenu } from "./menu.ts";
import { loadKeybindings } from "./keybindings.ts";
import { disposeAllTerminals } from "./terminal.ts";
import { shutdownAllServers } from "./lsp.ts";
import { stopAllPreviews } from "./preview.ts";
import { closeAgentBrowserWithLastWindow, hardenAgentBrowser, isAgentBrowserContents } from "./agentBrowser.ts";
import { allowLiveBrowserWebview, hardenLiveBrowser, isLiveBrowserContents } from "./liveBrowser.ts";
import { aiStopToolProcesses, bridgeToolDefinitions, bridgeToolRunner, flushCliSessions, refreshModelLists, stopLiveClis } from "./ai.ts";
import { flushModelOutcomes } from "./modelOutcomes.ts";
import { flushAiUsage } from "./aiUsage.ts";
import { getAdRuntime } from "./adRuntime.ts";
import { currentSettings, loadSettings, onSettingsChanged } from "./settings.ts";
import { windowIconPath } from "./windowIcon.ts";
import { CHANNELS } from "../shared/api.ts";
import { launchCommandFromArguments, launchSessionFromArguments } from "./launchIntent.ts";
import type { SessionState } from "./sessionStore.ts";
import { assignWindowToGroup, currentGroup, currentWorkspace, groupOfWindow, groupShowing, MAIN_GROUP, noteFocusedGroup, openWorkspaceAt, releaseWindow, runInGroup } from "./workspace.ts";

/**
 * Whether to load from Vite's dev server.
 *
 * Keyed on the dev server actually being there, not on `app.isPackaged`: running a
 * production build unpackaged is a normal thing to do, and gating on packaging would
 * skip the `app://` registration and leave the window with nothing to load.
 */
const devUrl = process.env["ELECTRON_RENDERER_URL"];
const useDevServer = !app.isPackaged && devUrl !== undefined;

/** A single instance keeps one workspace lock and one set of pty children. */
const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) {
  // The existing instance receives the open request. Exit before whenReady can
  // initialize another Chromium session against its locked cache on Windows.
  app.exit(0);
}

let pendingOpenIntent: SessionState | null = null;
let appReadyForWindows = false;
const readyWindows = new Set<number>();
const pendingFileIntents = new Map<number, SessionState>();
/** A view to reveal in a window that was still loading when it was asked for. */
const pendingCommandIntents = new Map<number, string>();
/** A command `adcode features open` asked for before the first window existed. */
let pendingLaunchCommand: string | null = launchCommandFromArguments(process.argv);

/** Run a command the terminal app asked for in this project's main window, once it is ready. */
function runLaunchCommand(command: string): void {
  if (!appReadyForWindows) {
    pendingLaunchCommand = command;
    return;
  }
  const window = windowsOf(currentGroup()).vibe;
  if (window === undefined || window.isDestroyed()) return;
  if (readyWindows.has(window.webContents.id)) window.webContents.send(CHANNELS.menuCommand, command);
  else pendingCommandIntents.set(window.webContents.id, command);
}

async function handleSecondInstance(commandLine: string[], workingDirectory: string): Promise<void> {
  await openFromSecondInstance(commandLine, workingDirectory);
  const command = launchCommandFromArguments(commandLine);
  if (command !== null) runLaunchCommand(command);
}

async function openFromSecondInstance(commandLine: string[], workingDirectory: string): Promise<void> {
  const intent = await launchSessionFromArguments(commandLine, workingDirectory);
  if (!appReadyForWindows) {
    if (intent !== null) pendingOpenIntent = intent;
    return;
  }
  // A folder another window already shows: that window comes forward. A different folder while
  // this project is open: a window of its own only with "Open other projects in a new window" on;
  // otherwise (the default) this window switches to it.
  if (intent !== null && intent.root !== null) {
    const showing = groupShowing(intent.root);
    if (showing !== null) {
      runInGroup(showing, () => openWindow("vibe"));
      const shown = windowsOf(showing).vibe;
      if (shown !== undefined && !shown.isDestroyed() && readyWindows.has(shown.webContents.id)) shown.webContents.send(CHANNELS.sessionOpenIntent, intent);
      return;
    }
    if (currentWorkspace() !== null && currentSettings()["adcode.window.projectInNewWindow"] === true) {
      openProjectWindow(intent.root, intent);
      return;
    }
  }
  openWindow("vibe");
  const window = windowsOf(currentGroup()).vibe;
  if (intent === null) return;
  if (window === undefined || window.isDestroyed() || !readyWindows.has(window.webContents.id)) {
    pendingOpenIntent = intent;
    return;
  }
  window.webContents.send(CHANNELS.sessionOpenIntent, intent);
}

if (hasInstanceLock) {
  app.on("second-instance", (_event, commandLine, workingDirectory) => {
    void handleSecondInstance(commandLine, workingDirectory);
  });
}

/*
 * The dev binary is node_modules' stock electron.exe, whose built-in name is - surprise -
 * "Electron". Without this, that default leaks into the menu bar, taskbar grouping, and
 * every surface that asks the process for its identity until the packaged build replaces
 * the binary. One line, before anything reads the name.
 */
app.setName("ADCode");

/*
 * Who Windows thinks is running.
 *
 * `setName` covers Electron's own idea of the app; this covers the operating system's.
 * Without an explicit AppUserModelID, Windows falls back to the one baked into the
 * executable - which in development is Electron's - and every toast notification is
 * attributed to "Electron", the taskbar groups the window under Electron's identity, and
 * the jump list belongs to Electron rather than to ADCode. It must match `appId` in
 * electron-builder.yml or the installed app and the running app claim to be two different
 * programs.
 */
app.setAppUserModelId("com.adcode.ide");

/*
 * The process name, for the places that read it: `ps` on macOS and Linux, and Electron's
 * own task manager. Windows Task Manager reads the executable's name and version resource
 * instead, which packaging sets - see `executableName` and `extraMetadata.description` in
 * electron-builder.yml. Running unpackaged from `node_modules/electron` will always show
 * as Electron there, because that genuinely is the program that is running.
 */
process.title = "ADCode";

// Must run before app-ready: Electron only accepts scheme privileges at this point, and
// without them `app://` is neither a secure context nor able to start module workers.
registerSchemePrivileges();

function hardenWebContents(contents: Electron.WebContents): void {
  // The assistant's own browser shows the user's local app, not the workbench, and has rules
  // of its own: loopback addresses only, no popups - and never the user's real browser.
  if (isAgentBrowserContents(contents)) {
    hardenAgentBrowser(contents);
    return;
  }
  // The shared browser's tabs: live web pages with their own, narrower rules.
  if (isLiveBrowserContents(contents)) {
    hardenLiveBrowser(contents);
    return;
  }

  // The renderer never opens a window. Anything that tries goes to the system browser,
  // which is also §1's rule for ad clicks: "never a webview, never in-editor navigation."
  contents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    // One mail address, and only it: the banned screen's appeal (renderer/accountBan.ts).
    else if (url.startsWith("mailto:adcode.support@gmail.com?")) void shell.openExternal(url);
    return { action: "deny" };
  });

  // Navigation away from our own origin is always a bug or an attack.
  contents.on("will-navigate", (event, url) => {
    const allowed = useDevServer ? devUrl : RENDERER_ORIGIN;
    if (allowed === undefined || !url.startsWith(allowed)) event.preventDefault();
  });

  // One webview is allowed: the shared browser's, with its preferences overwritten here.
  contents.on("will-attach-webview", (event, webPreferences, params) => {
    if (!allowLiveBrowserWebview(webPreferences, params)) event.preventDefault();
  });

  // No camera, microphone, geolocation, notifications, or anything else. An editor
  // needs none of it, and the renderer is hostile by assumption.
  contents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  contents.session.setPermissionCheckHandler(() => false);
}

type WindowRole = "vibe" | "ide";

/** How long a blur waits to see whether another ADCode window took the focus. */
const WINDOW_SWITCH_GRACE_MS = 150;

/**
 * The windows of each project: a Vibe window and the IDE window opened from it share a group
 * and a folder (workspace.ts). The first group is MAIN_GROUP; Open Folder in New Window adds more.
 */
const groups = new Map<string, Partial<Record<WindowRole, BrowserWindow>>>();

function windowsOf(group: string): Partial<Record<WindowRole, BrowserWindow>> {
  let found = groups.get(group);
  if (found === undefined) groups.set(group, found = {});
  return found;
}

const allWindows = (): BrowserWindow[] => [...groups.values()].flatMap((pair) => Object.values(pair)).filter((window) => !window.isDestroyed());

function createWindow(role: WindowRole = "vibe", group: string = currentGroup()): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    icon: windowIconPath(app.getAppPath(), app.isPackaged),
    minWidth: 680,
    minHeight: 420,
    /*
     * The title the window carries from the instant it exists. Without it, Electron's
     * default - "Electron" - is what the taskbar and Alt-Tab show during the gap between
     * process spawn and the renderer's <title> landing, which is exactly the moment a new
     * user is looking hardest.
     */
    title: role === "vibe" ? "ADCode" : "ADCode IDE",
    // Painting the frame before the renderer is ready is what produces the white flash
    // every Electron app is recognised by. §7 budgets first paint under 1s; showing
    // late but correct beats showing early and blank.
    show: false,
    backgroundColor: "#1c1c1e",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "hidden",
    titleBarOverlay: process.platform === "win32" ? { color: "#00000000", symbolColor: "#ffffff", height: 36 } : false,
    /*
     * macOS draws its three window buttons over the window's top-left corner, which in the Vibe
     * window's frame is the icon rail. Placed here so they sit over the rail's own top padding
     * instead of the mark below it, which is why the frame reserves that room
     * (`webFrame.css`, `[data-platform="darwin"]`). The Code window keeps the system's inset.
     */
    ...(process.platform === "darwin" && role === "vibe" ? { trafficLightPosition: { x: 16, y: 12 } } : {}),
    // §3: translucent chrome, backed by the platform's own material.
    ...(process.platform === "darwin" ? { vibrancy: "sidebar" as const } : {}),
    ...(process.platform === "win32" ? { backgroundMaterial: "mica" as const } : {}),
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Only the shared browser's webview ever attaches; `will-attach-webview` refuses the rest.
      webviewTag: true,
      spellcheck: false,
      // Active assistant streams keep arriving while another app has focus.
      // Keep rendering timers live so returning does not drain a stalled queue.
      backgroundThrottling: false,
    },
  });
  windowsOf(group)[role] = window;
  const contentsId = window.webContents.id;
  assignWindowToGroup(contentsId, group);
  window.webContents.on("did-start-loading", () => readyWindows.delete(contentsId));
  window.on("closed", () => {
    const pair = groups.get(group);
    if (pair !== undefined && pair[role] === window) delete pair[role];
    if (pair !== undefined && Object.keys(pair).length === 0 && group !== MAIN_GROUP) groups.delete(group);
    releaseWindow(contentsId);
    readyWindows.delete(contentsId);
    pendingFileIntents.delete(contentsId);
    pendingCommandIntents.delete(contentsId);
  });

  hardenWebContents(window.webContents);

  window.once("ready-to-show", () => window.show());

  window.on("focus", () => {
    // Code no window called (the tool bridge, Phone link) works for the project last in front.
    noteFocusedGroup(group);
    window.webContents.send("window:focus", true);
    getAdRuntime().setWindowFocused(true);
  });

  window.on("blur", () => {
    window.webContents.send("window:focus", false);
    // The ad client's focus is the app's, not this window's. Moving from the Vibe window
    // to the IDE window blurs one before it focuses the other, and reporting that gap broke
    // the "focused for the full duration" run of a card still on screen - a view the person
    // saw that never reached the advertiser. Checked after the switch has had time to land.
    setTimeout(() => {
      if (BrowserWindow.getFocusedWindow() === null) getAdRuntime().setWindowFocused(false);
    }, WINDOW_SWITCH_GRACE_MS);
  });

  // §8.3: full-screen suppresses at render time - a second layer beneath the scheduler,
  // so a bug there still cannot put an ad over a demo.
  window.on("enter-full-screen", () => getAdRuntime().setSuppressed(true));
  window.on("leave-full-screen", () => getAdRuntime().setSuppressed(false));

  if (useDevServer && devUrl !== undefined) {
    void window.loadURL(role === "ide" ? `${devUrl}#/ide` : devUrl);
  } else {
    void window.loadURL(`${RENDERER_ORIGIN}/index.html${role === "ide" ? "#/ide" : ""}`);
  }

  return window;
}

/**
 * Another project beside the open one: a new window group with the folder already open in it,
 * or an empty window that offers the recent folders. A folder some window already shows is
 * brought forward instead of opened twice.
 */
function openProjectWindow(root: string | null, intent?: SessionState): boolean {
  if (root !== null) {
    const showing = groupShowing(root);
    if (showing !== null) {
      runInGroup(showing, () => openWindow("vibe"));
      return true;
    }
  }
  const group = `w-${randomUUID()}`;
  if (root !== null) runInGroup(group, () => openWorkspaceAt(root));
  const window = createWindow("vibe", group);
  window.once("ready-to-show", () => window.focus());
  if (intent !== undefined) pendingFileIntents.set(window.webContents.id, intent);
  return true;
}

/**
 * Open or focus a window, optionally with a file to show and a command to run in it.
 *
 * `command` is already vetted by the caller (see `IDE_VIEW_COMMANDS`). It waits for the
 * renderer's ready signal like a file does: sent any earlier, a new IDE window would drop
 * it before its command registry exists.
 */
function openWindow(role: WindowRole, file?: string, command?: string): void {
  // The caller's own project: an IDE window opened from a second project's Vibe window is
  // that project's, not the first one's.
  const group = currentGroup();
  let window = windowsOf(group)[role];
  const created = window === undefined || window.isDestroyed();
  if (created) window = createWindow(role, group);
  if (window === undefined) return;
  if (window.isMinimized()) window.restore();
  if (created) window.once("ready-to-show", () => window?.focus());
  else { window.show(); window.focus(); }
  if (role !== "ide") return;
  const ready = readyWindows.has(window.webContents.id);
  const root = currentWorkspace()?.root;
  if (file !== undefined && root !== undefined) {
    const intent: SessionState = { root, openFiles: [file], activeFile: file };
    if (ready) window.webContents.send(CHANNELS.sessionOpenIntent, intent);
    else pendingFileIntents.set(window.webContents.id, intent);
  }
  if (command !== undefined) {
    if (ready) window.webContents.send(CHANNELS.menuCommand, command);
    else pendingCommandIntents.set(window.webContents.id, command);
  }
}

void app.whenReady().then(() => {
  registerAppProtocol(useDevServer);
  registerAddonProtocol(installedAddon);
  registerIpc(openWindow, openProjectWindow);
  ipcMain.on(CHANNELS.windowRendererReady, (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window === null || window.isDestroyed()) return;
    readyWindows.add(event.sender.id);
    if (groupOfWindow(event.sender.id) === MAIN_GROUP && windowsOf(MAIN_GROUP).vibe === window && pendingOpenIntent !== null) {
      event.sender.send(CHANNELS.sessionOpenIntent, pendingOpenIntent);
      pendingOpenIntent = null;
    }
    const fileIntent = pendingFileIntents.get(event.sender.id);
    if (fileIntent !== undefined) {
      pendingFileIntents.delete(event.sender.id);
      if (currentWorkspace()?.root === fileIntent.root) event.sender.send(CHANNELS.sessionOpenIntent, fileIntent);
    }
    const commandIntent = pendingCommandIntents.get(event.sender.id);
    if (commandIntent !== undefined) {
      pendingCommandIntents.delete(event.sender.id);
      event.sender.send(CHANNELS.menuCommand, commandIntent);
    }
  });
  registerSupportIpc();
  registerDebugLogIpc();
  describeDebugContext({ projectRoot: () => currentWorkspace()?.root ?? null });
  registerActivityIpc();
  registerOnboardingIpc();
  registerMilestoneIpc();
  registerReferralIpc();
  registerRatingIpc();
  registerPowerIpc();
  startPhoneLink();
  registerPinPromptIpc();
  registerUpdateIpc(() => allWindows().map(window => window.webContents));
  registerAccountIpc();
  registerAccountDeletionIpc();

  // Broadcast status to whatever window is open. Not awaited, and failures inside are
  // swallowed by the module: an update check must never delay first paint.
  onUpdateStatus((status) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send(CHANNELS.updateChanged, status);
    }
  });

  void startAutoUpdate(() => currentSettings()["adcode.updates.auto"] !== false);
  startNoticePolling();
  startReleasePolling();
  registerLicenceIpc();
  // Agents connected under the last version run the copy in ~/.adcode/mcp, not this build's
  // resources; bring it up to date. Not awaited, and it swallows its own failures.
  void refreshMcpServer();
  // The live model list and the admin panel's word on it. `refreshCatalogue` existed and was
  // never called, so every launch showed the bundled list; neither is waited on.
  void refreshModelLists();

  /*
   * The shortcuts, then the menu.
   *
   * Awaited together, and this one *is* worth waiting for: the menu is where Electron
   * learns about accelerators, and building it before the overrides have been read from
   * disk would register the factory shortcuts and leave a user who has remapped Ctrl+S
   * pressing a key that does the wrong thing until something else happened to rebuild the
   * menu. It is one small file read, before a window exists.
   */
  void loadKeybindings()
    .catch(() => undefined)
    .then(() => installApplicationMenu());

  appReadyForWindows = true;
  const firstWindow = createWindow("vibe", MAIN_GROUP);
  if (pendingLaunchCommand !== null) {
    pendingCommandIntents.set(firstWindow.webContents.id, pendingLaunchCommand);
    pendingLaunchCommand = null;
  }

  // Settings first, so the ad service's very first tick reads the user's real choices
  // rather than defaults. Still not awaited by window creation: §9 requires the ad
  // module never be on the critical path to first paint.
  void loadSettings()
    .then(() => getAdRuntime().start())
    .catch(() => undefined);

  // Other agents' way into ADCode's tools, once the setting that governs it has been read.
  // Off the critical path like the ads: a port that will not open must not delay the window.
  void loadSettings()
    .then(() => configureToolBridge({
      directory: app.getPath("userData"),
      enabled: () => currentSettings()["adcode.ai.toolBridge"] !== false,
      onSettingsChanged: (listener) => onSettingsChanged(() => listener()),
      // The app's tools plus preview, page viewer, audit, skills and connectors (ai.ts).
      tools: bridgeToolDefinitions,
      runner: bridgeToolRunner,
      claudeDirectories: [app.getPath("userData"), join(homedir(), ".adcode")],
      isCliSafe: isSafeCliToken,
    }))
    .catch(() => undefined);

  app.on("activate", () => {
    openWindow("vibe");
  });
});

app.on("web-contents-created", (_event, contents) => hardenWebContents(contents));
closeAgentBrowserWithLastWindow(app);

app.on("window-all-closed", () => {
  disposeAllTerminals();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  void flushModelOutcomes();
  void flushAiUsage();
  void closeAssistantControls();
  void stopToolBridge();
  stopLiveClis();
  flushCliSessions();
  disposeAllTerminals();

  // Language servers and a project's dev server are both children that outlive us if
  // nobody says otherwise: an orphaned rust-analyzer keeps a core busy indexing a
  // workspace nobody has open, and an orphaned dev server keeps its port until reboot.
  void shutdownAllServers();
  // Every project's preview, not only the one in focus.
  void stopAllPreviews();
  // Dev servers and watchers the assistant started in the background, and its browser.
  aiStopToolProcesses();
  // Team doorbells and a status save that was still waiting.
  disposeTeam();
});
