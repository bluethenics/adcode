/**
 * The feature access catalogue.
 *
 * Explanations remain in `entries/`; this file adds only navigation metadata. Keeping the
 * two concerns separate lets Settings keep owning setting labels while the feature library,
 * universal search, Guide, and docs all agree on the safe action that opens each feature.
 * Plain TypeScript only: no DOM, Electron, storage, or I/O.
 */
import { GROUPS, getSetting } from "@adcode/settings";
import { HELP_ENTRIES } from "./entries/index.ts";
import type {
  FeatureAction,
  FeatureCommandAction,
  FeatureRecord,
  HelpEntry,
} from "./types.ts";

interface FeatureMetadata {
  readonly actions?: readonly FeatureCommandAction[];
  readonly keywords?: readonly string[];
  /** "YYYY-MM-DD" it shipped, so the library can say New. */
  readonly added?: string;
}

/** Days a feature counts as new after it ships, the same as a newly offered model. */
export const NEW_FEATURE_DAYS = 45;

/** Whether a feature shipped recently enough to be marked New. */
export function isNewFeature(record: Pick<FeatureRecord, "added">, now: number = Date.now()): boolean {
  if (record.added === undefined) return false;
  const shipped = Date.parse(`${record.added}T00:00:00Z`);
  return Number.isFinite(shipped) && now >= shipped && now - shipped < NEW_FEATURE_DAYS * 86_400_000;
}

const command = (commandId: string, label: string): FeatureCommandAction => ({
  kind: "command",
  command: commandId,
  label,
});

/**
 * Every way into a feature that is not "open its Settings row".
 *
 * This used to hold eighteen entries while a second table, `FEATURE_COMMANDS.children`,
 * held sixty more that no surface read - so "Stage, unstage, and commit" advertised one
 * route into itself, the switch that turns it off. The two tables are now one: the routes
 * are declared here, with the words a button should say, and `FEATURE_COMMANDS` is derived
 * from them so the coverage tests keep their shape.
 *
 * The first command is the one a surface offers first, so it should be the thing a person
 * looking for the feature actually wants: Commit, not Fetch.
 */
