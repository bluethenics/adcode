// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch -- This test drives real loopback sockets.
import * as NodeHttp from "node:http";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import type { ModelOutcomeItem } from "@adcode/ads/engagement";

import { buildOpenCodeConfig, createGateway, type Gateway } from "./gateway.ts";

const MODELS = {
  available: true,
  defaultModel: "free-1",
  models: [
    {
      id: "free-1",
      name: "Free One",
      contextWindow: 1000,
      maxOutput: 100,
      paid: false,
      outputCreditsPer1k: 0,
    },
    {
      id: "paid-1",
      name: "Paid One",
      contextWindow: 2000,
      maxOutput: 200,
      paid: true,
      outputCreditsPer1k: 1.2,
    },
  ],
};

function memoryStore() {
  const files = new Map<string, Uint8Array>();
  return {
    read: async (key: string) => files.get(key) ?? null,
    write: async (key: string, data: Uint8Array) => void files.set(key, data),
    delete: async (key: string) => void files.delete(key),
  };
}

describe("ADCode gateway bridge", () => {
  let upstream: NodeHttp.Server;
  let seen: { auth?: string; body?: string; source?: string } = {};
  let gateway: Gateway;
  let previous: string | undefined;
  let refusal: { status: number; body: unknown } | null = null;
  let outcomes: (ModelOutcomeItem | null)[] = [];
  let signals: (readonly [string, string | undefined])[] = [];

  beforeEach(async () => {
    seen = {};
    refusal = null;
    outcomes = [];
    signals = [];
    upstream = NodeHttp.createServer((request, response) => {
      if (refusal !== null) {
        response.writeHead(refusal.status, { "content-type": "application/json" });
        return void response.end(JSON.stringify(refusal.body));
      }
      if (request.url === "/v1/ai/tagflow/config") {
        response.writeHead(200, { "content-type": "application/json" });
        return void response.end(JSON.stringify(MODELS));
      }
      let body = "";
      request.on("data", (chunk) => (body += String(chunk)));
      request.on("end", () => {
        seen = {
          auth: request.headers.authorization as string,
          body,
          source: request.headers["x-adcode-ai-source"] as string,
        };
        response.writeHead(200, {
          "content-type": "text/event-stream",
          "x-adcode-request-id": "req-1",
        });
        response.write('data: {"choices":[{"delta":{"content":"hel"}}]}\n\n');
        response.end('data: {"choices":[{"delta":{"content":"lo"}}]}\n\ndata: [DONE]\n\n');
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const address = upstream.address();
    previous = process.env["ADCODE_AD_SERVER"];
    process.env["ADCODE_AD_SERVER"] =
      `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;
    gateway = createGateway({
      tokens: {
        getToken: async () => ({ ok: true, value: "account-token" }),
        invalidate: () => undefined,
      },
      store: memoryStore(),
      onOutcome: (item) => outcomes.push(item),
      onSignal: (name, code) => signals.push([name, code]),
    });
    await gateway.start();
  });

  afterEach(async () => {
    gateway.stop();
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
    if (previous === undefined) delete process.env["ADCODE_AD_SERVER"];
    else process.env["ADCODE_AD_SERVER"] = previous;
  });

  const configured = async () => {
    const config = await gateway.openCodeConfig();
    if (config === null) throw new Error("gateway not ready");
    const parsed = JSON.parse(config.json) as {
      provider: { adcode: { options: { baseURL: string; apiKey: string } } };
    };
    return parsed.provider.adcode.options;
  };

  it("refuses a request without the key", async () => {
    const { baseURL } = await configured();
    const response = await fetch(`${baseURL}/models`, {
      headers: { authorization: "Bearer wrong" },
    });
    expect(response.status).toBe(401);
  });

  it("refreshes model details on demand and preserves the last usable config on failure", async () => {
    const initial = await gateway.openCodeConfig();
    refusal = {
      status: 200,
      body: {
        ...MODELS,
        models: MODELS.models.map((model) => ({ ...model, contextWindow: 4096 })),
      },
    };
    expect(await gateway.openCodeConfig()).toEqual(initial);
    const updated = await gateway.openCodeConfig(true);
    expect(updated?.json).toContain('"context":4096');
    expect(updated?.fingerprint).not.toBe(initial?.fingerprint);
    for (const status of [503, 200]) {
      refusal = { status, body: { message: "Try again" } };
      expect(await gateway.openCodeConfig(true)).toBeNull();
      expect(await gateway.openCodeConfig()).toEqual(updated);
    }
    refusal = { status: 200, body: { available: false } };
    expect(await gateway.openCodeConfig(true)).toBeNull();
    expect((await gateway.status()).available).toBe(false);
  });

  it("lists the cloud's models", async () => {
    const { baseURL, apiKey } = await configured();
    const response = await fetch(`${baseURL}/models`, {
      headers: { authorization: `Bearer ${apiKey}` },
    });
    const body = (await response.json()) as { data: { id: string }[] };
    expect(body.data.map((model) => model.id)).toEqual(["free-1", "paid-1"]);
  });

  it("forwards a chat with the account's token and streams the answer back", async () => {
    const { baseURL, apiKey } = await configured();
    const response = await fetch(`${baseURL}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: "free-1", stream: true, messages: [] }),
    });
    const text = await response.text();
    expect(seen.auth).toBe("Bearer account-token");
    expect(seen.source).toBe("agent");
    expect(seen.body).toContain('"model":"free-1"');
    expect(text).toContain("hel");
    expect(text).toContain("[DONE]");
    expect(response.headers.get("x-adcode-request-id")).toBe("req-1");
    expect(outcomes).toEqual([
      { provider: "tagflow", model: "free-1", outcome: "ok", ms: expect.any(Number) },
    ]);
    expect(signals).toEqual([]);
  });

  it("passes a refusal on unchanged and reports it by its code alone", async () => {
    const { baseURL, apiKey } = await configured();
    const send = () =>
      fetch(`${baseURL}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ model: "paid-1", messages: [{ role: "user", content: "secret" }] }),
      });
    refusal = {
      status: 429,
      body: { error: { code: "daily-limit", limit: "weekly", message: "Used up." } },
    };
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual(refusal.body);
    refusal = { status: 403, body: { error: { code: "verify-account", message: "Sign in." } } };
    expect((await send()).status).toBe(403);
    refusal = { status: 503, body: { error: { code: "unavailable", message: "Down." } } };
    await send();

    expect(signals).toEqual([
      ["limit_reached", "weekly"],
      ["sign_in_needed", undefined],
      ["no_api_key", "free_unavailable"],
    ]);
    expect(outcomes.map((item) => [item?.model, item?.outcome])).toEqual([
      ["paid-1", "credits"],
      ["paid-1", "auth"],
      ["paid-1", "server"],
    ]);
  });

  it("describes the models for OpenCode, marking paid ones", () => {
    const config = buildOpenCodeConfig({ port: 1234, key: "k".repeat(32), models: MODELS.models });
    const parsed = JSON.parse(config.json) as {
      provider: {
        adcode: { models: Record<string, { name: string; limit: { context: number } }> };
      };
    };
    expect((JSON.parse(config.json) as { enabled_providers: string[] }).enabled_providers).toEqual([
      "opencode",
      "adcode",
    ]);
    expect(parsed.provider.adcode.models["paid-1"]?.name).toBe("Paid One (credits)");
    expect(parsed.provider.adcode.models["free-1"]?.limit.context).toBe(1000);
    expect(
      buildOpenCodeConfig({ port: 1235, key: "k".repeat(32), models: MODELS.models }).fingerprint,
    ).not.toBe(config.fingerprint);
    expect(
      buildOpenCodeConfig({ port: 1234, key: "z".repeat(32), models: MODELS.models }).fingerprint,
    ).not.toBe(config.fingerprint);
  });
});
