import { createAgentBrowserPane } from "./preview/agentBrowserPane.ts";
import { openAccountDeletion } from "./dialogs/accountDeletionDialog.ts";
import { liveBrowserSupported } from "./preview/liveBrowserPane.ts";
import { openMoveIn } from "./onboarding/moveIn.ts";
import { createWelcomeTour } from "./onboarding/welcomeTour.ts";
import { installTooltips } from "./workbench/tooltip.ts";
/**
 * Workbench bootstrap: layout, file tree, tabs, editor, terminal, status bar.
 *
 * Everything except the text-editing surface itself is ours (brief §2).
 */
import "./styles/tokens.css";
import { createAccountGate } from "./onboarding/accountGate.ts";
import { mountAccountBan } from "./accountBan.ts";
import { showFirstOnboarding } from "./onboarding/welcomeJourney.ts";
import { calmRemaining, holdUntilCalm, inCalmStart, markFirstWelcome } from "./onboarding/calmStart.ts";
// The web look's type and tokens, shared by the web version and the desktop Vibe window
// (surface.ts). Before everything else so a window wearing the frame has its fonts at once.
import "./styles/webTheme.css";
import "./styles/workbench.css";
import "./styles/notifications.css";
import "./styles/settings.css";
import "./styles/ai.css";
import "./styles/panels.css";
import "./styles/structure.css";
import "./styles/popupShell.css";
import "./styles/popups.css";
import "./styles/invite.css";
import "./styles/menubar.css";
import "./styles/dialogs.css";
import "./styles/help.css";
import "./styles/features.css";
import "./styles/releases.css";
import "./styles/editor.css";
import "./styles/editorWorkspace.css";
import "./styles/navigation.css";
// Shared visual recipes follow feature layout rules; behavior stays in each component.
import "./styles/design-system.css";
import "./styles/connect.css";
import "./styles/interface.css";
import "./styles/agentWorkbench.css";
import "./styles/workspaceModes.css";
import "./styles/vibeWorkspace.css";
import "./styles/chatPreview.css";
import "./styles/professionalShell.css";
import "./styles/vibeSidebar.css";
import "./styles/team.css";
import "./styles/workArea.css";
import "./styles/flow.css";
import "./styles/agentsHub.css";
import "./styles/selectMenu.css";
import "./styles/licences.css";
import "./styles/floatingPanel.css";
import "./styles/agents.css";
import "./styles/tools.css";
import "./styles/community.css";
import "./styles/liveAgents.css";
// The chat's single spacing system: one column, one rhythm, three control heights.
import "./styles/conversation.css";
// Stop controls, who is replying, reply styles, text size, menus, usage and Customise chat.
import "./styles/chatControls.css";
import "./styles/composer.css";
import "./styles/modelPicker.css";
// Last: its reduced-motion-guarded rules refine the entrances the sheets above declare.
import "./styles/motion.css";
import "./styles/workspacePolish.css";
import "./styles/browser.css";
import "./styles/annotate.css";
import "./styles/chatRich.css";
import "./styles/moveIn.css";
import "./styles/liveDock.css";
import "./styles/chatUsage.css";
import "./styles/usageCharts.css";
import "./styles/welcomeTour.css";
import "./styles/mascots.css";
import "./styles/adcodeMascot.css";
import "./styles/powerPhone.css";
import "./styles/parallelAgents.css";
import "./styles/dotDetails.css";
import "./styles/transitions.css";
/*
 * The frame itself, and it has to be last.
 *
 * A frame rule and a desktop rule can land on the same specificity (`.web-rail-footer > *`
 * against `.project-toolbar-action`), and the frame is the one that has to win - so it comes
 * after every sheet it is allowed to overrule. `boot.ts` loads the same file in the same
 * position on the web.
 */
import "./styles/webFrame.css";
import { createFrameTask } from "./frameTask.ts";
import {
  CODE_FONT_CUSTOM_SETTING,
  CODE_FONT_SETTING,
  codeFontStack,
  DEFAULT_CODE_FONT,
  DEFAULT_UI_FONT,
  fontOverride,
  MOTION_SETTING,
  reduceMotion,
  stepTextSize,
  stepZoom,
  terminalFontSize,
  TEXT_SIZE_SETTING,
  textScale,
  textSizeLabel,
  UI_FONT_CUSTOM_SETTING,
  UI_FONT_SETTING,
  ZOOM_SETTING,
  zoomFactor,
  zoomLabel,
} from "./appearanceModel.ts";
import { openUsageDialog } from "./ai/usageDialog.ts";
import { chatSessions } from "./ai/sessionList.ts";
import { checkClipboardForHiddenText } from "./ai/hiddenTextCheck.ts";
import { openChatAppearanceDialog } from "./ai/chatAppearanceDialog.ts";
import "./ai/automationHost.ts";
import { createSourceControlPanel } from "./panels/sourceControl.ts";
import { createBreadcrumbs } from "./editor/breadcrumbs.ts";
import { createSymbolSearch } from "./panels/symbolSearch.ts";
import { findWorkspaceSymbols } from "./panels/workspaceSymbols.ts";
import { createDebugView } from "./debug/debugView.ts";
import { createStyleHints } from "./panels/styleHints.ts";
import { createCommandRegistry } from "./workbench/commands.ts";
import { createMenuBar } from "./workbench/menuBar.ts";
import { createAppMenu } from "./workbench/appMenu.ts";
import { sameWorkspacePath, shortenPath } from "./workbench/pathLabel.ts";
import { createAltMenuActivation } from "./workbench/altMenuActivation.ts";
import { createCommandCentre } from "./workbench/commandCentre.ts";
import { createUniversalSearch } from "./workbench/universalSearch.ts";
import {
  commandUniversalItems,
  featureUniversalItems,
  fileUniversalItems,
  recentUniversalItems,
  symbolUniversalItems,
  type UniversalDesktopAction,
} from "./workbench/universalSearchModel.ts";
import { createPalette } from "./workbench/palette.ts";
import { fileIcon, folderIcon } from "./workbench/fileIcons.ts";
import { createWelcomeView } from "./workbench/welcomeView.ts";
import { createSplitter } from "./workbench/splitter.ts";
import {
  DEFAULT_PANEL_HEIGHT,
  DEFAULT_SIDEBAR_WIDTH,
  clampPanelHeight,
  clampSidebarWidth,
} from "./workbench/layoutSizes.ts";
import {
  initialWorkbenchLayout,
  reduceWorkbenchLayout,
  type SidebarViewId,
} from "./workbench/workbenchLayout.ts";
import { animateLayoutFlip, type LayoutInput } from "./workbench/motion.ts";
import { markLowEndDevice } from "./motion.ts";
import {
  initialPopupLayer,
  reducePopupLayer,
  type PopupId,
} from "./workbench/popupLayer.ts";
import { createPopupShell, handleOutsidePopupEscape, type PopupShell } from "./workbench/popupShell.ts";
import { createQuickOpen, createSearchPanel } from "./panels/searchPanel.ts";
import { createProblemsPanel } from "./panels/problemsPanel.ts";
import { createBottomPanel, type PanelTabId } from "./panels/bottomPanel.ts";
import { createPortsPanel } from "./panels/portsPanel.ts";
import { createOutputPanel } from "./panels/outputPanel.ts";
import { createDebugConsole } from "./debug/debugConsole.ts";
import { createStructurePanel } from "./panels/structurePanel.ts";
import { createProjectMap } from "./panels/projectMap.ts";
import { createStructurePopup } from "./panels/structurePopup.ts";
import { createEarningsPopover } from "./panels/earningsPopover.ts";
import { WITHDRAW_URL } from "../shared/creditConversion.ts";
import { createInvitePanel } from "./invite/invitePanel.ts";
import { createCollabPanel } from "./collab/collabPanel.ts";
import { createProjectsPanel } from "./collab/projectsPanel.ts";
import { createSharedWorkspacePanel } from "./collab/sharedWorkspacePanel.ts";
import { createWorkAreaSwitch, readWorkArea, storeWorkArea, type WorkArea } from "./collab/workArea.ts";
import "./styles/projects.css";
import "./styles/accountJourney.css";
import { createCollabSession } from "./collab/collabSession.ts";
import { createPreviewPane } from "./preview/previewPane.ts";
import { annotateCurrentPage, setAnnotationSink, type AnnotationMessage } from "./preview/annotate.ts";
import { elementAttachment } from "./preview/elementInspector.ts";
import { createRunButton } from "./run/runButton.ts";
import { createDiagnosticsHost } from "./diagnostics/diagnosticsHost.ts";
import { createLanguageBridge } from "./diagnostics/languageBridge.ts";
import { badgeFor, countBySeverity, summarise } from "@adcode/diagnostics";
import type { Diagnostic } from "@adcode/diagnostics";
import { misspellingsIn } from "@adcode/spell";
import { getSetting } from "@adcode/settings";
import { CHECKS, messageFor, type CheckSpec } from "./checks/checkReport.ts";
import { createChatWidget } from "./ai/chatWidget.ts";
import { CHECK_APP_PROMPT } from "./ai/composerMenu.ts";
import { createPluginsPage, type PluginsTab } from "./community/pluginsPage.ts";
import { createArtifactsPage, type ArtifactsTab } from "./community/artifactsPage.ts";
import { openShareChooser } from "./community/shareChooser.ts";
import { createAddonHost } from "./community/addonHost.ts";
import { aiPlanName, creditWindowSummary } from "../shared/tagflow.ts";
import type { AddonData, AddonDataView, AddonSlot } from "@adcode/community";
import { actionPrompt, activeTheme, pluginCommands, pluginSlashCommands, remixableFeatures } from "./community/communityModel.ts";
import { SLASH_COMMANDS, setPluginSlashCommands } from "../shared/slashCommands.ts";
import type { InstalledPluginView } from "../shared/community.ts";
import { createAssistantDock } from "./workbench/assistantDock.ts";
import { createFloatingPanel, resetAllFloatingPanels } from "./workbench/floatingPanel.ts";
import { createAgentsPage } from "./agents/agentsPage.ts";
import { createFlowCanvas } from "./agents/flowCanvas.ts";
import { createAgentsHub, type AgentsHubTab } from "./agents/agentsHub.ts";
import { createToolsPage, type ToolsTab } from "./tools/toolsPage.ts";
import { createProjectContext } from "./workbench/projectContext.ts";
import { createConnectView } from "./ai/connectView.ts";
import { ICON, createIcon, iconButton } from "./workbench/icons.ts";
import { createSettingsView, settingsFileMessage } from "./settings/settingsView.ts";
import { autoSaveDelayMs } from "./editor/editorOptions.ts";
import {
  colorizeFile,
  languageForFilename,
} from "./editor/editorHost.ts";
import { createEditorWorkspace } from "./editor/editorWorkspace.ts";
import { createImagePreview, isImagePath } from "./editor/imagePreview.ts";
import { startActivityTracker } from "./activity/activityTracker.ts";
import { resolveTheme } from "./theme.ts";
import {
  createTerminalPanel,
  type TerminalPanel,
} from "./terminal/terminalPanel.ts";
import { createNotificationCentre } from "./notifications/notifications.ts";
import { createUpdatePrompt } from "./updates/updatePrompt.ts";
import { buildAdSignals } from "./ads/adSignals.ts";
import { createReleaseNotice } from "./releases/releaseNotice.ts";
import { createWhatsNewSheet } from "./releases/whatsNewSheet.ts";
import { createLicencesSheet } from "./help/licencesSheet.ts";
import { createResultDialog } from "./dialogs/resultDialog.ts";
import { createConfirmDialog } from "./dialogs/confirmDialog.ts";
import { createPromptDialog } from "./dialogs/promptDialog.ts";
import { knownAgents } from "@adcode/ai/agents";
import { MAX_TERMINAL_TEAM_AGENTS, buildTerminalTeamPlan } from "@adcode/ai/terminalTeam";
import { createReportDialog } from "./dialogs/reportDialog.ts";
import { createMissingRuntimeDialog } from "./dialogs/missingRuntimeDialog.ts";
import { createShortcutsDialog } from "./dialogs/shortcutsDialog.ts";
import { askGitIdentity } from "./dialogs/gitIdentityDialog.ts";
import { createHelpGuide } from "./help/helpGuide.ts";
import { createFeatureLibrary } from "./features/featureLibrary.ts";
import { featureFor, featureRecords, type FeatureAction } from "@adcode/help";
import { formatAccelerator } from "../shared/menuModel.ts";
import { commandWordOf } from "../shared/runtimes.ts";
import {
  applyOverrides,
  matchesChord,
  parseChord,
  resolveBindings,
} from "../shared/keybindings.ts";
import type { BindingOverrides } from "../shared/keybindings.ts";
import { webShortcutOverrides } from "../shared/webShortcuts.ts";
import { isWebSurface, openWebAccount, OPEN_CREDIT_CONVERSION_EVENT, OPEN_FROM_GITHUB_EVENT, usesWebFrame } from "./surface.ts";
import { scaffoldFor, todoMarksIn } from "@adcode/structure";
import { createAccountMenu } from "./workbench/accountMenu.ts";
import { createOnboardingSheet } from "./onboarding/onboardingSheet.ts";
import { takeGateIdea } from "./onboarding/starterIdeas.ts";
import { firstBuildPrompt } from "../shared/firstBuild.ts";
import { inviteLink } from "../shared/invite.ts";
import { createPinPromptCard } from "./onboarding/pinPromptCard.ts";
import { createAdPartnerNotice } from "./ads/adPartnerNotice.ts";
import { createUsageSignalsNotice, USAGE_SIGNALS_NOTICE_KEY } from "./privacy/usageSignalsNotice.ts";
import {
  createContextMenu,
  attachContextMenuDismissal,
  type ContextMenuNode,
} from "./workbench/contextMenu.ts";
import { createInlineEditor } from "./workbench/inlineEdit.ts";
import { reconcileTreeChildren } from "./workbench/treeRefresh.ts";
import { BUY_TOKENS_URL } from "../shared/tagflow.ts";
import { createPowerCountdown, openPowerDialog, powerChipText } from "./power/powerUi.ts";
import { openPhoneLinkDialog, phoneChipText } from "./phone/phoneLinkDialog.ts";
import { ChevronRight, CircleArrowDown } from "lucide";
import type {
  AdcodeApi,
  DirEntry,
  GitOutcome,
  GitStatusView,
  OpenedWorkspace,
  SessionStateView,
  TerminalProfile,
  ThemeChoice,
  UpdateStatus,
} from "../shared/api.ts";

declare global {
  interface Window {
    readonly adcode: AdcodeApi;
  }
}