const METADATA: Readonly<Record<string, FeatureMetadata>> = {
  "adcode.privacy.usageStats": {
    keywords: ["telemetry", "usage statistics", "analytics", "what does adcode send", "what is collected", "data collection", "opt out", "retention", "crash reports", "error reports", "diagnostics", "tracking"],
  },
  "community.plugins": {
    added: "2026-11-04",
    actions: [command("community.plugins", "Browse plugins"), command("community.installed", "Installed plugins")],
    keywords: ["plugins", "extensions", "add-ons", "marketplace", "install plugin", "plugin store", "themes", "prompts", "skills", "uninstall plugin", "plugin updates", "made by adcode"],
  },
  "community.claudePlugins": {
    added: "2026-11-30",
    actions: [command("community.marketplaces", "Add a Claude Code marketplace"), command("community.installFolder", "Install a plugin from a folder")],
    keywords: ["claude code plugin", "claude plugin", "plugin.json", "marketplace.json", "plugin marketplace", "/plugin marketplace add", "install claude plugin", "skills", "slash commands", "subagents", "agents", "hooks", "hooks.json", "mcp servers", ".mcp.json", "plugin permissions", "approve hooks", "anthropics/claude-code"],
  },
  "community.addons": {
    added: "2026-11-05",
    actions: [command("community.addons", "Browse add-ons")],
    keywords: ["add-on", "addon", "widget", "panel", "status bar", "sidebar widget", "chat widget", "usage meter", "focus timer", "pomodoro", "quick prompts", "custom ui"],
  },
  "community.studio": {
    added: "2026-11-04",
    actions: [command("community.studio", "Build a plugin"), command("community.remixFeature", "Customize a built-in feature")],
    keywords: ["make a plugin", "create plugin", "plugin builder", "extension api", "custom command", "custom slash command", "override review", "edit a feature", "customize feature", "remix", "theme maker", "adcode-plugin.json", "publish plugin", "build an add-on"],
  },
  "community.artifacts": {
    added: "2026-11-04",
    actions: [command("community.artifacts", "Browse shared projects"), command("community.shareProject", "Share this project - a copy, or live together"), command("community.inbox", "Changes sent to you")],
    keywords: ["artifact", "shared project", "invite code", "join a friend", "make my copy", "build with friends", "team room", "send your changes back", "share project", "share button", "send a copy", "publish project", "remix", "fork", "improve someone else's project", "pull request", "contribute", "help wanted", "open source", "send improvement", "accept changes", "inbox", "private project", "share code", "invite a friend", "live room", "live session", "start session", "join session", "collaborate live", "work together", "live project", "live editing", "multiplayer editing", "team create", "roblox studio", "share project live", "edit together", "who is online", "agent lane", "shared plan", "takeover", "watch live", "join live room", "join checks", "approvals", "hand off", "handoff", "mission control", "live now", "overlap warning", "lock file", "stale comment"],
  },
  "community.profile": {
    added: "2026-11-04",
    actions: [command("community.you", "Open my profile")],
    keywords: ["creator profile", "points", "level", "badges", "streak", "notifications", "who installed", "my plugins", "my artifacts"],
  },
  "community.monetize": {
    added: "2026-11-04",
    actions: [command("community.monetize", "Join the waitlist")],
    keywords: ["sell plugins", "monetize", "monetise", "paid plugins", "earn from plugins", "price", "creator payouts", "coming soon", "waitlist"],
  },
  "ads.networks": {
    added: "2026-10-25",
    actions: [command("ads.openNetworks", "Open ad network settings")],
    keywords: ["ad networks", "ad places switch", "turn off an ad place", "views per ad place", "provider api key", "imprezia", "zeekend", "gravity", "gravity api key", "gravity placement", "adtention", "adtention publisher id", "ad clicks", "click-through rate", "ctr", "clicks per network", "traffic split", "network mix", "divide ad traffic", "share of slots", "beehiiv", "click payout", "view payout", "advertising inventory"],
  },
  "workbench.modes": {
    actions: [command("workspace.vibe", "Vibe"), command("workspace.code", "Code"), command("workspace.project", "Project"), command("workspace.tasks", "AI tasks"), command("workspace.preview", "Preview")],
    keywords: ["vibe mode", "code mode", "workspace", "build", "review", "task history"],
  },
  "workbench.openIde": {
    actions: [command("workspace.openIde", "Open IDE in a separate window")],
    keywords: ["separate window", "second window", "open ide", "pop out editor", "ide arrow", "vibe launcher", "editor first"],
  },
  "workbench.projectWindows": {
    added: "2026-11-19",
    actions: [command("workspace.newWindow", "New window for another project"), command("workspace.openRecentNewWindow", "Open a recent folder in a new window")],
    keywords: ["new window", "second window", "another project", "two projects", "multiple projects", "open in new window", "separate window", "side by side", "multi window", "multi-root", "other folder", "several projects", "switch project", "change project", "open folder new window", "keep project open", "stop opening new windows", "same window", "switch project in this window", "project in new window setting"],
  },
  "workbench.debugLog": {
    actions: [command("help.report", "Report a problem"), command("help.copyDebugLog", "Copy debug log"), command("help.saveDebugLog", "Save debug log")],
    keywords: ["bug report", "report a bug", "debug log", "logs", "diagnostics", "send logs", "support", "something is broken", "ai not working", "error details", "crash"],
  },
  "workbench.openSource": {
    actions: [command("help.openSourceLicences", "Show licences")],
    keywords: ["open source", "license", "licence", "apache", "apache-2.0", "source code", "github", "fork", "third party", "credits", "attribution", "legal", "copyright"],
  },
  "workbench.webVersion": {
    actions: [command("help.openWebVersion", "Open ADCode on the web")],
    keywords: ["web version", "browser", "online", "no install", "chromebook", "web.bluethenics.com", "use in browser", "in your browser", "no sandbox", "no computer", "pull request", "instant chat", "chat history"],
  },
  "workbench.githubProjects": {
    actions: [command("github.openRepository", "Open from GitHub")],
    keywords: ["github", "repository", "repo", "open repository", "import from github", "connect github", "pull request", "open a pr", "send changes", "save to github", "web project", "clone"],
  },
  "workbench.changes": {
    actions: [command("workspace.changes", "Open Changes")],
    keywords: ["uncommitted", "changed files", "what changed", "diff", "commit and push", "revert a file", "undo file changes", "discard changes", "git changes", "not a git repository", "dubious ownership", "safe directory", "trust this folder"],
  },
  "workbench.vibeSidebar": {
    actions: [command("workspace.vibeSidebar", "Show or hide")],
    keywords: ["sidebar", "rail", "drawer", "switch project", "recent projects", "project switcher", "badges", "waiting for you", "ctrl+b", "hide sidebar", "vibe navigation"],
  },
  "workbench.aiContext": {
    actions: [command("ai.addSelectionToChat", "Add to chat"), command("ai.askSelection", "Ask AI"), command("ai.explainSelection", "Explain"), command("ai.refactorSelection", "Refactor"), command("ai.testSelection", "Write tests"), command("ai.reviewSelection", "Find issues")],
    keywords: ["selection", "assistant", "unsaved code", "AI context", "ctrl+l", "add to chat", "editor context", "current file", "what the ai sees"],
  },
  "ai.inlineEdit": {
    actions: [command("ai.inlineEdit", "Edit with AI")],
    keywords: ["ctrl+e", "inline edit", "cmd+k", "ctrl+k", "rewrite selection", "inline chat", "edit in place", "ai refactor", "generate code here"],
  },
  "ai.composerCommands": {
    actions: [command("ai.slashCommands", "Show commands"), command("ai.mentionFile", "Add a file")],
    keywords: ["slash commands", "review my changes", "commit message", "write tests", "mention a file", "at mention", "@file", "prompt history", "previous prompt"],
  },
  "workbench.allFeatures": {
    actions: [
      command("features.open", "Open"),
      command("settings.open", "Preferences"),
      command("view.fullScreen", "Full screen"),
      command("view.toggleSidebar", "Toggle side bar"),
      command("view.togglePanel", "Toggle panel"),
      command("view.problems", "Problems"),
      command("view.output", "Output"),
      command("view.ports", "Ports"),
      command("help.guide", "Feature guide"),
      command("help.devTools", "Developer tools"),
      command("help.about", "About ADCode"),
    ],
    keywords: ["everything adcode can do", "feature library", "feature guide", "discover"],
  },
  "adcode.appearance.zoom": {
    actions: [command("view.zoomIn", "Zoom in"), command("view.zoomOut", "Zoom out"), command("view.zoomReset", "Reset zoom")],
    keywords: ["zoom", "make everything bigger", "scale", "ui size", "too small", "too big", "high dpi", "ctrl+=", "ctrl+-", "ctrl+0", "magnify"],
  },
  "adcode.appearance.textSize": {
    actions: [command("view.textBigger", "Bigger text"), command("view.textSmaller", "Smaller text"), command("view.textReset", "Reset text size")],
    keywords: ["font size", "text size", "bigger font", "smaller font", "editor font", "terminal font", "chat font", "readability", "hard to read", "ctrl+shift+."],
  },
  "adcode.appearance.fonts": {
    added: "2026-11-30",
    keywords: ["font", "fonts", "change font", "interface font", "ui font", "code font", "editor font family", "terminal font family", "monospace", "fira code", "jetbrains mono", "cascadia code", "custom font", "typeface"],
  },
  "appearance.looks": {
    added: "2026-12-02",
    actions: [command("appearance.saveLook", "Save this look"), command("appearance.resetToOriginal", "Reset to original")],
    keywords: ["looks", "saved looks", "save theme", "save appearance", "appearance profile", "switch theme", "share theme", "theme code", "import theme", "reset appearance", "reset theme", "back to default look", "original look", "undo theme", "my themes", "presets", "customise look", "customize look"],
  },
  "adcode.appearance.motion": {
    keywords: ["reduce motion", "animations", "animation", "motion sickness", "still", "accessibility"],
  },
  "ai.chatAppearance": {
    actions: [command("ai.customizeChat", "Customise")],
    keywords: ["assistant name", "rename the assistant", "avatar", "agent face", "mascot colour", "chat bubbles", "message style", "reply layout", "compact chat", "how agents appear", "personalise"],
  },
  "ai.usage": {
    actions: [command("ai.showUsage", "Show usage")],
    keywords: ["usage", "tokens", "token count", "cost", "spend", "spending", "billing", "how much", "price", "per model", "budget", "activity", "streak", "heatmap", "calendar", "active days"],
  },
  "workbench.codeFiles": {
    added: "2026-11-24",
    actions: [command("workspace.codeFiles", "Show code and files")],
    keywords: ["code", "see the code", "view code", "file tree", "file structure", "files panel", "project files", "read file", "code viewer", "side panel", "beside the chat", "what did the ai write", "explorer", "vibe code"],
  },
  "ai.cliAccounts": {
    added: "2026-12-02",
    actions: [command("ai.cliAccounts", "Manage Claude Code and Codex accounts")],
    keywords: ["multiple accounts", "two accounts", "second account", "switch account", "claude code account", "codex account", "work account", "personal account", "sign in", "log in", "login", "another subscription", "claude max", "claude pro", "chatgpt plus", "chatgpt pro", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "which account", "account email", "plan"],
  },
  "ai.cliUsage": {
    added: "2026-11-24",
    actions: [command("ai.showCliUsage", "Show Claude Code and Codex usage")],
    keywords: ["claude code usage", "codex usage", "cli usage", "coding agent usage", "subscription usage", "codex limits", "rate limits", "5-hour limit", "weekly limit", "plan limit", "api equivalent cost", "how much did claude cost", "tokens per model", "cache savings", "ccusage", "/usage", "usage left", "how much is left", "claude limits", "claude 5-hour limit", "claude weekly limit", "codex usage left", "remaining usage", "reset time"],
  },
  "ai.goal": {
    added: "2026-11-24",
    actions: [command("ai.setGoal", "Set a goal")],
    keywords: ["/goal", "goal", "keep going", "keep working", "until done", "until tests pass", "autonomous", "auto continue", "don't stop", "finish the job", "walk away", "overnight", "loop until"],
  },
  "ai.sideChats": {
    added: "2026-11-24",
    actions: [command("ai.sideChat", "Ask on the side")],
    keywords: ["/btw", "/side", "side chat", "side question", "by the way", "quick question", "ask without interrupting", "aside", "tangent", "don't add to the chat"],
  },
  "ai.composerMemory": {
    added: "2026-11-24",
    actions: [command("ai.stashedPrompts", "Stashed prompts")],
    keywords: ["draft", "drafts", "lost my prompt", "reload", "autosave", "stash", "/stash", "save prompt for later", "paste large text", "big paste", "paste log", "paste as attachment", "ctrl+shift+v", "long conversation", "slow chat", "show earlier messages", "all day", "24 hours", "heavy use"],
  },
  "ai.hiddenText": {
    added: "2026-11-30",
    actions: [command("ai.checkHiddenText", "Check the clipboard for hidden characters")],
    keywords: ["hidden characters", "invisible characters", "invisible text", "zero-width", "zero width space", "unicode tags", "tag characters", "ascii smuggling", "emoji smuggling", "variation selectors", "prompt injection", "hidden instructions", "copied prompt", "trojan source", "bidi", "direction override", "pasted text safety"],
  },
  "ai.chatKeys": {
    added: "2026-11-30",
    actions: [command("ai.findInChat", "Find in this conversation")],
    keywords: ["ctrl+enter", "cmd+enter", "send now", "interrupt", "steer", "correct the agent", "stop and send", "ctrl+shift+enter", "send queued", "queued message", "queue", "ctrl+f", "find in chat", "search chat", "search conversation", "find message", "keyboard shortcuts", "chat shortcuts"],
  },
  "ai.attachments": {
    added: "2026-11-26",
    actions: [command("ai.attachFiles", "Attach files")],
    keywords: ["attach", "attachment", "attach file", "upload", "pdf", "read a pdf", "word", "docx", "excel", "xlsx", "spreadsheet", "powerpoint", "pptx", "slides", "odt", "ods", "document", "screenshot", "paste image", "paste picture", "right-click", "right click", "context menu", "paste menu", "drag and drop", "drop a file", "image", "picture"],
  },
  "ai.promptCaching": {
    actions: [command("ai.showCacheSavings", "Show cached tokens")],
    keywords: ["prompt caching", "prompt cache", "cache", "cached", "cached tokens", "cache hits", "cache_control", "cheaper", "save tokens", "save money", "repeated context", "long sessions", "faster replies", "cost less"],
  },
  "ai.credits": {
    actions: [command("ai.showCredits", "Show credits")],
    keywords: ["credits", "free credits", "ai credits", "5 hour", "five hour", "session limit", "weekly limit", "usage limit", "refill", "reset", "claude max", "allowance", "daily allowance", "quota", "out of credits", "heabsy", "rate"],
  },
  "ai.buyTokens": {
    added: "2026-10-21",
    actions: [command("ai.buyTokens", "Buy credits")],
    keywords: ["buy tokens", "buy credits", "top up", "pay", "purchase", "more tokens", "out of tokens", "glm", "qwen", "mimo", "50m", "pricing", "price", "paid ai", "dodo", "custom amount", "any amount", "pay what you want", "choose amount", "pay as you go"],
  },
  "ai.plans": {
    added: "2026-11-13",
    actions: [command("ai.upgradePlan", "Upgrade plan")],
    keywords: ["subscription", "subscribe", "monthly", "weekly", "yearly", "annual", "builder", "pro plan", "max plan", "unlimited", "more usage", "daily credits", "promo code", "invite", "referral", "cancel subscription"],
  },
  "ai.projectInstructions": {
    actions: [command("ai.initInstructions", "Write AGENTS.md")],
    keywords: ["agents.md", "claude.md", "gemini.md", "copilot instructions", "project rules", "instructions file", "init", "/init", "custom instructions", "coding standards", "conventions"],
  },
  "ai.subagents": {
    actions: [command("ai.delegate", "Split a task across helpers")],
    keywords: ["sub-agent", "subagent", "sub agents", "helpers", "agents start agents", "spawn agent", "delegate", "split task", "divide task", "parallel", "fan out", "task tool", "explore agent"],
  },
  "ai.taskAgents": {
    added: "2026-11-14",
    actions: [command("ai.taskAgents", "Use a cheaper model for coding")],
    keywords: ["task agent", "task agents", "create agent", "new agent", "different model", "cheaper model", "cheap model", "deepseek for coding", "model per task", "lead model", "planner model", "orchestrator", "worker model", "model routing", "mixture of models", "save tokens", "fewer tokens", "less tokens", "cost saving", "coding model", "expensive model thinks"],
  },
  "ai.agentFiles": {
    added: "2026-11-19",
    actions: [command("ai.agentFiles", "New agent file")],
    keywords: ["agent file", "agents folder", ".adcode/agents", ".claude/agents", "claude code subagents", "subagent file", "custom agent", "agent markdown", "agent definition", "reviewer agent", "test writer", "shared agents", "team agents in repo", "agent front matter"],
  },
  "ai.runParallel": {
    added: "2026-12-02",
    actions: [command("ai.runParallel", "Run in parallel")],
    keywords: ["run in parallel", "parallel", "/parallel", "several agents at once", "multiple agents", "many agents", "run agents in parallel", "parallel agents", "batch", "task list", "one chat per task", "several tasks at once", "to-do list", "split a task", "compare models", "same task several models", "best of n", "fan out", "concurrent agents", "multi-agent", "orchestrate agents"],
  },
  "ai.runningNow": {
    added: "2026-12-02",
    actions: [command("ai.runningNow", "Show Running now")],
    keywords: ["running now", "/running", "what are my agents doing", "agents working", "working chats", "all agents", "manage agents", "agent manager", "agent dashboard", "mission control", "stop all", "stop all agents", "message an agent", "steer an agent", "agent status", "which files", "background agents", "parallel agents", "queue", "waiting for a slot"],
  },
  "ai.fileClaims": {
    added: "2026-12-02",
    actions: [command("ai.showFileClaims", "Show which files agents hold")],
    keywords: ["file claims", "file lock", "lock file", "same file", "conflict", "overwrite", "agents overwrite each other", "two agents one file", "parallel edits", "edit collision", "claimed file", "held file", "who is editing"],
  },
  "ai.chatForks": {
    added: "2026-11-03",
    actions: [command("ai.forkConversation", "Fork this conversation")],
    keywords: ["fork", "fork chat", "branch conversation", "parallel chats", "chat with chat", "chats talk", "visible agent", "side chat", "split conversation", "new tab", "start another chat", "sibling chat", "main chat controls", "fork family"],
  },
  "ai.codeMode": {
    added: "2026-11-30",
    keywords: ["code mode", "run_code", "run code", "script tools", "code execution", "fewer tokens", "save tokens", "token saving", "bulk read", "many files", "batch tool calls", "tool calls in code", "typed tool api", "sandbox", "quickjs", "mcp code", "cloudflare code mode"],
  },
  "ai.agentRules": {
    actions: [command("ai.agentRules", "Open the project rules"), command("ai.agentRulesUser", "Open my rules for every project")],
    keywords: ["permissions", "permission rules", "allow", "deny", "ask first", "approval", "always allow", "allow always", "remember permission", "user prompt submit", "prompt hook", "permissionDecision", "updatedInput", "hook json", "block a command", "git push", "hooks", "pre tool use", "post tool use", "stop hook", "session start", "settings.json", ".adcode/settings.json", "unattended", "guardrails", "safety", "claude code hooks", "lint after edit"],
  },
  "ai.tagflow": {
    actions: [command("ai.tagflow", "Choose included AI")],
    keywords: ["tagflow", "included ai", "no api key", "free models", "free ai", "server providers", "admin models", "custom free providers"],
  },
  "ai.statusAlerts": {
    actions: [command("help.statusAlerts", "Get status alerts")],
    keywords: ["status page", "outage", "is it down", "degraded", "model down", "ai not working", "email alerts", "notify me", "subscribe", "back to normal", "uptime", "incident", "status email"],
  },
  "adcode.ai.designTaste": {
    keywords: ["taste skill", "design skill", "anti slop", "generic ai design", "better ui", "landing page", "frontend", "built-in skills", "leonxlnx"],
  },
  "workbench.universalSearch": {
    actions: [command("search.universal", "Search")],
    keywords: ["main search", "title bar", "sidebar search", "find anything", "everywhere"],
  },
  "workbench.commandPalette": {
    actions: [command("palette.open", "Open")],
    keywords: ["run a command", "greater than", "actions"],
  },
  "workbench.keybindings": {
    actions: [command("help.shortcuts", "Open")],
    keywords: ["keys", "hotkeys", "accelerators"],
  },
  "workbench.settings": {
    added: "2026-11-30",
    actions: [command("settings.export", "Export settings to a file"), command("settings.import", "Import settings from a file")],
    keywords: ["settings", "preferences", "search settings", "find a setting", "reset section", "reset settings", "restore defaults", "export settings", "import settings", "backup settings", "sync settings", "new computer", "reinstall", "move settings", "settings file", "copy settings"],
  },
  "adcode.editing.wordWrap": {
    added: "2026-11-30",
    keywords: ["wrap", "word wrap", "soft wrap", "line wrap", "long lines", "horizontal scroll", "alt+z"],
  },
  "adcode.editing.tabSize": {
    added: "2026-11-30",
    keywords: ["tabs", "tab width", "indent", "indentation", "spaces", "2 spaces", "4 spaces", "indent size"],
  },
  "adcode.editing.lineNumbers": {
    added: "2026-11-30",
    keywords: ["line numbers", "relative line numbers", "vim", "gutter numbers", "hide line numbers"],
  },
  "adcode.editing.fontLigatures": {
    added: "2026-11-30",
    keywords: ["ligatures", "font", "arrows", "fira code", "joined characters", "code font"],
  },
  "adcode.editing.cursorBlinking": {
    added: "2026-11-30",
    keywords: ["cursor", "caret", "blink", "blinking", "solid cursor", "cursor style"],
  },
  "adcode.ai.finishedNotice": {
    added: "2026-11-30",
    keywords: ["notifications", "notify", "system notification", "chat finished", "done", "background", "alert", "toast"],
  },
  "adcode.ai.carryOnStalled": {
    added: "2026-11-30",
    keywords: ["stalled", "stopped early", "ended turn", "continue", "carry on", "nudge", "half done", "i'll now"],
  },
  "structure.popup": {
    actions: [command("view.structure", "Open")],
    keywords: ["file outline", "project map", "calls"],
  },
  "structure.cssLinks": {
    actions: [command("view.projectMap", "Open project map")],
    keywords: ["html css", "class name", "selector links"],
  },
  "workbench.terminal": {
    actions: [
      command("terminal.toggle", "Open"),
      command("terminal.new", "New terminal"),
      command("terminal.newWithProfile", "New terminal with profile"),
      command("terminal.split", "Split"),
      command("terminal.next", "Next terminal"),
      command("terminal.previous", "Previous terminal"),
      command("terminal.copy", "Copy"),
      command("terminal.paste", "Paste"),
      command("terminal.clear", "Clear"),
      command("terminal.kill", "Kill"),
      command("terminal.killAll", "Kill all"),
      command("terminal.runActiveFile", "Run this file in the terminal"),
    ],
    keywords: ["shell", "command line", "console"],
  },
  "workbench.run": {
    actions: [command("run.file", "Run")],
    keywords: ["execute", "start program", "active file"],
  },
  "workbench.preview": {
    actions: [
      command("preview.toggle", "Open"),
      command("preview.reload", "Reload"),
      command("preview.restart", "Restart its server"),
      command("preview.maximise", "Maximise or restore"),
      command("preview.switchMode", "Switch project or files"),
      command("preview.device", "Another screen size"),
      command("preview.inspect", "Inspect element size and spacing"),
    ],
    keywords: ["browser", "website", "screen size", "responsive", "inspect element", "box model", "padding margin", "width height", "two projects", "multiple projects preview", "preview broken", "restart dev server", "port in use", "preview per project"],
  },
  "workbench.collab": {
    // Starting or joining a session is paused (docs/ui-restoration-2026-11-02.md); one already
    // running keeps its status-bar control and can still be left.
    actions: [command("collab.leave", "Leave session")],
    keywords: ["share", "join", "pair", "live session"],
  },
  "workbench.imagePreview": {
    actions: [command("file.openImage", "Open image preview")],
    keywords: ["image", "picture", "png", "jpg", "jpeg", "gif", "webp", "svg", "preview photo", "view image"],
  },
  "account.earnings": {
    actions: [command("view.earnings", "Open")],
    keywords: ["ads", "money", "balance", "ledger"],
  },
  "ads.placements": {
    added: "2026-12-06",
    actions: [command("ads.placements", "Choose how often cards appear")],
    keywords: ["where ads appear", "ad placement", "ad in new chat", "ad in sidebar", "ad in terminal", "running now ad", "sponsored card in chat list", "card after command", "ad location", "move the ad", "fewer ads", "ad in the corner", "place turned off", "no ad in this place"],
  },
  "ads.convertEarnings": {
    added: "2026-11-19",
    actions: [command("ads.convertEarnings", "Convert earnings to AI credits")],
    keywords: ["convert earnings", "earnings to credits", "spend earnings", "use earnings", "ai credits", "buy credits with earnings", "pay for ai with ads", "credits from ads", "top up", "wallet", "paid models", "free deepseek", "free usage", "free credits", "promotion", "starter credit", "earnings review", "under review", "held", "account held", "cannot convert"],
  },
  "ads.withdrawEarnings": {
    added: "2026-11-19",
    actions: [command("ads.withdrawEarnings", "Withdraw on the website")],
    keywords: ["withdraw", "cash out", "payout", "get paid", "bank transfer", "withdraw earnings", "payouts page", "money out", "earnings review", "under review", "held"],
  },
  "ads.payPerCard": {
    added: "2026-11-25",
    actions: [command("ads.payPerCard", "See my pay per card")],
    keywords: ["pay per card", "how much per ad", "ad rate", "rate per card", "pay by country", "country rate", "earn per ad", "cpm", "how much do i earn", "zeekend pay", "0.002", "why is my rate different"],
  },
  "ads.advertise": {
    added: "2026-12-07",
    actions: [command("ads.advertise", "Start a campaign on the website")],
    keywords: ["advertise", "advertise on adcode", "create a campaign", "new campaign", "sponsored card for my product", "buy ads", "ads for developers", "developer advertising", "promote my product", "campaign builder", "ad budget", "bid per 500 views", "target developers", "target a stack", "target countries", "first deposit match"],
  },
  "ads.advertiserApi": {
    added: "2026-12-06",
    actions: [command("ads.advertiserApi", "Open the advertiser API docs")],
    keywords: ["advertiser api", "api key", "adcadv", "advertiser mcp", "mcp for ads", "ads in claude code", "ads in cursor", "conversion tracking", "report a conversion", "adcclid", "click id", "reporting api", "delivery report", "csv export", "campaign api", "pause campaign by api", "advertiser automation"],
  },
  "account.invite": {
    actions: [command("invite.open", "Open")],
    keywords: ["invite", "referral", "refer a friend", "invite link", "share adcode", "earn more", "invite code", "bring an advertiser", "affiliate"],
  },
  "account.signIn": {
    actions: [command("account.open", "Open account")],
    keywords: ["login", "google", "github", "email"],
  },
  // The banned screen appears by itself; the command asks again on demand (after an appeal).
  "account.banned": {
    actions: [command("account.checkStanding", "Check account standing")],
    keywords: ["banned", "ban", "account banned", "suspended", "blocked account", "appeal", "unban", "account disabled", "why can't i use adcode", "suspension", "temporary ban", "when does my ban end", "blocked domain", "email domain blocked", "fake accounts", "multiple accounts", "account farming", "throwaway email", "disposable email", "too many new accounts", "verification limit", "abuse and bans", "flagged accounts", "auto ban"],
  },
  "account.delete": {
    added: "2026-11-30",
    actions: [command("account.delete", "Delete my account")],
    keywords: ["delete account", "remove account", "close account", "erase my data", "delete my data", "gdpr", "right to be forgotten", "data deletion", "cancel account", "leave adcode", "deactivate", "privacy", "unsubscribe everything"],
  },
  "gestures.multiSelect": {
    actions: [
      command("view.explorer", "Open Explorer"),
      command("file.new", "New file"),
      command("file.open", "Open file"),
      command("file.save", "Save"),
      command("file.saveAs", "Save as"),
      command("file.saveAll", "Save all"),
      command("file.revert", "Revert file"),
      command("editor.close", "Close editor"),
      command("editor.closeAll", "Close all editors"),
      command("editor.splitRight", "Split editor right"),
      command("editor.mergePanels", "Merge editor panels"),
      command("editor.insertTemplate", "Insert file template"),
      command("workspace.open", "Open folder"),
      command("workspace.openRecent", "Open recent"),
      command("workspace.openRecentAt", "Open a recent folder"),
      command("workspace.clearRecents", "Clear recent folders"),
      command("workspace.close", "Close folder"),
    ],
    keywords: ["files", "rename", "move", "copy", "delete", "split editor", "side by side"],
  },
  "ai.connect": {
    actions: [command("ai.connect", "Connect")],
    keywords: ["api key", "provider", "model", "free models", "BYOK", "bring your own key", "tabs", "side tabs", "search models", "find a model", "model search", "local ai", "NVIDIA NIM", "custom endpoint", "connections", "requests per minute", "RPM", "rate limit", "429"],
  },
  "ai.codingCli": {
    actions: [command("ai.useCodingCli", "Use a coding CLI")],
    keywords: ["claude code", "claude cli", "codex", "codex cli", "opencode", "open code", "gemini cli", "freebuff", "github copilot cli", "copilot cli", "cursor agent", "cursor cli", "qwen code", "kiro", "goose", "kimi", "droid", "auggie", "cline", "kilo", "grok", "qoder", "codebuddy", "devin", "mistral vibe", "acp", "agent client protocol", "update cli", "cli", "coding cli", "terminal agent", "subscription", "use my claude subscription", "chatgpt plan", "agent cli", "wrapper"],
  },
  "ai.freeKey": {
    actions: [command("ai.getFreeKey", "Get a free key")],
    keywords: ["free", "free ai", "no key", "no api key", "gemini", "google ai studio", "ollama", "local model", "no credit card", "paste key", "which key", "no model connected", "get started"],
  },
  "workbench.newProject": {
    actions: [command("workspace.newProject", "New project")],
    keywords: ["new project", "create project", "start a project", "build an app", "make a website", "from scratch", "empty folder", "documents", "adcode projects", "idea"],
  },
  "workbench.welcome": {
    actions: [command("onboarding.open", "Show welcome")],
    keywords: ["welcome", "onboarding", "first launch", "getting started", "tour", "what do you want to build", "start here", "too many pop-ups", "quiet start"],
  },
  "ai.sessions": {
    actions: [command("ai.toggle", "Open Assistant"), command("ai.newConversation", "New conversation")],
    keywords: ["chat history", "conversation", "memory", "new chat", "ctrl+shift+n", "start over"],
  },
  "workbench.agentFlow": {
    added: "2026-11-17",
    actions: [command("agents.flow", "Open Agent flow"), command("agents.flowPanels", "Collapse or expand all panels")],
    keywords: ["agent flow", "flow", "workflow", "agent graph", "node editor", "n8n", "connect agents", "multi-agent", "team of agents", "thinker", "coder agent", "reviewer agent", "orchestrator", "hand off", "handoff", "pipeline", "50 agents", "share setup", "agent link", "drag and drop agents", "canvas", "agent card", "agent status", "give an agent a task", "start an agent", "pause an agent", "stop an agent", "why can't my agent start", "agent progress", "collapse panels", "expand panels", "fold panel", "more canvas room"],
  },
  "workbench.mods": {
    added: "2026-11-17",
    actions: [command("mods.open", "Ask the chat to customise ADCode")],
    keywords: ["mods", "mod", "customise", "customize", "make it look", "theme by chatting", "change the app", "personalise", "personalize", "custom theme", "custom command", "status bar clock", "by describing", "ai theme", "tweak the ui"],
  },
  "workbench.team": {
    added: "2026-12-02",
    actions: [
      command("team.open", "Open Team"),
      command("team.join", "Join a teammate's project"),
      command("team.note", "Leave a note for the team"),
      command("team.sync", "Sync: share my changes and get the team's"),
      command("collab.connectGitHub", "Connect this project to GitHub"),
    ],
    keywords: ["team", "teammates", "work together", "collaborate", "build together", "multiplayer", "same project", "github team", "share this project", "invite", "invite a friend", "join a team", "join a friend", "join a teammate", "collaborators", "who is working", "what is my teammate doing", "see what others are doing", "agents work together", "two agents same file", "file conflict", "overlap", "notes for the team", "handoff", "sync", "share my changes", "pull teammates changes", "keep in step", "adcode-team branch", "connect project to github", "not on github", "create github repository", "solo", "team chats", "shared project chats"],
  },
  "ai.sortConversations": {
    added: "2026-11-17",
    actions: [command("chat.sortConversations", "Sort conversations")],
    keywords: ["sort chats", "sort conversations", "sort sessions", "order chats", "pin chat", "pinned", "oldest first", "by name", "alphabetical", "most messages", "organise chats", "organize sessions"],
  },
  "ai.switchChats": {
    added: "2026-12-01",
    actions: [command("chat.switchChat", "Switch to another chat")],
    keywords: ["switch chat", "change chat", "next chat", "previous chat", "ctrl+tab", "ctrl+1", "chat tabs", "drag chats", "rearrange chats", "reorder sessions", "move chat", "drag and drop", "your order", "custom order", "quick switcher", "jump to chat", "ctrl+e", "search sessions", "like t3 code", "like opencode"],
  },
  "ai.projectGroups": {
    added: "2026-11-29",
    actions: [command("chat.projectGroups", "Show chats by project")],
    keywords: ["chats by project", "sessions by project", "group by folder", "group chats", "project folders", "other projects", "chats in another project", "new chat in this project", "collapse project", "like claude code", "sidebar groups", "no folder"],
  },
  "workbench.agentsBoard": {
    actions: [command("agents.open", "Open Agents"), command("agents.newTask", "New task")],
    keywords: ["agents", "agent board", "parallel agents", "background agents", "multiple agents", "run in background", "kanban", "boxes", "tasks", "ai tasks", "queued", "needs you", "ready to review", "apply and continue", "cost cap", "starter agents", "reviewer", "tester", "bug fixer", "like cursor agents", "like devin"],
  },
  "workbench.browser": {
    actions: [command("workspace.browser", "Open Browser"), command("browser.clearData", "Sign out and clear its data")],
    keywords: ["browser", "web browser", "in-app browser", "built-in browser", "tabs", "address bar", "open a website", "google", "search the web", "agent browser", "agent-browser", "browse for me", "fill a form", "research", "sign in to a site", "cookies", "clear cookies", "webview", "docs", "dashboard", "human-like", "visible cursor", "click like a person", "type like a person", "hold", "drag", "batch", "outreach", "find companies", "send an email", "write an email", "repeating task"],
  },
  "adcode.appearance.mascots": {
    keywords: ["mascot", "mascots", "buck", "character", "hide mascot", "turn off mascot", "cute", "faces", "avatar", "quiet screen", "ask buck", "talk to buck", "website helper"],
  },
  "adcode.power.whenDone": {
    added: "2026-11-13",
    actions: [command("power.whenDone", "Choose what happens"), command("power.cancel", "Cancel the countdown")],
    keywords: ["sleep when done", "shut down when done", "shutdown after task", "turn off computer", "hibernate", "lock screen when done", "power off", "battery", "overnight", "auto shutdown", "sleep after ai finishes", "computer sleep"],
  },
  "adcode.phone.link": {
    added: "2026-11-13",
    actions: [command("phone.link", "Connect my phone")],
    keywords: ["phone link", "remote chat", "chat from phone", "mobile", "mobile app", "iphone", "android", "remote control", "control from phone", "away from desk", "pwa", "home screen", "install on phone", "qr code", "continue on phone", "answer from phone", "phone notifications", "phone alerts", "rename chat on phone", "delete chat from phone", "copy reply on phone", "connection strength", "signal", "signal bars", "latency", "ping", "slow remote", "remote far away", "computer status from phone", "cpu from phone", "files changed on phone", "switch folder from phone", "all chats on phone", "every folder on phone", "chats from all projects", "several folders at once", "multiple folders", "multiple projects at once", "new chat in another folder", "pick folder on phone", "group chats by folder"],
  },
  "adcode.phone.fullControl": {
    added: "2026-12-04",
    keywords: ["full control", "phone full control", "see my screen from phone", "screen from phone", "remote screen", "remote terminal", "run command from phone", "terminal on phone", "remote desktop", "control computer from phone", "phone terminal", "live screen"],
  },
  "ai.chatFolder": {
    added: "2026-12-04",
    actions: [command("chat.switchFolder", "Switch folder or branch")],
    keywords: ["which folder", "current folder", "project folder", "switch folder", "change folder", "recent folders", "open folder", "git branch", "current branch", "switch branch", "change branch", "checkout", "new branch", "working directory", "cwd", "which project"],
  },
  "adcode.ai.doneSound": {
    keywords: ["sound", "chime", "notification sound", "sound effect", "task finished sound", "done sound", "beep", "alert when done", "audio", "ding"],
  },
  "adcode.browser.agentControl": {
    keywords: ["assistant browser", "ai controls browser", "let ai browse", "stop ai browsing", "browser permission", "agent control"],
  },
  "ai.exportChat": {
    actions: [command("ai.exportChat", "Export as Markdown"), command("ai.exportChatJson", "Export as JSON")],
    keywords: ["export chat", "export conversation", "save chat", "download chat", "save conversation", "markdown", "json", "transcript", "share chat", "backup chat"],
  },
  "ai.moveIn": {
    actions: [command("onboarding.moveIn", "Open Move in"), command("ai.importChats", "Import conversations"), command("onboarding.tour", "Show the welcome tour")],
    keywords: ["move in", "onboarding", "import chats", "import conversations", "import from other apps", "bring accounts", "empty chat", "conversation list", "import from claude", "import from codex", "import from chatgpt", "import from opencode", "claude desktop", "bring my chats", "migrate", "switch from cursor", "chat history", "conversations.json", "scan this computer", "connect chatgpt", "connect claude", "connect opencode", "freebuff", "use my subscription", "existing subscription"],
  },
  "ai.richReplies": {
    actions: [command("ai.askMockup", "Ask for a mockup")],
    keywords: ["link button", "clickable link", "buttons in chat", "mockup", "wireframe", "design sketch", "image in chat", "show a picture", "preview a layout", "rich reply"],
  },
  "ai.skillOrder": {
    actions: [command("tools.sortSkills", "Sort and pin skills")],
    keywords: ["sort skills", "order skills", "pin skill", "favourite skill", "too many skills", "organise skills", "skill priority", "disable all skills", "group skills", "skill source", "last resort"],
  },
  "community.apps": {
    actions: [command("community.apps", "Connect apps")],
    keywords: ["apps", "connect apps", "composio", "gmail", "google calendar", "supabase", "cloudflare", "github", "slack", "notion", "linear", "jira", "stripe", "vercel", "hubspot", "integrations", "connectors", "send email", "app logos", "oauth", "could not be verified", "unverified"],
  },
  "community.roomContext": {
    actions: [command("collab.liveRoom", "Open the live room")],
    keywords: ["live room", "shared context", "room chat", "team chat", "who is online", "presence", "work together", "multiplayer", "collaborate with ai", "shared plan", "talk to teammates", "live session", "mascots", "room chat notification", "chat notification", "unread messages", "message notification"],
  },
  "workbench.toolsPage": {
    actions: [command("tools.open", "Open Tools"), command("tools.addServer", "Add a connector"), command("tools.servers", "Connectors"), command("tools.skills", "Skills")],
    keywords: ["tools", "mcp", "mcp server", "model context protocol", "connectors", "custom connector", "mcp url", "server url", "skills", "plugins", "integrations", "marketplace", "playwright", "context7", "figma", "netlify", "chrome devtools", "roblox", "roblox studio", "tool access", "server not working", "agents and tools", "claude desktop extension", ".mcpb", "claude code plugin", "chatgpt plugin", "gpt actions", "openapi", "import from cursor", "import from vs code", "windsurf", "api token", "encrypted values"],
  },
  "ai.seesYourApp": {
    actions: [command("ai.checkApp", "Check my running app")],
    keywords: ["see my app", "look at the page", "screenshot", "does it work", "check the page", "test in browser", "click through", "console errors", "broken images", "404", "mobile view", "phone width", "open a page", "specific page", "live server", "browser tool", "playwright", "view_page", "/check"],
  },
  "ai.agentTools": {
    actions: [command("tools.builtIn", "Show the built-in tools")],
    keywords: ["delete file", "move file", "rename file", "dev server", "background command", "npm run dev", "long command", "timeout", "plan", "checklist", "todo list", "undo delete", "agent tools", "what can the ai do", "assistant abilities", "question", "ask me", "asks me", "choose an option", "multiple choice", "pick one", "which one", "type your own answer", "dismiss the question", "answer a question"],
  },
  "ai.operatesAdcode": {
    actions: [command("ai.setUpConnector", "Set up a connector for me")],
    keywords: ["do it for me", "ai does it", "connect roblox", "roblox studio", "roblox mcp", "connect mcp", "add mcp server", "change a setting for me", "open a view", "ai settings", "ai can't", "ai said it cannot", "does adcode support", "ai lied", "honest", "operate adcode", "use adcode"],
  },
  "ai.chatBuildsFlows": {
    added: "2026-11-20",
    actions: [command("ai.askForFlow", "Ask the chat to build a flow")],
    keywords: ["make a flow in the chat", "ask the chat for a flow", "build a flow by chatting", "flow from chat", "create agent flow", "chat creates agents", "turn on flow for this chat", "edit flow by asking", "share flow link", "manage agent flow", "fable plans deepseek codes", "open project from chat", "convert earnings from chat", "do anything by chatting"],
  },
  "ai.memoryEditor": {
    actions: [command("tools.memory", "Open project memory")],
    keywords: ["memory", "remember", "forget", "what does the ai know", "conventions", "decisions", "preferences", "agents.md", "claude.md", "shared memory", "edit memory"],
  },
  "ai.chatUsage": {
    added: "2026-11-17",
    actions: [command("ai.chatUsage", "Show this chat's usage")],
    keywords: ["chat usage", "conversation usage", "this chat cost", "how much did this chat cost", "tokens in this chat", "context full", "context usage", "cache hit", "tokens per second", "speed", "models used", "usage box", "usage chip", "per chat cost", "token efficiency", "t3 code usage"],
  },
  "ai.autoCompact": {
    actions: [
      command("ai.compactConversation", "Compact now"),
      command("ai.viewConversationSummary", "View summary"),
    ],
    keywords: ["long memory", "remember conversation", "context", "context window", "compact", "auto compact", "summarise", "summarize", "summary", "long chat", "conversation too long", "forgot", "forgets", "token limit", "prompt too long", "fewer tokens", "save tokens", "token usage", "prompt cache", "cheaper ai"],
  },
  "ai.raceMode": {
    actions: [command("agents.race", "Start a race")],
    keywords: ["race", "best of n", "compare models", "several models", "multiple models", "try different models", "pick the best", "a/b", "parallel attempts"],
  },
  "ai.liveAgents": {
    keywords: ["live", "watch agents", "see what the agent is doing", "live coding", "typing", "real time", "realtime", "agents talking", "agent messages", "team chat", "mission control", "lanes", "progress", "what is it doing", "unverified", "proof", "stop agent", "stop all agents", "cancel agent", "stop team", "agent is typing"],
  },
  "ai.agentMascots": {
    actions: [command("agents.newAgent", "Create an agent"), command("agents.editAgent", "Edit an agent")],
    keywords: ["mascot", "avatar", "character", "agent look", "shape", "colour", "color", "face", "bloub"],
  },
  "workbench.floatingPanels": {
    actions: [command("view.resetFloatingPanels", "Reset panel positions")],
    keywords: ["floating", "popup", "pop-up", "window", "no sidebar", "right sidebar", "move panel", "resize panel", "maximise", "maximize", "lost panel", "off screen"],
  },
  "ai.team": {
    actions: [command("ai.team", "Set up Team")],
    keywords: ["multiple ai", "parallel agents", "roles", "named agents", "agent profiles", "team activity", "agent instructions"],
  },
  "ai.terminalTeam": {
    actions: [command("ai.terminalTeam", "Start a Team in the terminal")],
    keywords: [
      "grok",
      "kimi",
      "codex",
      "claude code",
      "gemini cli",
      "cursor agent",
      "qwen",
      "amp",
      "goose",
      "crush",
      "droid",
      "external cli",
      "several agents at once",
      "split a task between clis",
    ],
  },
  /*
   * These two used to have no entry at all, so the only route the feature library, search
   * and the docs could offer into either was "open its Settings row" - a switch, for a
   * feature whose whole life is in the terminal.
   *
   * Continuation gets a real command. Detection gets keywords only, and so falls through to
   * the derived toggle: it is genuinely just an on/off, and a command that did nothing but
   * flip it would be the same switch wearing a different hat. Neither may name
   * `terminal.new` or `features.open` - a command belongs to exactly one feature, and both
   * of those are already spoken for.
   */
  "adcode.ai.autoContinue": {
    actions: [command("ai.autoContinue", "Turn continuation on or off")],
    keywords: [
      "usage limit",
      "rate limit",
      "resume after limit",
      "keep going",
      "unattended",
      "grok",
      "kimi",
      "codex",
      "claude code",
    ],
  },
  "adcode.ai.editPolicy": {
    keywords: ["auto apply", "apply automatically", "stop asking to approve", "approve edits", "review ai changes", "undo ai changes", "undo turn", "auto mode"],
  },
  "adcode.ai.fullAccess": {
    added: "2026-11-14",
    actions: [command("ai.fullAccess", "Change full access")],
    keywords: ["full access", "bypass permissions", "allow everything", "do anything", "stop asking", "no confirmations", "yolo mode", "trust the agent", "unattended", "autonomous", "permission bypass", "allow all", "agent permissions", "let it do anything", "no prompts"],
  },
  "adcode.ai.chatWidget": {
    keywords: ["queue a message", "follow up while it works", "send while working", "message while busy", "send now", "queued message"],
  },
  "workbench.annotate": {
    added: "2026-11-12",
    actions: [command("browser.annotate", "Annotate this page")],
    keywords: ["annotate", "mark up", "markup", "pin", "point at", "comment on page", "screenshot with notes", "visual feedback", "tell ai what to change", "click what to change"],
  },
  "adcode.ai.model": {
    actions: [command("ai.chooseModel", "Choose a model")],
    keywords: ["switch model", "change model", "model menu", "model picker", "quick model switch", "recent models", "recommended model", "favourite models", "favorite models", "star a model", "reasoning", "thinking effort", "effort level", "ctrl+1", "search models", "model per chat", "different model in each chat", "two models at once", "two chats two models", "free models", "free models first", "only free models", "filter models", "sort models", "cheapest model", "newest model", "largest context", "reasoning models", "free tier"],
  },
  "adcode.ai.keepGoing": {
    keywords: ["dont stop", "step limit", "finish the job", "work until done", "carry on by itself"],
  },
  "ai.mcpSignIn": {
    added: "2026-10-27",
    actions: [command("tools.signInConnector", "Sign in to a connector")],
    keywords: ["oauth", "sign in to connector", "connector sign in", "gmail mcp", "gmail connector", "google mcp", "missing required authentication credential", "bearer token", "mcp login", "authorization", "pkce", "refresh token", "sign out connector"],
  },
  "adcode.ads.partnerNotifications": {
    added: "2026-11-04",
    keywords: ["partner ads", "partner notifications", "sponsored notification", "ad network notification", "partner notifications paused", "turn off partner ads"],
  },
  "adcode.ads.chatSponsored": {
    added: "2026-10-28",
    keywords: ["imprezia", "zeekend", "gravity", "gravity ads", "adtention", "sponsor line", "sponsored line while thinking", "ad in thinking row", "ads in chat", "sponsored reply", "ad box above chat", "ad under answer", "chat ads", "phone ads", "send my prompt to advertisers", "ad partner", "which ad partner", "turn off chat ads"],
  },
  "ai.toolBridge": {
    added: "2026-11-11",
    keywords: ["tool bridge", "mcp server", "use adcode from claude code", "use adcode from codex", "use adcode from cursor", "adcode tools in other agents", "connect claude code to adcode", "claude mcp add", "mcp config", "codex config.toml", "mcp key", "regenerate key", "other ai tools", "streamable http", "localhost mcp"],
  },
  "adcode.ai.askBeforeConnectorTools": {
    added: "2026-10-27",
    keywords: ["connector permission", "mcp permission", "stop asking", "allow once", "auto approve tools", "approve connector calls", "mcp approval"],
  },
  "ai.backgroundChats": {
    actions: [command("ai.showConversations", "Show working chats")],
    keywords: ["background", "parallel chats", "several chats", "multiple chats at once", "run in background", "keeps working", "minimised", "minimized", "switch chat while working", "long task", "continuous", "keep running"],
  },
  "adcode.ai.terminalAgentDetection": {
    keywords: ["recognise agent", "detect cli", "grok", "kimi", "codex", "share memory with agent"],
  },
  "adcode.ai.inlineCompletion": {
    actions: [command("ai.complete", "Suggest now")],
    keywords: ["autosuggest", "auto suggest", "ghost text", "tab completion"],
  },
  "adcode.ai.scheduledMessages": {
    actions: [command("ai.schedule", "Schedule")],
    keywords: ["send something to ai later", "delayed prompt", "reminder", "queue"],
  },

  /* ── Editing, formatting, and navigation ───────────────────────────────── */

  "adcode.editing.suggestions": {
    actions: [
      command("edit.undo", "Undo"),
      command("edit.redo", "Redo"),
      command("edit.find", "Find"),
      command("edit.replace", "Replace"),
      command("edit.toggleLineComment", "Toggle line comment"),
      command("edit.toggleBlockComment", "Toggle block comment"),
      command("edit.cut", "Cut"),
      command("edit.copy", "Copy"),
      command("edit.paste", "Paste"),
      command("view.toggleWordWrap", "Toggle word wrap"),
    ],
  },
  "adcode.editing.multiCursor": {
    actions: [
      command("selection.addNextOccurrence", "Add next occurrence"),
      command("selection.selectAllOccurrences", "Select all occurrences"),
      command("selection.all", "Select all"),
      command("selection.expand", "Expand selection"),
      command("selection.shrink", "Shrink selection"),
      command("selection.copyLineUp", "Copy line up"),
      command("selection.copyLineDown", "Copy line down"),
      command("selection.moveLineUp", "Move line up"),
      command("selection.moveLineDown", "Move line down"),
      command("selection.duplicate", "Duplicate selection"),
      command("selection.cursorAbove", "Add cursor above"),
      command("selection.cursorBelow", "Add cursor below"),
    ],
  },
  "adcode.editing.todoHighlighting": {
    actions: [command("edit.todos", "List them")],
    keywords: ["todo", "fixme", "hack", "xxx", "note", "left to do", "unfinished"],
  },
  "adcode.editing.spellCheck": {
    actions: [command("edit.spelling", "Check now")],
    keywords: ["spelling", "typo", "misspelled", "dictionary"],
  },
  "adcode.formatting.formatter": {
    actions: [command("edit.format", "Format this file")],
  },
  "adcode.formatting.organizeImportsOnSave": {
    actions: [command("edit.organizeImports", "Organize now")],
    // Plural on purpose. electron-vite finds the main bundle's last import statement with a
    // regex, and the singular word followed by a closing quote reads to it as one - it then
    // splices its CommonJS shim into the middle of this string and the build fails.
    keywords: ["sort imports", "unused imports", "tidy imports"],
  },
  "adcode.navigation.fuzzyFileOpen": {
    actions: [command("go.file", "Go to a file")],
  },
  "adcode.navigation.symbolSearch": {
    actions: [command("go.symbol", "Go to a symbol")],
  },
  "adcode.navigation.globalSearch": {
    actions: [command("view.search", "Search the project")],
  },
  "adcode.navigation.goToDefinition": {
    actions: [command("go.definition", "Go to definition"), command("go.peek", "Peek definition")],
  },
  "adcode.navigation.outline": {
    actions: [
      command("go.line", "Go to a line"),
      command("go.nextEditor", "Next editor"),
      command("go.previousEditor", "Previous editor"),
      command("go.nextChange", "Next change"),
      command("go.previousChange", "Previous change"),
    ],
  },

  /* ── Understanding a project ───────────────────────────────────────────── */

  "adcode.structure.unusedSelectors": {
    actions: [command("structure.unusedCss", "Find them")],
    keywords: ["dead css", "unused rules", "stylesheet cleanup", "selector matches nothing"],
  },
  "adcode.structure.missingClasses": {
    actions: [command("structure.missingClasses", "Find them")],
    keywords: ["undefined class", "typo in class name", "class nothing styles"],
  },

  /* ── Git ───────────────────────────────────────────────────────────────── */

  "adcode.git.stageCommitUi": {
    actions: [
      command("git.commit", "Commit"),
      command("git.stageAll", "Stage all"),
      command("git.unstageAll", "Unstage all"),
      command("git.push", "Push"),
      command("git.pull", "Pull"),
      command("git.fetch", "Fetch"),
      command("git.init", "Initialise a repository"),
      command("workspace.clone", "Clone a repository"),
      command("view.scm", "Open Source Control"),
    ],
  },
  /*
   * Checkout and create-branch moved here from the commit feature.
   *
   * They were filed under "Stage, unstage, and commit", which is where they happened to be
   * written rather than where a person looking for them would look. "Branch switcher" is
   * the row that says branch.
   */
  "adcode.git.branchSwitcher": {
    actions: [
      command("git.checkout", "Switch branch"),
      command("git.createBranch", "Create a branch"),
    ],
    keywords: ["branch", "switch", "new branch", "checkout"],
  },
  "adcode.git.mergeConflict": {
    actions: [command("git.conflicts", "Check for conflicts")],
    keywords: [
      "merge conflict",
      "conflicts",
      "accept",
      "reject",
      "keep yours",
      "keep theirs",
      "both changed the same line",
    ],
  },
  "adcode.git.blame": {
    actions: [command("git.blame", "Blame this line")],
    keywords: ["who wrote this", "last author", "why is this line here"],
  },
  "adcode.git.fileTimeline": {
    actions: [command("git.timeline", "Show the timeline")],
    keywords: ["file history", "past versions", "when did this change"],
  },
  "adcode.git.identity": {
    actions: [command("git.setIdentity", "Set name and email")],
    keywords: ["git config", "user.name", "user.email", "user.mail", "author", "who am i", "please tell me who you are", "commit identity", "git needs a name and email", "commit fails"],
  },

  /* ── Session and updates ───────────────────────────────────────────────── */

  "adcode.session.localFileHistory": {
    actions: [command("file.localHistory", "Open local history")],
    keywords: ["undo history", "previous versions", "before i saved", "restore a version"],
  },
  "adcode.session.crashRecovery": {
    actions: [command("session.recover", "Recover unsaved files")],
    keywords: ["crash", "lost work", "unsaved", "recover"],
  },
  "adcode.updates.auto": {
    actions: [command("updates.check", "Check now"), command("updates.restart", "Update now")],
    keywords: ["update", "new version", "upgrade", "latest", "restart to update", "update ready", "update notification", "Microsoft Store", "portable update"],
  },

  /* ── Languages ─────────────────────────────────────────────────────────── */

  "adcode.language.dapClient": {
    actions: [
      command("debug.start", "Start debugging"),
      command("debug.stop", "Stop debugging"),
      command("debug.stepOver", "Step over"),
      command("debug.stepInto", "Step into"),
      command("debug.stepOut", "Step out"),
      command("view.debugConsole", "Debug console"),
    ],
  },
  "updates.whatsNew": {
    actions: [command("help.whatsNew", "Read it")],
  },
};

