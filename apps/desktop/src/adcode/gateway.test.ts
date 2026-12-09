// @effect-diagnostics nodeBuiltinImport:off globalFetch:off globalTimers:off -- This test drives real loopback sockets.
import * as NodeHttp from "node:http";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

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

  beforeEach(async () => {
    seen = {};
    upstream = NodeHttp.createServer((request, response) => {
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
  });
});
