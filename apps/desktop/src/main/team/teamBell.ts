/**
 * This ADCode's connection to a team's doorbell on the ADCode relay (collab-relay
 * teamBell.ts): ring after saving to GitHub, hear when a teammate did, and learn who is
 * connected. Optional by design - signed out, offline, or before the relay has the room, the
 * team still works from GitHub and is read before each turn and while Team is open.
 */
import WebSocket from "ws";
import type { TeamBellLink, TeamBellOptions } from "./teamService.ts";

export interface TeamBellDeps {
  readonly origin: () => string;
  /** The ADCode sign-in, or null when signed out. */
  readonly token: () => Promise<string | null>;
  readonly log?: (message: string) => void;
}

/** Waits between reconnects; a relay without the room yet is tried again only rarely. */
const RETRY_MS = [5_000, 15_000, 60_000, 5 * 60_000] as const;
const NOT_HERE_MS = 30 * 60_000;

export function connectTeamBell(deps: TeamBellDeps, options: TeamBellOptions): TeamBellLink {
  let socket: WebSocket | null = null;
  let closed = false;
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  function later(ms: number): void {
    if (closed) return;
    retry = setTimeout(() => { retry = null; void open(); }, ms);
    retry.unref?.();
  }

  async function open(): Promise<void> {
    if (closed) return;
    const token = await deps.token().catch(() => null);
    if (token === null) { later(NOT_HERE_MS); return; }
    const query = new URLSearchParams({ id: options.id, name: options.name });
    const url = `${deps.origin().replace(/^https:/, "wss:").replace(/^http:/, "ws:")}/team/bell/${options.room}?${query}`;
    const next = new WebSocket(url, { headers: { authorization: `Bearer ${token}` }, maxPayload: 64 * 1024, handshakeTimeout: 15_000 });
    socket = next;
    next.on("open", () => {
      failures = 0;
      options.onLive(true);
      heartbeat = setInterval(() => { if (next.readyState === WebSocket.OPEN) next.send('{"type":"ping"}'); }, 30_000);
      heartbeat.unref?.();
    });
    next.on("message", (raw) => {
      let frame: { type?: unknown; people?: unknown };
      try { frame = JSON.parse(raw.toString()) as typeof frame; } catch { return; }
      if (frame.type === "ring") options.onRing();
      if (frame.type === "here" && Array.isArray(frame.people)) {
        options.onHere(frame.people.map((one) => (typeof one === "object" && one !== null ? (one as { id?: unknown }).id : null)).filter((id): id is string => typeof id === "string"));
      }
    });
    // A relay that does not have the room yet answers 404: not an outage, so wait long.
    next.on("unexpected-response", (_request, response) => {
      deps.log?.(`Team doorbell: the relay answered ${String(response.statusCode)}`);
      failures = response.statusCode === 404 || response.statusCode === 401 ? RETRY_MS.length : failures;
      next.terminate();
    });
    next.on("error", () => undefined);
    next.on("close", () => {
      if (heartbeat !== null) clearInterval(heartbeat);
      heartbeat = null;
      if (socket === next) socket = null;
      options.onLive(false);
      options.onHere([]);
      if (closed) return;
      const wait = failures >= RETRY_MS.length ? NOT_HERE_MS : RETRY_MS[failures]!;
      failures += 1;
      later(wait);
    });
  }

  void open();
  return {
    ring() {
      if (socket?.readyState === WebSocket.OPEN) socket.send('{"type":"ring"}');
    },
    close() {
      closed = true;
      if (retry !== null) clearTimeout(retry);
      if (heartbeat !== null) clearInterval(heartbeat);
      socket?.close(1000);
      socket = null;
    },
  };
}
