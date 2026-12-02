import { describe, expect, it } from "vitest";
import {
  SUMMARY_OPEN,
  restoreHistory,
  summaryCoverage,
  withSummary,
  pruneSessions,
  searchSessions,
  sortSessions,
  titleFor,
  validateSession,
  withMessage,
  type ChatMessage,
  type ChatSession,
} from "@adcode/ai";

const message = (role: "user" | "assistant", text: string, at = 1): ChatMessage => ({
  role,
  text,
  at,
});

const session = (id: string, updatedAt: number, messages: ChatMessage[] = []): ChatSession => ({
  id,
  title: titleFor(messages),
  renamed: false,
  createdAt: 0,
  updatedAt,
  messages,
});

describe("titleFor", () => {
  it("uses the first thing asked", () => {
    expect(titleFor([message("user", "Why is the ledger append-only?")])).toBe(
      "Why is the ledger append-only?",
    );
  });

  it("leaves the attachment bookkeeping out, unless files were all that was sent", () => {
    expect(titleFor([message("user", "/review focus on auth\n[Attached: uncommitted-changes.diff]")])).toBe("/review focus on auth");
    expect(titleFor([message("user", "\n[Attached: mockup.png, notes.md]")])).toBe("mockup.png, notes.md");
    expect(titleFor([message("user", "Explain [Attached: x] in the README")])).toBe("Explain [Attached: x] in the README");
  });

  it("ignores the assistant's opening", () => {
    const messages = [message("assistant", "Hello!"), message("user", "Fix the build")];
    expect(titleFor(messages)).toBe("Fix the build");
  });

  it("collapses whitespace", () => {
    expect(titleFor([message("user", "  two\n\nlines  ")])).toBe("two lines");
  });

  it("cuts a long question at a word", () => {
    const long = titleFor([message("user", "a".repeat(10) + " " + "b".repeat(60))]);
    expect(long.endsWith("…")).toBe(true);
    expect(long.length).toBeLessThanOrEqual(50);
  });

  it("hard-cuts a single very long word", () => {
    // No good break exists, and pretending otherwise would return an empty title.
    const long = titleFor([message("user", "x".repeat(200))]);
    expect(long.length).toBeLessThanOrEqual(50);
    expect(long.startsWith("xxx")).toBe(true);
  });

  it("names an empty conversation", () => {
    expect(titleFor([])).toBe("New conversation");
    expect(titleFor([message("user", "   ")])).toBe("New conversation");
  });
});

describe("sortSessions", () => {
  it("puts the newest first", () => {
    const sorted = sortSessions([session("a", 1), session("b", 9), session("c", 5)]);
    expect(sorted.map((one) => one.id)).toEqual(["b", "c", "a"]);
  });
});

describe("searchSessions", () => {
  const all = [
    session("a", 2, [message("user", "how do I run the migration")]),
    session("b", 1, [message("user", "styling"), message("assistant", "use flexbox")]),
  ];

  it("returns everything, newest first, for an empty query", () => {
    expect(searchSessions(all, "").map((one) => one.id)).toEqual(["a", "b"]);
  });

  /*
   * Searching inside the conversation, not just the title: people remember a phrase from
   * the middle of the discussion, not what the first line happened to be.
   */
  it("finds a phrase from inside a conversation", () => {
    expect(searchSessions(all, "flexbox").map((one) => one.id)).toEqual(["b"]);
  });

  it("finds one by title", () => {
    expect(searchSessions(all, "migration").map((one) => one.id)).toEqual(["a"]);
  });

  it("finds nothing for a word nobody used", () => {
    expect(searchSessions(all, "zzz")).toEqual([]);
  });
});

describe("pruneSessions", () => {
  it("keeps the newest up to the limit", () => {
    const all = [
      session("a", 1, [message("user", "x")]),
      session("b", 3, [message("user", "y")]),
      session("c", 2, [message("user", "z")]),
    ];
    expect(pruneSessions(all, 2).map((one) => one.id)).toEqual(["b", "c"]);
  });

  /* A session opened and abandoned is not history, it is a stray file. */
  it("drops empty conversations first", () => {
    const all = [session("empty", 99), session("real", 1, [message("user", "x")])];
    expect(pruneSessions(all, 5).map((one) => one.id)).toEqual(["real"]);
  });
});

