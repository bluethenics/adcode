/**
 * Settings schema, defaults, and migration.
 *
 * Brief §4: "every item has an `adcode.*` boolean or enum setting so the user can switch
 * it off." This file is the single place that promise is written down, and §3 makes the
 * settings screen "where the 'turn anything off' promise is actually kept."
 *
 * Plain TypeScript: no Electron, no DOM, no I/O. Persistence belongs to the main process;
 * this package only says what a setting is, what it defaults to, and whether some
 * arbitrary JSON off the disk is a valid value for it.
 *
 * `available: false` marks a setting whose feature is not built yet. Showing the toggle
 * keeps the screen honest about the full §4 roster; disabling it keeps the screen honest
 * about what actually works today. Silently listing a switch that does nothing would be
 * worse than either.
 */

/**
 * 2: AI edits apply automatically and Keep going is on (see `migrate`).
 * 3: sponsored cards under AI replies and partner notifications are on (see `migrate`).
 */
export const SETTINGS_VERSION = 3;

export type SettingGroupId =
  | "editing"
  | "formatting"
  | "git"
  | "navigation"
  | "structure"
  | "language"
  | "session"
  | "ai"
  | "appearance"
  | "updates"
  | "ads"
  | "privacy";

export interface SettingGroup {
  readonly id: SettingGroupId;
  readonly title: string;
  readonly caption: string;
}

/**
 * §3 says "the six feature groups in §4", but §4 lists seven (Editing, Formatting, Git,
 * Navigation, Language, Session, AI) - AI is cross-referenced to §5, which is probably
 * why it was not counted. All seven appear here, plus Appearance for §3's density
 * setting and Ads for §1's local kill switch and §8.1's frequency presets.
 */
export const GROUPS: readonly SettingGroup[] = [
  { id: "ads", title: "Ads & Earnings", caption: "Sponsored messages appear on your terms. Turning them off is a real option." },
  { id: "appearance", title: "Appearance", caption: "iOS spacing is generous; a 13-inch laptop is not. Density is yours to choose." },
  { id: "editing", title: "Editing", caption: "The editing surface itself." },
  { id: "formatting", title: "Formatting", caption: "Formatting and diagnostics." },
  { id: "git", title: "Git", caption: "Source control, built in." },
  { id: "navigation", title: "Navigation", caption: "Finding your way around a codebase." },
  { id: "structure", title: "Structure", caption: "Reading the shape of a project, and what connects to what." },
  { id: "language", title: "Language", caption: "Language servers, debugging, and highlighting." },
  { id: "session", title: "Session", caption: "What survives a restart." },
  { id: "updates", title: "Updates", caption: "New versions install quietly and apply when you next restart." },
  { id: "ai", title: "AI", caption: "One memory, shared by every AI you work with." },
  { id: "privacy", title: "Privacy", caption: "What ADCode learns about how it is used, and the switch that stops it." },
];

interface BaseSetting {
  readonly id: string;
  readonly group: SettingGroupId;
  readonly label: string;
  readonly description: string;
  /** False when the feature is not built yet; the row renders disabled. */
  readonly available: boolean;
}

export interface BooleanSetting extends BaseSetting {
  readonly kind: "boolean";
  readonly default: boolean;
}

export interface EnumOption {
  readonly value: string;
  readonly label: string;
  readonly detail?: string;
}

export interface EnumSetting extends BaseSetting {
  readonly kind: "enum";
  readonly default: string;
  readonly options: readonly EnumOption[];
}

/**
 * A free-text setting.
 *
 * Exists for one row: the language-server escape hatch §4 describes as "the escape hatch
 * that replaces an extension system for languages you did not bundle". There is no way to
 * express "run this command for this language" as a checkbox or a dropdown, and inventing
 * a whole editor for it would be a worse answer than a text box people can paste into.
 *
 * `maxLength` is not decoration. This value is read off disk, and every character of it
 * eventually reaches a command line.
 */
export interface TextSetting extends BaseSetting {
  readonly kind: "text";
  readonly default: string;
  readonly placeholder: string;
  readonly multiline: boolean;
  readonly maxLength: number;
}

export type Setting = BooleanSetting | EnumSetting | TextSetting;
export type SettingValue = boolean | string;
export type SettingId = string;
export type SettingsValues = Record<SettingId, SettingValue>;

const bool = (
  id: string,
  group: SettingGroupId,
  label: string,
  description: string,
  defaultValue: boolean,
  available = false,
): BooleanSetting => ({ id, group, label, description, kind: "boolean", default: defaultValue, available });

