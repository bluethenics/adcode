import { describe, expect, it } from "vitest";
import {
  MAX_CHAT_TITLE,
  MAX_PHONE_ANSWER,
  MAX_PHONE_TEXT,
  applyPhoneEvent,
  describeUserAgent,
  filterPhoneChats,
  latestPhoneExchange,
  parsePhoneRequest,
  phoneQuestionFor,
  phoneEventFor,
  phoneMessages,
  phoneSponsoredExchange,
  timelineFromChat,
  toolLabel,
  withUserMessage,
} from "../src/shared/phoneProtocol.ts";
import { parseBlocks, parseInline } from "../src/phone/markdown.ts";

describe("phone link protocol", () => {
  it("accepts only the requests a phone may make", () => {
    expect(parsePhoneRequest('{"t":"hello"}')).toEqual({ t: "hello" });
    expect(parsePhoneRequest({ t: "send", text: "  fix it  ", sessionId: null, nonce: "abc123" })).toEqual({ t: "send", text: "fix it", sessionId: null, nonce: "abc123" });
    expect(parsePhoneRequest({ t: "open", sessionId: "s1729_abc" })).toEqual({ t: "open", sessionId: "s1729_abc" });
    expect(parsePhoneRequest({ t: "power", action: "shutdown" })).toEqual({ t: "power", action: "shutdown", repeat: "once" });
  });

  it("refuses everything else", () => {
    expect(parsePhoneRequest("not json")).toBeNull();
    expect(parsePhoneRequest({ t: "terminal", command: "rm -rf /" })).toBeNull();
    expect(parsePhoneRequest({ t: "open", sessionId: "../../etc/passwd" })).toBeNull();
    expect(parsePhoneRequest({ t: "send", text: "   ", sessionId: null, nonce: "a" })).toBeNull();
    expect(parsePhoneRequest({ t: "send", text: "x".repeat(MAX_PHONE_TEXT + 1), sessionId: null, nonce: "a" })).toBeNull();
    expect(parsePhoneRequest({ t: "send", text: "hi", sessionId: null, nonce: "<script>" })).toBeNull();
    expect(parsePhoneRequest({ t: "power", action: "reboot" })).toBeNull();
    expect(parsePhoneRequest([1, 2])).toBeNull();
  });

  it("forwards what a phone can show, and nothing it cannot", () => {
    expect(phoneEventFor({ kind: "text", text: "Hi" })).toEqual({ k: "text", text: "Hi" });
    expect(phoneEventFor({ kind: "tool-call", call: { name: "write_file", input: { path: "src/app/page.tsx" } } })).toEqual({ k: "tool", label: "Editing page.tsx" });
    expect(phoneEventFor({ kind: "tool-call", call: { name: "ask_user", input: {} } })).toEqual({ k: "question" });
    // A coding CLI's tool reads like ADCode's own, once - as it starts, not again as it settles.
    expect(phoneEventFor({ kind: "agent-tool", tool: { id: "t1", name: "Bash", kind: "execute", detail: "npm test", status: "running" } })).toEqual({ k: "tool", label: "Running npm test" });
    expect(phoneEventFor({ kind: "agent-tool", tool: { id: "t2", name: "Edit", kind: "edit", detail: "src/app.ts", status: "running" } })).toEqual({ k: "tool", label: "Editing app.ts" });
    expect(phoneEventFor({ kind: "agent-tool", tool: { id: "t2", name: "Edit", kind: "edit", detail: "src/app.ts", status: "done" } })).toBeNull();
    expect(phoneEventFor({ kind: "run-ended", ended: "finished" })).toEqual({ k: "ended", ended: "finished" });
    expect(phoneEventFor({ kind: "tool-draft", append: "secret code" })).toBeNull();
    expect(phoneEventFor({ kind: "usage", input: 10 })).toBeNull();
    expect(toolLabel("run_command", { command: "npm test" })).toBe("Running npm test");
    expect(toolLabel("grep_search", {})).toBe("Searching the project");
  });

  it("joins a streamed reply into one bubble and closes it when a tool runs", () => {
    let timeline = withUserMessage(timelineFromChat([], false, []), "Make it blue");
    timeline = applyPhoneEvent(timeline, { k: "text", text: "On " });
    timeline = applyPhoneEvent(timeline, { k: "text", text: "it." });
    expect(timeline.items.at(-1)).toEqual({ kind: "assistant", text: "On it.", open: true });
    timeline = applyPhoneEvent(timeline, { k: "tool", label: "Editing a.css" });
    timeline = applyPhoneEvent(timeline, { k: "tool", label: "Editing a.css" });
    expect(timeline.items.filter((item) => item.kind === "tool")).toHaveLength(1);
    expect(timeline.items[1]).toEqual({ kind: "assistant", text: "On it." });
    timeline = applyPhoneEvent(timeline, { k: "ended", ended: "finished" });
    expect(timeline.running).toBe(false);
  });

  it("sends at most the recent part of a long conversation", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", text: `m${i}`, at: i }));
    const sent = phoneMessages([...many, { role: "system", text: "hidden", at: 1 }]);
    expect(sent).toHaveLength(60);
    expect(sent.at(-1)?.text).toBe("m99");
    expect(phoneMessages([{ role: "user", text: "x".repeat(7000), at: 0 }])[0]!.text.length).toBe(6001);
  });

  it("names the phone from its browser", () => {
    expect(describeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("iPhone · Safari");
    expect(describeUserAgent("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe("Android phone · Chrome");
  });
});

describe("phone markdown", () => {
  it("splits fences, lists, headings and paragraphs, keeping an unfinished fence open", () => {
    expect(parseBlocks("# Title\nSome text\n\n- a\n- b\n\n```ts\nconst x = 1;\n```")).toEqual([
      { kind: "heading", text: "Title" },
      { kind: "paragraph", text: "Some text" },
      { kind: "list", ordered: false, items: ["a", "b"] },
      { kind: "code", lang: "ts", text: "const x = 1;" },
    ]);
    expect(parseBlocks("```\nstill streaming")).toEqual([{ kind: "code", lang: "", text: "still streaming" }]);
  });

  it("links only https addresses", () => {
    expect(parseInline("see [docs](https://a.dev/x) and [bad](javascript:alert(1))")).toEqual([
      { kind: "text", text: "see " },
      { kind: "link", text: "docs", href: "https://a.dev/x" },
      { kind: "text", text: " and [bad](javascript:alert(1))" },
    ]);
    expect(parseInline("**bold** and `code`")).toEqual([{ kind: "strong", text: "bold" }, { kind: "text", text: " and " }, { kind: "code", text: "code" }]);
  });
});

describe("the pairing link in the QR code", () => {
  const id = "0f8e2c1a-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
  it("points the phone page at one computer, and still fits a small QR code", async () => {
    const { phonePairUrl, pairedComputerFrom } = await import("../src/shared/phoneProtocol.ts");
    const { encodeQr } = await import("../src/shared/qrCode.ts");
    const url = phonePairUrl("https://web.bluethenics.com/phone/", id);
    expect(url).toBe(`https://web.bluethenics.com/phone/?pc=${id}`);
    expect(pairedComputerFrom(new URL(url).search)).toBe(id);
    expect(encodeQr(url)).not.toBeNull();
  });

  it("falls back to the plain page, and ignores anything that is not a computer id", async () => {
    const { phonePairUrl, pairedComputerFrom } = await import("../src/shared/phoneProtocol.ts");
    expect(phonePairUrl("https://web.bluethenics.com/phone/", null)).toBe("https://web.bluethenics.com/phone/");
    expect(phonePairUrl("https://web.bluethenics.com/phone/", "../../x")).toBe("https://web.bluethenics.com/phone/");
    expect(pairedComputerFrom("?pc=<script>")).toBeNull();
    expect(pairedComputerFrom("")).toBeNull();
  });
});

describe("switching the model from the phone", () => {
  const model = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id.toUpperCase(), toolCall: true, reasoning: false, ...extra });
  const provider = (id: string, models: ReturnType<typeof model>[], extra: Record<string, unknown> = {}) => ({
    id, displayName: `${id} (on this computer)`, models, hasKey: true, needsKey: true, transport: "native", doc: null, ...extra,
  });
  const status = (providers: unknown[], activeProvider: string, activeModel: string) => ({
    providers, activeProvider, activeModel, ready: true, customBaseUrl: "", catalogueTakenOn: "", catalogueIsLive: false,
  }) as never;

  it("offers only providers that would answer, the one in use first, with the model in use always listed", async () => {
    const { phoneModelChoices, MAX_PHONE_MODELS_PER_PROVIDER } = await import("../src/shared/phoneProtocol.ts");
    const many = Array.from({ length: 30 }, (_, i) => model(`m${i}`));
    const choices = phoneModelChoices(status([
      provider("openai", [model("gpt", { recommended: true })]),
      provider("nokey", [model("x")], { hasKey: false }),
      provider("dead", [model("y")], { transport: "unsupported" }),
      provider("anthropic", many),
    ], "anthropic", "custom-model"));
    expect(choices.current).toEqual({ provider: "anthropic", model: "custom-model" });
    expect(choices.models[0]).toMatchObject({ provider: "anthropic", id: "custom-model", providerName: "anthropic" });
    expect(choices.models.filter((one) => one.provider === "anthropic")).toHaveLength(MAX_PHONE_MODELS_PER_PROVIDER + 1);
    expect(choices.models.some((one) => one.provider === "nokey" || one.provider === "dead")).toBe(false);
    expect(choices.models.find((one) => one.id === "gpt")?.note).toBe("Recommended");
  });

  it("accepts only a model the computer offered, and refuses malformed requests", async () => {
    const { isOfferedModel, parsePhoneRequest, phoneModelChoices } = await import("../src/shared/phoneProtocol.ts");
    const choices = phoneModelChoices(status([provider("openai", [model("gpt")])], "openai", "gpt"));
    expect(isOfferedModel(choices, "openai", "gpt")).toBe(true);
    expect(isOfferedModel(choices, "openai", "gpt-secret")).toBe(false);
    expect(parsePhoneRequest({ t: "models" })).toEqual({ t: "models" });
    expect(parsePhoneRequest({ t: "model", provider: "openai", model: "gpt" })).toEqual({ t: "model", provider: "openai", model: "gpt" });
    expect(parsePhoneRequest({ t: "model", provider: "../x", model: "gpt" })).toBeNull();
    expect(parsePhoneRequest({ t: "model", provider: "openai", model: "" })).toBeNull();
    expect(parsePhoneRequest({ t: "model", provider: "openai", model: "a\nb" })).toBeNull();
  });
});