describe("validateSession", () => {
  it("keeps a team chat's link and each message's author, and names people for the model", () => {
    const projectId = "a".repeat(64);
    const read = validateSession({
      id: "team-abc", title: "Launch", messages: [
        { role: "user", text: "Make the header blue", at: 1, seq: 4, author: { id: "u2", name: "Sam", self: false } },
        { role: "assistant", text: "Done.", at: 2, seq: 5, author: { id: "u2", name: "Sam", self: false } },
        { role: "user", text: "bad author", at: 3, seq: -1, author: { id: "", name: "x" } },
      ],
      team: { projectId, sessionId: "abc", projectName: "Site", aiReplies: false },
    })!;
    expect(read.team).toEqual({ projectId, sessionId: "abc", projectName: "Site", aiReplies: false });
    expect(read.messages[0]).toMatchObject({ seq: 4, author: { name: "Sam", self: false } });
    expect(read.messages[2]!.author).toBeUndefined();
    expect(read.messages[2]!.seq).toBeUndefined();
    expect(JSON.stringify(restoreHistory(read))).toContain("Sam: Make the header blue");
    expect(validateSession({ id: "x", messages: [], team: { projectId: "nope", sessionId: "abc" } })?.team).toBeUndefined();
  });

  it("keeps owned-response feedback references across restore without adding them to AI context", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const restored = validateSession({ id:"report-feedback",messages:[{role:"assistant",text:"Answer",at:1,includedRequestId:id},{role:"assistant",text:"Old answer",at:2,includedRequestId:"bad"}] })!;
    expect(restored.messages[0]!.includedRequestId).toBe(id);
    expect(restored.messages[1]!.includedRequestId).toBeUndefined();
    expect(JSON.stringify(restoreHistory(restored))).not.toContain(id);
  });
  it("reads a well-formed session", () => {
    const read = validateSession({
      id: "s1",
      title: "Kept",
      renamed: true,
      createdAt: 1,
      updatedAt: 2,
      messages: [{ role: "user", text: "hi", at: 3 }],
    });

    expect(read?.title).toBe("Kept");
    expect(read?.renamed).toBe(true);
    expect(read?.messages).toHaveLength(1);
  });

  it("refuses a session with no id", () => {
    expect(validateSession({ messages: [] })).toBeNull();
    expect(validateSession(null)).toBeNull();
  });

  /* A session file is JSON the user could have edited. A bad field costs the field. */
  it("drops malformed messages rather than the session", () => {
    const read = validateSession({
      id: "s1",
      messages: [{ role: "user", text: "keep" }, { role: "wizard", text: "drop" }, 7, null],
    });

    expect(read?.messages.map((one) => one.text)).toEqual(["keep"]);
  });

  it("titles a session that has none", () => {
    const read = validateSession({ id: "s1", messages: [{ role: "user", text: "Ask me" }] });
    expect(read?.title).toBe("Ask me");
  });
});

describe("withMessage", () => {
  it("appends and retitles", () => {
    const started = session("s", 0);
    const next = withMessage(started, message("user", "First question", 10));

    expect(next.messages).toHaveLength(1);
    expect(next.title).toBe("First question");
    expect(next.updatedAt).toBe(10);
  });

  it("does not overwrite a title the user chose", () => {
    const named: ChatSession = { ...session("s", 0), title: "My name", renamed: true };
    expect(withMessage(named, message("user", "Something else", 5)).title).toBe("My name");
  });
});