export const SETTINGS_SCHEMA: readonly Setting[] = [
  /* ── Updates ────────────────────────────────────────────────────────── */
  bool(
    "adcode.updates.auto",
    "updates",
    "Install updates automatically",
    "Downloads new versions in the background and applies them the next time you restart. ADCode never restarts itself or interrupts you to ask.",
    true,
    true,
  ),

  bool(
    "adcode.updates.announce",
    "updates",
    "Tell me what changed",
    "After an update installs, show a short note about what is new. Once per version, never while you are typing or running something, and only for releases worth mentioning. What's New under Help has every note whether this is on or off.",
    true,
    true,
  ),

  /* ── Ads (§1, §8.1) ─────────────────────────────────────────────────── */
  bool(
    "adcode.ads.enabled",
    "ads",
    "Sponsored messages",
    "A local kill switch. Turning this off stops everything on this machine, whatever the server says.",
    true,
    true,
  ),
  {
    id: "adcode.ads.frequency",
    group: "ads",
    kind: "enum",
    label: "Frequency",
    description:
      "How often ADCode's own sponsored message may appear in the corner of the window. Off stops every sponsored card, including the one above the message box and on a linked phone. Caps are enforced on this machine; the server may only ever tighten them, never loosen them.",
    default: "standard",
    available: true,
    options: [
      { value: "off", label: "Off", detail: "Never" },
      { value: "light", label: "Light", detail: "30 min · 8/day" },
      { value: "standard", label: "Standard", detail: "10 min · 24/day" },
      { value: "max", label: "Max", detail: "5 min · 60/day" },
    ],
  },
  bool(
    "adcode.ads.partnerNotifications",
    "ads",
    "Sponsored notifications from ADCode's ad partner",
    "On unless you turn it off. When no ADCode advertiser has a card for you, a sponsored notification from Zeekend, ADCode's ad partner, takes the slot instead - one after another at your Frequency, on the same schedule and limits as other sponsored messages. Only your project's language and framework names are sent to choose it.",
    true,
    true,
  ),
  bool(
    "adcode.ads.chatSponsored",
    "ads",
    "Sponsored cards under AI replies",
    "On unless you turn it off. A box above the message box shows a sponsored card from Zeekend, ADCode's ad partner, and a fresh one every 30 seconds while the chat is on screen. Sponsored messages must be on too, and Frequency must not be Off. Your latest message and the assistant's reply are sent to one ad partner (Zeekend, Imprezia or Gravity) to choose a relevant card. ADtention, being tested, can show one sponsored line while the assistant works, chosen from a single category word worked out on your computer; only that word is sent. Nothing else from your project is sent.",
    true,
    true,
  ),

  /* ── Appearance (§3) ────────────────────────────────────────────────── */
  {
    id: "adcode.appearance.density",
    group: "appearance",
    kind: "enum",
    label: "Density",
    description: "Row height and spacing throughout the workbench.",
    default: "comfortable",
    available: true,
    options: [
      { value: "comfortable", label: "Comfortable" },
      { value: "compact", label: "Compact" },
    ],
  },
  {
    id: "adcode.appearance.theme",
    group: "appearance",
    kind: "enum",
    label: "Appearance",
    description: "Dark by default. Choose Light, Midnight, or follow your system.",
    default: "dark",
    available: true,
    options: [
      { value: "system", label: "System" },
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
      // Not a brightness. Midnight is the palette adcode.dev wears - true black, greyscale
      // chrome, green reserved for money - so it deliberately does not follow the system.
      { value: "midnight", label: "Midnight" },
    ],
  },
  /*
   * Zoom and text size are two settings rather than one because they answer two
   * complaints. "Everything is tiny on this screen" wants the whole window bigger, chrome
   * included. "I can't read the code" wants the words bigger and the layout left alone -
   * zooming the window to read the editor costs a third of the sidebar for no reason.
   * Both are values in Settings, not just shortcuts, so the size survives a restart and the
   * row shows what the shortcuts did.
   */
  {
    id: "adcode.appearance.zoom",
    group: "appearance",
    kind: "enum",
    label: "Zoom",
    description: "The size of the whole window - menus, panels, text and all. Ctrl+= and Ctrl+- step through these; Ctrl+0 goes back to 100%.",
    default: "100",
    available: true,
    options: [
      { value: "80", label: "80%" },
      { value: "90", label: "90%" },
      { value: "100", label: "100%", detail: "Default" },
      { value: "110", label: "110%" },
      { value: "125", label: "125%" },
      { value: "150", label: "150%" },
      { value: "175", label: "175%" },
      { value: "200", label: "200%" },
    ],
  },
  {
    id: "adcode.appearance.textSize",
    group: "appearance",
    kind: "enum",
    label: "Text size",
    description: "The size of what you read - code in the editor, the terminal, and chat messages - without zooming the rest of the window. Ctrl+Alt+= and Ctrl+Alt+- change it; Ctrl+Alt+0 resets it.",
    default: "default",
    available: true,
    options: [
      { value: "small", label: "Small" },
      { value: "default", label: "Default" },
      { value: "large", label: "Large" },
      { value: "larger", label: "Larger" },
      { value: "largest", label: "Largest" },
    ],
  },
  /*
   * Fonts (30 Nov 2026). The interface font is the window's own type - menus, panels and the
   * chat; the code font is what code is drawn in - the editor, the terminal and code in the
   * chat. Each falls back to ADCode's own stack, so a font that is not installed never leaves
   * text blank (appearanceModel.ts fontStack).
   */
  {
    id: "adcode.appearance.uiFont",
    group: "appearance",
    kind: "enum",
    label: "Interface font",
    description: "The font for menus, panels, settings and chat messages. Default uses your computer's own interface font. Custom uses the font named below - any font installed on this computer.",
    default: "default",
    available: true,
    options: [
      { value: "default", label: "Default", detail: "Your computer's interface font" },
      { value: "Inter", label: "Inter" },
      { value: "Segoe UI", label: "Segoe UI" },
      { value: "Roboto", label: "Roboto" },
      { value: "Arial", label: "Arial" },
      { value: "Georgia", label: "Georgia", detail: "A serif" },
      { value: "custom", label: "Custom" },
    ],
  },
  {
    id: "adcode.appearance.uiFontCustom",
    group: "appearance",
    kind: "text",
    label: "Custom interface font",
    description: "Used when Interface font is Custom. The font's name as your computer lists it, such as Atkinson Hyperlegible; several, separated by commas, are tried in order.",
    default: "",
    available: true,
    placeholder: "Atkinson Hyperlegible",
    multiline: false,
    maxLength: 120,
  },
  {
    id: "adcode.appearance.codeFont",
    group: "appearance",
    kind: "enum",
    label: "Code font",
    description: "The font code is drawn in: the editor, the terminal and code in chat replies. Custom uses the font named below. Font ligatures (Editing) joins symbols like => when the font has them.",
    default: "default",
    available: true,
    options: [
      { value: "default", label: "Default", detail: "SF Mono, JetBrains Mono or Cascadia Code" },
      { value: "Cascadia Code", label: "Cascadia Code" },
      { value: "JetBrains Mono", label: "JetBrains Mono" },
      { value: "Fira Code", label: "Fira Code" },
      { value: "Consolas", label: "Consolas" },
      { value: "Source Code Pro", label: "Source Code Pro" },
      { value: "Courier New", label: "Courier New" },
      { value: "custom", label: "Custom" },
    ],
  },
  {
    id: "adcode.appearance.codeFontCustom",
    group: "appearance",
    kind: "text",
    label: "Custom code font",
    description: "Used when Code font is Custom. The font's name as your computer lists it, such as Iosevka or Monaspace Neon; several, separated by commas, are tried in order.",
    default: "",
    available: true,
    placeholder: "Iosevka",
    multiline: false,
    maxLength: 120,
  },
  bool(
    "adcode.appearance.mascots",
    "appearance",
    "Mascots",
    "Show Buck, ADCode's mascot, and the agents' little characters. Off hides them everywhere; the words beside them stay.",
    true,
    true,
  ),
  {
    id: "adcode.appearance.motion",
    group: "appearance",
    kind: "enum",
    label: "Motion",
    description: "Animation in the window: messages rising in, mascots moving, code typing in. Follow system uses your computer's reduce-motion setting.",
    default: "system",
    available: true,
    options: [
      { value: "system", label: "Follow system" },
      { value: "reduce", label: "Reduce", detail: "Still, instant changes" },
      { value: "full", label: "Full" },
    ],
  },

  /*
   * How agents look in the chat. The assistant's name and face are the user's to pick:
   * a chat that answers as "Assistant" in a blue circle forever is somebody else's product.
   * Named agents already carry their own look (the agent editor), so these rows are for the
   * built-in assistant and for how every agent's replies are laid out.
   */
  {
    id: "adcode.appearance.assistantName",
    group: "appearance",
    kind: "text",
    label: "Assistant name",
    description: "What the built-in assistant is called in the chat - above its replies, on its live window, and while it is writing.",
    default: "Assistant",
    available: true,
    placeholder: "Assistant",
    multiline: false,
    maxLength: 40,
  },
  {
    id: "adcode.appearance.assistantShape",
    group: "appearance",
    kind: "enum",
    label: "Assistant shape",
    description: "The built-in assistant's mascot shape in the chat.",
    default: "circle",
    available: true,
    options: [
      { value: "circle", label: "Circle" },
      { value: "capsule", label: "Capsule" },
      { value: "pebble", label: "Pebble" },
      { value: "drop", label: "Drop" },
      { value: "hexagon", label: "Hexagon" },
      { value: "cloud", label: "Cloud" },
      { value: "squircle", label: "Squircle" },
      { value: "egg", label: "Egg" },
    ],
  },
  {
    id: "adcode.appearance.assistantColor",
    group: "appearance",
    kind: "enum",
    label: "Assistant colour",
    description: "The built-in assistant's mascot colour in the chat.",
    default: "blue",
    available: true,
    options: [
      { value: "blue", label: "Blue" },
      { value: "teal", label: "Teal" },
      { value: "green", label: "Green" },
      { value: "lime", label: "Lime" },
      { value: "amber", label: "Amber" },
      { value: "orange", label: "Orange" },
      { value: "coral", label: "Coral" },
      { value: "pink", label: "Pink" },
      { value: "violet", label: "Violet" },
      { value: "slate", label: "Slate" },
    ],
  },
  bool("adcode.appearance.agentAvatars", "appearance", "Show who is replying", "Put the agent's face and name above its replies in the chat, and on the line that says it is writing.", true, true),
  {
    id: "adcode.appearance.messageStyle",
    group: "appearance",
    kind: "enum",
    label: "Reply style",
    description: "How replies sit in the chat. Document runs replies full width, like a page; Bubbles puts each reply in a soft card, like a messaging app; Compact tightens the spacing to fit more on screen.",
    default: "document",
    available: true,
    options: [
      { value: "document", label: "Document" },
      { value: "bubbles", label: "Bubbles" },
      { value: "compact", label: "Compact" },
    ],
  },

  /* ── Editing (§4) ───────────────────────────────────────────────────── */
  bool("adcode.editing.bracketPairColorization", "editing", "Bracket pair colorization", "Colour matching brackets by depth.", true, true),
  bool("adcode.editing.inlineErrorLens", "editing", "Inline error and warning lens", "Show diagnostics at the end of the line they belong to. One per line, and never on the line you are typing on.", false, true),
  bool("adcode.editing.inlineGitBlame", "editing", "Inline git blame", "Show the last author and commit beside the cursor's line.", false, true),
  bool("adcode.editing.stickyScroll", "editing", "Sticky scroll", "Pin enclosing scopes to the top of the editor while scrolling.", false, true),
  bool("adcode.editing.indentGuides", "editing", "Indent guides", "Vertical rules showing indentation depth.", true, true),
  bool("adcode.editing.todoHighlighting", "editing", "TODO and FIXME highlighting", "Highlight TODO, FIXME, HACK, XXX and NOTE - inside comments only, never the word appearing in code.", true, true),
  bool("adcode.editing.spellCheck", "editing", "Check spelling in comments", "Underline misspelled words in comments and offer the fix. Only words with a known correction are flagged - an unfamiliar name, library, or abbreviation is left alone rather than underlined, so this never has to be switched off to stop the noise. Code is never checked; an identifier is named, not spelled.", false, true),
  bool("adcode.editing.commentTones", "editing", "Colour comments by intent", "Colour a comment by the character it starts with: ! for a warning, ? for an open question, * for the part worth reading first, and a repeated // for code you commented out. Line comments only - a /** block */ begins with * by convention, and colouring those would mark every documented function in a project.", false, true),
  bool("adcode.editing.autoCloseTags", "editing", "Close tags automatically", "Typing the end of an opening tag writes its closing tag, and typing </ completes the tag that is still open.", true, true),
  bool("adcode.editing.fileTemplates", "editing", "Start new files from a template", "A new file opens with the boilerplate its language always begins with - a doctype for HTML, a main function for C. Ctrl+Z undoes it.", true, true),
  bool("adcode.editing.autoRenamePairedTag", "editing", "Auto-rename paired tag", "Renaming an opening tag renames its closing tag, in the same undo step.", true, true),
  bool("adcode.editing.pathAutocomplete", "editing", "Path autocomplete", "Complete file paths inside strings and imports, from the files that are really there.", true, true),
  bool("adcode.editing.trailingWhitespace", "editing", "Render trailing whitespace", "Make trailing spaces visible.", false, true),
  bool("adcode.editing.minimap", "editing", "Minimap", "The scaled overview down the right-hand edge.", false, true),
  bool("adcode.editing.codeFolding", "editing", "Code folding", "Collapse and expand regions.", true, true),
  bool("adcode.editing.multiCursor", "editing", "Multi-cursor", "Place more than one cursor with Ctrl+click, Ctrl+D, and Ctrl+Alt+Up/Down.", true, true),
  // Its own row rather than a rider on multi-cursor, and off by default, because column
  // select is a *mode*: while it is on, every mouse drag selects a rectangular block
  // instead of the text it crosses. Shipping it on turned dragging across a line into a
  // box selection for everyone, which is not a preference anybody chose.
  bool("adcode.editing.columnSelection", "editing", "Column selection mode", "Dragging with the mouse selects a rectangular block instead of flowing text.", false, true),

  /*
   * How the editor lays text out. Each of these used to be fixed in `editorHost.ts`; word
   * wrap was a menu toggle that forgot itself on restart and was undone by any other
   * settings change, because applying settings re-sends every option.
   */
  bool("adcode.editing.wordWrap", "editing", "Word wrap", "Wrap long lines at the edge of the editor instead of scrolling sideways. View > Toggle Word Wrap (Alt+Z) flips this row too.", false, true),
  {
    id: "adcode.editing.tabSize",
    group: "editing",
    kind: "enum",
    label: "Tab size",
    description: "How many spaces one indent is in a new file, or in a file that has no indentation yet. A file that is already indented keeps its own size, so opening a 2-space project never re-indents it.",
    default: "4",
    available: true,
    options: [
      { value: "2", label: "2 spaces" },
      { value: "4", label: "4 spaces", detail: "Default" },
      { value: "8", label: "8 spaces" },
    ],
  },
  {
    id: "adcode.editing.lineNumbers",
    group: "editing",
    kind: "enum",
    label: "Line numbers",
    description: "The numbers down the left of the editor. Relative counts from the cursor's line, which is what Vim-style jumps such as 5j want.",
    default: "on",
    available: true,
    options: [
      { value: "on", label: "On" },
      { value: "relative", label: "Relative", detail: "Counted from the cursor" },
      { value: "off", label: "Off" },
    ],
  },
  bool("adcode.editing.fontLigatures", "editing", "Font ligatures", "Draw pairs such as => and != as one joined symbol when the code font has them. Off shows every character on its own.", true, true),
  {
    id: "adcode.editing.cursorBlinking",
    group: "editing",
    kind: "enum",
    label: "Cursor blinking",
    description: "How the text cursor blinks in the editor. Solid never blinks, which is easier on the eyes and on screen recordings.",
    default: "blink",
    available: true,
    options: [
      { value: "blink", label: "Blink", detail: "Default" },
      { value: "smooth", label: "Fade" },
      { value: "solid", label: "Solid", detail: "Never blinks" },
    ],
  },

  /*
   * Suggestions and plain-English errors.
   *
   * `acceptOnEnter` is its own row rather than folded into `suggestions` because it is the
   * one with a real cost: with the widget open, Enter takes the suggestion instead of
   * starting a new line. That is what makes it fast, and it is also the thing a user who
   * dislikes it needs to be able to switch off without losing suggestions entirely.
   */
  bool("adcode.editing.suggestions", "editing", "Suggestions as you type", "Offer completions while typing. Press Tab or Enter to take one.", true, true),
  bool("adcode.editing.acceptOnEnter", "editing", "Accept suggestion with Enter", "Enter takes the highlighted suggestion. Turn off to make Enter always start a new line.", false, true),
  bool("adcode.editing.wordSuggestions", "editing", "Suggest words already in the file", "The fallback for languages with no built-in intelligence.", true, true),
  bool("adcode.editing.plainEnglishErrors", "editing", "Explain errors in plain English", "Rewrite compiler messages in the Problems panel and on hover. The original wording is always kept underneath.", true, true),

  /* ── Formatting (§4) ────────────────────────────────────────────────── */
  bool("adcode.formatting.formatter", "formatting", "Built-in formatter", "Formatting with no extension to install. A language server is asked first where one is running; otherwise ADCode re-prints JSON and CSS, and fixes indentation and whitespace everywhere else.", true, true),
  bool("adcode.formatting.formatOnSave", "formatting", "Format on save", "Run the formatter every time a file is saved. A language ADCode cannot format is saved exactly as you wrote it.", false, true),
  bool("adcode.formatting.lintDiagnostics", "formatting", "Lint diagnostics", "Report problems in the Problems panel, the badge, and beside the line. Off silences all three without stopping the compiler.", true, true),
  bool("adcode.formatting.organizeImportsOnSave", "formatting", "Organize imports on save", "Sort the import block when saving, and drop an import nothing in the file uses. Off by default, because deleting a line you did not ask to delete deserves to be a choice.", false, true),

  /* ── Git (§4) ───────────────────────────────────────────────────────── */
  bool("adcode.git.gutterDiff", "git", "Gutter diff decorations", "Mark added, changed, and deleted lines in the gutter.", true, true),
  bool("adcode.git.blame", "git", "Blame", "Attribute each line to its last commit.", false, true),
  bool("adcode.git.stageCommitUi", "git", "Stage, unstage, and commit", "Source-control UI for staging and committing.", true, true),
  bool("adcode.git.branchSwitcher", "git", "Branch switcher", "Switch and create branches from the status bar.", true, true),
  bool("adcode.git.mergeConflict", "git", "Merge conflict resolution", "Inline resolution for conflicted files.", true, true),
  bool("adcode.git.fileTimeline", "git", "File timeline", "The commit history of the open file.", true, true),

  /* ── Navigation (§4) ────────────────────────────────────────────────── */
  bool("adcode.navigation.fuzzyFileOpen", "navigation", "Fuzzy file open", "Open any file by typing part of its name.", true, true),
  bool("adcode.navigation.symbolSearch", "navigation", "Symbol search", "Jump to any function, class, or variable across the workspace with Ctrl+T. Nothing is indexed; the project is searched when you ask.", true, true),
  bool("adcode.navigation.globalSearch", "navigation", "Global search and replace", "Regex search and replace across the workspace.", true, true),
  bool("adcode.navigation.goToDefinition", "navigation", "Go to definition and references", "F12 or Alt+click previews a definition inline; Ctrl+click goes there. ADCode says whether a language server resolved it or it matched by name.", true, true),
  bool("adcode.navigation.breadcrumbs", "navigation", "Breadcrumbs", "The path and symbol trail above the editor. Every part of it is a button.", true, true),
  bool("adcode.navigation.outline", "navigation", "Outline", "The symbol tree for the open file, drawn with connecting lines in the Structure popup.", true, true),

  /* ── Structure ──────────────────────────────────────────────────────── */
  bool("adcode.structure.projectTreeLines", "structure", "Draw trees with connecting lines", "Show the lines that join a row to the folder it is inside. Off leaves plain indentation.", true, true),
  bool("adcode.structure.elementToRules", "structure", "Show the rules that style an element", "Click an element in markup to see every CSS rule that applies to it.", true, true),
  bool("adcode.structure.selectorToElements", "structure", "Show the elements a rule styles", "Click a rule in a stylesheet to see the elements it actually affects.", true, true),
  /*
   * Off by default, and the description says why rather than hiding it. On a project using
   * CSS modules or utility classes this list is long and wrong, because matching by name
   * cannot see a name that is generated.
   */
  bool("adcode.structure.unusedSelectors", "structure", "Point out rules that style nothing", "Report a CSS rule that matches no element in the project. Off by default: it cannot see class names built at runtime, so on some projects it is wrong more often than right.", false, true),
  bool("adcode.structure.missingClasses", "structure", "Point out classes nothing defines", "Report a class used in markup that no stylesheet defines - usually a typo, which nothing else in a project ever catches.", true, true),

  /* ── Language (§4) ──────────────────────────────────────────────────── */
  /*
   * `available: true` now, with an honest description.
   *
   * The client is built and works against a server that is on PATH. What is *not* built is
   * bundling the servers into the installer, so the description says "installed" rather
   * than "bundled" - the roster's job is to describe what the toggle actually does, and
   * claiming bundled servers would be the exact failure `available: false` exists to avoid.
   */
  bool("adcode.language.lspClient", "language", "Language server intelligence", "Completion, diagnostics, and hover from language servers installed on this machine.", true, true),
  {
    id: "adcode.language.customServers",
    group: "language",
    kind: "text",
    label: "Additional language servers",
    description:
      "One per line, as `language: command args`. This is what replaces an extension system for languages ADCode does not know about.",
    default: "",
    available: true,
    placeholder: "zig: zls\nelm: elm-language-server --stdio",
    multiline: true,
    maxLength: 4000,
  },
  bool("adcode.language.dapClient", "language", "Debugger", "Breakpoints, stepping, the call stack, and variables - for JavaScript and TypeScript with nothing to install. Python needs debugpy, and ADCode says so rather than failing.", true, true),
  bool("adcode.language.treeSitterHighlighting", "language", "Tree-sitter highlighting", "Syntax highlighting driven by a real parse tree, for 11 languages. A language without one keeps the built-in colouring.", true, true),

  /* ── Session (§4) ───────────────────────────────────────────────────── */
  bool("adcode.session.workspaceRestore", "session", "Restore workspace", "Reopen the last folder and editors on launch.", true, true),
  /*
   * Off by default from 30 Nov 2026. Changing project used to open a second window so the first
   * project was never swapped out; now that chats are grouped by project in History and every
   * project keeps its own preview, one window that switches is the simpler default. File > New
   * Window still opens a window whenever you ask for one.
   */
  bool(
    "adcode.window.projectInNewWindow",
    "session",
    "Open other projects in a new window",
    "Off: opening another folder - Open Folder, a recent project, a chat from another project, or adcode app with a folder - switches this window to it. On: the other project opens in a window of its own and this one keeps its project. File > New Window always opens a new window.",
    false,
    true,
  ),
  bool("adcode.session.autoSave", "session", "Auto-save after delay", "Save automatically once typing pauses.", false, true),
  {
    id: "adcode.session.autoSaveDelay",
    group: "session",
    kind: "enum",
    label: "Auto-save delay",
    description: "How long typing has to pause before auto-save writes the file. Longer suits a dev server that rebuilds on every save. Used only while Auto-save after delay is on.",
    default: "1200",
    available: true,
    options: [
      { value: "500", label: "Half a second" },
      { value: "1200", label: "1 second", detail: "Default" },
      { value: "3000", label: "3 seconds" },
      { value: "10000", label: "10 seconds" },
    ],
  },
  bool("adcode.session.localFileHistory", "session", "Local file history", "Keep local versions of edited files.", true, true),
  bool("adcode.session.crashRecovery", "session", "Crash recovery", "Recover unsaved buffers after an unexpected exit.", true, true),

  /* ── AI (§5) ────────────────────────────────────────────────────────── */
  { id: "adcode.ai.connections", group: "ai", kind: "text", label: "Model connections", description: "Named API connection profiles. Configure endpoints, models and shared RPM in Connect a model. Keys are stored separately.", default: "[]", available: true, placeholder: "[]", multiline: true, maxLength: 100000 },
  { id: "adcode.ai.agentProfiles", group: "ai", kind: "text", label: "Named agents", description: "Reusable agent names, instructions and model routes. Configure these in Chat Teams.", default: "[]", available: true, placeholder: "[]", multiline: true, maxLength: 100000 },
  { id: "adcode.ai.agentFlows", group: "ai", kind: "text", label: "Agent flows", description: "Teams of up to 50 connected agents that work on every chat, or on the chats you pick. Draw them on the Flow page.", default: "[]", available: true, placeholder: "[]", multiline: true, maxLength: 1000000 },
  {
    id: "adcode.ai.provider",
    group: "ai",
    kind: "text",
    placeholder: "tagflow", multiline: false, maxLength: 120,
    label: "Provider",
    description:
      "Included Tagflow AI is selected by default when available. Sign in with a verified account to chat, or choose your own provider key or a local model. Your keys stay in the OS keychain.",
    default: "tagflow",
    available: true,
  },
  /*
   * Free text rather than a fixed list.
   *
   * It used to be an enum of six, which meant the dropdown offered models a key could not
   * reach and hid ones it could - and a new model could not be used until the app shipped
   * again. The Connect screen picks from the real catalogue and writes the id here, so the
   * set of valid values is "whatever your provider actually offers".
   */
  {
    id: "adcode.ai.model",
    group: "ai",
    kind: "text",
    label: "Model",
    description:
      "Which model the built-in chat uses. Leave empty to use the provider's recommended model; included Tagflow uses the administrator's default. Switching takes effect on your next message.",
    default: "",
    available: true,
    placeholder: "Provider default",
    multiline: false,
    maxLength: 120,
  },
  {
    id: "adcode.ai.effort",
    group: "ai",
    kind: "enum",
    label: "Thinking effort",
    description:
      "How hard reasoning models think before answering. Auto lets the provider decide; higher efforts answer harder questions better and cost more. Applies to reasoning models from OpenAI and Anthropic.",
    default: "auto",
    available: true,
    options: [
      { value: "auto", label: "Auto", detail: "Provider decides" },
      { value: "low", label: "Low", detail: "Fast, cheap" },
      { value: "medium", label: "Medium", detail: "Balanced" },
      { value: "high", label: "High", detail: "Harder questions" },
      { value: "max", label: "Max", detail: "Strongest reasoning" },
    ],
  },
  {
    id: "adcode.ai.favoriteModels",
    group: "ai",
    kind: "text",
    label: "Favourite models",
    description:
      "The models you starred in the model picker, kept at the top of its list. The first nine answer to Ctrl+1 to Ctrl+9 (Cmd on a Mac) while you type in the chat. Star or unstar a model from the picker.",
    default: "[]",
    available: true,
    placeholder: "[]",
    multiline: true,
    maxLength: 8000,
  },
  {
    id: "adcode.ai.customBaseUrl",
    group: "ai",
    kind: "text",
    label: "Custom endpoint",
    description:
      "Any address that speaks the OpenAI format - a gateway, a hosted provider, or a model running on this machine. Used when Provider is set to Custom.",
    default: "",
    available: true,
    placeholder: "https://openrouter.ai/api/v1",
    multiline: false,
    maxLength: 400,
  },
  bool(
    "adcode.ai.autoFork",
    "ai",
    "Fork chats on its own",
    "When a request has independent parts that each take several steps, the assistant splits them into fork chats you can watch and steer, instead of doing them one after another. Off, it forks only when you ask.",
    true,
    true,
  ),
  bool(
    "adcode.ai.codeMode",
    "ai",
    "Code mode",
    "Let the assistant write one short script that calls its tools - read twenty files, search, count, compare - and send back only what the script prints, instead of a tool call per step with every result in the conversation. Uses fewer tokens on multi-step work. Each call in a script is checked and approved like a direct one.",
    true,
    true,
  ),
  bool(
    "adcode.ai.isolatedWorkspaces",
    "ai",
    "AI file tools",
    "Let the assistant read, edit and run commands in the open project. AI edit approval decides whether edits land as it works or wait for you. Off keeps chat available but disables file tools.",
    true,
    true,
  ),
  {
    id: "adcode.ai.parallelAgents",
    group: "ai",
    kind: "enum",
    label: "Agents working at once",
    description:
      "How many agents on the Agents board, and Team roles, may work at the same time. More runs wait their turn as Queued. Higher finishes a pile of tasks sooner but spends faster and is likelier to hit a provider's rate limit.",
    default: "3",
    available: true,
    options: [
      { value: "1", label: "1", detail: "One at a time" },
      { value: "2", label: "2" },
      { value: "3", label: "3", detail: "Recommended" },
      { value: "4", label: "4" },
      { value: "5", label: "5" },
      { value: "6", label: "6", detail: "Fastest, spends fastest" },
    ],
  },
  {
    id: "adcode.ai.editPolicy",
    group: "ai",
    kind: "enum",
    label: "AI edit approval",
    description:
      "Let the assistant apply edits as it works, with Undo on every turn in the chat - or hold each turn's changes until you apply them.",
    default: "trusted",
    available: true,
    options: [
      { value: "trusted", label: "Apply automatically", detail: "Recommended · undo any turn" },
      { value: "review", label: "Review every change", detail: "Changes wait for Apply" },
    ],
  },
  bool(
    "adcode.ai.fullAccess",
    "ai",
    "Full access mode",
    "While it is on, the assistant is not asked to confirm anything it does in a chat or agent run: it can start a connector's program, enable its tools, change guarded settings, run this project's approval-gated hooks, create an agent plan, and apply edits even in Review. A red shield at the bottom of the message box says it is on; click that shield to take back control. When the chat is answered by a connected coding CLI - Claude Code or Codex - that CLI also runs with its own permission questions off, so it acts with its full machine access. ADCode's own deny rules and hard blocks still apply to its own tools. It does not override a capability switch by itself, it never types passwords or card numbers, and the assistant cannot change this setting itself. It is session-only: closing ADCode turns it off, and it is off again on the next launch.",
    false,
    true,
  ),
  bool(
    "adcode.ai.askBeforeConnectorTools",
    "ai",
    "Ask before connector tools",
    "Show a dialog before each call the assistant makes to a connector's tool (Gmail, Figma, Playwright and other MCP servers). Off runs tools you enabled straight away; starting a local program still asks.",
    false,
    true,
  ),
  bool(
    "adcode.ai.toolBridge",
    "ai",
    "Let other AI tools use ADCode",
    "Claude Code, Codex, Cursor and other coding agents on this computer can use ADCode's own tools - its features, settings, connectors and Browser panel - once you paste the config from Tools > Memory. Only programs on this computer that have the key get in, and anything ADCode would ask you about still asks. Off closes it.",
    true,
    true,
  ),
  bool(
    "adcode.ai.doneSound",
    "ai",
    "Play a sound when the assistant finishes",
    "A short, soft chime when a task ends - for a task that took a while, or one that finished while you were in another window. Quick answers you are watching stay silent.",
    false,
    true,
  ),
  bool(
    "adcode.ai.finishedNotice",
    "ai",
    "Notify me when a chat finishes in the background",
    "When a chat finishes, stops or needs you while every ADCode window is in the background, show a system notification; clicking it brings ADCode back. Nothing is shown while you are looking at ADCode.",
    true,
    true,
  ),
  bool(
    "adcode.team.keepInStep",
    "ai",
    "Keep my copy in step with my team",
    "In a project whose team you joined (Team page), the assistant starts each turn from what your teammates pushed to GitHub - when you have no unshared changes - and when it finishes, commits the changes in your copy and pushes them, so everyone builds on everyone's latest. Nothing is forced: if your work and a teammate's touch the same lines, nothing is pushed and Team offers to have the AI combine them. Files that look like secrets (.env, keys) are never committed. Off, use Sync on the Team page.",
    true,
    true,
  ),
  bool(
    "adcode.collab.chatNotify",
    "ai",
    "Notify me about live session messages",
    "When someone in your live session writes in the room chat while ADCode is in the background, a system notification shows who said what; clicking it opens the room. In the app, the Live button counts unread messages while the session card is closed.",
    true,
    true,
  ),
  bool(
    "adcode.browser.agentControl",
    "ai",
    "Let the assistant use the Browser",
    "The assistant can open pages, click and type in the Browser panel's tabs - the same tabs you use, with your sign-ins. You watch it happen and can take over. Off keeps the panel yours alone; the assistant can still check your project's own pages.",
    true,
    true,
  ),
  bool(
    "adcode.ai.keepGoing",
    "ai",
    "Keep going until done",
    "When the assistant stops at its step limit, continue automatically instead of waiting for you - as many times as Keep going limit allows.",
    true,
    true,
  ),
  {
    id: "adcode.ai.keepGoingLimit",
    group: "ai",
    kind: "enum",
    label: "Keep going limit",
    description: "How many times in a row Keep going until done may continue one chat by itself before it stops and waits for you. Lower keeps a runaway task cheaper.",
    default: "20",
    available: true,
    options: [
      { value: "5", label: "5 times" },
      { value: "10", label: "10 times" },
      { value: "20", label: "20 times", detail: "Default" },
    ],
  },
  {
    id: "adcode.ai.parallelChats",
    group: "ai",
    kind: "enum",
    label: "Chats working at once",
    description: "How many chats - your own, fork chats and Run in parallel tasks - may work at the same time. More finishes a batch sooner but spends faster and reaches a provider's rate limit sooner; a chat beyond the limit waits in line and starts by itself. Review mode always runs one at a time.",
    default: "4",
    available: true,
    options: [
      { value: "2", label: "2 at once" },
      { value: "4", label: "4 at once", detail: "Default" },
      { value: "6", label: "6 at once" },
      { value: "8", label: "8 at once", detail: "Watch your rate limits" },
    ],
  },
  bool(
    "adcode.ai.carryOnStalled",
    "ai",
    "Carry on when a reply stops mid-promise",
    "When a reply ends with \"I'll now...\" but nothing is running and nothing is asked of you, ask the assistant to continue - twice at most. Off, a turn always stops where the assistant stopped it.",
    true,
    true,
  ),
  {
    id: "adcode.power.whenDone",
    group: "ai",
    kind: "enum",
    label: "When the assistant finishes",
    description: "What this computer does once every working chat has finished: sleep, hibernate, shut down or lock - after a countdown you can cancel. Nothing happens when you stop a chat yourself. Not available in the web version.",
    default: "nothing",
    available: true,
    options: [
      { value: "nothing", label: "Do nothing", detail: "Default" },
      { value: "sleep", label: "Sleep" },
      { value: "hibernate", label: "Hibernate", detail: "Windows and Linux" },
      { value: "shutdown", label: "Shut down", detail: "Saves open files first" },
      { value: "lock", label: "Lock the screen" },
    ],
  },
  {
    id: "adcode.power.whenDoneRepeat",
    group: "ai",
    kind: "enum",
    label: "Do that",
    description: "Only the next time switches back to Do nothing once it has happened, so the computer never sleeps on you tomorrow by surprise.",
    default: "once",
    available: true,
    options: [
      { value: "once", label: "Only the next time", detail: "Recommended" },
      { value: "always", label: "Every time" },
    ],
  },
  {
    id: "adcode.power.graceSeconds",
    group: "ai",
    kind: "enum",
    label: "Countdown before it happens",
    description: "How long ADCode waits, showing a countdown and a system notification, before it acts. A chat starting during the countdown cancels it.",
    default: "60",
    available: true,
    options: [
      { value: "30", label: "30 seconds" },
      { value: "60", label: "1 minute", detail: "Recommended" },
      { value: "120", label: "2 minutes" },
      { value: "300", label: "5 minutes" },
    ],
  },
  bool(
    "adcode.phone.link",
    "ai",
    "Phone link",
    "Chat with ADCode on this computer from your phone: open web.bluethenics.com/phone signed in to the same account. This computer does the work, so it has to be on and awake. Off closes the connection.",
    false,
    true,
  ),
  bool(
    "adcode.phone.fullControl",
    "ai",
    "Full control from my phone",
    "With Phone link on, also let your phone see this computer's screen and run commands in a terminal here, in the open project. Anyone signed in to your ADCode account could do the same, so it is off until you turn it on, and every command a phone runs is announced on this computer.",
    false,
    true,
  ),
  {
    id: "adcode.ai.taskTokenBudget",
    group: "ai",
    kind: "enum",
    label: "Task token budget",
    description: "Paused while the assistant edits directly: caps apply to isolated tasks only, and none are created. Kept for a future Team task control.",
    default: "unlimited",
    available: false,
    options: [
      { value: "unlimited", label: "Unlimited", detail: "Recommended" },
      { value: "25000", label: "25k", detail: "Small fixes" },
      { value: "100000", label: "100k", detail: "Large tasks" },
      { value: "250000", label: "250k", detail: "Long runs" },
    ],
  },
  {
    id: "adcode.ai.taskTokenBudgetCustom",
    group: "ai",
    kind: "text",
    label: "Custom token budget",
    description: "Paused while the assistant edits directly. Must be 1000 to 10000000 when caps return.",
    default: "",
    available: false,
    placeholder: "e.g. 50000",
    multiline: false,
    maxLength: 10,
  },
  {
    id: "adcode.ai.sandboxQuota",
    group: "ai",
    kind: "enum",
    label: "Sandbox storage",
    description: "Maximum local space for isolated task workspaces. Terminal tasks are cleaned first.",
    default: "5gb",
    available: true,
    options: [
      { value: "1gb", label: "1 GB" },
      { value: "5gb", label: "5 GB", detail: "Recommended" },
      { value: "10gb", label: "10 GB" },
    ],
  },
  {
    id: "adcode.ai.sandboxRetention",
    group: "ai",
    kind: "enum",
    label: "Keep finished sandboxes",
    description: "How long discarded, failed, and rolled-back task sandboxes remain on this machine.",
    default: "7d",
    available: true,
    options: [
      { value: "1d", label: "1 day" },
      { value: "7d", label: "7 days", detail: "Recommended" },
      { value: "30d", label: "30 days" },
    ],
  },
  {
    id: "adcode.ai.checkpointRetention",
    group: "ai",
    kind: "enum",
    label: "Keep rollback checkpoints",
    description: "Applied-task checkpoints outlive sandboxes and are never removed while they are the task's only rollback source.",
    default: "30d",
    available: true,
    options: [
      { value: "7d", label: "7 days" },
      { value: "30d", label: "30 days", detail: "Recommended" },
      { value: "90d", label: "90 days" },
    ],
  },
  bool("adcode.ai.chatWidget", "ai", "Chat widget", "The floating chat card, summoned by keyboard shortcut.", true, true),
  bool("adcode.ai.inlineCompletion", "ai", "Inline completion", "Cancellable ghost text after an idle pause, accepted with Tab or requested with Alt+\\.", false, true),
  bool("adcode.ai.terminalAgentDetection", "ai", "Terminal agent detection", "Recognise an AI agent started in the built-in terminal and offer to share this project's memory with it. Recognised from the command you typed - nothing else is inspected.", true, true),
  bool(
    "adcode.ai.autoContinue",
    "ai",
    "Continue terminal AI after limits",
    "When a detected terminal AI reports a usage or rate limit, wait for its retry time and send the literal message 'continue'. Works only while ADCode is open.",
    false,
    true,
  ),
  {
    id: "adcode.ai.autoContinueRetries",
    group: "ai",
    kind: "enum",
    label: "Maximum automatic continuations",
    description: "Stop a terminal AI after this many usage-limit continuations in one detected session.",
    default: "3",
    available: true,
    options: [
      { value: "1", label: "1" },
      { value: "3", label: "3", detail: "Recommended" },
      { value: "5", label: "5" },
    ],
  },
  bool(
    "adcode.ai.scheduledMessages",
    "ai",
    "Scheduled AI messages",
    "Deliver locally scheduled prompts while ADCode is open and their project and target adapter are available.",
    true,
    true,
  ),
  bool(
    "adcode.ai.autoCompact",
    "ai",
    "Auto-compact long conversations",
    "When a chat or an agent run nears the model's context size, summarise the older part so the conversation keeps going. The newest turns stay word for word, and the chat remembers everything in the summary.",
    true,
    true,
  ),
  {
    id: "adcode.ai.autoCompactAt",
    group: "ai",
    kind: "enum",
    label: "Compact at",
    description:
      "How full the model's context gets before ADCode compacts the conversation. Earlier leaves more room for long answers and large files; later keeps more of the conversation word for word.",
    default: "80",
    available: true,
    options: [
      { value: "70", label: "70%", detail: "More room for big files" },
      { value: "80", label: "80%", detail: "Recommended" },
      { value: "90", label: "90%", detail: "Keep the most word for word" },
    ],
  },
  /*
   * On by default because the failure it prevents is the default: asked for a page, a
   * model reaches for the same purple gradient, centred hero and three equal cards every
   * time. The guide is read only when the work is a user interface, so a question about a
   * build error never pays for it.
   */
  bool(
    "adcode.ai.designTaste",
    "ai",
    "Product design guidance",
    "Give the assistant and agents practical guidance for visual hierarchy, styling, animation, accessibility and release checks. Includes ADCode's production guide and taste-skill (MIT), while keeping your project's stack and style.",
    true,
    true,
  ),
  bool("adcode.ai.memoryCapture", "ai", "Memory capture", "Record decisions and conventions to the shared project memory.", true, true),
  bool("adcode.ai.mcpServer", "ai", "MCP server", "Let external agents read and write the same memory.", true, true),
  bool("adcode.privacy.usageStats", "privacy", "Help improve ADCode", "Send which features you use and what went wrong (failed AI requests, limits, crashes) - fixed names, codes and timings only, never code, prompts, files, paths or chat. Off deletes anything not sent yet.", true, true),
  bool("adcode.ai.liveAgentView", "ai", "Live agent view", "Show every agent at work in the chat: code typing in as it is written, commands running, and the messages agents send each other.", true, true),
];