const el = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing element: ${id}`);
  return found as T;
};

const basename = (p: string): string => p.split(/[\\/]/).pop() ?? p;

/* ── State ────────────────────────────────────────────────────────────── */

interface OpenTab {
  readonly path: string;
  readonly name: string;
  dirty: boolean;
  /** Images preview rather than edit: no Monaco model, nothing to save. */
  readonly kind: "text" | "image";
}

const tabs: OpenTab[] = [];
let activePath: string | null = null;
/** Image bytes by path, so switching tabs does not re-read the file. Cleared on close. */
const imageCache = new Map<string, { dataUrl: string; mediaType: string; sizeBytes: number }>();
let workspaceRoot: string | null = null;
let terminal: TerminalPanel | null = null;
let theme: ThemeChoice = "dark";
let assistantDock: ReturnType<typeof createAssistantDock> | undefined;
let projectContext: ReturnType<typeof createProjectContext> | undefined;

/*
 * Everything the editor needs from the shell.
 *
 * All of these are callbacks rather than values because the editor is created before the
 * workspace is opened, before `relativePath` is declared further down this file, and before
 * any of what they read exists. A closure defers all three problems to the moment somebody
 * actually asks.
 */
const editorHost = createEditorWorkspace(el("editor-host"), {
  askAssistant: prompt => chat.draft(prompt),
  addToChat: (context) => {
    const path = relativePath(context.path) ?? context.path.split(/[\\/]/).pop() ?? context.path;
    const whole = context.startLine === 1 && context.endLine >= (editorHost.text(context.path)?.split("\n").length ?? Infinity);
    chat.addContext(whole ? path : `${path}:${context.startLine}-${context.endLine}`, context.text);
  },
  inlineEdit: (input) => window.adcode.ai.inlineEdit(input),
  cancelInlineEdit: () => window.adcode.ai.cancelInlineEdit(),
  activeFile: () => activePath,
  workspaceRoot: () => workspaceRoot,
  list: (directory) => window.adcode.workspace.list(directory),

  readFile: async (path) =>
    (await window.adcode.files.read(path))?.text ?? null,
  displayPath: (path) => relativePath(path) ?? path,
  languageFor: (path) => languageForFilename(path.split(/[\/]/).pop() ?? path),

  openAt: (path, line, column) => {
    void openFile(path).then(() => editorHost.revealPosition(line, column));
  },

  // Regex, because every pattern reaching here is built by `@adcode/structure` and is one.
  search: (pattern, include) =>
    window.adcode.search.run({ pattern, isRegex: true, include }),

  absolute: (relative) =>
    workspaceRoot === null
      ? relative
      : `${workspaceRoot.replace(/[\/]+$/, "")}/${relative}`,
}, (path) => activateTab(path));

/*
 * Image preview overlay, sibling to the Monaco host inside #editor-area.
 *
 * Monaco edits text; images preview here instead. Shown when the active tab is an
 * image, hidden otherwise - the tab strip, placeholder rules, and session memory all
 * stay the same, only the surface swaps.
 */
const imagePreview = createImagePreview();
el("editor-area").append(imagePreview.element);

/*
 * The editing counters.
 *
 * Started right after the editor exists, because a session that is not counted from its
 * first keystroke is a session whose numbers are quietly short. It only ever counts -
 * see `activity/activityTracker.ts` for what is deliberately not counted, and
 * `shared/activity.ts` for why nothing it sends can carry a filename or a line of code.
 */
startActivityTracker(editorHost, (deltas) =>
  window.adcode.activity.report(deltas),
);

/* ── Settings ─────────────────────────────────────────────────────────── */

let settingsValues: Record<string, boolean | string> = {};

/** Everything a settings change has to reach. */
function applySettings(values: Record<string, boolean | string>): void {
  settingsValues = values;

  /*
   * The theme goes first, and that ordering is load-bearing.
   *
   * It used to be the last statement in this function, after a dozen calls into panels
   * that may or may not still be mounted. Any one of them throwing skipped the theme
   * silently - the setting was written to disk, the sheet showed the new choice as
   * selected, and the window never repainted. That is the worst shape a bug can take:
   * the state is correct everywhere except on screen, so it looks like the theme is
   * broken rather than the function that applies it.
   *
   * Repainting is also the cheapest thing here and the only one the user is watching for,
   * so it has no business queueing behind a git overlay refresh.
   */
  syncTheme();

  // §3: "Density is a setting, not a decision."
  const density = values["adcode.appearance.density"];
  document.documentElement.dataset["density"] =
    density === "compact" ? "compact" : "comfortable";
  applyAppearance(values);

  /*
   * Reporting is switched before the editor is told anything.
   *
   * The lens reads Monaco's markers directly rather than going through the diagnostics
   * host, so "surface lint diagnostics: off" has to reach both or the panel goes quiet
   * while annotations stay on the lines.
   */
  diagnosticsHost.setEnabled(
    values["adcode.formatting.lintDiagnostics"] !== false,
  );

  breadcrumbs.setEnabled(values["adcode.navigation.breadcrumbs"] !== false);
  terminal?.setAgentDetection(
    values["adcode.ai.terminalAgentDetection"] !== false,
  );
  terminal?.setAutoContinue(
    values["adcode.ai.autoContinue"] === true,
    Number(values["adcode.ai.autoContinueRetries"] ?? 3),
  );
  terminal?.setScheduling(values["adcode.ai.scheduledMessages"] !== false);

  // The lines are drawn by every tree, so the switch is one attribute on the root rather
  // than a call into three panels.
  document.documentElement.dataset["treeLines"] =
    values["adcode.structure.projectTreeLines"] === false ? "off" : "on";

  structurePanel.setStyleDirections({
    elementToRules: values["adcode.structure.elementToRules"] !== false,
    selectorToElements: values["adcode.structure.selectorToElements"] !== false,
  });

  styleHints.setUnusedEnabled(
    values["adcode.structure.unusedSelectors"] === true,
  );
  styleHints.setMissingEnabled(
    values["adcode.structure.missingClasses"] !== false,
  );
  refreshStyleHints();
  symbolSearch.setEnabled(values["adcode.navigation.symbolSearch"] !== false);
  structurePopup.setOutlineEnabled(
    values["adcode.navigation.outline"] !== false,
  );
  refreshBreadcrumbs();
  refreshStyleHints();

  editorHost.applySettings({
    ...values,
    "adcode.editing.inlineErrorLens":
      values["adcode.editing.inlineErrorLens"] === true &&
      values["adcode.formatting.lintDiagnostics"] !== false,
  });
  // The panel caches nothing, but it only redraws on a marker change - so switching the
  // rewrites off would otherwise leave the old wording on screen until the next keystroke.
  problemsPanel.render(diagnosticsHost.current());
  sourceControl.setTimelineEnabled(values["adcode.git.fileTimeline"] !== false);
  void refreshGitOverlay();
  /*
   * The All Features library paints toggle positions from these same values, and a toggle
   * write lands here asynchronously - after the click that caused it. Without a repaint
   * the row keeps showing the old position until the popup is closed and reopened, which
   * is what made the previous close-on-toggle behaviour feel load-bearing. `refresh` is a
   * no-op while the library is shut, and `featureLibrary` is only ever touched here at
   * runtime (boot runs at the bottom of this module), so the later declaration is safe.
   */
  featureLibrary.refresh();
}

/* ── Zoom, text size and motion ───────────────────────────────────────── */

/*
 * Reduce motion follows the OS unless Settings > Appearance > Motion says otherwise.
 * Chromium's media query is the system's answer; the attribute is what every stylesheet
 * and JS-driven animation reads, so one function decides it.
 */
const systemReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function syncMotion(): void {
  document.documentElement.dataset["reducedMotion"] = String(
    reduceMotion(settingsValues[MOTION_SETTING], systemReducedMotion.matches),
  );
  // Read with motion because both are about how lively the window is; styles/mascots.css hides them.
  document.documentElement.dataset["mascots"] = settingsValues["adcode.appearance.mascots"] === false ? "off" : "on";
}

systemReducedMotion.addEventListener("change", syncMotion);

/**
 * Appearance > Zoom and Text size, applied.
 *
 * Zoom is the window's own zoom factor, so menus, panels and text all scale together. Text
 * size reaches three places that draw their own text: the chat (a CSS variable), Monaco
 * (through `editorOptionsFor`) and xterm.
 */
function applyAppearance(values: Record<string, boolean | string>): void {
  const root = document.documentElement;
  root.style.setProperty("--text-scale", String(textScale(values[TEXT_SIZE_SETTING])));
  // Appearance > Interface font and Code font: every rule that names --font-ui or --font-mono
  // follows. Default leaves the stylesheet's own fonts, so each look keeps its type.
  for (const [property, stack] of [
    ["--font-ui", fontOverride(values[UI_FONT_SETTING], values[UI_FONT_CUSTOM_SETTING], DEFAULT_UI_FONT)],
    ["--font-mono", fontOverride(values[CODE_FONT_SETTING], values[CODE_FONT_CUSTOM_SETTING], DEFAULT_CODE_FONT)],
  ] as const) {
    if (stack === null) root.style.removeProperty(property);
    else root.style.setProperty(property, stack);
  }
  root.dataset["textSize"] = typeof values[TEXT_SIZE_SETTING] === "string" ? values[TEXT_SIZE_SETTING] : "default";
  window.adcode.window.setZoom(zoomFactor(values[ZOOM_SETTING]));
  terminal?.setFontSize(terminalFontSize(values[TEXT_SIZE_SETTING]));
  terminal?.setFontFamily(codeFontStack(values));
  syncMotion();
}

/** A shortcut stepped Zoom or Text size: save it, so Settings and the next launch agree. */
function stepAppearance(id: string, next: string, label: string): void {
  if (settingsValues[id] === next) {
    setStatus(`${label} (as far as it goes)`, 2000);
    return;
  }
  void window.adcode.settings.write(id, next).then(
    () => setStatus(label, 2000),
    () => setStatus("Could not save that size.", 3000),
  );
}

/* ── Theme ────────────────────────────────────────────────────────────── */

function syncTheme(): void {
  theme = resolveTheme(
    settingsValues["adcode.appearance.theme"],
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  document.documentElement.dataset["theme"] = theme;
  editorHost.applyTheme(theme);
  terminal?.applyTheme(theme);

  // The ad client picks the advertiser's light or dark logo from this. Sent after the
  // repaint above, never before it: the theme the user sees is the thing being reported.
  reportAdSignals();
}

window
  .matchMedia("(prefers-color-scheme: dark)")
  .addEventListener("change", syncTheme);

/* ── Tabs ─────────────────────────────────────────────────────────────── */

function renderTabs(): void {
  editorHost.refreshTabs(tabs);
  const host = el("tabs");
  host.replaceChildren();

  for (const tab of tabs) {
    const button = document.createElement("button");
    button.className = "tab";
    button.role = "tab";
    button.dataset["path"] = tab.path;
    button.dataset["dirty"] = String(tab.dirty);
    button.ariaSelected = String(tab.path === activePath);
    button.title = tab.path;

    const dot = document.createElement("span");
    dot.className = "tab-dirty";

    const label = document.createElement("span");
    label.className = "tab-label";
    label.textContent = tab.name;

    // The tab name may carry a revision suffix, so the icon is chosen from the file the
    // tab is *of* rather than from its label.
    const icon = fileIcon(basename(tab.path.split(":").at(-1) ?? tab.name));

    const close = iconButton(`Close ${tab.name}`, ICON.close, "tab-close");
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      closeTab(tab.path);
    });

    button.append(dot, icon, label, close);
    button.addEventListener("click", () => activateTab(tab.path));
    host.append(button);
  }

  revealActiveTab();

  // Every open, close, and rename passes through here, which makes it the one hook that
  // sees the set of open files change. Coalesced on the far side, so re-rendering the
  // strip for a dirty dot costs nothing.
  reportAdSignals();
}

/**
 * Keep the selected tab on screen.
 *
 * Opening the twentieth file used to put its tab past the right edge with no way to reach
 * it: the strip scrolled, but the scrollbar was hidden and nothing ever scrolled it. The
 * tab you just opened is the one you are about to type in, so it has to be the one in view.
 */
function revealActiveTab(): void {
  const host = el("tabs");
  const selected = host.querySelector<HTMLElement>(
    '.tab[aria-selected="true"]',
  );
  if (selected === null) return;

  // `scrollIntoView` on a fresh element is a no-op until layout has run.
  requestAnimationFrame(() => {
    selected.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

/*
 * A wheel over the tab strip scrolls it sideways.
 *
 * A plain mouse only reports vertical deltas, and the strip only scrolls horizontally, so
 * without this the wheel does nothing at all over the one row that most needs it. Trackpad
 * users already send `deltaX`; that is honoured as-is rather than doubled.
 */
el("tabs").addEventListener(
  "wheel",
  (event) => {
    const strip = el("tabs");
    if (strip.scrollWidth <= strip.clientWidth) return;

    const delta = event.deltaX !== 0 ? event.deltaX : event.deltaY;
    if (delta === 0) return;

    event.preventDefault();
    strip.scrollLeft += delta;
  },
  { passive: false },
);

function activateTab(path: string): void {
  if (sessionReady && assistantDock?.mode() === "vibe") assistantDock.setMode("code");
  activePath = path;
  projectContext?.refresh();
  const tab = tabs.find((t) => t.path === path);
  const isImage = tab?.kind === "image" || (tab === undefined && isImagePath(path));

  if (isImage) {
    const cached = imageCache.get(path);
    if (cached !== undefined && tab !== undefined) {
      imagePreview.show(path, tab.name, cached);
    }
    el("editor-host").style.visibility = "hidden";
    el("editor-placeholder").dataset["visible"] = "false";
    el("status-language").textContent = "Image";
    el("status-position").textContent = "";
  } else {
    imagePreview.hide();
    el("editor-host").style.visibility = "";
    editorHost.activate(path);
    el("editor-placeholder").dataset["visible"] = "false";
    el("status-language").textContent =
      tab === undefined ? "" : languageForFilename(tab.name);
  }

  renderTabs();
  runButton.refresh();
  refreshStructure();

  /*
   * The trail follows the tab, not only the cursor.
   *
   * Switching tabs moves no cursor, so without this the bar keeps describing the file you
   * just left - which a screenshot caught it doing: the trail read `smoke-broken.ts` while
   * the editor was showing a different file entirely.
   */
  refreshBreadcrumbs();
  void refreshGitOverlay();
  // Remote carets are per-file: switching tabs has to redraw them, or the previous file's
  // cursors stay on screen pointing at unrelated lines.
  collabSession.refreshCursors();
  rememberSession();
}

function closeTab(path: string): void {
  const index = tabs.findIndex((t) => t.path === path);
  if (index === -1) return;

  const closed = tabs[index]!;
  tabs.splice(index, 1);
  imageCache.delete(path);
  // Before `editorHost.close`, which disposes the model the binding is listening to.
  collabSession.untrackFile(path);
  if (closed.kind !== "image") editorHost.close(path);

  if (activePath === path) {
    const next = tabs[index] ?? tabs[index - 1];
    if (next === undefined) {
      activePath = null;
      imagePreview.hide();
      el("editor-host").style.visibility = "";
      el("editor-placeholder").dataset["visible"] = "true";
      el("status-language").textContent = "";
      el("status-position").textContent = "Ln 1, Col 1";
      runButton.refresh();
      editorHost.git.clear();
    } else {
      activateTab(next.path);
      return;
    }
  }

  renderTabs();
  rememberSession();
}

async function openFile(path: string): Promise<void> {
  if (sessionReady && !isIdeWindow) {
    await window.adcode.window.openIde(path);
    return;
  }
  const existing = tabs.find((t) => t.path === path);
  if (existing !== undefined) {
    // An image tab holds cached bytes; a text tab holds a Monaco model. Either way,
    // activating re-shows what is already open without re-reading.
    if (existing.kind === "image" && !imageCache.has(path)) {
      try {
        const image = await window.adcode.files.readImage(path);
        imageCache.set(path, { dataUrl: image.dataUrl, mediaType: image.mediaType, sizeBytes: image.sizeBytes });
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "could not open image");
        return;
      }
    }
    activateTab(path);
    return;
  }

  if (isImagePath(path)) {
    try {
      const image = await window.adcode.files.readImage(path);
      const name = basename(path);
      imageCache.set(path, { dataUrl: image.dataUrl, mediaType: image.mediaType, sizeBytes: image.sizeBytes });
      tabs.push({ path, name, dirty: false, kind: "image" });
      activateTab(path);
      // Deliberately not tracked by collab: there is no text buffer to share.
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "could not open image");
    }
    return;
  }

  try {
    const file = await window.adcode.files.read(path);
    const name = basename(path);

    editorHost.open(path, file.text, languageForFilename(name));
    tabs.push({ path, name, dirty: false, kind: "text" });
    activateTab(path);

    // Joins the file to a running session, if there is one. A no-op otherwise, so this costs
    // nothing when nobody is sharing.
    collabSession.trackFile(path);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "could not open file");
  }
}

async function saveActive(): Promise<void> {
  if (activePath === null) return;

  if (isImagePath(activePath)) {
    setStatus("Images are preview-only and cannot be edited here.", 3000);
    return;
  }

  if (editorHost.isReadOnly(activePath)) {
    setStatus(
      "This is a past revision - open the working copy to edit it.",
      3000,
    );
    return;
  }

  await savePath(activePath);
}

/**
 * Save one buffer.
 *
 * Separate from `saveActive` because auto-save fires for whichever file stopped being
 * typed in, which is not necessarily the one the user is now looking at.
 */
async function savePath(path: string): Promise<void> {
  if (isImagePath(path)) return;
  if (editorHost.isReadOnly(path)) return;

  /*
   * Dirty first, then tidy.
   *
   * Auto-save calls this on a timer for whichever buffer stopped being typed in, and a
   * clean buffer must not be formatted on every tick - that would rewrite a file nobody
   * touched and mark it dirty again, forever.
   */
  if (editorHost.text(path) === null || !editorHost.isDirty(path)) return;

  // Imports first, formatting second: one is structural and the other is whitespace, and
  // running them the other way round means formatting a block that is about to be rewritten.
  if (settingsValues["adcode.formatting.organizeImportsOnSave"] === true) {
    editorHost.organizeImports(path);
  }
  if (settingsValues["adcode.formatting.formatOnSave"] === true) {
    await editorHost.formatDocument(path);
  }

  // Re-read: both steps above may have replaced the buffer.
  const text = editorHost.text(path);
  if (text === null) return;

  const result = await window.adcode.files.write(path, text);
  if (result.ok) {
    editorHost.markSaved(path);
    if (path === activePath) {
      setStatus("Saved", 1200);
      void refreshGitOverlay();
    }
    void sourceControl.refresh();
  } else {
    setStatus(result.reason ?? "save failed", 3000);
  }
}

/* ── File tree ────────────────────────────────────────────────────────── */

const NEW_FILE_ICON = "M9 2.5H4.5v11h7V5M9 2.5 11.5 5M9 2.5V5h2.5";
const NEW_FOLDER_ICON =
  "M2 4.5A1 1 0 0 1 3 3.5h2.6l1 1.2H13a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z";
const PLUS_ICON = "M8 6v4M6 8h4";

/** A small icon button that lives on a tree row. */
function rowActionButton(
  label: string,
  path: string,
  run: () => void,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.className = "tree-action";
  button.type = "button";
  button.title = label;
  button.ariaLabel = label;

  button.append(createIcon([path, PLUS_ICON]));

  // The row's own click toggles the folder, which would fold away the thing being
  // created the instant the editor appeared inside it.
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    run();
  });

  return button;
}

function makeRow(entry: DirEntry, depth: number): HTMLElement {
  const wrapper = document.createElement("div");

  const row = document.createElement("div");
  row.className = "tree-row";
  row.dataset["path"] = entry.path;
  // Carried on the row so a refresh can rebuild children at the right indent without
  // re-deriving it from the padding it set.
  row.dataset["depth"] = String(depth);
  row.dataset["kind"] = entry.isDirectory ? "directory" : "file";
  row.style.paddingLeft = `${8 + depth * 10}px`;
  // How many indent guides to paint. See the note in structure.css.
  row.style.setProperty("--tree-guides", String(depth));
  // Focusable, but not in the tab order: the tree is navigated by pointer, and F2 and
  // Delete have to land on a row rather than on whatever last had focus.
  row.tabIndex = -1;

  const twisty = document.createElement("span");
  twisty.className = "tree-twisty";
  if (entry.isDirectory) twisty.append(createIcon(ChevronRight));

  const icon = entry.isDirectory ? folderIcon(false) : fileIcon(entry.name);

  const name = document.createElement("span");
  name.className = "tree-name";
  name.textContent = entry.name;

  row.append(twisty, icon, name);

  // The two things people reach for most, on the row itself rather than four clicks away
  // through a menu. Hidden until the row is hovered or focused, so a still tree stays a
  // list of names rather than a wall of buttons.
  if (entry.isDirectory) {
    const actions = document.createElement("div");
    actions.className = "tree-actions";
    actions.append(
      rowActionButton(
        "New File",
        NEW_FILE_ICON,
        () => void beginCreate(entry.path, "file"),
      ),
      rowActionButton(
        "New Folder",
        NEW_FOLDER_ICON,
        () => void beginCreate(entry.path, "folder"),
      ),
    );
    row.append(actions);
  }

  attachRowDragAndDrop(row, entry);
  wrapper.append(row);

  if (entry.isDirectory) {
    const children = document.createElement("div");
    children.className = "tree-children";
    children.hidden = true;
    wrapper.append(children);

    // The icon is swapped rather than mutated, so the reference has to move with it.
    let currentIcon = icon;
    const setFolderIcon = (open: boolean): void => {
      const next = folderIcon(open);
      currentIcon.replaceWith(next);
      currentIcon = next;
    };

    row.addEventListener("click", async () => {
      const open = row.dataset["open"] === "true";

      if (open) {
        row.dataset["open"] = "false";
        children.hidden = true;
        setFolderIcon(false);
        return;
      }

      if (children.childElementCount === 0) {
        try {
          const entries = await window.adcode.workspace.list(entry.path);
          for (const child of entries)
            children.append(makeRow(child, depth + 1));
        } catch (error) {
          setStatus(
            error instanceof Error ? error.message : "could not read folder",
          );
          return;
        }
      }

      row.dataset["open"] = "true";
      children.hidden = false;
      setFolderIcon(true);
    });
  } else {
    row.addEventListener("click", () => {
      for (const selected of document.querySelectorAll<HTMLElement>(
        '.tree-row[aria-selected="true"]',
      )) {
        selected.ariaSelected = "false";
      }
      row.ariaSelected = "true";
      void openFile(entry.path);
    });
  }

  return wrapper;
}

async function renderTree(root: string): Promise<void> {
  const host = el("filetree");
  host.replaceChildren();

  try {
    const entries = await window.adcode.workspace.list(root);
    for (const entry of entries) host.append(makeRow(entry, 0));
  } catch (error) {
    const message = document.createElement("p");
    message.className = "empty-hint";
    message.textContent =
      error instanceof Error ? error.message : "could not read folder";
    host.append(message);
  }
}

/* ── Tree structure changes ───────────────────────────────────────────── */

/**
 * Follow a renamed file with its tab.
 *
 * A tab left pointing at the old path is not a cosmetic problem: the next save writes to
 * a name that no longer exists, recreating it and forking the file in two without saying
 * so. The editor model moves with it for the same reason.
 */
function retitleTab(oldPath: string, newPath: string): void {
  const tab = tabs.find((candidate) => candidate.path === oldPath);
  if (tab === undefined) return;

  const index = tabs.indexOf(tab);
  tabs[index] = { ...tab, path: newPath, name: baseName(newPath) };

  if (tab.kind === "image") {
    const cached = imageCache.get(oldPath);
    if (cached !== undefined) {
      imageCache.delete(oldPath);
      imageCache.set(newPath, cached);
    }
    if (activePath === oldPath) {
      activePath = newPath;
      imagePreview.show(newPath, baseName(newPath), imageCache.get(newPath) ?? { dataUrl: "", mediaType: "", sizeBytes: 0 });
    }
  } else {
    editorHost.rename(oldPath, newPath);
  }
  if (activePath === oldPath) activePath = newPath;

  renderTabs();
  refreshBreadcrumbs();
  rememberSession();
}

/**
 * Mark a deleted file's tab rather than closing it.
 *
 * Closing would discard unsaved edits at the exact moment the file stopped existing on
 * disk, which is when the buffer is the only copy left.
 */
function markTabStale(path: string): void {
  const SUFFIX = " (deleted)";
  let changed = false;

  // A deleted folder takes every open file beneath it, so descendants are marked too.
  // Matching only the exact path left those tabs looking healthy while pointing at
  // files that no longer existed.
  for (const [index, tab] of tabs.entries()) {
    if (!samePath(tab.path, path) && !isUnder(path, tab.path)) continue;
    if (tab.name.endsWith(SUFFIX)) continue;

    tabs[index] = { ...tab, name: `${tab.name}${SUFFIX}` };
    changed = true;
  }

  if (changed) renderTabs();
}

/** The row for a path, or null if that part of the tree is not built. */
function rowFor(path: string): HTMLElement | null {
  // Iterated rather than selected: a path holds backslashes and may hold quotes, and
  // escaping it into an attribute selector correctly is more fragile than a scan of a
  // list that is only ever as long as what is expanded on screen.
  for (const row of document.querySelectorAll<HTMLElement>(
    "#filetree .tree-row",
  )) {
    if (
      row.dataset["path"] !== undefined &&
      samePath(row.dataset["path"], path)
    )
      return row;
  }
  return null;
}

/**
 * Compare two paths the way the platform's filesystem does.
 *
 * `===` is not good enough. The workspace root arrives from a restored session or the
 * folder dialog, while tree paths are built by the main process with `join`, so the same
 * directory can legitimately show up as `E:/project` and `E:\project`. Comparing those as
 * strings made the root's own refresh silently do nothing - the box was never found, so
 * a deleted row simply stayed in the tree.
 *
 * Mirrors `pathSafety.normalizeForCompare` in main: case matters only where the platform
 * says it does, and the two separators are the same character only on Windows.
 */
function normalizePath(value: string): string {
  const trimmed = value.replace(/[\\/]+$/, "");
  if (platform === "win32") return trimmed.replace(/\//g, "\\").toLowerCase();
  return platform === "darwin" ? trimmed.toLowerCase() : trimmed;
}

function samePath(a: string, b: string): boolean {
  return normalizePath(a) === normalizePath(b);
}

/** Is `candidate` inside `dir`? Compared on a separator boundary, not as a prefix. */
function isUnder(dir: string, candidate: string): boolean {
  const parent = normalizePath(dir);
  const child = normalizePath(candidate);
  // The separator matters: a plain `startsWith` would place `src-old/a.ts` inside `src`.
  return child.startsWith(parent + (platform === "win32" ? "\\" : "/"));
}

const isWorkspaceRoot = (dirPath: string): boolean =>
  workspaceRoot !== null && samePath(dirPath, workspaceRoot);

/** Where a directory's children live: the tree itself for the root, else its own box. */
function childrenBoxFor(dirPath: string): HTMLElement | null {
  if (isWorkspaceRoot(dirPath)) return el("filetree");

  const row = rowFor(dirPath);
  const box = row?.parentElement?.querySelector<HTMLElement>(
    ":scope > .tree-children",
  );
  return box ?? null;
}

function depthOf(dirPath: string): number {
  if (isWorkspaceRoot(dirPath)) return 0;
  const row = rowFor(dirPath);
  return row === null ? 0 : Number(row.dataset["depth"] ?? "0") + 1;
}

/**
 * Re-list one directory, keeping the rows that are still there.
 *
 * Rebuilding the box wholesale would be shorter and would collapse every expanded folder
 * inside it, so renaming one file would fold up the part of the tree the user had spent
 * the last minute opening. Matching on path keeps those subtrees and their state.
 */
async function refreshDirectory(dirPath: string): Promise<void> {
  // Before the box check, and deliberately: the root's children render straight into the
  // tree rather than into a disclosure box, so a guard placed after it would never run for
  // the one directory the run button needs to know about.
  if (workspaceRoot !== null && samePath(dirPath, workspaceRoot))
    void refreshRootFiles();

  const box = childrenBoxFor(dirPath);
  if (box === null) return;

  let entries;
  try {
    entries = await window.adcode.workspace.list(dirPath);
  } catch {
    return;
  }

  const existing = new Map<string, Element>();
  for (const wrapper of box.children) {
    const path =
      wrapper.querySelector<HTMLElement>(":scope > .tree-row")?.dataset["path"];
    if (path !== undefined) existing.set(path, wrapper);
  }

  const depth = depthOf(dirPath);
  const next = entries.map(
    (entry) => existing.get(entry.path) ?? makeRow(entry, depth),
  );

  // Anything left in `existing` is gone from disk, and dropping it here is what removes it.
  reconcileTreeChildren(box, next);
}

/** Expand a directory so something created inside it is actually visible. */
async function expandDirectory(dirPath: string): Promise<void> {
  if (isWorkspaceRoot(dirPath)) return;

  const row = rowFor(dirPath);
  if (row === null || row.dataset["open"] === "true") return;

  row.click();
  // The click handler lists the directory before revealing it, so the box is not
  // populated on the next tick. Poll for the open flag instead of sleeping a fixed
  // 120ms: slow disks and large directories exceed it, leaving beginCreate() with an
  // empty box and a spurious "folder is not open" error.
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline) {
    if (row.dataset["open"] === "true") return;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

/**
 * The directory that holds `path` - always its parent, never itself.
 *
 * This is the one to refresh after something is renamed or removed. Conflating it with
 * `createTargetFor` meant deleting a folder refreshed the folder that had just stopped
 * existing, which failed silently and left its row in the tree.
 */
function containingDirOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return cut <= 0 ? (workspaceRoot ?? path) : path.slice(0, cut);
}

/** Where a new item goes when `path` was right-clicked: inside a folder, beside a file. */
function createTargetFor(path: string): string {
  return rowFor(path)?.dataset["kind"] === "directory"
    ? path
    : containingDirOf(path);
}

const baseName = (path: string): string => path.split(/[\\/]/).at(-1) ?? path;

/** Open the inline editor for a new file or folder inside `dirPath`. */
async function beginCreate(
  dirPath: string,
  kind: "file" | "folder",
): Promise<void> {
  await expandDirectory(dirPath);

  const box = childrenBoxFor(dirPath);
  if (box === null) {
    setStatus("That folder is not open in the tree.", 3000);
    return;
  }

  const editor = createInlineEditor({
    depth: depthOf(dirPath),
    placeholder: kind === "file" ? "File name" : "Folder name",
    cancel: () => {},
    commit: async (value) => {
      const result =
        kind === "file"
          ? await window.adcode.files.createFile(dirPath, value)
          : await window.adcode.files.createFolder(dirPath, value);

      if (!result.ok) return result.message;

      await refreshDirectory(dirPath);
      setStatus(result.message, 3000);

      // A new file is opened; a new folder is not, because there is nothing in it yet.
      // Opened first, then filled: the template goes into the buffer the user is looking
      // at, so it arrives as an edit they can undo rather than as a file that was never
      // empty.
      if (kind === "file" && result.path !== undefined) {
        void openFile(result.path).then(() =>
          insertTemplate({ onlyIfEmpty: true }),
        );
      }
      void sourceControl.refresh();
      return null;
    },
  });

  box.prepend(editor);
}

/**
 * Write the language's starting shape into the active buffer.
 *
 * `onlyIfEmpty` is how the new-file path calls it: a template dropped on top of somebody's
 * code would be the worst bug this feature could have, so the automatic route refuses to
 * write into a buffer that has anything in it at all. Invoked from the palette it has no
 * such guard, because there the user asked for it explicitly - and it arrives through the
 * edit stack either way, so Ctrl+Z is always the way out.
 */
function insertTemplate(
  options: { readonly onlyIfEmpty?: boolean } = {},
): void {
  if (activePath === null) return;
  if (isImagePath(activePath)) return;

  if (
    settingsValues["adcode.editing.fileTemplates"] === false &&
    options.onlyIfEmpty === true
  ) {
    return;
  }

  const existing = editorHost.text(activePath);
  if (existing === null) return;
  if (options.onlyIfEmpty === true && existing.trim().length > 0) return;

  const tab = tabs.find((entry) => entry.path === activePath);
  const name = tab?.name ?? basename(activePath);

  const scaffold = scaffoldFor(languageForFilename(name), name);
  if (scaffold === null) {
    if (options.onlyIfEmpty !== true) {
      setStatus(
        `ADCode has no starting template for ${languageForFilename(name)} files.`,
        4000,
      );
    }
    return;
  }

  editorHost.replaceText(activePath, scaffold.text, { keepDirty: true });

  // The caret lands where the work starts, not at line 1. Converted from an offset because
  // the templates mark the spot with `$0` and counting newlines here is the only place that
  // knows both the text and the editor.
  const before = scaffold.text.slice(0, scaffold.cursor);
  const line = before.split("\n").length;
  const column = (before.split("\n").at(-1) ?? "").length + 1;

  editorHost.revealPosition(line, column);
  setStatus(`Started ${name} as ${scaffold.label}. Ctrl+Z undoes it.`, 5000);
}

/** Replace a row with an editor holding its current name. */
function beginRename(path: string): void {
  const row = rowFor(path);
  if (row === null) return;

  const wrapper = row.parentElement;
  if (wrapper === null) return;

  const editor = createInlineEditor({
    depth: Number(row.dataset["depth"] ?? "0"),
    value: baseName(path),
    cancel: () => {
      row.hidden = false;
    },
    commit: async (value) => {
      const result = await window.adcode.files.rename(path, value);
      if (!result.ok) return result.message;

      row.hidden = false;
      await refreshDirectory(containingDirOf(path));

      // The tab for a renamed file points at a path that no longer exists; left alone,
      // the next save would recreate the old name and quietly fork the file in two.
      if (result.path !== undefined) retitleTab(path, result.path);

      setStatus(result.message, 3000);
      void sourceControl.refresh();
      return null;
    },
  });

  row.hidden = true;
  wrapper.prepend(editor);
}

/** Rename an open file from its location menu without requiring its tree row to be visible. */
async function renameFromBreadcrumb(path: string): Promise<void> {
  if (editorHost.isReadOnly(path)) {
    setStatus(
      "Past revisions are read-only. Open the working copy to rename it.",
      4000,
    );
    return;
  }
  const name = await promptDialog.ask({
    title: "Rename file",
    body: "The open tab and editor will follow the new name.",
    value: baseName(path),
    confirmLabel: "Rename",
  });
  if (name === null || name.trim() === baseName(path)) return;

  const result = await window.adcode.files.rename(path, name.trim());
  if (!result.ok || result.path === undefined) {
    setStatus(result.message, 4000);
    return;
  }

  retitleTab(path, result.path);
  await refreshDirectory(containingDirOf(path));
  void sourceControl.refresh();
  setStatus(result.message, 3000);
}

/**
 * Whether this workspace's drive turned out to have no Recycle Bin.
 *
 * Windows only implements one on NTFS, so on a FAT32 or removable volume - which this
 * repository is on - `trashItem` always fails. Once that is known, later deletes ask the
 * honest question first rather than promising a Recycle Bin that is not there.
 */
let recycleBinUnavailable = false;

async function afterRemoval(path: string, said: string): Promise<void> {
  await refreshDirectory(containingDirOf(path));
  markTabStale(path);
  setStatus(said, 4000);
  void sourceControl.refresh();
}

async function deleteForGood(path: string, name: string): Promise<void> {
  const result = await window.adcode.files.delete(path);
  if (!result.ok) {
    gitResultDialog.show({
      action: "Delete",
      ok: false,
      message: result.message,
    });
    return;
  }
  await afterRemoval(path, `${name} deleted`);
}

async function confirmAndTrash(path: string): Promise<void> {
  const name = baseName(path);

  // Already known to be a drive without a bin: ask the question that is actually true.
  if (recycleBinUnavailable) {
    const sure = await confirmDialog.ask({
      title: `Permanently delete ${name}?`,
      body: "This drive has no Recycle Bin, so this cannot be undone.",
      confirmLabel: "Delete permanently",
      danger: true,
    });
    if (sure) await deleteForGood(path, name);
    return;
  }

  const confirmed = await confirmDialog.ask({
    title: `Delete ${name}?`,
    body: "It goes to the Recycle Bin, so it can be restored from Windows.",
    confirmLabel: "Delete",
    danger: true,
  });
  if (!confirmed) return;

  const result = await window.adcode.files.trash(path);
  if (result.ok) {
    await afterRemoval(path, `${name} moved to the Recycle Bin`);
    return;
  }

  if (result.code !== "trash-failed") {
    gitResultDialog.show({
      action: "Delete",
      ok: false,
      message: result.message,
    });
    return;
  }

  /*
   * The bin was not available. Ask again rather than deleting anyway.
   *
   * Falling through to a permanent delete here would turn the recoverable action the user
   * agreed to into an irreversible one they were never offered - and they would find out
   * by looking in a Recycle Bin that never received the file.
   */
  recycleBinUnavailable = true;

  const sure = await confirmDialog.ask({
    title: `Delete ${name} permanently?`,
    body: "Windows could not move it to the Recycle Bin: this drive does not have one. Deleting it now cannot be undone.",
    confirmLabel: "Delete permanently",
    danger: true,
  });
  if (sure) await deleteForGood(path, name);
}

/* ── Drag and drop ────────────────────────────────────────────────────── */

/**
 * Our own MIME type for an internal drag.
 *
 * `text/plain` would also work and would be worse: it makes every tree row draggable into
 * the editor as a path-shaped string, and it makes any dragged text look like a file move.
 */
const TREE_DRAG_TYPE = "application/x-adcode-path";

/** The dragged path, kept alongside the transfer because `getData` is empty during dragover. */
let draggingPath: string | null = null;

function clearDropHighlight(): void {
  for (const marked of document.querySelectorAll<HTMLElement>(
    "[data-drop-target]",
  )) {
    delete marked.dataset["dropTarget"];
  }
}

/** Where a drop on this row lands: into a folder, beside a file. */
function dropTargetFor(path: string): string {
  return createTargetFor(path);
}

/**
 * Run a drop: external files are copied in, an internal drag moves (or copies with Ctrl).
 *
 * External sources are deliberately not confined to the workspace - being from elsewhere
 * is the point of a drop - while the destination always is. That is the direction that
 * matters: files come in, nothing goes out.
 */
async function handleDrop(event: DragEvent, targetDir: string): Promise<void> {
  const transfer = event.dataTransfer;
  if (transfer === null) return;

  const external = [...transfer.files];
  if (external.length > 0) {
    const outcomes: string[] = [];
    for (const file of external) {
      const source = window.adcode.files.pathForDropped(file);
      if (source === "") {
        outcomes.push(`${file.name}: not a file on disk`);
        continue;
      }
      const result = await window.adcode.files.importFrom(source, targetDir);
      if (!result.ok) outcomes.push(`${file.name}: ${result.message}`);
    }

    await refreshDirectory(targetDir);
    void sourceControl.refresh();

    if (outcomes.length > 0) {
      gitResultDialog.show({
        action: "Add files",
        ok: false,
        message: outcomes.join("\n"),
      });
    } else {
      setStatus(
        `Added ${external.length} item${external.length === 1 ? "" : "s"}`,
        3500,
      );
    }
    return;
  }

  const source = transfer.getData(TREE_DRAG_TYPE) || draggingPath;
  if (source === null || source === "") return;

  // Ctrl turns a move into a copy, which is what every file manager does and what the
  // `copy` drop effect shown during the drag already promised.
  const copying = event.ctrlKey;
  const result = copying
    ? await window.adcode.files.copy(source, targetDir)
    : await window.adcode.files.move(source, targetDir);

  if (!result.ok) {
    gitResultDialog.show({
      action: copying ? "Copy" : "Move",
      ok: false,
      message: result.message,
    });
    return;
  }

  // Both ends change: the item left one folder and arrived in another.
  await refreshDirectory(containingDirOf(source));
  await refreshDirectory(targetDir);
  if (!copying && result.path !== undefined) retitleTab(source, result.path);

  setStatus(result.message, 3500);
  void sourceControl.refresh();
}

function attachRowDragAndDrop(row: HTMLElement, entry: DirEntry): void {
  row.draggable = true;

  row.addEventListener("dragstart", (event) => {
    draggingPath = entry.path;
    event.dataTransfer?.setData(TREE_DRAG_TYPE, entry.path);
    if (event.dataTransfer !== null)
      event.dataTransfer.effectAllowed = "copyMove";
    row.dataset["dragging"] = "true";
  });

  row.addEventListener("dragend", () => {
    draggingPath = null;
    delete row.dataset["dragging"];
    clearDropHighlight();
  });

  row.addEventListener("dragover", (event) => {
    const target = dropTargetFor(entry.path);
    // Dropping a folder into itself or its own descendant would detach the subtree; the
    // main process refuses it too, but refusing here keeps the cursor honest.
    if (
      draggingPath !== null &&
      (samePath(draggingPath, target) || isUnder(draggingPath, target))
    )
      return;

    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer !== null)
      event.dataTransfer.dropEffect = event.ctrlKey ? "copy" : "move";

    clearDropHighlight();
    // Highlight the folder that will receive it, which for a file row is its parent.
    const marked = entry.isDirectory ? row : (rowFor(target) ?? el("filetree"));
    marked.dataset["dropTarget"] = "true";
  });

  row.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    clearDropHighlight();
    void handleDrop(event, dropTargetFor(entry.path));
  });
}

/**
 * Re-read a file from disk into its open buffer.
 *
 * Used by Revert and by discarding changes. Both leave the file on disk different from
 * the buffer, and a buffer that still holds the old text will write it straight back
 * over the restored file on the next save.
 */
async function reloadFile(path: string): Promise<boolean> {
  if (isImagePath(path)) {
    try {
      const image = await window.adcode.files.readImage(path);
      imageCache.set(path, { dataUrl: image.dataUrl, mediaType: image.mediaType, sizeBytes: image.sizeBytes });
      if (path === activePath) {
        const tab = tabs.find((t) => t.path === path);
        if (tab !== undefined) imagePreview.show(path, tab.name, imageCache.get(path)!);
      }
      return true;
    } catch {
      setStatus("Could not re-read that image.", 3000);
      return false;
    }
  }
  try {
    const file = await window.adcode.files.read(path);
    editorHost.replaceText(path, file.text);
    return true;
  } catch {
    setStatus("Could not re-read that file.", 3000);
    return false;
  }
}

async function copyText(text: string, said: string): Promise<void> {
  await window.adcode.clipboard.writeText(text);
  setStatus(said, 2500);
}

async function revealInExplorer(path: string): Promise<void> {
  const result = await window.adcode.files.reveal(path);
  if (!result.ok) setStatus(result.message, 4000);
}

/* ── The file clipboard ───────────────────────────────────────────────── */

/**
 * What Cut or Copy last put down.
 *
 * Deliberately not the system clipboard. A path in the OS clipboard is a string that
 * pasting into an editor would drop as text, and reading files *out* of the system
 * clipboard would mean honouring whatever any other application had put there.
 */
let fileClipboard: {
  readonly path: string;
  readonly mode: "cut" | "copy";
} | null = null;

async function pasteInto(targetDir: string): Promise<void> {
  const held = fileClipboard;
  if (held === null) return;

  const result =
    held.mode === "copy"
      ? await window.adcode.files.copy(held.path, targetDir)
      : await window.adcode.files.move(held.path, targetDir);

  if (!result.ok) {
    gitResultDialog.show({
      action: "Paste",
      ok: false,
      message: result.message,
    });
    return;
  }

  // A cut is spent once pasted; leaving it armed would move the file again on the next
  // paste, from a location it no longer occupies.
  if (held.mode === "cut") {
    fileClipboard = null;
    await refreshDirectory(containingDirOf(held.path));
    if (result.path !== undefined) retitleTab(held.path, result.path);
  }

  await refreshDirectory(targetDir);
  setStatus(result.message, 3500);
  void sourceControl.refresh();
}

async function duplicate(path: string): Promise<void> {
  const result = await window.adcode.files.duplicate(path);
  if (!result.ok) {
    gitResultDialog.show({
      action: "Duplicate",
      ok: false,
      message: result.message,
    });
    return;
  }

  await refreshDirectory(containingDirOf(path));
  setStatus(result.message, 3500);
  void sourceControl.refresh();
}

/* ── Git actions on one file ──────────────────────────────────────────── */

/** The staged/worktree state of one file within a status snapshot. */
function gitEntryFor(
  status: GitStatusView | null,
  relative: string,
): { staged: string } | null {
  const entry = status?.entries.find((candidate) =>
    samePath(candidate.path, relative),
  );
  return entry === undefined ? null : { staged: entry.staged };
}

async function runGitOnFile(
  action: string,
  path: string,
  run: () => Promise<GitOutcome>,
): Promise<void> {
  const outcome = await run().catch((error: unknown): GitOutcome => ({
    ok: false,
    message: error instanceof Error ? error.message : String(error),
  }));

  gitResultDialog.show({
    action,
    ok: outcome.ok,
    message: outcome.message,
    details: [["File", baseName(path)]],
  });

  void sourceControl.refresh();
  void refreshGitOverlay();
}

/** The menu for a row, or - when `path` is null - for empty space, meaning the root. */
function treeMenuNodes(
  path: string | null,
  status: GitStatusView | null,
): ContextMenuNode[] {
  if (workspaceRoot === null) return [];

  // New items go inside a clicked folder and beside a clicked file, which is where
  // people expect them and saves a step in both cases.
  const createIn = path === null ? workspaceRoot : createTargetFor(path);

  const nodes: ContextMenuNode[] = [
    { label: "New File", run: () => void beginCreate(createIn, "file") },
    { label: "New Folder", run: () => void beginCreate(createIn, "folder") },
  ];

  if (path === null) {
    nodes.push(
      { kind: "separator" },
      {
        label: "Paste",
        accelerator: "Ctrl+V",
        disabled: fileClipboard === null,
        run: () => void pasteInto(workspaceRoot as string),
      },
    );
    return nodes;
  }

  nodes.push(
    { kind: "separator" },
    {
      label: "Cut",
      accelerator: "Ctrl+X",
      run: () => {
        fileClipboard = { path, mode: "cut" };
        setStatus(`Cut ${baseName(path)}`, 3000);
      },
    },
    {
      label: "Copy",
      accelerator: "Ctrl+C",
      run: () => {
        fileClipboard = { path, mode: "copy" };
        setStatus(`Copied ${baseName(path)}`, 3000);
      },
    },
    {
      label: "Paste",
      accelerator: "Ctrl+V",
      disabled: fileClipboard === null,
      run: () => void pasteInto(createIn),
    },
    { label: "Duplicate", run: () => void duplicate(path) },
    { kind: "separator" },
    { label: "Copy Path", run: () => void copyText(path, "Path copied") },
    {
      label: "Copy Relative Path",
      run: () =>
        void copyText(relativePath(path) ?? path, "Relative path copied"),
    },
    {
      label: "Reveal in File Explorer",
      run: () => void revealInExplorer(path),
    },
  );

  /* The git group, only where there is a repository and only for tracked-able files. */
  const relative = relativePath(path);
  if (status?.isRepo === true && relative !== null) {
    const entry = gitEntryFor(status, relative);
    const isStaged = entry !== null && entry.staged !== "none";

    nodes.push({ kind: "heading", label: "Git" });

    nodes.push(
      isStaged
        ? {
            label: "Unstage",
            run: () =>
              void runGitOnFile("Unstage", path, () =>
                window.adcode.git.unstage([relative]),
              ),
          }
        : {
            label: "Stage",
            run: () =>
              void runGitOnFile("Stage", path, () =>
                window.adcode.git.stage([relative]),
              ),
          },
    );

    nodes.push({
      label: "Discard Changes",
      danger: true,
      disabled: entry === null,
      run: () => void discardFileChanges(path, relative),
    });

    nodes.push(
      { label: "Commit…", run: () => void commitFromTree(path, relative) },
      {
        label: "Push",
        run: () =>
          void runGitOnFile("Push", path, () => window.adcode.git.push()),
      },
    );
  }

  nodes.push(
    { kind: "separator" },
    { label: "Rename", accelerator: "F2", run: () => beginRename(path) },
    {
      label: "Delete",
      accelerator: "Del",
      danger: true,
      run: () => void confirmAndTrash(path),
    },
  );

  return nodes;
}

/** Discarding throws away uncommitted work, so it asks first and says what it costs. */
async function discardFileChanges(
  path: string,
  relative: string,
): Promise<void> {
  const sure = await confirmDialog.ask({
    title: `Discard changes to ${baseName(path)}?`,
    body: "The file goes back to its last committed state. Uncommitted edits cannot be recovered from git.",
    confirmLabel: "Discard changes",
    danger: true,
  });
  if (!sure) return;

  await runGitOnFile("Discard", path, () =>
    window.adcode.git.discard([relative]),
  );

  // The buffer still holds the old text, so it is reloaded rather than left disagreeing
  // with the file the user just restored.
  if (tabs.some((tab) => samePath(tab.path, path))) await reloadFile(path);
}

/** Stage this one file, then hand over to the commit box with it ready to go. */
async function commitFromTree(path: string, relative: string): Promise<void> {
  const staged = await window.adcode.git.stage([relative]);
  if (!staged.ok) {
    gitResultDialog.show({
      action: "Stage",
      ok: false,
      message: staged.message,
    });
    return;
  }

  openSourceControlWorkspace("keyboard", "editor");
  await sourceControl.refresh();
  sourceControl.focusCommitMessage();
  setStatus(`${baseName(path)} staged - write a message and commit`, 5000);
}

/**
 * The row the menu was opened on, so focus can go back to it.
 *
 * Returning focus to the editor instead would make the Rename and Delete accelerators the
 * menu advertises unusable in the one flow where anybody discovers them - right-click,
 * read the menu, press the key it just showed you.
 */
let menuRow: HTMLElement | null = null;

/*
 * A drop anywhere else must not navigate the window.
 *
 * Chromium's default for a dropped file is to open it as the document, which in a
 * packaged app replaces the entire workbench with the file's contents and offers no way
 * back. The tree's own handlers call `preventDefault` first; this covers everywhere else.
 */
for (const type of ["dragover", "drop"] as const) {
  window.addEventListener(type, (event) => {
    // `event.target` is not always an element - dragging over the page reports `document`,
    // which has no `closest` - and an exception here would abort the handler before the
    // `preventDefault` that stops the drop navigating the window away.
    const target = event.target;
    if (target instanceof Element && target.closest("#filetree") !== null)
      return;

    event.preventDefault();
    if (type === "drop") clearDropHighlight();
  });
}

/* Empty space below the rows drops into the workspace root. */
el("filetree").addEventListener("dragover", (event) => {
  if (workspaceRoot === null) return;
  if (
    event.target instanceof Element &&
    event.target.closest(".tree-row") !== null
  )
    return;

  event.preventDefault();
  if (event.dataTransfer !== null)
    event.dataTransfer.dropEffect = event.ctrlKey ? "copy" : "move";
  clearDropHighlight();
  el("filetree").dataset["dropTarget"] = "true";
});

el("filetree").addEventListener("dragleave", (event) => {
  if (event.target === el("filetree")) clearDropHighlight();
});

el("filetree").addEventListener("drop", (event) => {
  if (workspaceRoot === null) return;
  if (
    event.target instanceof Element &&
    event.target.closest(".tree-row") !== null
  )
    return;

  event.preventDefault();
  clearDropHighlight();
  void handleDrop(event, workspaceRoot);
});

el("filetree").addEventListener("contextmenu", (event) => {
  event.preventDefault();
  if (workspaceRoot === null) return;

  const row =
    (event.target as HTMLElement | null)?.closest<HTMLElement>(".tree-row") ??
    null;

  // Right-clicking selects, so the highlight and the menu cannot disagree about which
  // row the next action is going to act on.
  if (row !== null) {
    for (const selected of document.querySelectorAll<HTMLElement>(
      '.tree-row[aria-selected="true"]',
    )) {
      selected.ariaSelected = "false";
    }
    row.ariaSelected = "true";
    row.focus();
  }

  menuRow = row;
  const path = row?.dataset["path"] ?? null;
  const { clientX, clientY } = event;

  // Fetched per open rather than cached: the git group has to describe this file as it
  // is now, and a menu offering "Stage" for something already staged is worse than one
  // that took an extra moment to appear.
  void window.adcode.git
    .status()
    .catch(() => null)
    .then((status) =>
      treeMenu.open(clientX, clientY, treeMenuNodes(path, status)),
    );
});

el("filetree").addEventListener("keydown", (event) => {
  const path = (event.target as HTMLElement | null)?.closest<HTMLElement>(
    ".tree-row",
  )?.dataset["path"];
  if (path === undefined) return;

  if (event.key === "F2") {
    event.preventDefault();
    beginRename(path);
    return;
  }

  if (event.key === "Delete") {
    event.preventDefault();
    void confirmAndTrash(path);
    return;
  }

  // The clipboard keys the menu advertises. Only while focus is on a row, so Ctrl+C in
  // the editor still copies text rather than picking up a file.
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey)
    return;

  const key = event.key.toLowerCase();
  if (key === "x" || key === "c") {
    event.preventDefault();
    fileClipboard = { path, mode: key === "x" ? "cut" : "copy" };
    setStatus(`${key === "x" ? "Cut" : "Copied"} ${baseName(path)}`, 3000);
    return;
  }

  if (key === "v" && fileClipboard !== null) {
    event.preventDefault();
    void pasteInto(createTargetFor(path));
  }
});

/**
 * Close every open editor, keeping anything unsaved.
 *
 * Called when the open folder changes. Tabs hold absolute paths into the folder that was open,
 * so leaving them behind after a switch gives you editors pointing at another project - saving
 * one writes to a file outside the folder on screen, and the tab strip describes a workspace
 * that is no longer loaded.
 *
 * Drafts are flushed first rather than trusted to their timer. Dirty buffers are already
 * recorded for recovery a few seconds after the last keystroke, but "a few seconds" is exactly
 * the window someone lands in when they type something and immediately switch projects - so the
 * draft is written now, and the text is recoverable from the same prompt that handles a crash.
 */
async function closeAllTabs(): Promise<void> {
  draftUnsavedTabs();
  for (const tab of [...tabs]) closeTab(tab.path);
}

/**
 * Write a recovery draft for every unsaved buffer now, rather than when its timer fires.
 *
 * Used before anything that makes the editors go away - switching folders, restarting
 * into an update - so the text is recoverable from the same prompt that handles a crash.
 */
function draftUnsavedTabs(): void {
  for (const tab of [...tabs]) {
    if (!editorHost.isReadOnly(tab.path) && editorHost.isDirty(tab.path)) {
      const text = editorHost.text(tab.path);
      if (text !== null) window.adcode.history.draft(tab.path, text);
    }
  }
}

/**
 * The bottom-left corner: where you are, and what you are running.
 *
 * The full path rather than the folder name. A name alone is ambiguous the moment you
 * have two checkouts of the same project - which is the normal state of affairs - and the
 * status bar is the one place with room to say which one this window is looking at. The
 * whole path is always the tooltip, however much of it is drawn.
 */
function setStatusWorkspace(root: string | null): void {
  const label = el("status-workspace");
  label.textContent = root === null ? "No folder" : shortenPath(root);
  label.title = root ?? "No folder is open";
  // With a project per window, the taskbar and Alt-Tab must say which window is which.
  const app = window.location.hash === "#/ide" ? "ADCode IDE" : "ADCode";
  const name = root === null ? null : root.split(/[\\/]/).filter(Boolean).pop() ?? root;
  document.title = name === null ? app : `${name} - ${app}`;
}

/**
 * Hand the menu bar the recent folders it names.
 *
 * The renderer's bar and the main process's native menu are refreshed independently from
 * the same list: main rebuilds its own when the list changes, this rebuilds ours.
 */
async function refreshMenuRecents(): Promise<void> {
  if (menuBar === null) return;

  const recents = await window.adcode.workspace.recents().catch(() => []);
  menuBar.setContext({ recents });
}

/** Point the whole workbench at a folder that has already been opened in the main process. */
async function adoptWorkspace(opened: OpenedWorkspace): Promise<void> {
  await closeAllTabs();

  workspaceRoot = opened.root;
  void refreshRootFiles();
  setRendererWorkspace(opened.root);
  el("sidebar-subtitle").textContent = opened.name;
  setStatusWorkspace(opened.root);
  commandCentre.setWorkspace(opened.name);

  await renderTree(opened.root);
  rememberSession();
  void refreshMenuRecents();
  void sourceControl.refresh();
  void refreshGitOverlay();
  void welcome.refresh();
  syncRootCreateButtons();
}

async function clearWorkspaceView(): Promise<void> {
  await closeAllTabs();
  workspaceRoot = null;
  void refreshRootFiles();
  setRendererWorkspace(null);
  el("sidebar-subtitle").textContent = "No folder opened";
  setStatusWorkspace(null);
  commandCentre.setWorkspace(null);
  el("filetree").replaceChildren(hint("Open a folder to get started."));
  syncRootCreateButtons();
  void welcome.refresh();
  editorHost.git.clear();
  rememberSession();
  void sourceControl.refresh();
}

/** Whether another project opens in a window of its own (Settings > Session); off by default. */
async function projectsInNewWindows(): Promise<boolean> {
  try {
    return (await window.adcode.settings.read() as Record<string, unknown>)["adcode.window.projectInNewWindow"] === true;
  } catch {
    return false;
  }
}

async function openFolder(): Promise<void> {
  // With "Open other projects in a new window" on, a project already open here stays open and
  // another folder gets a window of its own. Off (the default), this window switches to it.
  const opened = await window.adcode.workspace.open({ newWindowIfOpen: await projectsInNewWindows() });
  if (opened === null) return;
  if (opened.inNewWindow === true) {
    setStatus(`Opened ${opened.name} in a new window - this one keeps ${workspaceRoot?.split(/[\\/]/).filter(Boolean).pop() ?? "its project"}.`, 5000);
    return;
  }

  await adoptWorkspace(opened);
  window.adcode.milestones.record("folder_opened");
}

/**
 * Change projects: this window switches to the folder (the default), or - with "Open other
 * projects in a new window" on and a different project already open here - the folder opens in a
 * window of its own and this one keeps what it has.
 */
async function openProjectFolder(root: string): Promise<void> {
  if (workspaceRoot === null || sameWorkspacePath(workspaceRoot, root) || !(await projectsInNewWindows())) {
    await openFolderAt(root);
    return;
  }
  // False: no window could open (the web version is one tab per project, or the folder is
  // gone). Opening here then does the right thing for both, including saying a folder is gone.
  if (!(await window.adcode.window.openProject(root))) {
    await openFolderAt(root);
    return;
  }
  setStatus(`Opened ${root.split(/[\\/]/).filter(Boolean).pop() ?? root} in a new window.`, 4000);
}

/** Open a folder in this window: a launch request for it, a live session joining it, a clone. */
async function openFolderAt(root: string): Promise<void> {
  const opened = await window.adcode.workspace.openPath(root);

  if (opened === null) {
    // The folder has been moved or deleted since it was last opened. Saying so beats opening
    // an empty tree, which reads as the project being empty rather than gone.
    setStatus(
      "That folder is no longer there. It has been removed from Recent.",
      6000,
    );
    void welcome.refresh();
    return;
  }

  await adoptWorkspace(opened);
}

window.adcode.workspace.onChanged((opened) => {
  if (!sessionReady || sameWorkspacePath(workspaceRoot, opened?.root ?? null)) return;
  void (opened === null ? clearWorkspaceView() : adoptWorkspace(opened));
});

let pendingOpenIntent: SessionStateView | null = null;
function applyOpenIntent(state: SessionStateView): void {
  void (async () => {
    if (state.root === null) return;
    if (!sameWorkspacePath(workspaceRoot, state.root))
      await openFolderAt(state.root);
    for (const file of state.openFiles) await openFile(file);
    if (
      state.activeFile !== null &&
      tabs.some((tab) => tab.path === state.activeFile)
    ) {
      activateTab(state.activeFile);
    }
  })();
}
window.adcode.session.onOpenIntent((state) => {
  if (!sessionReady) { pendingOpenIntent = state; return; }
  applyOpenIntent(state);
});

/* ── Terminal ─────────────────────────────────────────────────────────── */

/**
 * The terminal panel, created on first use.
 *
 * Built lazily because §7 budgets cold start, and xterm plus a pty is real work that
 * most launches never need.
 */
/**
 * The detected shells, and which one the plain "+" opens.
 *
 * Filled at boot from the main process, which only reports shells that exist on this
 * machine. Picking a shell from the launcher makes it the default, so opening a second one
 * of the same kind is one click rather than two.
 */
let terminalProfiles: TerminalProfile[] = [];
let defaultProfileId = "";

const profileLabel = (id: string): string =>
  terminalProfiles.find((profile) => profile.id === id)?.label ?? "Terminal";

/**
 * The bottom panel, which owns whether it is open and which tab is showing.
 *
 * Created before the terminal because the terminal now lives *inside* it and asks it to
 * open, rather than opening the panel itself. Tabs are registered further down, once the
 * views that fill them exist.
 */
const bottomPanel = createBottomPanel({
  panel: el("panel"),
  tabStrip: el("panel-tabs"),
  splitter: el("splitter-panel"),
  onLayoutChange: () => renderPanelLayout(),
  onStateChange: (active) => {
    const activity = document.querySelector<HTMLButtonElement>(
      '.activity[data-view="problems"]',
    );
    if (activity === null) return;
    const selected = active === "problems";
    activity.setAttribute("aria-pressed", String(selected));
    activity.setAttribute("aria-expanded", String(selected));
  },
  // Focus must not be left inside an element that just became `hidden`.
  onClosed: () => {
    renderPanelLayout();
    editorHost.focus();
  },
});

function terminalPanel(): TerminalPanel {
  const created = terminal === null;

  terminal ??= createTerminalPanel({
    container: el("panel-body-terminal"),
    // "The terminal is open" now means "the panel is open *and* showing the terminal" -
    // with tabs, the panel being visible says nothing about whether a terminal is.
    setOpen: (open) => {
      if (open) bottomPanel.show("terminal");
      else bottomPanel.close();
    },
    isOpen: () => bottomPanel.active() === "terminal",
    tabStrip: el("terminal-tabs"),
    surface: el("terminal-surface"),
    profileId: () => defaultProfileId,
    profileLabel,
    cwd: () => workspaceRoot,
    theme: () => theme,
    notify: (message) => setStatus(message, 4000),
    // The same command the settings screen prints, offered at the moment it is useful.
    mcpConnection: () => window.adcode.memory.connection(),
    onActiveTitle: (title) => {
      el("panel-title").textContent = title ?? "Terminal";
    },
    // The panel handles the divider, the editor re-layout and where focus goes on close;
    // this only has to say that something changed size.
    onLayoutChange: () => editorHost.layout(),
    /*
     * The three doors the terminal's right-click menu opens.
     *
     * Routed through the command registry rather than called directly so the menu, the
     * command palette and the Feature library all reach these flows by the same path -
     * one of them behaving differently is exactly the sort of drift nobody notices until
     * a user reports that a feature "only works from the palette". The registry is
     * defined below this function, which is fine: these run on a click, not on creation.
     */
    onScheduleMessage: () => commands.run("ai.schedule"),
    onSetUpTeam: () => commands.run("ai.terminalTeam"),
    onShowFeatures: () => commands.run("features.open"),
  });

  // A panel created after settings were read still has to honour them: `applySettings` runs
  // once at startup, and the terminal usually does not exist yet when it does.
  if (created) {
    terminal.setFontSize(terminalFontSize(settingsValues[TEXT_SIZE_SETTING]));
    terminal.setFontFamily(codeFontStack(settingsValues));
    terminal.setAgentDetection(
      settingsValues["adcode.ai.terminalAgentDetection"] !== false,
    );
    terminal.setAutoContinue(
      settingsValues["adcode.ai.autoContinue"] === true,
      Number(settingsValues["adcode.ai.autoContinueRetries"] ?? 3),
    );
    terminal.setScheduling(settingsValues["adcode.ai.scheduledMessages"] !== false);
  }

  return terminal;
}

const toggleTerminal = (): Promise<void> => terminalPanel().toggle();

/**
 * Set up a Team that runs across terminal panes, one agent CLI per role.
 *
 * Three steps, in the order the decisions actually get made: what needs doing, who does it,
 * and a last look before anything starts. The confirmation is not ceremony - unlike the
 * Assistant's Team, these agents are not sandboxed. They are the user's own CLIs editing
 * the real working tree, so the moment before the first one starts is the last moment
 * anybody can change their mind cheaply.
 */
async function openTerminalTeamSetup(): Promise<void> {
  const panel = terminalPanel();
  if (panel.teamStatus() !== null) {
    setStatus("A Team is already running in the terminal.", 4000);
    return;
  }

  const task = await promptDialog.ask({
    title: "Start a Team in the terminal",
    body: "What should the team do? Each CLI you pick gets its own terminal and its own part of this.",
    placeholder: "Add a dark mode to the settings screen",
    confirmLabel: "Next",
  });
  if (task === null) return;

  const available = knownAgents();
  const chosen = await promptDialog.ask({
    title: "Which CLIs should work on it?",
    body: `Two to ${String(MAX_TERMINAL_TEAM_AGENTS)}, separated by commas, in the order they should take Build, Tests, Docs and Review. Available: ${available
      .map((agent) => agent.name)
      .join(", ")}.`,
    value: "Claude Code, Codex",
    suggestions: available.map((agent) => agent.name),
    confirmLabel: "Next",
  });
  if (chosen === null) return;

  // Matched on the display name the body just listed, so what the user was shown and what
  // they may type are the same set.
  const byName = new Map(available.map((agent) => [agent.name.toLowerCase(), agent.id]));
  const wanted = chosen
    .split(",")
    .map((piece) => piece.trim().toLowerCase())
    .filter((piece) => piece.length > 0);
  const unknown = wanted.filter((piece) => !byName.has(piece));
  if (unknown.length > 0) {
    setStatus(`ADCode does not recognise: ${unknown.join(", ")}`, 5000);
    return;
  }

  let draft: ReturnType<typeof buildTerminalTeamPlan>;
  try {
    draft = buildTerminalTeamPlan(
      `terminal-team-${String(Date.now())}`,
      task,
      wanted.map((piece) => byName.get(piece)!),
    );
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "That team could not be set up.", 5000);
    return;
  }

  const lineup = draft.assignments
    .map((assignment) => {
      const role = draft.plan.roles.find((candidate) => candidate.id === assignment.roleId);
      const name = available.find((agent) => agent.id === assignment.agentId)?.name ?? assignment.agentId;
      return `${role?.label ?? assignment.roleId}: ${name}`;
    })
    .join("\n");

  const go = await confirmDialog.ask({
    title: "Start this Team?",
    body: `${lineup}\n\nEach CLI opens in its own terminal and edits this project directly - there is no sandbox and no review step. Tasks wait for whatever they depend on.`,
    confirmLabel: "Start",
  });
  if (!go) return;

  try {
    await panel.startTeam(draft.plan, draft.assignments);
    setStatus(`Team started across ${String(draft.assignments.length)} terminals.`, 4000);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "The Team could not start.", 5000);
  }
}

/**
 * Toggle the panel as a whole.
 *
 * Reopens whichever tab was last showing rather than always the terminal, because the
 * panel is now four other things as well. The terminal is special-cased only because
 * opening it with no shell running has to start one, which is its own decision.
 */
async function togglePanel(): Promise<void> {
  if (bottomPanel.isOpen()) {
    bottomPanel.close();
    return;
  }

  const target: PanelTabId = bottomPanel.lastActive() ?? "terminal";
  if (target === "terminal") await terminalPanel().toggle();
  else bottomPanel.show(target);
}

/* ── Adjustable layout ────────────────────────────────────────────────── */

let sidebarWidth = DEFAULT_SIDEBAR_WIDTH;
let panelHeight = DEFAULT_PANEL_HEIGHT;
let layoutState = initialWorkbenchLayout(window.innerWidth);

const popupPrimaryHost = el("popup-primary-host");
const popupDependentHost = el("popup-dependent-host");

interface PopupContentLifecycle {
  shown(): void;
  hidden(): void;
}

interface RegisteredPrimaryPopup {
  readonly shell: PopupShell;
  readonly content: PopupContentLifecycle;
  /**
   * Most pop-ups restore their launcher. A content owner that deliberately restores a
   * different target can suppress that delayed shell restoration for its own close.
   */
  readonly restoreShellFocus?: () => boolean;
}

interface RegisteredDependentPopup {
  readonly shell: PopupShell;
  readonly content: PopupContentLifecycle;
}

let popupLayerState = initialPopupLayer();
const primaryPopups = new Map<PopupId, RegisteredPrimaryPopup>();
const dependentPopups = new Map<PopupId, RegisteredDependentPopup>();

function registerPrimaryPopup(
  id: PopupId,
  shell: PopupShell,
  content: PopupContentLifecycle,
  options: Pick<RegisteredPrimaryPopup, "restoreShellFocus"> = {},
): void {
  primaryPopups.set(id, { shell, content, ...options });
}

function registerDependentPopup(
  id: PopupId,
  shell: PopupShell,
  content: PopupContentLifecycle,
): void {
  dependentPopups.set(id, { shell, content });
}

function closeDependentPopup(id: PopupId, restoreFocus = true): void {
  const popup = dependentPopups.get(id);
  if (popup === undefined) return;

  popup.shell.close({ restoreFocus });
  popup.content.hidden();
  popupLayerState = reducePopupLayer(popupLayerState, { type: "close", id });
}

function closePrimaryPopup(id: PopupId): void {
  const popup = primaryPopups.get(id);
  if (popup === undefined) return;

  if (popupLayerState.dependent !== null) {
    closeDependentPopup(popupLayerState.dependent, false);
  }

  popup.shell.close({ restoreFocus: popup.restoreShellFocus?.() ?? true });
  popup.content.hidden();
  popupLayerState = reducePopupLayer(popupLayerState, { type: "close", id });
}

function openPrimaryPopup(
  id: PopupId,
  shell: PopupShell,
  trigger: HTMLElement,
  input: LayoutInput,
): void {
  if (popupLayerState.primary === id && shell.isOpen()) {
    shell.focus();
    return;
  }

  if (popupLayerState.primary !== null) {
    if (popupLayerState.dependent !== null) {
      closeDependentPopup(popupLayerState.dependent, false);
    }
    const previous = primaryPopups.get(popupLayerState.primary);
    previous?.shell.close({ restoreFocus: false, immediate: true });
    previous?.content.hidden();
  }

  popupLayerState = reducePopupLayer(popupLayerState, {
    type: "open-primary",
    id,
  });
  primaryPopups.get(id)?.content.shown();
  shell.open({ trigger, anchor: trigger, input });
}

function openDependentPopup(
  id: PopupId,
  shell: PopupShell,
  trigger: HTMLElement,
  owner: PopupId,
  input: LayoutInput,
): void {
  if (popupLayerState.primary !== owner) return;
  if (popupLayerState.dependent !== null) {
    closeDependentPopup(popupLayerState.dependent, false);
  }

  popupLayerState = reducePopupLayer(popupLayerState, {
    type: "open-dependent",
    id,
    owner,
  });
  dependentPopups.get(id)?.content.shown();
  shell.open({ trigger, input });
}

function togglePrimaryPopup(
  id: PopupId,
  shell: PopupShell,
  trigger: HTMLElement,
  input: LayoutInput,
): void {
  const next = reducePopupLayer(popupLayerState, {
    type: "toggle-primary",
    id,
  });
  if (next.primary === null) closePrimaryPopup(id);
  else openPrimaryPopup(id, shell, trigger, input);
}

function isPrimaryLauncher(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      "#open-structure, #open-earnings, #open-features, #open-settings, #ai-toggle, [data-view=\"scm\"]",
    ) !== null
  );
}

// Anchored shell roots are pointer-transparent, so the coordinator owns outside dismissal
// while the original pointer can continue to the launcher underneath. Launcher clicks are
// deliberately excluded: their toggle handlers decide whether to close or replace the shell.
document.addEventListener(
  "pointerdown",
  (event) => {
    if (popupLayerState.primary === null || isPrimaryLauncher(event.target))
      return;
    const active = primaryPopups.get(popupLayerState.primary);
    const dependent = popupLayerState.dependent === null
      ? undefined
      : dependentPopups.get(popupLayerState.dependent);
    // Native modal shells own their backdrop gesture. A prompt/result/help dialog above
    // a shell also owns its pointer events; interacting with it must not close its owner.
    if (document.querySelector("dialog:modal") !== null) return;
    if (dependent?.shell.surface.contains(event.target as Node)) return;
    if (popupLayerState.dependent !== null) {
      closeDependentPopup(popupLayerState.dependent);
      return;
    }
    if (active?.shell.surface.contains(event.target as Node)) return;
    closePrimaryPopup(popupLayerState.primary);
  },
  true,
);

document.addEventListener("keydown", (event) => {
  if (popupLayerState.primary === null) return;
  const primary = primaryPopups.get(popupLayerState.primary);
  if (primary === undefined) return;
  const dependent = popupLayerState.dependent === null ? undefined : dependentPopups.get(popupLayerState.dependent);
  handleOutsidePopupEscape(event, primary.shell, dependent?.shell, () => {
    if (popupLayerState.dependent !== null) closeDependentPopup(popupLayerState.dependent);
    else if (popupLayerState.primary !== null) closePrimaryPopup(popupLayerState.primary);
  });
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || popupLayerState.primary === null)
    return;
  const modal = event.composedPath().find((target) => target instanceof HTMLDialogElement && target.open)
    ?? document.querySelector("dialog:modal");
  if (modal !== null &&
      modal !== primaryPopups.get(popupLayerState.primary)?.shell.element &&
      modal !== dependentPopups.get(popupLayerState.dependent!)?.shell.element) return;
  // Popup shells handle Escape locally when focused. This fallback covers document-level
  // dispatch and focus outside the dialog without competing with already-handled surfaces.
  if (popupLayerState.dependent !== null) closeDependentPopup(popupLayerState.dependent);
  else closePrimaryPopup(popupLayerState.primary);
  event.preventDefault();
});

function layoutWorkbenchSurfaces(): void {
  // Grid transitions settle on the next frame. Measuring there avoids fitting xterm to the
  // old column count while the panel is already visibly at its new size.
  requestAnimationFrame(() => {
    const terminalTabs = el("terminal-tabs");
    terminalTabs.setAttribute(
      "aria-orientation",
      el("panel").getBoundingClientRect().width <= 520
        ? "horizontal"
        : "vertical",
    );
    editorHost.layout();
    terminal?.fit();
  });
}

function renderPanelLayout(
  previous?: DOMRectReadOnly,
  input: LayoutInput = "keyboard",
): void {
  const main = document.querySelector<HTMLElement>(".main");
  if (main === null) return;

  // Closing only hides the maximized panel; it does not discard the user's preference.
  // While closed, the effective state is false so the editor remains usable. Reopening
  // applies the remembered state again.
  main.dataset["panelMaximized"] = String(
    layoutState.panelMaximized && bottomPanel.isOpen(),
  );

  const button = el<HTMLButtonElement>("panel-maximize");
  button.setAttribute("aria-pressed", String(layoutState.panelMaximized));
  button.title = layoutState.panelMaximized
    ? "Restore panel size"
    : "Maximize panel";
  button.setAttribute("aria-label", button.title);
  button
    .querySelector<SVGSVGElement>(".panel-maximize-icon")!
    .toggleAttribute("hidden", layoutState.panelMaximized);
  button
    .querySelector<SVGSVGElement>(".panel-restore-icon")!
    .toggleAttribute("hidden", !layoutState.panelMaximized);

  layoutWorkbenchSurfaces();
  if (previous !== undefined) {
    requestAnimationFrame(() =>
      animateLayoutFlip(el("panel"), previous, input),
    );
  }
}

function togglePanelMaximized(input: LayoutInput = "pointer"): void {
  if (!bottomPanel.isOpen()) return;

  const previous = el("panel").getBoundingClientRect();
  layoutState = reduceWorkbenchLayout(layoutState, {
    type: "toggle-panel-maximized",
  });
  renderPanelLayout(previous, input);
}

/**
 * Push both sizes into CSS, re-clamped against the window as it is now.
 *
 * Called on every drag frame and on every window resize. Shrinking the window would
 * otherwise leave a sidebar wider than the screen, with its own divider off the right
 * edge and no way to drag it back.
 */
function applyLayout(): void {
  const renderedSidebarWidth = clampSidebarWidth(
    sidebarWidth,
    window.innerWidth,
  );
  panelHeight = clampPanelHeight(panelHeight, window.innerHeight);

  const workbench = el("workbench");
  workbench.style.setProperty("--sidebar-width", `${renderedSidebarWidth}px`);
  workbench.style.setProperty("--panel-height", `${panelHeight}px`);

  // Monaco and xterm both measure their own container; neither notices a CSS variable.
  // xterm is the one that shows it: a pty left at the old column count wraps its output
  // in the wrong place until something else happens to refit it.
  editorHost.layout();
  terminal?.fit();
}

createSplitter({
  element: el("splitter-sidebar"),
  axis: "x",
  label: "Resize sidebar",
  sign: 1,
  reset: DEFAULT_SIDEBAR_WIDTH,
  current: () => el("sidebar").getBoundingClientRect().width || sidebarWidth,
  apply: (size) => {
    sidebarWidth = size;
    applyLayout();
  },
  commit: () => rememberSession(),
});

createSplitter({
  element: el("splitter-panel"),
  axis: "y",
  label: "Resize terminal panel",
  // The panel sits below the editor, so it grows as the pointer moves up.
  sign: -1,
  reset: DEFAULT_PANEL_HEIGHT,
  current: () => panelHeight,
  apply: (size) => {
    panelHeight = size;
    applyLayout();
  },
  commit: () => rememberSession(),
});

window.addEventListener("resize", () => {
  layoutState = reduceWorkbenchLayout(layoutState, {
    type: "viewport",
    width: window.innerWidth,
  });
  renderWorkbenchLayout("keyboard");
  applyLayout();
});

/* ── Status ───────────────────────────────────────────────────────────── */

let statusTimer: number | undefined;

function setStatus(message: string, clearAfterMs?: number): void {
  const node = el("status-dirty");
  node.textContent = message;

  if (statusTimer !== undefined) window.clearTimeout(statusTimer);
  if (clearAfterMs !== undefined) {
    statusTimer = window.setTimeout(() => {
      node.textContent = "";
    }, clearAfterMs);
  }
}

/* ── Wiring ───────────────────────────────────────────────────────────── */

editorHost.onCursorChange((line, column) => {
  el("status-position").textContent = `Ln ${line}, Col ${column}`;
  // Free when the view is hidden: `followCursor` walks an outline that is empty until
  // something asks for one.
  if (structurePopup.isOpen()) structurePanel.followCursor(line);
  // Where everyone else's cursor comes from. Cheap, and a no-op when nothing is shared.
  collabSession.publishCursor(line, column);
});

editorHost.onDirtyChange((path, dirty) => {
  const tab = tabs.find((t) => t.path === path);
  if (tab === undefined) return;

  tab.dirty = dirty;
  renderTabs();
  // This fires on every content change, not only on the transition into dirty, which makes
  // it the cheapest available "the text moved" signal. `refreshStructure` debounces it.
  refreshStructure();

  if (dirty) scheduleAutoSave(path);
  else cancelPending(path);
});

editorHost.onSaveRequested(() => void saveActive());

el("open-folder").addEventListener("click", () => void openFolder());
el("sidebar-close").addEventListener("click", () => closeSidebar("pointer"));
el("sidebar-scrim").addEventListener("click", () => closeSidebar("pointer"));
document.addEventListener("keydown", (event) => {
  if (
    event.key !== "Escape" ||
    event.defaultPrevented ||
    layoutState.sidebarMode !== "overlay" ||
    !layoutState.sidebarOpen ||
    document.querySelector("dialog[open]") !== null
  ) {
    return;
  }

  event.preventDefault();
  closeSidebar("keyboard");
});
el("panel-close").addEventListener("click", () => bottomPanel.close());
el("panel-maximize").addEventListener("click", () =>
  togglePanelMaximized("pointer"),
);
document
  .querySelector<HTMLElement>(".panel-header")
  ?.addEventListener("dblclick", (event) => {
    if ((event.target as Element).closest("button, input, select") !== null)
      return;
    togglePanelMaximized();
  });
el("terminal-new").addEventListener(
  "click",
  () => void terminalPanel().create(),
);
/*
 * Opened on pointerdown, with the event kept off `document`.
 *
 * The menu's own outside-click dismissal also listens on `document` for pointerdown, so
 * letting this through meant a second click on the chevron closed the menu and then
 * immediately reopened it - the button appeared not to toggle at all.
 */
el("terminal-profiles").addEventListener("pointerdown", (event) => {
  event.preventDefault();
  event.stopPropagation();
  openProfileLauncher(el("terminal-profiles"));
});

// Keyboard activation fires a click with no pointer behind it, and no pointerdown at all.
el("terminal-profiles").addEventListener("click", (event) => {
  if (event.detail === 0) openProfileLauncher(el("terminal-profiles"));
});
el("terminal-split").addEventListener(
  "click",
  () => void terminalPanel().split(),
);
el("terminal-kill").addEventListener("click", () =>
  terminalPanel().killActive(),
);
el("ports-refresh").addEventListener("click", () => void portsPanel.refresh());

const structuralViews = new Set(["explorer", "search"]);

for (const activity of document.querySelectorAll<HTMLButtonElement>(
  ".activity",
)) {
  // Problems moved to the bottom panel, where VS Code puts it and where the rest of the
  // output now lives. The activity button stays because it carries the error badge, which
  // is how most people notice there is anything to look at - it just opens a tab now.
  if (activity.dataset["view"] === "problems") {
    activity.addEventListener("click", () => bottomPanel.show("problems"));
    continue;
  }

  const sidebarView = activity.dataset["sidebarView"];
  if (sidebarView !== undefined && structuralViews.has(sidebarView)) {
    // Structure and Earnings retain legacy sidebar metadata for markup/automation, but
    // their dedicated listeners below open anchored shells. Routing them here as well
    // would resize the sidebar before the popup opens (and make a click do two things).
    if (activity.id === "open-structure" || activity.id === "open-earnings")
      continue;
    activity.addEventListener("click", () =>
      toggleSidebarView(sidebarView, "pointer", activity),
    );
  }
}

/* Shortcuts and the menu bar are registered together, near the foot of this file. */

/* ── Sponsored notifications ──────────────────────────────────────────── */

const settingsView = createSettingsView({
  overlayHost: document.body,
  onRequestClose: () => closePrimaryPopup("settings"),
  read: () => window.adcode.settings.read(),
  write: (id, value) => window.adcode.settings.write(id, value),
  reset: () => window.adcode.settings.reset(),
  resetMany: (ids) => window.adcode.settings.resetMany(ids),
  exportToFile: () => window.adcode.settings.exportToFile(),
  importFromFile: () => window.adcode.settings.importFromFile(),
  // The registry is built further down; this runs on a click, long after it exists.
  runCommand: (id) => commands.run(id),
  web: isWebSurface(),
  mcpConnection: () => window.adcode.memory.connection(),
});

const settingsShell = createPopupShell({
  id: "settings",
  title: "Settings",
  size: "medium",
  modal: true,
  host: popupPrimaryHost,
  content: settingsView.element,
  initialFocus: () =>
    settingsView.element.querySelector<HTMLElement>(".settings-search"),
  onRequestClose: () => closePrimaryPopup("settings"),
});
registerPrimaryPopup("settings", settingsShell, settingsView);

const settingsActivity = el<HTMLButtonElement>("open-settings");

function openSettings(input: LayoutInput = "keyboard"): void {
  openPrimaryPopup("settings", settingsShell, settingsActivity, input);
}

settingsActivity.addEventListener("click", () =>
  togglePrimaryPopup("settings", settingsShell, settingsActivity, "pointer"),
);

function openSetting(settingId: string): void {
  openSettings("keyboard");
  settingsView.openAt(settingId);
}

/* ── Breadcrumbs and symbol search (§4 Navigation) ────────────────────── */

const breadcrumbs = createBreadcrumbs({
  workspaceRoot: () => workspaceRoot,
  list: (directory) => window.adcode.workspace.list(directory),
  recentFiles: () => tabs.map((tab) => tab.path).reverse(),
  openFile: (path) => void openFile(path),
  openQuick: (seed) => quickOpen.open(seed),
  showStructure: () => {
    structurePopup.open("file");
    openPrimaryPopup(
      "structure",
      structureShell,
      el("open-structure"),
      "keyboard",
    );
  },
  goToLine: (line) => editorHost.revealLine(line),
  copyPath: (path) => void copyText(path, "Path copied"),
  revealPath: (path) => void revealInExplorer(path),
  renamePath: (path) => void renameFromBreadcrumb(path),
  comparePath: (path) => {
    void openFile(path).then(() => {
      openSourceControlWorkspace("keyboard", "editor");
      sourceControl.setActiveFile(relativePath(path));
    });
  },
});

// Between the tab strip and the editor, which is where the trail belongs: it describes the
// file the tabs chose, and it describes it to the editor below.
el("editor-area").before(breadcrumbs.element);

function refreshBreadcrumbs(): void {
  if (activePath === null) {
    breadcrumbs.update(null, "", "", 1);
    return;
  }

  if (isImagePath(activePath)) {
    breadcrumbs.update(activePath, "image", "", 1);
    return;
  }

  const text = editorHost.text(activePath);
  const name = activePath.split(/[\/]/).pop() ?? activePath;
  breadcrumbs.update(
    activePath,
    languageForFilename(name),
    text ?? "",
    editorHost.cursorLine(),
  );
}

editorHost.onCursorChange(() => refreshBreadcrumbs());
// The hints read the buffer, so an edit is what invalidates them. `styleHints` debounces.
editorHost.onDirtyChange(() => refreshStyleHints());

const symbolSearch = createSymbolSearch({
  host: document.body,
  // Plain text, not a regex: whatever the user typed is a name, and a stray bracket in it
  // should find nothing rather than throw.
  search: (pattern) => window.adcode.search.run({ pattern, isRegex: false }),
  languageFor: (path) => languageForFilename(path.split(/[\/]/).pop() ?? path),
  open: (relative, line, column) => {
    const absolute =
      workspaceRoot === null
        ? relative
        : `${workspaceRoot.replace(/[\/]+$/, "")}/${relative}`;
    void openFile(absolute).then(() => editorHost.revealPosition(line, column));
  },
  restoreFocus: () => editorHost.focus(),
});

/* ── Style hints ──────────────────────────────────────────────────────── */

const styleHints = createStyleHints({
  report: (diagnostics) => diagnosticsHost.setExternal("styles", diagnostics),

  /*
   * Find files by glob using the search that already exists.
   *
   * A brace appears in every stylesheet and an angle bracket in every template, so one
   * search per kind finds the files; the hits are deduplicated to paths because what is
   * wanted here is the list of files, not the matches inside them.
   */
  filesMatching: async (include) => {
    const pattern = include.includes("css") ? "[{]" : "<";
    const hits = await window.adcode.search.run({
      pattern,
      isRegex: true,
      include,
    });

    const paths = new Set<string>();
    for (const hit of hits) {
      paths.add(
        workspaceRoot === null
          ? hit.path
          : `${workspaceRoot.replace(/[\/]+$/, "")}/${hit.path}`,
      );
    }
    return [...paths];
  },

  readFile: async (path) =>
    (await window.adcode.files.read(path))?.text ?? null,
  displayPath: (path) => relativePath(path) ?? path,
});

function refreshStyleHints(): void {
  if (activePath === null) {
    styleHints.refresh(null, "", "");
    return;
  }

  if (isImagePath(activePath)) {
    styleHints.refresh(null, "", "");
    return;
  }

  const name = activePath.split(/[\/]/).pop() ?? activePath;
  styleHints.refresh(
    activePath,
    languageForFilename(name),
    editorHost.text(activePath) ?? "",
  );
}

/* ── Debugging (§4 Language) ──────────────────────────────────────────── */

const debugView = createDebugView({
  host: document.body,
  resume: () => void window.adcode.debug.resume(),
  stepOver: () => void window.adcode.debug.stepOver(),
  stepInto: () => void window.adcode.debug.stepInto(),
  stepOut: () => void window.adcode.debug.stepOut(),
  stop: () => void window.adcode.debug.stop(),
  scopes: (frameId) => window.adcode.debug.scopes(frameId),
  properties: (objectId) => window.adcode.debug.properties(objectId),
  openAt: (path, line) => {
    void openFile(path).then(() => editorHost.revealLine(line));
  },
  displayPath: (path) => relativePath(path) ?? path,
});

editorHost.onBreakpointToggle((path, line) => {
  void window.adcode.debug.toggleBreakpoint(path, line).then((all) => {
    editorHost.setBreakpoints(all);
  });
});

window.adcode.debug.onState((state) => {
  debugView.render(state);
  // The console has to know which frame to evaluate in, and whether anything can be.
  debugConsole.setState(state);
  // A program stopped at a breakpoint is the clearest "do not interrupt" the editor has.
  releaseNotice.setDebugActive(
    state.state === "running" || state.state === "paused",
  );

  // The band on the paused line follows the top frame, which is where execution actually is.
  const top = state.state === "paused" ? state.frames[0] : undefined;
  editorHost.setPausedLine(top?.path ?? null, top?.line ?? null);

  if (state.state === "failed") setStatus(state.message, 6000);
});

void window.adcode.debug
  .breakpoints()
  .then((all) => editorHost.setBreakpoints(all));

/**
 * Start debugging whatever is open.
 *
 * Refuses rather than guessing when there is no file: a debugger that starts *something*
 * when you press F5 with nothing open is a debugger you stop trusting.
 */
async function startDebugging(): Promise<void> {
  if (activePath === null) {
    setStatus("Open a file to debug.", 3000);
    return;
  }

  const name = activePath.split(/[\/]/).pop() ?? activePath;
  await window.adcode.debug.start(activePath, languageForFilename(name));
}

window.adcode.settings.onChanged((values) => applySettings(values));

/* ── Auto-save and crash recovery (§4) ────────────────────────────────── */

/** A draft is a safety net, so it is written sooner and more often than a save. */
const DRAFT_MS = 800;

const pendingSaves = new Map<string, number>();
const pendingDrafts = new Map<string, number>();

function cancelPending(path: string): void {
  const save = pendingSaves.get(path);
  if (save !== undefined) window.clearTimeout(save);
  pendingSaves.delete(path);

  const draft = pendingDrafts.get(path);
  if (draft !== undefined) window.clearTimeout(draft);
  pendingDrafts.delete(path);
}

/**
 * Save shortly after typing stops, and keep a draft in the meantime.
 *
 * The draft is written whether or not auto-save is on, because §4 lists the two as
 * separate settings: someone who saves by hand still wants their work back after a crash.
 */
function scheduleAutoSave(path: string): void {
  cancelPending(path);

  if (editorHost.isReadOnly(path)) return;

  pendingDrafts.set(
    path,
    window.setTimeout(() => {
      pendingDrafts.delete(path);
      const text = editorHost.text(path);
      if (text !== null && editorHost.isDirty(path))
        window.adcode.history.draft(path, text);
    }, DRAFT_MS),
  );

  if (settingsValues["adcode.session.autoSave"] !== true) return;

  pendingSaves.set(
    path,
    window.setTimeout(() => {
      pendingSaves.delete(path);
      void savePath(path);
    }, autoSaveDelayMs(settingsValues)),
  );
}

/**
 * Offer back anything that was unsaved when the editor last stopped.
 *
 * Nothing is written without asking. A draft that matches what is on disk is dropped
 * silently - it was saved before the exit, and prompting about it would be noise.
 */
async function offerRecovery(): Promise<number> {
  const drafts = await window.adcode.history.drafts();
  if (drafts.length === 0) return 0;

  let offered = 0;

  for (const draft of drafts) {
    let onDisk: string | null = null;
    try {
      onDisk = (await window.adcode.files.read(draft.path)).text;
    } catch {
      // The file may have been deleted; the draft is then the only copy there is.
    }

    if (onDisk === draft.text) {
      window.adcode.history.clearDraft(draft.path);
      continue;
    }

    offered += 1;

    notifications.show({
      title: "Unsaved work recovered",
      body: `${basename(draft.path)} had unsaved changes when ADCode last closed.`,
      actions: [
        {
          label: "Restore",
          run: () => {
            void openFile(draft.path).then(() => {
              editorHost.replaceText(draft.path, draft.text, {
                keepDirty: true,
              });
              setStatus("Restored - save to keep it.", 4000);
            });
          },
        },
        {
          label: "Discard",
          run: () => window.adcode.history.clearDraft(draft.path),
        },
      ],
    });
  }

  return offered;
}

/* ── The checks (§4, made askable) ────────────────────────────────────── */

/**
 * Run a text check over every editor that is open, not the whole workspace.
 *
 * The passive versions of these - `todoHighlight`, `spellCheck` - decorate the buffer you
 * are looking at, and matching that scope keeps the command honest about what it examined.
 * A project-wide sweep needs a main-process walk with cancellation and progress, and
 * pretending a five-file scan is one would be worse than not offering it.
 */
function scanOpenEditors(
  collect: (
    path: string,
    languageId: string,
    text: string,
  ) => readonly Diagnostic[],
): readonly Diagnostic[] {
  const found: Diagnostic[] = [];

  for (const tab of tabs) {
    const text = editorHost.text(tab.path);
    if (text === null) continue;

    found.push(
      ...collect(tab.path, languageForFilename(basename(tab.path)), text),
    );
  }

  return found;
}

/**
 * Publish a check's findings and say what they came to.
 *
 * `setExternal` rather than a panel of its own: findings belong beside the compiler's, they
 * survive the next diagnostics pass because the host merges by source, and running a check
 * that now finds nothing clears the rows the last one left behind.
 */
function reportCheck(
  source: string,
  spec: CheckSpec,
  found: readonly Diagnostic[],
): void {
  diagnosticsHost.setExternal(`check:${source}`, found);
  if (found.length > 0) bottomPanel.show("problems");
  setStatus(messageFor(spec, found.length), 5000);
}

/** The two style checks, which read the whole project and so have to be awaited. */
async function runStyleCheck(
  which: "unused" | "missing",
  spec: CheckSpec,
  wrongFile: string,
): Promise<void> {
  if (activePath === null) {
    setStatus(wrongFile, 3000);
    return;
  }

  const name = basename(activePath);
  const languageId = languageForFilename(name);
  const applies =
    which === "unused"
      ? languageId === "css" || languageId === "scss" || languageId === "less"
      : /^(html|xml|handlebars|razor|vue|svelte|astro|javascript|typescript|javascriptreact|typescriptreact)$/.test(
          languageId,
        );

  // Saying "nothing found" about a file the check cannot look at would be true and
  // useless. Say which file it wants instead.
  if (!applies) {
    setStatus(wrongFile, 4000);
    return;
  }

  setStatus(`Checking ${name}…`, 2000);
  const found = await styleHints.check(
    which,
    activePath,
    languageId,
    editorHost.text(activePath) ?? "",
  );
  if (found.length > 0) bottomPanel.show("problems");
  setStatus(messageFor(spec, found.length), 5000);
}

/** What "Check for Updates" says, given what the updater knows. */
function updateMessage(
  status: UpdateStatus | null,
  version: string | null,
): string {
  const current =
    version === null ? "the latest version" : `the latest version (${version})`;

  if (status === null)
    return "Could not reach the update service. Try again shortly.";

  switch (status.state) {
    case "idle":
      return "The update check has not run yet.";
    case "available":
      return status.source === "store" ? `ADCode ${status.version} is out. Click Update available to check Microsoft Store.` : `ADCode ${status.version} is out. Click Update available to download it.`;
    case "ready":
      return status.restartable === true
        ? `Version ${status.version} is ready - choose Restart to update in the status bar, or it installs when you close ADCode.`
        : `Version ${status.version} is ready - choose Close to update in the status bar, or close ADCode when you are ready.`;
    case "downloading":
      return status.percent === undefined
        ? "Downloading an update…"
        : `Downloading an update - ${Math.round(status.percent)}%.`;
    case "checking":
      return "Checking for updates…";
    case "failed":
      return "The update check failed. Your copy of ADCode is unaffected.";
    case "unsupported":
      return "This build updates through however you installed it, not from inside ADCode.";
    default:
      return `You are on ${current}.`;
  }
}

/** One line of a buffer, trimmed, for a Problems row that has to fit on one. */
function lineAt(text: string, line: number): string {
  const found = (text.split(/\r?\n/)[line - 1] ?? "").trim();
  return found.length > 120 ? `${found.slice(0, 117)}…` : found;
}

/** A saved-at stamp, as a person reads it. */
function localVersionLabel(savedAt: string): string {
  const when = new Date(savedAt);
  if (Number.isNaN(when.getTime())) return savedAt;

  return when.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/* ── Session (§4) ─────────────────────────────────────────────────────── */

let sessionReady = false;
const isIdeWindow = window.location.hash === "#/ide";

/**
 * Which frame this window wears.
 *
 * The web version's frame - the icon rail, the sidebar card, the chat tabs - is worn by the
 * desktop app's Vibe window as well; the Code window keeps the desktop chrome it has always
 * had. `<html data-frame="web">` is the one place that decides: `usesWebFrame()` answers from
 * it, `styles/webFrame.css` keys every rule on it, and it is set here, before anything is
 * built, so the DOM made for the frame and the CSS drawn for it cannot disagree. The web sets
 * the same attribute for itself when it boots (`boot.ts`); setting it twice is setting it once.
 */
if (!isIdeWindow) document.documentElement.dataset["frame"] = "web";
markLowEndDevice();

/** Record the folder and the open editors, so the next launch can reopen them. */
function rememberSession(): void {
  if (!sessionReady) return;

  window.adcode.session.save({
    root: workspaceRoot,
    // Historical revisions are views, not files; reopening one on launch would show a
    // tab whose content came from a commit the user has probably forgotten opening.
    openFiles: tabs
      .filter((tab) => !editorHost.isReadOnly(tab.path))
      .map((tab) => tab.path),
    activeFile:
      activePath !== null && !editorHost.isReadOnly(activePath)
        ? activePath
        : null,
    layout: {
      sidebarWidth,
      panelHeight,
      sidebarView: layoutState.activeSidebarView,
    },
    // localStorage is the fast path, but it is per-renderer-partition: a cleared or
    // fresh partition forgot Vibe and reopened in Code. The session file is the backup.
    workspaceMode: assistantDock?.mode() ?? (document.body.dataset["workspaceMode"] === "code" ? "code" : "vibe"),
  });
}

/* ── Source control and search (§4) ───────────────────────────────────── */

const absolutePath = (relativePath: string): string => {
  if (workspaceRoot === null) return relativePath;
  const separator = workspaceRoot.includes("\\") ? "\\" : "/";
  return `${workspaceRoot}${separator}${relativePath.split("/").join(separator)}`;
};

/** A workspace-relative path, which is the only shape the git bridge accepts. */
const relativePath = (absolute: string): string | null => {
  if (workspaceRoot === null) return null;

  const root = workspaceRoot.replace(/[\/]+$/, "");
  const normalise = (value: string): string => value.split("\\").join("/");

  const normalisedRoot = normalise(root);
  const normalisedPath = normalise(absolute);

  if (!normalisedPath.startsWith(`${normalisedRoot}/`)) return null;
  return normalisedPath.slice(normalisedRoot.length + 1);
};

/* Git's heavyweight actions report here rather than into the status bar's corner. */
const gitResultDialog = createResultDialog(document.body);

/**
 * An action that will not run, reported where it cannot be missed.
 *
 * The shape `gitResultDialog.show({ action, ok: false, message })` was already the idiom
 * for a refusal here; naming it lets panels that are not about git take a refusal channel
 * without taking git's whole result type. What it is *not* is `notify` - the status bar
 * is for news, and a four-second span in the corner is not where you answer somebody who
 * just pressed a button.
 */
const refuse = (action: string, message: string): void =>
  gitResultDialog.show({ action, ok: false, message });

/* Anything that destroys work asks first, through here. */
const confirmDialog = createConfirmDialog(document.body);

/*
 * Questions from the main process - turning on automatic AI edits, allowing an external
 * tool call - drawn here, themed, instead of in a white native Windows box.
 */
let mainConfirmId: string | null = null;
window.adcode.dialogs.onConfirmRequest((id, request) => {
  mainConfirmId = id;
  void confirmDialog.choose(request).then((choice) => {
    if (mainConfirmId === id) mainConfirmId = null;
    window.adcode.dialogs.answerConfirm(id, choice === "confirm" ? true : choice === "alternate" ? "alternate" : false);
  });
});
window.adcode.dialogs.onConfirmCancel((id) => {
  if (mainConfirmId === id) confirmDialog.cancel();
});

/* The replacement for `window.prompt`, which Electron does not implement. */
const promptDialog = createPromptDialog(document.body);

/**
 * Feedback, from the button beside the command centre.
 *
 * The dialog does the round trip itself so it can stay open and show why a send failed;
 * the toast here only fires on success, once there is a report id to point at.
 */
const reportDialog = createReportDialog(
  document.body,
  async (input) => {
    const result = await window.adcode.support.submitReport(input);
    if (result.ok) setStatus("Thanks - your report was sent.", 5000);
    return result;
  },
  (maxChars) => window.adcode.debugLog.summary(maxChars),
);

/*
 * Anything this window throws goes to the debug log, so "it just stopped working" can be
 * sent with Help > Report a Problem instead of reproduced over a call. Main redacts and
 * rate-limits; this only says what happened and where.
 */
window.addEventListener("error", (event) => {
  const where = event.filename ? ` (${event.filename.split("/").pop()}:${event.lineno})` : "";
  window.adcode.debugLog.record("error", "window", `${event.message}${where}`);
});
window.addEventListener("unhandledrejection", (event) => {
  const reason: unknown = event.reason;
  window.adcode.debugLog.record("error", "promise", reason instanceof Error ? reason.stack ?? reason.message : String(reason));
});

el<HTMLButtonElement>("report-toggle").addEventListener("click", () =>
  reportDialog.open(),
);

/* The account button beside it, and the panel it opens. */
const accountMenu = createAccountMenu(
  el<HTMLButtonElement>("account-toggle"),
  document.body,
  confirmDialog,
);

/*
 * The welcome, on a machine that has not had one.
 *
 * After the account menu exists, because the tour's last step hands off to it rather than
 * signing anybody in itself. Awaited against the main process rather than a local flag:
 * the answer lives in `userData`, so a reinstall over the same profile does not re-run it
 * and a genuinely fresh install does.
 *
 * Every step is skippable and the sheet is dismissible. First launch is promised to have
 * no account and no wall (§8.4), and a tour you must finish before the editor works would
 * be exactly that wall.
 *
 * The pin card below is the one thing allowed to follow it. Its delay is long enough that
 * the card reads as a separate thought rather than the tail of the tour's closing
 * animation, and short enough that it is still obviously about the app that just opened -
 * the same reasoning behind the 900ms the sheet itself waits for.
 */
const accountGate = createAccountGate(accountMenu, () => {}, window.adcode.platform.info().then((info) => info.accountGate !== false));
// Over everything, the sign-in gate included: a banned account sees why, and how to appeal.
mountAccountBan();
const PIN_PROMPT_DELAY_MS = 1_200;

const pinPromptCard = createPinPromptCard(document.body);

/**
 * The one-time notice that sponsored cards and partner notifications are on (2.5.1 turns them
 * on; `ads/adPartnerNotice.ts`). After the pin card, and it waits while any card holds the corner.
 */
const AD_PARTNER_NOTICE_DELAY_MS = 6_000;
const adPartnerNotice = createAdPartnerNotice(document.body, {
  read: () => window.adcode.settings.read() as Promise<Record<string, unknown>>,
  write: (id, value) => window.adcode.settings.write(id, value),
  openSetting: (id) => openSetting(id),
});

/** 2.6.3: Help improve ADCode now sends what went wrong, linked to the account - said once (privacy/usageSignalsNotice.ts). */
const usageSignalsNotice = createUsageSignalsNotice(document.body, {
  read: () => window.adcode.settings.read() as Promise<Record<string, unknown>>,
  write: (id, value) => window.adcode.settings.write(id, value),
});

const onboarding = createOnboardingSheet({
  invite: () =>
    window.adcode.referrals.checkClipboard().then(
      (found) => (found.claimed ? { inviterName: found.inviterName } : null),
      () => null,
    ),
  aiReady: () => window.adcode.ai.status().then((status) => status.ready),
  build: (idea, send) => buildFromIdea(idea, send),
  openFolder: () => void openFolder(),
  openAllProviders: () => openIndependentConnect("pointer"),
  openAdSettings: () => openSetting("adcode.ads.frequency"),
  ...(isWebSurface() ? {} : { moveIn: () => commands.run("onboarding.moveIn") }),
  complete: () => finishWelcome(),
});

/**
 * The welcome is over, however it ended: recorded, and the cards that wait for it may come.
 *
 * Every way out of the tour ends here - Skip, Escape, and Start coding - so this is the one
 * place that knows the modal is gone and the taskbar is visible again. It fires twice on the
 * Skip path, which is why `offer` is idempotent.
 */
function finishWelcome(): void {
  window.adcode.onboarding.complete().catch(() => undefined);
  offerCornerCards();
}

/**
 * The one-time corner cards: the pin card, the sponsored-cards notice, the usage-signals notice.
 *
 * Somebody new is in their calm start (onboarding/calmStart.ts) and gets none of them yet. The
 * usage-signals card announces a 2.6.3 change, which is not news to them, so it is marked seen;
 * the sponsored-cards notice comes once the quiet half hour is over, before any partner
 * notification; the pin card waits for a later launch. Everybody else gets them as before, one
 * after another - each waits while another holds the corner.
 */
function offerCornerCards(): void {
  const left = calmRemaining(Date.now());
  if (left > 0) {
    try { localStorage.setItem(USAGE_SIGNALS_NOTICE_KEY, String(Date.now())); } catch { /* Told once more, later. */ }
    window.setTimeout(() => adPartnerNotice.offer(), left + 1_000);
    return;
  }
  window.setTimeout(() => pinPromptCard.offer(), PIN_PROMPT_DELAY_MS);
  window.setTimeout(() => adPartnerNotice.offer(), AD_PARTNER_NOTICE_DELAY_MS);
  // After the sponsored-cards notice: it waits while any card holds the corner.
  window.setTimeout(() => usageSignalsNotice.offer(), AD_PARTNER_NOTICE_DELAY_MS + 1_000);
}

/*
 * The web version's welcome is its sign-in screen (web/gate.ts): "What do you want to build?"
 * is asked there, before signing in, and the answer is carried across in this tab. So the app
 * opens building it - no sheet asking the same question again over a chat that asks it a third
 * time. Without an idea, the empty chat is the welcome: it has the same box and the same ideas.
 */
const gateIdea = isWebSurface() ? takeGateIdea() : null;
async function buildGateIdea(idea: string): Promise<void> {
  const ready = await window.adcode.ai.status().then((status) => status.ready, () => false);
  await buildFromIdea(idea, ready);
}
function welcomeOnWeb(): void {
  window.adcode.milestones.record(gateIdea === null ? "welcome_skipped" : "welcome_done");
  finishWelcome();
  if (gateIdea !== null) void buildGateIdea(gateIdea);
}

/**
 * From an idea to a running first build.
 *
 * With no folder open, a project is made for the idea in Documents/ADCode Projects and
 * opened. Then the idea goes to the assistant - sent when a model is ready, waiting in the
 * composer when it is not, where the connect nudge says the one thing left to do.
 */
async function buildFromIdea(idea: string, send: boolean): Promise<void> {
  const created = workspaceRoot === null && (await createProjectForIdea(idea));
  const prompt = firstBuildPrompt(idea, created);
  if (send) chat.ask(prompt);
  else chat.draft(prompt);
}

/** A new folder for the idea in Documents/ADCode Projects, opened. False if it could not be made. */
async function createProjectForIdea(idea: string): Promise<boolean> {
  try {
    const opened = await window.adcode.workspace.createProject(idea);
    if (opened === null) return false;
    await adoptWorkspace(opened);
    window.adcode.milestones.record("project_created");
    setStatus(`New project: ${opened.name} - in Documents › ADCode Projects`, 8000);
    return true;
  } catch (error) {
    setStatus(`Could not make a project folder: ${error instanceof Error ? error.message : String(error)}`, 8000);
    return false;
  }
}

/**
 * Move in, with this window's services: the palette, the welcome area and an empty history
 * all open the same popup. Nothing is imported until the person presses a button in it.
 */
function openMoveInDialog(): void {
  openMoveIn({
    selectProvider: (providerId) => connectView.select(providerId),
    runInTerminal: (command) => { void runInTerminal(command); },
    write: (id, value) => window.adcode.settings.write(id, value),
    openFolder: (folder) => void openProjectFolder(folder),
    showConversations: () => chat.showConversations(),
    openApps: () => openPlugins("apps"),
    currentProject: () => workspaceRoot,
  });
}

/** The welcome tour for whoever it is for; `after` runs once it ends, however it ends. */
function openWelcomeTour(returning: boolean, after: () => void): void {
  createWelcomeTour({
    returning,
    selectProvider: (providerId) => connectView.select(providerId),
    runInTerminal: (command) => { void runInTerminal(command); },
    write: (id, value) => window.adcode.settings.write(id, value),
    openApps: () => openPlugins("apps"),
    showConversations: () => chat.showConversations(),
    done: after,
  }).open();
}
// The web version has no CLIs or session files to bring in, so the tour is the desktop's.
const tourFor = (): Promise<"new" | "returning" | "done"> => (isWebSurface() ? Promise.resolve("done" as const) : window.adcode.onboarding.tour().catch(() => "done" as const));
void showFirstOnboarding(accountGate, {
  completed: () => window.adcode.onboarding.completed(),
  /*
   * Somebody new: sign-in, then on the desktop the tour, then the app - and a quiet half hour
   * (calmStart.ts). The "What do you want to build?" sheet no longer opens by itself: it asked
   * what the empty chat right behind it asks too, and it was one modal too many on top of the
   * tour (2026-11-24). It is still in the palette as Show Welcome.
   */
  open: () => {
    markFirstWelcome(Date.now());
    if (isWebSurface()) { welcomeOnWeb(); return; }
    void tourFor().then((who) => { if (who === "new") openWelcomeTour(false, () => finishWelcome()); else finishWelcome(); });
  },
}).then((shown) => {
  if (!shown) {
    // Welcomed in this browser before, signed out, and typed an idea on the way back in.
    if (gateIdea !== null) void buildGateIdea(gateIdea);
    // Welcomed before 2.6: the tour once, for what did not exist then. Ending it records that.
    void tourFor().then((who) => { if (who === "returning") openWelcomeTour(true, () => { void window.adcode.onboarding.complete().catch(() => undefined); }); });
    // Already welcomed, so nothing is about to cover the corner. This is the path the
    // second ask arrives on; main decides whether this launch is one of the two.
    offerCornerCards();
    return;
  }

}).catch(() => undefined);

/**
 * Who this window is signed in as, in the status bar after the version.
 *
 * Hidden entirely while anonymous rather than shown as "Not signed in". Anonymous is the
 * normal state - you earn from first launch with no sign-up - so a permanent reminder that
 * you have not signed in would be nagging about something that is working as designed.
 *
 * The whole address, not a truncation. It is there to answer "which account is this
 * machine's earnings going to", and `d…@gmail.com` does not answer it.
 */
async function refreshAccountLabel(): Promise<void> {
  const node = el<HTMLButtonElement>("status-account");

  let state;
  try {
    state = await window.adcode.account.status();
  } catch {
    node.hidden = true;
    return;
  }

  if (state.state !== "linked") {
    node.hidden = true;
    node.textContent = "";
    return;
  }

  // The email, or the display name when the provider gave no address - GitHub accounts
  // with a private email are the case, and the name is better than nothing there.
  const label = state.email ?? state.displayName;
  if (label === null) {
    node.hidden = true;
    return;
  }

  node.hidden = false;
  node.textContent = label;
  node.title = `Signed in as ${label}${state.providers.length > 0 ? ` via ${state.providers.join(", ")}` : ""}`;
  node.setAttribute("aria-label", node.title);
}

el("status-account").addEventListener("click", () =>
  el("account-toggle").click(),
);

// The status bar follows the account rather than being set once: linking happens in a
// popover that this corner knows nothing about, and a corner that only updated on launch
// would go on saying nothing until the next restart.
window.adcode.account.onChanged(() => void refreshAccountLabel());

const missingRuntimeDialog = createMissingRuntimeDialog(document.body);

/* ── Keyboard shortcuts ───────────────────────────────────────────────── */

/**
 * The user's rebound shortcuts, mirrored in the renderer.
 *
 * Kept as a plain value rather than fetched on demand because the keydown handler reads it
 * on every keystroke in the window - an await there would put IPC latency between a key and
 * what it does, which §7 does not allow. The main process owns the file and broadcasts every
 * change, so this can only be stale for the length of one IPC round trip.
 */
let bindingOverrides: BindingOverrides = {};

/** Every command and the shortcut it currently answers to. */
/** On the web, chords the browser keeps (Ctrl+N, Ctrl+W, Ctrl+T...) move to Alt; the person's own still win. */
const surfaceDefaults: BindingOverrides = isWebSurface() ? webShortcutOverrides(resolveBindings({})) : {};

const currentBindings = (): ReturnType<typeof resolveBindings> =>
  resolveBindings({ ...surfaceDefaults, ...bindingOverrides });

const shortcutsDialog = createShortcutsDialog(document.body, {
  bindings: currentBindings,
  platform: () => platform,
  setChord: (command, chord) => window.adcode.keybindings.write(command, chord),
  resetChord: (command) => window.adcode.keybindings.reset(command),
});

/** One safe dispatcher shared by All Features, universal search, and the Guide. */
function runFeatureAction(action: FeatureAction): void {
  if (action.kind === "command") {
    if (!commands.has(action.command)) {
      setStatus(`Nothing is bound to ${action.command} yet.`, 3000);
      return;
    }
    commands.run(action.command);
    return;
  }

  /*
   * A switch flips where it was found.
   *
   * Sending somebody to the Settings screen to tick a box they were already looking at is
   * the behaviour that made the catalogue feel like a table of contents for a settings
   * screen. The confirmation matters as much as the flip: it is how a reader knows which
   * way it went without hunting for the row.
   */
  if (action.kind === "toggle") {
    const setting = getSetting(action.settingId);
    const next = settingsValues[action.settingId] !== true;

    void window.adcode.settings.write(action.settingId, next).then((values) => {
      applySettings(values);
      setStatus(
        `${setting?.label ?? action.settingId} turned ${next ? "on" : "off"}.`,
        3000,
      );
    });
    return;
  }

  openSetting(action.settingId);
}

function openFeature(entryId: string): void {
  const feature = featureFor(entryId);
  const action = feature?.actions.find(
    (candidate) =>
      candidate.kind !== "command" || commands.has(candidate.command),
  );
  if (action === undefined) {
    setStatus("This feature is not available in this window.", 3000);
    return;
  }
  runFeatureAction(action);
}

/**
 * The guide.
 *
 * `platform` is read through a closure rather than captured, because it is declared further
 * down this file and this runs at module evaluation - the same reason the shortcuts dialog
 * above takes a function.
 */
const helpGuide = createHelpGuide({
  host: document.body,
  openSetting,
  openFeature,
  formatShortcut: (accelerator) => formatAccelerator(accelerator, platform),
});

/**
 * Take on a new set of overrides.
 *
 * Three surfaces have to move together or the feature is a lie: the drawn menu bar's
 * printed accelerators, the dialog's own list, and the keydown handler's matching. The
 * native menu is rebuilt by the main process, which owns the accelerator registration.
 */
function applyKeybindings(overrides: BindingOverrides): void {
  bindingOverrides = overrides;

  void refreshMenuRecents();
  shortcutsDialog.refresh();
}

window.adcode.keybindings.onChanged((overrides) => applyKeybindings(overrides));

/**
 * Run a command in the terminal, after checking the program it needs is there.
 *
 * Every route to running a file goes through here - the status-bar button, the Terminal
 * menu, and the keyboard shortcut - so there is one answer to "what happens when Python is
 * missing" rather than three that drift apart.
 *
 * The check is skipped silently for anything ADCode has no entry for, and the user can
 * always overrule it. `findExecutable` can be wrong about a program installed somewhere
 * only the user's shell profile knows about, and refusing to run on the strength of our own
 * guess would be worse than the error message this exists to replace.
 */
async function runInTerminal(command: string): Promise<void> {
  const word = commandWordOf(command);

  if (word !== null) {
    let runtime = null;
    try {
      runtime = await window.adcode.runtime.check(word);
    } catch {
      // A failed check is not a reason to refuse to run something.
    }

    if (runtime !== null && !runtime.found) {
      const choice = await missingRuntimeDialog.ask(runtime, command);

      if (choice === "cancel") return;

      if (choice === "install") {
        await window.adcode.runtime.openInstall(runtime.id);
        setStatus(
          `Opened the ${runtime.label} download page in your browser.`,
          6000,
        );
        return;
      }

      if (choice === "copy") {
        await window.adcode.clipboard.writeText(runtime.install ?? "");
        setStatus("Install command copied. Paste it into a terminal.", 6000);
        return;
      }
    }
  }

  const panel = terminalPanel();
  if (!panel.isOpen()) await panel.toggle();
  if (panel.count() === 0) await panel.create();

  panel.send(command);
}

const treeMenu = createContextMenu(document.body);
attachContextMenuDismissal(treeMenu, () => (menuRow ?? editorHost).focus());

/**
 * The shell launcher on the terminal panel's split button.
 *
 * Its own menu rather than the tree's, because dismissing it should return focus to the
 * terminal - the tree's dismissal aims at whichever row was last right-clicked, which in
 * the panel is a row nobody touched.
 */
const panelMenu = createContextMenu(document.body);
attachContextMenuDismissal(panelMenu, () => (terminal ?? editorHost).focus());

/**
 * Open the profile launcher under `anchor`.
 *
 * Anchored to the button rather than to the pointer, so it reads as that button's menu and
 * appears in the same place whether it was opened by mouse or by keyboard.
 */
function openProfileLauncher(anchor: HTMLElement): void {
  if (panelMenu.isOpen()) {
    panelMenu.close();
    return;
  }

  const nodes: ContextMenuNode[] =
    terminalProfiles.length === 0
      ? [{ label: "No shells detected", run: () => undefined, disabled: true }]
      : terminalProfiles.map((profile) => ({
          label: profile.label,
          run: () => {
            // Picking a shell also makes it what the plain "+" opens, so a second one of
            // the same kind is one click rather than two.
            defaultProfileId = profile.id;
            return terminalPanel().create({ profileId: profile.id });
          },
        }));

  const rect = anchor.getBoundingClientRect();
  anchor.setAttribute("aria-expanded", "true");
  panelMenu.open(
    rect.left,
    rect.bottom + 2,
    [{ kind: "heading", label: "New Terminal" }, ...nodes],
    () => anchor.setAttribute("aria-expanded", "false"),
  );
}

/**
 * A palette command per detected shell.
 *
 * Registered here rather than declared in `menuModel.ts` because which shells exist is
 * decided by what is installed on the machine, and that model is also what macOS builds a
 * *native* menu from - a hardcoded row for a shell that is not there would be a menu item
 * that silently does nothing.
 */
function registerProfileCommands(): void {
  for (const profile of terminalProfiles) {
    // The id is derived from the profile's own id, so "git-bash" becomes a well-formed
    // dotted command rather than one carrying a dash into the registry.
    const suffix = profile.id.replace(/-(.)/g, (_, c: string) =>
      c.toUpperCase(),
    );

    commands.register({
      id: `terminal.newProfile.${suffix}`,
      title: `New Terminal: ${profile.label}`,
      run: () => {
        defaultProfileId = profile.id;
        return terminalPanel().create({ profileId: profile.id });
      },
    });
  }
}

const sourceControl = createSourceControlPanel({
  onStatus: paintGitBadge,
  onRequestClose: () => closePrimaryPopup("source-control"),
  openFile: (path) => void openFile(absolutePath(path)),
  workspaceRoot: () => workspaceRoot,
  notify: (text) => setStatus(text, 4000),
  reportResult: (result) => gitResultDialog.show(result),
  promptFor: (request) => promptDialog.ask(request),
  openCommitDiff: (ref, shortHash, path) =>
    void openCommitDiff(ref, shortHash, path),
  restoreFile: (ref, shortHash, path) =>
    restoreFileFromCommit(ref, shortHash, path),
  openRevision: (path, ref, shortHash) =>
    void openRevision(path, ref, shortHash),
  openLocalVersion: (path, id, savedAt) =>
    void openLocalVersion(path, id, savedAt),
  absolutePath,
});

let sourceControlRestoreFocus: "launcher" | "editor" = "launcher";

const sourceControlShell = createPopupShell({
  id: "source-control",
  title: "Source Control",
  size: "workspace",
  modal: true,
  host: popupPrimaryHost,
  content: sourceControl.element,
  initialFocus: () =>
    sourceControl.element.querySelector<HTMLElement>(".scm-message"),
  onRequestClose: () => closePrimaryPopup("source-control"),
  onClosed: () => {
    if (sourceControlRestoreFocus === "editor" && popupLayerState.primary === null) editorHost.focus();
  },
});

registerPrimaryPopup("source-control", sourceControlShell, {
  shown() {
    void sourceControl.refresh();
  },
  hidden() {},
}, {
  restoreShellFocus: () => sourceControlRestoreFocus === "launcher",
});

const sourceControlActivity = document.querySelector<HTMLButtonElement>(
  '.activity[data-view="scm"]',
);
if (sourceControlActivity === null)
  throw new Error("missing element: source-control activity");

function paintGitBadge(status: GitStatusView | null): void {
  projectContext?.refresh();
  const projectBranch = document.getElementById("project-toolbar-branch");
  if (projectBranch) projectBranch.textContent = status?.branch ?? "Source control";
  const badge = document.getElementById("git-badge");
  const launcher = document.querySelector<HTMLButtonElement>('.activity[data-view="scm"]');
  if (!badge || !launcher) return;
  const count = status?.isRepo ? new Set(status.entries.map((entry) => entry.path)).size : 0;
  badge.hidden = count === 0;
  badge.textContent = count > 99 ? "99+" : String(count);
  const label = count > 0
    ? `Source control: ${count} uncommitted ${count === 1 ? "file" : "files"}`
    : "Source control";
  launcher.setAttribute("aria-label", label);
  launcher.title = `${label} (Ctrl+Shift+G)`;
}

let gitBadgeRefreshing = false;
async function refreshGitBadge(): Promise<void> {
  if (workspaceRoot === null) { paintGitBadge(null); return; }
  if (gitBadgeRefreshing) return;
  const root = workspaceRoot;
  gitBadgeRefreshing = true;
  try {
    const status = await window.adcode.git.status();
    if (root === workspaceRoot) paintGitBadge(status);
  } catch {
    if (root === workspaceRoot) paintGitBadge(null);
  } finally {
    gitBadgeRefreshing = false;
  }
}
// Also notice commits and edits made outside the editor while the Git popup is closed.
setInterval(() => { if (!document.hidden) void refreshGitBadge(); }, 5000);
window.addEventListener("focus", () => void refreshGitBadge());
void refreshGitBadge();

function openSourceControlWorkspace(
  input: LayoutInput,
  restoreFocus: "launcher" | "editor" = input === "pointer"
    ? "launcher"
    : "editor",
): void {
  const launcher = sourceControlActivity;
  if (launcher === null) return;
  sourceControlRestoreFocus = restoreFocus;
  openPrimaryPopup(
    "source-control",
    sourceControlShell,
    launcher,
    input,
  );
}

sourceControlActivity.addEventListener("click", () => {
  if (sourceControlShell.isOpen()) closePrimaryPopup("source-control");
  else openSourceControlWorkspace("pointer");
});

/** Open a locally kept version of a file, read-only. §4's local file history. */
async function openLocalVersion(
  path: string,
  id: string,
  savedAt: string,
): Promise<void> {
  const text = await window.adcode.history.read(path, id);
  if (text === null) {
    setStatus("That local version is no longer on disk.", 3000);
    return;
  }

  const when = new Date(savedAt);
  const label = Number.isNaN(when.getTime())
    ? savedAt
    : when.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });

  const key = `adcode-local:${id}:${path}`;
  const name = `${basename(path)} @ ${label}`;

  if (tabs.some((tab) => tab.path === key)) {
    activateTab(key);
    return;
  }

  editorHost.open(key, text, languageForFilename(path));
  editorHost.setReadOnly(key, true);
  tabs.push({ path: key, name, dirty: false, kind: "text" });
  activateTab(key);
}

/**
 * Open a file as it was at a commit, read-only.
 *
 * §4's file timeline is only useful if a row leads somewhere. Historical revisions are
 * kept in their own tabs, keyed by hash, so opening one never shadows the working copy.
 */
async function openRevision(
  path: string,
  ref: string,
  shortHash: string,
): Promise<void> {
  const text = await window.adcode.git.showFile(ref, path);
  if (text === null) {
    setStatus("That revision has no copy of this file.", 3000);
    return;
  }

  const name = `${basename(path)} @ ${shortHash}`;
  const key = `adcode-revision:${shortHash}:${path}`;

  if (tabs.some((tab) => tab.path === key)) {
    activateTab(key);
    return;
  }

  editorHost.open(key, text, languageForFilename(path));
  editorHost.setReadOnly(key, true);
  tabs.push({ path: key, name, dirty: false, kind: "text" });
  activateTab(key);
}

/**
 * Show what one commit did to one file, as a diff.
 *
 * The diff rather than the resulting file: the question being asked from a commit row is
 * "what changed here", and answering it with the whole file makes the reader find the
 * change themselves. Read-only, in its own tab keyed by hash and path, so it can never
 * shadow the working copy or be saved over it.
 */
async function openCommitDiff(
  ref: string,
  shortHash: string,
  path: string,
): Promise<void> {
  const diff = await window.adcode.git
    .commitFileDiff(ref, path)
    .catch(() => "");
  if (diff.trim().length === 0) {
    setStatus("No changes to show for that file.", 3000);
    return;
  }

  const key = `adcode-commit-diff:${shortHash}:${path}`;
  const name = `${basename(path)} @ ${shortHash}`;

  if (tabs.some((tab) => tab.path === key)) {
    activateTab(key);
    return;
  }

  editorHost.open(key, diff, "diff");
  editorHost.setReadOnly(key, true);
  tabs.push({ path: key, name, dirty: false, kind: "text" });
  activateTab(key);
}

/**
 * Put a file back as it was at a commit.
 *
 * Confirmed first, because it overwrites whatever is in the working tree right now - the
 * one thing here that git cannot get back for you. What it produces is an uncommitted
 * change: history is untouched, so the restore itself is reviewed and then committed or
 * discarded like any other edit. That is why this offers no reset.
 */
async function restoreFileFromCommit(
  ref: string,
  shortHash: string,
  path: string,
): Promise<void> {
  const sure = await confirmDialog.ask({
    title: `Restore ${basename(path)} from ${shortHash}?`,
    body: "It is written over the current file as an uncommitted change. No commits are rewritten, so you can review it and then keep or discard it.",
    confirmLabel: "Restore",
    danger: true,
  });
  if (!sure) return;

  const result = await window.adcode.git
    .restoreFile(ref, path)
    .catch((error: unknown): GitOutcome => ({
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    }));

  gitResultDialog.show({
    action: "Restore",
    ok: result.ok,
    message: result.message,
    details: [
      ["File", basename(path)],
      ["From", shortHash],
    ],
  });
  if (!result.ok) return;

  // The buffer still holds what was there a moment ago, and would write it straight back
  // over the restored file on the next save.
  const absolute = absolutePath(path);
  if (tabs.some((tab) => samePath(tab.path, absolute)))
    await reloadFile(absolute);

  await refreshDirectory(containingDirOf(absolute));
  void sourceControl.refresh();
  void refreshGitOverlay();
}

const searchPanel = createSearchPanel({
  openAt: (path, line) => {
    void openFile(absolutePath(path)).then(() => editorHost.revealLine(line));
  },
  // A replace-all rewrites files that may be open. Reloading them from disk is the only
  // honest answer: the buffer the user is looking at is no longer what is on disk.
  afterReplace: () => void reloadOpenFiles(),
  notify: (text) => setStatus(text, 4000),
  refuse,
});

/**
 * Re-read every open file that is not dirty.
 *
 * A file with unsaved edits is left alone and flagged instead - silently discarding
 * someone's typing to pick up a replace is worse than telling them the two disagree.
 */
async function reloadOpenFiles(): Promise<void> {
  let stale = 0;

  for (const tab of [...tabs]) {
    if (editorHost.isReadOnly(tab.path)) continue;

    if (editorHost.isDirty(tab.path)) {
      stale += 1;
      continue;
    }

    try {
      const file = await window.adcode.files.read(tab.path);
      editorHost.replaceText(tab.path, file.text);
    } catch {
      // The replace may have been part of a rename or a delete; the tab can stay.
    }
  }

  if (stale > 0) {
    setStatus(
      `${stale} unsaved file${stale === 1 ? "" : "s"} left as they are.`,
      5000,
    );
  }

  void sourceControl.refresh();
  void refreshGitOverlay();
}

const quickOpen = createQuickOpen({
  openFile: (path) => void openFile(absolutePath(path)),
});

/* ── Problems ─────────────────────────────────────────────────────────── */

/*
 * Monaco's language workers have been type-checking every open TypeScript, JSON, CSS and
 * HTML file since the day they were added; nothing had ever read what they found. The host
 * subscribes to those markers, the panel draws them, and `@adcode/diagnostics` turns the
 * compiler's sentence into one a beginner can act on.
 */
const plainEnglishErrors = (): boolean =>
  settingsValues["adcode.editing.plainEnglishErrors"] !== false;

const diagnosticsHost = createDiagnosticsHost({
  workspaceRoot: () => workspaceRoot,
  explanationsEnabled: plainEnglishErrors,
  // An editable tab, not merely a model inside the workspace. The commit browser opens
  // historical revisions as read-only models, and those get type-checked too - the panel
  // filled with errors in files the user had never opened until this predicate existed.
  includeFile: (fsPath) => editableTab(fsPath),
});

/*
 * Language servers report into the same panel, through the same seam the live preview uses.
 * That seam existing is the whole reason this slice is a hundred lines rather than a second
 * diagnostics surface.
 */
const editableTab = (fsPath: string): boolean =>
  tabs.some(
    (tab) => samePath(tab.path, fsPath) && !editorHost.isReadOnly(tab.path),
  );

createLanguageBridge({
  workspaceRoot: () => workspaceRoot,
  publish: (diagnostics) => diagnosticsHost.setExternal("lsp", diagnostics),
});

const problemsPanel = createProblemsPanel({
  openAt: (path, line, column) => {
    void openFile(absolutePath(path)).then(() =>
      editorHost.revealPosition(line, column),
    );
  },
  quickFixes: (diagnostic) => diagnosticsHost.quickFixes(diagnostic),
  explainWithAI: (diagnostic) => {
    // The file and line matter as much as the message: the assistant has tools to read the
    // workspace, and without a location it can only talk about the error in the abstract.
    chat.ask(
      `I'm getting this error in ${diagnostic.file} on line ${diagnostic.line}:\n\n` +
        `${diagnostic.message}\n\n` +
        `Explain what it means in simple terms, and show me how to fix it.`,
    );
  },
  explanationsEnabled: plainEnglishErrors,
  notify: (text) => setStatus(text, 4000),
});

