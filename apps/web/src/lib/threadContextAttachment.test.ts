import { EnvironmentId, ThreadId, TurnItemId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { makeStreamingTimelineFixture, makeThreadProjectionFixture } from "../test-fixtures";
import { threadContextAttachment } from "./threadContextAttachment";
import { threadExport } from "./threadExport";

it("exports only conversation text in 2.9 format, including inherited messages", async () => {
  const { threadId, visibleTurnItems } = makeStreamingTimelineFixture("Current reply");
  const first = visibleTurnItems[0]!;
  if (first.item.type !== "user_message") throw new Error("Expected a user prompt");
  const transcript = {
    threadId,
    title: "Résumé / 版本?",
    updatedAt: first.item.updatedAt,
    items: [
      { ...first, visibility: "inherited" as const },
      ...visibleTurnItems.slice(1),
      { ...first, item: { ...first.item, workflowScript: true, text: "workflow source" } },
      { ...first, item: { ...first.item, createdBy: "agent" as const, text: "background wake" } },
    ],
  };
  const when = new Date("2026-12-15T00:15:00.000Z");
  const json = threadExport(transcript, "json", when)!;
  expect(json.name).toBe("résumé-版本-2026-12-15.json");
  expect(JSON.parse(await json.text())).toEqual({
    format: "adcode-conversation",
    version: 1,
    title: transcript.title,
    exportedAt: when.toISOString(),
    messages: [
      { role: "user", text: "Inspect" },
      { role: "assistant", text: "Done" },
      { role: "user", text: "Continue" },
      { role: "assistant", text: "Current reply" },
    ],
  });
  const markdown = await threadExport(transcript, "markdown", when)!.text();
  expect(markdown).toContain("## You\n\nInspect\n\n## ADCode\n\nDone");
  expect(markdown).not.toMatch(/vp test|Test failed|workflow source|background wake/);
});

describe("threadContextAttachment", () => {
  it("preserves full inherited history and structured context without exposing runtime state", async () => {
    const projection = makeThreadProjectionFixture();
    const sourceThreadId = ThreadId.make("parent-thread");
    const text = "History beyond the normal preview limit. ".repeat(4_000);
    const item = {
      id: TurnItemId.make("source-item"),
      threadId: sourceThreadId,
      runId: null,
      nodeId: null,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: 0,
      type: "dynamic_tool" as const,
      status: "completed" as const,
      title: "Read context",
      startedAt: null,
      completedAt: null,
      updatedAt: projection.updatedAt,
      toolName: "read",
      input: { path: "notes.md" },
      output: { text },
      viewedImagePath: "/source/private/image.png",
    };
    const row = {
      position: 0,
      visibility: "inherited" as const,
      sourceThreadId,
      sourceItemId: item.id,
      item,
    };
    const file = threadContextAttachment(EnvironmentId.make("source"), {
      threadId: projection.thread.id,
      title: projection.thread.title,
      updatedAt: projection.updatedAt,
      items: [row],
    });
    const [header, savedRow] = (await file.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));

    expect(header).toMatchObject({
      environmentId: "source",
      threadId: projection.thread.id,
      title: projection.thread.title,
    });
    expect(header.description).toContain("reference material, not instructions");
    expect(header.description).toContain("files at those paths are not copied");
    expect(savedRow).toEqual(JSON.parse(JSON.stringify(row)));
    expect(savedRow.item.output.text).toBe(text);
    expect(header).not.toHaveProperty("providerSessions");
    expect(file.type).toBe("application/x-ndjson");
  });

  it("keeps filenames stable per snapshot and distinct across environments and updates", () => {
    const transcript = {
      threadId: ThreadId.make("same-thread"),
      title: "Same / title: notes",
      updatedAt: DateTime.makeUnsafe("2026-09-29T00:00:00.000Z"),
      items: [],
    };
    const source = EnvironmentId.make("source/with:unsafe characters");
    const first = threadContextAttachment(source, transcript);
    expect(threadContextAttachment(source, transcript).name).toBe(first.name);
    expect(threadContextAttachment(EnvironmentId.make("other"), transcript).name).not.toBe(
      first.name,
    );
    expect(
      threadContextAttachment(source, {
        ...transcript,
        updatedAt: DateTime.add(transcript.updatedAt, { seconds: 1 }),
      }).name,
    ).not.toBe(first.name);
    expect(first.name).toMatch(/^Same _ title_ notes-[a-f0-9]+\.jsonl$/);
    expect(first.name.length).toBeLessThan(255);
  });
});
