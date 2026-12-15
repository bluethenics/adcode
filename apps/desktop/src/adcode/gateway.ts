// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch, effecttsgo/global-date -- Plain Electron main-process code, deliberately outside Effect (see AdcodeHost.ts).
/**
 * A loopback OpenAI-compatible bridge to the ADCode model gateway.
 *
 * Agents such as OpenCode speak the OpenAI wire format but know nothing about ADCode accounts.
 * This listens on 127.0.0.1 only, checks a key that never leaves this machine, adds the
 * signed-in account's token and forwards to the cloud. The cloud decides what a request costs.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeHttp from "node:http";
import * as NodeStream from "node:stream";

import type {
  AdcodeGatewayAllowance,
  AdcodeGatewayModel,
  AdcodeGatewayStatus,
  AdcodeOpenCodeConfig,
  FileStore,
  TokenProvider,
} from "@adcode/ads";
import {
  modelOutcomeItem,
  type ModelOutcome,
  type ModelOutcomeItem,
  type RetentionEventName,
} from "@adcode/ads/engagement";

import { apiBaseUrl } from "./backend.ts";

const PREFERRED_PORT = 47731;
const MAX_BODY_BYTES = 32 * 1024 * 1024;
const MAX_ERROR_BYTES = 64 * 1024;
const CONFIG_TTL_MS = 5 * 60_000;
const KEY_FILE = "gateway.json";
/** 2.9 reported ADCode's own models under this provider, so the admin rows line up. */
const OUTCOME_PROVIDER = "tagflow";
// OpenAI-compatible clients send the model first, so the head of the body is enough.
const MODEL_FIELD = /"model"\s*:\s*"([^"\\]{1,200})"/;
const STREAM_ERROR = 'data: {"error":';

export interface GatewayError {
  readonly code?: unknown;
  readonly limit?: unknown;
}

/** How one upstream answer ended, as the service's fixed word, from its status and error code. */
function gatewayOutcome(status: number, error: GatewayError | null): ModelOutcome {
  if (status >= 200 && status < 300) return "ok";
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "credits";
  if (status === 413 || error?.code === "context-length") return "too_large";
  // An allowance used up is a credit problem; anything else at 429 is a passing rate limit.
  if (status === 429) return error?.code === "daily-limit" ? "credits" : "rate_limit";
  if (status === 404) return "model_missing";
  return status >= 500 ? "server" : "other";
}

/** The retention moment an upstream refusal is, or null; never the message. */
function gatewaySignal(
  status: number,
  error: GatewayError | null,
): readonly [RetentionEventName, string?] | null {
  if (status === 403 && error?.code === "verify-account") return ["sign_in_needed"];
  if (status === 429 && error?.code === "daily-limit")
    return ["limit_reached", typeof error.limit === "string" ? error.limit : "daily"];
  if (status === 503 && error?.code === "unavailable") return ["no_api_key", "free_unavailable"];
  return null;
}

const errorOf = (text: string): GatewayError | null => {
  try {
    const error = (JSON.parse(text) as { error?: unknown } | null)?.error;
    return typeof error === "object" && error !== null ? (error as GatewayError) : null;
  } catch {
    return null;
  }
};

interface Saved {
  readonly key: string;
  readonly port: number;
}

