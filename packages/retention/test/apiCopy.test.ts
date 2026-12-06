/**
 * The service keeps its own copy of the vocabulary (spec D1: a server that imported the
 * client's types could not catch a contract mismatch). This is where the two are compared,
 * from the client's side, since the service may not import from `packages/`.
 */
import { describe, expect, it } from "vitest";
import * as api from "../../../services/api/src/retention.ts";
import * as apiActivation from "../../../services/api/src/activation.ts";
import { ACTIVATION_CODES, ACTIVATION_EVENTS, AGENT_RUNS, CONNECT_KINDS, FEATURE_CODE, MAX_ACTIVATION_PER_REQUEST, CHURN_REASONS, EVENT_CODES, FRICTION_EVENTS, FUNNEL_STEPS, RETENTION_EVENTS, SILENT_DAY_CHOICES, VERSION } from "@adcode/retention";

describe("the service's copy of the retention vocabulary", () => {
  it("names the same events, codes and reasons", () => {
    expect([...api.RETENTION_EVENTS]).toEqual([...RETENTION_EVENTS]);
    expect([...api.FUNNEL_STEPS]).toEqual([...FUNNEL_STEPS]);
    expect([...api.FRICTION_EVENTS]).toEqual([...FRICTION_EVENTS]);
    expect(api.EVENT_CODES).toEqual(EVENT_CODES);
    expect(api.VERSION.source).toBe(VERSION.source);
    expect([...api.CHURN_REASONS]).toEqual([...CHURN_REASONS]);
    expect([...api.SILENT_DAY_CHOICES]).toEqual([...SILENT_DAY_CHOICES]);
  });

  it("names the same activation events and codes", () => {
    expect([...apiActivation.ACTIVATION_EVENTS]).toEqual([...ACTIVATION_EVENTS]);
    expect(apiActivation.ACTIVATION_CODES).toEqual(ACTIVATION_CODES);
    expect([...apiActivation.AGENT_RUNS]).toEqual([...AGENT_RUNS]);
    expect([...apiActivation.CONNECT_KINDS]).toEqual([...CONNECT_KINDS]);
    expect(apiActivation.FEATURE_CODE.source).toBe(FEATURE_CODE.source);
    expect(apiActivation.ACTIVATION_PER_REQUEST).toBe(MAX_ACTIVATION_PER_REQUEST);
  });

  it("keeps every activation code inside the database column check", () => {
    const column = /^[a-z0-9][a-z0-9._-]{0,39}$/;
    for (const codes of Object.values(ACTIVATION_CODES)) if (codes !== "feature") for (const code of codes) expect(code).toMatch(column);
    // Anything the feature pattern accepts, the column accepts.
    expect(FEATURE_CODE.source.replace("[a-z0-9.-]", "[a-z0-9._-]")).toBe(column.source);
  });
});