describe("a sponsored card under a reply on the phone", () => {
  const finished = {
    items: [
      { kind: "user" as const, text: "Make the header sticky" },
      { kind: "tool" as const, text: "Edited header.css" },
      { kind: "assistant" as const, text: "Done - the header now stays at the top." },
      { kind: "user" as const, text: "And add a dark mode toggle" },
      { kind: "tool" as const, text: "Edited theme.ts" },
      { kind: "assistant" as const, text: "Added a toggle in the header." },
    ],
    running: false,
    activity: "",
  };

  it("is chosen from the last message and its finished reply, with that message's turn", () => {
    expect(phoneSponsoredExchange(finished, true)).toEqual({ request: "And add a dark mode toggle", response: "Added a toggle in the header.", turn: 2 });
  });

  it("is never asked for while the computer has sponsored cards off, or on an older computer", () => {
    expect(phoneSponsoredExchange(finished, false)).toBeNull();
    expect(phoneSponsoredExchange(finished, undefined)).toBeNull();
  });

  it("waits until the reply has finished", () => {
    expect(phoneSponsoredExchange({ ...finished, running: true }, true)).toBeNull();
    const streaming = { ...finished, items: [...finished.items.slice(0, -1), { kind: "assistant" as const, text: "Adding", open: true }] };
    expect(phoneSponsoredExchange(streaming, true)).toBeNull();
  });

  it("has nothing to show for a message still waiting for its reply, or a reply to nothing", () => {
    expect(phoneSponsoredExchange({ ...finished, items: [...finished.items, { kind: "user", text: "One more thing" }] }, true)).toBeNull();
    expect(phoneSponsoredExchange({ items: [{ kind: "assistant", text: "Hello" }], running: false, activity: "" }, true)).toBeNull();
    expect(phoneSponsoredExchange(null, true)).toBeNull();
  });
});