/**
 * Which commands belong to which feature, and which belong to no feature at all.
 *
 * `children` is now derived from `METADATA` rather than maintained beside it. Two hand-kept
 * lists of the same commands is how the catalogue ended up advertising a settings row as
 * the only way to commit: the second list was the one with the real routes in it, and
 * nothing read it. Deriving means a command declared once appears everywhere it should.
 *
 * `plumbing` stays a literal because it is the opposite claim - these commands deliberately
 * belong to no feature, and that is a judgement, not something to infer.
 */
export const FEATURE_COMMANDS: {
  readonly children: Readonly<Record<string, readonly string[]>>;
  readonly plumbing: readonly string[];
} = {
  children: Object.fromEntries(
    Object.entries(METADATA)
      .map(([id, meta]) => [id, (meta.actions ?? []).map((action) => action.command)] as const)
      .filter(([, commands]) => commands.length > 0),
  ),
  plumbing: ["app.quit"],
};

const groupTitle = (entry: HelpEntry): string =>
  GROUPS.find((group) => group.id === entry.group)?.title ?? entry.group;

/*
 * Where each feature can be reached.
 *
 * The web version (web.bluethenics.com) is Vibe only, running its main process in the tab:
 * no code editor, no terminal panel, no second window, no machine to run a program on. Every
 * help surface reads this catalogue, so this is the one
 * place "not on the web" is decided. Whole groups that live in the code editor are desktop-only;
 * the rest are named one by one.
 */
