import { describe, expect, it } from "vitest";
import {
  accountSessionKey, activeCliAccount, claudeIdentity, cleanAccountLabel, cliAccountEnv, codexIdentity, jwtClaims, parseCliAccountsFile, planLabel, signInHint,
} from "../src/index.ts";

/** An unsigned JWT with these claims: the shape Codex keeps in auth.json. */
function token(claims: Record<string, unknown>): string {
  const part = (value: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${part({ alg: "none" })}.${part(claims)}.sig`;
}

describe("CLI accounts file", () => {
  it("keeps valid accounts and drops anything malformed", () => {
    const file = parseCliAccountsFile({
      accounts: [
        { id: "claude-a1", cli: "claude", label: "  Work\n", home: "/x/claude-a1" },
        { id: "default", cli: "claude", label: "Clash", home: "/x/d" },
        { id: "claude-a1", cli: "claude", label: "Duplicate", home: "/x/dup" },
        { id: "gemini-1", cli: "gemini", label: "Other CLI", home: "/x/g" },
        { id: "codex-b2", cli: "codex", label: "", home: "/x/c" },
        { id: "codex-c3", cli: "codex", label: "Personal", home: "/x/codex-c3" },
        "nonsense",
      ],
      active: { claude: "claude-a1", codex: "missing" },
    });
    expect(file.accounts.map((account) => `${account.id}:${account.label}`)).toEqual(["claude-a1:Work", "codex-c3:Personal"]);
    expect(file.active).toEqual({ claude: "claude-a1" });
    expect(activeCliAccount(file, "claude")?.home).toBe("/x/claude-a1");
    expect(activeCliAccount(file, "codex")).toBeNull();
    expect(parseCliAccountsFile(null)).toEqual({ accounts: [], active: {} });
  });

  it("runs an added account through the CLI's own folder variable, and the default with none", () => {
    const work = { id: "claude-a1", cli: "claude" as const, label: "Work", home: "/x/claude-a1" };
    expect(cliAccountEnv("claude", work)).toEqual({ CLAUDE_CONFIG_DIR: "/x/claude-a1" });
    expect(cliAccountEnv("codex", { ...work, cli: "codex" })).toEqual({ CODEX_HOME: "/x/claude-a1" });
    expect(cliAccountEnv("claude", null)).toEqual({});
  });

  it("keeps each account's CLI sessions apart, and the default's keys as they were", () => {
    expect(accountSessionKey("claude:opus:chat:1", null)).toBe("claude:opus:chat:1");
    expect(accountSessionKey("claude:opus:chat:1", { id: "default", env: {} })).toBe("claude:opus:chat:1");
    expect(accountSessionKey("claude:opus:chat:1", { id: "claude-a1", env: {} })).toBe("claude:opus:chat:1:account:claude-a1");
  });

  it("sends a signed-out added account to Accounts, not to a terminal that would sign in the default", () => {
    expect(signInHint({ signIn: "codex login" }, null)).toContain("`codex login`");
    expect(signInHint({ signIn: "codex login" }, { id: "codex-a1", env: { CODEX_HOME: "/x" } })).toContain("choose Accounts and press Sign in");
  });

  it("cleans labels to one short line", () => {
    expect(cleanAccountLabel("  Work \t account ")).toBe("Work account");
    expect(cleanAccountLabel("x".repeat(60))).toHaveLength(40);
    expect(cleanAccountLabel(42)).toBe("");
  });
});

describe("what an account screen may say", () => {
  it("reads Claude Code's email and plan from its own files, and nothing it did not write", () => {
    const config = { oauthAccount: { emailAddress: "me@example.test", displayName: "Me", organizationName: "Acme" } };
    expect(claudeIdentity(config, { claudeAiOauth: { accessToken: "t", subscriptionType: "max" } })).toEqual({
      signedIn: true, method: "subscription", email: "me@example.test", name: "Me", organization: "Acme", plan: "max", planUntil: null,
    });
    // macOS keeps the credentials in the keychain: signed in, plan not on disk.
    expect(claudeIdentity(config, null)).toMatchObject({ signedIn: true, plan: null });
    expect(claudeIdentity({ primaryApiKey: "sk-ant-x" }, null)).toMatchObject({ signedIn: true, method: "api-key", email: null });
    expect(claudeIdentity({}, null)).toMatchObject({ signedIn: false, email: null, plan: null });
  });

  it("reads Codex's email, plan and end date from the ID token it saved", () => {
    const auth = { auth_mode: "chatgpt", OPENAI_API_KEY: null, tokens: { id_token: token({ email: "c@example.test", name: "C", "https://api.openai.com/auth": { chatgpt_plan_type: "plus", chatgpt_subscription_active_until: "2027-01-03T00:00:00Z" } }) } };
    expect(codexIdentity(auth)).toEqual({ signedIn: true, method: "subscription", email: "c@example.test", name: "C", organization: null, plan: "plus", planUntil: "2027-01-03T00:00:00Z" });
    expect(codexIdentity({ auth_mode: "apikey", OPENAI_API_KEY: "sk-x" })).toMatchObject({ signedIn: true, method: "api-key", email: null, plan: null });
    expect(codexIdentity({ tokens: { id_token: "not-a-jwt" } })).toMatchObject({ signedIn: false });
    expect(codexIdentity(null)).toMatchObject({ signedIn: false });
  });

  it("decodes token claims without trusting malformed input", () => {
    expect(jwtClaims(token({ email: "é@example.test" }))).toEqual({ email: "é@example.test" });
    expect(jwtClaims("a.b$c.d")).toBeNull();
    expect(jwtClaims(undefined)).toBeNull();
  });

  it("labels a plan with the CLI's own word", () => {
    expect(planLabel("pro")).toBe("Pro");
    expect(planLabel("max_20x")).toBe("Max 20x");
    expect(planLabel(null)).toBeNull();
  });
});
