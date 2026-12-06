/**
 * The advertiser API as an MCP server: `POST /v1/advertiser-api/mcp`, Streamable HTTP, stateless.
 *
 * One JSON-RPC message per POST (no batches, at most 64 KiB), answered with plain JSON - no session,
 * no stream, nothing kept between requests. Every tool is one operation from advertiserApiOps.ts
 * with the same scope as its REST route, so a key sees and can call exactly what it could over REST:
 * `tools/list` shows only the tools its scopes allow, and calling another is a tool error
 * (`insufficient_scope`), never a silent success. There is no tool for keys, top-ups or payments.
 */
import {
  OP_SCOPE,
  createCampaignOp,
  createCard,
  deliveryReport,
  getAccount,
  getBilling,
  getCampaign,
  listCampaignsOp,
  listConversionsOp,
  listPlacements,
  setStatus,
  updateCampaign,
  type OpContext,
  type OpName,
  type OpResult,
} from "./advertiserApiOps.ts";

export const MCP_MAX_BODY = 64 * 1024;
/** Newest first; an unknown version asked for in `initialize` gets the newest. */
export const MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

type Args = Record<string, unknown>;
type JsonSchema = Record<string, unknown>;

interface Tool {
  name: string;
  op: OpName;
  description: string;
  inputSchema: JsonSchema;
  readOnly: boolean;
  run: (ctx: OpContext, args: Args) => Promise<OpResult>;
}

