import { describe, expect, it } from "vitest";
import { ActivationBudget, FEATURES_PER_LAUNCH, commandFeatureIndex, featureCode, sanitizeActivation } from "@adcode/retention";

const AT = Date.parse("2026-12-06T12:00:00Z");

describe("activation events", () => {
  it("are exactly a fixed name, a listed code and a time", () => {
    expect(sanitizeActivation({ name: "model_connected", at: AT, code: "local" })).toEqual({ name: "model_connected", at: AT, code: "local" });
    expect(sanitizeActivation({ name: "model_connected", at: AT, code: "openai" })).toBeNull();
    expect(sanitizeActivation({ name: "feature_used", at: AT, code: "my project/notes.md" })).toBeNull();
    expect(sanitizeActivation({ name: "feature_used", at: AT, code: "ai.exportchat", extra: 1 })).toBeNull();
    expect(sanitizeActivation({ name: "platform", at: AT })).toBeNull();
  });

  it("go once per name and code in a launch, with a cap on features", () => {
    const budget = new ActivationBudget();
    expect(budget.admit({ name: "agent_run", at: AT, code: "parallel" })).not.toBeNull();
    expect(budget.admit({ name: "agent_run", at: AT + 1, code: "parallel" })).toBeNull();
    expect(budget.admit({ name: "agent_run", at: AT, code: "cli.codex" })).not.toBeNull();
    let admitted = 0;
    for (let i = 0; i < FEATURES_PER_LAUNCH + 10; i += 1) if (budget.admit({ name: "feature_used", at: AT, code: `feature-${i}` }) !== null) admitted += 1;
    expect(admitted).toBe(FEATURES_PER_LAUNCH);
    expect(budget.admit({ name: "platform", at: AT, code: "desktop" })).not.toBeNull();
  });

  it("name a command's feature by the catalogue's lower-cased id", () => {
    expect(featureCode("adcode.privacy.usageStats")).toBe("adcode.privacy.usagestats");
    expect(featureCode("has space")).toBeNull();
    const index = commandFeatureIndex({ "ai.exportChat": ["ai.exportChat", "ai.exportChatJson"], "workbench.terminal": ["terminal.new"] });
    expect(index.get("ai.exportChatJson")).toBe("ai.exportchat");
    expect(index.get("terminal.new")).toBe("workbench.terminal");
    expect(index.get("app.quit")).toBeUndefined();
  });
});