diagnosticsHost.onChange((diagnostics) => {
  problemsPanel.render(diagnostics);

  const counts = countBySeverity(diagnostics);
  // Errors only on the tab: warnings are worth a colour in the activity bar and are not
  // worth a number on a tab you are trying to read past.
  bottomPanel.badge("problems", counts.errors);

  const badge = badgeFor(countBySeverity(diagnostics));
  const element = el("problems-badge");

  element.hidden = badge === null;
  element.textContent = badge?.text ?? "";
  element.dataset["tone"] = badge?.tone ?? "error";

  const activity = document.querySelector<HTMLElement>(
    '.activity[data-view="problems"]',
  );
  if (activity !== null) {
    activity.title =
      badge === null
        ? "Problems (Ctrl+Shift+M)"
        : `${summarise(countBySeverity(diagnostics))} (Ctrl+Shift+M)`;
  }
});

/* ── Live preview ─────────────────────────────────────────────────────── */

/* ── Go Live / Run (the status bar's right-hand corner) ───────────────── */

/* ── Structure ────────────────────────────────────────────────────────── */

/*
 * The shape of the file you are in, and where the things in it go.
 *
 * The reading is `@adcode/structure`, which is pure. Everything the panel cannot do without
 * the shell is passed in here: the active buffer's text (from the editor, not from disk -
 * the outline has to describe what you are looking at, including the edits you have not
 * saved), a way to move the cursor, and the workspace search it uses to answer "who calls
 * this" and "what does this style".
 */
