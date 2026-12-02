import { describe, expect, it } from "vitest";
import {
  CLAIM_IDLE_MS,
  claimKey,
  claimRefusal,
  claimedPathsOf,
  createFileClaims,
  releasingClaimsOn,
  withFileClaims,
} from "../src/fileClaims.ts";
import type { ToolCallBlock, ToolRunner } from "../src/types.ts";

const a = { id: "chat-a", title: "Header" };
const b = { id: "chat-b", title: "Footer" };

function call(name: string, input: Record<string, unknown>): ToolCallBlock {
  return { type: "tool-call", id: `c-${name}`, name, input };
}

function recorder(): ToolRunner & { readonly ran: string[] } {
  const ran: string[] = [];
  return {
    ran,
    run: async (toolCall) => {
      ran.push(toolCall.name);
      return { content: "ok", isError: false };
    },
  };
}

describe("claimKey", () => {
  it("gives two spellings of one file the same key", () => {
    expect(claimKey("./src\\App.ts")).toBe(claimKey("src/app.ts"));
    expect(claimKey("src//lib/")).toBe("src/lib");
  });
});

describe("claimedPathsOf", () => {
  it("names the files each writing tool touches, and nothing for the rest", () => {
    expect(claimedPathsOf(call("edit_file", { path: "a.ts" }))).toEqual(["a.ts"]);
    expect(claimedPathsOf(call("propose_edit", { path: "a.ts", contents: "" }))).toEqual(["a.ts"]);
    expect(claimedPathsOf(call("delete_file", { path: "a.ts" }))).toEqual(["a.ts"]);
    expect(claimedPathsOf(call("move_file", { from: "a.ts", to: "b.ts" }))).toEqual(["a.ts", "b.ts"]);
    expect(claimedPathsOf(call("read_file", { path: "a.ts" }))).toBeNull();
    expect(claimedPathsOf(call("edit_file", {}))).toBeNull();
  });
});

describe("createFileClaims", () => {
  it("lets the first chat keep writing a file and refuses a second one", () => {
    const claims = createFileClaims();
    expect(claims.claim(a, ["src/app.ts"], 0)).toEqual({ ok: true });
    expect(claims.claim(a, ["src/app.ts"], 10)).toEqual({ ok: true });
    const refused = claims.claim(b, ["SRC/App.ts"], 20);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.claim.owner).toEqual(a);
  });

  it("claims nothing when any one of the files is taken", () => {
    const claims = createFileClaims();
    claims.claim(a, ["b.ts"], 0);
    expect(claims.claim(b, ["a.ts", "b.ts"], 1).ok).toBe(false);
    expect(claims.list(1).map((claim) => claim.path)).toEqual(["b.ts"]);
  });

  it("frees a file when its chat ends its turn", () => {
    const claims = createFileClaims();
    claims.claim(a, ["x.ts"], 0);
    claims.release("chat-a");
    expect(claims.claim(b, ["x.ts"], 1)).toEqual({ ok: true });
  });

  it("lets a claim lapse once its chat stops writing the file", () => {
    const claims = createFileClaims();
    claims.claim(a, ["x.ts"], 0);
    expect(claims.claim(b, ["x.ts"], CLAIM_IDLE_MS - 1).ok).toBe(false);
    claims.claim(a, ["x.ts"], 1_000);
    // Writing again keeps it: the idle clock starts from the last write.
    expect(claims.claim(b, ["x.ts"], CLAIM_IDLE_MS + 500).ok).toBe(false);
    expect(claims.claim(b, ["x.ts"], 1_000 + CLAIM_IDLE_MS)).toEqual({ ok: true });
  });
});

describe("withFileClaims", () => {
  it("refuses another chat's file without running the edit, and says who holds it", async () => {
    const claims = createFileClaims();
    const innerA = recorder();
    const innerB = recorder();
    const runnerA = withFileClaims(innerA, { claims, owner: () => a, now: () => 1_000 });
    const runnerB = withFileClaims(innerB, { claims, owner: () => b, now: () => 31_000 });
    const signal = new AbortController().signal;
    expect((await runnerA.run(call("edit_file", { path: "src/app.ts" }), signal)).isError).toBe(false);
    const refused = await runnerB.run(call("edit_file", { path: "src/app.ts" }), signal);
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain('"Header"');
    expect(refused.content).toContain("30 seconds ago");
    expect(innerB.ran).toEqual([]);
    // Reading the file, or writing another one, is never held up.
    expect((await runnerB.run(call("read_file", { path: "src/app.ts" }), signal)).isError).toBe(false);
    expect((await runnerB.run(call("edit_file", { path: "src/footer.ts" }), signal)).isError).toBe(false);
  });

  it("lets a chat with no conversation open through", async () => {
    const claims = createFileClaims();
    claims.claim(a, ["x.ts"], 0);
    const inner = recorder();
    const result = await withFileClaims(inner, { claims, owner: () => null, now: () => 1 }).run(call("edit_file", { path: "x.ts" }), new AbortController().signal);
    expect(result.isError).toBe(false);
  });
});

describe("releasingClaimsOn", () => {
  it("hands a main chat's files to its forks when it starts them", async () => {
    const claims = createFileClaims();
    claims.claim(a, ["x.ts"], 0);
    const runner = releasingClaimsOn(recorder(), { claims, ownerId: () => "chat-a", tools: new Set(["fork_chats"]) });
    await runner.run(call("read_file", { path: "x.ts" }), new AbortController().signal);
    expect(claims.list(1)).toHaveLength(1);
    await runner.run(call("fork_chats", { tasks: [] }), new AbortController().signal);
    expect(claims.list(1)).toHaveLength(0);
  });
});

describe("claimRefusal", () => {
  it("tells the refused chat what to do rather than to wait idle", () => {
    const text = claimRefusal({ path: "a.ts", owner: a, since: 0, touched: 0 }, 60_000);
    expect(text).toMatch(/not applied/);
    expect(text).toMatch(/send_chat_message/);
    expect(text).toMatch(/60 seconds from now/);
  });
});
