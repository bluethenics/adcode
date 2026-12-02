import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(protected ctx: unknown, protected env: unknown) {}
  },
}));

/** Just enough of a Workers WebSocket: an attachment and a list of what it was sent. */
class FakeSocket {
  attachment: unknown = null;
  sent: unknown[] = [];
  closed: { code: number; reason: string } | null = null;
  serializeAttachment(value: unknown): void { this.attachment = structuredClone(value); }
  deserializeAttachment(): unknown { return this.attachment; }
  send(raw: string): void { this.sent.push(JSON.parse(raw)); }
  close(code: number, reason: string): void { this.closed = { code, reason }; }
  accept(): void {}
}

const pairs: FakeSocket[] = [];
(globalThis as Record<string, unknown>)["WebSocketPair"] = class {
  0 = new FakeSocket();
  1 = new FakeSocket();
  constructor() { pairs.push(this[1]); }
};
// Node's Response refuses status 101; the room only needs it carried through.
const RealResponse = globalThis.Response;
(globalThis as Record<string, unknown>)["Response"] = class extends RealResponse {
  constructor(body: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
    super(body, init?.status === 101 ? { ...init, status: 200 } : init);
  }
  static override json(data: unknown, init?: ResponseInit) { return RealResponse.json(data, init); }
};

const { TeamBell, teamBellRoute, TEAM_BELL_LIMITS } = await import("../src/teamBell.ts");

const ANA = "ana-1a2b3c4d";
const BO = "bo-5e6f7a8b";
const ROOM = "c".repeat(64);

function room() {
  const sockets: FakeSocket[] = [];
  const ctx = {
    acceptWebSocket(socket: FakeSocket) { sockets.push(socket); },
    getWebSockets() { return sockets.filter((socket) => socket.closed === null); },
  };
  const bell = new TeamBell(ctx as never, {} as never);
  const join = async (id: string, name: string): Promise<{ socket: FakeSocket; status: number }> => {
    const response = await bell.fetch(new Request(`https://team.bell/?id=${id}&name=${encodeURIComponent(name)}`, { headers: { upgrade: "websocket" } }));
    return { socket: pairs[pairs.length - 1]!, status: response.status };
  };
  return { bell, join };
}

describe("the team doorbell", () => {
  it("tells everyone who is connected, and rings everyone but the ringer", async () => {
    const { bell, join } = room();
    const { socket: ana } = await join(ANA, "Ana");
    const { socket: bo } = await join(BO, "Bo");
    expect(ana.sent.at(-1)).toEqual({ type: "here", people: [{ id: ANA, name: "Ana" }, { id: BO, name: "Bo" }] });
    bell.webSocketMessage(ana as never, JSON.stringify({ type: "ring" }));
    expect(bo.sent.at(-1)).toEqual({ type: "ring", from: ANA });
    expect(ana.sent.at(-1)).toMatchObject({ type: "here" });
    bo.close(1000, "bye");
    bell.webSocketClose(bo as never);
    expect(ana.sent.at(-1)).toEqual({ type: "here", people: [{ id: ANA, name: "Ana" }] });
  });

  it("counts one person on two computers once", async () => {
    const { join } = room();
    await join(ANA, "Ana");
    const { socket: second } = await join(ANA, "Ana");
    expect(second.sent.at(-1)).toEqual({ type: "here", people: [{ id: ANA, name: "Ana" }] });
  });

  it("refuses anything that is not a person id, and a flood", async () => {
    const { bell, join } = room();
    expect((await join("../x", "Eve")).status).toBe(400);
    const { socket } = await join(ANA, "Ana");
    for (let index = 0; index <= TEAM_BELL_LIMITS.frames; index += 1) bell.webSocketMessage(socket as never, JSON.stringify({ type: "ping" }));
    expect(socket.closed?.code).toBe(1008);
  });

  it("needs an ADCode sign-in and a room name that is a hash", async () => {
    const env = { TEAM_BELLS: { getByName: vi.fn(() => ({ fetch: async () => new Response(null, { status: 204 }) })) } };
    const verify = async (token: string) => (token === "good" ? { uid: "u1" } : null);
    const ask = (path: string, token: string | null) => teamBellRoute(
      new Request(`https://projects.bluethenics.com${path}?id=${ANA}`, { headers: { upgrade: "websocket", ...(token === null ? {} : { authorization: `Bearer ${token}` }) } }),
      env as never, verify,
    );
    expect((await ask(`/team/bell/${ROOM}`, null)).status).toBe(401);
    expect((await ask(`/team/bell/${ROOM}`, "bad")).status).toBe(401);
    expect((await ask("/team/bell/owner-repo", "good")).status).toBe(404);
    expect((await ask(`/team/bell/${ROOM}`, "good")).status).toBe(204);
    expect(env.TEAM_BELLS.getByName).toHaveBeenCalledWith(ROOM);
  });
});