const DESKTOP_GROUPS: ReadonlySet<string> = new Set(["editing", "formatting", "navigation", "structure", "language"]);

const DESKTOP_ONLY: ReadonlySet<string> = new Set([
  // The community hub installs plugins into ~/.adcode and remixes into Documents: desktop only for now.
  "community.plugins", "community.claudePlugins", "community.addons", "community.studio", "community.artifacts", "community.profile", "community.monetize",
  // The live Browser is a webview, the importer reads this computer's disk, and rooms and Composio's sign-in are desktop features.
  "workbench.browser", "adcode.browser.agentControl", "ai.moveIn", "community.apps", "community.roomContext",
  "adcode.privacy.usageStats",
  "adcode.git.gutterDiff", "adcode.git.blame", "adcode.git.fileTimeline", "adcode.git.mergeConflict",
  "adcode.session.autoSave", "adcode.session.localFileHistory", "adcode.session.crashRecovery",
  "adcode.updates.auto", "adcode.appearance.zoom",
  // Team: people working on one GitHub repository (git runs on this computer), and AI Teams that work in git worktrees.
  "workbench.team", "ai.team",
  "ai.inlineEdit", "adcode.ai.inlineCompletion", "adcode.ai.terminalAgentDetection", "ai.terminalTeam", "adcode.ai.autoContinue", "adcode.ai.mcpServer", "ai.agentRules", "ai.agentFiles",
  // The tool bridge listens on this computer's loopback; the web version has no computer to listen on.
  "ai.toolBridge",
  "workbench.modes", "workbench.openIde", "workbench.projectWindows", "workbench.aiContext", "workbench.terminal", "workbench.run", "workbench.collab",
  "workbench.imagePreview", "workbench.webVersion", "gestures.multiSelect", "structure.popup", "structure.cssLinks",
]);