export interface Gateway {
  start(): Promise<void>;
  stop(): void;
  status(): Promise<AdcodeGatewayStatus>;
  allowance(): Promise<AdcodeGatewayAllowance | null>;
  openCodeConfig(forceRefresh?: boolean): Promise<AdcodeOpenCodeConfig | null>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseModels(raw: unknown): { models: AdcodeGatewayModel[]; defaultModel: string } | null {
  if (!isRecord(raw) || raw["available"] !== true || !Array.isArray(raw["models"])) return null;
  const models: AdcodeGatewayModel[] = [];
  for (const entry of raw["models"].slice(0, 100)) {
    if (!isRecord(entry)) continue;
    const { id, name, contextWindow, maxOutput } = entry;
    if (typeof id !== "string" || typeof name !== "string") continue;
    if (!Number.isSafeInteger(contextWindow) || !Number.isSafeInteger(maxOutput)) continue;
    const out = entry["outputCreditsPer1k"];
    models.push({
      id,
      name,
      contextWindow: contextWindow as number,
      maxOutput: maxOutput as number,
      paid: entry["paid"] === true,
      outputCreditsPer1k: typeof out === "number" && Number.isFinite(out) && out >= 0 ? out : 0,
    });
  }
  const defaultModel = raw["defaultModel"];
  if (typeof defaultModel !== "string" || !models.some((model) => model.id === defaultModel))
    return null;
  return { models, defaultModel };
}

export function buildOpenCodeConfig(input: {
  readonly port: number;
  readonly key: string;
  readonly models: readonly AdcodeGatewayModel[];
}): AdcodeOpenCodeConfig {
  const models = Object.fromEntries(
    input.models.map((model) => [
      model.id,
      {
        name: model.paid && !/credits/i.test(model.name) ? `${model.name} (credits)` : model.name,
        tool_call: true,
        limit: { context: model.contextWindow, output: model.maxOutput },
      },
    ]),
  );
  const json = JSON.stringify({
    $schema: "https://opencode.ai/config.json",
    // Without this OpenCode merges its whole built-in catalogue (hundreds of models that need
    // keys) into the instance. "opencode" is OpenCode's own Zen provider: with no key it offers
    // only its free models, which is exactly the set people expect to find here.
    enabled_providers: ["opencode", "adcode"],
    provider: {
      adcode: {
        npm: "@ai-sdk/openai-compatible",
        name: "ADCode",
        options: { baseURL: `http://127.0.0.1:${input.port}/v1`, apiKey: input.key },
        models,
      },
    },
  });
  const fingerprint = NodeCrypto.createHash("sha256").update(json).digest("hex").slice(0, 16);
  return { json, fingerprint };
}

export function createGateway(deps: {
  readonly tokens: TokenProvider;
  readonly store: FileStore;
  readonly onOutcome?: (item: ModelOutcomeItem | null) => void;
  readonly onSignal?: (name: RetentionEventName, code?: string) => void;
}): Gateway {
  let server: NodeHttp.Server | null = null;
  let saved: Saved | null = null;
  let listeningPort: number | null = null;
  let offered: { models: AdcodeGatewayModel[]; defaultModel: string; at: number } | null = null;
  let refreshing: Promise<boolean> | null = null;

  async function loadSaved(): Promise<Saved> {
    if (saved !== null) return saved;
    try {
      const bytes = await deps.store.read(KEY_FILE);
      if (bytes !== null) {
        const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<Saved>;
        if (
          typeof parsed.key === "string" &&
          parsed.key.length >= 32 &&
          Number.isInteger(parsed.port)
        ) {
          saved = { key: parsed.key, port: parsed.port as number };
          return saved;
        }
      }
    } catch {
      // A new key is fine: the settings page re-offers the config when the fingerprint moves.
    }
    saved = { key: NodeCrypto.randomBytes(24).toString("hex"), port: PREFERRED_PORT };
    return saved;
  }

  async function persist(next: Saved): Promise<void> {
    saved = next;
    try {
      await deps.store.write(KEY_FILE, new TextEncoder().encode(JSON.stringify(next)));
    } catch {
      // Not saving means a fresh key next launch, which only costs a re-sync.
    }
  }

  function refresh(forceRefresh = false): Promise<boolean> {
    if (refreshing !== null) return refreshing;
    if (!forceRefresh && offered !== null && Date.now() - offered.at < CONFIG_TTL_MS) {
      return Promise.resolve(true);
    }
    refreshing = (async () => {
      try {
        const response = await fetch(`${apiBaseUrl()}/ai/tagflow/config`, {
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) return false;
        const body: unknown = await response.json();
        const parsed = parseModels(body);
        if (!parsed) {
          if (isRecord(body) && body.available === false) offered = null;
          return false;
        }
        offered = { ...parsed, at: Date.now() };
        return true;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  function keyMatches(header: string | undefined, key: string): boolean {
    const given = Buffer.from((header ?? "").replace(/^Bearer\s+/i, ""));
    const wanted = Buffer.from(key);
    return given.length === wanted.length && NodeCrypto.timingSafeEqual(given, wanted);
  }

  async function readBody(request: NodeHttp.IncomingMessage): Promise<Buffer | null> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      const piece = chunk as Buffer;
      size += piece.length;
      if (size > MAX_BODY_BYTES) return null;
      chunks.push(piece);
    }
    return Buffer.concat(chunks);
  }

  const sendJson = (response: NodeHttp.ServerResponse, status: number, body: unknown): void => {
    response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify(body));
  };

  async function forward(
    request: NodeHttp.IncomingMessage,
    response: NodeHttp.ServerResponse,
  ): Promise<void> {
    const body = await readBody(request);
    if (body === null) return sendJson(response, 413, { error: { message: "Request too large." } });
    const token = await deps.tokens.getToken();
    if (!token.ok)
      return sendJson(response, 401, { error: { message: "Sign in to ADCode first." } });
    const startedAt = Date.now();
    const model = MODEL_FIELD.exec(body.subarray(0, 2048).toString("utf8"))?.[1];
    const known = model !== undefined && (offered?.models.some((one) => one.id === model) ?? true);
    let reported = false;
    const report = (outcome: ModelOutcome): void => {
      if (reported || !known) return;
      reported = true;
      deps.onOutcome?.(modelOutcomeItem(OUTCOME_PROVIDER, model, outcome, Date.now() - startedAt));
    };
    const controller = new AbortController();
    response.on("close", () => {
      if (!response.writableFinished) report("cancelled");
      controller.abort();
    });
    let upstream: Response;
    try {
      upstream = await fetch(`${apiBaseUrl()}/ai/tagflow/chat/completions`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token.value}`,
          "content-type": request.headers["content-type"] ?? "application/json",
          "x-adcode-ai-source": "agent",
          "x-adcode-paid-credits": "1",
          "x-adcode-ai-persona": "coding-assistant",
        },
        body: new Uint8Array(body),
        redirect: "manual",
        signal: controller.signal,
      });
    } catch (error) {
      report(controller.signal.aborted ? "cancelled" : "network");
      throw error;
    }
    const headers: Record<string, string> = { "cache-control": "no-store" };
    for (const name of ["content-type", "x-adcode-request-id", "retry-after"]) {
      const value = upstream.headers.get(name);
      if (value !== null) headers[name] = value;
    }
    if (!upstream.ok) {
      // A refusal is small JSON: read it whole to learn its code, then pass it on unchanged.
      const bytes = Buffer.from(await upstream.arrayBuffer()).subarray(0, MAX_ERROR_BYTES);
      const error = errorOf(bytes.toString("utf8"));
      const signal = gatewaySignal(upstream.status, error);
      if (signal !== null) deps.onSignal?.(...signal);
      report(gatewayOutcome(upstream.status, error));
      response.writeHead(upstream.status, headers);
      return void response.end(bytes);
    }
    response.writeHead(upstream.status, headers);
    if (upstream.body === null) {
      report("ok");
      return void response.end();
    }
    // The cloud ends a broken stream with an error event rather than a status.
    let tail = "";
    let streamError = false;
    const stream = NodeStream.Readable.fromWeb(upstream.body as never);
    stream.on("data", (chunk: Buffer) => {
      if (streamError) return;
      const text = tail + chunk.toString("utf8");
      streamError = text.includes(STREAM_ERROR);
      tail = text.slice(-STREAM_ERROR.length);
    });
    stream.on("error", () => report(controller.signal.aborted ? "cancelled" : "network"));
    stream.on("end", () => report(streamError ? "network" : "ok"));
    stream.pipe(response);
  }

  async function handle(
    request: NodeHttp.IncomingMessage,
    response: NodeHttp.ServerResponse,
  ): Promise<void> {
    const { key } = await loadSaved();
    if (!keyMatches(request.headers.authorization, key)) {
      return sendJson(response, 401, { error: { message: "Unknown key." } });
    }
    const path = (request.url ?? "").split("?")[0];
    if (request.method === "GET" && path === "/v1/models") {
      await refresh();
      return sendJson(response, 200, {
        object: "list",
        data: (offered?.models ?? []).map((model) => ({
          id: model.id,
          object: "model",
          owned_by: "adcode",
        })),
      });
    }
    if (request.method === "POST" && path === "/v1/chat/completions")
      return forward(request, response);
    return sendJson(response, 404, { error: { message: "Not found." } });
  }

  function listen(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const next = NodeHttp.createServer((request, response) => {
        void handle(request, response).catch(() => {
          if (!response.headersSent)
            sendJson(response, 502, { error: { message: "The ADCode gateway is unreachable." } });
          else response.destroy();
        });
      });
      next.once("error", reject);
      next.listen(port, "127.0.0.1", () => {
        const address = next.address();
        if (address === null || typeof address === "string") return reject(new Error("no address"));
        server = next;
        resolve(address.port);
      });
    });
  }

  return {
    async start(): Promise<void> {
      const current = await loadSaved();
      try {
        listeningPort = await listen(current.port);
      } catch {
        try {
          listeningPort = await listen(0);
        } catch {
          return;
        }
      }
      if (listeningPort !== current.port) await persist({ key: current.key, port: listeningPort });
      else await persist(current);
      void refresh();
    },
    stop(): void {
      server?.close();
      server?.closeAllConnections();
      server = null;
      listeningPort = null;
    },
    async status(): Promise<AdcodeGatewayStatus> {
      await refresh();
      return {
        available: offered !== null,
        defaultModel: offered?.defaultModel ?? "",
        models: offered?.models ?? [],
        listening: listeningPort !== null,
        port: listeningPort,
      };
    },
    async allowance(): Promise<AdcodeGatewayAllowance | null> {
      const token = await deps.tokens.getToken();
      if (!token.ok) return null;
      try {
        const response = await fetch(`${apiBaseUrl()}/ai/tagflow/usage`, {
          headers: { authorization: `Bearer ${token.value}` },
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) return null;
        const raw: unknown = await response.json();
        if (!isRecord(raw) || !isRecord(raw["limits"]) || !isRecord(raw["usage"])) return null;
        const num = (value: unknown): number =>
          typeof value === "number" && Number.isFinite(value) ? value : 0;
        return {
          requestsToday: num(raw["usage"]["requests"]),
          dailyRequests: num(raw["limits"]["dailyRequests"]),
          unlimited: raw["unlimited"] === true,
          blocked: raw["blocked"] === true,
        };
      } catch {
        return null;
      }
    },
    async openCodeConfig(forceRefresh = false): Promise<AdcodeOpenCodeConfig | null> {
      const refreshed = await refresh(forceRefresh);
      if (forceRefresh && !refreshed) return null;
      const current = await loadSaved();
      if (offered === null || listeningPort === null) return null;
      return buildOpenCodeConfig({ port: listeningPort, key: current.key, models: offered.models });
    },
  };
}
