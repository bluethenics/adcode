// oxlint-disable effecttsgo/global-fetch -- This Electron main-process adapter runs outside Effect, like the other ADCode account calls.
import { Record, Schema } from "effect";
import { AdcodeCommunityRequest, AdcodeCommunityResponses } from "@t3tools/contracts";
import type { TokenProvider } from "@adcode/ads";

const decodeCommunityRequest = Schema.decodeUnknownOption(AdcodeCommunityRequest);
const decodeCommunityReply = Record.map(AdcodeCommunityResponses, (schema) =>
  Schema.decodeUnknownSync(schema),
);

function relayRequest(req: AdcodeCommunityRequest) {
  const base = "artifacts/" + ("id" in req ? req.id : "");
  const query = "key" in req && req.key ? "?key=" + req.key : "";
  const path = base + "/room/";
  switch (req.action) {
    case "profile":
      return { path: "me" };
    case "read":
      return { path: "activity/read", body: {} };
    case "plugins":
    case "projects":
      return {
        path:
          (req.action === "projects" ? "artifacts" : "plugins") +
          "?" +
          new URLSearchParams({ sort: req.sort, q: req.query }),
        public: true,
      };
    case "plugin":
      return { path: "plugins/" + req.id, public: true };
    case "install":
      return { path: "plugins/" + req.id + "/install", body: { version: req.version } };
    case "uninstall":
      return { path: "plugins/" + req.id + "/uninstall", body: {} };
    case "withdrawPrompt":
      return { path: "plugins/" + req.id + "/delete", body: {} };
    case "withdrawProject":
      return { path: base + "/delete", body: {} };
    case "publishPrompt":
      return {
        path: "plugins/publish",
        body: {
          ownerName: req.name,
          notes: "",
          manifest: {
            format: 1,
            id: req.id,
            name: req.title,
            description: req.description,
            version: req.version,
            category: "ai-actions",
            tags: [],
            remixOf: req.remixOf ?? null,
            contributes: {
              actions: [{ id: "prompt", title: req.title, uses: "nothing", prompt: req.prompt }],
            },
          },
        },
      };
    case "share":
      return {
        path: "artifacts/publish",
        body: {
          ownerName: req.name,
          title: req.title,
          description: req.description,
          tags: [],
          visibility: "private",
          files: req.files,
        },
      };
    case "project":
      return { path: base + query };
    case "copy":
      return { path: base + "/remix", body: { key: req.key } };
    case "rotate":
      return { path: base + "/rotate", body: {} };
    case "room":
      return { path: base + "/room" + query };
    case "join":
      return { path: path + "join" + query, body: { name: req.name, watching: false } };
    case "open":
      return { path: path + "open", body: { name: req.name, task: req.task } };
    case "leave":
    case "close":
      return { path: path + req.action + query, body: {} };
    case "post":
      return { path: path + "action" + query, body: { action: "post", text: req.message } };
    case "step":
      return {
        path: path + "action" + query,
        body: { action: "plan", operation: "add", title: req.title },
      };
    case "updateStep":
      return {
        path: path + "action" + query,
        body: { action: "plan", operation: "move", id: req.step, status: req.status },
      };
    case "heartbeat":
      return { path: path + "action" + query, body: { action: "heartbeat" } };
    case "proposal":
      return {
        path: base + "/improvements",
        body: {
          key: req.key,
          authorName: req.name,
          baseVersion: req.baseVersion,
          title: req.title,
          message: req.message,
          changes: req.changes.map((entry) => ({
            ...entry,
            kind: entry.before === null ? "added" : entry.after === null ? "deleted" : "modified",
          })),
        },
      };
    case "review":
      return { path: "improvements/" + req.id };
    case "decide":
      return { path: "improvements/" + req.id + "/decide", body: { accept: req.accept } };
  }
}

const relayOrigin = "https://projects.bluethenics.com";

export async function communityRequest(
  input: unknown,
  tokens: TokenProvider,
  uid: () => string | null,
  devOrigin?: string,
) {
  const parsed = decodeCommunityRequest(input);
  if (parsed._tag === "None") return { error: "invalid" };
  const req = parsed.value;
  const op = relayRequest(req);
  const owner = uid();
  const local = devOrigin !== undefined;
  if (local && !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(devOrigin)) return { error: "unavailable" };
  if (!op.public && !owner && !local) return { error: "login" };
  const headers: Record<string, string> = {};
  if (!op.public) {
    if (local) headers.authorization = "Bearer dev-token";
    else {
      const token = await tokens.getToken().catch(() => null);
      if (!token?.ok || owner !== uid()) return { error: "login" };
      headers.authorization = "Bearer " + token.value;
    }
  }
  try {
    const body = op.body ? JSON.stringify(op.body) : undefined;
    if (body && new TextEncoder().encode(body).length > 6_000_000) return { error: "invalid" };
    if (body) headers["content-type"] = "application/json";
    const response = await fetch((devOrigin ?? relayOrigin) + "/community/" + op.path, {
      headers,
      method: body ? "POST" : "GET",
      ...(body ? { body } : {}),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(req.action === "copy" || req.action === "share" ? 45000 : 15000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401) return { error: "login" };
      if (response.status === 403 || response.status === 404) return { error: "access" };
      if (response.status === 409) return { error: "conflict" };
      if (response.status === 400 || response.status === 413) return { error: "invalid" };
      if (response.status === 429) return { error: "limit" };
      return { error: "unavailable" };
    }
    if (!response.body) return { error: "unavailable" };
    const reader = response.body.getReader();
    let length = 0;
    const decoder = new TextDecoder();
    let raw = "";
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > 6_000_000) {
        await reader.cancel();
        return { error: "unavailable" };
      }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    if (!op.public && uid() !== owner) return { error: "login" };
    const payload: unknown = JSON.parse(raw + decoder.decode());
    return { value: decodeCommunityReply[req.action](payload) };
  } catch {
    return { error: "unavailable" };
  }
}