const BY_ID = new Map<SettingId, Setting>(SETTINGS_SCHEMA.map((s) => [s.id, s]));

/** Keys that must never become own properties of a settings object. */
const POLLUTING = new Set(["__proto__", "constructor", "prototype"]);

export function getSetting(id: SettingId): Setting | undefined {
  return BY_ID.get(id);
}

export function defaultSettings(): SettingsValues {
  const values: SettingsValues = Object.create(null) as SettingsValues;
  for (const setting of SETTINGS_SCHEMA) values[setting.id] = setting.default;
  return { ...values };
}

/**
 * Is this a value that setting may hold?
 *
 * Exported because the main process asks the same question before persisting a write, and
 * it used to answer it with its own copy of this logic - which then did not learn about the
 * `text` kind and rejected every write to it. One implementation, one place to update.
 */
export function isValidSettingValue(setting: Setting, value: unknown): value is SettingValue {
  if (setting.kind === "boolean") return typeof value === "boolean";

  if (setting.kind === "text") {
    // Length is checked here rather than at the point of use, because "at the point of
    // use" is a command line and by then it is too late to be picky about it.
    return typeof value === "string" && value.length <= setting.maxLength;
  }

  return typeof value === "string" && setting.options.some((option) => option.value === value);
}

/**
 * Coerce arbitrary JSON off the disk into a valid settings object.
 *
 * Unknown keys are dropped rather than preserved: a settings file is user-editable, and
 * carrying unrecognised keys forward would let a typo survive upgrades forever, looking
 * like a setting that simply does not work.
 */
