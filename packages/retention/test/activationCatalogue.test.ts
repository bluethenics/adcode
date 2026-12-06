import { describe, expect, it } from "vitest";
import { FEATURE_COMMANDS } from "@adcode/help";
import { FEATURE_CODE, commandFeatureIndex, featureCode } from "@adcode/retention";

/** A feature whose id cannot be a code would silently never appear in Admin > Retention > Activation. */
describe("the feature catalogue as activation codes", () => {
  it("gives every feature with commands a code, and every command its feature", () => {
    const features = Object.keys(FEATURE_COMMANDS.children);
    expect(features.length).toBeGreaterThan(10);
    expect(features.filter((id) => featureCode(id) === null)).toEqual([]);
    for (const id of features) expect(featureCode(id)).toMatch(FEATURE_CODE);
    const index = commandFeatureIndex(FEATURE_COMMANDS.children);
    expect(index.size).toBe(Object.values(FEATURE_COMMANDS.children).flat().length);
  });
});