describe("more control from the phone", () => {
  it("accepts an answer to the assistant's question, and an empty one as a skip", () => {
    expect(parsePhoneRequest({ t: "answer", id: "3f2c-uuid", answers: [{ questionId: "theme", optionIds: ["dark"], text: "  " }] }))
      .toEqual({ t: "answer", id: "3f2c-uuid", answers: [{ questionId: "theme", optionIds: ["dark"], text: "" }] });
    expect(parsePhoneRequest({ t: "answer", id: "q1", answers: [] })).toEqual({ t: "answer", id: "q1", answers: [] });
    // Words only: no options sent at all is fine.
    expect(parsePhoneRequest({ t: "answer", id: "q1", answers: [{ questionId: "name", text: "Bakery" }] }))
      .toEqual({ t: "answer", id: "q1", answers: [{ questionId: "name", optionIds: [], text: "Bakery" }] });
  });

  it("refuses an answer it cannot trust the shape of", () => {
    expect(parsePhoneRequest({ t: "answer", id: "../q", answers: [] })).toBeNull();
    expect(parsePhoneRequest({ t: "answer", id: "q1", answers: "dark" })).toBeNull();
    expect(parsePhoneRequest({ t: "answer", id: "q1", answers: [{ questionId: 4, optionIds: [] }] })).toBeNull();
    expect(parsePhoneRequest({ t: "answer", id: "q1", answers: [{ questionId: "a", optionIds: [1] }] })).toBeNull();
    expect(parsePhoneRequest({ t: "answer", id: "q1", answers: [{ questionId: "a", text: "x".repeat(MAX_PHONE_ANSWER + 1) }] })).toBeNull();
    expect(parsePhoneRequest({ t: "answer", id: "q1", answers: Array.from({ length: 13 }, (_, i) => ({ questionId: `q${i}` })) })).toBeNull();
  });

  it("renames with a clean, bounded title and deletes by id only", () => {
    expect(parsePhoneRequest({ t: "rename", sessionId: "s1", title: "  Dark mode  " })).toEqual({ t: "rename", sessionId: "s1", title: "Dark mode" });
    expect(parsePhoneRequest({ t: "rename", sessionId: "s1", title: "   " })).toBeNull();
    expect(parsePhoneRequest({ t: "rename", sessionId: "s1", title: "a\nb" })).toBeNull();
    expect(parsePhoneRequest({ t: "rename", sessionId: "s1", title: "x".repeat(MAX_CHAT_TITLE + 1) })).toBeNull();
    expect(parsePhoneRequest({ t: "rename", sessionId: "../s1", title: "x" })).toBeNull();
    expect(parsePhoneRequest({ t: "delete", sessionId: "s1" })).toEqual({ t: "delete", sessionId: "s1" });
    expect(parsePhoneRequest({ t: "delete", sessionId: "*" })).toBeNull();
    expect(parsePhoneRequest({ t: "delete-all" })).toBeNull();
  });

  it("sends a question cut to phone size, keeping every id the answer names", () => {
    const long = "x".repeat(3_000);
    const phone = phoneQuestionFor({
      id: "q1",
      sessionId: "s1",
      questions: [{ id: "a", question: long, header: "Layout", multiSelect: true, options: Array.from({ length: 20 }, (_, i) => ({ id: `o${i}`, label: `Option ${i}`, description: long })) }],
    });
    expect(phone.id).toBe("q1");
    expect(phone.questions[0]!.question.length).toBe(1_000);
    expect(phone.questions[0]!.options).toHaveLength(12);
    expect(phone.questions[0]!.options[3]).toMatchObject({ id: "o3", label: "Option 3" });
    expect(phone.questions[0]!.options[0]!.description!.length).toBe(400);
    expect(phone.questions[0]!.multiSelect).toBe(true);
  });

  it("points the question note at the phone only when the computer sends its questions there", () => {
    const start = withUserMessage({ items: [], running: false, activity: "" }, "Add a toggle");
    expect(applyPhoneEvent(start, { k: "question" }, true).items.at(-1)!.text).toMatch(/below/);
    expect(applyPhoneEvent(start, { k: "question" }).items.at(-1)!.text).toMatch(/on your computer/);
  });

  it("searches chat titles by every word typed, ignoring case", () => {
    const chats = [{ title: "Dark mode toggle" }, { title: "Fix the CI build" }, { title: "Landing page for the bakery" }];
    expect(filterPhoneChats(chats, "")).toEqual(chats);
    expect(filterPhoneChats(chats, "  DARK ")).toEqual([chats[0]]);
    expect(filterPhoneChats(chats, "the page")).toEqual([chats[2]]);
    expect(filterPhoneChats(chats, "nothing")).toEqual([]);
  });
});