const structurePanel = createStructurePanel({
  activeFile: () => {
    if (activePath === null) return null;

    const relative = relativePath(activePath);
    const text = editorHost.text(activePath);
    if (text === null) return null;

    const tab = tabs.find((entry) => entry.path === activePath);
    const name = tab?.name ?? basename(activePath);

    return {
      // Historical revisions and untitled buffers live outside the workspace and have no
      // relative path. They still get an outline - the tree is worth having on a file you
      // are only reading - and the searches simply find nothing to relate them to.
      relativePath: relative ?? name,
      languageId: languageForFilename(name),
      text,
    };
  },

  reveal: (line, column) => editorHost.revealPosition(line, column),

  openAt: (path, line, column) => {
    void openFile(absolutePath(path)).then(() =>
      editorHost.revealPosition(line, column),
    );
  },

  /*
   * Always a regex, because every pattern this panel builds is one - a bounded identifier,
   * or an attribute match. Capped well below the search panel's own limit: a drawer is a
   * glance, and the panel says how many there really are.
   */
  search: async (pattern, include) => {
    if (workspaceRoot === null) return [];

    return window.adcode.search.run({
      pattern,
      isRegex: true,
      caseSensitive: true,
      ...(include.length > 0 ? { include } : {}),
    });
  },

  notify: (text) => setStatus(text, 4000),
});

