import { createProviderContextSync } from "./providerContext.ts";
import { isHeld, reviewAccount } from "./earningReview.ts";
/** Streaming relay to approved providers, with atomic account allowances. */
import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import { ACCOUNT_BANNED, BANNED_HEADERS, bannedMessage } from "./accountBan.ts";
import { createConnectionNoter, defaultConnectionKey, requestIp, verificationGate } from "./abuse.ts";
import { authenticate, bearerFrom, type TokenVerifier } from "./auth.ts";
import type { AccountIdentity } from "./accountIdentity.ts";
import { heabsyAccess } from "./heabsyAccess.ts";
import type { AccountEmailProof } from "./accountEmailProof.ts";
import { accountVerification } from "./accountVerification.ts";
import { releaseWithResponse, requestTier, type PriorityLease, type RequestPriority } from "./requestPriority.ts";
import { corsHeaders } from "./cors.ts";
import { DEFAULT_TAGFLOW_CONFIG, isTagflowUrl, parseTagflowConfig, parseTagflowLimits, tagflowCost } from "./tagflowConfig.ts";
import type { Clock, Store, UserRecord } from "./store.ts";
import type { TagflowConfig, TagflowModel, TagflowSettlement, TagflowStore } from "./tagflowTypes.ts";
import { HEABSY_RELEASE_DATES } from "./heabsyCatalog.ts";
import { createWorkerSecrets, type WorkerSecrets } from "./workerSecrets.ts";
import { includedProvider, isCustomProviderUrl, modelProvider, providerConnections, type IncludedProviderId } from "./includedProviders.ts";
import { DEFAULT_CREDIT_PLAN, creditCharge, creditsView, millicreditsFor, modelCreditRate, parseCreditPlan, untilText, type CreditPlan } from "./credits.ts";
import { BUY_PACKS_URL, BUY_TOKENS_URL, DEFAULT_PAID_CONFIG, PACKS_ON_SALE, TOKEN_ORDER_PREFIX, isSponsoredTagflow, isFreeModel, isPaidModel, tokensView } from "./paidTokens.ts";
import { CREDIT_UNITS, includedCharge, subscriptionCharge } from "./aiEconomics.ts";
import { DOWNLOAD_URL, WALLET_CUSTOM_MAX_CENTS, WALLET_CUSTOM_MIN_CENTS, WALLET_ORDER_PREFIX, WALLET_TOPUPS_CENTS, WALLET_URL, isWalletAmount, walletCharge, walletPriceFactor, walletRates } from "./modelWallet.ts";
import { chargeDiscount, endOffer, offerDiscount, publicOffer, startOffer } from "./priceOffer.ts";
import { activeModelPromo, endModelPromo, promoCovers, publicModelPromo, startModelPromo, type PublicModelPromo } from "./modelPromo.ts";
import { BUCK_DAILY_LIMIT, BUCK_MESSAGE_MAX, BUCK_REPLY_MAX_TOKENS, BUCK_VISITOR_LIMIT, BUCK_VISITOR_WINDOW_MS, buckFallback, buckMessages, buckReplyText, parseBuckRequest, visitorKey } from "./buckChat.ts";
import type { PaymentProvider, YearlyPlanProduct } from "./payments.ts";
import { YEARLY_ORDER_PREFIX, isPlanBilling, planChargeCents, planOrderBilling, PLAN_SALES_OPEN, PLANS, LEGACY_PLANS, effectiveWeeklyAllowance, hasActivePlan, hasUnlimitedPlan, hasAllModelAccess, hasLegacyAllowance, LEGACY_MODEL_IDS, requiresSubscription, parsePromo, planById } from "./aiPlans.ts";
import { activeCampaign, startCampaign } from "./usageCampaign.ts";
import { MODEL_FEEDBACK_CATEGORIES, type ModelRequestOutcome, type ModelRequestRecord, type ModelRequestSource } from "./tagflowReportTypes.ts";
import { completeModelReport, parseReportRange } from "./tagflowReports.ts";
import { isSubmissionId, planApproval, submissionKeyId, type ProviderModelStore } from "./providerModels.ts";
import { adNetworkEncryptionKeys, decryptAdNetworkKey } from "./adNetworkCrypto.ts";
import { AUDIENCE_ROLES, AUDIENCE_EXPERIENCE, DECLARED_USES, AI_PERSONAS, audienceChoice, audienceCountry, observedUse, type ModelAudienceProfile } from "./modelAudience.ts";

export interface TagflowOptions {
  modelMetadata?: boolean;
  priority?: RequestPriority;
  store: Store;
  verifier: TokenVerifier;
  clock: Clock;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  country?: (request: Request) => string | undefined;
  /** The key connections are hashed under for the abuse guard (abuse.ts); absent: its default. */
  connectionKey?: () => string;
  /** Dodo checkout for AI tokens; missing answers "not configured". */
  payments?: PaymentProvider;
  /** Where Dodo returns the browser after paying for tokens. */
  siteOrigin?: string;
  /** Saves provider keys as this Worker's Cloudflare secrets from the admin panel. */
  workerSecrets?: WorkerSecrets;
  /** The waits before retrying a provider's 429; tests pass zeros. */
  rateLimitWaitsMs?: readonly number[];
  /** Overrides for the relay's clocks; tests use short ones. */
  timeouts?: Partial<{ firstMs: number; idleMs: number; maxMs: number }>;
  /** Answer from another included model when the chosen one is overloaded. On unless false. */
  fallback?: boolean;
  /** Reads an account's live verification state and sends Firebase's verification email. */
  identity?: AccountIdentity;
  emailProof?: AccountEmailProof;
  /** Models providers submitted on /providers/models, approved here (providerModels.ts). */
  providerModels?: ProviderModelStore;
  /** Sell plans and credit packs. Defaults to PLAN_SALES_OPEN / PACKS_ON_SALE (both closed); tests open them. */
  salesOpen?: boolean;
  /** Keys that decrypt a submission's API key; defaults to the ad network keys. */
  encryptionKeys?: () => readonly string[];
}

/** Two retries of a provider's rate limit when no other included model can answer, then the person hears about it. */
export const UPSTREAM_RATE_LIMIT_WAITS_MS: readonly number[] = [700, 1600];

/**
 * Which models are overloaded right now, as this isolate has seen it.
 *
 * On 2026-10-20 one included model's provider refused 84-90% of requests with 429 for four
 * hours while the other three models answered normally. Retrying the refused model does not
 * help when the provider is saturated - it only makes every person wait two more seconds to be
 * refused - so three refusals in a row (each already retried) put a model on a one-minute
 * cooldown. While it cools, its requests go straight to a healthy included model; one answer
 * clears the strikes. Per isolate is enough: each isolate learns within three requests, and a
 * model that recovers is tried again within a minute everywhere.
 */
/** Waiting for a provider to start answering; then silence allowed mid-stream; then the longest any answer may run. */
/** How many times a stream that failed before its first token is asked again. */
export const STREAM_RESTARTS = 2;
export const RELAY_TIMEOUTS = { firstMs: 180_000, idleMs: 120_000, maxMs: 1_200_000 } as const;

/** Unpaid token checkouts one account may open in `CHECKOUT_WINDOW_MS`. */
export const CHECKOUTS_PER_WINDOW = 5;
export const CHECKOUT_WINDOW_MS = 600_000;

/** How soon the gate may send the same account another verification link. */
export const VERIFICATION_RESEND_MS = 3_600_000;
/** A provider refusal is not a delivered email. Keep retries bounded without an hour-long lockout. */
export const VERIFICATION_FAILURE_RETRY_MS = 60_000;

export const MODEL_COOLDOWN_STRIKES = 3;
export const MODEL_COOLDOWN_MS = 60_000;
export function createModelHealth(): { strike(id: string, now: number): void; answered(id: string): void; cooling(id: string, now: number): boolean } {
  const health = new Map<string, { strikes: number; until: number }>();
  return {
    strike(id, now) {
      const entry = health.get(id) ?? { strikes: 0, until: 0 };
      entry.strikes += 1;
      if (entry.strikes >= MODEL_COOLDOWN_STRIKES) { entry.until = now + MODEL_COOLDOWN_MS; entry.strikes = 0; }
      health.set(id, entry);
    },
    answered(id) { health.delete(id); },
    cooling(id, now) { return (health.get(id)?.until ?? 0) > now; },
  };
}

export function isTagflowPath(path: string): boolean {
  if (path === "/v1/ai/account/verify-email") return true;
  if (path === "/v1/ai/account/verification") return true;
  return path === "/v1/ai/tagflow/config" || path === "/v1/ai/buck" || path === "/v1/ai/tagflow/usage" || path === "/v1/ai/tagflow/chat/completions" ||
    path === "/v1/ai/tagflow/feedback" || path === "/v1/ai/tagflow/audience" || path === "/v1/admin/tagflow/reports" ||
    path === "/v1/admin/tagflow" || path === "/v1/admin/tagflow/usage" || path === "/v1/admin/tagflow/keys" || path === "/v1/admin/tagflow/heabsy-models" || path === "/v1/admin/tagflow/submissions" || path === "/v1/admin/tagflow/submissions/decide" || path === "/v1/admin/tagflow/submissions/test" || /^\/v1\/admin\/tagflow\/users\/[^/]+$/.test(path) ||
    path === "/v1/ai/plans/checkout" || path === "/v1/ai/plans/portal" || path === "/v1/ai/promo/redeem" || path === "/v1/ai/promo/model" || path === "/v1/ai/invites" || path === "/v1/ai/invites/redeem" ||
    ["reset", "boost", "gift", "promo", "subscriptions", "end-renewals", "campaign", "offer", "model-promo", "verification-test"].some((route) => path === `/v1/admin/ai-plans/${route}`) ||
    path === "/v1/ai/wallet" || path === "/v1/ai/wallet/checkout" || path === "/v1/ai/tokens/checkout" || path === "/v1/ai/tokens/orders" || path === "/v1/admin/ai-tokens/grant" || path === "/v1/admin/ai-tokens/sales" || path === "/v1/admin/ai-wallet/sales";
}

/** Tokens are no longer a limit; credits are. Passed where the stores still compare a day's tokens. */
const NO_TOKEN_LIMIT = 9_000_000_000_000_000;
/**
 * Where a model sits in the published list, which every editor shows as sent: free ones first,
 * then those paid from daily credits, then dollar-wallet ones. Ties keep the admin's order.
 */
const listRank = (model: TagflowModel): number => isFreeModel(model) || isSponsoredTagflow(model) ? 0 : model.billing !== "wallet" ? 1 : 2;
/** A model's first day in ADCode, from its config or the catalogue's record, when known. */
const releaseOf = (model: TagflowModel): { releaseDate?: string } => {
  const date = model.releaseDate ?? HEABSY_RELEASE_DATES[model.id];
  return date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { releaseDate: date } : {};
};
/** Below this a balance cannot pay for a typical agent step, so it is treated as spent for the day. */
const NEAR_EMPTY_UNITS = 5 * CREDIT_UNITS;
const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === "object" && raw !== null && !Array.isArray(raw);
const count = (raw: unknown): raw is number => typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0 && raw <= 100_000_000;
const bytes = (text: string): number => Buffer.byteLength(text, "utf8");

