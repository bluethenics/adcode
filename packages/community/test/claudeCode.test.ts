import { describe, expect, it } from "vitest";
import {
  claudePluginId, entryLocation, looksLikeClaudePlugin, manifestFromClaudePlugin, marketplaceAddress, parseClaudeMarketplace,
  parsePluginManifest, pluginStatus, freshInstallState,
} from "@adcode/community";

const plugin: Record<string, string> = {
  ".claude-plugin/plugin.json": JSON.stringify({
    name: "deploy_tools", version: "2.1.0", description: "Ship with confidence: review, deploy and watch.",
    author: { name: "Ada Lovelace", email: "ada@example.com", url: "https://ada.example.com" },
    homepage: "https://example.com/deploy", repository: "https://github.com/ada/deploy-tools", license: "Apache-2.0",
    keywords: ["deploy", "Release Notes"],
  }),
  "README.md": "# Deploy tools\n\nEverything about deploys.",
  "skills/release-check/SKILL.md": "---\nname: release-check\ndescription: Checks a release is ready before it ships\n---\n\nRun the tests, read the changelog and confirm the version was bumped.",
  "skills/release-check/checklist.md": "- tests\n- changelog",
  "commands/deploy.md": "---\ndescription: Deploy the current branch\nargument-hint: [environment]\n---\n\nDeploy this branch to $ARGUMENTS and report the URL.",
  "commands/ops/rollback.md": "Roll back the last deploy and say what was undone.",
  "agents/reviewer.md": "---\nname: reviewer\ndescription: Reviews a diff for deploy risks\ntools: Read, Grep, Bash\nmodel: claude-opus-4\n---\n\nYou review diffs for anything that could break a deploy.",
  "hooks/hooks.json": JSON.stringify({ hooks: {
    PostToolUse: [{ matcher: "Edit|Write", hooks: [{ type: "command", command: "${CLAUDE_PLUGIN_ROOT}/scripts/format.sh", timeout: 30 }] }],
    PreCompact: [{ hooks: [{ type: "command", command: "echo compacting" }] }],
    Stop: [{ hooks: [{ type: "prompt", prompt: "Did you finish?" }] }],
  } }),
  ".mcp.json": JSON.stringify({ mcpServers: { deploys: { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/server.js"], env: { REGION: "eu" } }, status: { type: "http", url: "https://status.example.com/mcp" } } }),
  "output-styles/terse.md": "---\nname: terse\n---\nBe terse.",
};

describe("Claude Code plugins as ADCode plugins", () => {
  const { manifest: raw, notes } = manifestFromClaudePlugin(plugin, { folderName: "deploy-tools", marketplace: "ada-tools" });
  const manifest = parsePluginManifest(raw);

  it("produces a manifest the ordinary parser accepts, with the author's details", () => {
    expect(manifest.id).toBe("deploy-tools");
    expect(manifest.name).toBe("deploy_tools");
    expect(manifest.version).toBe("2.1.0");
    expect(manifest.author).toEqual({ name: "Ada Lovelace", email: "ada@example.com", url: "https://ada.example.com" });
    expect(manifest.license).toBe("Apache-2.0");
    expect(manifest.repository).toBe("https://github.com/ada/deploy-tools");
    expect(manifest.keywords).toEqual(["deploy", "release notes"]);
    expect(manifest.tags).toEqual(["deploy", "release-notes"]);
    expect(manifest.readme).toMatch(/^# Deploy tools/);
    expect(manifest.compatibility).toMatchObject({ from: "claude-code", marketplace: "ada-tools" });
  });

  it("carries skills, commands, agents, hooks and servers, each with its description", () => {
    expect(manifest.contributes.skills.map((one) => [one.name, one.description])).toEqual([["release-check", "Checks a release is ready before it ships"]]);
    expect(manifest.contributes.slashCommands.map((one) => [one.id, one.hint])).toEqual([
      ["deploy", "Deploy the current branch"],
      ["ops-rollback", "Roll back the last deploy and say what was undone."],
    ]);
    expect(manifest.contributes.slashCommands[0]!.prompt).toContain("$ARGUMENTS");
    expect(manifest.contributes.agents).toEqual([{ name: "reviewer", description: "Reviews a diff for deploy risks", prompt: "You review diffs for anything that could break a deploy.", tools: ["Read", "Grep", "Bash"] }]);
    expect(manifest.contributes.hooks).toEqual([{ event: "postToolUse", matcher: "Edit|Write", command: "${CLAUDE_PLUGIN_ROOT}/scripts/format.sh", timeout: 30, description: "" }]);
    expect(manifest.contributes.mcpServers?.map((one) => [one.name, one.transport])).toEqual([["deploys", "stdio"], ["status", "http"]]);
  });

  it("says plainly what it could not carry over", () => {
    const all = notes.join("\n");
    expect(all).toMatch(/PreCompact/);
    expect(all).toMatch(/type "prompt"/);
    expect(all).toMatch(/claude-opus-4/);
    expect(all).toMatch(/output styles/);
    expect(all).toMatch(/release-check comes with 1 more file/);
    expect(manifest.compatibility?.notes).toEqual(notes);
  });

  it("installs as a manifest that reads back unchanged", () => {
    expect(parsePluginManifest(JSON.parse(JSON.stringify(manifest)))).toEqual(manifest);
    const { manifest: noEmail } = manifestFromClaudePlugin({ ...plugin, ".claude-plugin/plugin.json": JSON.stringify({ name: "x-tools", author: { name: "Ada" } }) }, { folderName: "x" });
    const once = parsePluginManifest(noEmail);
    expect(parsePluginManifest(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });

  it("waits for the person's OK because it has hooks and servers", () => {
    expect(pluginStatus({ manifest, state: freshInstallState() }, null).status).toBe("needs-approval");
  });

  it("works without a plugin.json, from the folder name", () => {
    const { manifest: bare } = manifestFromClaudePlugin({ "commands/hello.md": "Say hello to the person warmly." }, { folderName: "hi" });
    const read = parsePluginManifest(bare);
    expect(read.id).toBe("hi-plugin");
    expect(read.version).toBe("1.0.0");
    expect(read.description).toMatch(/Claude Code plugin/);
  });

  it("refuses a folder with nothing ADCode can use", () => {
    expect(() => manifestFromClaudePlugin({ ".claude-plugin/plugin.json": "{\"name\":\"empty\"}", "output-styles/x.md": "x" }, { folderName: "empty" })).toThrow(/nothing|no skills/);
  });

  it("recognises a Claude Code plugin folder", () => {
    expect(looksLikeClaudePlugin(plugin)).toBe(true);
    expect(looksLikeClaudePlugin({ "adcode-plugin.json": "{}" })).toBe(false);
    expect(claudePluginId("A")).toBe("a-plugin");
    expect(claudePluginId("Code_Review!")).toBe("code-review");
  });
});

describe("Claude Code marketplaces", () => {
  const market = parseClaudeMarketplace(JSON.stringify({
    name: "ada-tools", owner: { name: "Ada" }, metadata: { description: "Ada's tools", pluginRoot: "plugins" },
    plugins: [
      { name: "deploy-tools", source: "./plugins/deploy-tools", description: "Deploys", version: "2.1.0", category: "productivity", keywords: ["deploy"] },
      { name: "formatter", source: "formatter" },
      { name: "remote", source: { source: "github", repo: "ada/remote-plugin", ref: "v1" } },
      { name: "gitlab", source: { source: "url", url: "https://gitlab.com/ada/x.git" } },
      { name: "npm-one", source: { source: "npm", package: "@ada/x" } },
      { name: "escape", source: "./../outside" },
      { name: "deploy-tools", source: "./dupe" },
    ],
  }));

  it("reads every entry and where it lives", () => {
    expect(market.name).toBe("ada-tools");
    expect(market.owner).toBe("Ada");
    expect(market.description).toBe("Ada's tools");
    expect(market.plugins.map((one) => [one.name, one.source.kind])).toEqual([
      ["deploy-tools", "path"], ["formatter", "path"], ["remote", "github"], ["gitlab", "git"], ["npm-one", "unsupported"], ["escape", "unsupported"],
    ]);
    expect(market.plugins[1]!.source).toEqual({ kind: "path", path: "plugins/formatter" });
  });

  it("knows which entries ADCode can fetch", () => {
    const github = { kind: "github", repo: "ada/tools", ref: null } as const;
    expect(entryLocation(github, market.plugins[0]!)).toEqual({ repo: "ada/tools", ref: null, path: "plugins/deploy-tools" });
    expect(entryLocation(github, market.plugins[2]!)).toEqual({ repo: "ada/remote-plugin", ref: "v1", path: "" });
    expect(entryLocation(github, market.plugins[3]!)).toHaveProperty("problem");
    expect(entryLocation({ kind: "url", url: "https://x.example.com/marketplace.json" }, market.plugins[0]!)).toHaveProperty("problem");
    expect(entryLocation({ kind: "folder", path: "C:/m" }, market.plugins[0]!)).toEqual({ folder: "C:/m", path: "plugins/deploy-tools" });
  });

  it("reads what a person types to add a marketplace", () => {
    expect(marketplaceAddress("anthropics/claude-code")).toEqual({ kind: "github", repo: "anthropics/claude-code", ref: null });
    expect(marketplaceAddress("ada/tools@v2")).toEqual({ kind: "github", repo: "ada/tools", ref: "v2" });
    expect(marketplaceAddress("https://github.com/ada/tools.git")).toEqual({ kind: "github", repo: "ada/tools", ref: null });
    expect(marketplaceAddress("https://example.com/marketplace.json")).toEqual({ kind: "url", url: "https://example.com/marketplace.json" });
    expect(marketplaceAddress("C:\\plugins\\market")).toEqual({ kind: "folder", path: "C:\\plugins\\market" });
    expect(marketplaceAddress("not a thing")).toBeNull();
    expect(marketplaceAddress("http://example.com/m.json")).toBeNull();
  });

  it("refuses a file that is not a marketplace", () => {
    expect(() => parseClaudeMarketplace("nope")).toThrow(/JSON/);
    expect(() => parseClaudeMarketplace(JSON.stringify({ plugins: [] }))).toThrow(/name/);
  });
});
