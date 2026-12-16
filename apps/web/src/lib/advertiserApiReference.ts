/**
 * The advertiser API reference at /advertisers/api, as Markdown for the docs renderer.
 *
 * Written against services/api/src/advertiserApi*.ts. When a route, a field or an error code
 * changes there, change it here in the same commit: this page is the contract advertisers build on.
 */
export const API_REFERENCE_TITLE = "ADCode advertiser API and MCP";
export const API_REFERENCE_DESCRIPTION =
  "Run ADCode campaigns, read delivery and conversion reports, and send conversions from your own server or an AI agent. Scoped keys, JSON or CSV, and an MCP server for Claude Code and Cursor.";

export function apiReferenceMarkdown(origin: string): string {
  const base = `${origin}/v1/advertiser-api`;
  return `## What it does

The advertiser API does four things:

- **Reports.** Verified views, clicks, spend and conversions by day, by campaign or by card, as JSON or CSV.
- **Campaigns.** Create, edit, pause and resume campaigns and add cards, with the same rules as the website.
- **Conversions.** Send sign-ups and sales from your server, so reports show what your cards actually brought in.
- **MCP.** Hand all of the above to an AI agent such as Claude Code or Cursor.

The API never moves money. No key can add credits, pay, refund, or make or revoke keys. Those stay on the website, behind your sign-in.

Base URL: \`${base}\`. Money is in **micro-dollars as strings** (1 USD = \`"1000000"\`), so no figure loses a cent to floating point. Days are **UTC**, written \`YYYY-MM-DD\`, and both ends of a range are included.

## Authentication

Make a key in the [advertiser portal](/portal/api), under **API and agents**. Name it after where it will run, choose what it can do and whether it is live or test, and copy it. **The key is shown once.** ADCode keeps only a SHA-256 hash of it, so a lost key cannot be recovered: revoke it and make another.

Send it as a bearer token on every request:

\`\`\`bash
curl ${base}/account \\
  -H "Authorization: Bearer $ADCODE_ADS_KEY"
\`\`\`

| Prefix | Mode | What it can touch |
| --- | --- | --- |
| \`adcadv_\` | Live | Your real campaigns, reports and conversions, within its scopes |
| \`adcadv_test_\` | Test | Only test clicks and test conversions. Every other route answers \`403 test_mode_key\` |

### Scopes

Each key has one or more scopes. **No scope includes another**, so a reporting key cannot pause a campaign and a conversions key cannot read your spend.

| Scope | Allows |
| --- | --- |
| \`read\` | Account, billing (read-only), placements, campaigns and cards, delivery and conversion reports |
| \`manage\` | Create, edit, pause and resume campaigns, and add cards |
| \`ingest\` | Report conversions, and make test clicks with a test key |

Use one key per system. A key stops working as soon as it is revoked, the advertiser account is suspended, or the person who made it no longer owns the account. Keep keys on servers: API responses carry no CORS headers, so a browser page cannot use a key.

### Limits and errors

Each key gets **120 requests a minute**, counting every route and MCP together. Over that, the answer is \`429\` with a \`Retry-After\` header giving the seconds to wait.

Errors are JSON, \`{ "error": "code", "message": "a sentence" }\`. Retry \`429\` and \`5xx\` with backoff. A \`4xx\` will fail the same way again, so fix the request instead.

| Status | error | Meaning |
| --- | --- | --- |
| 400 | \`invalid_request\`, \`invalid_click_id\`, \`invalid_json\`, \`unsupported_group_by\` | The request is wrong. The message says how |
| 401 | \`unauthorized\` | No key, a malformed or unknown key, or a revoked one. All four look the same |
| 402 | \`insufficient_funds\` | Resuming needs more free paid balance than the account has |
| 403 | \`insufficient_scope\`, \`test_mode_key\`, \`test_click\`, \`account_unavailable\` | The key may not do this |
| 404 | \`not_found\`, \`unknown_click\` | No such object **on this account**. Another advertiser's campaign gives the same 404 |
| 409 | \`invalid_state\`, \`no_approved_card\`, \`duplicate_event_id\`, \`budget_below_spend\` | Not allowed in the current state |
| 422 | \`outside_attribution_window\` | The conversion is more than 30 days after the click, or before it |
| 429 | \`rate_limited\` | Wait for \`Retry-After\` seconds |

## Endpoints

| Method and path | Scope | What it does |
| --- | --- | --- |
| \`GET /account\` | read | Account name, status, balances and this key's own scopes |
| \`GET /billing\` | read | Balances and past deposits. Read-only |
| \`GET /placements\` | read | The places in the app where cards appear |
| \`GET /campaigns\` | read | Every campaign, with spend, views and clicks to date |
| \`GET /campaigns/{id}\` | read | One campaign and its cards |
| \`GET /campaigns/{id}/cards\` | read | A campaign's cards, with their review status |
| \`POST /campaigns\` | manage | Create a campaign. It starts paused |
| \`PATCH /campaigns/{id}\` | manage | Change a paused campaign's name, budget or targeting |
| \`POST /campaigns/{id}/pause\` | manage | Pause it, which releases its unspent budget |
| \`POST /campaigns/{id}/resume\` | manage | Set it live, which reserves its budget from your paid balance |
| \`POST /campaigns/{id}/cards\` | manage | Add a card |
| \`GET /reporting/delivery\` | read | Views, clicks, spend and conversions by day |
| \`GET /reporting/conversions\` | read | The conversions you reported |
| \`POST /conversions\` | ingest | Report one conversion |
| \`POST /test-clicks\` | ingest (test key) | Make a test click id |
| \`POST /mcp\` | any | The MCP server |

### Campaigns

A campaign is created **paused**, as it is on the website. Resuming it reserves the rest of its budget from your paid balance. If the balance is short, resuming answers \`402 insufficient_funds\` and nothing is reserved. Add credits on the website first.

\`\`\`bash
curl -X POST ${base}/campaigns \\
  -H "Authorization: Bearer $ADCODE_ADS_KEY" -H "Content-Type: application/json" \\
  -d '{"name":"Launch week","budgetMicros":"100000000","targetTags":["lang:typescript","geo:US"]}'
\`\`\`

- All active advertisers run at the same flat rate ($1 per 500 verified views / $2 CPM) with equal priority — no bidding. \`budgetMicros\` is the total budget in micro-dollars (inside the limits shown in the portal); \`cpmMicros\` is optional and ignored for priority.
- \`targetTags\` accepts project categories such as \`platform:web\`, \`platform:mobile\`, \`platform:desktop\` or \`platform:backend\`, plus countries such as \`geo:IN\`. Any selected project tag can match. A country filter also has to match. Omit project tags to include users who turn off project matching.
- \`PATCH\` changes only a **paused** campaign, and only the fields you send. An active campaign answers \`409 invalid_state\`, because its budget is held against your balance.

Add a card with \`advertiser\`, \`headline\`, an optional \`body\`, an https \`clickUrl\`, and \`logoLight\` and \`logoDark\`. The logos are https URLs, or small PNG, JPEG or WebP data URLs. A new advertiser's cards wait for a person to review them, as they do on the website. The answer's \`card.status\` is \`pending\` until a card is approved, and a campaign cannot go live without an approved card.

### Delivery report

\`GET /reporting/delivery\` takes these parameters:

- \`from\` and \`to\`: UTC days. The default is the last 30 days, and the most is 366.
- \`groupBy\`: \`campaign\` (the default) or \`card\`.
- \`campaignId\`: repeat it, or separate ids with commas, up to 100.
- \`format=csv\`: returns a CSV file instead of JSON.

\`\`\`bash
curl "${base}/reporting/delivery?from=2026-11-01&to=2026-11-30&groupBy=card" \\
  -H "Authorization: Bearer $ADCODE_ADS_KEY"
\`\`\`

Each row holds \`day\`, \`campaignId\`, \`campaignName\`, \`impressions\` (verified views), \`clicks\`, \`spendMicros\`, \`ctr\`, \`conversions\` and \`conversionValueMicros\`. A card row also has \`cardId\` and \`cardHeadline\`. The answer adds \`totals\` and a \`columns\` list naming each field.

By campaign, these are exactly the figures in the portal's charts. By card, they come from the same billed views and add up to the campaign rows. **Placement and country are not reported**: billed views do not record them yet, so ADCode answers \`400 unsupported_group_by\` rather than estimate.

### Conversion report

\`GET /reporting/conversions\` takes these parameters:

- \`from\` and \`to\`: UTC days.
- \`campaignId\` and \`eventType\`: repeatable filters.
- \`includeTest=true\`: also shows test conversions.
- \`limit\`: 1 to 1,000. The default is 200.
- \`cursor\`: the \`nextCursor\` from the previous page.
- \`format=csv\`: returns up to 10,000 rows at once.

Rows come newest first, each with \`eventId\`, \`eventType\`, \`occurredAt\`, \`receivedAt\`, \`clickId\`, \`campaignId\`, \`cardId\`, \`valueMicros\`, \`currency\` and \`test\`.

## Conversions

### How a click reaches you

Once your account has a **live key with the \`ingest\` scope**, every click on your cards goes through a short ADCode redirect. The redirect records the click and sends the visitor to your card's own link with one extra parameter:

\`\`\`
https://your-site.example/landing?utm_source=adcode&adcclid=c1_Xk3...
\`\`\`

Read \`adcclid\` on your landing page and keep it with the visitor's session, in a first-party cookie or your sign-up record, for up to 30 days. Your UTM parameters pass through untouched. Without such a key, your links stay exactly as you wrote them.

### Reporting one

When the visitor signs up or pays, send the event from **your server**:

\`\`\`bash
curl -X POST ${base}/conversions \\
  -H "Authorization: Bearer $ADCODE_ADS_INGEST_KEY" -H "Content-Type: application/json" \\
  -d '{"clickId":"c1_Xk3...","eventType":"signup_completed","eventId":"user_8841","occurredAt":"2026-12-06T15:04:05Z"}'
\`\`\`

| Field | Required | Notes |
| --- | --- | --- |
| \`clickId\` | yes | The \`adcclid\` value |
| \`eventType\` | yes | snake_case, up to 64 characters. For example \`signup_completed\`, \`trial_started\`, \`subscription_started\` |
| \`eventId\` | yes | Your own id for this event, up to 256 characters. **Send the same one on every retry** |
| \`occurredAt\` | yes | ISO 8601 with a time zone. Keep it the same on retries |
| \`valueMicros\` | no | The event's value in micro-units, as a string, e.g. \`"49000000"\` for 49.00 |
| \`currency\` | with a value | ISO 4217, e.g. \`USD\` |

The possible answers:

- \`200 {"accepted":true,"deduped":false,"campaignId":"..."}\`: recorded.
- \`200 {"accepted":true,"deduped":true}\`: you sent this \`eventId\` for this click before. It is a success, and nothing is counted twice.
- \`409 duplicate_event_id\`: that \`eventId\` is already on a different click. Do not retry.
- \`404 unknown_click\`: no such click on your account. A click on another advertiser's card always reads this way.
- \`422 outside_attribution_window\`: the event is more than **30 days** after the click, before it, or in the future.

Reporting a conversion never bills you or pays anyone. It only shows up in your reports.

### Testing an integration

Make a test key with \`ingest\`. Then call \`POST /test-clicks\` to get a \`tc1_...\` click id, and report conversions on it with the same test key. Test conversions appear only with \`includeTest=true\` and never touch live figures. A live key refuses test click ids, and a test key refuses live ones.

## MCP for AI agents

\`POST ${base}/mcp\` is an MCP server over **Streamable HTTP**. It is stateless: each POST carries one JSON-RPC message of at most 64 KiB and gets a plain JSON answer. It needs a live key, and an agent sees only the tools its key's scopes allow.

**Claude Code:**

\`\`\`bash
claude mcp add --transport http adcode-ads ${base}/mcp \\
  --header "Authorization: Bearer $ADCODE_ADS_KEY"
\`\`\`

**Cursor, Windsurf or VS Code** (\`mcp.json\`):

\`\`\`json
{
  "mcpServers": {
    "adcode-ads": {
      "url": "${base}/mcp",
      "headers": { "Authorization": "Bearer adcadv_..." }
    }
  }
}
\`\`\`

| Tool | Scope | Does |
| --- | --- | --- |
| \`get_account\` | read | Account, balances and the key's scopes. Have the agent call it first |
| \`get_billing\` | read | Balances and past deposits, read-only |
| \`list_placements\` | read | Where cards appear |
| \`list_campaigns\`, \`get_campaign\` | read | Campaigns and their cards |
| \`get_delivery_report\` | read | The delivery report |
| \`list_conversions\` | read | The conversion report |
| \`create_campaign\`, \`update_campaign\` | manage | Create a campaign, or change a paused one |
| \`pause_campaign\`, \`resume_campaign\` | manage | Stop or start spending |
| \`create_card\` | manage | Add a card. A new advertiser's cards wait for review |

A refusal comes back as a tool result with \`isError: true\` and \`structuredContent.error\` set to the same codes as the REST API. For an agent that only reads reports, give it a \`read\`-only key. It then cannot change anything, whatever it is asked.
`;
}
