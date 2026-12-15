import type { OrchestrationV2ThreadTranscript } from "@t3tools/contracts";
import { msg } from "gt-react";

import { m } from "../i18n/messages";

export function threadExport(
  transcript: OrchestrationV2ThreadTranscript,
  format: "markdown" | "json",
  when: Date,
): File | null {
  const messages: Array<{ role: "user" | "assistant"; text: string }> = [];
  for (const { item, visibility } of transcript.items) {
    if (visibility === "synthetic") continue;
    if (item.type === "user_message") {
      if (
        item.createdBy !== "user" ||
        item.workflowScript ||
        item.idleCompaction ||
        item.status === "pending" ||
        !item.text.trim()
      )
        continue;
      messages.push({ role: "user", text: item.text });
    } else if (item.type === "assistant_message" && item.text.trim()) {
      messages.push({ role: "assistant", text: item.text });
    }
  }
  if (messages.length === 0) return null;

  const title = transcript.title;
  const stem = Array.from(title.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-"))
    .slice(0, 50)
    .join("")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  const exportedAt = when.toISOString();
  const date = exportedAt.slice(0, 10);
  const name = `${stem || "conversation"}-${date}`;
  if (format === "json") {
    // Keep the 2.9 conversation interchange format. Never serialize complete timeline items.
    const body = { format: "adcode-conversation", version: 1, title, exportedAt, messages };
    return new File([JSON.stringify(body, null, 2), "\n"], `${name}.json`, {
      type: "application/json;charset=utf-8",
    });
  }

  const you = m(msg("You"));
  const lines = [`# ${title.replace(/[\r\n]+/g, " ")}`, `_ADCode · ${date}_`];
  for (const { role, text } of messages) {
    lines.push(`## ${role === "user" ? you : "ADCode"}\n\n${text}`);
  }
  return new File([lines.join("\n\n"), "\n"], `${name}.md`, {
    type: "text/markdown;charset=utf-8",
  });
}
