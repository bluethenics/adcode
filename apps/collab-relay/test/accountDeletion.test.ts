import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(protected ctx: unknown, protected env: unknown) {}
  },
}));

import { SharedProject } from "../src/projects.ts";
import { CommunityHub } from "../src/community.ts";
import { blankManifest } from "../../../packages/community/src/index.ts";

/** A Durable Object's SQL storage, backed by a real in-memory SQLite database. */
function state() {
  const db = new DatabaseSync(":memory:");
  const sql = {
    exec(query: string, ...args: unknown[]) {
      const statement = db.prepare(query);
      const rows = /^\s*SELECT/i.test(query) ? statement.all(...(args as never[])).map((row) => ({ ...row })) : (statement.run(...(args as never[])), []);
      return { toArray: () => rows, one: () => rows[0] };
    },
  };
  const transactionSync = <T>(run: () => T): T => {
    db.exec("SAVEPOINT tx");
    try { const result = run(); db.exec("RELEASE tx"); return result; } catch (error) { db.exec("ROLLBACK TO tx"); db.exec("RELEASE tx"); throw error; }
  };
  return { storage: { sql, transactionSync, deleteAll: async () => {} } };
}

const env = { ENTITLEMENTS: { getPlan: async () => ({ plan: "free", endsAt: 0 }) } };
const ID = "a".repeat(64);

async function project(...members: string[]) {
  const shared = new SharedProject(state() as never, env as never);
  shared.initialize(ID, "owner", "Todo", "ada/todo", "Owner Name");
  const invite = (await shared.snapshot("owner")).invite!.split(":")[2]!;
  for (const uid of members) await shared.admit(uid, `${uid} name`, invite);
  shared.createSession("owner", "Plan", "s1");
  shared.post("owner", "s1", "Let's build it", "m1", false);
  return shared;
}

describe("a shared project when an account is deleted", () => {
  it("passes to the member who joined first, with the owner's messages kept as Former member", async () => {
    const shared = await project("ben", "cat");
    expect(shared.forgetAccount("owner")).toMatchObject({ kind: "handed-over", heir: "ben", repository: "ada/todo" });
    const view = await shared.snapshot("ben");
    expect(view.ownerId).toBe("ben");
    expect(view.members.map((m) => m.uid)).toEqual(["ben", "cat"]);
    expect(view.messages.map((m) => [m.authorId, m.authorName, m.text])).toEqual([["deleted", "Former member", "Let's build it"]]);
    expect(view.sessions[0]?.createdBy).toBe("deleted");
    // The owner is a stranger to it now.
    await expect(shared.snapshot("owner")).rejects.toThrow(/not a member/);
  });

  it("is deleted when nobody else is in it", async () => {
    const shared = await project();
    expect(shared.forgetAccount("owner")).toEqual({ kind: "deleted" });
    await expect(shared.snapshot("owner")).rejects.toThrow(/not found|not a member/);
  });

  it("only loses a member who leaves, and rotates the invite", async () => {
    const shared = await project("ben");
    const before = (await shared.snapshot("owner")).invite;
    expect(shared.forgetAccount("ben")).toEqual({ kind: "left" });
    const view = await shared.snapshot("owner");
    expect(view.members.map((m) => m.uid)).toEqual(["owner"]);
    expect(view.invite).not.toBe(before);
    // Already gone: running it again changes nothing.
    expect(shared.forgetAccount("ben")).toEqual({ kind: "left" });
  });
});

describe("the community when an account is deleted", () => {
  it("removes what they published and credits their improvements to Former member", () => {
    const hub = new CommunityHub(state() as never, {} as never);
    hub.publishPlugin("ana", "Ana", { ...blankManifest("Explain simply") }, "First");
    hub.install("ben", "explain-simply");
    hub.publishPlugin("ben", "Ben", { ...blankManifest("Tidy code") }, "First");
    hub.install("ana", "tidy-code");
    expect(hub.forgetAccount("ana")).toMatchObject({ plugins: 1, artifacts: 0 });
    expect(hub.listPlugins("trending", "", null, 10, 0).map((one) => one.id)).toEqual(["tidy-code"]);
    expect(hub.me("ana").plugins).toEqual([]);
    expect(hub.forgetAccount("ana")).toMatchObject({ plugins: 0, artifacts: 0 });
  });
});