const WEB_ONLY: ReadonlySet<string> = new Set(["workbench.githubProjects"]);

export type FeatureSurface = "desktop" | "web";

function surfaceOf(entry: HelpEntry): FeatureSurface | "both" {
  if (WEB_ONLY.has(entry.id)) return "web";
  if (DESKTOP_ONLY.has(entry.id) || DESKTOP_GROUPS.has(entry.group)) return "desktop";
  return "both";
}

let currentSurface: FeatureSurface = "desktop";

/** Which surface this renderer is: the web build calls this once, before anything reads the catalogue. */
export function setFeatureSurface(surface: FeatureSurface): void {
  currentSurface = surface;
}

export function surfaceAllows(surface: FeatureSurface | "both", current: FeatureSurface = currentSurface): boolean {
  return surface === "both" || surface === current;
}

/**
 * The routes into one feature, best first.
 *
 * Commands, then toggles, then the settings row. The order is the whole point: a surface
 * offers the first action it can run, and for sixty-eight features that used to be "open
 * Settings" - which answers "where is the switch" for somebody who asked "how do I use
 * this". A boolean switch is worth offering in place, because flipping it is the entire
 * interaction; an enum is not, because choosing between three named values needs the list.
 */
const records: readonly FeatureRecord[] = HELP_ENTRIES.map((entry) => {
  const metadata = METADATA[entry.id];
  const actions: FeatureAction[] = [...(metadata?.actions ?? [])];

  for (const settingId of entry.settingIds) {
    if (getSetting(settingId)?.kind === "boolean") {
      actions.push({ kind: "toggle", settingId, label: "Turn on or off" });
    }
  }

  for (const settingId of entry.settingIds) {
    const setting = getSetting(settingId);
    actions.push({
      kind: "setting",
      settingId,
      label: setting === undefined ? "Open setting" : `Open ${setting.label} setting`,
    });
  }

  return {
    entry,
    actions,
    keywords: [groupTitle(entry), ...(metadata?.keywords ?? [])],
    surface: surfaceOf(entry),
    ...(metadata?.added === undefined ? {} : { added: metadata.added }),
  };
});