/**
 * Redraw the structure view, at most once per pause in typing.
 *
 * Reading a file's shape is a scan of every line, and this is wired to the same event that
 * fires on every keystroke. Debounced, and skipped entirely while the view is hidden -
 * `showView` redraws on the way in, so nothing is stale by the time anyone can see it. On a
 * three-thousand-line file the difference is the whole reason typing stays smooth.
 */
let structureTimer: number | undefined;

function refreshStructure(): void {
  if (structureTimer !== undefined) window.clearTimeout(structureTimer);

  // Nothing to redraw while the popup is shut, which is almost always. Reading a file's
  // shape is a scan of every line and this is wired to the event that fires on every
  // keystroke, so this early return is most of what keeps typing smooth.
  if (structurePopup === undefined || !structurePopup.isOpen()) return;

  structureTimer = window.setTimeout(() => {
    structurePanel.render();
    structurePanel.followCursor(editorHost.cursorLine());
  }, 200);
}

/**
 * The project map, and the popup that holds both halves.
 *
 * Declared after `structurePanel` because it takes it, and read by `refreshStructure`
 * above - which runs only from event handlers, long after this line.
 */
const projectMap = createProjectMap({
  root: () => workspaceRoot,
  list: (dirPath) => window.adcode.workspace.list(dirPath),
  open: (path) => {
    void openFile(path);
    closePrimaryPopup("structure");
  },
});

const structurePopup = createStructurePopup({
  filePanel: structurePanel,
  projectMap,
  onRequestClose: () => closePrimaryPopup("structure"),
});

const structureShell = createPopupShell({
  id: "structure",
  title: "Structure",
  size: "anchored",
  modal: false,
  host: popupPrimaryHost,
  content: structurePopup.element,
  onRequestClose: () => closePrimaryPopup("structure"),
});
registerPrimaryPopup("structure", structureShell, structurePopup);

const structureActivity = el<HTMLButtonElement>("open-structure");
structureActivity.addEventListener("click", () =>
  togglePrimaryPopup("structure", structureShell, structureActivity, "pointer"),
);

/**
 * The names of the files at the workspace root.
 *
 * Two decisions read it: whether a `.css` file belongs to a page (is there an
 * `index.html`?) and whether a language should run its project rather than one file (is
 * there a `Cargo.toml`?). Cached because it is consulted on every tab switch and the answer
 * changes only when the root directory does.
 */
let rootFileNames: readonly string[] = [];

async function refreshRootFiles(): Promise<void> {
  if (workspaceRoot === null) {
    rootFileNames = [];
    runButton.refresh();
    reportAdSignals();
    return;
  }

  try {
    const entries = await window.adcode.workspace.list(workspaceRoot);
    rootFileNames = entries
      .filter((entry) => !entry.isDirectory)
      .map((entry) => entry.name);
  } catch {
    rootFileNames = [];
  }

  runButton.refresh();

  // These are where the framework and toolchain tags come from - `package.json`,
  // `Cargo.toml`, `next.config.ts`. Open editors alone only ever yield languages.
  reportAdSignals();
}

const runButton = createRunButton({
  activeFile: () => {
    if (activePath === null) return null;

    // Images preview; historical buffers are synthetic. Neither is anything anyone can run.
    if (isImagePath(activePath)) return null;
    // Read-only historical buffers have synthetic paths and are not files anyone can run.
    if (editorHost.isReadOnly(activePath)) return null;

    const relative = relativePath(activePath);
    if (relative === null) return null;

    const tab = tabs.find((entry) => entry.path === activePath);
    return {
      relativePath: relative,
      languageId: languageForFilename(tab?.name ?? relative),
    };
  },
  rootFiles: () => rootFileNames,
  platform: () => platform,
  togglePreview: () => previewPane.toggle(),
  isPreviewOpen: () => previewPane.isOpen(),

  /**
   * Into the terminal, not into a hidden process.
   *
   * The output *is* the feature. A beginner pressing Run needs to see the traceback, the
   * compiler error, and the exit code - and the terminal already resolves file paths in
   * that output into clickable links back to the editor.
   *
   * Through `runInTerminal`, which checks the program exists first. A missing interpreter is
   * the one error the terminal cannot explain, because the shell's own message for it is
   * written for an operating system rather than a person.
   */
  runInTerminal: (command) => runInTerminal(command),
});

el("status-run-slot").append(runButton.element);

const previewPane = createPreviewPane({
  host: el("editor-area"),
  // Fires on open and on close, which is exactly when the run button has to change from
  // "Go Live" to "Stop preview" and back.
  onLayoutChange: () => {
    editorHost.layout();
    runButton.refresh();
    assistantDock?.accommodatePreview();
  },
  notify: (text) => notifications.show({ title: "Live preview", body: text, autoDismissMs: 10_000 }),
  // Point-and-fix: the element picked in Preview becomes the subject of an agent task.
  onFixElement: (box, pageUrl) => {
    openAgents();
    agentsPage.newTaskAbout({ label: "The element picked in Preview", text: elementAttachment(box, pageUrl) });
  },
  reportProblem: (message) => {
    // Slice 1 built the panel so slice 2 would have somewhere honest to report to instead
    // of growing a second error surface. This is that promise being collected on.
    diagnosticsHost.setExternal(
      "preview",
      message === null
        ? []
        : [
            {
              file: "Live preview",
              line: 1,
              column: 1,
              endLine: 1,
              endColumn: 1,
              severity: "error",
              source: "preview",
              code: "",
              message,
            },
          ],
    );
  },
});

el("view-search").append(searchPanel.element);

/* ── The bottom panel's tabs ──────────────────────────────────────────── */

const portsPanel = createPortsPanel({
  list: () => window.adcode.ports.list(),
  stop: (pid) => window.adcode.ports.stop(pid),
  open: (port) => window.adcode.ports.open(port),
  copy: (text) => void window.adcode.clipboard.writeText(text),
  notify: (message) => setStatus(message, 4000),
  // Stopping somebody's database is exactly the class of action that should be hard to do
  // by accident - and the app's own dialog, because `window.confirm` is unstyled and has
  // been measured in this Electron returning without waiting for an answer.
  confirm: (message) =>
    confirmDialog.ask({ title: message, confirmLabel: "Stop", danger: true }),
});

const outputPanel = createOutputPanel({
  history: () => window.adcode.output.history(),
  onAppend: (listener) => window.adcode.output.onAppend(listener),
});

const debugConsole = createDebugConsole({
  evaluate: (frameId, expression) =>
    window.adcode.debug.evaluate(frameId, expression),
});

el("panel-body-problems").append(problemsPanel.element);
el("panel-body-output").append(outputPanel.element);
el("panel-body-debug").append(debugConsole.element);
el("panel-body-ports").append(portsPanel.element);

// The Output tab's channel picker and Clear button are built by the panel, so they have to
// be put in the header here. Before `#panel-close`, so closing stays the rightmost thing.
el("panel-close").before(outputPanel.actions);

/*
 * Registration order is the order of the strip, and it follows VS Code's: the things you
 * are sent to by a failure first, the terminal you chose to open in the middle, and the
 * ports table - which you go looking for rather than get sent to - last.
 */
bottomPanel.add({
  id: "problems",
  label: "Problems",
  body: el("panel-body-problems"),
  // Markers can change while another tab is showing, and the panel only redraws on a
  // marker event - so a tab hidden through a whole editing session would come back
  // holding whatever it last drew.
  onShow: () => diagnosticsHost.refresh(),
});

bottomPanel.add({
  id: "output",
  label: "Output",
  body: el("panel-body-output"),
  actions: outputPanel.actions,
  onShow: () => void outputPanel.open(),
});

bottomPanel.add({
  id: "debug",
  label: "Debug Console",
  body: el("panel-body-debug"),
  onShow: () => debugConsole.focus(),
});

bottomPanel.add({
  id: "terminal",
  label: "Terminal",
  body: el("panel-body-terminal"),
  actions: el("actions-terminal"),
  onShow: () => {
    // Showing the Terminal tab with no shell running starts one, the way clicking it in VS
    // Code does. An empty black rectangle is not a terminal.
    const panel = terminalPanel();
    if (panel.count() === 0) void panel.create();
    else {
      panel.fit();
      panel.focus();
    }
  },
});

bottomPanel.add({
  id: "ports",
  label: "Ports",
  body: el("panel-body-ports"),
  actions: el("actions-ports"),
  // Enumerating sockets shells out to netstat or lsof, which on a loaded machine takes
  // seconds. Polling only while visible keeps that off the bill for everyone else.
  onShow: () => portsPanel.start(),
  onHide: () => portsPanel.stop(),
});

// Left and right move along the strip, which is what a `tablist` promises.
el("panel-tabs").addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") {
    event.preventDefault();
    bottomPanel.cycle(1);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    bottomPanel.cycle(-1);
  }
});

const SIDEBAR_VIEWS = new Set<SidebarViewId>(["explorer", "search"]);

const SIDEBAR_COPY: Readonly<
  Record<SidebarViewId, { title: string; subtitle: string }>
> = {
  explorer: { title: "Explorer", subtitle: "No folder opened" },
  search: { title: "Search", subtitle: "Find across this project" },
};

let sidebarTrigger: HTMLElement | null = null;

const isSidebarView = (view: string): view is SidebarViewId =>
  SIDEBAR_VIEWS.has(view as SidebarViewId);

function renderWorkbenchLayout(
  input: "pointer" | "keyboard" = "keyboard",
): void {
  const workbench = el("workbench");
  const sidebar = el("sidebar");
  const active = layoutState.activeSidebarView;
  // Vibe hides file navigation without changing the user's Code layout preference.
  const sidebarVisible = layoutState.sidebarOpen && document.body.dataset["workspaceMode"] !== "vibe";

  workbench.dataset["sidebarOpen"] = String(sidebarVisible);
  workbench.dataset["sidebarMode"] = layoutState.sidebarMode;
  workbench.dataset["layoutInput"] = input;

  sidebar.inert = !sidebarVisible;
  sidebar.setAttribute("aria-hidden", String(!sidebarVisible));

  for (const view of document.querySelectorAll<HTMLElement>(
    ".sidebar-view[data-sidebar-view]",
  )) {
    view.hidden =
      !sidebarVisible || view.dataset["sidebarView"] !== active;
  }

  for (const activity of document.querySelectorAll<HTMLButtonElement>(
    ".activity[data-sidebar-view]",
  )) {
    if (!isSidebarView(activity.dataset["sidebarView"] ?? "")) continue;

    const selected =
      sidebarVisible && activity.dataset["sidebarView"] === active;
    activity.ariaSelected = String(selected);
    activity.setAttribute("aria-pressed", String(selected));
    activity.setAttribute("aria-expanded", String(selected));
  }

  const copy = SIDEBAR_COPY[active];
  el("sidebar-title").textContent = copy.title;
  el("sidebar-subtitle").textContent = active === "explorer" ? (workspaceRoot === null ? "No folder opened" : basename(workspaceRoot)) : copy.subtitle;
  el("sidebar-actions-explorer").hidden =
    !layoutState.sidebarOpen || active !== "explorer";

  const overlayOpen =
    layoutState.sidebarMode === "overlay" && sidebarVisible;
  el<HTMLButtonElement>("sidebar-scrim").hidden = !overlayOpen;

  editorHost.layout();
  terminal?.fit();
}

/** Open one known sidebar view. Commands use this rather than toggling it shut. */
function showView(
  view: string,
  input: "pointer" | "keyboard" = "keyboard",
): void {
  if (!isSidebarView(view)) return;
  if (assistantDock?.mode() === "vibe") {
    // Vibe has no explorer of its own; the IDE window reveals the view once it is ready.
    void window.adcode.window.openIde(undefined, view);
    return;
  }

  layoutState = reduceWorkbenchLayout(layoutState, {
    type: "show-sidebar",
    view,
  });
  renderWorkbenchLayout(input);

  if (view === "search") searchPanel.focus();
  rememberSession();
}

/** Activity buttons toggle their selected view, matching VS Code's rail behavior. */
function toggleSidebarView(
  view: string,
  input: "pointer" | "keyboard" = "pointer",
  trigger?: HTMLElement,
): void {
  if (!isSidebarView(view)) return;
  if (assistantDock?.mode() === "vibe") { showView(view, input); return; }

  if (trigger !== undefined) sidebarTrigger = trigger;
  layoutState = reduceWorkbenchLayout(layoutState, {
    type: "toggle-sidebar",
    view,
  });
  renderWorkbenchLayout(input);

  if (layoutState.sidebarOpen && view === "search") searchPanel.focus();
  rememberSession();
}

function closeSidebar(input: "pointer" | "keyboard" = "pointer"): void {
  const wasOverlay = layoutState.sidebarMode === "overlay";
  layoutState = reduceWorkbenchLayout(layoutState, { type: "close-sidebar" });
  renderWorkbenchLayout(input);

  if (wasOverlay) sidebarTrigger?.focus();
  else editorHost.focus();
}

// The constants used by `showView` are initialized here. Calling this beside the activity
// wiring above would enter `showView` while `SIDEBAR_VIEWS` was still in its temporal dead
// zone and stop the renderer halfway through startup.
renderWorkbenchLayout("keyboard");
renderPanelLayout();

/**
 * Redraw the git layer for whatever is open.
 *
 * Called on activation and after every save, because both are moments where the file on
 * disk and the file in the editor can disagree about what has changed. It is deliberately
 * quiet when there is nothing to say: no workspace, no repository, or a tab that is not a
 * file at all just clears the decorations.
 */
async function refreshGitOverlay(): Promise<void> {
  const overlay = editorHost.git;

  if (activePath === null) {
    overlay.clear();
    sourceControl.setActiveFile(null);
    return;
  }

  const relative = editorHost.isReadOnly(activePath)
    ? null
    : relativePath(activePath);
  if (relative === null) {
    overlay.setLineChanges([]);
    overlay.setBlame(null);
    sourceControl.setActiveFile(null);
    return;
  }

  // Images have no gutter to decorate - but they are still files git tracks.
  if (isImagePath(activePath)) {
    overlay.setLineChanges([]);
    overlay.setBlame(null);
    sourceControl.setActiveFile(relative);
    return;
  }

  sourceControl.setActiveFile(relative);

  // §4: "gutter diff decorations `on`" and "blame `off`" - both are settings, so both ask
  // before doing any work. Blame in particular costs a `git blame` per file.
  const wantsGutter = settingsValues["adcode.git.gutterDiff"] !== false;
  const wantsBlame =
    settingsValues["adcode.git.blame"] === true ||
    settingsValues["adcode.editing.inlineGitBlame"] === true;

  overlay.setLineChanges(
    wantsGutter ? await window.adcode.git.lineChanges(relative) : [],
  );
  overlay.setBlame(wantsBlame ? await window.adcode.git.blame(relative) : null);

  if (settingsValues["adcode.git.mergeConflict"] !== false)
    overlay.refreshConflicts();
}

// Accepting a side leaves the file dirty on purpose: the user sees the result before it
// is written, the same as any other edit.
editorHost.git.onResolved(() => {
  setStatus("Conflict resolved - save to keep it.", 3000);
});

/* ── Assistant (§5.3) ─────────────────────────────────────────────────── */

const chat = createChatWidget({
  createProjectFor: (idea) => createProjectForIdea(idea),
  openCodeReference: (reference) => {
    const absolute = /^(?:[a-z]:\/|\/)/i.test(reference.path);
    if (!absolute && workspaceRoot === null) {
      setStatus("Open a project to follow this relative code reference.", 4000);
      return;
    }
    const resolved = absolute ? reference.path : absolutePath(reference.path);
    const path = tabs.find(tab => tab.path.replace(/\\/g, "/") === resolved.replace(/\\/g, "/"))?.path ?? resolved;
    void openFile(path).then(() => {
      if (activePath !== path) return;
      if (!assistantDock?.isDocked()) chat.close();
      editorHost.revealPosition(reference.line, reference.column);
    });
  },
  // Applying a proposal reopens the file so the user sees the result in the editor.
  openExternalPath: (path) => void openFile(/^(?:[a-z]:[\\/]|\/)/i.test(path) ? path : absolutePath(path)),
  openPreview: () => { if (!previewPane.isOpen()) void previewPane.toggle(); },
  // The assistant opened a particular page: an open preview follows it there.
  showPreviewPage: (url) => previewPane.navigate(url),
  openConnect: () => openConnectFromChat(),
  openAccount: () => accountMenu.open("free-ai"),
  // The layer state, not the dialogs: a closing dialog stays open through its animation.
  modelPickerOpen: () => popupLayerState.dependent === "connect" || popupLayerState.primary === "connect",
  saveAllOpenFiles: () => {
    void commands.run("file.saveAll");
  },
  requestOpen: () => openChat("keyboard"),
  requestClose: () => assistantDock?.isDocked() ? assistantDock.close() : closePrimaryPopup("chat"),
  togglePresentation: () => assistantDock?.togglePresentation(),
  // Vibe keeps conversations in its sidebar (or its drawer on a narrow window).
  revealHistory: () => assistantDock?.revealHistory(),
  askForName: (current) =>
    promptDialog.ask({
      title: "Rename conversation",
      value: current,
      confirmLabel: "Rename",
    }),
  promptText: (title, body, value) =>
    promptDialog.ask({ title, body, value, confirmLabel: "Save" }),
  switchFolder: () => { void openFolder(); },
  openFolderAt: (root) => openFolderAt(root),
  currentFolder: () => workspaceRoot,
  // What the user is looking at, sent with every message. Vibe hides the editor, so a
  // selection left behind there is stale and stays out; the file and tabs still orient.
  editorContext: () => {
    const shorten = (path: string): string => relativePath(path) ?? path.split(/[\\/]/).pop() ?? path;
    const mode = assistantDock?.mode() ?? "code";
    // Images have no buffer, cursor, or diagnostics - but the file name still orients.
    const context = activePath === null || isImagePath(activePath) ? null : editorHost.assistantContext();
    return {
      mode,
      activeFile: activePath === null ? null : shorten(activePath),
      languageId: context?.languageId ?? null,
      cursorLine: mode === "code" ? context?.cursorLine ?? null : null,
      selection: mode === "code" ? context?.selection ?? null : null,
      openFiles: tabs.slice(0, 20).map((tab) => shorten(tab.path)),
      problems: context?.problems ?? [],
    };
  },
  mentionFiles: async (query) => {
    if (workspaceRoot === null) return [];
    const needle = query.toLowerCase();
    const open = tabs
      .map((tab) => relativePath(tab.path))
      .filter((path): path is string => path !== null && path.toLowerCase().includes(needle));
    const found = (await window.adcode.search.quickOpen(query)).map((hit) => hit.path.replace(/\\/g, "/"));
    return [...new Set([...open, ...found])].slice(0, 8);
  },
  readMention: async (relative) => {
    const absolute = absolutePath(relative);
    if (isImagePath(absolute)) return "[image file - preview only, not readable as text]";
    const open = tabs.find((tab) => tab.path.replace(/\\/g, "/") === absolute.replace(/\\/g, "/"));
    const buffered = open === undefined ? null : editorHost.text(open.path);
    if (buffered !== null) return buffered;
    return (await window.adcode.files.read(absolute))?.text ?? null;
  },
  reportProblem: (prefill) => reportDialog.open({ kind: "bug", ...prefill, includeDebugLog: true }),
  openTools: () => commands.run("tools.open"),
  openSettings: (query) => openSetting(query),
  runCommand: (command, arg) => commands.run(command, arg),
  // Move in reads the other AI apps on this computer: not something the web can reach.
  ...(isWebSurface() ? {} : { moveIn: () => openMoveInDialog() }),
  uncommittedDiff: async () => {
    const [diff, status] = await Promise.all([
      window.adcode.git.diff().catch(() => ""),
      window.adcode.git.status().catch(() => null),
    ]);
    const untracked = (status?.entries ?? [])
      .filter((entry) => entry.staged === "?" || entry.worktree === "?")
      .map((entry) => entry.path);
    const extra = untracked.length === 0 ? "" : `\n# New files not yet tracked by git (read them with read_file):\n${untracked.slice(0, 50).map((path) => `#   ${path}`).join("\n")}\n`;
    return diff.trim().length === 0 && extra.length === 0 ? "" : `${diff}${extra}`;
  },
});
// Annotate (Browser and Preview): the notes go in the composer as text, the marked-up
// screenshot as an attachment - neither is sent until the person presses Send.
setAnnotationSink((message: AnnotationMessage) => {
  chat.draft(message.text);
  if (message.image !== null) chat.addAttachments([message.image]);
});

/*
 * Team setup, schedules and live agent activity: a floating panel over the work. It used to
 * be a drawer on the right of the chat, and nothing docks on the right any more.
 */
// Every `title` in the app shows in the design system's tooltip box instead of the system's.
installTooltips();
const agentBrowserPane = createAgentBrowserPane();
// A link in a chat reply: the Browser panel on the desktop; the web version has only snapshots, so a new tab.
document.addEventListener("adcode:open-link", (event) => {
  const url = (event as CustomEvent<{ url?: unknown }>).detail?.url;
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return;
  if (liveBrowserSupported()) agentBrowserPane.open(url);
  else window.open(url, "_blank", "noopener,noreferrer");
});
const activityPanel = createFloatingPanel({
  id: "activity",
  title: "Team, schedules and activity",
  content: chat.inspector.element,
  defaultSize: { width: 420, height: 600 },
  anchor: "bottom-right",
  onVisibilityChange: (open) => { if (!open) chat.inspector.close(); },
});
chat.inspector.onToggle((open) => {
  if (!open) { activityPanel.close(); return; }
  // An expanded chat is a modal popup; the panel lives inside it so it is above its backdrop.
  activityPanel.setHost(chatShell.isOpen() ? chatShell.element : null);
  activityPanel.open();
});

/*
 * The Agents page: a live board of agent runs and the saved agents. A page in Vibe's centre;
 * a large popup in the IDE window. One implementation either way.
 */
const windowIsIde = window.location.hash === "#/ide";
function showChatSurface(): void {
  if (!windowIsIde && assistantDock !== undefined) { assistantDock.showPage("chat"); return; }
  if (popupLayerState.primary === "agents") closePrimaryPopup("agents");
  if (popupLayerState.primary === "tools") closePrimaryPopup("tools");
  if (popupLayerState.primary === "plugins") closePrimaryPopup("plugins");
  if (popupLayerState.primary === "artifacts") closePrimaryPopup("artifacts");
  chat.open();
}
const agentsPage = createAgentsPage({
  saveAllOpenFiles: async () => { for (const tab of [...tabs]) await savePath(tab.path); },
  chat: { busy: () => chat.busy(), onBusyChange: (listener) => chat.onBusyChange(listener) },
  showChat: showChatSurface,
  draftInChat: (text) => { showChatSurface(); chat.draft(text); },
  reviewTask: (task) => { showChatSurface(); chat.reviewTask(task); },
  openConnect: () => commands.run("ai.connect"),
  openFolder: () => void openFolder(),
  askText: (title, body, value) => promptDialog.ask({ title, body, value, confirmLabel: "Run again" }),
  onEarnings: (listener) => { window.adcode.ads.onEarnings((snapshot) => listener(snapshot.hasServerBalance ? snapshot.availableLabel : "")); },
});
/* The Tools view: built-in tools, MCP servers, skills and project memory. */
const toolsPage = createToolsPage({ copy: (text) => copyText(text, "Copied the memory sharing command.") });
/* The Flow view: agents drawn as a connected team that works on the chats you choose. */
const flowCanvas = createFlowCanvas({
  prompt: (title, body, value) => promptDialog.ask({ title, body, value }),
  confirm: (title, body, confirmLabel) => confirmDialog.ask({ title, body, confirmLabel }),
  showChat: () => showChatSurface(),
  // A flow card's Give a task: the entry agent is the chat, so its task goes to the chat's box.
  draftInChat: (text) => { showChatSurface(); chat.draft(text); },
  openConnect: () => commands.run("ai.connect"),
  openFolder: () => void openFolder(),
  openRuns: () => openAgents("runs"),
  saveAllOpenFiles: async () => { for (const tab of [...tabs]) await savePath(tab.path); },
});
/*
 * One Agents page for the three (asked for 18 November 2026): Runs, Flow and Tools as tabs. A
 * Vibe page, or a large popup in the IDE window. Every older command lands on its tab.
 */
const agentsHub = createAgentsHub({ runs: agentsPage, flow: flowCanvas, tools: toolsPage });
agentsHub.onChange((tab) => window.adcode.usageStats.record(`page:agents-${tab}`));
const agentsShell = windowIsIde
  ? createPopupShell({
    id: "agents",
    title: "Agents",
    size: "workspace",
    modal: true,
    host: popupPrimaryHost,
    content: agentsHub.element,
    initialFocus: () => agentsHub.element.querySelector<HTMLElement>(".agents-hub-tab[aria-selected='true']"),
    onRequestClose: () => closePrimaryPopup("agents"),
  })
  : null;
if (agentsShell !== null) registerPrimaryPopup("agents", agentsShell, agentsHub);
function openAgents(tab?: AgentsHubTab): void {
  if (tab !== undefined) agentsHub.show(tab);
  if (!windowIsIde && assistantDock !== undefined) { assistantDock.showPage("agents"); return; }
  if (agentsShell !== null) openPrimaryPopup("agents", agentsShell, document.querySelector<HTMLElement>(".project-tools") ?? chatLauncher, "keyboard");
}
function openFlow(): void {
  openAgents("flow");
}
// Live hints on the tabs: how many runs are working, and whether a flow is on.
{
  const summary = agentsPage.element.querySelector<HTMLElement>(".agents-summary");
  const paintRuns = (): void => {
    const working = /^(\d+) working/i.exec(summary?.textContent ?? "")?.[1];
    agentsHub.setHint("runs", working === undefined ? "" : `${working} working`, "busy");
  };
  if (summary !== null) new MutationObserver(paintRuns).observe(summary, { childList: true, characterData: true, subtree: true });
  const paintFlow = (values: Record<string, boolean | string>): void => {
    const on = /"enabled":true/.test(String(values["adcode.ai.agentFlows"] ?? ""));
    agentsHub.setHint("flow", on ? "On" : "", "on");
  };
  void window.adcode.settings.read().then(paintFlow).catch(() => undefined);
  window.adcode.settings.onChanged(paintFlow);
}
/*
 * Mods live in the chat: asking the assistant to change ADCode (a theme, a command, an add-on)
 * applies a mod through its customize_adcode tool. This only starts that conversation.
 */
function openMods(): void {
  showChatSurface();
  chat.draft("Change ADCode for me: ");
  window.adcode.usageStats.record("event:mods_started");
}

/*
 * Plugins and Artifacts: two pages with the same two homes as Tools - a Vibe page, or a large
 * popup in the IDE window. Plugins is the directory, the Studio and what you installed;
 * Artifacts is projects people share for others to remix and improve.
 */
function markUnread(page: "plugins" | "artifacts", count: number): void {
  document.querySelectorAll<HTMLElement>(`.vibe-page-${page}`).forEach((item) => {
    if (count > 0) item.dataset["unread"] = count > 99 ? "99+" : String(count); else delete item.dataset["unread"];
  });
  // Artifacts is a row in Team's sidebar; the Team door above carries the same count.
  if (page === "artifacts") { artifactsUnread = count; teamArtifacts?.artifactsUnread(count); }
}
let artifactsUnread = 0;
/** Team's view once it is built (lazily, further down), for Artifacts' row in its sidebar. */
let teamArtifacts: { artifactsUnread(count: number): void; artifactsShown(on: boolean): void } | null = null;
/** Set once Team exists (further down): Artifacts opens inside it. */
let enterTeamForArtifacts: (() => void) | null = null;
const pluginsPage = createPluginsPage({
  askAssistant: (prompt) => { showChatSurface(); chat.ask(prompt); },
  openTools: () => openTools("servers"),
  features: () => remixableFeatures(featureRecords(), settingsValues, SLASH_COMMANDS),
  builtInSlash: () => SLASH_COMMANDS.map((command) => command.id),
  signIn: () => accountMenu.open("free-ai"),
  onUnread: (count) => markUnread("plugins", count),
  track: (event) => window.adcode.usageStats.record(`event:${event}`),
});
const artifactsPage = createArtifactsPage({
  openFolder: (root) => openProjectFolder(root),
  pickFolder: () => void openFolder(),
  askAssistant: (prompt) => { showChatSurface(); chat.ask(prompt); },
  signIn: () => accountMenu.open("free-ai"),
  onUnread: (count) => markUnread("artifacts", count),
  track: (event) => window.adcode.usageStats.record(`event:${event}`),
  activeFile: () => {
    if (activePath === null || isImagePath(activePath)) return null;
    const text = editorHost.text(activePath);
    return text === null ? null : { path: relativePath(activePath) ?? activePath, content: text };
  },
  openAt: (relative, line, column) => {
    void openFile(absolutePath(relative)).then(() => editorHost.revealPosition(line, column));
  },
});
const pluginsShell = windowIsIde
  ? createPopupShell({
    id: "plugins",
    title: "Plugins",
    size: "workspace",
    modal: true,
    host: popupPrimaryHost,
    content: pluginsPage.element,
    initialFocus: () => pluginsPage.element.querySelector<HTMLElement>(".community-search input"),
    onRequestClose: () => closePrimaryPopup("plugins"),
  })
  : null;
if (pluginsShell !== null) registerPrimaryPopup("plugins", pluginsShell, pluginsPage);
const artifactsShell = windowIsIde
  ? createPopupShell({
    id: "artifacts",
    title: "Artifacts",
    size: "workspace",
    modal: true,
    host: popupPrimaryHost,
    content: artifactsPage.element,
    initialFocus: () => artifactsPage.element.querySelector<HTMLElement>(".community-search input"),
    onRequestClose: () => closePrimaryPopup("artifacts"),
  })
  : null;
if (artifactsShell !== null) registerPrimaryPopup("artifacts", artifactsShell, artifactsPage);
function openPlugins(tab?: PluginsTab): void {
  if (tab !== undefined) pluginsPage.showTab(tab);
  if (!windowIsIde && assistantDock !== undefined) { assistantDock.showPage("plugins"); return; }
  if (pluginsShell !== null) openPrimaryPopup("plugins", pluginsShell, document.querySelector<HTMLElement>(".project-tools") ?? chatLauncher, "keyboard");
}
function openArtifacts(tab?: ArtifactsTab): void {
  if (tab !== undefined) artifactsPage.showTab(tab);
  if (!windowIsIde && assistantDock !== undefined) { enterTeamForArtifacts?.(); assistantDock.showPage("artifacts"); return; }
  if (artifactsShell !== null) openPrimaryPopup("artifacts", artifactsShell, document.querySelector<HTMLElement>(".project-tools") ?? chatLauncher, "keyboard");
}

/*
 * Plugin add-ons: where each slot is in this window, and the data they may be told about.
 * The hosts are created on demand at the top of the chat's message box, above the sidebar's footer
 * (or under the Explorer in the Code window) and after the status bar's spacer.
 */
