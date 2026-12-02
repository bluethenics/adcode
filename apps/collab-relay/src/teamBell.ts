/**
 * The team doorbell: the one part of Team on GitHub that runs on ADCode's servers.
 *
 * A team's status lives on GitHub (its adcode-team branch), and GitHub cannot tell a
 * teammate's ADCode that something changed. This room does exactly that and nothing else:
 * when one member's ADCode saves to GitHub it rings, and every other member's ADCode
 * fetches. It also says who is connected right now, which GitHub cannot know either.
 *
 * It holds no content. A ring carries the ringer's person id; presence is each connection's
 * id and name. Nothing is stored, logged or kept after the last connection closes.
 *
 * The room's name is the sha256 of a secret in the branch's team.json, so only people who
 * can read the repository can find the room - the relay never learns which repository it
 * is. Joining also takes an ADCode sign-in (`teamBellRoute`), like every relay room.
 */
import { DurableObject } from "cloudflare:workers";
import { bannedResponse } from "../../cloud/src/accountGate.ts";

interface Attachment {
  readonly id: string;
  readonly name: string;
  minute: number;
  count: number;
}

export const TEAM_BELL_LIMITS = {
  /** Connections in one team's room: people, each with a computer or two. */
  sockets: 60,
  frame: 1024,
  /** Frames a minute from one connection; a ring follows a save, at most a few a minute. */
  frames: 120,
} as const;

const PERSON_ID = /^[a-z0-9][a-z0-9-]{0,23}-[a-f0-9]{8}$/;

const clean = (value: string | null, max: number): string => (value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);

export class TeamBell extends DurableObject<CollabRelayEnv> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("WebSocket required", { status: 426 });
    const id = url.searchParams.get("id") ?? "";
    if (!PERSON_ID.test(id)) return new Response("Invalid person", { status: 400 });
    if (this.ctx.getWebSockets().length >= TEAM_BELL_LIMITS.sockets) return new Response("Room full", { status: 409 });
    const pair = new WebSocketPair();
    const meta: Attachment = { id, name: clean(url.searchParams.get("name"), 60) || "Teammate", minute: 0, count: 0 };
    pair[1].serializeAttachment(meta);
    this.ctx.acceptWebSocket(pair[1]);
    this.here();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private send(socket: WebSocket, value: unknown): void {
    try { socket.send(JSON.stringify(value)); } catch { try { socket.close(1011, "Connection failed"); } catch { /* Gone. */ } }
  }

  /** Everyone is told who is connected, every time that changes. */
  private here(leaving?: WebSocket): void {
    const live = this.ctx.getWebSockets().filter((socket) => socket !== leaving);
    const people = new Map<string, string>();
    for (const socket of live) {
      const meta = socket.deserializeAttachment() as Attachment;
      people.set(meta.id, meta.name);
    }
    const frame = { type: "here", people: [...people].map(([id, name]) => ({ id, name })) };
    for (const socket of live) this.send(socket, frame);
  }

  webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): void {
    const meta = socket.deserializeAttachment() as Attachment;
    if (typeof raw !== "string" || raw.length > TEAM_BELL_LIMITS.frame) { socket.close(1009, "Frame too large"); return; }
    const minute = Math.floor(Date.now() / 60_000);
    if (meta.minute !== minute) { meta.minute = minute; meta.count = 0; }
    meta.count += 1;
    if (meta.count > TEAM_BELL_LIMITS.frames) { socket.close(1008, "Too many messages"); return; }
    socket.serializeAttachment(meta);
    let frame: { type?: unknown };
    try { frame = JSON.parse(raw) as typeof frame; } catch { socket.close(1003, "Invalid frame"); return; }
    if (frame.type === "ping") { this.send(socket, { type: "pong" }); return; }
    if (frame.type !== "ring") return;
    for (const other of this.ctx.getWebSockets()) if (other !== socket) this.send(other, { type: "ring", from: meta.id });
  }

  webSocketClose(socket: WebSocket): void {
    this.here(socket);
  }

  webSocketError(socket: WebSocket): void {
    try { socket.close(1011, "Connection failed"); } catch { /* Gone. */ }
    this.here(socket);
  }
}

/** `/team/bell/<room>`: an ADCode sign-in, then the room named in the path. */
export async function teamBellRoute(
  request: Request,
  env: CollabRelayEnv,
  verify: (token: string) => Promise<{ uid: string } | null>,
  isBanned: (uid: string) => Promise<boolean> = async () => false,
): Promise<Response> {
  const url = new URL(request.url);
  const room = /^\/team\/bell\/([a-f0-9]{64})$/.exec(url.pathname)?.[1];
  if (room === undefined) return Response.json({ error: "Not found." }, { status: 404 });
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return Response.json({ error: "WebSocket required." }, { status: 426 });
  const header = request.headers.get("authorization") ?? "";
  const who = header.startsWith("Bearer ") ? await verify(header.slice(7).trim()) : null;
  if (who === null) return Response.json({ error: "Sign in to ADCode to hear your team live." }, { status: 401 });
  if (await isBanned(who.uid)) return bannedResponse();
  const target = new URL("https://team.bell/");
  target.search = url.search;
  return env.TEAM_BELLS.getByName(room).fetch(new Request(target, request));
}