export function validateSettings(raw: unknown): SettingsValues {
  const result = defaultSettings();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return result;

  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (POLLUTING.has(key)) continue;

    const setting = BY_ID.get(key);
    if (setting === undefined) continue;
    if (!isValidSettingValue(setting, value)) continue;

    result[key] = value;
  }

  return result;
}

export interface StoredSettings {
  readonly version: number | undefined;
  readonly values: Record<string, unknown>;
}

export interface MigratedSettings {
  readonly version: number;
  readonly values: SettingsValues;
}

/**
 * Bring stored settings up to the current schema version.
 *
 * Data from a *future* version is discarded rather than interpreted. Running two builds
 * against one settings file is normal - two machines, or a downgrade - and guessing at a
 * shape this build has never seen would silently corrupt the user's choices. Losing the
 * customisation is recoverable; writing nonsense back over it is not.
 */
export function migrate(stored: StoredSettings): MigratedSettings {
  if (typeof stored.version === "number" && stored.version > SETTINGS_VERSION) {
    return { version: SETTINGS_VERSION, values: defaultSettings() };
  }

  const values = validateSettings(stored.values);
  // Version 1 persisted every value, defaults included, so its "review" and "off" are
  // the old defaults far more often than choices. ADCode now gets out of the way: edits
  // land as the assistant works (every turn can be undone) and it keeps going to the end.
  // Anyone who wants Review back is one click from it, and it sticks from here on.
  if (stored.version === undefined || stored.version < 2) {
    values["adcode.ai.editPolicy"] = "trusted";
    values["adcode.ai.keepGoing"] = true;
  }
  // Up to version 2 both ad-partner settings were off by default, and every file stored
  // that default, so a stored false is almost never a choice. ADCode 2.5.1 turns them on,
  // except for somebody who switched sponsored messages off altogether, and shows a one-time
  // card (renderer/ads/adPartnerNotice.ts) that says what is sent, with Turn off. A choice
  // made after this point is written as version 3 and kept.
  if (stored.version === undefined || stored.version < 3) {
    if (values["adcode.ads.enabled"] !== false) {
      values["adcode.ads.chatSponsored"] = true;
      values["adcode.ads.partnerNotifications"] = true;
    }
  }
  return { version: SETTINGS_VERSION, values };
}