const str = (args: Args, key: string): string | null => (typeof args[key] === "string" ? args[key] : null);
const strings = (args: Args, key: string): string[] => (Array.isArray(args[key]) ? (args[key] as unknown[]).filter((value): value is string => typeof value === "string") : []);
const campaignIdSchema = { type: "string", description: "The campaign's id, from list_campaigns." };
const micros = (what: string): JsonSchema => ({ type: "string", pattern: "^[0-9]{1,19}$", description: `${what}, in micro-dollars as a string (1 USD = "1000000").` });
const daySchema = (what: string): JsonSchema => ({ type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: `${what}, a UTC day (YYYY-MM-DD).` });
const object = (properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema => ({ type: "object", properties, required, additionalProperties: false });
const missing = (what: string): OpResult => ({ ok: false, status: 400, error: "invalid_input", message: `${what} is required.` });

const TOOLS: readonly Tool[] = [
  { name: "get_account", op: "getAccount", readOnly: true, description: "The advertiser account this key acts for: name, status, balances (paid, held by active campaigns, free), and the key's own scopes. Call this first.", inputSchema: object({}), run: (ctx) => getAccount(ctx) },
  { name: "get_billing", op: "getBilling", readOnly: true, description: "Balances and past deposits, read-only. Credits are added on the website only; no tool can add money.", inputSchema: object({}), run: (ctx) => getBilling(ctx) },
  { name: "list_placements", op: "listPlacements", readOnly: true, description: "The places in the ADCode desktop app where sponsored cards appear, and whether each is on.", inputSchema: object({}), run: (ctx) => listPlacements(ctx) },
  { name: "list_campaigns", op: "listCampaigns", readOnly: true, description: "Every campaign on the account with status, bid, budget, spend, views and clicks to date.", inputSchema: object({}), run: (ctx) => listCampaignsOp(ctx) },
  { name: "get_campaign", op: "getCampaign", readOnly: true, description: "One campaign and its cards, including each card's review status.", inputSchema: object({ campaignId: campaignIdSchema }, ["campaignId"]), run: (ctx, args) => { const id = str(args, "campaignId"); return id === null ? Promise.resolve(missing("campaignId")) : getCampaign(ctx, id); } },
  {
    name: "create_campaign", op: "createCampaign", readOnly: false,
    description: "Create a campaign. It starts paused, so nothing spends until resume_campaign, which reserves its whole budget from the paid balance and refuses if the balance is short.",
    inputSchema: object({ name: { type: "string", minLength: 1, maxLength: 80 }, cpmMicros: micros("The most to pay per 1,000 verified views"), budgetMicros: micros("The campaign's total budget"), targetTags: { type: "array", items: { type: "string" }, description: "Audience tags (e.g. typescript) and countries as geo:XX. Empty for everyone." } }, ["name", "cpmMicros", "budgetMicros"]),
    run: (ctx, args) => createCampaignOp(ctx, { ...args, targetTags: Array.isArray(args["targetTags"]) ? args["targetTags"] : [] }),
  },
  {
    name: "update_campaign", op: "updateCampaign", readOnly: false,
    description: "Change a paused campaign's name, bid, budget or targeting. Only the fields given change. Pause an active campaign first.",
    inputSchema: object({ campaignId: campaignIdSchema, name: { type: "string", minLength: 1, maxLength: 80 }, cpmMicros: micros("New bid per 1,000 views"), budgetMicros: micros("New total budget, not below what is already spent"), targetTags: { type: "array", items: { type: "string" } } }, ["campaignId"]),
    run: (ctx, args) => {
      const id = str(args, "campaignId");
      if (id === null) return Promise.resolve(missing("campaignId"));
      const patch = Object.fromEntries(["name", "cpmMicros", "budgetMicros", "targetTags"].filter((key) => key in args).map((key) => [key, args[key]]));
      return updateCampaign(ctx, id, patch);
    },
  },
  { name: "pause_campaign", op: "pauseCampaign", readOnly: false, description: "Pause a campaign. Its unspent budget is released back to the free balance.", inputSchema: object({ campaignId: campaignIdSchema }, ["campaignId"]), run: (ctx, args) => { const id = str(args, "campaignId"); return id === null ? Promise.resolve(missing("campaignId")) : setStatus(ctx, id, "paused"); } },
  { name: "resume_campaign", op: "resumeCampaign", readOnly: false, description: "Set a paused campaign live. Needs an approved card and enough free paid balance for the rest of its budget, which is then reserved.", inputSchema: object({ campaignId: campaignIdSchema }, ["campaignId"]), run: (ctx, args) => { const id = str(args, "campaignId"); return id === null ? Promise.resolve(missing("campaignId")) : setStatus(ctx, id, "active"); } },
  {
    name: "create_card", op: "createCard", readOnly: false,
    description: "Add a card (the ad itself) to a campaign. A new advertiser's cards are held for a person to review before they show, exactly as on the website. Logos are https URLs.",
    inputSchema: object({ campaignId: campaignIdSchema, advertiser: { type: "string", description: "The brand name shown on the card." }, headline: { type: "string" }, body: { type: "string" }, clickUrl: { type: "string", description: "Where the card links: an https URL." }, logoLight: { type: "string", description: "https URL of the logo for light themes." }, logoDark: { type: "string", description: "https URL of the logo for dark themes." } }, ["campaignId", "advertiser", "headline", "clickUrl", "logoLight", "logoDark"]),
    run: (ctx, args) => { const id = str(args, "campaignId"); if (id === null) return Promise.resolve(missing("campaignId")); const { campaignId: _id, ...card } = args; return createCard(ctx, id, card); },
  },
  {
    name: "get_delivery_report", op: "deliveryReport", readOnly: true,
    description: "Verified views, clicks, spend and reported conversions per UTC day, by campaign (the website's own numbers) or by card. Last 30 days unless from/to are given; at most 366 days.",
    inputSchema: object({ from: daySchema("First day"), to: daySchema("Last day, inclusive"), groupBy: { type: "string", enum: ["campaign", "card"] }, campaignIds: { type: "array", items: { type: "string" }, maxItems: 100 } }),
    run: (ctx, args) => deliveryReport(ctx, { from: str(args, "from"), to: str(args, "to"), groupBy: str(args, "groupBy"), campaignIds: strings(args, "campaignIds") }),
  },
  {
    name: "list_conversions", op: "listConversions", readOnly: true,
    description: "Conversions your server reported, newest first, with the campaign and card each was attributed to. Pass nextCursor back as cursor for the next page.",
    inputSchema: object({ from: daySchema("First day"), to: daySchema("Last day, inclusive"), campaignIds: { type: "array", items: { type: "string" }, maxItems: 100 }, eventTypes: { type: "array", items: { type: "string" }, maxItems: 100 }, includeTest: { type: "boolean" }, limit: { type: "integer", minimum: 1, maximum: 1000 }, cursor: { type: "string" } }),
    run: (ctx, args) => listConversionsOp(ctx, { from: str(args, "from"), to: str(args, "to"), campaignIds: strings(args, "campaignIds"), eventTypes: strings(args, "eventTypes"), includeTest: args["includeTest"] === true, limit: typeof args["limit"] === "number" ? args["limit"] : null, cursor: str(args, "cursor"), all: false }),
  },
];

const allowed = (ctx: OpContext, tool: Tool): boolean => ctx.principal.key.scopes.includes(OP_SCOPE[tool.op]);

const reply = (status: number, value: unknown): Response =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const rpcError = (id: unknown, code: number, message: string, status = 200): Response => reply(status, { jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function handleMcp(ctx: OpContext, text: string, versionHeader: string | null): Promise<Response> {
  if (versionHeader !== null && !(MCP_VERSIONS as readonly string[]).includes(versionHeader)) {
    return rpcError(null, -32600, `Unsupported MCP-Protocol-Version. Supported: ${MCP_VERSIONS.join(", ")}.`, 400);
  }
  let message: unknown;
  try { message = JSON.parse(text); } catch { return rpcError(null, -32700, "Parse error: send one JSON-RPC message.", 400); }
  if (Array.isArray(message)) return rpcError(null, -32600, "Batches are not supported: send one JSON-RPC message per request.", 400);
  if (typeof message !== "object" || message === null || (message as Args)["jsonrpc"] !== "2.0") return rpcError(null, -32600, "Not a JSON-RPC 2.0 message.", 400);
  const { id, method, params } = message as Args;
  // A notification or a response to us: accepted, nothing to say.
  if (typeof method !== "string" || id === undefined) return new Response(null, { status: 202, headers: { "cache-control": "no-store" } });
  if (typeof id !== "string" && typeof id !== "number") return rpcError(null, -32600, "id is a string or a number.", 400);
  const args: Args = typeof params === "object" && params !== null && !Array.isArray(params) ? (params as Args) : {};

  switch (method) {
    case "initialize": {
      const asked = args["protocolVersion"];
      const protocolVersion = typeof asked === "string" && (MCP_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_VERSIONS[0];
      return reply(200, {
        jsonrpc: "2.0", id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "adcode-ads", title: "ADCode Ads", version: "1.0.0" },
          instructions: "Manage ADCode sponsored-card campaigns and read their reports. Call get_account first. Money is in micro-dollars as strings (1 USD = \"1000000\"); days are UTC. Campaigns start paused; resume_campaign reserves the budget from the paid balance. No tool can add credits, pay, or manage keys.",
        },
      });
    }
    case "ping":
      return reply(200, { jsonrpc: "2.0", id, result: {} });
    case "tools/list":
      return reply(200, {
        jsonrpc: "2.0", id,
        result: {
          tools: TOOLS.filter((tool) => allowed(ctx, tool)).map((tool) => ({
            name: tool.name, description: tool.description, inputSchema: tool.inputSchema,
            annotations: { readOnlyHint: tool.readOnly, destructiveHint: false, idempotentHint: tool.readOnly, openWorldHint: false },
          })),
        },
      });
    case "tools/call": {
      const name = args["name"];
      const tool = TOOLS.find((one) => one.name === name);
      if (tool === undefined) return rpcError(id, -32602, `Unknown tool: ${typeof name === "string" ? name.slice(0, 64) : "(none)"}.`);
      const input = args["arguments"] ?? {};
      if (typeof input !== "object" || input === null || Array.isArray(input)) return rpcError(id, -32602, "arguments is an object.");
      const result: OpResult = allowed(ctx, tool)
        ? await tool.run(ctx, input as Args)
        : { ok: false, status: 403, error: "insufficient_scope", message: `${tool.name} needs a key with the ${OP_SCOPE[tool.op]} scope.` };
      if (!result.ok) {
        return reply(200, { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: `${result.error}: ${result.message}` }], structuredContent: { error: result.error, message: result.message } } });
      }
      const value = result.value as Record<string, unknown>;
      return reply(200, { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value } });
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method.slice(0, 64)}.`);
  }
}