describe("a conversation's summary", () => {
  const five = [message("user", "u1"), message("assistant", "a1"), message("user", "u2"), message("assistant", "a2"), message("user", "u3")];

  it("loads a conversation saved before summaries existed", () => {
    expect(validateSession({ id: "old", messages: [{ role: "user", text: "hi", at: 1 }] })?.summary).toBeNull();
  });

  it("keeps a well-formed summary", () => {
    const read = validateSession({ id: "s", messages: five, summary: { text: "what happened", coversUntil: 2, at: 9 } });
    expect(read?.summary).toEqual({ text: "what happened", coversUntil: 2, at: 9 });
  });

  it("drops a malformed summary, not the conversation", () => {
    for (const summary of [
      { text: "", coversUntil: 1, at: 1 },
      { text: "x", coversUntil: -1, at: 1 },
      { text: "x", coversUntil: 99, at: 1 },
      { text: "x", coversUntil: 1.5, at: 1 },
      { text: 7, coversUntil: 1, at: 1 },
      "nonsense",
    ]) {
      const read = validateSession({ id: "s", messages: five, summary });
      expect(read?.messages).toHaveLength(5);
      expect(read?.summary).toBeNull();
    }
  });

  it("covers everything before the k-th newest user message", () => {
    expect(summaryCoverage(five, 1)).toBe(4);
    expect(summaryCoverage(five, 2)).toBe(2);
    expect(summaryCoverage(five, 9)).toBe(0);
    expect(summaryCoverage(five, 0)).toBe(5);
  });

  it("records a summary on the conversation", () => {
    const summarised = withSummary(session("s", 1, five), { text: "sum", coversUntil: 2, at: 5 });
    expect(summarised.summary).toEqual({ text: "sum", coversUntil: 2, at: 5 });
    expect(summarised.messages).toHaveLength(5);
  });

  it("rebuilds what the model sees: the summary, then the messages after it", () => {
    const history = restoreHistory({ ...session("s", 1, five), summary: { text: "earlier stuff", coversUntil: 2, at: 1 } });
    expect(history.map((one) => one.role)).toEqual(["user", "assistant", "user"]);
    const first = JSON.stringify(history[0]);
    expect(first).toContain(SUMMARY_OPEN);
    expect(first).toContain("earlier stuff");
    expect(first).toContain("u2");
    expect(JSON.stringify(history)).not.toContain("u1");
  });

  it("rebuilds the whole conversation when there is no summary", () => {
    expect(restoreHistory(session("s", 1, five)).map((one) => one.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
  });

  it("merges messages from the same side and always starts with the user", () => {
    const odd = [message("assistant", "hello"), message("user", "a"), message("user", "b"), message("assistant", "c")];
    const history = restoreHistory(session("s", 1, odd));
    expect(history.map((one) => one.role)).toEqual(["user", "assistant"]);
    expect(JSON.stringify(history[0])).toContain("a");
    expect(JSON.stringify(history[0])).toContain("b");
  });

  it("rebuilds nothing from an empty conversation", () => {
    expect(restoreHistory(session("s", 1))).toEqual([]);
  });
});

describe("a chat's own model", () => {
  const saved = { id: "a", title: "Chat A", renamed: false, createdAt: 1, updatedAt: 2, messages: [{ role: "user", text: "hi", at: 1 }] };

  it("survives a save and a reopen, so the app restores each chat on the model it used", () => {
    const read = validateSession(JSON.parse(JSON.stringify({ ...saved, model: { provider: "connection-alpha", model: "alpha-free" } })));
    expect(read?.model).toEqual({ provider: "connection-alpha", model: "alpha-free" });
  });

  it("is absent in a chat saved before chats had one", () => {
    expect(validateSession(saved)).not.toHaveProperty("model");
  });

  it("costs only itself when it is malformed", () => {
    for (const model of [null, "alpha", { provider: "", model: "x" }, { provider: "tagflow" }, { provider: "a b", model: "x" }, { provider: "tagflow", model: " " }, { provider: "tagflow", model: "x".repeat(201) }]) {
      const read = validateSession({ ...saved, model });
      expect(read).not.toBeNull();
      expect(read).not.toHaveProperty("model");
      expect(read?.messages).toHaveLength(1);
    }
  });
});

describe("automatic titles name what the chat is about", () => {
  const user = (text: string) => ({ role: "user" as const, text, at: 0 });
  const reply = (text: string) => ({ role: "assistant" as const, text, at: 0 });

  it("waits past a greeting for the first real request", () => {
    expect(titleFor([user("hi")])).toBe("hi");
    expect(titleFor([user("hi"), reply("Hello!"), user("fix the login redirect loop")])).toBe("fix the login redirect loop");
    expect(titleFor([user("Hey there!"), user("thanks"), user("Add dark mode to settings")])).toBe("Add dark mode to settings");
  });

  it("takes the request out of ADCode's editor wrapper", () => {
    expect(titleFor([user("Context from the ADCode editor: Open workspace root /proj\n\nNow:\nwhy does the build fail?")])).toBe("why does the build fail?");
    expect(titleFor([user("Context from the ADCode editor: Open workspace root /proj"), user("rename the cart module")])).toBe("rename the cart module");
  });

  it("drops polite openers and starts with the request", () => {
    expect(titleFor([user("can you use fork chats?")])).toBe("Use fork chats?");
    expect(titleFor([user("Hey, could you please add a pricing table")])).toBe("Add a pricing table");
    expect(titleFor([user("I want you to write tests for the cart")])).toBe("Write tests for the cart");
    expect(titleFor([user("please")])).toBe("please");
  });

  it("re-titles a stored greeting or wrapper title on load, never a name chosen by hand", () => {
    const stored = { id: "a", title: "hi", renamed: false, createdAt: 0, updatedAt: 0, messages: [user("hi"), user("make the hero warmer")] };
    expect(validateSession(stored)?.title).toBe("make the hero warmer");
    expect(validateSession({ ...stored, renamed: true })?.title).toBe("hi");
    expect(validateSession({ ...stored, title: "Bakery site" })?.title).toBe("Bakery site");
  });
});