export function settingsForGroup(group: SettingGroupId): readonly Setting[] {
  return SETTINGS_SCHEMA.filter((setting) => setting.group === group);
}

/* ── Moving settings between machines ─────────────────────────────────────── */

/**
 * Settings that stay on the computer they were set on.
 *
 * - Full access is session-only by design; a file must never be able to switch it on.
 * - Model connections pair with API keys in this computer's keychain, which an export does
 *   not carry. Importing profiles whose keys are not here would list connections that fail.
 * - Phone link and "when the assistant finishes" are about this machine: importing a
 *   colleague's "shut down when done" is not a preference anybody chose.
 */
export const LOCAL_ONLY_SETTINGS: ReadonlySet<SettingId> = new Set([
  "adcode.ai.fullAccess",
  "adcode.ai.connections",
  "adcode.phone.link",
  "adcode.phone.fullControl",
  "adcode.power.whenDone",
]);

export const SETTINGS_EXPORT_FORMAT = "adcode-settings";

export interface SettingsExport {
  readonly format: typeof SETTINGS_EXPORT_FORMAT;
  readonly version: number;
  readonly exported: string;
  readonly values: SettingsValues;
}

/**
 * What an exported file holds: only the choices that differ from the defaults.
 *
 * Writing every value would freeze today's defaults into the file, so importing it after a
 * release that improved a default would quietly undo the improvement.
 */
