import { describe, expect, it } from "vite-plus/test";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import {
  canAddProviderAccount,
  createProviderAccount,
  editableProviderAccount,
  providerAccountDraft,
} from "./providerAccounts.ts";

import { deriveAvailableInstanceId } from "./providerInstanceIds.ts";

describe("named provider accounts", () => {
  it("keeps profiles separate when a name is reused and respects instance and driver policy", () => {
    const driver = ProviderDriverKind.make("codex");
    const first = createProviderAccount(driver, "Codex · Work", "one");
    const next = createProviderAccount(driver, "Codex · Work", "two");
    expect(next.instance.config.homePath).not.toBe(first.instance.config.homePath);
    const instances = { [first.instanceId]: first.instance };
    expect(providerAccountDraft(driver, " work ", instances).duplicate).toBe(true);
    expect(providerAccountDraft(driver, " Work ", instances, first.instanceId).duplicate).toBe(
      false,
    );
    const policy = {
      organization: "Studio",
      lockedSettings: [`providerInstances.${first.instanceId}.displayName`],
    };
    expect(editableProviderAccount(first.instanceId, instances, policy)).toBeUndefined();
    expect(canAddProviderAccount(driver, policy)).toBe(true);
    expect(
      canAddProviderAccount(driver, {
        ...policy,
        limits: { providers: { lockedInstanceFields: { [driver]: ["config.homePath"] } } },
      }),
    ).toBe(false);
    const defaultId = ProviderInstanceId.make("codex");
    expect(
      editableProviderAccount(defaultId, { [defaultId]: { driver } }, undefined),
    ).toBeUndefined();
  });
});

describe("deriveAvailableInstanceId", () => {
  it("derives a collision-free instance id without exceeding the slug limit", () => {
    const derive = (label: string) => `acpRegistry_${label}`;
    const existing = new Set(["acpRegistry_gemini", "acpRegistry_gemini_2"]);

    expect(deriveAvailableInstanceId(derive, "gemini", existing)).toBe("acpRegistry_gemini_3");

    const longBase = `acpRegistry_${"a".repeat(48)}`;
    expect(deriveAvailableInstanceId(() => longBase, "ignored", new Set([longBase]))).toHaveLength(
      62,
    );
  });
});