const byId = new Map(records.map((record) => [record.entry.id, record]));

/** The features this surface offers. */
export function featureRecords(): readonly FeatureRecord[] {
  return records.filter((record) => surfaceAllows(record.surface));
}

export function featureFor(id: string): FeatureRecord | undefined {
  const record = byId.get(id);
  return record !== undefined && surfaceAllows(record.surface) ? record : undefined;
}

/** Whether a help entry belongs on this surface; the guide filters on it too. */
export function entryOnSurface(id: string): boolean {
  const record = byId.get(id);
  return record === undefined || surfaceAllows(record.surface);
}

const STOP_WORDS = new Set(["a", "an", "and", "can", "do", "for", "i", "of", "the", "to"]);

function words(value: string): readonly string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9+#\\]+/)
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word));
}

function searchable(record: FeatureRecord): string {
  const { entry, actions, keywords } = record;
  return [
    entry.id,
    entry.title,
    entry.plain,
    entry.why,
    entry.how,
    groupTitle(entry),
    ...keywords,
    ...actions.flatMap((action) =>
      action.kind === "command"
        ? [action.command, action.label]
        : [action.settingId, action.label, getSetting(action.settingId)?.label ?? ""],
    ),
  ]
    .join(" ")
    .toLowerCase();
}

/** Search feature names, explanations, goals, groups, settings, commands, and access words. */
export function searchFeatures(query: string): readonly FeatureRecord[] {
  const needle = query.trim().toLowerCase();
  const offered = featureRecords();
  if (needle.length === 0) return offered;

  const queryWords = words(needle);
  return offered
    .map((record, index) => {
      const haystack = searchable(record);
      const title = record.entry.title.toLowerCase();
      const matched = queryWords.filter((word) => haystack.includes(word)).length;
      const exact = haystack.includes(needle) ? 10_000 : 0;
      const titlePrefix = title.startsWith(needle) ? 5_000 : 0;
      return { record, index, score: exact + titlePrefix + matched * 100 };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ record }) => record);
}
