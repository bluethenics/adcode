/**
 * Rows in Settings that open something instead of holding a value.
 *
 * Some of what people look for in Settings is not a switch: their keyboard shortcuts, the
 * project's agent rules and hooks. Both had full editors (the shortcuts dialog, the rules
 * files with a commented starter) and neither was mentioned anywhere in Settings, so a
 * search for "keybindings" or "hooks" there came back empty. Each row here sits in a
 * section, is found by search, and runs the same command the palette does.
 */
import type { SettingGroupId } from "@adcode/settings";
import { textMatches } from "@adcode/help";

export interface SettingsLink {
  readonly id: string;
  readonly group: SettingGroupId;
  readonly label: string;
  readonly description: string;
  readonly button: string;
  /** A command registered in `main.ts`. */
  readonly command: string;
  readonly keywords: readonly string[];
  /** False where the web version cannot do it. */
  readonly web: boolean;
}

export const SETTINGS_LINKS: readonly SettingsLink[] = [
  {
    id: "link.shortcuts",
    group: "editing",
    label: "Keyboard shortcuts",
    description: "Every shortcut in ADCode, and a way to change any of them: press a shortcut, then the keys you want.",
    button: "Edit shortcuts",
    command: "help.shortcuts",
    keywords: ["keybindings", "key bindings", "hotkeys", "keys", "shortcut", "remap", "rebind", "accelerator", "keybindings.json"],
    web: false,
  },
  {
    id: "link.agentRules",
    group: "ai",
    label: "This project's agent rules and hooks",
    description: "What the assistant may do in this project without asking, what it must never do, and commands that run around its work. Kept in .adcode/settings.json, which you can commit.",
    button: "Open file",
    command: "ai.agentRules",
    keywords: ["hooks", "permissions", "allow", "deny", "ask first", "rules", ".adcode/settings.json", "project settings", "per project", "lint after edit", "block git push"],
    web: false,
  },
  {
    id: "link.agentRulesUser",
    group: "ai",
    label: "My agent rules for every project",
    description: "The same rules and hooks for every project on this computer, kept in your home folder at ~/.adcode/settings.json.",
    button: "Open file",
    command: "ai.agentRulesUser",
    keywords: ["hooks", "permissions", "allow", "deny", "rules", "~/.adcode/settings.json", "user settings", "global", "every project"],
    web: false,
  },
  {
    id: "link.customizeChat",
    group: "appearance",
    label: "Customise the chat",
    description: "The assistant's name, face and colour, and how replies sit in the chat - chosen with a small conversation that shows the result.",
    button: "Customise",
    command: "ai.customizeChat",
    keywords: ["chat appearance", "assistant look", "avatar", "mascot", "reply style", "bubbles", "customize", "personalise"],
    web: true,
  },
];

const textOf = (link: SettingsLink): string => [link.label, link.description, link.button, ...link.keywords].join(" ");

/** The link rows a query finds, on this surface. An empty query finds them all. */
export function searchSettingsLinks(query: string, web: boolean): readonly SettingsLink[] {
  const offered = SETTINGS_LINKS.filter((link) => !web || link.web);
  if (query.trim().length === 0) return offered;
  return offered.filter((link) => textMatches(textOf(link), query));
}
