import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { AGENT_FOLDERS, readAgentFiles, type AgentFile, type AgentFileScope } from "@adcode/ai";

/**
 * Agents written as Markdown - `.adcode/agents/<name>.md` or Claude Code's
 * `.claude/agents/<name>.md`, in the project or the home folder. The same files the desktop
 * reads; the lead agent sees them as a roster and can hand a task to one by name.
 */

export function agentFileSources(root: string): Array<{ readonly origin: string; readonly text: string; readonly scope: AgentFileScope }> {
  const sources: Array<{ origin: string; text: string; scope: AgentFileScope }> = [];
  const bases: Array<{ base: string; scope: AgentFileScope }> = [{ base: root, scope: "project" }, { base: homedir(), scope: "user" }];
  for (const { base, scope } of bases) {
    for (const folder of AGENT_FOLDERS) {
      const directory = join(base, folder);
      let names: string[] = [];
      try {
        names = readdirSync(directory).filter((name) => name.endsWith(".md"));
      } catch {
        continue;
      }
      for (const name of names.sort()) {
        const path = join(directory, name);
        try {
          if (!statSync(path).isFile() || statSync(path).size > 64_000) continue;
          sources.push({ origin: scope === "project" ? `${folder}/${name}` : `~/${folder}/${name}`, text: readFileSync(path, "utf8"), scope });
        } catch {
          // An unreadable file is skipped; the rest still load.
        }
      }
    }
  }
  return sources;
}

export function loadAgentFiles(root: string): { readonly agents: AgentFile[]; readonly problems: string[] } {
  return readAgentFiles(agentFileSources(root));
}

/** Write a new agent file with a starter body; refuses to replace one that exists. */
export function createAgentFile(root: string, id: string, description: string, scope: AgentFileScope = "project"): string {
  if (!/^[a-z][a-z0-9-]{2,47}$/.test(id)) throw new Error("Use a lowercase name of 3-48 letters, digits and dashes, starting with a letter.");
  const directory = join(scope === "project" ? root : homedir(), ".adcode", "agents");
  const path = join(directory, `${id}.md`);
  if (existsSync(path)) throw new Error(`${path} already exists.`);
  mkdirSync(directory, { recursive: true });
  const text = [
    "---",
    `name: ${id}`,
    `description: ${description.length > 0 ? description : "When the lead agent should hand a task to this one."}`,
    "tools: read, grep, glob, ls, edit, bash",
    "model: inherit",
    "---",
    "",
    "You are a focused helper. Describe here how this agent works: what it looks at first, the",
    "conventions it follows, and what it reports back when it is done.",
    "",
  ].join("\n");
  writeFileSync(path, text, "utf8");
  return path;
}