export function exportSettings(values: SettingsValues, now: Date = new Date()): SettingsExport {
  const changed: SettingsValues = {};
  for (const setting of SETTINGS_SCHEMA) {
    if (LOCAL_ONLY_SETTINGS.has(setting.id)) continue;
    const value = values[setting.id];
    if (value === undefined || value === setting.default) continue;
    if (!isValidSettingValue(setting, value)) continue;
    changed[setting.id] = value;
  }
  return { format: SETTINGS_EXPORT_FORMAT, version: SETTINGS_VERSION, exported: now.toISOString(), values: changed };
}

export type SettingsImport =
  | { readonly ok: true; readonly values: SettingsValues; readonly skipped: readonly string[] }
  | { readonly ok: false; readonly message: string };

/**
 * Read a file somebody chose to import.
 *
 * Accepts an export from this screen, a copied `settings.json` (`{ version, values }`), or a
 * flat `{ id: value }` object. Every key goes through the same validator as a write from
 * the screen; unknown ids, wrong types and local-only settings are skipped and named, so
 * "imported 12, skipped 2" is something the screen can say rather than guess.
 */
export function parseSettingsImport(raw: unknown): SettingsImport {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, message: "That file is not an ADCode settings file." };
  }
  const record = raw as Record<string, unknown>;
  const nested = record["values"];
  const source = typeof nested === "object" && nested !== null && !Array.isArray(nested)
    ? (nested as Record<string, unknown>)
    : record;

  const values: SettingsValues = {};
  const skipped: string[] = [];
  for (const [key, value] of Object.entries(source)) {
    if (POLLUTING.has(key)) continue;
    const setting = BY_ID.get(key);
    if (setting === undefined || LOCAL_ONLY_SETTINGS.has(key) || !isValidSettingValue(setting, value)) {
      skipped.push(key);
      continue;
    }
    values[key] = value;
  }
  // An export of untouched settings is legitimately empty; a file of unknown keys is not ours.
  if (Object.keys(values).length === 0 && skipped.length > 0) {
    return { ok: false, message: "Nothing in that file is a setting this version of ADCode can use." };
  }
  return { ok: true, values, skipped };
}