describe("the phone's sponsored card on connect", () => {
  const at = Date.now();
  const sessions = [
    { id: "working", messages: [{ role: "user", text: "Busy one", at }, { role: "assistant", text: "Half done", at }] },
    { id: "waiting", messages: [{ role: "user", text: "No reply yet", at }] },
    { id: "done", messages: [{ role: "user", text: "Make it blue", at }, { role: "assistant", text: "It is blue now.", at }] },
  ];

  it("uses the newest chat with a finished reply, never one still working", () => {
    expect(latestPhoneExchange(sessions, new Set(["working"]))).toEqual({ sessionId: "done", request: "Make it blue", response: "It is blue now." });
    expect(latestPhoneExchange(sessions, new Set())).toEqual({ sessionId: "working", request: "Busy one", response: "Half done" });
  });

  it("has nothing when no chat has a finished exchange", () => {
    expect(latestPhoneExchange([sessions[1]!], new Set())).toBeNull();
    expect(latestPhoneExchange([], new Set())).toBeNull();
  });
});

describe("the phone's model list puts free models first", () => {
  it("lists free, then free tier, then the rest, before the cut", async () => {
    const { phoneModelChoices, MAX_PHONE_MODELS_PER_PROVIDER } = await import("../src/shared/phoneProtocol.ts");
    const models = [
      ...Array.from({ length: MAX_PHONE_MODELS_PER_PROVIDER }, (_, index) => ({ id: `paid-${String(index)}`, name: `Paid ${String(index)}`, toolCall: true, reasoning: false })),
      { id: "flash", name: "Flash", toolCall: true, reasoning: false, freeTier: true },
      { id: "gratis", name: "Gratis", toolCall: true, reasoning: false, free: true },
    ];
    const status = {
      providers: [{ id: "router", displayName: "Router", models, hasKey: true, needsKey: true, transport: "native", doc: null }],
      activeProvider: "router", activeModel: "paid-0", ready: true, customBaseUrl: "", catalogueTakenOn: "2026-11-01", catalogueIsLive: false,
    } as never;
    const listed = phoneModelChoices(status).models;
    expect(listed.slice(0, 2).map((one) => [one.id, one.note])).toEqual([["gratis", "Free"], ["flash", "Free tier"]]);
    expect(listed).toHaveLength(MAX_PHONE_MODELS_PER_PROVIDER);
  });
});