async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > 8_000_000) throw new Error("body-too-large");
  const reader = request.body?.getReader();
  if (reader === undefined) throw new SyntaxError("missing-body");
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 8_000_000) { await reader.cancel(); throw new Error("body-too-large"); }
      chunks.push(chunk.value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

/** The running free model promotion as one account sees it, or null when none runs or storage lacks it. */
async function promoForAccount(store: TagflowStore, config: TagflowConfig, uid: string, now: number): Promise<PublicModelPromo | null> {
  const promo = activeModelPromo(config.modelPromo, now);
  if (promo === null || store.modelPromoStats === undefined || store.getModelPromoClaim === undefined) return null;
  const [stats, claim] = await Promise.all([store.modelPromoStats(promo.id), store.getModelPromoClaim(promo.id, uid, now)]);
  return publicModelPromo(promo, new Map(config.models.map((model) => [model.id, model.name])), stats.claims, claim);
}

/** Unknown options cannot bypass pricing with n, images or token-limit aliases. */
type ChatBody = { body: Record<string, unknown>; model: TagflowModel; input: number; output: number; contextInput: number }
  | { error: { status: number; code: string; message: string }; contextInput?: number; output?: number };

/**
 * The most turns one request may carry. Tokens are the real limit and are checked below; this
 * only bounds parsing. It was 1,000, which long agent sessions (each tool call is two turns)
 * passed while still well inside the model's context.
 */
export const MAX_CHAT_MESSAGES = 4000;

/** A message whose content is only text parts, as the same message with one string. */
function flattenTextParts(message: unknown): unknown {
  if (!isRecord(message) || !Array.isArray(message["content"])) return message;
  const parts = message["content"];
  if (parts.length === 0 || !parts.every((part) => isRecord(part) && part["type"] === "text" && typeof part["text"] === "string")) return message;
  return { ...message, content: parts.map((part) => (part as { text: string }).text).join("") };
}

function chatBody(request: unknown, config: TagflowConfig): ChatBody {
  const invalid = (code: string, message: string, status = 400): ChatBody => ({ error: { status, code, message } });
  if (!isRecord(request) || Object.keys(request).some((key) => !["model", "messages", "tools", "tool_choice", "stream", "stream_options", "max_tokens", "max_completion_tokens", "reasoning_effort"].includes(key))) return invalid("bad-request", "Send a supported chat request.");
  let raw: Record<string, unknown> = request;
  const model = config.models.find((one) => one.id === raw["model"] && one.enabled !== false);
  if (model === undefined) return invalid("model-unavailable", "This model is not available in included AI. Choose another offered model.");
  if (Array.isArray(raw["messages"]) && raw["messages"].some((message) => isRecord(message) && Array.isArray(message["content"]) && message["content"].some((part) => isRecord(part) && (part["type"] === "image_url" || part["type"] === "image")))) {
    return invalid("images-not-supported", "Included AI cannot read image attachments. Choose a model that supports images, or start a text-only conversation.");
  }
  if (model.billing === "wallet" && Array.isArray(raw["tools"]) && raw["tools"].some(tool=>!isRecord(tool) || tool["type"]!=="function" || Object.keys(tool).some(k=>!["type","function"].includes(k)) || !isRecord(tool["function"]) || Object.keys(tool["function"]).some(k=>!["name","description","parameters","strict"].includes(k)))) return invalid("unsupported-paid-tool","Paid models support client-run function tools. Provider-hosted tools and custom cache controls are not included in these prices.");
  if (model.billing === "wallet" && Array.isArray(raw["messages"]) && raw["messages"].some(message=>isRecord(message) && message["cache_control"]!==undefined)) return invalid("unsupported-paid-cache","Use the provider's standard cache settings for paid models.");
  if (Array.isArray(raw["messages"]) && raw["messages"].length > MAX_CHAT_MESSAGES) return invalid("too-many-messages", `This conversation has ${raw["messages"].length} messages, more than the ${MAX_CHAT_MESSAGES} included AI reads at once. Compact the conversation or start a fresh one; your files are unchanged.`, 413);
  // Text sent as a list of text parts is the same text: OpenCode and other OpenAI-style clients send
  // system and user turns that way, and refusing it ended their sessions with "could not read this
  // conversation" (reports 11 Nov; 6-33 a day). Pictures were refused above; anything else still is.
  if (Array.isArray(raw["messages"])) raw = { ...raw, messages: raw["messages"].map(flattenTextParts) };
  const readable = (message: unknown): boolean => isRecord(message) && ["system", "user", "assistant", "tool"].includes(String(message["role"])) &&
    (typeof message["content"] === "string" || message["role"] === "assistant" && (message["content"] === null || message["content"] === undefined && Array.isArray(message["tool_calls"])));
  if (!Array.isArray(raw["messages"]) || raw["messages"].length === 0 || !raw["messages"].every(readable)) return invalid("invalid-messages", "Included AI could not read this conversation's message format. Start a fresh conversation, or switch model.");
  if (raw["tools"] !== undefined && (!Array.isArray(raw["tools"]) || raw["tools"].length > 100)) return invalid("bad-request", "Send a supported tool list.");
  if (raw["stream"] !== undefined && typeof raw["stream"] !== "boolean") return invalid("bad-request", "Send a valid stream option.");
  if (raw["max_tokens"] !== undefined && raw["max_completion_tokens"] !== undefined) return invalid("bad-request", "Send one output token limit.");
  const requested = raw["max_tokens"] ?? raw["max_completion_tokens"] ?? config.maxOutputTokens;
  if (!count(requested) || requested === 0) return invalid("bad-request", "Choose a positive output token limit.");
  const requestedOutput = Math.min(requested, config.maxOutputTokens, model.maxOutput);
  const inputBytes = bytes(JSON.stringify({ messages: raw["messages"], tools: raw["tools"] ?? [] }));
  const framing = raw["messages"].length * 16 + 256;
  // Use the same token estimate for context checks and allowance reservations.
  // UTF-8 bytes account for non-ASCII text; bytes themselves are not tokens.
  // Provider-reported counts replace this estimate when the request finishes.
  const contextInput = Math.ceil(inputBytes / 3) + framing;
  // A maximum reply is a ceiling, not space every reply must occupy. Keep enough room
  // to answer, then lower that ceiling when history fits but the full reply would not.
  const inputLimit = Math.max(0, Math.min(config.maxInputTokens, model.contextWindow - Math.min(requestedOutput, 1024)));
  if (contextInput > inputLimit) return { error: { code: "context-length", message: `This request is too large for included AI. Estimated input tokens: Limit ${inputLimit}, Requested ${contextInput}. Compact the conversation, start fresh, or choose a model with more room.`, status: 413 }, contextInput, output: requestedOutput };
  const output = Math.min(requestedOutput, model.contextWindow - contextInput);
  const input = contextInput;
  const body: Record<string, unknown> = { ...raw, max_tokens: output, stream: raw["stream"] !== false };
  delete body["max_completion_tokens"];
  if (body["stream"]) body["stream_options"] = { include_usage: true };
  else delete body["stream_options"];
  return { body, model, input, output, contextInput };
}

/** Observe counts in bounded memory; never persist prompt or response text. */
class UsageObserver {
  private readonly onOutput: () => void;
  constructor(onOutput: () => void = () => undefined) { this.onOutput = onOutput; }
  private pending = "";
  private decoder = new TextDecoder();
  /** A fresh upstream attempt: drop the half-read frame of the one that failed. */
  restart(): void { this.pending = ""; this.decoder = new TextDecoder(); this.completed = false; this.finishReason = null; }
  reported: { input: number; output: number } | null = null;
  cachedInput = 0;
  /** Whether the provider said how much input came from its cache at all (zero is an answer; silence is not). */
  cacheReported = false;
  cacheWritten = 0;
  providerCost: number | undefined;
  outputBytes = 0;
  completed = false;
  finishReason: string | null = null;
  readonly toolCalls = new Set<string>();
  push(chunk: Uint8Array): Uint8Array | null {
    this.pending += this.decoder.decode(chunk, { stream: true });
    let output = "";
    let boundary: RegExpMatchArray | null;
    while ((boundary = /\r?\n\r?\n/.exec(this.pending)) !== null) {
      const frame = this.pending.slice(0, boundary.index);
      this.pending = this.pending.slice(boundary.index! + boundary[0].length);
      const data = frame.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
      if (data === "[DONE]") this.completed = true;
      else if (data !== "") {
        if (bytes(data) > 1_000_000) throw new Error("upstream-event-too-large");
        // Wait for a complete event before forwarding; an upstream error must never leak
        // credentials even if its JSON arrives in several network chunks.
        let raw: unknown;
        try { raw = JSON.parse(data); } catch { throw new Error("Invalid Tagflow event"); }
        if (!isRecord(raw) || raw["error"] !== undefined) throw new Error("Tagflow stream error");
        this.observe(raw);
      }
      output += `${frame}\n\n`;
    }
    if (this.pending.length > 1_000_000) throw new Error("upstream-event-too-large");
    return output === "" ? null : new TextEncoder().encode(output);
  }
  /** Some compatible providers close after their last data line without an empty line. */
  finish(): Uint8Array | null {
    this.pending += this.decoder.decode();
    if (this.pending.trim() === "") return null;
    // Reuse exactly the same JSON/error/size checks as an ordinary complete frame.
    // The caller still requires [DONE] or finish_reason; EOF alone is never success.
    return this.push(new Uint8Array([10, 10]));
  }
  observe(raw: unknown): void {
    if (!isRecord(raw)) return;
    const groq = raw["x_groq"];
    const usage = raw["usage"] ?? (isRecord(groq) ? groq["usage"] : undefined);
    if (isRecord(usage) && count(usage["prompt_tokens"]) && count(usage["completion_tokens"])) {
      this.reported = { input: usage["prompt_tokens"], output: usage["completion_tokens"] };
      const details = usage["prompt_tokens_details"];
      if (isRecord(details) && count(details["cache_write_tokens"])) this.cacheWritten = Math.min(usage["prompt_tokens"],details["cache_write_tokens"]);
      if (isRecord(details) && count(details["cached_tokens"])) { this.cachedInput = Math.min(usage["prompt_tokens"], details["cached_tokens"]); this.cacheReported = true; }
      else if (count(usage["prompt_cache_hit_tokens"])) { this.cachedInput = Math.min(usage["prompt_tokens"],usage["prompt_cache_hit_tokens"]); this.cacheReported = true; }
      if (typeof usage["cost"] === "number" && Number.isFinite(usage["cost"]) && usage["cost"] >= 0 && usage["cost"] <= 100) this.providerCost = usage["cost"];
    }
    if (Array.isArray(raw["choices"])) for (const choice of raw["choices"]) {
      if (!isRecord(choice)) continue;
      if (choice["finish_reason"] !== undefined && choice["finish_reason"] !== null) {
        const reason = choice["finish_reason"];
        if (typeof reason !== "string" || !["stop", "length", "tool_calls", "function_call", "content_filter", "refusal"].includes(reason)) throw new Error("Invalid Tagflow completion reason");
        this.completed = true;
        this.finishReason = reason === "content_filter" ? "refusal" : reason;
      }
      const delta = choice["delta"] ?? choice["message"];
      if (isRecord(delta)) {
        // Count generated text, not SSE/JSON envelopes repeated on every chunk.
        for (const field of ["content", "reasoning_content", "reasoning"]) {
          if (typeof delta[field] === "string") this.outputBytes += bytes(delta[field]);
        }
        const calls = delta["tool_calls"];
        if (typeof delta["content"] === "string" && delta["content"].length > 0 || Array.isArray(calls) && calls.length > 0 || isRecord(delta["function_call"])) this.onOutput();
        if (Array.isArray(calls)) for (const call of calls) if (isRecord(call)) {
          this.toolCalls.add(`${String(choice["index"] ?? 0)}:${String(call["index"] ?? call["id"] ?? 0)}`);
          this.observeFunction(call["function"]);
        }
        if (isRecord(delta["function_call"])) { this.toolCalls.add("legacy-function"); this.observeFunction(delta["function_call"]); }
      }
    }
  }
  private observeFunction(raw: unknown): void {
    if (!isRecord(raw)) return;
    for (const field of ["name", "arguments"]) if (typeof raw[field] === "string") this.outputBytes += bytes(raw[field]);
  }
}

/** One per isolate: an account and connection are written once, not on every request (abuse.ts). */
const noteConnection = createConnectionNoter();

export function createTagflowHandler(deps: TagflowOptions): (request: Request) => Promise<Response | null> {
  const syncContexts = createProviderContextSync(deps.fetchImpl ?? fetch);
  if (!deps.priority) return createTagflowCore(deps, createModelHealth(), syncContexts);
  const priority=deps.priority, health=createModelHealth();
  return async request=>{
    let lease: PriorityLease | null=null;
    try {
      const response=await createTagflowCore({ ...deps, priority:{ acquire:async input=>{
        if(lease) { await (lease as PriorityLease).release().catch(()=>{}); lease=null; }
        const reserved=await priority.acquire(input); lease=reserved; return reserved;
      } } },health,syncContexts)(request);
      if(!response) { if(lease) await (lease as PriorityLease).release().catch(()=>{}); return null; }
      return lease ? releaseWithResponse(response,lease) : response;
    } catch(error) { if(lease) await (lease as PriorityLease).release().catch(()=>{}); throw error; }
  };
}
function createTagflowCore(deps: TagflowOptions, health = createModelHealth(), syncContexts = createProviderContextSync(deps.fetchImpl ?? fetch)): (request: Request) => Promise<Response | null> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const connectionKey = deps.connectionKey ?? defaultConnectionKey;
  const secrets = deps.workerSecrets ?? createWorkerSecrets();
  // A custom provider's secret name is derived from its ID inside its own namespace, so a
  // saved configuration can never name another server secret.
  const providerKey = (config: TagflowConfig, id: IncludedProviderId): string => {
    if (id === "tagflow") return (deps.apiKey ?? process.env["TAGFLOW_API_KEY"] ?? process.env["tagflow-api"] ?? "").trim();
    const connection = includedProvider(id, config.providers);
    return connection === undefined ? "" : (process.env[connection.secretName] ?? "").trim();
  };
  const connections = (config: TagflowConfig) => providerConnections(config.providers).map((provider) => ({ ...provider, configured: providerKey(config, provider.id).length > 0 }));
  const defaultKeyConfigured = (config: TagflowConfig): boolean => {
    const model = config.models.find((one) => one.id === config.defaultModel);
    return model !== undefined && providerKey(config, modelProvider(model)).length > 0;
  };
  /**
   * Where a parsed request goes: its model's provider, address and key, or null when the model
   * cannot be served (no key, or an address that is not allowed). Shared by the chosen model and
   * any fallback, so a fallback passes exactly the checks the chosen model did.
   */
  const target = (config: TagflowConfig, parsed: Extract<ChatBody, { model: TagflowModel }>, signal: AbortSignal): { providerId: IncludedProviderId; send: () => Promise<Response> } | null => {
    const providerId = modelProvider(parsed.model);
    const connection = includedProvider(providerId, config.providers);
    const apiKey = providerKey(config, providerId);
    const baseUrl = providerId === "tagflow" ? config.baseUrl : connection?.baseUrl ?? "";
    if (connection === undefined || apiKey.length === 0 || (providerId === "tagflow" ? !isTagflowUrl(baseUrl) : connection.custom && !isCustomProviderUrl(baseUrl))) return null;
    parsed.body["model"] = parsed.model.upstreamModel ?? parsed.model.id;
    if (parsed.model.billing === "wallet" && providerId === "openrouter") {
      // Route only to providers inside the advertised price ceiling. Server tool products,
      // plugins, service tiers and parallel completions cannot be supplied by a client.
      const inputCeiling = bytes(JSON.stringify({messages:parsed.body["messages"],tools:parsed.body["tools"] ?? []})) + (Array.isArray(parsed.body["messages"]) ? parsed.body["messages"].length * 16 : 0) + 256;
      const rates = walletRates(parsed.model,deps.clock.now(),inputCeiling);
      parsed.body["provider"] = { require_parameters: true, max_price: { prompt: rates.inputPrice, completion: rates.outputPrice } };
      parsed.body["usage"] = { include: true };
    }
    if (connection.outputTokenField === "max_completion_tokens" || providerId === "openai") {
      parsed.body["max_completion_tokens"] = parsed.output;
      delete parsed.body["max_tokens"];
    }
    // Built-in providers have fixed hosts, Tagflow stays on its domain, and custom hosts are
    // public HTTPS addresses only an administrator can register. Redirects are refused, so a
    // credential cannot travel to another host.
    const keyHeader: Record<string, string> = connection.authentication === "bearer" ? { authorization: `Bearer ${apiKey}` } : { [connection.authentication]: apiKey };
    const fetchImpl = deps.fetchImpl ?? fetch;
    return { providerId, send: () => fetchImpl(`${baseUrl}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", ...keyHeader }, body: JSON.stringify(parsed.body), redirect: "manual", signal }) };
  };
  /**
   * A healthy included model to answer instead, in the administrator's own model order: offered,
   * not cooling, never at a higher credit rate than the person chose (they are never charged more
   * than they agreed to), and able to take this exact request - the same validation, context
   * check and output cap the chosen model passed.
   */
  const fallbackFor = (config: TagflowConfig, raw: Record<string, unknown>, chosen: Extract<ChatBody, { model: TagflowModel }>, maxRate: number, signal: AbortSignal, now: number) => {
    if (chosen.model.billing === "wallet") return null;
    if (deps.fallback === false) return null;
    // The same request with the same output ceiling, so the answer fits the reservation made for it.
    const { max_completion_tokens: _unused, ...rest } = raw;
    for (const model of config.models) {
      if (model.billing === "wallet") continue;
      // Public models cannot route a free account into a subscription-only provider.
      if (requiresSubscription(model) && !requiresSubscription(chosen.model)) continue;
      // A fallback may use a shared token hold only when the chosen model reserved one.
      if (model.id === chosen.model.id || model.enabled === false || health.cooling(model.id, now) || modelCreditRate(model, config) > maxRate || (isPaidModel(model, config.paid) && !isPaidModel(chosen.model, config.paid))) continue;
      const parsed = chatBody({ ...rest, model: model.id, max_tokens: chosen.output }, config);
      if ("error" in parsed) continue;
      const route = target(config, parsed, signal);
      if (config.paid?.accounting === "cost-v1" && includedCharge(model, parsed.input, parsed.output) > includedCharge(chosen.model, chosen.input, chosen.output)) continue;
      if (route !== null) return { parsed, route };
    }
    return null;
  };
  return async (request) => {
    const url = new URL(request.url);
    if (!isTagflowPath(url.pathname)) return null;
    if (url.pathname === "/v1/ai/account/verify-email" && request.method !== "OPTIONS") return deps.emailProof ? deps.emailProof.handle(request) : new Response("Email verification is temporarily unavailable.",{status:503,headers:{"cache-control":"no-store"}});
    if (url.pathname === "/v1/ai/account/verification" && request.method !== "OPTIONS") return accountVerification(request, deps);
    const headers: Record<string,string> = { ...corsHeaders(request.headers.get("origin") ?? undefined), "cache-control": "no-store" };
    const json = (status: number, value: unknown, extra: Record<string, string> = {}): Response => new Response(JSON.stringify(value), { status, headers: { ...headers, "content-type": "application/json", ...extra } });
    const fail = (status: number, code: string, message: string, extra: Record<string, string> = {}, recovery: { retryable: boolean; resetsAt?: number; buyUrl?: string } | null = null): Response => json(status, { error: { code, message, ...recovery } }, extra);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    let metric: ModelRequestRecord | null = null;
    let metricFinished = false;
    // Telemetry never holds up an answer: the "pending" row goes out alongside the provider
    // call, not before it. Writes are chained, so a slow early write can never land after -
    // and overwrite - the finished record of the same request.
    let metricWrites: Promise<void> = Promise.resolve();
    const writeMetric = (): Promise<void> => {
      if (metric === null) return metricWrites;
      const snapshot = { ...metric };
      metricWrites = metricWrites.then(() => deps.store.putModelRequest(snapshot)).catch(() => { console.warn("Included AI telemetry write failed"); });
      return metricWrites;
    };
    const finishMetric = async (outcome: ModelRequestOutcome, code: string | null = null): Promise<void> => {
      if (metric === null || metricFinished) return;
      metricFinished = true;
      metric.finishedAt ??= deps.clock.now();
      metric.outcome = outcome; metric.errorCode = code;
      metric.durationMs = metric.providerStartedAt === null ? null : Math.max(0,metric.finishedAt-metric.providerStartedAt);
      await writeMetric();
    };
    /**
     * Free AI needs a verified email - and the refusal used to be a dead end. GitHub and
     * email/password sign-ins arrive unverified, and nothing in the desktop or on the website sent
     * a verification link: on 2026-10-20, 11 of 15 people who reported "Sign in to use free AI"
     * were signed in and stuck. Now the gate (1) reads the account's live state, so someone who has
     * just opened the link is let straight in, and (2) otherwise has Firebase email them a link, at
     * most once an hour, and says where it went. Null means the person may continue.
     */
    const verificationRefusal = async (user: UserRecord | null, uid: string, idToken: string | null): Promise<Response | null> => {
      const live = idToken !== null && deps.identity !== undefined ? await deps.identity.lookup(idToken) : null;
      if (user !== null && live?.emailVerified === true && live.email !== null) {
        await deps.store.putUser({ ...user, email: live.email, emailVerified: true });
        return null;
      }
      const email = live?.email ?? user?.email ?? null;
      // Signed in, but neither the account nor its sign-in provider shared an address. "Sign in" sent
      // these users in circles (reports 1 November 2026); say what is actually missing.
      if (email === null) return fail(403, "verify-account", user?.linkedAt === undefined ? "Sign in to use included AI - it takes a few seconds and no API key is needed." : "Your sign-in did not share an email address, so there is nowhere to send a verification link. Add an email in Account - it stays on this same account. Until then, your own API key or an installed coding CLI works without one.");
      // Confirmation runs on another isolate; bypass the ordinary user cache at this gate.
      if (await deps.emailProof?.isVerified?.(uid,email)) {
        if (user) await deps.store.putUser({...user,email,emailVerified:true});
        return null;
      }
      // Throwaway inboxes, and too many links or new accounts from one connection (abuse.ts).
      const gate = await verificationGate({ store: deps.store, uid, email, ip: requestIp(request.headers), key: connectionKey(), now: deps.clock.now() });
      if (gate !== null) return fail(gate.status, gate.code, gate.message, gate.retryAfter > 0 ? { "retry-after": String(gate.retryAfter) } : {});
      const identity = deps.identity;
      const claimedAt = deps.clock.now();
      const claimed = idToken !== null && identity !== undefined && await deps.store.claimVerificationSend(uid, claimedAt, VERIFICATION_RESEND_MS);
      let sent = false;
      if (claimed && idToken !== null && identity !== undefined) {
        try { sent = deps.emailProof ? await deps.emailProof.send(uid,email,claimedAt) : await identity.sendVerification(idToken); } catch { /* Delivery failed; retain the account verification requirement. */ }
        if (!sent) await deps.store.retryFailedVerificationSend(uid, claimedAt, VERIFICATION_FAILURE_RETRY_MS, VERIFICATION_RESEND_MS);
      }
      return fail(403, "verify-account", sent
        ? `Free AI needs a verified email. We sent a verification link to ${email} - open it, then send your message again. No API key is needed.`
        : claimed
          ? `Free AI needs a verified email, and the verification email to ${email} could not be sent just now. Try again in about a minute. Opening an ADCode verification link verifies this account; GitHub's own email verification is a separate step.`
          : `Free AI needs a verified email. If you received an ADCode verification link at ${email}, open it and try again. Check spam or junk too. Successful sends are limited to one per hour; failed sends can be retried after about a minute.`);
    };
    // Buck's question is read before anything that can fail, so a storage outage still gets one of his own answers.
    const buckQuestion = url.pathname === "/v1/ai/buck" && request.method === "POST" ? parseBuckRequest(await readJson(request).catch(() => null)) : undefined;
    try {
      const saved = await deps.store.getTagflowConfig();
      let config = parseTagflowConfig(saved?.config ?? DEFAULT_TAGFLOW_CONFIG);
      if (config === null) return fail(503, "unavailable", "Included AI is unavailable. Try another connected model.");
      if (deps.modelMetadata && !url.pathname.startsWith("/v1/admin/")) config = await syncContexts(config, id => providerKey(config!,id), deps.clock.now());
      const offeredModels = config.models.filter((model) => !(config.paid?.accounting === "cost-v1" && model.billing !== "wallet" && !isSponsoredTagflow(model) && (model.inputPrice <= 0 || model.outputPrice <= 0)) && model.enabled !== false && providerKey(config, modelProvider(model)).length > 0);
      const available = config.enabled && offeredModels.length > 0;
      const day = new Date(deps.clock.now()).toISOString().slice(0, 10);
      const resetsAt = Date.parse(`${day}T00:00:00Z`) + 86_400_000;
      const remainingDay = { "retry-after": String(Math.max(1, Math.ceil((resetsAt - deps.clock.now()) / 1000))) };
      // Every listed paid price: the markup, less a running price offer. Charges use the same percent.
      const priceFactor = walletPriceFactor(offerDiscount(config.offer, deps.clock.now()));
      if (url.pathname === "/v1/ai/tagflow/config" && request.method === "GET") {
        // Whether Dodo's products really match each plan's price and interval (the checkout preflight, read-only and
        // cached a minute). Yearly is offered only when all three yearly products pass, so a wrong id hides it instead of failing at checkout.
        const salesOpen = deps.salesOpen ?? PLAN_SALES_OPEN;
        const productReady = async (product: Parameters<NonNullable<PaymentProvider["canCreateCheckout"]>>[0]): Promise<boolean> => { try { return deps.payments?.hasProduct?.(product) === true && await deps.payments.canCreateCheckout?.(product) === true; } catch { return false; } };
        const onSale = PLANS.filter((plan) => plan.onSale);
        const [plansReady, yearlyReady] = salesOpen && config.paid?.accounting === "cost-v1"
          ? await Promise.all([Promise.all(onSale.map((plan) => productReady(`plan-${plan.id}` as const))), Promise.all(onSale.filter((plan) => plan.yearlyCents !== undefined).map((plan) => productReady(`plan-${plan.id}-year` as YearlyPlanProduct)))]).then(([month, year]) => [month.length > 0 && month.every(Boolean), year.length > 0 && year.every(Boolean)])
          : [false, false];
        return json(200, { available, defaultModel: offeredModels.some((model) => model.id === config.defaultModel) ? config.defaultModel : offeredModels[0]?.id ?? config.defaultModel, models: available ? [...offeredModels].sort((a, b) => listRank(a) - listRank(b)).map((model) => ({ id: model.id, name: model.billing === "wallet" ? `${model.name} · Paid credits` : model.name, ...releaseOf(model), providerName: includedProvider(modelProvider(model), config.providers)?.name ?? "Included AI", contextWindow: Math.min(model.contextWindow, config.maxInputTokens), maxOutput: Math.min(model.maxOutput, config.maxOutputTokens), creditRate: isFreeModel(model) ? 0 : config.paid?.accounting === "cost-v1" ? Math.max(model.inputPrice, model.outputPrice) : modelCreditRate(model, config), ...(config.paid?.accounting === "cost-v1" && model.billing !== "wallet" ? { inputCreditsPer1k: isFreeModel(model) ? 0 : model.inputPrice, outputCreditsPer1k: isFreeModel(model) ? 0 : model.outputPrice, cacheCreditsPer1k: isFreeModel(model) ? 0 : model.cacheInputPrice ?? model.inputPrice } : {}), paid: model.billing === "wallet" || isPaidModel(model, config.paid), subscriptionRequired: requiresSubscription(model), ...(model.billing === "wallet" ? { billing: "wallet", inputPrice: walletRates(model,deps.clock.now()).inputPrice * priceFactor, outputPrice: walletRates(model,deps.clock.now()).outputPrice * priceFactor, cacheInputPrice: (walletRates(model,deps.clock.now()).cacheInputPrice ?? model.inputPrice) * priceFactor } : {}) })) : [], requiresVerifiedAccount: true, unlimited: config.paid?.enabled !== true || activeCampaign(config.campaign, deps.clock.now()) !== null, credits: config.credits ?? DEFAULT_CREDIT_PLAN, paid: { ...(config.paid ?? DEFAULT_PAID_CONFIG), plans: config.paid?.accounting === "cost-v1" ? PLANS : LEGACY_PLANS, plansOnSale: salesOpen, plansReady, yearly: yearlyReady }, campaign: activeCampaign(config.campaign, deps.clock.now()), offer: publicOffer(config.offer, deps.clock.now()) });
      }
      if (url.pathname === "/v1/ai/buck" && request.method === "POST") {
        // Buck, the website mascot: anyone may ask, so it is capped per visitor and per day, and answers from its own knowledge when it cannot ask Tagflow.
        const parsed = buckQuestion ?? null;
        if (parsed === null) return fail(400, "bad-question", `Ask Buck a question of up to ${BUCK_MESSAGE_MAX} characters.`);
        const now = deps.clock.now();
        const fallback = (reason: string) => json(200, { reply: buckFallback(parsed.message), source: "buck", reason });
        const visitor = await visitorKey(request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown");
        if (await deps.store.bumpRequestCount(visitor, Math.floor(now / BUCK_VISITOR_WINDOW_MS) * BUCK_VISITOR_WINDOW_MS) > BUCK_VISITOR_LIMIT) return fallback("visitor-limit");
        if (await deps.store.bumpRequestCount("buck:site", Math.floor(now / 86_400_000) * 86_400_000) > BUCK_DAILY_LIMIT) return fallback("daily-limit");
        const free = offeredModels.filter((one) => isSponsoredTagflow(one) && modelProvider(one) === "tagflow");
        // A flash model answers a short question in seconds; the larger coding model took over 15 s for one sentence.
        const model = free.find((one) => /flash/i.test(`${one.id} ${one.name}`)) ?? free[0];
        const connection = includedProvider("tagflow", config.providers);
        const apiKey = providerKey(config, "tagflow");
        if (!config.enabled || model === undefined || connection === undefined || apiKey.length === 0 || !isTagflowUrl(config.baseUrl)) return fallback("unavailable");
        try {
          const keyHeader: Record<string, string> = connection.authentication === "bearer" ? { authorization: `Bearer ${apiKey}` } : { [connection.authentication]: apiKey };
          const response = await fetchImpl(`${config.baseUrl}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", ...keyHeader }, redirect: "manual", signal: AbortSignal.timeout(25_000),
            body: JSON.stringify({ model: model.upstreamModel ?? model.id, messages: buckMessages(parsed), stream: false, temperature: 0.6, [connection.outputTokenField === "max_completion_tokens" ? "max_completion_tokens" : "max_tokens"]: BUCK_REPLY_MAX_TOKENS }) });
          if (!response.ok) { console.warn("Buck: Tagflow refused", { status: response.status, model: model.id }); return fallback("upstream"); }
          const reply = buckReplyText(await response.json());
          return reply === null ? fallback("empty") : json(200, { reply, source: "tagflow", model: model.name });
        } catch (error) { console.warn("Buck: Tagflow unavailable", { model: model.id, reason: error instanceof Error ? error.name : "unknown" }); return fallback("upstream"); }
      }
      const auth = await authenticate(deps, request.headers.get("authorization") ?? undefined);
      // The relay's own body shape, `{ error: { code, message } }`, so older clients that read
      // `code` still recognise it; the header is what current ones look at (accountBan.ts).
      if (!auth.ok && auth.failure === "account-banned") return fail(403, ACCOUNT_BANNED, bannedMessage(auth.until), BANNED_HEADERS);
      if (!auth.ok) return fail(401, auth.failure, "Sign in to use included AI.");
      if (url.pathname.startsWith("/v1/admin/") && !auth.isAdmin) return fail(403, "not-admin", "Administrator access is required.");
      // Which connection this account uses free AI from, once per isolate, for the abuse scan (abuse.ts).
      await noteConnection(deps.store.abuse, auth.uid, requestIp(request.headers), connectionKey(), deps.clock.now());
      const audit = async (action: string, subjectUid = "*"): Promise<void> => deps.store.writeAudit({ adminUid: auth.uid, action, subjectUid, at: deps.clock.now() });
      if (url.pathname === "/v1/ai/wallet" && request.method === "GET") {
        const models = config.models.filter(m => m.billing === "wallet" && m.enabled !== false).map(m => ({ id: m.id, name: m.name, provider: includedProvider(modelProvider(m),config.providers)?.name ?? "Provider", available: providerKey(config,modelProvider(m)).length > 0, inputPrice: walletRates(m,deps.clock.now()).inputPrice * priceFactor, outputPrice: walletRates(m,deps.clock.now()).outputPrice * priceFactor, cacheInputPrice: (walletRates(m,deps.clock.now()).cacheInputPrice ?? m.inputPrice)*priceFactor, cacheWritePrice:(walletRates(m,deps.clock.now()).cacheWritePrice ?? m.inputPrice)*priceFactor }));
        return json(200, { ...await deps.store.getModelWallet(auth.uid,deps.clock.now()), currency: "USD", offer: publicOffer(config.offer, deps.clock.now()), promo: await promoForAccount(deps.store, config, auth.uid, deps.clock.now()), topupsCents: WALLET_TOPUPS_CENTS, customCents: { min: WALLET_CUSTOM_MIN_CENTS, max: WALLET_CUSTOM_MAX_CENTS }, models, checkoutEnabled: available && models.some(m=>m.available) && !(await deps.store.getTagflowPolicy(auth.uid))?.blocked && await deps.payments?.canCreateCheckout?.("ai-wallet") === true });
      }
      if (url.pathname === "/v1/ai/wallet/checkout" && request.method === "POST") {
        const raw = await readJson(request);
        if (!isRecord(raw) || Object.keys(raw).some(k=>!["priceCents","billingCountry"].includes(k)) || !isWalletAmount(raw["priceCents"]) || typeof raw["billingCountry"] !== "string" || !/^[A-Z]{2}$/.test(raw["billingCountry"])) return fail(400,"bad-topup",`Choose a whole-dollar amount from $${WALLET_CUSTOM_MIN_CENTS/100} to $${(WALLET_CUSTOM_MAX_CENTS/100).toLocaleString("en-US")} and a two-letter billing country.`);
        const user = await deps.store.getUser(auth.uid);
        if (!user?.email || user.emailVerified !== true) { const refusal = await verificationRefusal(user,auth.uid,bearerFrom(request.headers.get("authorization") ?? undefined)); if (refusal) return refusal; }
        if (!user?.email) return fail(400,"missing-email","Add a verified email before buying credits.");
        if ((await deps.store.getTagflowPolicy(auth.uid))?.blocked) return fail(403,"blocked","Paid models are disabled for this account. Contact support before buying more credits.");
        if (!available || !offeredModels.some(m=>m.billing === "wallet") || !deps.payments || await deps.payments.canCreateCheckout?.("ai-wallet") !== true) return fail(503,"not-configured","Paid model credits are being set up. Please try again once a provider is connected.");
        const orderId = WALLET_ORDER_PREFIX + randomUUID().replaceAll("-","");
        const priceCents = raw["priceCents"] as number;
        if (!await deps.store.createWalletOrder({orderId,uid:auth.uid,priceCents,createdAt:deps.clock.now()})) return fail(429,"checkout-limit","Too many checkouts were opened. Try again in ten minutes.");
        const origin = deps.siteOrigin ?? "https://adcode.bluethenics.com";
        const checkout = await deps.payments.createCheckout({orderId,advertiserId:auth.uid,advertiserName:user.displayName ?? "ADCode user",advertiserEmail:user.email,billingCountry:raw["billingCountry"],amountMicros:BigInt(priceCents)*10_000n,returnUrl:`${origin}/ai-tokens?walletOrder=${orderId}#wallet`,cancelUrl:`${origin}/ai-tokens#wallet`,product:"ai-wallet",metadata:{kind:"model-wallet",uid:auth.uid}});
        if (!checkout) return fail(502,"checkout-unavailable","Checkout could not be opened. Please try again shortly.");
        await deps.store.completeWalletOrder(orderId,checkout.sessionId);
        return json(200,{checkoutUrl:checkout.checkoutUrl,orderId});
      }
      if (url.pathname === "/v1/ai/tagflow/audience") {
        if (request.method === "GET") {
          const profile = await deps.store.getModelAudienceProfile(auth.uid);
          return json(200,{ profile: profile === null ? null : { role: profile.role, experience: profile.experience, primaryUse: profile.primaryUse, consent: true } });
        }
        if (request.method === "POST") {
          const raw = await readJson(request);
          if (!isRecord(raw) || Object.keys(raw).some(key => !["role","experience","primaryUse","consent"].includes(key)) || typeof raw["consent"] !== "boolean") return fail(400,"bad-profile","Choose the optional profile fields and sharing preference.");
          if (!raw["consent"]) { await deps.store.deleteModelAudienceProfile(auth.uid); return json(200,{ ok:true, profile:null }); }
          if (!AUDIENCE_ROLES.includes(raw["role"] as never) || !AUDIENCE_EXPERIENCE.includes(raw["experience"] as never) || !DECLARED_USES.includes(raw["primaryUse"] as never)) return fail(400,"bad-profile","Choose a supported role, experience and purpose.");
          await deps.store.putModelAudienceProfile({ uid:auth.uid, role:raw["role"] as ModelAudienceProfile["role"], experience:raw["experience"] as ModelAudienceProfile["experience"], primaryUse:raw["primaryUse"] as ModelAudienceProfile["primaryUse"], updatedAt:deps.clock.now() });
          return json(200,{ ok:true });
        }
      }
      if (url.pathname === "/v1/ai/tokens/orders" && request.method === "GET") {
        const now = deps.clock.now();
        const planState = await deps.store.getAiPlanState(auth.uid, now);
        const costAccount = config.paid?.accounting === "cost-v1" && !hasLegacyAllowance(planState, now);
        const [activity, state, subscription] = await Promise.all([deps.store.listTokenActivity(auth.uid), deps.store.getPaidTokens(auth.uid, costAccount), deps.store.getSubscription(auth.uid)]);
        const allowance = config.paid === undefined ? undefined : { ...config.paid, enabled: config.paid.enabled && !hasUnlimitedPlan(planState, now, costAccount), freeWeeklyTokens: effectiveWeeklyAllowance(planState, config.paid.freeWeeklyTokens, now, costAccount) };
        return json(200, { tokens: { legacyUntil: planState.legacyUntil, accounting: costAccount ? "cost-v1" : undefined, ...tokensView(allowance, state.free, state.balance, now), plan: planState.plan !== null && planState.plan.endsAt > now ? planState.plan : null }, ...activity,
          subscription: subscription === null ? null : { plan: subscription.plan, status: subscription.status, periodEnd: subscription.periodEnd, active: subscription.periodEnd > deps.clock.now() } });
      }
      if (url.pathname === "/v1/ai/plans/checkout" && request.method === "POST") {
        const raw = await readJson(request);
        if (config.paid?.enabled !== true) return json(409, { error: "paid-off" });
        const selected = isRecord(raw) && typeof raw["plan"] === "string" ? planById(raw["plan"]) : null;
        if (!(deps.salesOpen ?? PLAN_SALES_OPEN)) return fail(410, "plans-retired", `Plans are no longer sold. Every model is paid from USD credits now: add them at ${WALLET_URL}.`);
        if (selected === null || !selected.onSale) return json(400, { error: "bad-plan" });
        const billing = isRecord(raw) && raw["billing"] !== undefined ? raw["billing"] : "month";
        if (!isPlanBilling(billing) || planChargeCents(selected, billing) === null) return json(400, { error: "bad-billing" });
        if ((selected.id === "max" || selected.id === "unlimited") && config.paid.accounting !== "cost-v1") return json(409, { error: "not-configured" });
        const country = isRecord(raw) ? raw["billingCountry"] : undefined;
        if (typeof country !== "string" || !/^[A-Z]{2}$/.test(country)) return json(400, { error: "bad-country" });
        const buyer = await deps.store.getUser(auth.uid);
        if (!buyer?.email || buyer.emailVerified !== true) return json(403, { error: "verify-account" });
        if (deps.payments === undefined) return json(503, { error: "not-configured" });
        const now = deps.clock.now();
        const orderId = `${billing === "year" ? YEARLY_ORDER_PREFIX : "aip_"}${randomUUID().replaceAll("-", "")}`;
        const product = billing === "year" ? `plan-${selected.id}-year` as YearlyPlanProduct : `plan-${selected.id}` as const;
        if (await deps.payments.canCreateCheckout?.(product) === false) return json(503, { error: "not-configured" });
        // A database claim, not an isolate-local count: two workers cannot issue two payable subscriptions.
        const claim = await deps.store.claimPlanCheckout(auth.uid, selected.id, country, orderId, now);
        if (claim.status === "subscribed") return json(409, { error: "already-subscribed" });
        if (claim.status === "existing") {
          if (claim.checkout.plan !== selected.id || planOrderBilling(claim.checkout.orderId) !== billing) return json(409, { error: { code: "checkout-exists", message: `You already opened a ${planOrderBilling(claim.checkout.orderId) === "year" ? "yearly" : "monthly"} ${planById(claim.checkout.plan)?.name ?? "plan"} checkout. Choose that plan and billing again to resume it. Wait until the existing checkout expires before choosing a different one.` }, expiresAt: claim.checkout.expiresAt });
          if (claim.checkout.checkoutUrl !== null) return json(200, { orderId: claim.checkout.orderId, checkoutUrl: claim.checkout.checkoutUrl });
          return json(409, { error: { code: "checkout-pending", message: "Your checkout is being prepared or its status is still being confirmed. Try again shortly. If it stays unavailable, contact support before starting another subscription." } }, { "retry-after": "30" });
        }
        const origin = deps.siteOrigin ?? "https://adcode.bluethenics.com";
        const session = await deps.payments.createCheckout({ orderId, product, advertiserId: auth.uid,
          advertiserName: buyer.displayName ?? buyer.email, advertiserEmail: buyer.email, billingCountry: country,
          amountMicros: BigInt(planChargeCents(selected, billing)!) * 10_000n, metadata: { uid: auth.uid, plan: selected.id, billing },
          returnUrl: `${origin}/ai-tokens?plan=${selected.id}&order=${orderId}`, cancelUrl: `${origin}/ai-tokens` });
        // A timeout can happen after Dodo creates a session. Retain the claim until that session expires.
        if (session === null) return json(502, { error: { code: "checkout-pending", message: "We couldn't confirm your checkout. Try again shortly. If it stays unavailable, contact support so we can check it before opening another subscription." } });
        const completed = await deps.store.completePlanCheckout(auth.uid, orderId, session.sessionId, session.checkoutUrl, deps.clock.now());
        if (completed === "subscribed") return json(409, { error: "already-subscribed" });
        if (completed !== "saved") return json(409, { error: { code: "checkout-pending", message: "Your checkout status changed. Refresh your account before trying again." } });
        return json(200, { orderId, checkoutUrl: session.checkoutUrl });
      }
      if (url.pathname === "/v1/ai/plans/portal" && request.method === "POST") {
        const buyer = await deps.store.getUser(auth.uid);
        if (!buyer?.email || buyer.emailVerified !== true) return json(403, { error: "verify-account" });
        const subscription = await deps.store.getSubscription(auth.uid);
        if (!subscription?.customerId) return json(404, { error: "no-subscription" });
        if (deps.payments?.customerPortal === undefined) return json(503, { error: "not-configured" });
        const link = await deps.payments.customerPortal(subscription.customerId, `${deps.siteOrigin ?? "https://adcode.bluethenics.com"}/ai-tokens`);
        return link === null ? json(502, { error: "portal-unavailable" }) : json(200, { link });
      }
      if (url.pathname === "/v1/ai/promo/model" && request.method === "GET") {
        return json(200, { promo: await promoForAccount(deps.store, config, auth.uid, deps.clock.now()) });
      }
      if (url.pathname === "/v1/ai/promo/model" && request.method === "POST") {
        // One free model grant per verified account, while places last. An unverified account is
        // sent the usual verification link first, so the grant cannot be farmed with throwaways.
        const promo = activeModelPromo(config.modelPromo, deps.clock.now());
        if (promo === null || deps.store.claimModelPromo === undefined) return json(404, { error: "no-promo" });
        const user = await deps.store.getUser(auth.uid);
        if (!user?.email || user.emailVerified !== true) { const refusal = await verificationRefusal(user, auth.uid, bearerFrom(request.headers.get("authorization") ?? undefined)); if (refusal) return refusal; }
        if ((await deps.store.getTagflowPolicy(auth.uid))?.blocked) return fail(403, "blocked", "Paid models are disabled for this account.");
        // Farm accounts (throwaway inboxes, catch-all domains, one mailbox many times) are held
        // for review and take no free grant either (earningReview.ts).
        if (isHeld(await reviewAccount({ reviews: deps.store.earningReviews, getUser: (id) => deps.store.getUser(id), now: deps.clock.now() }, auth.uid))) return fail(403, "review", "This account is being reviewed, which usually takes a day. Questions: adcode.bluethenics.com/support.");
        const result = await deps.store.claimModelPromo(promo.id, auth.uid, promo.perUserMicros, promo.maxUsers, deps.clock.now());
        return json(result === "full" ? 410 : 200, { result, promo: await promoForAccount(deps.store, config, auth.uid, deps.clock.now()) });
      }
      if ((url.pathname === "/v1/ai/promo/redeem" || url.pathname === "/v1/ai/invites/redeem") && request.method === "POST") {
        const buyer = await deps.store.getUser(auth.uid);
        if (!buyer?.email || buyer.emailVerified !== true) return json(403, { error: "verify-account" });
        const raw = await readJson(request);
        const code = isRecord(raw) && typeof raw["code"] === "string" ? raw["code"].trim().toUpperCase() : "";
        if (!/^[A-Z0-9]{3,24}$/.test(code)) return json(400, { error: "bad-code" });
        const result = url.pathname === "/v1/ai/promo/redeem" ? await deps.store.redeemPromo(code, auth.uid, deps.clock.now()) : await deps.store.redeemInvite(code, auth.uid, deps.clock.now());
        const status = result === "unknown" ? 404 : result === "expired" || result === "used-up" ? 410 : ["already", "own-code", "has-plan"].includes(result) ? 409 : 200;
        return json(status, { result });
      }
      if (url.pathname === "/v1/ai/invites" && request.method === "GET") {
        const invite = await deps.store.getInvite(auth.uid, deps.clock.now());
        return invite === null ? json(404, { error: "no-invite" }) : json(200, invite);
      }
      if (url.pathname.startsWith("/v1/admin/ai-plans/")) {
        const route = url.pathname.slice("/v1/admin/ai-plans/".length);
        if (request.method === "POST" && route === "verification-test") {
          const token = bearerFrom(request.headers.get("authorization") ?? undefined);
          if (!token || !deps.identity?.testVerification) return json(503, { error: "verification-not-configured" });
          const now = deps.clock.now();
          if (!await deps.store.claimVerificationSend(auth.uid, now, VERIFICATION_RESEND_MS)) return json(429, { error: "verification-cooldown" });
          await audit("test-own-verification-email");
          const result = await deps.identity.testVerification(token);
          if (!result.sent) await deps.store.retryFailedVerificationSend(auth.uid, now, VERIFICATION_FAILURE_RETRY_MS, VERIFICATION_RESEND_MS);
          return json(200, result);
        }
        if (request.method === "GET" && route === "promo") { await audit("read-ai-promos"); return json(200, { promos: await deps.store.listPromos() }); }
        // Plans ended on 6 November 2026: stop every live subscription renewing. Each keeps the
        // period already paid for; the provider's webhook then records cancel_at_period_end.
        if (request.method === "POST" && route === "end-renewals") {
          if (deps.payments?.cancelAtPeriodEnd === undefined) return fail(503, "not-configured", "The payment provider cannot cancel renewals on this server.");
          await audit("end-ai-plan-renewals");
          const now = deps.clock.now();
          const ended: string[] = [], already: string[] = [], failed: string[] = [];
          let after = "";
          for (let page = 0; page < 40; page++) {
            const rows = await deps.store.listActiveSubscriptions(now, after, 100);
            for (const row of rows) {
              if (row.cancelAtPeriodEnd || ["cancelled", "expired", "failed"].includes(row.status)) { already.push(row.subscriptionId); continue; }
              (await deps.payments.cancelAtPeriodEnd(row.subscriptionId) ? ended : failed).push(row.subscriptionId);
            }
            if (rows.length < 100) break;
            after = rows.at(-1)!.subscriptionId;
          }
          return json(200, { ended: ended.length, alreadyEnding: already.length, failed });
        }
        if (request.method === "GET" && route === "subscriptions") {
          const after = url.searchParams.get("after") ?? "";
          if (after.length > 200) return json(400, { error: "bad-cursor" });
          await audit("read-ai-subscriptions");
          const now = deps.clock.now();
          const [plans, rows] = await Promise.all([deps.store.subscriptionSummary(now), deps.store.listActiveSubscriptions(now, after, 51)]);
          const subscriptions = await Promise.all(rows.slice(0, 50).map(async row => {
            const user = await deps.store.getUser(row.uid);
            return { ...row, email: user?.email ?? null, name: user?.displayName ?? null };
          }));
          return json(200, { plans, subscriptions, nextCursor: rows.length > 50 ? subscriptions.at(-1)!.subscriptionId : null });
        }
        if (route === "campaign" && request.method === "GET") { await audit("read-usage-campaign"); return json(200, { campaign: config.campaign ?? null, active: activeCampaign(config.campaign, deps.clock.now()) !== null, now: deps.clock.now() }); }
        if (route === "offer" && request.method === "GET") { await audit("read-price-offer"); return json(200, { offer: config.offer ?? null, active: offerDiscount(config.offer, deps.clock.now()) > 0, now: deps.clock.now() }); }
        if (route === "model-promo" && request.method === "GET") {
          await audit("read-model-promo");
          const promo = config.modelPromo ?? null;
          const stats = promo === null || deps.store.modelPromoStats === undefined ? { claims: 0, spentMicros: 0 } : await deps.store.modelPromoStats(promo.id);
          return json(200, { promo, active: activeModelPromo(config.modelPromo, deps.clock.now()) !== null, ...stats, models: config.models.filter((model) => model.billing === "wallet" && model.enabled !== false).map((model) => ({ id: model.id, name: model.name })), now: deps.clock.now() });
        }
        if (request.method !== "POST" || !["reset", "boost", "gift", "promo", "campaign", "offer", "model-promo"].includes(route)) return json(405, { error: "method" });
        const raw = await readJson(request);
        if (route === "campaign") {
          // Start (name + whole days, beginning now) or stop. Read-modify-write on the one config record.
          const stopping = isRecord(raw) && raw["stop"] === true;
          const started = stopping || !isRecord(raw) ? null : startCampaign(raw["name"], raw["days"], deps.clock.now());
          if (!stopping && started === null) return json(400, { error: "bad-campaign" });
          await audit(stopping ? "stop-usage-campaign" : "start-usage-campaign");
          const { campaign: _previous, ...rest } = config;
          await deps.store.putTagflowConfig({ config: started === null ? rest : { ...rest, campaign: started }, updatedAt: deps.clock.now(), updatedBy: auth.uid });
          return json(200, { campaign: started, active: started !== null });
        }
        if (route === "offer") {
          // Start (name + percent + whole days, beginning now) or stop. Same record as the campaign.
          // Stopping ends the offer now rather than deleting it, so its grace period still covers
          // anyone charged while an offer price is still cached on their screen.
          const stopping = isRecord(raw) && raw["stop"] === true;
          const started = stopping || !isRecord(raw) ? null : startOffer(raw["name"], raw["percent"], raw["days"], deps.clock.now());
          if (!stopping && started === null) return json(400, { error: "bad-offer" });
          await audit(stopping ? "stop-price-offer" : "start-price-offer");
          const { offer: previous, ...rest } = config;
          const offer = started ?? (previous === undefined ? undefined : endOffer(previous, deps.clock.now()));
          await deps.store.putTagflowConfig({ config: offer === undefined ? rest : { ...rest, offer }, updatedAt: deps.clock.now(), updatedBy: auth.uid });
          return json(200, { offer: offer ?? null, active: started !== null });
        }
        if (route === "model-promo") {
          // Start (name, cents per account, accounts, days, models) or stop. Stopping ends it now;
          // a new one is a new pool with its own id, so earlier claims do not count against it.
          const stopping = isRecord(raw) && raw["stop"] === true;
          const wallet = config.models.filter((model) => model.billing === "wallet" && model.enabled !== false).map((model) => model.id);
          const started = stopping ? null : startModelPromo(raw, wallet, deps.clock.now());
          if (!stopping && started === null) return json(400, { error: "bad-model-promo" });
          await audit(stopping ? "stop-model-promo" : "start-model-promo", started?.id);
          const { modelPromo: previous, ...rest } = config;
          const modelPromo = started ?? (previous === undefined ? undefined : endModelPromo(previous, deps.clock.now()));
          await deps.store.putTagflowConfig({ config: modelPromo === undefined ? rest : { ...rest, modelPromo }, updatedAt: deps.clock.now(), updatedBy: auth.uid });
          return json(200, { promo: modelPromo ?? null, active: started !== null });
        }
        if (route === "promo") {
          const promo = parsePromo(raw);
          if (promo === null || promo.expiresAt <= deps.clock.now()) return json(400, { error: "bad-promo" });
          await audit("create-ai-promo", promo.code);
          return await deps.store.createPromo(promo, auth.uid, deps.clock.now()) ? json(200, { ok: true }) : json(409, { error: "code-exists" });
        }
        const uid = isRecord(raw) ? raw["uid"] : undefined;
        if (!isRecord(raw) || typeof uid !== "string" || uid.length === 0 || uid.length > 128 || uid !== uid.trim()) return json(400, { error: "bad-user" });
        if (route === "reset") {
          if (uid !== "*") {
            await audit("reset-ai-week", uid);
            const result = await deps.store.resetAiWeek(uid);
            return json(result === "busy" ? 409 : 200, { result, reset: result === "reset" ? 1 : 0, busy: result === "busy" ? 1 : 0, none: result === "none" ? 1 : 0 });
          }
          const after = raw["after"] ?? "";
          const retryUids = raw["retryUids"];
          if (typeof after !== "string" || after.length > 128 || after !== after.trim() || after === "*" ||
              retryUids !== undefined && (!Array.isArray(retryUids) || retryUids.length < 1 || retryUids.length > 500 || retryUids.some(one => typeof one !== "string" || one.length === 0 || one.length > 128 || one !== one.trim() || one === "*"))) return json(400, { error: "bad-cursor" });
          await audit("reset-ai-week", uid);
          // One bounded page per HTTP request. The admin client advances the cursor only
          // after a confirmed response, and retries failed accounts without resetting a
          // successfully processed page again.
          const uids = retryUids === undefined ? await deps.store.listPaidWeekUids(after, 500) : [...new Set(retryUids as string[])];
          const totals = { reset: 0, busy: 0, none: 0 };
          const failed: string[] = [];
          for (let offset = 0; offset < uids.length; offset += 20) {
            const chunk = uids.slice(offset, offset + 20);
            const results = await Promise.allSettled(chunk.map(one => deps.store.resetAiWeek(one)));
            results.forEach((result, index) => {
              if (result.status === "fulfilled") totals[result.value] += 1;
              else failed.push(chunk[index]!);
            });
          }
          return json(200, { ...totals, failed, nextCursor: retryUids === undefined && uids.length === 500 ? uids[uids.length - 1] : null });
        }
        const note = raw["note"];
        if (typeof note !== "string" || note.length > 500) return json(400, { error: "bad-note" });
        if (route === "boost") {
          const weeklyTokens = raw["weeklyTokens"], endsAt = raw["endsAt"];
          if (typeof weeklyTokens !== "number" || !Number.isSafeInteger(weeklyTokens) || weeklyTokens < 1 || weeklyTokens > 10_000_000_000 ||
              typeof endsAt !== "number" || !Number.isSafeInteger(endsAt) || endsAt <= deps.clock.now() || endsAt > 9_000_000_000_000) return json(400, { error: "bad-boost" });
          await audit("boost-ai-allowance", uid);
          await deps.store.boostAllowance(uid, weeklyTokens, endsAt, auth.uid, note.trim(), deps.clock.now());
        } else {
          const selected = typeof raw["plan"] === "string" ? planById(raw["plan"]) : null, days = raw["days"];
          if (selected === null || typeof days !== "number" || !Number.isSafeInteger(days) || days < 1 || days > 366) return json(400, { error: "bad-gift" });
          await audit("gift-ai-plan", uid);
          await deps.store.giftPlan(uid, selected.id, days, auth.uid, note.trim(), deps.clock.now());
        }
        return json(200, { ok: true });
      }
      if (url.pathname === "/v1/ai/tokens/checkout" && request.method === "POST" && !(deps.salesOpen ?? PACKS_ON_SALE)) {
        return fail(410, "packs-retired", `Credit packs are no longer sold. Every model is paid from USD credits now: add them at ${WALLET_URL}.`);
      }
      if (url.pathname === "/v1/ai/tokens/checkout" && request.method === "POST") {
        const raw = await readJson(request);
        const paid = config.paid;
        if (paid?.enabled !== true) return json(409, { error: "paid-off" });
        const pack = isRecord(raw) ? paid.packs.find((one) => one.id === raw["pack"]) : undefined;
        if (pack === undefined) return json(400, { error: "bad-pack" });
        const country = isRecord(raw) ? raw["billingCountry"] : undefined;
        if (typeof country !== "string" || !/^[A-Z]{2}$/.test(country)) return json(400, { error: "bad-country" });
        const buyer = await deps.store.getUser(auth.uid);
        if (buyer?.email === undefined || buyer.emailVerified !== true) return json(403, { error: "verify-account" });
        if (deps.payments === undefined) return json(503, { error: "not-configured" });
        // Every checkout opens a Dodo session on the merchant account advertisers pay through too.
        const recent = (await deps.store.listTokenActivity(auth.uid)).orders.filter((one) => one.status === "pending" && one.createdAt > deps.clock.now() - CHECKOUT_WINDOW_MS);
        if (recent.length >= CHECKOUTS_PER_WINDOW) return json(429, { error: "too-many-checkouts" }, { "retry-after": "600" });
        const orderId = `${TOKEN_ORDER_PREFIX}${randomUUID().replaceAll("-", "")}`;
        const origin = deps.siteOrigin ?? "https://adcode.bluethenics.com";
        const session = await deps.payments.createCheckout({ orderId, product: "ai-tokens", advertiserId: auth.uid, advertiserName: buyer.displayName ?? buyer.email, advertiserEmail: buyer.email,
          billingCountry: country, amountMicros: BigInt(pack.priceCents) * 10_000n, returnUrl: `${origin}/ai-tokens?order=${orderId}`, cancelUrl: `${origin}/ai-tokens` });
        if (session === null) return json(503, { error: "not-configured" });
        await deps.store.createTokenOrder({ orderId, uid: auth.uid, packId: pack.id, priceCents: pack.priceCents, tokens: pack.tokens, status: "pending", checkoutSession: session.sessionId, providerPaymentId: null, createdAt: deps.clock.now(), paidAt: null });
        return json(200, { orderId, checkoutUrl: session.checkoutUrl });
      }
      if (url.pathname === "/v1/admin/ai-tokens/grant" && request.method === "POST") {
        const raw = await readJson(request);
        if (!isRecord(raw) || typeof raw["uid"] !== "string" || raw["uid"].length === 0 || raw["uid"].length > 128 || typeof raw["tokens"] !== "number" || !Number.isSafeInteger(raw["tokens"]) ||
          raw["tokens"] === 0 || Math.abs(raw["tokens"]) > 10_000_000_000 || typeof raw["note"] !== "string" || raw["note"].length > 500) return json(400, { error: "bad-grant" });
        await audit("grant-ai-tokens", raw["uid"]);
        await deps.store.grantTokens(raw["uid"], raw["tokens"], auth.uid, raw["note"].trim(), deps.clock.now());
        return json(200, { ok: true });
      }
      if (url.pathname === "/v1/admin/ai-tokens/sales" && request.method === "GET") {
        const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days") ?? 30) || 30));
        return json(200, { days: await deps.store.tokenSales(deps.clock.now() - days * 86_400_000) });
      }
      if (url.pathname === "/v1/admin/ai-wallet/sales" && request.method === "GET") {
        const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days") ?? 30) || 30));
        const sales = await deps.store.walletSales?.(deps.clock.now() - days * 86_400_000) ?? [];
        return json(200, { days: sales, range: { minCents: WALLET_CUSTOM_MIN_CENTS, maxCents: WALLET_CUSTOM_MAX_CENTS }, buttonsCents: WALLET_TOPUPS_CENTS });
      }
      if (url.pathname === "/v1/admin/tagflow/heabsy-models" && request.method === "GET") {
        await audit("check-heabsy-model-access");
        const models = await heabsyAccess(providerKey(config, "custom-heabsy"), fetchImpl);
        return models === null ? fail(502, "provider-access", "Heabsy could not confirm this account's model access. Its public catalogue may include models your key cannot use.") : json(200, { models });
      }
      if (url.pathname === "/v1/admin/tagflow") {
        if (request.method === "GET") return json(200, { config, updatedAt: saved?.updatedAt ?? 0, updatedBy: saved?.updatedBy ?? "", keyConfigured: defaultKeyConfigured(config), connections: connections(config), keysManageable: secrets.configured() });
        if (request.method === "POST") {
          const body = await readJson(request);
          // The settings form knows nothing about campaigns or price offers: saving it must not end
          // one, and a form loaded before an offer was stopped must not bring it back.
          const { offer: _formOffer, modelPromo: _formPromo, ...form } = isRecord(body) ? body : {};
          const next = parseTagflowConfig(isRecord(body) ? { ...(body["campaign"] === undefined && config.campaign !== undefined ? { ...form, campaign: config.campaign } : form), ...(config.offer === undefined ? {} : { offer: config.offer }), ...(config.modelPromo === undefined ? {} : { modelPromo: config.modelPromo }) } : body);
          if (next === null) return fail(400, "bad-config", "Check the providers (custom ones need a public HTTPS API address), the Tagflow HTTPS base URL, unique model IDs, prices, and non-negative limits.");
          if (next.enabled && !defaultKeyConfigured(next)) {
            const provider = includedProvider(modelProvider(next.models.find((model) => model.id === next.defaultModel)!), next.providers);
            return fail(409, "missing-secret", `Set the ${provider?.secretName ?? "provider"} server secret before choosing this default model.`);
          }
          await audit("save-tagflow-config");
          const result = { config: next, updatedAt: deps.clock.now(), updatedBy: auth.uid };
          await deps.store.putTagflowConfig(result);
          return json(200, { ...result, keyConfigured: defaultKeyConfigured(next), connections: connections(next), keysManageable: secrets.configured() });
        }
      }
      // Only a saved provider's own key name can be written, so this can never replace another secret.
      if (url.pathname === "/v1/admin/tagflow/keys" && request.method === "POST") {
        const raw = await readJson(request);
        if (!isRecord(raw) || Object.keys(raw).some((key) => !["provider", "key"].includes(key)) || typeof raw["provider"] !== "string") return fail(400, "bad-key", "Choose a provider.");
        const connection = providerConnections(config.providers).find((provider) => provider.id === raw["provider"]);
        if (connection === undefined) return fail(404, "not-found", "Save this provider before adding its key.");
        const value = raw["key"] === null ? null : typeof raw["key"] === "string" ? raw["key"].trim() : undefined;
        if (value === undefined || value !== null && !/^[\x21-\x7e]{8,4096}$/.test(value)) return fail(400, "bad-key", "Paste the whole key: 8 to 4,096 visible characters, with no spaces.");
        await audit(value === null ? "remove-provider-key" : "save-provider-key", connection.id);
        const result = value === null ? await secrets.remove(connection.secretName) : await secrets.put(connection.secretName, value);
        if (!result.ok) return fail(result.reason === "not-configured" ? 409 : 502, result.reason, result.message);
        return json(200, { ok: true, provider: connection.id, secretName: connection.secretName, saved: value !== null });
      }
      if (url.pathname.startsWith("/v1/admin/tagflow/submissions")) {
        const submissions = deps.providerModels;
        if (submissions === undefined) return fail(503, "unavailable", "Model submissions are not set up on this server.");
        if (url.pathname === "/v1/admin/tagflow/submissions" && request.method === "GET") {
          return json(200, { submissions: await submissions.list(200), keysManageable: secrets.configured() }, { "cache-control": "no-store" });
        }
        const raw = request.method === "POST" ? await readJson(request) : null;
        if (!isRecord(raw) || !isSubmissionId(raw["id"])) return fail(400, "bad-submission", "Choose a submission.");
        const found = await submissions.get(raw["id"]);
        if (found === null) return fail(404, "not-found", "That submission no longer exists.");
        const { submission } = found;
        const keyOf = (): string | null => {
          if (found.key === null) return null;
          try { return decryptAdNetworkKey(submissionKeyId(submission.id), found.key, (deps.encryptionKeys ?? adNetworkEncryptionKeys)()); } catch { return null; }
        };
        if (submission.status !== "pending") return fail(409, "decided", `This submission was already ${submission.status}.`);
        // One real request with the provider's own key, so approval is never a guess.
        if (url.pathname === "/v1/admin/tagflow/submissions/test") {
          const model = submission.models.find((one) => one.upstreamModel === raw["model"]) ?? submission.models[0]!;
          const key = keyOf();
          if (key === null) return fail(409, "no-key", "The submitted key cannot be read. Ask the provider to submit again.");
          await audit("test-provider-submission", submission.id);
          const started = deps.clock.now();
          try {
            const response = await fetchImpl(`${submission.apiBase}/chat/completions`, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(30_000),
              headers: { "content-type": "application/json", ...(submission.authentication === "bearer" ? { authorization: `Bearer ${key}` } : { "x-api-key": key }) },
              body: JSON.stringify({ model: model.upstreamModel, messages: [{ role: "user", content: "Reply with the single word: ok" }], max_tokens: 16, stream: false }) });
            const text = (await response.text()).slice(0, 4000);
            let reply = "";
            try { reply = String((JSON.parse(text) as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content ?? "").trim().slice(0, 200); } catch { /* Not JSON: reported by status below. */ }
            return json(200, { ok: response.ok && reply.length > 0, status: response.status, model: model.upstreamModel, reply: reply || text.replace(/s+/g, " ").slice(0, 200), ms: deps.clock.now() - started });
          } catch {
            return json(200, { ok: false, status: 0, model: model.upstreamModel, reply: "The provider did not answer within 30 seconds, or refused the connection.", ms: deps.clock.now() - started });
          }
        }
        if (url.pathname === "/v1/admin/tagflow/submissions/decide") {
          const note = typeof raw["note"] === "string" ? raw["note"].trim().slice(0, 1000) : "";
          const decided = { note, decidedAt: deps.clock.now(), decidedBy: auth.uid };
          if (raw["decision"] === "decline") {
            await audit("decline-provider-submission", submission.id);
            return (await submissions.decide(submission.id, { ...decided, status: "declined", providerId: "" })) ? json(200, { ok: true, status: "declined" }) : fail(409, "decided", "Another administrator decided this submission first.");
          }
          if (raw["decision"] !== "approve") return fail(400, "bad-decision", "Choose approve or decline.");
          const plan = planApproval(config, submission, new Date(deps.clock.now()).toISOString().slice(0, 10));
          if (!plan.ok) return fail(409, "catalogue-full", plan.error);
          // The key goes in first: a catalogue entry without one is hidden, never broken. An
          // existing provider's working key is kept rather than replaced by a submission.
          const keepKey = !plan.newProvider && providerKey(config, plan.providerId).length > 0;
          if (!keepKey) {
            const key = keyOf();
            if (key === null) return fail(409, "no-key", "The submitted key cannot be read. Ask the provider to submit again.");
            const written = await secrets.put(plan.secretName, key);
            if (!written.ok) return fail(written.reason === "not-configured" ? 409 : 502, written.reason, written.message);
          }
          await audit("approve-provider-submission", submission.id);
          const result = { config: plan.config, updatedAt: deps.clock.now(), updatedBy: auth.uid };
          await deps.store.putTagflowConfig(result);
          await submissions.decide(submission.id, { ...decided, status: "approved", providerId: plan.providerId });
          return json(200, { ok: true, status: "approved", providerId: plan.providerId, modelIds: plan.modelIds, keySaved: !keepKey, newProvider: plan.newProvider });
        }
        return fail(405, "method", "Unsupported method.");
      }
      if (url.pathname === "/v1/admin/tagflow/usage" && request.method === "GET") {
        const requestedDay = url.searchParams.get("day") ?? day;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDay) || !Number.isFinite(Date.parse(requestedDay)) || new Date(requestedDay).toISOString().slice(0, 10) !== requestedDay) return fail(400, "bad-day", "Choose a valid date.");
        await audit("read-tagflow-usage");
        return json(200, { day: requestedDay, rows: await deps.store.listTagflowUsage(requestedDay) });
      }
      if (url.pathname === "/v1/admin/tagflow/reports" && request.method === "GET") {
        const range = parseReportRange(url.searchParams.get("from"),url.searchParams.get("to"),deps.clock.now());
        if (range === null) return fail(400,"bad-range","Choose valid dates, up to 93 days, ending no later than today (UTC).");
        await audit("read-free-model-provider-reports");
        const fresh = url.searchParams.get("fresh") === "1";
        const modelId = url.searchParams.get("model"), provider = url.searchParams.get("provider"), upstream = url.searchParams.get("upstream");
        // One model's full report, or every model's headline figures: the page asks for the
        // summary first and each model as it is opened, so no request has to build them all.
        if (modelId !== null && provider !== null && upstream !== null) {
          if ([modelId, provider, upstream].some(value => value.length === 0 || value.length > 200)) return fail(400,"bad-model","Choose a model from the list.");
          const only = { modelId, provider: provider as IncludedProviderId, upstreamModel: upstream };
          return json(200,{ ...completeModelReport(await deps.store.readModelReport(range,only,fresh),config,range,deps.clock.now(),only), scope: "model" });
        }
        return json(200,{ ...completeModelReport(await deps.store.readModelReports(range,fresh),config,range,deps.clock.now()), scope: "summary" });
      }
      if (url.pathname === "/v1/ai/tagflow/feedback" && request.method === "POST") {
        const raw = await readJson(request);
        if (!isRecord(raw) || Object.keys(raw).some(key => !["requestId","rating","category","comment","shareWithProvider"].includes(key)) || typeof raw["requestId"] !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw["requestId"])) return fail(400,"bad-feedback","Choose a response to rate.");
        const original = await deps.store.getModelRequest(raw["requestId"]);
        if (original === null || original.uid !== auth.uid) return fail(404,"not-found","That response was not found for this account.");
        if (original.outcome === "pending") return fail(409,"not-ready","Wait for this response to finish before rating it.");
        if (raw["rating"] === null) { await deps.store.deleteModelFeedback(original.id,auth.uid); return json(200,{ ok: true }); }
        if (!["helpful","not-helpful"].includes(String(raw["rating"])) || !MODEL_FEEDBACK_CATEGORIES.includes(raw["category"] as never) || typeof raw["comment"] !== "string" || raw["comment"].length > 2000 || typeof raw["shareWithProvider"] !== "boolean") return fail(400,"bad-feedback","Choose a rating and category. Comments can be up to 2,000 characters.");
        const previous = await deps.store.getModelFeedback(original.id,auth.uid);
        await deps.store.putModelFeedback({ requestId: original.id, uid: auth.uid, rating: raw["rating"] as "helpful" | "not-helpful", category: raw["category"] as typeof MODEL_FEEDBACK_CATEGORIES[number], comment: raw["comment"].trim(), shareWithProvider: raw["shareWithProvider"], createdAt: previous?.createdAt ?? deps.clock.now(), updatedAt: deps.clock.now() });
        return json(200,{ ok: true });
      }
      const userMatch = /^\/v1\/admin\/tagflow\/users\/([^/]+)$/.exec(url.pathname);
      const subject = userMatch === null ? auth.uid : decodeURIComponent(userMatch[1]!);
      if (subject.length > 128 || subject.length === 0) return fail(400, "bad-user", "Choose a valid user.");
      if (userMatch !== null) {
        if (await deps.store.getUser(subject) === null) return fail(404, "not-found", "That account was not found.");
        if (request.method === "POST") {
          const raw = await readJson(request);
          if (!isRecord(raw) || Object.keys(raw).some((key) => !["blocked", "limits", "credits"].includes(key)) || typeof raw["blocked"] !== "boolean") return fail(400, "bad-policy", "Check the user allowance.");
          const limits = raw["limits"] === null ? null : parseTagflowLimits(raw["limits"]);
          if (raw["limits"] !== null && limits === null) return fail(400, "bad-policy", "Check the user allowance.");
          const personal = raw["credits"] === undefined || raw["credits"] === null ? null : parseCreditPlan(raw["credits"]);
          if (raw["credits"] !== undefined && raw["credits"] !== null && personal === null) return fail(400, "bad-policy", "Check the user's credits.");
          await audit("save-tagflow-policy", subject);
          await deps.store.putTagflowPolicy(subject, { blocked: raw["blocked"], limits, credits: personal, updatedAt: deps.clock.now(), updatedBy: auth.uid });
        } else if (request.method !== "GET") return fail(405, "method", "Use GET or POST.");
        await audit("read-tagflow-user", subject);
      }
      const policy = await deps.store.getTagflowPolicy(subject);
      const limits = policy?.limits ?? config.limits;
      const plan: CreditPlan = policy?.credits ?? config.credits ?? DEFAULT_CREDIT_PLAN;
      if (userMatch !== null || url.pathname === "/v1/ai/tagflow/usage" && request.method === "GET") {
        // The day's usage row and the credit windows are what this view shows; a chat request
        // needs neither - its reservation checks both inside one database transaction.
        // Paid-token rows are read only while selling is on: no extra reads per poll otherwise, and a
        // Worker deployed before its migration still answers this view for everyone.
        const selling = config.paid?.enabled === true;
        const planState = selling ? await deps.store.getAiPlanState(subject, deps.clock.now()) : { plan: null, boostTokens: 0 };
        const costAccount = config.paid?.accounting === "cost-v1" && !hasLegacyAllowance(planState, deps.clock.now());
        const [stored, windows, paidState] = await Promise.all([deps.store.getTagflowUsage(subject, day), deps.store.getCreditWindows(subject),
          selling ? deps.store.getPaidTokens(subject, costAccount) : Promise.resolve({ free: null, balance: { purchased: 0, reserved: 0 } })]);
        // The view's limit is the account's own allowance: its plan or boost when better than everyone's.
        const view = tokensView(config.paid === undefined ? undefined : { ...config.paid, enabled: config.paid.enabled && !hasUnlimitedPlan(planState, deps.clock.now(), costAccount), freeWeeklyTokens: effectiveWeeklyAllowance(planState, config.paid.freeWeeklyTokens, deps.clock.now(), costAccount) },
          paidState.free, paidState.balance, deps.clock.now());
        // Every offered included model draws on the same weekly balance.
        // During a campaign nothing is metered, so report paid tokens as off: every released desktop
        // then shows Unlimited in its usage card, composer meter and sidebar badge, with no update.
        const running = activeCampaign(config.campaign, deps.clock.now());
        const walletState = offeredModels.some(m=>m.billing === "wallet") ? await deps.store.getModelWallet(subject,deps.clock.now()) : null;
        const wallet = walletState === null ? undefined : { availableMicros:walletState.availableMicros,reservedMicros:walletState.reservedMicros,models:hasAllModelAccess(planState, deps.clock.now()) && config.paid?.accounting === "cost-v1" ? [] : offeredModels.filter(m=>m.billing === "wallet").map(m=>m.id) };
        // The free model promotion beside it; editors before 2.6.5 ignore the field.
        const promoView = wallet === undefined ? null : await promoForAccount(deps.store, config, auth.uid, deps.clock.now());
        if (wallet !== undefined && promoView !== null) Object.assign(wallet, { promo: { name: promoView.name, models: promoView.models.map((model) => model.id), availableMicros: promoView.claim?.availableMicros ?? (promoView.spotsLeft > 0 ? promoView.perUserMicros : 0), claimed: promoView.claim !== null, spotsLeft: promoView.spotsLeft } });
        const tokens = { legacyUntil: planState.legacyUntil, accounting: costAccount ? "cost-v1" : undefined, ...view, ...(running === null ? {} : { enabled: false }), campaign: running === null ? null : { name: running.name, endsAt: running.endsAt }, plan: planState.plan !== null && planState.plan.endsAt > deps.clock.now() ? planState.plan : null,
          paidModels: running !== null ? [] : offeredModels.filter((model) => (model.billing !== "wallet" || hasAllModelAccess(planState, deps.clock.now())) && isPaidModel(model, config.paid)).map((model) => model.id) };
        const usage = stored ?? { uid: subject, day, requests: 0, inputTokens: 0, outputTokens: 0, costMicros: 0, estimatedRequests: 0, reservedTokens: 0, reservedCostMicros: 0 };
        const credits = creditsView(plan, windows, Object.fromEntries(offeredModels.map((model) => [model.id, modelCreditRate(model, config)])), deps.clock.now());
        if (userMatch !== null) return json(200, { available, policy, limits, usage, resetsAt, blocked: policy?.blocked === true, unlimited: !tokens.enabled, credits, tokens, ...(wallet === undefined ? {} : {wallet}) });
        // Desktops from before credits read only the token fields. They get the session window in
        // tokens (a credit is 1,000 tokens at the standard rate), so their meter, its reset time
        // and their automatic resume all follow the window that is really enforced.
        const sessionReset = credits.session.resetsAt ?? deps.clock.now() + plan.sessionHours * 3_600_000;
        const legacy = { ...usage, inputTokens: Math.round(credits.session.used * 1000), outputTokens: 0, reservedTokens: Math.round(credits.session.held * 1000) };
        return json(200, { available, policy, limits: { ...limits, dailyTokens: plan.sessionCredits * 1000 }, usage: legacy, today: usage, resetsAt: sessionReset, blocked: policy?.blocked === true, unlimited: !tokens.enabled, credits, tokens, ...(wallet === undefined ? {} : {wallet}) });
      }
      if (url.pathname !== "/v1/ai/tagflow/chat/completions" || request.method !== "POST") return fail(405, "method", "Unsupported method.");
      const user = await deps.store.getUser(auth.uid);
      if (!user?.email || user.emailVerified !== true) {
        const refusal = await verificationRefusal(user, auth.uid, bearerFrom(request.headers.get("authorization") ?? undefined));
        if (refusal !== null) return refusal;
      }
      const raw = await readJson(request);
      // Agents resend their history at every step. Keep the latest tool results whole,
      // but avoid paying repeatedly for large, older command logs and file reads.
      // User instructions, assistant calls, IDs and the saved client transcript are intact.
      if (request.headers.get("x-adcode-ai-source") === "agent" && isRecord(raw) && Array.isArray(raw["messages"])) {
        const history = raw["messages"];
        let latestStep = -1;
        for (let index = history.length - 1; index >= 0; index--) {
          const message: unknown = history[index];
          if (isRecord(message) && message["role"] === "assistant") { latestStep = index; break; }
        }
        raw["messages"] = history.map((message, index) => index < latestStep && isRecord(message) && message["role"] === "tool" && typeof message["content"] === "string" && message["content"].length > 6000
          ? { ...message, content: `${message["content"].slice(0, 4000)}\n[Earlier tool output shortened to reduce repeated input cost. Read the file or command output again if needed.]\n${message["content"].slice(-1000)}` }
          : message);
      }
      const selected = isRecord(raw) ? config.models.find(model => model.id === raw["model"]) : undefined;
      if (selected !== undefined) {
        const source = request.headers.get("x-adcode-ai-source");
        const sourceValue: ModelRequestSource = ["chat","agent","completion","edit"].includes(source ?? "") ? source as ModelRequestSource : source === "admin-test" && auth.isAdmin ? "admin-test" : "unknown";
        const aiPersona = audienceChoice(request.headers.get("x-adcode-ai-persona"),AI_PERSONAS);
        let country = "unknown"; try { country = audienceCountry(deps.country?.(request)); } catch { /* Geography must never fail an AI request. */ }
        metric = { id: randomUUID(), uid: auth.uid, modelId: selected.id, modelName: selected.name, provider: modelProvider(selected), upstreamModel: selected.upstreamModel ?? selected.id,
          country, aiPersona, useCase: observedUse(sourceValue,aiPersona), platform: audienceChoice(request.headers.get("x-adcode-platform"),["win32","darwin","linux","web"]),
          startedAt: deps.clock.now(), finishedAt: null, providerStartedAt: null, outcome: "pending", errorCode: null, upstreamStatus: null, source: sourceValue,
          streamed: isRecord(raw) && raw["stream"] !== false, toolsOffered: isRecord(raw) && Array.isArray(raw["tools"]) && raw["tools"].length > 0,
          toolCalls: 0, finishReason: null, contextWindow: selected.contextWindow, requestedOutput: 0, estimatedInput: 0, inputTokens: 0, outputTokens: 0, costMicros: 0, estimated: false, durationMs: null, firstTokenMs: null };
        headers["x-adcode-request-id"] = metric.id;
        void writeMetric();
      }
      if (!available) { await finishMetric("rejected","unavailable"); return fail(503, "unavailable", "Included AI is unavailable. Try another connected model."); }
      if (policy?.blocked) { await finishMetric("rejected","blocked"); return fail(403, "blocked", "Included AI is disabled for this account."); }
      const parsed = chatBody(raw, config);
      if ("error" in parsed) { await finishMetric("rejected",parsed.error.code); return fail(parsed.error.status, parsed.error.code, parsed.error.message); }
      const accountPlan = deps.priority !== undefined || config.paid?.enabled === true || requiresSubscription(parsed.model)
        ? await deps.store.getAiPlanState(auth.uid, deps.clock.now()) : { plan: null, boostTokens: 0 };
      // A paid period from before cost credits keeps its original allowance on the original models.
      // Newer models are not refused (reported: a paying subscriber was locked out of models every
      // free account can use); they draw on the plan's current credit allowance instead.
      const legacyAccount = hasLegacyAllowance(accountPlan, deps.clock.now()) && (parsed.model.billing === "wallet" || LEGACY_MODEL_IDS.includes(parsed.model.id));
      const costCredits = config.paid?.accounting === "cost-v1" && !legacyAccount;
      const allModelAccess = !legacyAccount && config.paid?.accounting === "cost-v1" && hasAllModelAccess(accountPlan, deps.clock.now());
      if (costCredits && config.paid?.enabled && !isSponsoredTagflow(parsed.model) && !isFreeModel(parsed.model) && (parsed.model.billing !== "wallet" || allModelAccess)) {
        // Price the input on the same token estimate as the context check, then fit the reply into
        // the balance; the store rechecks atomically and settlement charges what was really used.
        // Pricing one token per byte refused users with 10-30 credits left on short agent chats,
        // because the tool list alone is tens of kilobytes (reports 1-2 November 2026).
        if (parsed.model.inputPrice <= 0 || parsed.model.outputPrice <= 0) return fail(503, "unavailable", "This model needs current usage prices before it can serve requests.");
        const state = await deps.store.getPaidTokens(auth.uid, costCredits);
        const view = tokensView({ ...config.paid, freeWeeklyTokens: effectiveWeeklyAllowance(accountPlan, config.paid.freeWeeklyTokens, deps.clock.now()) }, state.free, state.balance, deps.clock.now());
        const inputCost = subscriptionCharge(parsed.model, parsed.input, 0, deps.clock.now(), 0, 0, true);
        const outputBudget = Math.floor((view.free.remaining + (allModelAccess ? 0 : view.purchased) - inputCost) / Math.max(1, subscriptionCharge(parsed.model, 0, 1, deps.clock.now(), 0, 0, true)));
        const remaining = view.free.remaining + (allModelAccess ? 0 : view.purchased);
        if (remaining > 0 && outputBudget < Math.min(parsed.output, 512) && remaining < NEAR_EMPTY_UNITS) {
          // Under five credits is less than one typical agent step, so compacting cannot help. Answer
          // as an exhausted day: released desktops pause on "daily-limit" and resume at the refill.
          // As a 413 one client retried 84 times in 15 minutes (2 November 2026).
          await finishMetric("rejected", "credit-near-empty");
          const refill = state.free?.endsAt ?? deps.clock.now() + 86_400_000;
          const free = offeredModels.find((model) => isSponsoredTagflow(model) && model.id !== parsed.model.id);
          const message = `You have ${(remaining / CREDIT_UNITS).toFixed(2)} credits left today - not enough for another step on ${parsed.model.name}. Your daily credits refill in ${untilText(refill, deps.clock.now())}, and a running task carries on by itself then.${free === undefined ? "" : ` ${free.name} uses no credits if you want to keep going now.`}${allModelAccess ? "" : ` Add credits or upgrade at ${BUY_TOKENS_URL}.`}`;
          return json(429, { error: { code: "daily-limit", limit: "paid", message, retryable: true, resetsAt: refill, buyUrl: BUY_PACKS_URL } }, { "retry-after": String(Math.max(1, Math.ceil((refill - deps.clock.now()) / 1000))) });
        }
        if (remaining > 0 && outputBudget < Math.min(parsed.output, 512)) {
          await finishMetric("rejected", "credit-context");
          // Released agents already compact and retry HTTP 413. A positive balance
          // that cannot fit this history must not become a day-long limit pause.
          const free = offeredModels.find((model) => isSponsoredTagflow(model) && model.id !== parsed.model.id);
          const credits = (units: number) => (units / 11000).toFixed(2);
          return fail(413, "context-length", `Not enough credits left for this step: you have ${credits(remaining)} credits and this conversation's input on ${parsed.model.name} costs about ${credits(inputCost)}. Your balance is not exhausted. Compact the conversation, ${free === undefined ? "choose a cheaper model" : `switch to ${free.name}, which uses no credits`}, or add credits at ${BUY_TOKENS_URL}.`, {}, { retryable: false, buyUrl: BUY_TOKENS_URL });
        }
        parsed.output = Math.max(1, Math.min(parsed.output, outputBudget));
        parsed.body["max_tokens"] = parsed.output;
      }
      if (metric !== null) { metric.requestedOutput = parsed.output; metric.estimatedInput = parsed.contextInput; }
      const abort = new AbortController();
      const chosenRoute = target(config, parsed, abort.signal);
      if (chosenRoute === null) { await finishMetric("rejected","unavailable"); return fail(503, "unavailable", "This included model is unavailable. Choose another model."); }
      let route = chosenRoute;
      // Every included model draws from the account's one credit balance, at its own rate.
      // Tokens are no longer a limit; the day keeps its spending and request ceilings.
      const rate = isSponsoredTagflow(parsed.model) ? 0 : modelCreditRate(parsed.model, config);
      const tokens = costCredits && (parsed.model.billing !== "wallet" || allModelAccess) ? subscriptionCharge(parsed.model, parsed.input, parsed.output, deps.clock.now(), 0, 0, true) : parsed.input + parsed.output;
      // During a usage campaign a paid model holds nothing from anyone's week or balance, so nothing counts against them.
      const walletModel = parsed.model.billing === "wallet" && !allModelAccess;
      if (walletModel && request.headers.get("x-adcode-paid-credits") !== "1" && !(auth.isAdmin && request.headers.get("x-adcode-ai-source") === "admin-test")) {
        await finishMetric("rejected","wallet-client-update");
        // Only releases before 2.4.12 land here, and they show this text as it is: without a link,
        // 61 people who chose a paid model in one evening had no way to the update.
        return fail(402,"wallet-client-update",`This model uses purchased USD credits, and this version of ADCode cannot use them. Download the latest version at ${DOWNLOAD_URL}, then try again. Manage credits at ${WALLET_URL}.`,{},{retryable:false,buyUrl:DOWNLOAD_URL});
      }
      const paidModel = !walletModel && isPaidModel(parsed.model, config.paid) && !hasUnlimitedPlan(accountPlan, deps.clock.now(), costCredits) && activeCampaign(config.campaign, deps.clock.now()) === null;
      // The week's free allowance: the account's plan or boost when better than everyone's. Cached per isolate.
      const freeWeeklyTokens = paidModel ? effectiveWeeklyAllowance(accountPlan, config.paid!.freeWeeklyTokens, deps.clock.now(), costCredits) : 0;
      const reservation = { unlimited: true, id: randomUUID(), uid: auth.uid, day, minute: Math.floor(deps.clock.now() / 60_000), tokens, costMicros: tagflowCost(parsed.model, parsed.input, parsed.output),
        limits: { ...limits, dailyTokens: NO_TOKEN_LIMIT }, ...(walletModel ? {} : { credits: creditCharge(plan, millicreditsFor(tokens, rate), deps.clock.now()) }),
        // A paid provider's model holds its tokens from the free week, then purchased ones.
        ...(paidModel ? { paid: { freeWeeklyTokens, now: deps.clock.now(), requireFull: costCredits, dailyOnly: allModelAccess, costCredits } } : {}) };
      // A paid turn is admitted only with the entire maximum charge reserved atomically.
      // Byte-count input is deliberately more conservative than the context estimate.
      const walletInput = Math.min(parsed.model.contextWindow,bytes(JSON.stringify({messages:parsed.body["messages"],tools:parsed.body["tools"] ?? []}))+((parsed.body["messages"] as unknown[]).length*16)+256);
      const quotedRates = walletRates(parsed.model,deps.clock.now(),walletInput);
      // A price offer running when the request starts (or ended within its grace period) applies
      // to its hold and its final charge alike.
      const walletDiscount = chargeDiscount(config.offer, deps.clock.now());
      const walletMaximum = walletModel ? Math.max(1,walletCharge({...quotedRates,inputPrice:Math.max(quotedRates.inputPrice,quotedRates.cacheWritePrice ?? 0)},walletInput,parsed.output,0,undefined,0,walletDiscount)) : 0;
      const walletTest = walletModel && auth.isAdmin && request.headers.get("x-adcode-ai-source") === "admin-test";
      let walletHeld = false;
      // A running free promotion pays first for the models it covers. The first such request from
      // a verified account claims its place automatically, so choosing DeepSeek simply works; once
      // the grant is spent, purchased credits pay as before.
      let promoHeld = 0;
      const promo = walletModel && !walletTest ? activeModelPromo(config.modelPromo, deps.clock.now()) : null;
      if (promoCovers(promo, parsed.model.id) && deps.store.reserveModelPromo !== undefined) {
        promoHeld = await deps.store.reserveModelPromo(reservation.id, promo.id, auth.uid, parsed.model.id, walletMaximum, deps.clock.now());
        if (promoHeld === 0 && deps.store.claimModelPromo !== undefined && await deps.store.getModelPromoClaim?.(promo.id, auth.uid, deps.clock.now()) === null) {
          const user = await deps.store.getUser(auth.uid);
          if (user?.email && user.emailVerified === true && !(await deps.store.getTagflowPolicy(auth.uid))?.blocked
            && !isHeld(await reviewAccount({ reviews: deps.store.earningReviews, getUser: (id) => deps.store.getUser(id), now: deps.clock.now() }, auth.uid))
            && await deps.store.claimModelPromo(promo.id, auth.uid, promo.perUserMicros, promo.maxUsers, deps.clock.now()) === "granted") {
            promoHeld = await deps.store.reserveModelPromo(reservation.id, promo.id, auth.uid, parsed.model.id, walletMaximum, deps.clock.now());
          }
        }
      }
      const releaseHold = async (): Promise<void> => {
        if (promoHeld > 0) await deps.store.settleModelPromo?.(reservation.id, 0, deps.clock.now());
        else if (walletHeld) await deps.store.settleModelWallet(reservation.id, 0, false, deps.clock.now());
      };
      if (walletModel && !walletTest && promoHeld === 0) {
        walletHeld = await deps.store.reserveModelWallet(reservation.id,auth.uid,parsed.model.id,walletMaximum,deps.clock.now());
        if (!walletHeld) { await finishMetric("rejected","wallet-balance"); return fail(402,"wallet-balance",`Your paid credits cannot cover this request's maximum charge ($${(walletMaximum/1_000_000).toFixed(4)}). Add credits at ${WALLET_URL}, shorten the conversation, or lower the reply limit.`,{},{retryable:false,buyUrl:WALLET_URL}); }
      }
      let reserved: Awaited<ReturnType<typeof deps.store.reserveTagflow>>;
      try { reserved = await deps.store.reserveTagflow(reservation); }
      catch (error) { await releaseHold(); throw error; }
      if (reserved !== "ok") {
        await releaseHold();
        await finishMetric("rejected",reserved);
        if (reserved === "paid-limit") {
          // "daily-limit" with a reset time: every released desktop already pauses on it and resumes by itself.
          const state = await deps.store.getPaidTokens(auth.uid, costCredits);
          const refill = state.free?.endsAt ?? deps.clock.now() + 86_400_000;
          const message = allModelAccess ? `Your remaining daily fair-use credits cannot cover this request. Shorten the conversation or wait for your refill in ${untilText(refill, deps.clock.now())}. Your purchased balances are not charged automatically.` : costCredits ? `Your remaining credits cannot cover this request. Shorten the conversation, choose a cheaper model, or upgrade for more daily credits at ${BUY_TOKENS_URL}. Your daily allowance refills in ${untilText(refill, deps.clock.now())}.` : `You've used today's ${freeWeeklyTokens.toLocaleString("en-US")} free tokens on included AI models. Buy tokens or a plan at ${BUY_TOKENS_URL}, or use your own connected model. Your free tokens refill in ${untilText(refill, deps.clock.now())}.`;
          return json(429, { error: { code: "daily-limit", limit: "paid", message, retryable: true, resetsAt: refill, buyUrl: BUY_PACKS_URL } }, { "retry-after": String(Math.max(1, Math.ceil((refill - deps.clock.now()) / 1000))) });
        }
        if (reserved === "session-limit" || reserved === "weekly-limit") {
          const view = creditsView(plan, await deps.store.getCreditWindows(auth.uid), {}, deps.clock.now());
          const weekly = reserved === "weekly-limit";
          const refill = (weekly ? view.weekly : view.session).resetsAt ?? deps.clock.now() + (weekly ? 7 * 86_400_000 : plan.sessionHours * 3_600_000);
          const retryable = (weekly ? plan.weeklyCredits : plan.sessionCredits) > 0;
          const until = untilText(refill, deps.clock.now());
          const message = !retryable
            ? "Free AI credits are set to zero for this account, so waiting will not help. Ask an administrator to change your credits, or use your own connected model."
            : weekly
              ? `You've used this week's free AI credits (${plan.weeklyCredits.toLocaleString("en-US")}). They refill in ${until}, and this task resumes by itself then. All free models share one credit balance.`
              : `You've used this ${plan.sessionHours}-hour window's free AI credits (${plan.sessionCredits.toLocaleString("en-US")}). They refill in ${until}, and this task resumes by itself then. All free models share one credit balance.`;
          // "daily-limit" is the code every released desktop already waits on; `limit` says which window.
          return json(429, { error: { code: "daily-limit", limit: weekly ? "weekly" : "session", message, retryable, resetsAt: refill } }, { "retry-after": String(Math.max(1, Math.ceil((refill - deps.clock.now()) / 1000))) });
        }
        const daily = reserved === "daily-limit";
        const retryable = daily ? limits.dailyRequests > 0 && reservation.costMicros <= limits.dailyCostMicros : limits.requestsPerMinute > 0;
        const message = !retryable ? daily
          ? "This request cannot fit within your account's daily spending or request ceiling, even after a reset. Start a smaller conversation, choose another model, or ask an administrator to change the ceiling."
          : "This account's per-minute AI request allowance is zero. Waiting will not enable requests. Ask an administrator to change the allowance."
          : daily ? "Your account reached today's free AI spending or request ceiling. This task can resume after the daily reset. Your credits are unaffected."
          : "Your account reached its per-minute AI request limit. This task can resume in about a minute. Your credits may still have room.";
        return fail(429,reserved,message,daily ? remainingDay : { "retry-after":"60" },{ retryable,...(daily ? { resetsAt } : {}) });
      }
      const observer = new UsageObserver(() => { if (metric !== null && metric.streamed && metric.firstTokenMs === null && metric.providerStartedAt !== null) metric.firstTokenMs = Math.max(0,deps.clock.now()-metric.providerStartedAt); });
      // The model that actually answers: the chosen one, or a fallback when it is overloaded.
      // Settlement charges what was served, never more than the reservation held for the choice.
      let served = parsed;
      let servedRate = rate;
      let settled = false;
      let settlementFailed = false;
      let settling: Promise<void> | null = null;
      const settle = (failed = false, complete = false): Promise<void> => {
        if (settled) return Promise.resolve();
        // cancel() and an aborted pending pull can arrive together. Both await the
        // same request-local write instead of sending two settlement requests.
        if (settling !== null) return settling;
        settling = (async () => {
        const reported = walletModel ? observer.reported : observer.completed ? observer.reported : null;
        // An incomplete stream may have consumed its full allocation upstream.
        const inputTokens = failed ? 0 : reported?.input ?? served.input;
        const outputTokens = failed ? 0 : reported?.output ?? (walletModel || complete && observer.completed ? Math.min(served.output, Math.ceil(observer.outputBytes / 3) + (observer.toolCalls.size > 0 ? 16 * observer.toolCalls.size : 0)) : served.output);
        const result: TagflowSettlement = { inputTokens, outputTokens, costMicros: failed ? 0 : tagflowCost(served.model, inputTokens, outputTokens, observer.cachedInput), estimated: reported === null, failed, millicredits: failed ? 0 : millicreditsFor(inputTokens + outputTokens, servedRate),
          // Any included model that answers uses the shared token hold.
          ...(reservation.paid === undefined ? {} : { tokenCharge: failed || !isPaidModel(served.model, config.paid) ? 0 : costCredits ? Math.min(tokens, subscriptionCharge(served.model, inputTokens, outputTokens, reservation.minute * 60_000, observer.cachedInput, observer.cacheWritten)) : inputTokens + outputTokens }) };
        if (metric !== null) {
          metric.finishedAt ??= deps.clock.now();
          metric.inputTokens = inputTokens; metric.outputTokens = outputTokens; metric.costMicros = result.costMicros; metric.estimated = !failed && result.estimated;
          metric.toolCalls = observer.toolCalls.size; metric.finishReason = observer.finishReason;
          // For the admin Models page's cached share; only what the provider actually reported.
          if (!failed && observer.cacheReported) metric.cachedInputTokens = observer.cachedInput;
        }
        try {
          if (promoHeld > 0) await deps.store.settleModelPromo?.(reservation.id, failed ? 0 : walletCharge(walletRates(served.model,reservation.minute*60_000,inputTokens),inputTokens,outputTokens,observer.cachedInput,modelProvider(served.model)==="openrouter" ? observer.providerCost : undefined,observer.cacheWritten,walletDiscount), deps.clock.now());
          else if (walletHeld) await deps.store.settleModelWallet(reservation.id, failed ? 0 : walletCharge(walletRates(served.model,reservation.minute*60_000,inputTokens),inputTokens,outputTokens,observer.cachedInput,modelProvider(served.model)==="openrouter" ? observer.providerCost : undefined,observer.cacheWritten,walletDiscount),reported===null,deps.clock.now());
          await deps.store.settleTagflow(reservation.id, result);
        }
        catch (error) { settlementFailed = true; throw error; }
        settled = true;
        })();
        void settling.then(() => { settling = null; }, () => { settling = null; });
        return settling;
      };
      const onAbort = (): void => abort.abort();
      request.signal.addEventListener("abort", onAbort, { once: true });
      if (request.signal.aborted) abort.abort();
      let prioritySignal: AbortSignal | undefined;
      if(deps.priority) {
        try {
          const lease=await deps.priority.acquire({uid:auth.uid,pool:chosenRoute.providerId,plan:accountPlan.plan,signal:request.signal});
          prioritySignal=lease.signal; prioritySignal?.addEventListener("abort",onAbort,{once:true});
          if(prioritySignal?.aborted) abort.abort();
          headers["x-adcode-priority"]=requestTier(accountPlan,deps.clock.now());
        } catch (error) {
          request.signal.removeEventListener("abort",onAbort); abort.abort(); await settle(true);
          // 2,901 refusals on 2 November were one undifferentiated "queue-capacity". Record which limit
          // refused, so the admin reports can tell a full provider from one account's own parallel chats.
          const reason = error instanceof Error ? error.message : "";
          const own = /already has several requests/i.test(reason);
          await finishMetric("rejected", own ? "queue-account" : /timeout|expired/i.test(reason) ? "queue-timeout" : "queue-capacity");
          return fail(request.signal.aborted?499:429,"rate-limit",request.signal.aborted?"The request was cancelled.":own
            ? "Your account already has the most AI requests running at once that its plan allows (parallel chats and helpers count too). This one starts when one of them finishes - try again shortly."
            : "ADCode is busy and your request could not get a provider slot yet. Please try again shortly. Higher plans receive priority when queued; waiting requests keep their place fairly.",{ "retry-after":"3" },{retryable:!request.signal.aborted});
        }
      }
      /*
       * Three clocks, not one. A single 180-second limit from the start of the request cut 420
       * answers in three days (2026-10-18 to -21) mid-stream, at exactly 180.0 s, while tokens were
       * still arriving - long max-effort answers, every one charged in full and reported as
       * "terminated". Now a provider has `firstMs` to start answering; once it is answering, the
       * stream lives as long as it keeps sending, cut only after `idleMs` of silence, and never
       * beyond `maxMs`.
       */
      const clocks = { ...RELAY_TIMEOUTS, ...deps.timeouts };
      let timeoutCause: "first-token-timeout" | "idle-timeout" | "max-duration-timeout" | null = null;
      const timedOut = (cause: NonNullable<typeof timeoutCause>): void => { timeoutCause ??= cause; abort.abort(); };
      let timeout = setTimeout(() => timedOut("first-token-timeout"), clocks.firstMs);
      const hardStop = setTimeout(() => timedOut("max-duration-timeout"), clocks.maxMs);
      const stillSending = (): void => { clearTimeout(timeout); timeout = setTimeout(() => timedOut("idle-timeout"), clocks.idleMs); };
      const cleanup = (): void => { clearTimeout(timeout); clearTimeout(hardStop); request.signal.removeEventListener("abort", onAbort); prioritySignal?.removeEventListener("abort",onAbort); };
      /**
       * Hand the request to a fallback model. The chosen model's attempt is finished as what it
       * was - refused, or skipped while cooling - so its own figures stay honest, and the answer is
       * recorded as a new request against the model that gave it. The header lets the desktop say so.
       */
      const switchTo = async (fallback: NonNullable<ReturnType<typeof fallbackFor>>, outcome: ModelRequestOutcome, code: string): Promise<void> => {
        if(deps.priority && route.providerId !== fallback.route.providerId) {
          prioritySignal?.removeEventListener("abort",onAbort);
          const lease=await deps.priority.acquire({uid:auth.uid,pool:fallback.route.providerId,plan:accountPlan.plan,signal:request.signal});
          prioritySignal=lease.signal; prioritySignal?.addEventListener("abort",onAbort,{once:true}); if(prioritySignal?.aborted) abort.abort();
        }
        if (metric !== null) {
          void finishMetric(outcome, code);
          const model = fallback.parsed.model;
          metric = { ...metric, id: randomUUID(), modelId: model.id, modelName: model.name, provider: modelProvider(model), upstreamModel: model.upstreamModel ?? model.id, contextWindow: model.contextWindow,
            requestedOutput: fallback.parsed.output, estimatedInput: fallback.parsed.contextInput, providerStartedAt: deps.clock.now(), finishedAt: null, outcome: "pending", errorCode: null, upstreamStatus: null, durationMs: null, firstTokenMs: null };
          metricFinished = false;
          headers["x-adcode-request-id"] = metric.id;
          void writeMetric();
        }
        headers["x-adcode-fallback-model"] = fallback.parsed.model.id;
        route = fallback.route; served = fallback.parsed; servedRate = modelCreditRate(fallback.parsed.model, config);
      };
      const retryRateLimit = async (response: Response): Promise<Response> => {
        let current = response;
        // A provider's 429 is usually a burst limit, not a quota: on 2026-10-20 one included model
        // refused 21% of requests with 429 while answering thousands beside them. Two short waits
        // (the provider's Retry-After when it asks for under 4 s) turn most into an answer.
        for (const wait of deps.rateLimitWaitsMs ?? UPSTREAM_RATE_LIMIT_WAITS_MS) {
          if (current.status !== 429 || abort.signal.aborted) break;
          const asked = Number(current.headers.get("retry-after"));
          await current.body?.cancel();
          await new Promise((resolve) => setTimeout(resolve, Number.isFinite(asked) && asked > 0 && asked <= 4 && wait > 0 ? asked * 1000 : wait));
          if (abort.signal.aborted) break;
          current = await route.send();
        }
        return current;
      };
      let upstream: Response;
      try {
        // Recorded with the finished request; a write of its own would sit in front of the provider.
        if (metric !== null) metric.providerStartedAt = deps.clock.now();
        const body = raw as Record<string, unknown>;
        // A model that keeps refusing is cooling: skip it rather than make this person wait to be refused.
        if (health.cooling(parsed.model.id, deps.clock.now())) {
          const fallback = fallbackFor(config, body, parsed, rate, abort.signal, deps.clock.now());
          if (fallback !== null) await switchTo(fallback, "rejected", "model-busy");
        }
        upstream = await route.send();
        // A saturated provider is slow to refuse - each 429 from GLM took ~16 s on 2026-10-21, so
        // two retries held people ~48 s before a backup that answers in ~3 s. With a backup to
        // hand, the first refusal moves on; the retries are for when nothing else can answer.
        const subscriberFallback = hasActivePlan(accountPlan, deps.clock.now()) && [500, 502, 503, 504].includes(upstream.status);
        const fallback = (upstream.status === 429 || subscriberFallback) && !abort.signal.aborted && served === parsed ? fallbackFor(config, body, parsed, rate, abort.signal, deps.clock.now()) : null;
        if (fallback === null) upstream = await retryRateLimit(upstream);
        if ((upstream.status === 429 || subscriberFallback) && !abort.signal.aborted) {
          health.strike(served.model.id, deps.clock.now());
          if (fallback !== null) {
            if (metric !== null) metric.upstreamStatus = upstream.status;
            await upstream.body?.cancel();
            await switchTo(fallback, "provider_error", upstream.status === 429 ? "upstream-rate-limit" : "upstream-http");
            upstream = await retryRateLimit(await route.send());
            if (upstream.status === 429) health.strike(served.model.id, deps.clock.now());
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        const reason = abort.signal.aborted ? request.signal.aborted ? "request-ended" : timeoutCause ?? "timeout"
          : /redirect/i.test(message) ? "redirect"
          : /header|ByteString/i.test(message) ? "key-format"
          : /certificate|TLS|SSL/i.test(message) ? "tls"
          : /cache mode/i.test(message) ? "cache-mode"
          : /different request|global scope|I\/O/i.test(message) ? "request-context"
          : /Illegal invocation|receiver/i.test(message) ? "fetch-binding"
          : /resolve|DNS/i.test(message) ? "dns" : "network";
        // Never log the upstream error message: malformed-header errors can contain a key.
        console.warn("Included AI connection failed", { provider: route.providerId, reason });
        cleanup(); await settle(walletModel); await finishMetric(reason === "request-ended" ? "cancelled" : ["key-format","cache-mode","request-context","fetch-binding"].includes(reason) ? "relay_error" : "provider_error",reason);
        const explanation = reason === "request-ended" ? "The request ended before the provider answered. Try again."
          : (reason === "timeout" || reason.endsWith("-timeout")) ? "The included AI provider took too long to answer. Try later."
          : reason === "key-format" ? "The server provider key has invalid formatting. Ask an administrator to update it."
          : reason === "redirect" ? "The provider redirected its API address. An administrator needs to update the saved endpoint."
          : reason === "cache-mode" || reason === "request-context" || reason === "fetch-binding" ? "The AI relay encountered a server configuration error. Ask an administrator to check the connection."
          : "The included AI provider could not be reached. Try another model or try later.";
        return fail(502, "upstream", explanation);
      }
      if (metric !== null) metric.upstreamStatus = upstream.status;
      if (!upstream.ok || upstream.body === null) {
        await upstream.body?.cancel(); cleanup(); await settle(!upstream.ok); await finishMetric("provider_error",upstream.status === 429 ? "upstream-rate-limit" : !upstream.ok ? "upstream-http" : "empty-response");
        if (upstream.status === 429) return fail(429, "upstream-rate-limit", "This free model's provider reached a temporary rate limit. Your credits may still have room. Try again shortly, or choose a different model.", { "retry-after": "60" }, { retryable:true });
        return fail(502, "upstream", "The included AI provider refused the request. Try another model or try later.");
      }
      health.answered(served.model.id);
      stillSending();
      if (parsed.body["stream"] === false) {
        try {
          const raw = await readJson(new Request("https://relay.invalid", { method: "POST", body: upstream.body, duplex: "half" } as RequestInit));
          observer.observe(raw);
          if (!isRecord(raw) || !Array.isArray(raw["choices"]) || raw["error"] !== undefined) { await settle(); await finishMetric("provider_error","invalid-response"); return fail(502, "upstream", "The included AI provider returned an invalid response."); }
          observer.completed = true;
          await settle(false, true); await finishMetric("success"); return json(200, raw);
        } catch {
          if (settlementFailed) { await finishMetric("relay_error","storage-settlement"); return fail(503,"unavailable","Included AI accounting is temporarily unavailable. Try again later."); }
          await settle(); await finishMetric("provider_error","invalid-response"); return fail(502, "upstream", "The included AI provider returned an invalid response.");
        }
        finally { cleanup(); }
      }
      if (!upstream.headers.get("content-type")?.includes("text/event-stream")) {
        await upstream.body.cancel(); cleanup(); await settle(); await finishMetric("provider_error","invalid-stream");
        return fail(502, "upstream", "The included AI provider did not return a chat stream.");
      }
      let reader = upstream.body.getReader();
      // Once headers have been sent, an AI failure belongs in the SSE protocol. Erroring
      // the response body rejects Next's pipeToNodeResponse and destroys its response;
      // the Workers bridge can then be left waiting for a response that never finishes.
      // The desktop already throws on data.error (including released 2.4.0 clients).
      const interrupted = new TextEncoder().encode(`data: ${JSON.stringify({ error: { code: "stream-interrupted", message: "Included AI stream interrupted. Try again or choose another model." } })}\n\n`);
      let cancelled = false;
      let restarts = 0;
      /*
       * Reported 2026-10-27: 8% of tagflow-code-27b's streams failed within ~6 s and before a
       * single token - 27 "stream interrupted" reports in a day. Nothing had reached the person,
       * so the same request is asked again (twice at most) instead of failing their turn. Once
       * any text or tool call has gone out, a retry would repeat it, so the failure stands.
       */
      const restart = async (): Promise<boolean> => {
        if (walletModel || cancelled || restarts >= STREAM_RESTARTS || abort.signal.aborted || observer.outputBytes > 0 || observer.toolCalls.size > 0) return false;
        restarts += 1;
        await reader.cancel().catch(() => undefined);
        try { reader.releaseLock(); } catch { /* already released */ }
        let next: Response;
        try { next = await route.send(); } catch { return false; }
        if (!next.ok || next.body === null || !next.headers.get("content-type")?.includes("text/event-stream")) { await next.body?.cancel().catch(() => undefined); return false; }
        observer.restart(); reader = next.body.getReader(); stillSending();
        return true;
      };
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            for (;;) {
              let chunk: Awaited<ReturnType<typeof reader.read>>;
              let safe: Uint8Array | null = null;
              try {
                chunk = await reader.read();
                if (!chunk.done) safe = observer.push(chunk.value);
              } catch (error) {
                if (!request.signal.aborted && await restart()) continue;
                throw error;
              }
              if (!chunk.done) stillSending();
              if (chunk.done) {
                const trailing = observer.finish();
                if (!observer.completed && await restart()) continue;
                if (trailing !== null && !cancelled) controller.enqueue(trailing);
                await settle(false, true);
                await finishMetric(observer.completed ? "success" : "provider_error",observer.completed ? null : "incomplete-stream");
                cleanup(); reader.releaseLock();
                if (!cancelled) {
                  if (!observer.completed) controller.enqueue(interrupted);
                  controller.close();
                }
                break;
              }
              if (safe !== null) { controller.enqueue(safe); break; }
            }
          } catch {
            abort.abort(); cleanup(); await reader.cancel().catch(() => undefined);
            await settle().catch(() => undefined);
            await finishMetric(settlementFailed ? "relay_error" : request.signal.aborted ? "cancelled" : "provider_error",settlementFailed ? "storage-settlement" : request.signal.aborted ? "request-ended" : timeoutCause ?? "stream-interrupted");
            reader.releaseLock();
            if (!cancelled) { controller.enqueue(interrupted); controller.close(); }
          }
        },
        async cancel() { cancelled = true; abort.abort(); cleanup(); await reader.cancel().catch(() => undefined); await settle().catch(() => undefined); await finishMetric(settlementFailed ? "relay_error" : "cancelled",settlementFailed ? "storage-settlement" : "request-ended"); },
      });
      return new Response(stream, { headers: { ...headers, "content-type": "text/event-stream", "x-accel-buffering": "no" } });
    } catch (error) {
      if (buckQuestion) return json(200, { reply: buckFallback(buckQuestion.message), source: "buck", reason: "unavailable" });
      await finishMetric("relay_error","storage-or-relay");
      if (error instanceof SyntaxError || error instanceof URIError) return fail(400, "bad-request", "Send a valid request.");
      // Keep transport memory bounded while allowing the provider's larger context windows.
      if (error instanceof Error && error.message === "body-too-large") return fail(413, "body-too-large", "This request is too large for the transport. Compact the conversation and retry with less old tool output.");
      return fail(503, "unavailable", "Included AI is temporarily unavailable. Try another connected model.");
    }
  };
}