/* ── The short line under each row ────────────────────────────────────────── */

/** Longest summary a row shows before its More button. */
export const SUMMARY_MAX = 160;

export interface SettingSummary {
  /** One short line, always shown. */
  readonly summary: string;
  /** The rest of the description behind More, or null when the summary is all of it. */
  readonly more: string | null;
}

/**
 * Split a description into the line a row always shows and the rest.
 *
 * Some descriptions are the whole manual (Full access mode is nine hundred characters), and
 * a list where three rows fill the screen is a list nobody scans. The first sentence is
 * nearly always the answer to "what is this"; the rest is behind More, word for word.
 */
export function settingSummary(description: string): SettingSummary {
  const text = description.trim();
  if (text.length <= SUMMARY_MAX) return { summary: text, more: null };

  const end = /[.!?](?=\s+["(A-Z])/.exec(text);
  const first = end === null ? text : text.slice(0, end.index + 1);
  if (first.length <= SUMMARY_MAX) {
    const rest = text.slice(first.length).trim();
    return { summary: first, more: rest.length === 0 ? null : rest };
  }

  const cut = text.lastIndexOf(" ", SUMMARY_MAX - 1);
  const head = text.slice(0, cut > 40 ? cut : SUMMARY_MAX - 1).replace(/[\s,;:-]+$/, "");
  return { summary: `${head}…`, more: text.slice(head.length).trim() };
}

/** §3: the settings screen has a search field at the top. */
export function searchSettings(query: string): readonly Setting[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return SETTINGS_SCHEMA;

  return SETTINGS_SCHEMA.filter((setting) => {
    const haystack = `${setting.id} ${setting.label} ${setting.description}`.toLowerCase();
    return haystack.includes(needle);
  });
}
