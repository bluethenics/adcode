// @effect-diagnostics nodeBuiltinImport:off globalDate:off -- The guide on disk is checked against the table.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { m } from "../i18n/messages";

import { ADCODE_FEATURES, renderFeatureGuideMarkdown } from "./featureTable";

const GUIDE_PATH = NodePath.resolve(
  import.meta.dirname,
  "../../../../docs/user/adcode-features.md",
);

describe("the ADCode feature table", () => {
  it("gives every feature a distinct id, a reason and real steps", () => {
    const ids = ADCODE_FEATURES.map((feature) => feature.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const feature of ADCODE_FEATURES) {
      expect(m(feature.plain).length).toBeGreaterThan(20);
      expect(m(feature.why).length).toBeGreaterThan(20);
      expect(feature.how.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("is written out in docs/user/adcode-features.md", () => {
    const expected = renderFeatureGuideMarkdown();
    if (process.env["ADCODE_WRITE_DOCS"] === "1") NodeFS.writeFileSync(GUIDE_PATH, expected);
    expect(NodeFS.readFileSync(GUIDE_PATH, "utf8")).toBe(expected);
  });
});