function addonSlot(slot: AddonSlot): HTMLElement | null {
  const ensure = (anchor: Element | null, place: "before" | "after" | "inside" | "top"): HTMLElement | null => {
    if (anchor === null) return null;
    const scope = place === "inside" || place === "top" ? anchor : anchor.parentElement;
    const found = scope?.querySelector<HTMLElement>(`:scope > .addon-slot-${slot}`);
    if (found) return found;
    const host = document.createElement(slot === "statusbar" ? "span" : "div");
    host.className = `addon-slot addon-slot-${slot}`;
    if (place === "before") anchor.before(host); else if (place === "after") anchor.after(host); else if (place === "top") anchor.prepend(host); else anchor.append(host);
    return host;
  };
  // Inside the message box, as its top strip: it then has the box's width in every layout.
  if (slot === "chat") return ensure(chat.element.querySelector(".chat-composer"), "top");
  // Vibe covers the window's status bar with its workspace, so there the "status bar" is the
  // top bar, just before Preview; in the Code window it is the real status bar.
  if (slot === "statusbar") {
    // Whichever Preview button is on screen: the tab strip's on a wide window, the compact bar's on a narrow one.
    const preview = document.body.dataset["workspaceMode"] === "vibe"
      ? [...document.querySelectorAll<HTMLElement>(".web-tabs .web-tabs-preview, .vibe-topbar .vibe-topbar-preview")].find((button) => button.getClientRects().length > 0) ?? null
      : null;
    if (preview !== null) return ensure(preview, "before");
    return ensure(document.querySelector("#statusbar > .status-spacer"), "after");
  }
  const rail = document.querySelector("#vibe-sidebar .vibe-rail-footer");
  return rail !== null ? ensure(rail, "before") : ensure(document.getElementById("sidebar"), "inside");
}
let earningsLabel: string | null = null;
window.adcode.ads.onEarnings((snapshot) => { earningsLabel = snapshot.hasServerBalance ? snapshot.availableLabel : null; addonHost.refresh(); });
async function addonData(keys: ReadonlySet<AddonData>): Promise<AddonDataView> {
  const data: Record<string, unknown> = {};
  const context = activePath === null || isImagePath(activePath) ? null : editorHost.assistantContext();
  const allowanceNeeded = keys.has("usage") || keys.has("account");
  const allowance = allowanceNeeded ? await window.adcode.aiUsage.allowance().catch(() => null) : null;
  const planName = allowance?.tokens?.plan ? aiPlanName(allowance.tokens.plan, Date.now()) : null;
  if (keys.has("usage")) {
    const today = await window.adcode.aiUsage.read("today").catch(() => null);
    const usage = { label: "Your API key", plan: planName, percent: null as number | null, remaining: null as number | null, limit: null as number | null, unit: "credits" as "credits" | "requests", resetsIn: null as string | null, requestsToday: today?.totals.requests ?? 0, tokensToday: (today?.totals.inputTokens ?? 0) + (today?.totals.outputTokens ?? 0), weekly: null as { percent: number; remaining: number; limit: number; resetsIn: string | null } | null };
    if (allowance?.unlimited) usage.label = "Unlimited";
    else if (allowance?.credits) {
      const now = Date.now();
      const summary = creditWindowSummary(allowance.credits.session, now);
      const week = creditWindowSummary(allowance.credits.weekly, now);
      Object.assign(usage, {
        label: "Free AI", percent: summary.percent, remaining: summary.remaining, limit: allowance.credits.session.limit, resetsIn: summary.refill?.in ?? null,
        weekly: { percent: week.percent, remaining: week.remaining, limit: allowance.credits.weekly.limit, resetsIn: week.refill?.in ?? null },
      });
    } else if (allowance && allowance.limits.dailyRequests > 0) {
      const used = allowance.usage.requests, limit = allowance.limits.dailyRequests;
      Object.assign(usage, { label: "Free AI", unit: "requests", limit, remaining: Math.max(0, limit - used), percent: Math.min(100, Math.round((used / limit) * 100)) });
    }
    data["usage"] = usage;
  }
  if (keys.has("context")) {
    const used = await window.adcode.ai.contextUsage().catch(() => null);
    data["context"] = used === null || used.contextWindow <= 0 ? undefined : { used: used.tokens, limit: used.contextWindow, percent: Math.min(100, Math.round((used.tokens / used.contextWindow) * 100)), compactsAt: used.thresholdPercent };
  }
  if (keys.has("account")) {
    const status = await window.adcode.account.status().catch(() => null);
    data["account"] = { signedIn: status !== null && status.state !== "anonymous", plan: planName };
  }
  if (keys.has("git")) {
    const status = await window.adcode.git.status().catch(() => null);
    data["git"] = { isRepo: status?.isRepo === true, branch: status?.branch ?? null, changed: status?.entries.length ?? 0, ahead: status?.ahead ?? 0, behind: status?.behind ?? 0 };
  }
  if (keys.has("editor")) data["editor"] = { file: activePath === null ? null : activePath.split(/[\\/]/).pop() ?? null, language: context?.languageId ?? null, line: context?.cursorLine ?? null };
  if (keys.has("problems")) {
    const problems = context?.problems ?? [];
    const errors = problems.filter((problem) => /error/i.test(problem)).length;
    data["problems"] = { errors, warnings: problems.length - errors };
  }
  if (keys.has("project")) data["project"] = { name: workspaceRoot === null ? null : workspaceRoot.split(/[\\/]/).pop() ?? null };
  if (keys.has("model")) data["model"] = { provider: typeof settingsValues["adcode.ai.provider"] === "string" ? settingsValues["adcode.ai.provider"] : null, model: typeof settingsValues["adcode.ai.model"] === "string" ? settingsValues["adcode.ai.model"] : null };
  if (keys.has("earnings")) {
    if (earningsLabel === null) earningsLabel = await window.adcode.ads.refreshEarnings().then((snapshot) => (snapshot.hasServerBalance ? snapshot.availableLabel : null), () => null);
    data["earnings"] = { balance: earningsLabel };
  }
  return data as AddonDataView;
}
/** An add-on was used: counted by plugin id, except plugins tried from the Studio, whose ids are private. */
let installedPlugins: readonly InstalledPluginView[] = [];
function countAddon(pluginId: string): void {
  if (installedPlugins.find((plugin) => plugin.manifest.id === pluginId)?.source !== "local") window.adcode.usageStats.record(`addon:${pluginId}`);
}
const addonHost = createAddonHost({
  slot: addonSlot,
  data: addonData,
  run: (command, pluginId) => { countAddon(pluginId); commands.run(command); },
  prompt: (text, pluginId) => { countAddon(pluginId); showChatSurface(); chat.draft(text); },
  hasCommand: (command) => commands.has(command),
});
window.adcode.aiUsage.onChanged(() => addonHost.refresh());

/*
 * Installed plugins, applied to this window: their AI actions and macros become palette
 * commands, their chat commands join the composer, and an enabled theme recolours the
 * workbench through its design tokens. Re-applied whole whenever the set changes.
 */
let pluginCommandIds: string[] = [];
let pluginThemeTokens: string[] = [];
function applyPlugins(installed: readonly InstalledPluginView[]): void {
  setPluginSlashCommands(pluginSlashCommands(installed));
  for (const id of pluginCommandIds) commands.unregister(id);
  pluginCommandIds = [];
  for (const plan of pluginCommands(installed)) {
    pluginCommandIds.push(plan.id);
    commands.register({
      id: plan.id,
      title: plan.title,
      run: () => {
        if (plan.kind === "macro") {
          for (const command of plan.commands ?? []) {
            if (commands.has(command)) commands.run(command);
            else setStatus(`${plan.title}: this window has no "${command}" command, so it was skipped.`, 6000);
          }
          return;
        }
        const action = plan.action!;
        if (action.uses === "selection" && (activePath === null || editorHost.assistantContext()?.selection == null)) {
          setStatus("Select some code first, then run this action again.", 5000);
          return;
        }
        if (action.uses === "file" && activePath === null) {
          setStatus("Open a file first, then run this action again.", 5000);
          return;
        }
        showChatSurface();
        chat.ask(actionPrompt(action));
      },
    });
  }
  const rootStyle = document.documentElement.style;
  for (const token of pluginThemeTokens) rootStyle.removeProperty(token);
  const theme = activeTheme(installed);
  pluginThemeTokens = theme === null ? [] : Object.keys(theme.tokens);
  if (theme !== null) for (const [token, value] of Object.entries(theme.tokens)) rootStyle.setProperty(token, value);
  installedPlugins = installed;
  addonHost.apply(installed);
}
window.adcode.community.onPluginsChanged(applyPlugins);
void window.adcode.community.installed().then(applyPlugins, () => {});
// Unread community activity: once shortly after start, then every 15 minutes.
setTimeout(() => { void pluginsPage.poll(); void artifactsPage.poll(); }, 20_000);
setInterval(() => { void pluginsPage.poll(); void artifactsPage.poll(); }, 15 * 60_000);
// Plugins ADCode ships update with the app; say so on the Installed tab.
setTimeout(() => void window.adcode.community.checkUpdates().catch(() => {}), 25_000);

function openTools(tab?: ToolsTab): void {
  if (tab !== undefined) toolsPage.showTab(tab);
  openAgents("tools");
}

const chatLauncher = el<HTMLButtonElement>("ai-toggle");

const chatShell = createPopupShell({
  id: "chat",
  title: "Assistant",
  size: "workspace",
  modal: true,
  host: popupPrimaryHost,
  content: chat.element,
  initialFocus: () => chat.element.querySelector<HTMLElement>(".chat-input"),
  onRequestClose: () => closePrimaryPopup("chat"),
});
registerPrimaryPopup("chat", chatShell, chat);

function openChat(input: LayoutInput): void {
  if (assistantDock) assistantDock.open();
  else openPrimaryPopup("chat", chatShell, chatLauncher, input);
}

function createConnectContent(requestOpen: () => void, requestClose: () => void) {
  return createConnectView({
    onStatusChanged: listener => {
      const stops = [window.adcode.settings.onChanged(listener), window.adcode.ai.onStatusChanged(listener), window.adcode.account.onChanged(listener)];
      return () => stops.forEach((stop) => stop());
    },
    status: () => window.adcode.ai.status(),
    checkKey: (provider, key) => window.adcode.ai.checkKey(provider, key),
    setKey: (provider, key) => window.adcode.ai.setKey(provider, key),
    clearKey: (provider) => window.adcode.ai.clearKey(provider),
    write: async (id, value) => {
      await window.adcode.settings.write(id, value);
    },
    requestOpen,
    requestClose,
    runInTerminal: (command) => { void runInTerminal(command); },
    refreshCliAgents: () => window.adcode.ai.refreshCliAgents(),
  });
}

const dependentConnectView = createConnectContent(
  () => openConnectFromChat(),
  () => closeDependentPopup("connect"),
);
const connectShell = createPopupShell({
  id: "connect",
  title: "Connect a model",
  size: "large",
  modal: true,
  host: popupDependentHost,
  content: dependentConnectView.element,
  initialFocus: () =>
    dependentConnectView.element.querySelector<HTMLElement>(".settings-search"),
  onRequestClose: () => closeDependentPopup("connect"),
});
registerDependentPopup("connect", connectShell, {
  shown: () => dependentConnectView.shown(),
  hidden: () => {
    dependentConnectView.hidden();
    chat.modelPickerClosed();
  },
});

function openConnectFromChat(): void {
  if (assistantDock?.isDocked()) { openIndependentConnect("pointer"); return; }
  openDependentPopup("connect", connectShell, chat.connectButton, "chat", "pointer");
}

const connectView = createConnectContent(
  () => openIndependentConnect("keyboard"),
  () => closePrimaryPopup("connect"),
);
const connectPrimaryShell = createPopupShell({
  id: "connect",
  title: "Connect a model",
  size: "large",
  modal: true,
  host: popupPrimaryHost,
  content: connectView.element,
  initialFocus: () =>
    connectView.element.querySelector<HTMLElement>(".settings-search"),
  onRequestClose: () => closePrimaryPopup("connect"),
});
registerPrimaryPopup("connect", connectPrimaryShell, {
  shown: () => connectView.shown(),
  hidden: () => {
    connectView.hidden();
    chat.modelPickerClosed();
    editorHost.focus();
  },
});

function openIndependentConnect(input: LayoutInput): void {
  openPrimaryPopup("connect", connectPrimaryShell, el("editor-host"), input);
}

/**
 * Everything in the renderer that remembers something per folder.
 *
 * One function rather than a call per widget at each of the three places the open folder
 * changes - opening one, restoring a session on launch, and closing one. docs/STATUS.md already
 * records what happens when a notification like this lives at its call sites instead: the
 * route nobody thinks about is session restore, because no user action triggers it, so the
 * feature works perfectly when you open a folder by hand and is broken on every launch after
 * the first. Whoever adds the fourth consumer should only have to edit this function.
 */
function setRendererWorkspace(root: string | null): void {
  projectContext?.refresh();
  if (universalSearch.isOpen()) universalSearch.close(false);
  chat.setWorkspace(root);
  previewPane.setWorkspace(root);
}

const notifications = createNotificationCentre(el("toast-layer"));

/*
 * Once, ever: the first time something ADCode built opens in a preview. The moment somebody
 * is pleased with a result is the moment they would tell a friend; any other time it is a nag.
 */
window.adcode.referrals.onShareMoment(() => {
  notifications.show({
    title: "Nice build. Know someone who'd like ADCode?",
    body: "Send them your invite link. You get a share of what ADCode earns from them for a year, and they keep all of theirs.",
    tone: "success",
    actions: [
      {
        label: "Copy my invite link",
        run: () =>
          void window.adcode.referrals.get().then((view) => {
            if (view === null) return;
            // Tagged, so Admin > Growth > Loops can tell this moment's invites from the rest.
            const link = typeof view.code === "string" ? inviteLink(view.code, "build") : view.link;
            void window.adcode.clipboard.writeText(link).then(() => setStatus("Invite link copied.", 3000));
          }),
      },
      { label: "Invite & earn", run: () => openInvite("pointer") },
    ],
  });
});

/*
 * Once, ever, and never for a reward (Store rules): a Store install that has built
 * something and come back on three different days. The answer is never asked for again.
 */
window.adcode.rating.onAsk(() => {
  notifications.show({
    title: "Enjoying ADCode?",
    body: "A rating in the Microsoft Store helps other developers find it. It takes a few seconds.",
    actions: [
      { label: "Rate ADCode", run: () => void window.adcode.rating.open() },
      { label: "Not now", run: () => undefined },
    ],
  });
});

/*
 * The update the window can see: "Updating 42%", then "Restart to update" in the status
 * bar, and one quiet card per version. See updates/updatePrompt.ts.
 */
let updatePreparingDialog: HTMLDialogElement | null = null;
const blockUpdateKeys = (event: KeyboardEvent): void => { event.preventDefault(); event.stopImmediatePropagation(); };
/*
 * Updating in one click, from the title bar, the way OpenCode does it: a round arrow that
 * appears only when there is something to install, fills while it downloads, and installs
 * on click. Asked for on 2026-10-27, with daily releases on the way.
 */
const titleUpdate = document.createElement("button");
titleUpdate.type = "button";
titleUpdate.className = "web-tabs-button web-tabs-update";
titleUpdate.hidden = true;
titleUpdate.append(createIcon(CircleArrowDown), Object.assign(document.createElement("span"), { className: "web-tabs-update-text" }));
const updatePrompt = createUpdatePrompt({
  statusItem: el("status-update") as HTMLButtonElement,
  titleItem: titleUpdate,
  notifications,
  flushDrafts: draftUnsavedTabs,
  recoveryDrafts: () => tabs.flatMap(tab => {
    if (editorHost.isReadOnly(tab.path) || !editorHost.isDirty(tab.path)) return [];
    const text = editorHost.text(tab.path);
    return text === null ? [] : [{ path: tab.path, text }];
  }),
  onEditorChanged: listener => { editorHost.onDirtyChange(() => listener()); },
  setPreparing: preparing => {
    if (!preparing) {
      updatePreparingDialog?.remove(); updatePreparingDialog = null;
      window.removeEventListener("keydown", blockUpdateKeys, true);
      return;
    }
    if (updatePreparingDialog !== null) return;
    const dialog = document.createElement("dialog");
    dialog.className = "result-dialog confirm-dialog";
    dialog.setAttribute("aria-label", "Preparing to update ADCode");
    const card = document.createElement("div");
    card.className = "result-card";
    const title = document.createElement("h2");
    title.className = "result-title"; title.textContent = "Preparing to update ADCode";
    const body = document.createElement("p");
    body.className = "result-summary"; body.textContent = "Protecting unsaved work in every window…";
    card.append(title, body); dialog.append(card);
    dialog.addEventListener("cancel", event => event.preventDefault());
    document.body.append(dialog);
    dialog.showModal();
    updatePreparingDialog = dialog;
    window.addEventListener("keydown", blockUpdateKeys, true);
  },
  unsavedWithoutRecovery: () =>
    settingsValues["adcode.session.crashRecovery"] === false
      ? tabs.filter((tab) => !editorHost.isReadOnly(tab.path) && editorHost.isDirty(tab.path)).length
      : 0,
});

/*
 * Release notes.
 *
 * The sheet is built eagerly and the card lazily: Help > What's New must work on a machine
 * that has never reached the server, whereas the card only ever exists because main pushed
 * something to show.
 */
const whatsNewSheet = createWhatsNewSheet(document.body);
const licencesSheet = createLicencesSheet(document.body);

const releaseNotice = createReleaseNotice({
  host: document.body,
  enabled: () => settingsValues["adcode.updates.announce"] !== false,
  openWhatsNew: (announcement) => whatsNewSheet.open(announcement),
});

window.adcode.releases.onAnnouncement((announcement) =>
  releaseNotice.offer(announcement),
);

window.adcode.ads.onShow((toast) => notifications.showSponsored(toast));
// The ad partner fills a slot no direct campaign did. Its frame only answers the desktop app,
// so the web version hands the slot straight back.
// Not during a new person's quiet first half hour (calmStart.ts): the slot goes back, uncounted.
window.adcode.ads.onPartnerShow((toast) => {
  if (inCalmStart(Date.now())) window.adcode.ads.partnerResult(toast.id, "empty");
  else notifications.showPartner(toast);
});

/*
 * The kill switch and Frequency Off take down what is already on screen, not only the next
 * card. Without this, somebody switching ads off watched the card in the corner carry on to
 * its own timer, which reads as the switch not having worked.
 */
window.adcode.settings.onChanged((values) => {
  const record = values as Record<string, unknown>;
  if (record["adcode.ads.enabled"] === false || record["adcode.ads.frequency"] === "off") {
    notifications.dismissSponsored();
  }
});

/*
 * Telling the ad client what the editor is currently showing.
 *
 * The ad client asks for three things through its `IdeSignals` port - the theme, the open
 * editors' languages, and the workspace filenames - and for a long time nothing on this
 * side answered. The consequence was invisible in every test, because the ad package's own
 * suite fakes this port: the tagger produced no tags, so every request for a creative went
 * out untargeted, and the theme was permanently dark, so a light-theme user got the dark
 * logo and every receipt reported a theme they were not using.
 *
 * Coalesced through a timer, and that is the whole reason this is not a direct send. It
 * rides on tab switches and theme changes, which arrive in bursts - opening a folder
 * renders the tab strip once per restored file - and §9's rule is that nothing in the ad
 * path may cost the editor anything. One message after the burst settles costs nothing;
 * one per render would put IPC on a path the user is watching.
 */
let adSignalsTimer: number | undefined;
let lastAdSignals = "";

function reportAdSignals(): void {
  if (adSignalsTimer !== undefined) return;

  adSignalsTimer = window.setTimeout(() => {
    adSignalsTimer = undefined;

    const signals = buildAdSignals({
      theme,
      openNames: tabs.map((tab) => tab.name),
      rootFileNames,
    });

    // Nothing changed, so nothing is sent. Re-rendering the tab strip does not mean the
    // set of open languages moved, and the main process would only recompute the same tags.
    const encoded = JSON.stringify(signals);
    if (encoded === lastAdSignals) return;

    lastAdSignals = encoded;
    window.adcode.ads.reportSignals(signals);
  }, 250);
}

/*
 * Service notices - an outage, planned downtime, something worth knowing.
 *
 * Not auto-dismissed: unlike a sponsored card, this is something the reader is meant to
 * act on or at least finish reading. The main process only ever sends each notice once
 * per machine, so leaving it on screen cannot become nagging.
 */
window.adcode.notices.onShow((all) => {
  // Somebody new hears warnings at once; everything else waits for the end of their quiet half
  // hour and then arrives one at a time (calmStart.ts), not as a stack on their first screen.
  const warnings = all.filter((notice) => notice.severity === "warning");
  const held = holdUntilCalm(all.filter((notice) => notice.severity !== "warning"), (notice) => showNotices([notice]), Date.now());
  showNotices(held ? warnings : all);
});

function showNotices(notices: Parameters<Parameters<typeof window.adcode.notices.onShow>[0]>[0]): void {
  for (const notice of notices) {
    notifications.show({
      title: notice.title,
      body: notice.body,
      tone: notice.severity === "warning" ? "warning" : "info",
      ...(notice.imageUrl === undefined ? {} : { image: { src: notice.imageUrl, alt: notice.imageAlt ?? "" } }),
      ...(notice.buttons === undefined ? {} : {
        actions: notice.buttons.map((label, index) => ({ label, run: () => void window.adcode.notices.open(notice.noticeId, index) })),
      }),
    });
  }
}

/* ── When the assistant finishes, and Phone link ──────────────────────────── */

/*
 * Two things that reach past this window: the computer going to sleep once the work is done
 * (main/powerAfterTasks.ts) and a phone chatting with it (main/phoneLink.ts). Each has a chip in
 * the status bar while it is on, so neither is ever a surprise; the countdown takes over the
 * window, because "your computer is about to shut down" is not a toast.
 */
const powerCountdown = createPowerCountdown(document.body);
const powerChip = document.getElementById("status-power") as HTMLButtonElement;
const phoneChip = document.getElementById("status-phone") as HTMLButtonElement;
const paintPowerChip = (state: Awaited<ReturnType<typeof window.adcode.power.state>>): void => {
  const text = powerChipText(state);
  powerChip.hidden = text === null;
  powerChip.textContent = text ?? "";
  powerChip.title = "What this computer does when the assistant finishes. Click to change.";
  powerCountdown.update(state);
};
const paintPhoneChip = (state: Awaited<ReturnType<typeof window.adcode.phone.state>>): void => {
  const text = phoneChipText(state);
  phoneChip.hidden = text === null;
  phoneChip.textContent = text ?? "";
  phoneChip.dataset["status"] = state.status;
  phoneChip.title = "Phone link: chat with this computer from your phone. Click to manage.";
};
powerChip.addEventListener("click", () => void openPowerDialog());
phoneChip.addEventListener("click", () => void openPhoneLinkDialog());
void window.adcode.power.state().then(paintPowerChip, () => undefined);
void window.adcode.phone.state().then((state) => { phoneWasOn = state.enabled; knownPhones = new Set(state.phones.map((phone) => phone.id)); paintPhoneChip(state); }, () => undefined);
window.adcode.power.onChanged(paintPowerChip);
let knownPhones = new Set<string>();
let phoneWasOn: boolean | null = null;
window.adcode.phone.onChanged((state) => {
  paintPhoneChip(state);
  // Switched on somewhere else (Settings, the phone chip): show the QR code to scan next.
  if (phoneWasOn === false && state.enabled && document.querySelector(".phone-link-dialog[open]") === null) void openPhoneLinkDialog();
  phoneWasOn = state.enabled;
  // A phone joining is said once, with the way to send it away.
  for (const phone of state.phones) {
    if (knownPhones.has(phone.id)) continue;
    notifications.show({
      title: "A phone is connected",
      body: `${phone.label} can now chat with ADCode on this computer.`,
      tone: "info",
      actions: [{ label: "Disconnect", run: () => void window.adcode.phone.disconnect(phone.id) }, { label: "OK", run: () => undefined }],
    });
  }
  knownPhones = new Set(state.phones.map((phone) => phone.id));
});
// Before a shutdown or hibernate, everything open is saved: an unsaved tab would block it.
window.adcode.power.onSaveFiles(() => { void commands.run("file.saveAll"); });

/* ── Live collaboration ───────────────────────────────────────────────────── */

const collabSession = createCollabSession({
  editorHost,
  workspaceRoot: () => workspaceRoot,
  openPaths: () => tabs.map((tab) => tab.path),
  activePath: () => activePath,
});

const collabPanel = createCollabPanel({
  host: document.body,
  anchor: el("status-collab"),
  notify: (message) => setStatus(message, 6000),
  refuse,
  confirm: (title, body, confirmLabel) =>
    confirmDialog.ask({ title, body, confirmLabel }),
  prompt: (title, body, value) => promptDialog.ask({ title, body, value }),
  openProjects: () => projectsPanel.open(),
});

const projectsPanel = createProjectsPanel({
  workspaceRoot: () => workspaceRoot,
  openProject: async root => { await openProjectFolder(root); },
});
// Shared projects are paused. Keep stored projects and conversations intact.
el("open-projects").hidden = true;

/**
 * The one Share button. With nothing running it asks the only question that matters - a copy, or
 * live together - and hands off to the Artifacts page's flows; with a session running it manages
 * that session, as before. It used to be hidden unless a session was already running, which left
 * sharing behind a page most people never opened.
 */
let collabMode = "off";
function openShare(): void {
  window.adcode.usageStats.record("event:share_chooser_opened");
  openShareChooser({
    sendCopy: () => { window.adcode.usageStats.record("event:share_chose_copy"); openArtifacts("project"); artifactsPage.shareProject(); },
    workLive: () => { window.adcode.usageStats.record("event:share_chose_live"); openArtifacts("discover"); artifactsPage.workTogether(); },
    join: () => { window.adcode.usageStats.record("event:share_chose_join"); openArtifacts("discover"); artifactsPage.focusJoin(); },
  });
}
el("status-collab").addEventListener("click", () => {
  window.adcode.milestones.record("collab_opened");
  if (collabMode === "off") openShare();
  else collabPanel.toggle();
});
document.getElementById("join-discord")?.addEventListener("click", () => { window.adcode.milestones.record("discord_opened"); window.open("https://discord.gg/WH2UBsQd3", "_blank", "noopener"); });

window.adcode.collab.onStatus((status) => {
  projectsPanel.update(status);
  collabPanel.update(status);
  collabSession.applyStatus(status);

  /*
   * The status bar says what is actually happening, in words.
   *
   * "Share" when nothing is running, a person count when it is. This is the only indicator in
   * the window for a state where other people can read and change these files, so it does not
   * get to be a subtle icon change.
   */
  const guests = Math.max(0, status.participants.length - 1);
  const label = el("status-collab-label");
  collabMode = status.mode;

  if (status.mode === "hosting") {
    label.textContent = guests === 0 ? "Sharing" : `Sharing · ${guests}`;
  } else if (status.mode === "joined") {
    label.textContent = "In session";
  } else if (status.mode === "connecting") {
    label.textContent = "Connecting…";
  } else {
    label.textContent = "Share";
  }

  el("status-collab").dataset["state"] = status.mode;
  /*
   * The same words, in the second place they are needed.
   *
   * The status bar had room for them beside the icon; the frame's rail is a 40px square with
   * room for the icon alone, so there the same sentence becomes the tooltip and the accessible
   * name. Written on every status rather than on mode changes, because the number of people in
   * the session moves without the mode moving.
   */
  const control = el("status-collab");
  if (status.mode === "off") collabPanel.close();
  const spoken = label.textContent ?? "Share";
  const words = status.mode === "off" ? "Share this project - send a copy or work on it live" : `Live session - ${spoken}`;
  control.dataset["tip"] = words;
  control.setAttribute("aria-label", words);
});

window.adcode.collab.onDocUpdate((path, update) =>
  collabSession.applyDocUpdate(path, update),
);
window.adcode.collab.onPresence((presence) =>
  collabSession.applyPresence(presence),
);
window.adcode.collab.onNotice((detail) => setStatus(detail, 6000));

window.adcode.collab.onCommitRequest((request) => {
  void (async () => {
    /*
     * A guest asked for a commit, and only the host can answer.
     *
     * Asked rather than applied. The commit runs under the host's git identity on the host's
     * machine, so it is the host's decision - and the message is shown as the guest wrote it,
     * because approving a commit whose message you have not read is not approval.
     */
    const approved = await confirmDialog.ask({
      title: `${request.participantName} wants to commit`,
      body: `Their message: "${request.message}"\n\nThis will commit the staged changes on this machine, under your git identity.`,
      confirmLabel: "Commit",
      cancelLabel: "Decline",
    });

    if (!approved) {
      await window.adcode.collab.decideCommit(
        request.id,
        false,
        "The host declined.",
      );
      return;
    }

    // `Co-authored-by` so the guest's contribution is recorded in the history even though this
    // machine's identity signed it.
    const message = `${request.message}\n\nCo-authored-by: ${request.participantName} <collab@adcode.local>`;
    const outcome = await window.adcode.git.commit(message);

    await window.adcode.collab.decideCommit(
      request.id,
      outcome.ok,
      outcome.ok ? "committed" : outcome.message,
    );

    setStatus(
      outcome.ok
        ? `Committed for ${request.participantName}.`
        : `Commit failed: ${outcome.message}`,
      6000,
    );
    void sourceControl.refresh();
  })();
});

const earningsPopover = createEarningsPopover({
  onRequestClose: () => closePrimaryPopup("earnings"),
  openSettings: () => openSettings("pointer"),
  openInvite: () => openInvite("pointer"),
});

const earningsShell = createPopupShell({
  id: "earnings",
  title: "Earnings",
  size: "anchored",
  modal: false,
  host: popupPrimaryHost,
  content: earningsPopover.element,
  onRequestClose: () => closePrimaryPopup("earnings"),
});
registerPrimaryPopup("earnings", earningsShell, earningsPopover);

const earningsActivity = el<HTMLButtonElement>("open-earnings");
earningsActivity.addEventListener("click", () =>
  togglePrimaryPopup("earnings", earningsShell, earningsActivity, "pointer"),
);

/*
 * Invite & earn. Anchored to the Earnings button because that is the door people already
 * use for money; the command palette, the feature library and the earnings card all open it.
 */
const invitePanel = createInvitePanel({
  notify: (text) => setStatus(text, 4000),
  workspaceRoot: () => workspaceRoot,
  onRequestClose: () => closePrimaryPopup("invite"),
});
const inviteShell = createPopupShell({
  id: "invite",
  title: "Invite & earn",
  size: "medium",
  modal: true,
  host: popupPrimaryHost,
  content: invitePanel.element,
  initialFocus: () => invitePanel.element.querySelector<HTMLElement>(".invite-copy"),
  onRequestClose: () => closePrimaryPopup("invite"),
});
registerPrimaryPopup("invite", inviteShell, invitePanel);

function openInvite(input: LayoutInput = "keyboard"): void {
  openPrimaryPopup("invite", inviteShell, earningsActivity, input);
}

window.adcode.ads.onEarnings((earnings) => {
  // A cached mirror of a server value (§1). The renderer never computes money.
  el("status-earnings").textContent = earnings.hasServerBalance
    ? `${earnings.availableLabel} earned`
    : "";

  // The popover redraws whether or not it is open, so opening it never shows a stale figure
  // for the frame before the next tick arrives.
  earningsPopover.update(earnings);
});

document.addEventListener("keydown", (event) => {
  // Escape dismisses a sponsored toast, matching every other transient surface.
  // Guarded on defaultPrevented: the popup coordinator above consumes Escape for an
  // open shell, and without this every popup dismissal also killed (and reported a
  // dismissed receipt for) the live sponsored toast.
  if (event.key === "Escape" && !event.defaultPrevented) notifications.dismissAll();
});

// EditorWorkspace owns its own observer. Avoid re-laying out both editors when
// only the terminal changes, and merge resize bursts into one terminal fit.
const terminalLayoutFrame = createFrameTask(() => terminal?.fit());
const resizeObserver = new ResizeObserver(() => terminalLayoutFrame.schedule());
resizeObserver.observe(el("terminal-surface"));

/* ── Boot ─────────────────────────────────────────────────────────────── */

async function boot(): Promise<void> {
  applySettings(await window.adcode.settings.read());

  // Awaited, unlike the version below it: the menu bar is built from these, and drawing it
  // once with the factory shortcuts and again with the user's would be a visible flicker on
  // every launch for anyone who has rebound anything.
  applyKeybindings(await window.adcode.keybindings.read().catch(() => ({})));

  // Not awaited into the rest of the launch: the version is the least urgent thing on the
  // screen, and an IPC round trip for it should not hold up the window.
  void window.adcode.app.info().then(
    (info) => {
      el("status-version").textContent = `ADCode ${info.version}`;
    },
    () => {
      /* the corner simply says nothing about the version */
    },
  );

  void refreshMenuRecents();
  void refreshAccountLabel();

  // §1: reduce-motion follows the OS unless Settings > Appearance > Motion overrides it.
  syncMotion();

  const profilesRequest = window.adcode.terminal.profiles().catch(() => [] as TerminalProfile[]);

  // §4: "Restore workspace" reopens the folder in the main process, so the workspace is
  // already set by the time this asks for it.
  const restored = await window.adcode.session.restore();

  // Before the tree and the editors, so nothing is laid out at the default width and then
  // moved - which shows up as a visible jump on every launch.
  if (restored.layout !== undefined) {
    sidebarWidth = restored.layout.sidebarWidth;
    panelHeight = restored.layout.panelHeight;
    if (
      restored.layout.sidebarView !== undefined &&
      isSidebarView(restored.layout.sidebarView)
    ) {
      layoutState = reduceWorkbenchLayout(layoutState, {
        type: "restore-sidebar-view",
        view: restored.layout.sidebarView,
      });
      renderWorkbenchLayout("keyboard");
    }
    applyLayout();
  }

  const existing = await window.adcode.workspace.current();
  if (existing !== null) {
    workspaceRoot = existing.root;
    void refreshRootFiles();
    setRendererWorkspace(existing.root);
    el("sidebar-subtitle").textContent = existing.name;
    setStatusWorkspace(existing.root);
    commandCentre.setWorkspace(existing.name);
    await renderTree(existing.root);
  }

  if (isIdeWindow) for (const file of restored.openFiles) await openFile(file);
  if (
    isIdeWindow &&
    restored.activeFile !== null &&
    tabs.some((tab) => tab.path === restored.activeFile)
  ) {
    activateTab(restored.activeFile);
  }

  /*
   * The same fan-out the open and close routes do.
   *
   * Session restore is the route that gets forgotten - no user action triggers it - so the
   * create buttons stayed greyed out and the welcome screen kept an empty recents list on every
   * launch after the first, which is the ordinary case. docs/STATUS.md records this exact shape of
   * bug about language servers; it is the same one.
   */
  syncRootCreateButtons();
  void welcome.refresh();

  terminalProfiles = await profilesRequest;
  defaultProfileId = terminalProfiles[0]?.id ?? "";
  registerProfileCommands();

  // Only start recording once the restore is done, so a failed reopen cannot save an
  // empty session over a good one.
  sessionReady = true;
  document.body.dataset["sessionReady"] = "true";

  await offerRecovery();

  /*
   * Reopening files must not change the working mode: restore flips nothing while
   * `sessionReady` is false, but anything after this point (recovery, a click) may
   * switch to Code and immediately persist it. So the saved mode is applied last,
   * after every launch-time file open, and then recorded as the baseline.
   */
  // Window roles are fixed. A saved editor session cannot turn Vibe into an IDE.
  assistantDock?.setMode(isIdeWindow ? "code" : "vibe", isIdeWindow);
  rememberSession();
  window.adcode.window.ready();
  if (pendingOpenIntent !== null) {
    const intent = pendingOpenIntent;
    pendingOpenIntent = null;
    applyOpenIntent(intent);
  }
}

/* ── Commands, shortcuts, and the menu bar (§3) ───────────────────────── */

const platform = navigator.userAgent.includes("Mac") ? "darwin" : "win32";

/*
 * The window's corners belong to different tools per platform, and CSS cannot ask which: Windows
 * draws its caption buttons over the top-right of the window, macOS puts the traffic lights over
 * the top-left. `webFrame.css` leaves room on whichever side needs it, reading this attribute.
 *
 * Not on the web: a browser tab has no caption buttons and no traffic lights, and its own
 * `platform` string would only tell the frame to leave room for someone else's furniture.
 */
if (!isWebSurface()) document.documentElement.dataset["platform"] = platform;

let untitledCount = 0;

const commands = createCommandRegistry({
  runEditorAction: (actionId) => editorHost.runAction(actionId),
  onUnknown: (id) => setStatus(`Nothing is bound to ${id} yet.`, 3000),
  // Plugin commands carry plugin ids, which may be private Studio drafts: counted under one name.
  onRun: (id) => window.adcode.usageStats.record(id.startsWith("plugin.") ? "event:plugin_command_run" : `cmd:${id}`),
});

/** The shell command that runs a file, by extension. */
function runnerFor(relative: string): string | null {
  const quoted = `"${relative}"`;
  const extension = relative.toLowerCase().split(".").pop() ?? "";

  const runners: Readonly<Record<string, string>> = {
    ts: `node ${quoted}`,
    mts: `node ${quoted}`,
    js: `node ${quoted}`,
    mjs: `node ${quoted}`,
    cjs: `node ${quoted}`,
    py: `python ${quoted}`,
    sh: `bash ${quoted}`,
    ps1: `powershell -File ${quoted}`,
    rb: `ruby ${quoted}`,
    go: `go run ${quoted}`,
    rs: "cargo run",
  };

  return runners[extension] ?? null;
}

/** The grey line the sidebar shows when there is nothing to list. */
function hint(text: string): HTMLElement {
  const paragraph = document.createElement("p");
  paragraph.className = "empty-hint";
  paragraph.textContent = text;
  return paragraph;
}

/**
 * Save the active buffer under a new name.
 *
 * The old tab is replaced rather than duplicated: "save as" moves where you are working,
 * it does not leave you editing the file you just copied from.
 */
async function saveActiveAs(): Promise<void> {
  if (activePath === null) return;

  const text = editorHost.text(activePath);
  if (text === null) return;

  const target = await window.adcode.files.saveAs(text, basename(activePath));
  if (target === null) return;

  closeTab(activePath);
  await openFile(target);
  setStatus("Saved.", 1500);
  void sourceControl.refresh();
}

/** Move to the next or previous open editor, wrapping at the ends. */
function stepEditor(step: number): void {
  if (tabs.length < 2 || activePath === null) return;

  const at = tabs.findIndex((tab) => tab.path === activePath);
  activateTab(tabs[(at + step + tabs.length) % tabs.length]!.path);
}

function showShortcuts(): void {
  shortcutsDialog.open();
}

/** Everything the menu bar, the keyboard, and the palette can ask for. */
/*
 * The discovery surfaces are built after the registry they invoke. These honest fallbacks
 * keep the commands useful during construction, then Tasks 3 and 5 replace the callbacks
 * with their complete surfaces without re-registering ids.
 */
let openFeatureLibrary: () => void = () => helpGuide.open();
let openUniversalSearch: (seed?: string) => void = (seed = "") =>
  palette.open(
    seed.trimStart().startsWith(">")
      ? seed.trimStart().slice(1).trimStart()
      : seed,
  );

