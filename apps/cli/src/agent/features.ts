import type { ToolCallBlock, ToolDefinition, ToolRunner, ToolRunResult } from "@adcode/ai";
import { featureFor, featureRecords, searchFeatures, setFeatureSurface, type FeatureRecord } from "@adcode/help";
import { getSetting } from "@adcode/settings";

/**
 * Every ADCode feature, reachable from the terminal.
 *
 * The desktop's feature catalogue (`packages/help`) is the one list of what ADCode can do.
 * The terminal reads that same list and gives each feature a way in from here:
 *
 * - a native route where the terminal does the job itself (`adcode models`, `/undo`,
 *   `adcode mcp`), from the table below;
 * - a setting it can flip directly (`adcode settings set <id> on`), for any switch;
 * - and for anything that only makes sense inside the workbench (the minimap, the
 *   Tools page), `adcode features open <id>`, which opens the app on that exact feature.
 *
 * So there is no feature the terminal cannot reach - only ones it hands to the window.
 */

setFeatureSurface("desktop");

/** What the terminal does natively for a feature: commands and in-chat keys, in order. */
export const CLI_ROUTES: Readonly<Record<string, readonly string[]>> = {
  "ai.agentTools": ["adcode debug tools", "/tools"],
  "ai.composerCommands": ["/ in the prompt", "@path/to/file in a message"],
  "adcode.ai.provider": ["adcode models", "adcode auth login <provider>"],
  "adcode.ai.model": ["adcode models", "/models", "--model <provider/model>"],
  "ai.connect": ["adcode auth login <provider>", "adcode auth list"],
  "adcode.ai.customBaseUrl": ["adcode auth list"],
  "ai.tagflow": ["adcode models", "adcode auth"],
  "ai.freeKey": ["adcode auth login <provider>"],
  "ai.sessions": ["adcode session list", "adcode --continue", "/sessions"],
  "ai.exportChat": ["adcode session export <id>", "/export"],
  "ai.sortConversations": ["adcode session list"],
  "ai.backgroundChats": ["adcode run \"...\" &", "adcode session list"],
  "ai.autoCompact": ["/compact"],
  "ai.chatUsage": ["/usage", "the sidebar's Context section"],
  "ai.usage": ["adcode stats", "adcode usage"],
  "ai.credits": ["adcode usage"],
  "ai.plans": ["adcode usage --open"],
  "ai.buyTokens": ["adcode usage --open"],
  "ai.promptCaching": ["adcode stats"],
  "ai.memoryEditor": ["adcode memory", "/memory"],
  "adcode.ai.memoryCapture": ["adcode memory"],
  "ai.projectInstructions": ["adcode init", "/init"],
  "ai.agentRules": ["adcode rules", "adcode rules allow \"run_command(npm test*)\""],
  "adcode.ai.editPolicy": ["--auto", "/auto", "/undo"],
  "adcode.ai.fullAccess": ["--auto", "/auto"],
  "adcode.ai.askBeforeConnectorTools": ["adcode rules", "/auto"],
  "ai.subagents": ["ask for it: the agent delegates with delegate_task"],
  "ai.taskAgents": ["adcode agent list", "adcode agent new <name>"],
  "ai.agentFiles": ["adcode agent list", "adcode agent new <name>"],
  "ai.chatForks": ["adcode run --fork --continue \"...\"", "/fork"],
  "ai.attachments": ["--file <path>", "@path in a message"],
  "ai.goal": ["adcode run \"...\" --auto"],
  "adcode.ai.keepGoing": ["adcode run \"...\" --auto"],
  "ai.skillOrder": ["adcode skills"],
  "workbench.toolsPage": ["adcode mcp list", "adcode skills", "adcode debug tools"],
  "ai.operatesAdcode": ["adcode features", "adcode settings"],
  "ai.mcpSignIn": ["adcode mcp list"],
  "adcode.ai.mcpServer": ["adcode mcp list"],
  "ai.codingCli": ["adcode models"],
  "adcode.ai.designTaste": ["adcode skills show design-taste-frontend"],
  "adcode.git.stageCommitUi": ["adcode commit", "/commit"],
  "workbench.changes": ["/changes", "adcode review"],
  "workbench.githubProjects": ["adcode run \"open a pull request for this branch\""],
  "account.earnings": ["adcode earn", "/earn"],
  "account.signIn": ["adcode auth", "adcode status"],
  "ads.convertEarnings": ["adcode earn"],
  "ads.withdrawEarnings": ["adcode earn"],
  "adcode.ads.enabled": ["--no-ads", "adcode settings set adcode.ads.enabled off"],
  "adcode.ads.frequency": ["adcode settings set adcode.ads.frequency <value>"],
  "adcode.appearance.theme": ["adcode theme", "/theme"],
  "adcode.appearance.motion": ["--no-motion"],
  "workbench.allFeatures": ["adcode features"],
  "workbench.universalSearch": ["adcode features <words>"],
  "workbench.commandPalette": ["ctrl+p in the terminal app"],
  "workbench.keybindings": ["adcode help keys", "/help"],
  "workbench.debugLog": ["adcode doctor", "adcode debug paths"],
  "workbench.terminal": ["you are in it"],
  "workbench.newProject": ["adcode run \"build me ...\" in an empty folder"],
  "workbench.welcome": ["adcode tour"],
  "updates.whatsNew": ["adcode version"],
  "adcode.updates.auto": ["adcode version"],
  "workbench.openSource": ["adcode version --json"],
  "workbench.webVersion": ["adcode features open workbench.webVersion"],
  "ai.raceMode": ["adcode run --model a \"...\" & adcode run --model b \"...\""],
};