function registerCommands(): void {
  const add = (
    id: string,
    title: string,
    run: (arg?: string) => void | Promise<void>,
  ): void => commands.register({ id, title, run });

  /* File */
  add("file.new", "New File", () => {
    // An untitled buffer has no path until it is saved, so it lives under a key that
    // cannot collide with one.
    const key = `adcode-untitled:${++untitledCount}`;

    editorHost.open(key, "", "plaintext");
    tabs.push({ path: key, name: `Untitled-${untitledCount}`, dirty: false, kind: "text" });
    activateTab(key);
  });
  add("workspace.open", "Open Folder", () => openFolder());

  add("file.open", "Open File", () => {
    void (async () => {
      const picked = await window.adcode.files.openDialog();
      if (picked !== null) await openPickedFile(picked);
    })();
  });

  /*
   * The discoverable route into image preview.
   *
   * Opening an image from the tree needs no command - it previews on its own. This
   * exists so the feature library, the palette, and universal search have something to
   * offer besides "click a PNG and see". It picks a file and says so when it is not an
   * image, rather than opening text it was not asked for.
   */
  add("file.openImage", "Open Image Preview", () => {
    void (async () => {
      const picked = await window.adcode.files.openDialog();
      if (picked === null) return;
      if (!isImagePath(picked)) {
        setStatus("That is not a supported image (png, jpg, gif, webp, svg, ico, bmp).", 4000);
        return;
      }
      await openPickedFile(picked);
    })();
  });

  add("workspace.openRecent", "Open Recent Folder", () => {
    void (async () => {
      const recents = await window.adcode.workspace.recents();

      if (recents.length === 0) {
        setStatus(
          "No recent folders yet - the ones you open are remembered here.",
          4000,
        );
        return;
      }

      const picked = await promptDialog.ask({
        title: "Open Recent",
        body: "Start typing to filter, or pick from the list.",
        value: recents[0]?.path ?? "",
        suggestions: recents.map((folder) => folder.path),
        confirmLabel: "Open",
      });

      if (picked !== null) await openProjectFolder(picked);
    })();
  });

  /*
   * The rows in File > Open Recent.
   *
   * One command taking a path, not one command per folder: the palette lists everything
   * registered, and a dozen `workspace.openRecent:E:/…` entries would push out the
   * commands people actually type. The path arrives from the menu model, which got it
   * from the same recents list this reads.
   */
  add("workspace.openRecentAt", "Open Recent Folder by Path", async (path) => {
    if (path === undefined) return;
    await openProjectFolder(path);
  });

  /*
   * Another project beside this one. The new window is a project of its own: its own file tree,
   * terminal, source control and chats, while this window keeps the folder it has.
   */
  add("workspace.newWindow", "New Window for Another Project", () => {
    void window.adcode.window.openProject().then((opened) => {
      if (!opened) setStatus("This version opens one project per tab - open another tab instead.", 4000);
    });
  });
  add("workspace.openRecentNewWindow", "Open Recent Folder in New Window", () => {
    void (async () => {
      const recents = await window.adcode.workspace.recents();
      const picked = await promptDialog.ask({
        title: "Open in a new window",
        body: "A recent folder, or the full path of any folder. It opens beside this project, which stays open here.",
        value: recents.find((folder) => folder.path !== workspaceRoot)?.path ?? "",
        suggestions: recents.map((folder) => folder.path),
        confirmLabel: "Open in new window",
      });
      if (picked === null || picked.trim() === "") return;
      if (!(await window.adcode.window.openProject(picked.trim()))) setStatus(`Could not open ${picked.trim()}: it is not a folder on this computer.`, 5000);
    })();
  });

  add("workspace.clearRecents", "Clear Recently Opened", async () => {
    await window.adcode.workspace.clearRecents();
    await refreshMenuRecents();
    void welcome.refresh();
    setStatus("Recent folders cleared.", 2500);
  });

  add("workspace.clone", "Clone Repository", () => void cloneRepository());
  add("workspace.close", "Close Folder", async () => {
    await window.adcode.workspace.close();
    await clearWorkspaceView();
  });
  add("file.saveAs", "Save As", () => saveActiveAs());
  add("file.save", "Save", () => saveActive());
  add("file.saveAll", "Save All", async () => {
    for (const tab of [...tabs]) await savePath(tab.path);
    setStatus("Saved all.", 1500);
  });
  add("file.revert", "Revert File", async () => {
    if (activePath === null || editorHost.isReadOnly(activePath)) return;
    if (await reloadFile(activePath)) setStatus("Reverted.", 1500);
  });
  add("editor.close", "Close Editor", () => {
    if (activePath !== null) closeTab(activePath);
  });
  add("editor.closeAll", "Close All Editors", () => {
    for (const tab of [...tabs]) closeTab(tab.path);
  });
  add("settings.open", "Preferences", () => openSettings("keyboard"));
  // Settings to and from a file, for a second computer or a reinstall. The same as the Settings footer.
  const settingsFile = (kind: "export" | "import"): void => {
    if (isWebSurface()) {
      setStatus("Export and import of settings are in the desktop app.", 4000);
      return;
    }
    const run = kind === "export" ? window.adcode.settings.exportToFile() : window.adcode.settings.importFromFile();
    void run.then((outcome) => {
      const message = settingsFileMessage(kind, outcome);
      if (message !== null) setStatus(message, 6000);
    }, () => setStatus(kind === "export" ? "Could not export settings." : "Could not import settings.", 4000));
  };
  add("settings.export", "Settings: Export to a File", () => settingsFile("export"));
  add("settings.import", "Settings: Import from a File", () => settingsFile("import"));
  add("account.open", "Open Account", () => accountMenu.open());
  // What it would cost, typed confirmation, then the server deletes it (dialogs/accountDeletionDialog.ts).
  // The web version deletes through its account panel, which signs in again in the browser.
  add("account.delete", "Account: Delete Account…", () => {
    if (isWebSurface()) openWebAccount("delete-account");
    else openAccountDeletion();
  });
  // Asks the server now. Banned: the banned screen comes up (renderer/accountBan.ts); otherwise say so.
  add("account.checkStanding", "Account: Check Account Standing", () => {
    void window.adcode.account.ban(true)
      .then((state) => { if (!state.banned) setStatus("Your ADCode account is in good standing.", 4000); })
      .catch(() => setStatus("Couldn't reach ADCode to check your account. Try again in a moment.", 4000));
  });

  /* Edit - Monaco owns these, so they are triggered rather than reimplemented (§2). */
  commands.registerEditorAction("edit.undo", "Undo", "undo");
  commands.registerEditorAction("edit.redo", "Redo", "redo");
  commands.registerEditorAction("edit.find", "Find", "actions.find");
  commands.registerEditorAction(
    "edit.replace",
    "Replace",
    "editor.action.startFindReplaceAction",
  );
  commands.registerEditorAction(
    "edit.toggleLineComment",
    "Toggle Line Comment",
    "editor.action.commentLine",
  );
  commands.registerEditorAction(
    "edit.toggleBlockComment",
    "Toggle Block Comment",
    "editor.action.blockComment",
  );
  commands.registerEditorAction(
    "edit.format",
    "Format Document",
    "editor.action.formatDocument",
  );

  // Clipboard reaches the focused control through Electron's native menu roles for
  // real keystrokes; these commands exist so menu, palette, and shortcut
  // invocations do the same work instead of silently failing. A bare
  // `document.execCommand("copy")` copies nothing without a copy-event handler
  // (chat transcript, terminal selection), and paste was a no-op message.
  function focusedTerminal(): boolean {
    const active = document.activeElement;
    return (
      active instanceof HTMLElement && active.closest(".terminal-tab-body, .xterm") !== null
    );
  }
  async function copySelection(): Promise<void> {
    // xterm keeps its own selection off the DOM, so route there first.
    if (focusedTerminal()) {
      terminalPanel().copy();
      return;
    }
    const text = window.getSelection()?.toString() ?? "";
    if (text.length > 0) {
      try {
        await window.adcode.clipboard.writeText(text);
        return;
      } catch {
        // Fall through to the legacy path below.
      }
    }
    document.execCommand("copy");
  }
  async function cutSelection(): Promise<void> {
    if (focusedTerminal()) {
      terminalPanel().copy();
      return;
    }
    const text = window.getSelection()?.toString() ?? "";
    if (text.length === 0) {
      document.execCommand("cut");
      return;
    }
    try {
      await window.adcode.clipboard.writeText(text);
    } catch {
      document.execCommand("copy");
      return;
    }
    const active = document.activeElement;
    if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
      const start = active.selectionStart ?? 0;
      const end = active.selectionEnd ?? 0;
      active.setRangeText("", start, end, "end");
      active.dispatchEvent(new InputEvent("input", { bubbles: true }));
    } else if (active instanceof HTMLElement && active.isContentEditable) {
      document.execCommand("delete");
    }
    // A read-only selection (chat transcript) is copied above; there is
    // nothing to delete, which is exactly what native Cut does there.
  }
  async function pasteIntoFocused(): Promise<void> {
    if (focusedTerminal()) {
      terminalPanel().paste();
      return;
    }
    let text = "";
    try {
      text = await window.adcode.clipboard.readText();
    } catch {
      text = "";
    }
    if (text.length === 0) {
      setStatus("Clipboard is empty.", 2500);
      return;
    }
    const active = document.activeElement;
    if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
      const start = active.selectionStart ?? active.value.length;
      const end = active.selectionEnd ?? start;
      active.setRangeText(text, start, end, "end");
      active.dispatchEvent(new InputEvent("input", { bubbles: true }));
      return;
    }
    if (active instanceof HTMLElement && active.isContentEditable) {
      document.execCommand("insertText", false, text);
      return;
    }
    setStatus("Focus a text field or the terminal, then paste.", 3000);
  }
  add("edit.cut", "Cut", () => {
    void cutSelection();
  });
  add("edit.copy", "Copy", () => {
    void copySelection();
  });
  add("edit.paste", "Paste", () => {
    void pasteIntoFocused();
  });

  /* Selection */
  commands.registerEditorAction(
    "selection.all",
    "Select All",
    "editor.action.selectAll",
  );
  commands.registerEditorAction(
    "selection.expand",
    "Expand Selection",
    "editor.action.smartSelect.expand",
  );
  commands.registerEditorAction(
    "selection.shrink",
    "Shrink Selection",
    "editor.action.smartSelect.shrink",
  );
  commands.registerEditorAction(
    "selection.copyLineUp",
    "Copy Line Up",
    "editor.action.copyLinesUpAction",
  );
  commands.registerEditorAction(
    "selection.copyLineDown",
    "Copy Line Down",
    "editor.action.copyLinesDownAction",
  );
  commands.registerEditorAction(
    "selection.moveLineUp",
    "Move Line Up",
    "editor.action.moveLinesUpAction",
  );
  commands.registerEditorAction(
    "selection.moveLineDown",
    "Move Line Down",
    "editor.action.moveLinesDownAction",
  );
  commands.registerEditorAction(
    "selection.duplicate",
    "Duplicate Selection",
    "editor.action.duplicateSelection",
  );
  commands.registerEditorAction(
    "selection.cursorAbove",
    "Add Cursor Above",
    "editor.action.insertCursorAbove",
  );
  commands.registerEditorAction(
    "selection.cursorBelow",
    "Add Cursor Below",
    "editor.action.insertCursorBelow",
  );
  commands.registerEditorAction(
    "selection.addNextOccurrence",
    "Add Next Occurrence",
    "editor.action.addSelectionToNextFindMatch",
  );
  commands.registerEditorAction(
    "selection.selectAllOccurrences",
    "Select All Occurrences",
    "editor.action.selectHighlights",
  );

  /* View */
  add("palette.open", "Command Palette", () => palette.toggle());
  add("features.open", "All Features", () => openFeatureLibrary());
  add("search.universal", "Search All of ADCode", () => openUniversalSearch());
  add("view.fullScreen", "Toggle Full Screen", () =>
    window.adcode.window.toggleFullScreen(),
  );
  add("view.toggleSidebar", "Toggle Side Bar", () => {
    if (assistantDock?.mode() === "vibe") { assistantDock.toggleVibeSidebar(); return; }
    if (layoutState.sidebarOpen) closeSidebar("keyboard");
    else showView(layoutState.activeSidebarView, "keyboard");
  });
  add("view.togglePanel", "Toggle Panel", () => void togglePanel());
  // Zoom and Text size are settings, so a shortcut moves the row and survives a restart.
  const zoomTo = (direction: number): void => {
    const next = stepZoom(settingsValues[ZOOM_SETTING], direction);
    stepAppearance(ZOOM_SETTING, next, `Zoom ${zoomLabel(next)}`);
  };
  const textTo = (direction: number): void => {
    const next = stepTextSize(settingsValues[TEXT_SIZE_SETTING], direction);
    stepAppearance(TEXT_SIZE_SETTING, next, `Text size: ${textSizeLabel(next)}`);
  };
  add("view.zoomIn", "Zoom In", () => zoomTo(1));
  add("view.zoomOut", "Zoom Out", () => zoomTo(-1));
  add("view.zoomReset", "Reset Zoom", () => zoomTo(0));
  add("view.textBigger", "Bigger Text", () => textTo(1));
  add("view.textSmaller", "Smaller Text", () => textTo(-1));
  add("view.textReset", "Reset Text Size", () => textTo(0));
  add("view.explorer", "Explorer", () => showView("explorer"));
  add("view.search", "Find in Files", () => showView("search"));
  add("view.structure", "Structure", () => {
    structurePopup.open("file");
    openPrimaryPopup(
      "structure",
      structureShell,
      structureActivity,
      "keyboard",
    );
  });
  add("view.projectMap", "Explain This Project", () => {
    structurePopup.open("project");
    openPrimaryPopup(
      "structure",
      structureShell,
      structureActivity,
      "keyboard",
    );
  });
  add("editor.insertTemplate", "Insert File Template", () => insertTemplate());
  add("view.scm", "Source Control", () =>
    openSourceControlWorkspace("keyboard"),
  );
  add("view.problems", "Problems", () => bottomPanel.show("problems"));
  add("view.output", "Output", () => bottomPanel.show("output"));
  add("view.debugConsole", "Debug Console", () => bottomPanel.show("debug"));
  add("view.ports", "Ports", () => bottomPanel.show("ports"));
  add("view.earnings", "Earnings", () =>
    openPrimaryPopup("earnings", earningsShell, earningsActivity, "keyboard"),
  );
  // Ad earnings into AI credits, in the earnings card; withdrawing happens on the website.
  const openCreditConversion = (): void => {
    openPrimaryPopup("earnings", earningsShell, earningsActivity, "keyboard");
    earningsPopover.openConversion();
  };
  add("ads.convertEarnings", "Earnings: Convert to AI Credits", openCreditConversion);
  // The web keeps earnings in its account panel, which asks for the same card (web/accountPanel.tsx).
  document.addEventListener(OPEN_CREDIT_CONVERSION_EVENT, openCreditConversion);
  add("ads.withdrawEarnings", "Earnings: Withdraw on the Website", () => void window.open(WITHDRAW_URL, "_blank", "noopener,noreferrer"));
  // Pay per card depends on the country (2026-11-25); the earnings card shows this person's own rate.
  add("ads.payPerCard", "Earnings: Pay per Card Where I Am", () => openPrimaryPopup("earnings", earningsShell, earningsActivity, "keyboard"));
  add("invite.open", "Invite & Earn", () => openInvite("keyboard"));
  add(
    "collab.leave",
    "Live Session: Leave",
    () => void window.adcode.collab.leave(),
  );
  add("preview.toggle", "Toggle Live Preview", () => void previewPane.toggle());
  add("preview.reload", "Reload Live Preview", () => previewPane.reload());
  add("preview.restart", "Restart Live Preview Server", () => void previewPane.restart());
  add("preview.maximise", "Maximise or Restore Live Preview", () =>
    previewPane.toggleMaximised(),
  );
  add("view.resetFloatingPanels", "Reset Floating Panel Positions", () => {
    resetAllFloatingPanels();
    previewPane.resetGeometry();
    setStatus("Floating panels are back in their default places.", 2500);
  });
  add(
    "preview.switchMode",
    "Switch Preview Between Project and Files",
    () => void previewPane.switchMode(),
  );
  add("preview.device", "Check Preview at Another Screen Size", () =>
    previewPane.toggleDevice(),
  );
  add("preview.inspect", "Inspect a Preview Element's Size and Spacing", () =>
    previewPane.toggleInspect(),
  );
  add("run.file", "Run Active File", () => runButton.activate());
  add("ai.toggle", "Assistant", () => chat.toggle());
  add("ai.fullAccess", "Full Access: Let the Assistant Do Anything", () => { showChatSurface(); chat.requestFullAccess(); });
  add("ai.connect", "Connect a Model", () => connectView.open());
  add("ai.chooseModel", "AI: Choose Model and Reasoning", () => { showChatSurface(); chat.openModelPicker(); });
  add("ai.useCodingCli", "Use a Coding CLI (Claude Code, Codex, OpenCode)", async () => {
    // The first CLI that can answer in the chat, else the first one found, else Claude Code's page.
    const status = await window.adcode.ai.status().catch(() => null);
    const clis = status?.providers.filter((provider) => provider.cli !== undefined) ?? [];
    const best = clis.find((provider) => provider.cli?.installed === true && provider.cli.headless) ?? clis.find((provider) => provider.cli?.installed === true) ?? clis[0];
    connectView.select(best?.id ?? "cli-claude");
  });
  add("onboarding.moveIn", "Move In: Bring Your AI Accounts and Conversations", () => openMoveInDialog());
  add("ai.askMockup", "Ask the Assistant for a Mockup", () => { showChatSurface(); chat.draft("Sketch a mockup of "); });
  add("tools.sortSkills", "Tools: Sort, Pin and Group Skills", () => openTools("skills"));
  add("collab.liveRoom", "Live Room: Who Is Online and Room Chat", () => { showChatSurface(); chat.toggleLiveRoom(); });
  add("collab.teamArea", "Team: Show Shared Project Sessions", () => switchWorkArea("team"));
  add("collab.soloArea", "Solo: Show My Own Conversations", () => switchWorkArea("solo"));
  add("collab.connectGitHub", "Team: Connect This Project to GitHub", () => { switchWorkArea("team"); sharedWorkspaceView().connectGitHub(); });
  add("chat.sortConversations", "Conversations: Sort and Pin", () => {
    if (workAreaSwitch.current() === "team") switchWorkArea("solo");
    showChatSurface();
    assistantDock?.revealHistory();
    requestAnimationFrame(() => document.querySelector<HTMLSelectElement>(".vibe-history-host .chat-history-sort, .chat-history-sort")?.focus());
  });
  // History grouped by project folder: opens the list at this project's group header.
  add("chat.projectGroups", "Conversations: Show Chats by Project", () => {
    if (workAreaSwitch.current() === "team") switchWorkArea("solo");
    showChatSurface();
    assistantDock?.revealHistory();
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".vibe-history-host .chat-project-toggle, .chat-project-toggle")?.focus());
  });
  // The chat switcher: every chat, searched, in one popup (Ctrl+E in the Vibe window).
  add("chat.switchChat", "Conversations: Switch to Another Chat", () => {
    if (workAreaSwitch.current() === "team") switchWorkArea("solo");
    chat.openChatSwitcher();
  });
  // The welcome tour, on demand. It does not yet open by itself: see welcomeTour.ts.
  add("onboarding.tour", "Show the Welcome Tour", () => openWelcomeTour(true, () => undefined));
  add("ai.importChats", "Import Conversations from Claude Code, Codex and OpenCode", () => openMoveInDialog());
  add("ai.exportChat", "Export This Conversation as Markdown", () => chat.exportConversation("markdown"));
  add("ai.exportChatJson", "Export This Conversation as JSON", () => chat.exportConversation("json"));
  add("browser.clearData", "Browser: Sign Out of Everything and Clear Its Data", () => {
    void window.adcode.browser.clearData().then(() => notifications.show({ title: "Browser", body: "The Browser's sign-ins, cookies and cache were cleared.", autoDismissMs: 8_000 }), () => notifications.show({ title: "Browser", body: "The Browser's data could not be cleared.", autoDismissMs: 8_000 }));
  });
  add("browser.annotate", "Annotate a Page: Pin What to Change and Send It to Chat", () => {
    if (!annotateCurrentPage()) notifications.show({ title: "Annotate", body: "Open a page in the Browser, or start the Preview, then press Annotate in its toolbar.", autoDismissMs: 8_000 });
  });
  add("ai.tagflow", "Choose Included Tagflow AI", () => connectView.open());
  add("ai.getFreeKey", "Get a Free AI Key", () => {
    connectView.showQuick();
    connectView.open();
  });
  add("workspace.newProject", "New Project from an Idea", async () => {
    const idea = await promptDialog.ask({
      title: "What do you want to build?",
      body: "ADCode makes a new folder for it in Documents › ADCode Projects, opens it and starts building.",
      placeholder: "A landing page for my bakery, with the menu and opening hours",
      confirmLabel: "Build it",
    });
    if (idea === null) return;
    if (!(await createProjectForIdea(idea))) return;
    const ready = await window.adcode.ai.status().then((status) => status.ready, () => false);
    if (ready) chat.ask(firstBuildPrompt(idea, true));
    else chat.draft(firstBuildPrompt(idea, true));
  });
  add("onboarding.open", "Show Welcome", () => onboarding.open());
  add("ai.complete", "Suggest Code with AI", () =>
    editorHost.triggerInlineCompletion(),
  );
  add("ai.newConversation", "New Conversation", () => chat.newConversation());
  add("ai.forkConversation", "AI: Fork This Conversation", () => chat.forkConversation());
  add("ai.showConversations", "AI: Show Working Chats", () => chat.showConversations());
  // Several agents at once: start a batch, and see every agent working in one place.
  add("ai.runParallel", "AI: Run in Parallel", () => { showChatSurface(); chat.openRunParallel(); });
  add("ai.runningNow", "AI: Show Running Now", () => { showChatSurface(); chat.showRunningNow(); });
  // File claims live on Running now's rows: each working chat lists the files it holds.
  add("ai.showFileClaims", "AI: Show Files Agents Are Editing", () => { showChatSurface(); chat.showRunningNow(); });
  add("ai.team", "Set Up AI Team", () => chat.openTeamSetup());
  add("ai.schedule", "Schedule an AI Message", () => chat.openScheduleComposer());
  add("ai.compactConversation", "AI: Compact Conversation", () => chat.compactConversation());
  add("ai.chatUsage", "AI: Show This Chat's Usage", () => chat.showChatUsage());
  add("power.whenDone", "AI: When the Assistant Finishes…", () => void openPowerDialog());
  add("power.cancel", "AI: Cancel Sleep or Shutdown", () => void window.adcode.power.cancel());
  add("phone.link", "Phone Link: Chat From Your Phone", () => void openPhoneLinkDialog());
  add("ai.showUsage", "AI: Show Usage", () => void openUsageDialog({ showConversations: () => chat.showConversations(), openChat: (id) => chat.openConversation(id) }));
  add("ai.showCredits", "AI: Show Free AI Credits", () => void openUsageDialog({ view: "limits" }));
  add("ai.showCliUsage", "AI: Show Claude Code and Codex Usage", () => void openUsageDialog({ view: "clis" }));
  add("ai.setGoal", "AI: Set a Goal (Keep Going Until Done)", () => chat.startCommand("goal"));
  add("ai.sideChat", "AI: Ask on the Side", () => chat.startCommand("btw"));
  add("ai.stashedPrompts", "AI: Stashed Prompts", () => chat.openStash());
  add("ai.findInChat", "AI: Find in This Conversation", () => chat.findInConversation());
  add("ai.checkHiddenText", "AI: Check the Clipboard for Hidden Characters", () => void checkClipboardForHiddenText());
  add("ai.attachFiles", "AI: Attach Files to the Chat", () => chat.attachFiles());
  add("ai.buyTokens", "AI: Buy AI Credits", () => void window.open(BUY_TOKENS_URL, "_blank", "noopener"));
  add("ai.upgradePlan", "AI: Upgrade Plan", () => void window.open(BUY_TOKENS_URL, "_blank", "noopener"));
  add("ads.openNetworks", "Ads: Open Network Settings", () => void window.open("https://adcode.bluethenics.com/admin/ad-networks", "_blank", "noopener"));
  add("ai.showCacheSavings", "AI: Show Prompt Cache Savings", () => void openUsageDialog({ view: "tokens", showConversations: () => chat.showConversations(), openChat: (id) => chat.openConversation(id) }));
  add("ai.delegate", "AI: Split a Task Across Helpers", () => { showChatSurface(); chat.draft("/helpers "); });
  // Task agents: the chat makes one with create_agent once the person names the model.
  add("ai.taskAgents", "AI: Use a Cheaper Model for Coding", () => { showChatSurface(); chat.draft("Make a task agent for all coding work on this model, and keep the current model to plan and check: "); });
  add("ai.initInstructions", "AI: Write Project Instructions (AGENTS.md)", () => { showChatSurface(); chat.ask("/init"); });
  // The agents' rules and hooks: opened in the editor, created with a commented starter if missing.
  const openAgentSettings = async (scope: "project" | "user" | "agentFile"): Promise<void> => {
    const opened = await window.adcode.ai.openAgentSettings(scope).catch((error: unknown) => ({ ok: false as const, message: error instanceof Error ? error.message : "Could not open the rules file." }));
    if (!opened.ok) {
      setStatus(opened.message, 5000);
      return;
    }
    await openFile(opened.path);
  };
  add("ai.agentRules", "AI: Open Agent Rules and Hooks (.adcode/settings.json)", () => void openAgentSettings("project"));
  add("ai.agentRulesUser", "AI: Open My Agent Rules for Every Project (~/.adcode/settings.json)", () => void openAgentSettings("user"));
  add("ai.agentFiles", "AI: New Agent File (.adcode/agents)", () => void openAgentSettings("agentFile"));
  add("ai.customizeChat", "AI: Customise Chat", () => void openChatAppearanceDialog({ openAgents: () => openAgents() }));
  add("ai.viewConversationSummary", "AI: View Conversation Summary", () => chat.viewConversationSummary());
  add("ai.askSelection", "Ask AI about Selection or File", () => editorHost.runAction("adcode.askSelection"));
  add("ai.explainSelection", "AI: Explain This Code", () => editorHost.runAction("adcode.explainSelection"));
  add("ai.refactorSelection", "AI: Refactor This Code", () => editorHost.runAction("adcode.refactorSelection"));
  add("ai.testSelection", "AI: Write Tests for This Code", () => editorHost.runAction("adcode.testSelection"));
  add("ai.reviewSelection", "AI: Find Issues in This Code", () => editorHost.runAction("adcode.reviewSelection"));
  add("ai.inlineEdit", "AI: Edit with AI (Inline)", () => {
    if (assistantDock?.mode() === "vibe") assistantDock.setMode("code");
    if (activePath === null) {
      setStatus("Open a file, select the code to change, then press Ctrl+E.", 4000);
      return;
    }
    editorHost.runAction("adcode.inlineEdit");
  });
  add("ai.addSelectionToChat", "AI: Add Selection to Chat", () => {
    if (activePath === null) {
      setStatus("Open a file and select code to add it to the conversation.", 4000);
      return;
    }
    editorHost.runAction("adcode.addSelectionToChat");
  });
  add("ai.slashCommands", "AI: Show Assistant Commands", () => chat.openComposerMenu("/"));
  // The assistant looks at the running app in its own browser and fixes what it finds.
  add("ai.checkApp", "AI: Check My Running App", () => chat.ask(CHECK_APP_PROMPT.trim()));
  add("ai.mentionFile", "AI: Add a File to the Conversation", () => chat.openComposerMenu("@"));
  // The assistant operates ADCode itself: it lists, adds and connects MCP servers (adcodeAppTools.ts).
  add("ai.setUpConnector", "AI: Set Up a Connector for Me", () => chat.ask("List my MCP connectors and the ready-made presets, then help me connect the one I need. Do the setup yourself and tell me only the steps you cannot do."));
  add("workspace.vibe", "Open Vibe Window", () => void window.adcode.window.openVibe());
  add("workspace.code", "Open Code Window", () => void window.adcode.window.openIde());
  add("workspace.openIde", "Open IDE in a Separate Window", () => void window.adcode.window.openIde());
  // The web version, from the desktop.
  add("help.openWebVersion", "Open ADCode on the Web", () => void window.open("https://web.bluethenics.com", "_blank", "noopener"));
  // Email alerts when an included model degrades or recovers: the status page's own form, no account needed.
  add("help.statusAlerts", "Get Status Alerts by Email", () => void window.open("https://adcode.bluethenics.com/status#subscribe", "_blank", "noopener"));
  // A GitHub repository as the project: on the web, copied into the tab (web/githubRepoPicker.ts);
  // on the desktop, cloned to this computer.
  add("github.openRepository", "Open a Project from GitHub", () => {
    if (isWebSurface()) document.dispatchEvent(new CustomEvent(OPEN_FROM_GITHUB_EVENT, { detail: { open: (root: string) => void openProjectFolder(root) } }));
    else void cloneRepository();
  });
  add("workspace.vibeSidebar", "Show or Hide the Vibe Sidebar", () => {
    if (assistantDock?.mode() === "vibe") assistantDock.toggleVibeSidebar();
    else void window.adcode.window.openVibe();
  });
  add("workspace.project", "Show Workspace Project", () => assistantDock?.showContext("project"));
  add("workspace.changes", "Show Workspace Changes", () => assistantDock?.showContext("changes"));
  add("workspace.codeFiles", "Show Code and Files", () => assistantDock?.showContext("code"));
  // AI tasks (a Team's roles, Review mode's staged work) have no panel tab: they open as a list.
  // AI tasks live on the Agents board now, beside everything else agents are doing.
  add("workspace.tasks", "Show AI Tasks", () => commands.run("agents.open"));
  add("agents.open", "Open Agents", () => openAgents());
  add("agents.newTask", "Agents: Give an Agent a Task", () => { openAgents(); agentsPage.newTask(); });
  add("agents.newAgent", "Agents: Create an Agent", () => { openAgents(); agentsPage.newAgent(); });
  // From an agent's window in the chat: straight to its editor. No id: the library.
  add("agents.editAgent", "Agents: Edit an Agent", (id) => {
    openAgents();
    if (id !== undefined && id.length > 0) agentsPage.editAgent(id);
  });
  add("agents.race", "Agents: Race Several Agents on One Task", () => { openAgents(); agentsPage.newRace(); });
  add("tools.open", "Open Tools", () => openTools());
  add("agents.flow", "Agents: Agent Flow (Connect a Team of Agents)", () => openFlow());
  add("agents.flowPanels", "Agents: Collapse or Expand All Agent Flow Panels", () => { openFlow(); flowCanvas.togglePanels(); });
  // The chat builds the flow (manage_agent_flow) and ADCode's dialog confirms it; this only starts the message.
  add("ai.askForFlow", "Agents: Ask the Chat to Build a Flow", () => { showChatSurface(); chat.draft("Make an agent flow where "); });
  add("mods.open", "Mods: Customise ADCode by Asking the Chat", () => openMods());
  add("tools.servers", "Tools: Connectors", () => openTools("servers"));
  add("tools.skills", "Tools: Skills", () => openTools("skills"));
  add("tools.addServer", "Tools: Add a Connector", () => { openTools("servers"); toolsPage.addServer(); });
  // The connector waiting on a sign-in, its Sign in button focused; none waiting, add one.
  add("tools.signInConnector", "Tools: Sign In to a Connector", () => {
    openTools("servers");
    requestAnimationFrame(() => {
      const waiting = document.querySelector<HTMLButtonElement>('.tool-server [data-action="sign-in"]');
      if (waiting === null) { toolsPage.addServer(); return; }
      waiting.scrollIntoView({ block: "center" });
      waiting.focus();
    });
  });
  add("tools.memory", "Tools: Project Memory", () => openTools("memory"));
  add("tools.builtIn", "Tools: The Assistant's Built-in Tools", () => openTools("built-in"));
  add("community.plugins", "Plugins: Browse", () => openPlugins("discover"));
  add("community.installed", "Plugins: Installed", () => openPlugins("installed"));
  add("community.apps", "Plugins: Connect Apps (Gmail, Supabase, Cloudflare and More)", () => openPlugins("apps"));
  add("community.addons", "Plugins: Add-ons for the Chat, Sidebar and Status Bar", () => { openPlugins(); pluginsPage.showAddons(); });
  add("community.marketplaces", "Plugins: Claude Code Marketplaces", () => { openPlugins("discover"); pluginsPage.showMarketplaces(); });
  add("community.installFolder", "Plugins: Install a Plugin from a Folder", () => { openPlugins("installed"); void pluginsPage.installFolder(); });
  add("community.studio", "Plugins: Build a Plugin", () => openPlugins("studio"));
  // From a Feature library card: the Studio on a copy of that feature. No id: the Studio's picker.
  add("community.remixFeature", "Plugins: Customize a Built-in Feature", (id) => {
    openPlugins("studio");
    if (id !== undefined && id.length > 0) pluginsPage.remixFeature(id); else pluginsPage.focusRemixPicker();
  });
  add("community.you", "Plugins: My Creator Profile", () => openPlugins("mine"));
  add("community.monetize", "Plugins: Sell My Plugins (Coming Soon)", () => { openPlugins(); pluginsPage.showMonetize(); });
  add("community.artifacts", "Artifacts: Browse Shared Projects", () => openArtifacts("discover"));
  add("community.shareProject", "Share This Project…", () => openShare());
  add("community.inbox", "Artifacts: Changes Sent to You", () => openArtifacts("inbox"));
  add("workspace.browser", "Open Browser", () => agentBrowserPane.open());
  add("workspace.preview", "Open Project Preview", () => { if (!previewPane.isOpen()) void previewPane.toggle(); });
  add("ai.terminalTeam", "Start an AI Team in the Terminal", () => void openTerminalTeamSetup());
  /*
   * A command rather than only a settings row, so the feature library, universal search and
   * the terminal's own right-click menu can all offer the thing itself. It writes the
   * setting rather than holding its own flag - two places that each remember whether
   * continuation is on is how they come to disagree.
   */
  add("ai.autoContinue", "Continue Terminal AI After Usage Limits", () => {
    const on = terminalPanel().autoContinue();
    void window.adcode.settings.write("adcode.ai.autoContinue", !on);
    setStatus(on ? "Automatic continuation is off." : "Automatic continuation is on.", 3000);
  });
  add("editor.splitRight", "Split Editor Right", () => editorHost.split());
  add("editor.mergePanels", "Merge Editor Panels", () => editorHost.collapse());
  // Writes the Word wrap row, so the choice survives a restart and the next settings change.
  add("view.toggleWordWrap", "Toggle Word Wrap", () => {
    const next = settingsValues["adcode.editing.wordWrap"] !== true;
    void window.adcode.settings.write("adcode.editing.wordWrap", next).then(
      () => setStatus(next ? "Word wrap on" : "Word wrap off", 1500),
      () => editorHost.toggleWordWrap(),
    );
  });

  /* Go */
  add("go.file", "Go to File", () => quickOpen.toggle());
  add("go.line", "Go to Line/Column", () =>
    editorHost.runAction("editor.action.gotoLine"),
  );
  add("go.nextEditor", "Next Editor", () => stepEditor(1));
  add("go.previousEditor", "Previous Editor", () => stepEditor(-1));
  commands.registerEditorAction(
    "go.nextChange",
    "Next Change",
    "editor.action.dirtydiff.next",
  );
  commands.registerEditorAction(
    "go.previousChange",
    "Previous Change",
    "editor.action.dirtydiff.previous",
  );

  /*
   * Git.
   *
   * Every one of these drives the source control panel rather than calling the git bridge
   * directly, so an action taken from the menu reports its outcome in the same dialog,
   * refreshes the same list, and fails the same way as the button that has always done
   * it. The view is shown first because these commands change what it says, and a result
   * you have to go looking for is a result most people never see.
   */
  const withScm = (run: () => Promise<void>) => async (): Promise<void> => {
    if (workspaceRoot === null) {
      setStatus("Open a folder first.", 3000);
      return;
    }

    openSourceControlWorkspace("keyboard", "editor");
    await run();
  };

  // The id stays on the same line as `add(` here as everywhere else: `menuModel.test.ts`
  // proves every menu entry resolves to a registered command by reading this file, and it
  // reads it one line at a time.
  add(
    "git.commit",
    "Git: Commit",
    withScm(async () => {
      // The commit box is where the message lives, so this either sends what is already
      // typed or puts the cursor where it has to be typed. Inventing a second place to
      // write a commit message would mean two boxes that can disagree.
      if (sourceControl.commit()) return;

      sourceControl.focusCommitMessage();
      setStatus("Type a commit message, then press Ctrl+Enter.", 4000);
      await Promise.resolve();
    }),
  );

  add(
    "git.stageAll",
    "Git: Stage All Changes",
    withScm(() => sourceControl.stageAll()),
  );
  add(
    "git.unstageAll",
    "Git: Unstage All Changes",
    withScm(() => sourceControl.unstageAll()),
  );
  add(
    "git.push",
    "Git: Push",
    withScm(() => sourceControl.push()),
  );
  add(
    "git.pull",
    "Git: Pull",
    withScm(() => sourceControl.pull()),
  );
  add(
    "git.fetch",
    "Git: Fetch",
    withScm(() => sourceControl.fetch()),
  );
  add(
    "git.checkout",
    "Git: Checkout Branch",
    withScm(() => sourceControl.switchBranch()),
  );
  add(
    "git.createBranch",
    "Git: Create Branch",
    withScm(() => sourceControl.createBranch()),
  );
  add(
    "git.init",
    "Git: Initialise Repository",
    withScm(() => sourceControl.initRepository()),
  );

  /*
   * The checks: eleven features that worked and could not be asked.
   *
   * Each says what it found, and each says so when it found nothing. That second sentence
   * is the whole point - a merge-conflict resolver nobody can interrogate is indist-
   * inguishable from one that is broken, and until now the only evidence ADCode could
   * resolve a conflict was a switch in Settings claiming it could.
   */
  add(
    "git.conflicts",
    "Git: Check Merge Conflicts",
    withScm(async () => {
      const outcome = await sourceControl.checkConflicts();
      setStatus(outcome.message, 5000);
    }),
  );

  add("git.blame", "Git: Blame This Line", async () => {
    if (activePath === null) {
      setStatus("Open a file to see who last changed a line.", 3000);
      return;
    }

    const relative = relativePath(activePath);
    if (relative === null) {
      setStatus("Blame only works on files inside the open folder.", 3000);
      return;
    }

    const line = editorHost.cursorLine();
    const blame = await window.adcode.git.blame(relative).catch(() => []);
    const found = blame.find((entry) => entry.line === line);

    // Uncommitted lines have no author yet, which is a real answer rather than a failure.
    setStatus(
      found === undefined
        ? "This line is not committed yet - nothing to blame."
        : `${found.author} · ${found.hash.slice(0, 7)} · ${found.summary}`,
      6000,
    );
  });

  add(
    "git.timeline",
    "Git: File Timeline",
    withScm(async () => {
      if (activePath === null) {
        setStatus("Open a file to see its timeline.", 3000);
        return;
      }

      const relative = relativePath(activePath);
      if (relative === null) {
        setStatus(
          "The timeline only covers files inside the open folder.",
          3000,
        );
        return;
      }

      const commits = await window.adcode.git
        .fileHistory(relative)
        .catch(() => []);
      // The panel's own timeline section is already showing these; the status line is what
      // answers a menu item that would otherwise appear to do nothing on a fresh file.
      sourceControl.setActiveFile(relative);
      setStatus(messageFor(CHECKS.timeline, commits.length), 5000);
    }),
  );

  // Who commits are recorded as. A commit asks by itself when git does not know; this is the
  // way to see or change it without committing.
  add("git.setIdentity", "Git: Set Your Name and Email", async () => {
    const saved = await askGitIdentity({
      reason: "Commits you make are recorded under this name and email.",
      allowLocal: workspaceRoot !== null,
    });
    if (saved) setStatus("Saved. New commits use this name and email.", 4000);
  });

  /*
   * Local file history, given a door.
   *
   * `openLocalVersion` and the `history.versions` channel behind it have both existed and
   * worked since §4 was built. Nothing in the renderer called either, so every version
   * ADCode kept of every file was unreachable.
   */
  add("file.localHistory", "Local History for This File", async () => {
    if (activePath === null) {
      setStatus("Open a file to see its local history.", 3000);
      return;
    }

    const versions = await window.adcode.history
      .versions(activePath)
      .catch(() => []);
    const message = messageFor(CHECKS.localHistory, versions.length);

    if (versions.length === 0) {
      setStatus(message, 4000);
      return;
    }

    const labels = versions.map(
      (version) =>
        `${localVersionLabel(version.savedAt)} · ${version.bytes} bytes`,
    );

    const picked = await promptDialog.ask({
      title: "Local History",
      body: `${message} Pick one to open it read-only beside your working copy.`,
      value: labels[0] ?? "",
      suggestions: labels,
      confirmLabel: "Open",
    });
    if (picked === null) return;

    const at = labels.indexOf(picked);
    const version = versions[at === -1 ? 0 : at];
    if (version !== undefined)
      await openLocalVersion(activePath, version.id, version.savedAt);
  });

  /*
   * Crash recovery, on demand.
   *
   * `offerRecovery` has always run once at startup and returned in silence when there was
   * nothing to offer - correct for a launch, useless as an answer. It now reports how many
   * drafts it raised, so choosing this from a menu says either what was recovered or that
   * nothing needed to be.
   */
  add("session.recover", "Recover Unsaved Files", async () => {
    setStatus(messageFor(CHECKS.recover, await offerRecovery()), 5000);
  });

  add("updates.check", "Check for Updates", async () => {
    setStatus("Checking for updates…", 6000);
    const status = await window.adcode.updates.check().catch(() => null);
    const info = await window.adcode.app.info().catch(() => null);
    setStatus(updateMessage(status, info?.version ?? null), 6000);
  });

  add("updates.restart", "Update ADCode", async () => {
    if (!(await updatePrompt.update()))
      setStatus("No update is waiting. Help → Check for Updates looks for one.", 5000);
  });

  add("edit.organizeImports", "Organize Imports", () => {
    if (activePath === null) {
      setStatus("Open a file to organize its imports.", 3000);
      return;
    }

    setStatus(
      editorHost.organizeImports(activePath)
        ? "Imports organized."
        : "Imports are already tidy.",
      3000,
    );
  });

  add("edit.todos", "List TODOs and FIXMEs", () => {
    const found = scanOpenEditors((path, languageId, text) =>
      todoMarksIn(text, languageId).map((mark) => ({
        file: relativePath(path) ?? path,
        line: mark.line,
        column: mark.startColumn,
        endLine: mark.line,
        endColumn: mark.endColumn,
        severity: "info" as const,
        source: "todo",
        code: mark.keyword.toLowerCase(),
        // The line itself, not the keyword: "TODO" alone in a list of forty is not a note.
        message: `${mark.keyword} · ${lineAt(text, mark.line)}`,
      })),
    );

    reportCheck("todo", CHECKS.todos, found);
  });

  add("edit.spelling", "Check Spelling in Comments", () => {
    const found = scanOpenEditors((path, languageId, text) =>
      misspellingsIn(text, languageId).map((word) => ({
        file: relativePath(path) ?? path,
        line: word.line,
        column: word.startColumn,
        endLine: word.line,
        endColumn: word.endColumn,
        severity: "info" as const,
        source: "spell",
        code: "misspelling",
        message: `"${word.word}" looks like a misspelling of "${word.suggestion}".`,
      })),
    );

    reportCheck("spell", CHECKS.spelling, found);
  });

  add("structure.unusedCss", "Find Unused CSS Rules", async () => {
    await runStyleCheck(
      "unused",
      CHECKS.unusedCss,
      "Open a stylesheet to check its rules.",
    );
  });

  add("structure.missingClasses", "Find Classes Nothing Defines", async () => {
    await runStyleCheck(
      "missing",
      CHECKS.missingClasses,
      "Open a markup or component file to check its classes.",
    );
  });

  /* Terminal */
  add("terminal.toggle", "Toggle Terminal", () => toggleTerminal());
  add("terminal.new", "New Terminal", () => terminalPanel().create());
  add("terminal.newWithProfile", "New Terminal With Profile", async () => {
    // The launcher hangs off a button in the panel header, so the panel has to be open
    // before there is anything to hang it from.
    if (!terminalPanel().isOpen()) await terminalPanel().toggle();
    openProfileLauncher(el("terminal-profiles"));
  });
  add("terminal.split", "Split Terminal", () => terminalPanel().split());
  add("terminal.next", "Next Terminal", () => terminalPanel().next());
  add("terminal.previous", "Previous Terminal", () =>
    terminalPanel().previous(),
  );
  add("terminal.clear", "Clear Terminal", () => terminalPanel().clear());
  /*
   * Named for where they act, not just what they do.
   *
   * The palette matches on title and nothing else, so "Copy" and "Paste" here would be two
   * more rows indistinguishable from Edit's - and whichever sorted first would win every
   * time somebody typed "paste". The menu still says plain Copy and Paste, because the
   * Terminal menu already supplies the context.
   */
  add("terminal.copy", "Copy from Terminal", () => terminalPanel().copy());
  add("terminal.paste", "Paste into Terminal", () => terminalPanel().paste());
  add("terminal.kill", "Kill Terminal", () => terminalPanel().killActive());
  add("terminal.killAll", "Kill All Terminals", () =>
    terminalPanel().killAll(),
  );
  add("terminal.runActiveFile", "Run Active File", async () => {
    if (activePath === null) {
      setStatus("Open a file first.", 3000);
      return;
    }

    const relative = relativePath(activePath);
    if (relative === null) {
      setStatus("That file is not inside the open folder.", 3000);
      return;
    }

    const runner = runnerFor(relative);
    if (runner === null) {
      setStatus("No runner is known for that file type.", 3000);
      return;
    }

    // The same guarded path the Run button uses, so the menu cannot produce a bare
    // "command not found" that the button would have explained.
    await runInTerminal(runner);
  });

  add("debug.start", "Start Debugging", () => void startDebugging());
  add("debug.stop", "Stop Debugging", () => void window.adcode.debug.stop());
  add("debug.stepOver", "Step Over", () => void window.adcode.debug.stepOver());
  add("debug.stepInto", "Step Into", () => void window.adcode.debug.stepInto());
  add("debug.stepOut", "Step Out", () => void window.adcode.debug.stepOut());

  add("go.symbol", "Go to Symbol", () => symbolSearch.open());
  add(
    "go.definition",
    "Go to Definition",
    () => void editorHost.goToDefinition(),
  );
  add("go.peek", "Peek Definition", () => void editorHost.peekDefinition());

  /* Help */
  add("help.guide", "Feature Guide", () => helpGuide.open());
  add("help.whatsNew", "What’s New", () => {
    void window.adcode.releases
      .list()
      .then((announcement) => whatsNewSheet.open(announcement));
  });
  add("help.shortcuts", "Keyboard Shortcuts", () => showShortcuts());
  add("help.report", "Report a Problem", () => reportDialog.open({ kind: "bug", includeDebugLog: true }));
  add("help.copyDebugLog", "Copy Debug Log", async () => {
    const copied = await window.adcode.debugLog.copy().catch(() => false);
    setStatus(copied ? "Debug log copied - paste it into an e-mail or message to support." : "Could not copy the debug log.", 5000);
  });
  add("help.saveDebugLog", "Save Debug Log", async () => {
    const path = await window.adcode.debugLog.save().catch(() => null);
    if (path !== null) setStatus(`Debug log saved to ${baseName(path)}.`, 5000);
  });
  add("help.devTools", "Toggle Developer Tools", () =>
    window.adcode.window.toggleDevTools(),
  );
  add("help.openSourceLicences", "Open Source Licences", () => {
    void window.adcode.licences.read().then((documents) => licencesSheet.open(documents));
  });
  add("help.about", "About ADCode", () => {
    gitResultDialog.showBrand({
      title: "ADCode",
      body: "An ad-supported, AI-native IDE. Everything ships in the binary - there is no marketplace. Open source under the Apache License 2.0: Help > Open Source Licences.",
    });
  });
  add("app.quit", "Exit", () => window.close());
}