export interface FeatureRoute {
  readonly label: string;
  /** What to type. */
  readonly command: string;
  readonly kind: "cli" | "setting" | "desktop";
}

function onOff(value: unknown): string {
  return value === true ? "on" : value === false ? "off" : String(value);
}

/** Every way into one feature from the terminal, native routes first. */
export function routesFor(record: FeatureRecord): FeatureRoute[] {
  const routes: FeatureRoute[] = [];
  for (const command of CLI_ROUTES[record.entry.id] ?? []) routes.push({ label: "In the terminal", command, kind: "cli" });
  for (const action of record.actions) {
    if (action.kind === "toggle") {
      routes.push({ label: action.label, command: `adcode settings set ${action.settingId} on|off`, kind: "setting" });
    } else if (action.kind === "setting") {
      const setting = getSetting(action.settingId);
      if (setting === undefined) continue;
      const values = setting.kind === "enum" ? setting.options.map((option) => option.value).join("|") : setting.kind === "boolean" ? "on|off" : "<text>";
      routes.push({ label: action.label, command: `adcode settings set ${action.settingId} ${values}`, kind: "setting" });
    }
  }
  const commands = record.actions.filter((action) => action.kind === "command");
  commands.forEach((action, index) => {
    routes.push({
      label: `${action.label} (opens ADCode)`,
      command: `adcode features open ${record.entry.id}${index === 0 ? "" : ` ${index + 1}`}`,
      kind: "desktop",
    });
  });
  return routes;
}

/** A feature by id, or the best match for words. */
export function findFeature(query: string): FeatureRecord | undefined {
  const exact = featureFor(query.trim());
  if (exact !== undefined) return exact;
  return searchFeatures(query)[0];
}

export function allFeatures(): readonly FeatureRecord[] {
  return featureRecords();
}

export function findFeatures(query: string): readonly FeatureRecord[] {
  return query.trim().length === 0 ? featureRecords() : searchFeatures(query);
}

/** The desktop command behind a feature's nth command action (1-based), or null. */
export function desktopCommandFor(record: FeatureRecord, which = 1): string | null {
  const commands = record.actions.filter((action) => action.kind === "command");
  return commands[which - 1]?.command ?? null;
}

export function describeSettingValue(id: string, value: unknown): string {
  const setting = getSetting(id);
  if (setting?.kind === "enum") return setting.options.find((option) => option.value === value)?.label ?? String(value);
  return onOff(value);
}

/* ── The agent's view of the catalogue ────────────────────────────────────── */

export const ADCODE_FEATURES_NAME = "adcode_features";

export const ADCODE_FEATURES: ToolDefinition = {
  name: ADCODE_FEATURES_NAME,
  description:
    "Look up what ADCode can do and how to reach it from this terminal: the feature, a plain explanation, and the exact command (a native adcode command, a settings change, or `adcode features open <id>` for the desktop). Check here before saying ADCode lacks something.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "Words for the feature, e.g. \"commit message\", \"memory\", \"minimap\"" },
    },
    required: ["query"],
  },
  mutating: false,
  concurrent: true,
};

export function describeFeature(record: FeatureRecord): string {
  const routes = routesFor(record);
  return [
    `${record.entry.title} (${record.entry.id})`,
    record.entry.plain,
    `When: ${record.entry.why}`,
    `How in the app: ${record.entry.how}`,
    ...(routes.length === 0 ? ["From the terminal: open ADCode with `adcode app`."] : routes.map((route) => `- ${route.label}: ${route.command}`)),
  ].join("\n");
}

export function withFeatures(inner: ToolRunner): ToolRunner {
  return {
    async run(call: ToolCallBlock, signal: AbortSignal): Promise<ToolRunResult> {
      if (call.name !== ADCODE_FEATURES_NAME) return inner.run(call, signal);
      const query = typeof call.input["query"] === "string" ? call.input["query"] : "";
      const found = findFeatures(query).slice(0, 5);
      if (found.length === 0) return { content: `No feature matches "${query}". Try other words, or run \`adcode features\` for the whole list.`, isError: false };
      return { content: found.map(describeFeature).join("\n\n"), isError: false };
    },
  };
}