registerCommands();

const palette = createPalette({
  commands: () => commands.all(),
  run: (id) => commands.run(id),
  restoreFocus: () => editorHost.focus(),
});

const featureLibrary = createFeatureLibrary({
  overlayHost: document.body,
  visibleFeature: feature => feature.entry.id !== "workbench.collab",
  onRequestClose: () => closePrimaryPopup("features"),
  hasCommand: (command) => commands.has(command),
  settingValue: (settingId) => {
    const value = settingsValues[settingId];
    return typeof value === "boolean" ? value : undefined;
  },
  runAction: (action) => runFeatureAction(action),
  customize: {
    can: (feature) => !feature.entry.id.startsWith("community.") && remixableFeatures([feature], settingsValues, SLASH_COMMANDS).length > 0,
    run: (feature) => commands.run("community.remixFeature", feature.entry.id),
  },
});

const featuresShell = createPopupShell({
  id: "features",
  title: "All Features",
  size: "large",
  modal: true,
  host: popupPrimaryHost,
  content: featureLibrary.element,
  initialFocus: () =>
    featureLibrary.element.querySelector<HTMLElement>(".feature-library-search"),
  onRequestClose: () => closePrimaryPopup("features"),
});
registerPrimaryPopup("features", featuresShell, featureLibrary);

const featuresActivity = el<HTMLButtonElement>("open-features");
featuresActivity.addEventListener("click", () =>
  togglePrimaryPopup("features", featuresShell, featuresActivity, "pointer"),
);

openFeatureLibrary = () => {
  openPrimaryPopup("features", featuresShell, featuresActivity, "keyboard");
};

/* The menu bar owns the title bar's left edge on Windows and Linux; macOS uses the
   system menu the main process installs instead. */
const menuBar =
  platform === "darwin"
    ? null
    : createMenuBar({
        run: (command, arg) => commands.run(command, arg),
        platform,
        restoreFocus: () => editorHost.focus(),
        overrides: () => bindingOverrides,
      });

/**
 * The app's own menus, in the windows that show the frame.
 *
 * `menuBar.ts` draws a row of menus along the title bar's left edge, which is where the Code
 * window still wants them. A window with no title bar has nowhere to put that row, so the bar
 * moves into a card that opens from a button in the sidebar's brand row - the same bar, the same
 * commands, the same Alt chords (`appMenu.ts`). The web has no menus of its own to show and macOS
 * draws the menu bar itself, so neither gets a card or a button.
 */
const appMenu = menuBar === null || isWebSurface() || !usesWebFrame() ? null : createAppMenu({ bar: menuBar });

/**
 * Clone a repository, then open it.
 *
 * Two questions rather than a form, because they are genuinely sequential: the folder name
 * offered second is derived from the URL given first, which is what makes the second question
 * a confirmation rather than a decision.
 *
 * The clone itself is `packages/git`'s, which refuses `ext::` transports and `--upload-pack=`
 * before anything reaches git - a URL pasted from a chat window is untrusted input, and cloning
 * is the one git operation that can be turned into arbitrary command execution by its argument.
 */
async function cloneRepository(): Promise<void> {
  const url = await promptDialog.ask({
    title: "Clone a repository",
    body: "Paste the repository URL. On GitHub this is the green Code button.",
    placeholder: "https://github.com/owner/repo.git",
    confirmLabel: "Continue",
  });
  if (url === null) return;

  // `owner/repo.git` → `repo`. A sensible default the user can overwrite, not a decision.
  const suggested =
    (url.split(/[\\/]/).at(-1) ?? "repo").replace(/\.git$/i, "") || "repo";

  const parent = await window.adcode.workspace.open();
  if (parent === null) return;

  const target = await promptDialog.ask({
    title: "Folder name",
    body: `The repository will be cloned into a new folder inside ${parent.name}.`,
    value: suggested,
    confirmLabel: "Clone",
  });
  if (target === null) return;

  setStatus(`Cloning ${url}…`);

  const outcome = await window.adcode.git.clone(
    url,
    `${parent.root}/${target}`,
  );
  if (!outcome.ok) {
    gitResultDialog.show({
      action: "Clone",
      ok: false,
      message: outcome.message,
      details: [["URL", url]],
    });
    return;
  }

  setStatus("Cloned.", 4000);
  await openFolderAt(`${parent.root}/${target}`);
}

/*
 * New file and new folder at the root of the open folder.
 *
 * `beginCreate` expects a directory to create inside and opens the tree's inline editor there,
 * which is the same path the row actions and the context menu take - so a name created here is
 * validated, refused, and undone exactly as one created deeper in the tree.
 */
for (const [id, kind] of [
  ["new-root-file", "file"],
  ["new-root-folder", "folder"],
] as const) {
  el(id).addEventListener("click", () => {
    if (workspaceRoot === null) return;
    void beginCreate(workspaceRoot, kind);
  });
}

/** Both are meaningless with no folder open, and a button that does nothing should say so. */
function syncRootCreateButtons(): void {
  const disabled = workspaceRoot === null;
  (el("new-root-file") as HTMLButtonElement).disabled = disabled;
  (el("new-root-folder") as HTMLButtonElement).disabled = disabled;
}

/**
 * Open a file the user picked from a dialog, opening its folder first when necessary.
 *
 * A file outside the open folder cannot be read through the file bridge, which checks
 * `isInsideWorkspace` on every path. So when the pick lands outside, the folder containing it is
 * opened first - which is what the user meant anyway, and the alternative is a picker that
 * succeeds and then an editor that refuses to show what was picked.
 */
async function openPickedFile(picked: string): Promise<void> {
  const root = workspaceRoot;
  const inside =
    root !== null &&
    picked.replace(/\\/g, "/").startsWith(`${root.replace(/\\/g, "/")}/`);

  if (!inside) await openFolderAt(picked.replace(/[\\/][^\\/]*$/, ""));

  await openFile(picked);
}

const welcome = createWelcomeView({
  host: el("editor-placeholder"),
  openFolder: () => void openFolder(),
  openFile: () => {
    void (async () => {
      const picked = await window.adcode.files.openDialog();
      if (picked !== null) await openPickedFile(picked);
    })();
  },
  cloneRepository: () => void cloneRepository(),
  openRecent: (path) => void openProjectFolder(path),
  forgetRecent: (path) => {
    void window.adcode.workspace
      .forgetRecent(path)
      .then(() => welcome.refresh());
  },
});

void welcome.refresh();

// Into the title bar's own slot in the Code window; into the app-menu card everywhere the
// frame is worn, where `appMenu.ts` has already taken it.
if (menuBar !== null && appMenu === null) el("menubar-slot").append(menuBar.element);

/* ── Title bar: the assistant on the left, the command centre in the middle ─ */

el("ai-toggle").addEventListener("click", () => commands.run("ai.toggle"));

const commandCentre = createCommandCentre({
  openSearch: (seed) => openUniversalSearch(seed),
});

el("command-centre-slot").append(commandCentre.element);
commandCentre.setWorkspace(null);

function runUniversalAction(action: UniversalDesktopAction): void {
  if (action.kind === "feature") {
    openFeature(action.featureId);
    return;
  }
  if (action.kind === "command") {
    commands.run(action.command, action.arg);
    return;
  }
  if (action.kind === "file") {
    void openFile(absolutePath(action.path));
    return;
  }
  const absolute = absolutePath(action.path);
  void openFile(absolute).then(() =>
    editorHost.revealPosition(action.line, action.column),
  );
}

const universalSearch = createUniversalSearch({
  host: document.body,
  localItems: () => [
    ...featureUniversalItems(featureRecords()),
    ...commandUniversalItems(commands.all()),
  ],
  files: async (query) =>
    fileUniversalItems(await window.adcode.search.quickOpen(query)),
  recents: async () =>
    recentUniversalItems(await window.adcode.workspace.recents()),
  symbols: async (query) => {
    const hits = await window.adcode.search.run({
      pattern: query,
      isRegex: false,
    });
    return symbolUniversalItems(
      findWorkspaceSymbols(hits, query, (path) =>
        languageForFilename(path.split(/[\\/]/).pop() ?? path),
      ),
    );
  },
  run: runUniversalAction,
  restoreFocus: () => commandCentre.focus(),
});
openUniversalSearch = (seed = "") => universalSearch.open(seed);

chat.onVisibilityChange((open) =>
  el("ai-toggle").setAttribute("aria-pressed", String(open)),
);

projectContext = createProjectContext({
  root: () => workspaceRoot,
  activeFile: () => activePath,
  openFile: path => { void openFile(path); },
  reviewGit: path => {
    if (!path) { openSourceControlWorkspace("pointer"); return; }
    void window.adcode.git.diff(path).then(diff => {
      if (!diff.trim()) { void openFile(absolutePath(path)); return; }
      const key = `adcode-diff:${path}`;
      editorHost.open(key, diff, "diff");
      editorHost.setReadOnly(key, true);
      if (!tabs.some(tab => tab.path === key)) tabs.push({ path: key, name: `${basename(path)} · changes`, dirty: false, kind: "text" });
      activateTab(key);
    }).catch(() => setStatus("Could not load this diff. Open Source Control to retry.", 4000));
  },
  reviewTask: task => chat.reviewTask(task),
  ask: prompt => chat.ask(prompt),
  run: command => commands.run(command),
  colorize: (text, path) => colorizeFile(text, path),
});
assistantDock = createAssistantDock({
  chat, workbench: el("workbench"), sidebar: el("sidebar"), updateButton: titleUpdate,
  expandedHost: chatShell.surface,
  openExpanded: () => openPrimaryPopup("chat", chatShell, document.querySelector<HTMLElement>(".project-tools") ?? chatLauncher, "keyboard"),
  closeExpanded: () => { closePrimaryPopup("chat"); chatShell.close({ immediate: true, restoreFocus: false }); },
  showFiles: () => showView("explorer"),
  toggleTerminal: () => { void togglePanel(); },
  context: projectContext,
  focusEditor: () => { editorHost.layout(); editorHost.focus(); terminal?.fit(); },
  openPreview: () => { void previewPane.toggle(); },
  run: (command, arg) => commands.run(command, arg),
  projectRoot: () => workspaceRoot,
  layoutChanged: () => { renderWorkbenchLayout(); rememberSession(); },
  openNotifications: () => notifications.toggleInbox(),
  onUnreadNotifications: listener => { notifications.onUnreadChanged(listener); },
  // A cached mirror of the server's figure, like the status bar's; never computed here.
  onEarnings: listener => { window.adcode.ads.onEarnings(earnings => listener(earnings.hasServerBalance ? earnings.availableLabel : "")); },
  appMenu,
});

// Vibe's Agents page. The IDE window shows the same board in a popup instead (see agentsShell).
if (!windowIsIde) {
  assistantDock.pageHost("agents").append(agentsHub.element);
  assistantDock.pageHost("plugins").append(pluginsPage.element);
  assistantDock.pageHost("artifacts").append(artifactsPage.element);
  assistantDock.onPageChange((page) => {
    window.adcode.usageStats.record(`page:${page}`);
    if (page === "agents") agentsHub.shown(); else agentsHub.hidden();
    if (page === "plugins") pluginsPage.shown(); else pluginsPage.hidden();
    if (page === "artifacts") artifactsPage.shown(); else artifactsPage.hidden();
    teamArtifacts?.artifactsShown(page === "artifacts");
  });
}

/*
 * Solo and Team. Team shows only the shared projects this account belongs to - their sessions in
 * the sidebar, the chosen one in the centre - built lazily, so a solo user never polls the
 * project service. In the IDE window, which has no Vibe sidebar, Team opens as a floating panel.
 */
let sharedWorkspace: ReturnType<typeof createSharedWorkspacePanel> | null = null;
let teamMounted = false;
const teamHost = document.createElement("div");
const teamNav = document.createElement("div");
teamNav.className = "team-area-nav";
function sharedWorkspaceView(): ReturnType<typeof createSharedWorkspacePanel> {
  sharedWorkspace ??= createSharedWorkspacePanel({
    prompt: (title, body, value) => promptDialog.ask({ title, body, value }),
    confirm: (title, body, confirmLabel) => confirmDialog.ask({ title, body, confirmLabel }),
    signIn: () => accountMenu.open(),
    openLocalProjects: () => projectsPanel.open(),
    // Artifacts (shared projects, live builds, changes sent to you) is part of Team.
    openArtifacts: () => openArtifacts(),
    // In Vibe a team chat is the real chat: same composer, model, tools and build cards.
    ...(windowIsIde ? {} : {
      openChat: async (projectId: string, sessionId: string) => {
        const opened = await window.adcode.team.open(projectId, sessionId).catch((error: unknown) => {
          notifications.show({ title: "Team", body: error instanceof Error ? error.message : "That team chat could not open.", autoDismissMs: 8_000 });
          return null;
        });
        if (opened === null) return null;
        teamChatId = opened.id;
        mountTeamStrip();
        // Wait until the chat has drawn it, so Team never shows half a chat.
        await chat.openConversation(opened.id);
        scheduleTeamSync();
        return opened.id;
      },
      // The home's first message, sent by the real chat so the AI answers there as in any turn.
      send: (text: string) => chat.ask(text),
      onModeChange: (mode: "chat" | "opening" | "empty") => {
        if (mode === "empty") { delete document.body.dataset["teamChat"]; teamChatId = null; }
        else document.body.dataset["teamChat"] = mode === "chat" ? "open" : "opening";
      },
    }),
  });
  sharedWorkspace.artifactsUnread(artifactsUnread);
  teamArtifacts = sharedWorkspace;
  return sharedWorkspace;
}
/** The team chat open in Vibe, and the timer that brings teammates' messages into it. */
let teamChatId: string | null = null;
let teamSyncTimer = 0;
function mountTeamStrip(): void {
  const strip = sharedWorkspace?.strip;
  const host = assistantDock?.pageHost("chat");
  if (strip === undefined || host === undefined || strip.parentElement === host) return;
  host.prepend(strip);
}
function scheduleTeamSync(): void {
  window.clearTimeout(teamSyncTimer);
  teamSyncTimer = window.setTimeout(() => { void syncTeamChat(); }, 3000);
}
async function syncTeamChat(): Promise<void> {
  const id = teamChatId;
  if (id === null || document.body.dataset["workArea"] !== "team") return;
  if (!document.hidden && !chat.busy().busy) {
    const { added } = await window.adcode.team.sync(id).catch(() => ({ added: 0 }));
    // Redraw only between turns, and only the chat still showing.
    if (added > 0 && teamChatId === id && !chat.busy().busy) await chat.openConversation(id);
  }
  if (teamChatId === id) scheduleTeamSync();
}
const workAreaSwitch = createWorkAreaSwitch((area) => applyWorkArea(area));
function applyWorkArea(area: WorkArea): void {
  document.body.dataset["workArea"] = area;
  const conversations = document.querySelector<HTMLElement>(".vibe-conversations");
  if (area === "team") {
    window.adcode.usageStats.record("page:team");
    const view = sharedWorkspaceView();
    if (!windowIsIde && conversations !== null && assistantDock !== undefined) {
      if (!teamMounted) {
        teamMounted = true;
        assistantDock.pageHost("chat").append(teamHost);
        conversations.append(teamNav);
        view.mount(teamHost, teamNav, () => assistantDock?.showPage("chat"));
      }
      assistantDock.showPage("chat");
    }
    view.open();
  } else {
    sharedWorkspace?.close();
    window.clearTimeout(teamSyncTimer);
    // Leaving Team with a team chat on screen: back to the person's own chat.
    if (document.body.dataset["teamChat"] !== undefined) {
      // The team chat stays out of sight until the person's own chat has replaced it.
      document.body.dataset["teamChat"] = "leaving";
      teamChatId = null;
      const done = () => { if (document.body.dataset["teamChat"] === "leaving") delete document.body.dataset["teamChat"]; };
      void chatSessions().then(async (list) => {
        const latest = [...list].filter((one) => one.team === undefined && one.messages.length > 0).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (latest !== undefined) await chat.openConversation(latest.id); else chat.newConversation();
      }).catch(() => chat.newConversation()).finally(done);
    }
  }
  const label = document.querySelector<HTMLElement>(".vibe-conversations-label");
  if (label !== null) label.textContent = area === "team" ? "Team" : "Conversations";
  // The rail's Team door lights for Team's chats as well as for Artifacts.
  window.dispatchEvent(new Event("adcode-work-area"));
}
// Artifacts opens with Team's sidebar beside it; entering Team never flashes its home first,
// because the page switch below happens in the same task.
enterTeamForArtifacts = () => { if (!isWebSurface() && workAreaSwitch.current() !== "team") switchWorkArea("team"); };
function switchWorkArea(area: WorkArea): void {
  storeWorkArea(area);
  workAreaSwitch.set(area);
  applyWorkArea(area);
}
// Team (shared projects with other people) is a desktop feature: the web keeps to your own chats.
if (!windowIsIde && isWebSurface()) {
  document.body.dataset["workArea"] = "solo";
} else if (!windowIsIde) {
  const conversations = document.querySelector<HTMLElement>(".vibe-conversations");
  conversations?.prepend(workAreaSwitch.element);
  // Opening a solo chat from anywhere (a notification, the palette) brings the Solo area back.
  window.addEventListener("adcode-private-chat", () => { if (workAreaSwitch.current() === "team") switchWorkArea("solo"); });
  if (readWorkArea() === "team") queueMicrotask(() => applyWorkArea("team"));
  else document.body.dataset["workArea"] = "solo";
}

/*
 * Review mode only (edits apply automatically by default): staged changes are invisible
 * in the Explorer, so say once per task that some are waiting, with a way to them. One
 * toast per task, not per file - the conversation offers the whole turn when it ends.
 */
const announcedStagedTasks = new Set<string>();
window.adcode.ai.onProposedEdit((edit) => {
  if (announcedStagedTasks.has(edit.taskId)) return;
  announcedStagedTasks.add(edit.taskId);
  notifications.show({
    title: "Changes waiting for you",
    body: `The assistant is staging edits (starting with ${edit.displayPath}). Nothing in your project changes until you apply them.`,
    actions: [{ label: "Open Changes", run: () => commands.run("workspace.changes") }],
    tone: "info",
  });
});

/*
 * Applied edits land on disk outside the Explorer, so without this the tree
 * keeps showing yesterday and a new or changed file looks missing. Refresh
 * the folders that changed — expanding them so a new file is actually
 * visible — plus git status. This covers AI task applies and rollbacks as
 * well as direct AI edits and commands.
 */
async function refreshProjectDirs(relativePaths: readonly string[]): Promise<void> {
  if (workspaceRoot === null) return;
  const dirs = new Set<string>();
  for (const relative of relativePaths) {
    dirs.add(containingDirOf(absolutePath(relative)));
  }
  if (dirs.size === 0) dirs.add(workspaceRoot);
  for (const dir of dirs) {
    await expandDirectory(dir);
    await refreshDirectory(dir);
  }
  void sourceControl.refresh();
}
window.adcode.aiWorkspace.onChanged((task) => {
  if (task === null || (task.state !== "applied" && task.state !== "rolled-back")) return;
  // Reserve and progress announcements carry other states and are ignored, so
  // a long run does not re-render the tree per round-trip.
  void refreshProjectDirs(task.checkpointPaths);
});
window.adcode.workspace.onFilesChanged((paths) => {
  void refreshProjectDirs(paths);
});

window.adcode.window.onCommand((command, arg) => commands.run(command, arg));

/**
 * Which commands this window answers for on the keyboard.
 *
 * The *chords* are not here - they come from the menu model by way of
 * `shared/keybindings.ts`, so a user's remap moves the key and the printed label together.
 * What this list decides is something else: which commands the renderer handles at all.
 *
 * Everything else on the menu reaches its command through Electron's own accelerator
 * registration. Handling those here too would run them twice on one press - and the ones
 * Electron implements natively, Copy and Paste, have to reach the focused text box, which
 * a message from this window cannot do.
 */
const RENDERER_HANDLED: ReadonlySet<string> = new Set([
  "file.save",
  "file.saveAll",
  "file.new",
  "workspace.open",
  "editor.close",
  "settings.open",
  "terminal.toggle",
  "terminal.new",
  "terminal.split",
  "view.togglePanel",
  "view.toggleSidebar",
  "ai.toggle",
  "ai.complete",
  "go.file",
  "palette.open",
  "view.explorer",
  "view.search",
  "view.structure",
  "view.scm",
  "view.fullScreen",
  "view.zoomIn",
  "view.zoomOut",
  "view.zoomReset",
]);

/**
 * Alt is decided on release, not on press - see `altMenuActivation.ts`.
 *
 * Every Alt chord the Selection menu owns sends an `Alt` keydown first, so opening the bar
 * there pulled focus out of Monaco and left the arrow key walking a menu.
 */
const altMenu = createAltMenuActivation();

/*
 * Tracked in the capture phase, which is not a detail - it is the fix.
 *
 * Monaco calls `stopPropagation()` on every key it handles, and Alt+Up is one of them. A
 * bubble-phase listener on `window` therefore never sees the `ArrowUp` that makes the
 * press a chord, so Alt stayed armed and the release opened the menu anyway. The state
 * machine was already right and its unit tests already passed; only driving the real app
 * showed it, which is what `altChordLeavesMenuShut` in the smoke run now holds in place.
 */
window.addEventListener(
  "keydown",
  (event) => {
    if (
      gitResultDialog.isOpen() ||
      confirmDialog.isOpen() ||
      promptDialog.isOpen()
    )
      altMenu.cancel();
    else altMenu.keydown(event);
  },
  true,
);

window.addEventListener(
  "keyup",
  (event) => {
    if (menuBar === null || !altMenu.keyup(event)) return;

    event.preventDefault();
    // Focus, not open. Windows has always put the bar into a waiting state on Alt and let
    // the next key decide; opening File immediately - which this used to do - cost you a
    // dropdown every time you reached for the bar to press a letter.
    //
    // Where the bar lives in a card (the frame), the card has to come out first and be focused
    // with it, and a second Alt puts both away again (`appMenu.ts`).
    if (appMenu === null) menuBar.focusBar();
    else appMenu.toggle();
  },
  true,
);

/*
 * Alt+F, Alt+G, and the rest, from wherever you are.
 *
 * On keydown rather than keyup, because unlike a bare Alt there is nothing ambiguous
 * about it: the letter has arrived, so this is a menu request and not the start of a
 * chord. Taken in the capture phase for the same reason the Alt tracking is - Monaco
 * stops propagation on the Alt combinations it owns, and the menu letters are not among
 * them but the listener has to run before anything else decides otherwise.
 */
window.addEventListener(
  "keydown",
  (event) => {
    if (menuBar === null) return;
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if (event.key.length !== 1) return;
    if (
      gitResultDialog.isOpen() ||
      confirmDialog.isOpen() ||
      promptDialog.isOpen()
    )
      return;

    // While a shortcut is being recorded, every key belongs to the recorder. Without this the
    // chord you are trying to bind runs the command it is currently bound to instead of being
    // captured - and the shortcuts worth changing are exactly the ones already bound.
    if (shortcutsDialog.isRecording()) return;

    // In the windows that wear the frame the bar is inside a card: show the card, then let the
    // letter open its menu inside a bar that has a position to lay that menu out from. A letter
    // no menu claims puts the card away and leaves the press as if it had never happened.
    let claimed = false;
    if (appMenu === null) claimed = menuBar.openByMnemonic(event.key);
    else appMenu.reveal(() => (claimed = menuBar.openByMnemonic(event.key)));
    if (claimed) event.preventDefault();
  },
  true,
);

// A chord that ends in a click, and a window that goes away mid-press, both leave an armed
// Alt that would otherwise open the bar on a release the user never meant as a menu press.
// Capture for the same reason: Monaco swallows pointer events over the editor.
document.addEventListener("pointerdown", () => altMenu.cancel(), true);
window.addEventListener("blur", () => altMenu.cancel());

window.addEventListener("keydown", (event) => {
  // A modal result owns the keyboard while it is up. Without this, Ctrl+S saved and Alt
  // opened the menu bar behind a dialog the user was still reading. Escape is deliberately
  // not handled here: `<dialog>` closes itself on cancel, and doing it twice would race.
  if (
    gitResultDialog.isOpen() ||
    confirmDialog.isOpen() ||
    promptDialog.isOpen()
  )
    return;

  // Escape dismisses whatever transient surface is on top, wherever focus happens to be.
  // Leaving this to each surface's own input meant a palette opened by shortcut could not
  // be closed by keyboard once focus moved - and an overlay that will not close is an
  // application that will not respond.
  if (event.key === "Escape") {
    // `isFocused` rather than `isOpen`: Alt leaves the bar focused with nothing open, and
    // an Escape there has to give the editor back rather than fall through to the palette.
    if (menuBar?.isFocused() === true) {
      menuBar.close();
      editorHost.focus();
      return;
    }
    if (universalSearch.isOpen()) {
      universalSearch.close();
      return;
    }
    if (palette.isOpen()) {
      palette.close();
      return;
    }
    if (quickOpen.isOpen()) {
      quickOpen.close();
      editorHost.focus();
      return;
    }
  }

  for (const binding of currentBindings()) {
    if (binding.chord === null || !RENDERER_HANDLED.has(binding.command))
      continue;

    const chord = parseChord(binding.chord);
    if (chord === null || !matchesChord(chord, event)) continue;

    event.preventDefault();
    commands.run(binding.command);
    return;
  }
});

void boot();
