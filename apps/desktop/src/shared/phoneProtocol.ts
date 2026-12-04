/**
 * Phone link: what a phone and the person's own computer say to each other.
 *
 * The computer is the host. The phone page (`src/phone/`) is a remote for it: it lists the
 * conversations, opens one, sends a message, stops a turn, answers the assistant's questions,
 * renames and deletes chats, picks one of the models the computer offers, and arms "sleep when
 * done". It also sees how the computer is doing (`status`), what a chat changed (`changes`)
 * and how good the connection is (`ping`).
 *
 * Full control (2026-12-04, the person's choice: "full, behind a switch") adds a picture of the
 * computer's screen (`screen`) and commands run in a terminal there (`run`). Both are refused
 * unless the person switched on "Full control from my phone" on the computer itself; the
 * computer says so in every hello (`device.control`) and announces each command it runs.
 *
 * The relay in between forwards these messages and nothing else, and the computer checks every
 * request it is sent, because the relay and the network are not trusted with more than "this
 * came from the same account".
 *
 * Kept small and pure: no DOM, no Node, no Electron. The desktop's main process and the phone
 * page both import it, and `test/phoneProtocol.test.ts` checks both directions.
 */

import type { AiQuestionItemView, AiQuestionView, AiStatus } from "./api.ts";

export const PHONE_PROTOCOL = "adcode.phone.v1";

/** A message from the phone longer than this is refused, not cut: half a request is worse. */
export const MAX_PHONE_TEXT = 8_000;
/** The most of one conversation a phone is sent when it opens it. */
export const MAX_SENT_MESSAGES = 60;
export const MAX_MESSAGE_CHARS = 6_000;
export const MAX_CHATS = 40;
/** Chats a phone is sent across every folder: the newest, at most this many per folder too. */
export const MAX_CHATS_EVERYWHERE = 160;

export type PowerActionName = "nothing" | "sleep" | "hibernate" | "shutdown" | "lock";
const POWER_NAMES: readonly PowerActionName[] = ["nothing", "sleep", "hibernate", "shutdown", "lock"];

/* ── Phone → computer ───────────────────────────────────────────────────── */

export type PhoneRequest =
  | { readonly t: "hello" }
  | { readonly t: "chats" }
  | { readonly t: "open"; readonly sessionId: string }
  /** `sessionId` null starts a new conversation. `nonce` pairs the answer with the request. */
  | { readonly t: "send"; readonly text: string; readonly sessionId: string | null; readonly nonce: string; readonly folder?: string }
  | { readonly t: "stop"; readonly sessionId: string }
  | { readonly t: "power"; readonly action: PowerActionName; readonly repeat: "once" | "always" }
  | { readonly t: "power-cancel" }
  /** The models this computer can answer with, and the one in use. */
  | { readonly t: "models" }
  /** Answer with this model from now on. The computer checks it is one it offered. */
  | { readonly t: "model"; readonly provider: string; readonly model: string }
  /**
   * The answer to a question the assistant asked (`ask_user`). The computer checks every
   * option against the question it is waiting on; an empty list skips the question, as
   * Dismiss does on the computer.
   */
  | { readonly t: "answer"; readonly id: string; readonly answers: readonly PhoneAnswer[] }
  /** Give a chat a new name. */
  | { readonly t: "rename"; readonly sessionId: string; readonly title: string }
  /** Delete a chat from this computer. Refused while it works or is open on the computer. */
  | { readonly t: "delete"; readonly sessionId: string }
  /** Round trip through the relay and the computer, for the signal meter. `n` comes back in `pong`. */
  | { readonly t: "ping"; readonly n: number }
  /** How the computer is doing: load, memory, uptime, what is open and running. */
  | { readonly t: "status" }
  /** The files a chat's turns changed, with a short look at each change. */
  | { readonly t: "changes"; readonly sessionId: string }
  /** A picture of the computer's screen. Full control only. */
  | { readonly t: "screen" }
  /** Run a command in a terminal on the computer, in the open project. Full control only. */
  | { readonly t: "run"; readonly id: string; readonly command: string }
  /** Stop a command this phone started. */
  | { readonly t: "run-stop"; readonly id: string }
  /** The open folder, its git branch, and the folders opened before. */
  | { readonly t: "folders" }
  /** Open one of the folders `folders` listed. Refused while a chat works. */
  | { readonly t: "open-folder"; readonly path: string };

/** What the phone chose for one question: option ids, its own words, or both. */
export interface PhoneAnswer {
  readonly questionId: string;
  readonly optionIds: readonly string[];
  readonly text: string;
}

const SESSION_ID = /^[A-Za-z0-9_-]{1,80}$/;
/** A provider id: lowercase letters, digits and dashes, as the catalogue writes them. */
const MODEL_PART = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const NONCE = /^[A-Za-z0-9_-]{1,40}$/;
/** A question's id (a UUID) and the ids of its questions and options, as the model wrote them. */
const QUESTION_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** As long as a command typed on a phone may be. */
export const MAX_PHONE_COMMAND = 2_000;
const PART_ID = /^[^\u0000-\u001f]{1,80}$/;
/** As long as an answer typed on the computer may be (main/aiTools.ts cuts it there too). */
export const MAX_PHONE_ANSWER = 2_000;
export const MAX_CHAT_TITLE = 120;

function parseAnswers(raw: unknown): PhoneAnswer[] | null {
  if (!Array.isArray(raw) || raw.length > 12) return null;
  const answers: PhoneAnswer[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) return null;
    const record = item as Record<string, unknown>;
    const questionId = record["questionId"];
    const optionIds = record["optionIds"] ?? [];
    const text = record["text"] ?? "";
    if (typeof questionId !== "string" || !PART_ID.test(questionId)) return null;
    if (!Array.isArray(optionIds) || optionIds.length > 20 || !optionIds.every((one) => typeof one === "string" && PART_ID.test(one))) return null;
    if (typeof text !== "string" || text.length > MAX_PHONE_ANSWER) return null;
    answers.push({ questionId, optionIds: optionIds as string[], text: text.trim() });
  }
  return answers;
}

/** The computer's check on everything a phone sends. Anything unexpected is null. */
export function parsePhoneRequest(raw: unknown): PhoneRequest | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length > MAX_PHONE_TEXT * 2) return null;
    try { value = JSON.parse(raw); } catch { return null; }
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  switch (r["t"]) {
    case "hello":
    case "chats":
    case "power-cancel":
      return { t: r["t"] };
    case "open":
    case "stop": {
      const sessionId = r["sessionId"];
      if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) return null;
      return { t: r["t"], sessionId };
    }
    case "send": {
      const text = r["text"];
      const sessionId = r["sessionId"];
      const nonce = r["nonce"];
      if (typeof text !== "string" || text.trim().length === 0 || text.length > MAX_PHONE_TEXT) return null;
      if (sessionId !== null && (typeof sessionId !== "string" || !SESSION_ID.test(sessionId))) return null;
      if (typeof nonce !== "string" || !NONCE.test(nonce)) return null;
      // Where a new chat starts: a path the computer checks against its own folders.
      const folder = r["folder"];
      if (folder !== undefined && (sessionId !== null || typeof folder !== "string" || folder.length === 0 || folder.length > MAX_FOLDER_PATH || /[\u0000-\u001f\u007f]/.test(folder))) return null;
      return { t: "send", text: text.trim(), sessionId, nonce, ...(typeof folder === "string" ? { folder } : {}) };
    }
    case "models":
      return { t: "models" };
    case "model": {
      const provider = r["provider"];
      const model = r["model"];
      if (typeof provider !== "string" || !MODEL_PART.test(provider)) return null;
      if (typeof model !== "string" || model.length === 0 || model.length > 200 || /[\u0000-\u001f]/.test(model)) return null;
      return { t: "model", provider, model };
    }
    case "power": {
      const action = r["action"];
      const repeat = r["repeat"] === "always" ? "always" : "once";
      if (typeof action !== "string" || !(POWER_NAMES as readonly string[]).includes(action)) return null;
      return { t: "power", action: action as PowerActionName, repeat };
    }
    case "answer": {
      const id = r["id"];
      if (typeof id !== "string" || !QUESTION_ID.test(id)) return null;
      const answers = parseAnswers(r["answers"]);
      return answers === null ? null : { t: "answer", id, answers };
    }
    case "rename": {
      const sessionId = r["sessionId"];
      const title = r["title"];
      if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) return null;
      if (typeof title !== "string" || /[\u0000-\u001f\u007f]/.test(title)) return null;
      const trimmed = title.trim();
      if (trimmed.length === 0 || trimmed.length > MAX_CHAT_TITLE) return null;
      return { t: "rename", sessionId, title: trimmed };
    }
    case "delete":
    case "changes": {
      const sessionId = r["sessionId"];
      if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) return null;
      return { t: r["t"], sessionId };
    }
    case "ping": {
      const n = r["n"];
      if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) return null;
      return { t: "ping", n };
    }
    case "status":
    case "screen":
    case "folders":
      return { t: r["t"] };
    case "open-folder": {
      const path = r["path"];
      // The computer opens only a folder it listed itself; this only keeps the shape sane.
      if (typeof path !== "string" || path.length === 0 || path.length > MAX_FOLDER_PATH || /[\u0000-\u001f\u007f]/.test(path)) return null;
      return { t: "open-folder", path };
    }
    case "run": {
      const id = r["id"];
      const command = r["command"];
      if (typeof id !== "string" || !NONCE.test(id)) return null;
      // One line or several, but no control characters a terminal would act on.
      if (typeof command !== "string" || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(command)) return null;
      const trimmed = command.trim();
      if (trimmed.length === 0 || trimmed.length > MAX_PHONE_COMMAND) return null;
      return { t: "run", id, command: trimmed };
    }
    case "run-stop": {
      const id = r["id"];
      if (typeof id !== "string" || !NONCE.test(id)) return null;
      return { t: "run-stop", id };
    }
    default:
      return null;
  }
}

/* ── Computer → phone ───────────────────────────────────────────────────── */

export interface PhoneChatSummary {
  readonly id: string;
  readonly title: string;
  readonly updatedAt: number;
  readonly running: boolean;
  /** The folder the chat works in (null: none). Absent from older computers, which send one folder's. */
  readonly folder?: string | null;
}

export interface PhoneMessage {
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly at: number;
}

export interface PhonePowerState {
  readonly supported: boolean;
  readonly action: PowerActionName;
  readonly repeat: "once" | "always";
  readonly actions: readonly PowerActionName[];
  readonly countdown: { readonly action: PowerActionName; readonly deadline: number } | null;
}

export interface PhoneDevice {
  readonly name: string;
  readonly platform: string;
  readonly project: string | null;
  readonly model: string | null;
  /**
   * Whether this computer shows sponsored cards under AI replies (Settings > Ads, with
   * sponsored messages on). The phone shows a partner card under a finished reply only when it
   * is true, so one switch on the computer decides for both. Absent from older computers: off.
   */
  readonly sponsored?: boolean;
  /** The phone may answer the assistant's questions (`answer`). Absent from older computers. */
  readonly answers?: boolean;
  /** The phone may rename and delete chats. Absent from older computers. */
  readonly manage?: boolean;
  /** The computer answers `ping`, `status` and `changes`. Absent from older computers. */
  readonly remote?: boolean;
  /** "Full control from my phone" is on: `screen` and `run` are allowed. */
  readonly control?: boolean;
  /** The computer answers `folders` and `open-folder`. Absent from older computers. */
  readonly folders?: boolean;
  /** Chats come from every folder, and a new chat can start in any of them. Absent from older computers. */
  readonly everywhere?: boolean;
  /** The full path of the folder open on the computer: its chats are listed first. */
  readonly folder?: string | null;
}

/** How the computer is doing, for the phone's Computer tab. */
export interface PhoneComputerStatus {
  readonly name: string;
  readonly platform: string;
  /** Share of all cores busy since the last reading, 0-100; null on the first. */
  readonly cpu: number | null;
  readonly cores: number;
  readonly memoryUsed: number;
  readonly memoryTotal: number;
  /** Seconds the computer has been up, and ADCode. */
  readonly uptime: number;
  readonly appUptime: number;
  readonly project: string | null;
  readonly model: string | null;
  /** Chats working right now. */
  readonly running: number;
  readonly control: boolean;
  readonly at: number;
}

/** A folder the phone can switch to: the open one, or one opened before. */
export interface PhoneFolder {
  readonly name: string;
  readonly path: string;
}

/** What `folders` answers: where the computer works now, on which branch, and where else it can. */
export interface PhoneFolders {
  readonly current: (PhoneFolder & { readonly branch: string | null }) | null;
  readonly recent: readonly PhoneFolder[];
  /** A chat is working: switching waits until it is done. */
  readonly busy: boolean;
}

export const MAX_FOLDER_PATH = 1024;
export const MAX_PHONE_FOLDERS = 12;

/** One file a chat changed, as the phone lists it. */
export interface PhoneChangedFile {
  readonly path: string;
  readonly created: boolean;
  readonly deleted: boolean;
  readonly added: number;
  readonly removed: number;
  /** The first changed lines, "+" and "-" prefixed; cut to keep a message small. */
  readonly preview: readonly string[];
}

export const MAX_CHANGED_FILES = 120;
const MAX_PREVIEW_LINES = 40;

/**
 * Every file a chat's turns changed, newest change last, with a short diff per file. Undone
 * turns are left out. Only paths, counts and the changed lines themselves - never a whole file.
 */
export function phoneChangedFiles(checkpoints: readonly {
  readonly undone?: boolean;
  readonly createdAt: number;
  readonly files: readonly { readonly path: string; readonly created: boolean; readonly deleted?: boolean; readonly added?: number; readonly removed?: number; readonly hunks?: readonly { readonly original: readonly string[]; readonly replacement: readonly string[] }[] }[];
}[]): PhoneChangedFile[] {
  const byPath = new Map<string, { path: string; created: boolean; deleted: boolean; added: number; removed: number; preview: string[] }>();
  for (const checkpoint of [...checkpoints].filter((one) => one.undone !== true).sort((a, b) => a.createdAt - b.createdAt)) {
    for (const file of checkpoint.files) {
      const entry = byPath.get(file.path) ?? { path: file.path, created: file.created, deleted: false, added: 0, removed: 0, preview: [] };
      entry.deleted = file.deleted === true;
      entry.added += file.added ?? 0;
      entry.removed += file.removed ?? 0;
      for (const hunk of file.hunks ?? []) {
        for (const line of hunk.original) if (entry.preview.length < MAX_PREVIEW_LINES) entry.preview.push(`-${line.slice(0, 200)}`);
        for (const line of hunk.replacement) if (entry.preview.length < MAX_PREVIEW_LINES) entry.preview.push(`+${line.slice(0, 200)}`);
      }
      byPath.delete(file.path);
      byPath.set(file.path, entry);
    }
  }
  return [...byPath.values()].reverse().slice(0, MAX_CHANGED_FILES);
}

/** What the signal meter shows. */
export interface PhoneSignal {
  /** 0 (no answer) to 4 bars. */
  readonly bars: 0 | 1 | 2 | 3 | 4;
  readonly label: "Excellent" | "Good" | "Fair" | "Weak" | "No signal" | "Measuring";
  /** Median round trip (ms) of the recent pings, or null before the first answer. */
  readonly rtt: number | null;
  /** How much the round trip wobbles (ms): the average step between neighbouring samples. */
  readonly jitter: number | null;
}

/**
 * The signal from the last round trips (oldest first) and how many pings in a row went
 * unanswered. Round trip sets the bars; a wobbly line or a missed answer costs one.
 */
export function phoneSignal(samples: readonly number[], missed: number): PhoneSignal {
  if (missed >= 2) return { bars: 0, label: "No signal", rtt: null, jitter: null };
  const recent = samples.slice(-8).filter((value) => Number.isFinite(value) && value >= 0);
  if (recent.length === 0) return { bars: 0, label: "Measuring", rtt: null, jitter: null };
  const sorted = [...recent].sort((a, b) => a - b);
  const rtt = Math.round(sorted[Math.floor(sorted.length / 2)]!);
  let steps = 0;
  for (let index = 1; index < recent.length; index += 1) steps += Math.abs(recent[index]! - recent[index - 1]!);
  const jitter = recent.length > 1 ? Math.round(steps / (recent.length - 1)) : 0;
  let bars: number = rtt < 150 ? 4 : rtt < 300 ? 3 : rtt < 600 ? 2 : 1;
  if (jitter > Math.max(80, rtt * 0.5)) bars -= 1;
  if (missed === 1) bars -= 1;
  const clamped = Math.max(1, Math.min(4, bars)) as 1 | 2 | 3 | 4;
  const label = clamped === 4 ? "Excellent" : clamped === 3 ? "Good" : clamped === 2 ? "Fair" : "Weak";
  return { bars: clamped, label, rtt, jitter };
}

/** A question the assistant is waiting on, as the phone draws it. */
export interface PhoneQuestion {
  readonly id: string;
  readonly sessionId: string;
  readonly questions: readonly AiQuestionItemView[];
}

/** The newest finished exchange on the computer, for the phone's sponsored card on connect. */
export interface PhoneLatestExchange {
  readonly sessionId: string;
  readonly request: string;
  readonly response: string;
}

const clip = (value: string, max: number): string => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/** A question cut to what a phone screen needs. The answer names the same ids, so nothing is lost. */
export function phoneQuestionFor(view: AiQuestionView): PhoneQuestion {
  return {
    id: view.id,
    sessionId: view.sessionId,
    questions: view.questions.slice(0, 8).map((question) => ({
      id: question.id,
      question: clip(question.question, 1_000),
      ...(question.header === undefined ? {} : { header: clip(question.header, 40) }),
      multiSelect: question.multiSelect,
      options: question.options.slice(0, 12).map((option) => ({
        id: option.id,
        label: clip(option.label, 200),
        ...(option.description === undefined ? {} : { description: clip(option.description, 400) }),
      })),
    })),
  };
}

/**
 * The exchange a phone may show a sponsored card for as soon as it connects: the last message
 * and its finished reply in the newest chat that is not working. Null when there is none. Only
 * words the person and the assistant actually wrote, exactly as under a reply.
 */
export function latestPhoneExchange(sessions: readonly { readonly id: string; readonly messages: readonly { readonly role: string; readonly text: string; readonly at: number }[] }[], running: ReadonlySet<string>): PhoneLatestExchange | null {
  for (const session of sessions.slice(0, 5)) {
    if (running.has(session.id) || session.messages.length === 0) continue;
    const exchange = phoneSponsoredExchange(timelineFromChat(phoneMessages(session.messages), false, []), true);
    if (exchange !== null) return { sessionId: session.id, request: exchange.request, response: exchange.response };
  }
  return null;
}

/** The chats whose title has every word typed in the search box, in their own order. */
export function filterPhoneChats<T extends { readonly title: string }>(chats: readonly T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...chats];
  return chats.filter((chat) => {
    const title = chat.title.toLowerCase();
    return words.every((word) => title.includes(word));
  });
}

/** A model the phone may pick, as its model picker shows it. */
export interface PhoneModel {
  readonly provider: string;
  readonly providerName: string;
  readonly id: string;
  readonly name: string;
  /** "Free", "Recommended", or a provider's own note. Empty when there is nothing to say. */
  readonly note: string;
}

export interface PhoneModels {
  readonly current: { readonly provider: string; readonly model: string } | null;
  readonly models: readonly PhoneModel[];
}

/** Per provider, so one provider with hundreds of models does not bury the rest. */
export const MAX_PHONE_MODELS_PER_PROVIDER = 12;

/**
 * The models a phone may switch to: those of every provider that would answer a message sent
 * now (the desktop picker's own test), the provider in use first, the model in use always
 * included. A phone may only pick from this list - the computer checks.
 */
export function phoneModelChoices(status: AiStatus): PhoneModels {
  const answers = status.providers.filter((provider) => {
    if (provider.transport === "unsupported") return false;
    if (provider.local !== undefined) return provider.local.running && provider.models.length > 0;
    return provider.needsKey ? provider.hasKey : true;
  });
  const ordered = answers
    .map((provider, index) => ({ provider, index }))
    .sort((a, b) => Number(b.provider.id === status.activeProvider) - Number(a.provider.id === status.activeProvider) || a.index - b.index)
    .map(({ provider }) => provider);
  const models: PhoneModel[] = [];
  for (const provider of ordered) {
    const providerName = provider.displayName.replace(/\s*\(.*\)\s*$/, "").trim() || provider.displayName;
    // Free models first, as the computer's picker lists them, and before the cut so none is lost.
    const free = (info: (typeof provider.models)[number]): number => (info.free === true || provider.local !== undefined ? 0 : info.freeTier === true ? 1 : 2);
    const listed = provider.models
      .map((info, index) => ({ info, index }))
      .sort((a, b) => free(a.info) - free(b.info) || a.index - b.index)
      .slice(0, MAX_PHONE_MODELS_PER_PROVIDER)
      .map(({ info }) => ({
        provider: provider.id, providerName, id: info.id, name: info.name || info.id,
        note: free(info) === 0 ? "Free" : free(info) === 1 ? "Free tier" : info.recommended === true ? "Recommended" : "",
      }));
    if (provider.id === status.activeProvider && status.activeModel !== "" && !listed.some((one) => one.id === status.activeModel)) {
      const known = provider.models.find((one) => one.id === status.activeModel);
      listed.unshift({ provider: provider.id, providerName, id: status.activeModel, name: known?.name || status.activeModel, note: "" });
    }
    models.push(...listed);
  }
  const current = status.activeModel !== "" ? { provider: status.activeProvider, model: status.activeModel } : null;
  return { current, models };
}

/** True when the phone asked for a model this computer actually offered it. */
export function isOfferedModel(choices: PhoneModels, provider: string, model: string): boolean {
  return choices.models.some((one) => one.provider === provider && one.id === model);
}

/** One thing the assistant did, reduced to what a phone screen can show. */
export type PhoneEvent =
  | { readonly k: "text"; readonly text: string }
  | { readonly k: "thinking" }
  | { readonly k: "tool"; readonly label: string }
  | { readonly k: "status"; readonly text: string }
  | { readonly k: "error"; readonly detail: string }
  | { readonly k: "question" }
  | { readonly k: "ended"; readonly ended: "finished" | "stopped" | "failed" };

export type HostMessage =
  | {
    readonly t: "hello";
    readonly device: PhoneDevice;
    readonly chats: readonly PhoneChatSummary[];
    readonly power: PhonePowerState;
    /** Questions the assistant is waiting on right now, in any chat. Absent from older computers. */
    readonly questions?: readonly PhoneQuestion[];
    /** Sent only while the computer has sponsored cards on. */
    readonly latest?: PhoneLatestExchange | null;
  }
  /** The assistant asked something; the first answer from the computer or any phone settles it. */
  | { readonly t: "question"; readonly question: PhoneQuestion }
  /** A question was answered, skipped or given up on, wherever that happened. */
  | { readonly t: "question-done"; readonly id: string; readonly sessionId: string; readonly answered: boolean }
  /** Rename or delete went through; `chats` follows. */
  | { readonly t: "done"; readonly what: "rename" | "delete"; readonly sessionId: string }
  | { readonly t: "chats"; readonly chats: readonly PhoneChatSummary[] }
  | { readonly t: "chat"; readonly sessionId: string; readonly title: string; readonly messages: readonly PhoneMessage[]; readonly running: boolean; readonly live: readonly PhoneEvent[] }
  | { readonly t: "event"; readonly sessionId: string; readonly event: PhoneEvent }
  | { readonly t: "sent"; readonly nonce: string; readonly sessionId: string }
  | { readonly t: "power"; readonly power: PhonePowerState }
  | { readonly t: "models"; readonly models: PhoneModels }
  | { readonly t: "error"; readonly message: string; readonly nonce?: string }
  | { readonly t: "pong"; readonly n: number }
  | { readonly t: "status"; readonly status: PhoneComputerStatus }
  | { readonly t: "changes"; readonly sessionId: string; readonly files: readonly PhoneChangedFile[] }
  /** A JPEG of the screen as a data URL, or why there is none. */
  | { readonly t: "screen"; readonly image: string | null; readonly width: number; readonly height: number; readonly at: number; readonly message?: string }
  /** Output of a command, in order, as it arrives. */
  | { readonly t: "run-out"; readonly id: string; readonly chunk: string }
  | { readonly t: "run-end"; readonly id: string; readonly code: number | null; readonly note?: string }
  | { readonly t: "folders"; readonly folders: PhoneFolders };

/** The last `MAX_SENT_MESSAGES` messages, each cut to a size a phone can draw. */
export function phoneMessages(messages: readonly { readonly role: string; readonly text: string; readonly at: number }[]): PhoneMessage[] {
  return messages
    .filter((message): message is { role: "user" | "assistant"; text: string; at: number } => message.role === "user" || message.role === "assistant")
    .slice(-MAX_SENT_MESSAGES)
    .map((message) => ({
      role: message.role,
      text: message.text.length > MAX_MESSAGE_CHARS ? `${message.text.slice(0, MAX_MESSAGE_CHARS)}…` : message.text,
      at: message.at,
    }));
}

/** What a tool call looks like on a phone: "Editing app.ts", "Running npm test". */
export function toolLabel(name: string, input: Readonly<Record<string, unknown>>): string {
  const path = typeof input["path"] === "string" ? input["path"] : typeof input["file"] === "string" ? input["file"] : null;
  const base = path === null ? null : path.split(/[\\/]/).filter(Boolean).pop() ?? path;
  const command = typeof input["command"] === "string" ? input["command"] : null;
  const short = (value: string): string => (value.length > 60 ? `${value.slice(0, 57)}…` : value);
  if (/write|edit|create|replace|patch/i.test(name) && base !== null) return `Editing ${short(base)}`;
  if (/read|view|open/i.test(name) && base !== null) return `Reading ${short(base)}`;
  if (/command|terminal|shell|bash|run/i.test(name) && command !== null) return `Running ${short(command)}`;
  if (/search|grep|find|glob/i.test(name)) return "Searching the project";
  if (/browser|page|navigate|screenshot/i.test(name)) return "Using the browser";
  if (/list/i.test(name)) return "Looking around the project";
  return `Using ${short(name.replace(/[_-]+/g, " "))}`;
}

/**
 * An agent event, as the computer forwards it to a phone - or null for the many that a phone
 * has no use for (drafts of code, token counts, context readings).
 */
export function phoneEventFor(event: { readonly kind: string; readonly [key: string]: unknown }): PhoneEvent | null {
  switch (event.kind) {
    case "text":
      return typeof event["text"] === "string" && event["text"].length > 0 ? { k: "text", text: event["text"] } : null;
    case "thinking":
      return { k: "thinking" };
    case "tool-call": {
      const call = event["call"] as { name?: unknown; input?: unknown } | undefined;
      if (call === undefined || typeof call.name !== "string") return null;
      if (call.name === "ask_user") return { k: "question" };
      return { k: "tool", label: toolLabel(call.name, typeof call.input === "object" && call.input !== null ? call.input as Record<string, unknown> : {}) };
    }
    // A coding CLI's own tool, as it starts: the phone has one line per step, not per settle.
    case "agent-tool": {
      const tool = event["tool"] as { kind?: unknown; detail?: unknown; status?: unknown; name?: unknown } | undefined;
      if (tool === undefined || tool.status !== "running") return null;
      const detail = typeof tool.detail === "string" ? tool.detail : "";
      const verb: Readonly<Record<string, string>> = { edit: "edit_file", delete: "delete_file", move: "move_file", read: "read_file", search: "search", execute: "run_command", fetch: "fetch_url" };
      const name = typeof tool.kind === "string" && verb[tool.kind] !== undefined ? verb[tool.kind]! : typeof tool.name === "string" ? tool.name : "tool";
      return { k: "tool", label: toolLabel(name, { path: detail, command: detail }) };
    }
    case "status":
      return typeof event["text"] === "string" ? { k: "status", text: event["text"].slice(0, 200) } : null;
    case "error":
    case "refusal":
      return { k: "error", detail: typeof event["detail"] === "string" ? event["detail"].slice(0, 500) : "Something went wrong." };
    case "run-ended": {
      const ended = event["ended"];
      return { k: "ended", ended: ended === "finished" || ended === "stopped" ? ended : "failed" };
    }
    default:
      return null;
  }
}

/* ── The phone's own view of a conversation ─────────────────────────────── */

export interface PhoneTimelineItem {
  readonly kind: "user" | "assistant" | "tool" | "error" | "notice";
  readonly text: string;
  /** Still being written: the phone shows a caret and keeps the item open for more text. */
  readonly open?: boolean;
}

export interface PhoneTimeline {
  readonly items: readonly PhoneTimelineItem[];
  readonly running: boolean;
  /** What it is doing right now, for the status line. Empty when idle. */
  readonly activity: string;
}

export function timelineFromChat(messages: readonly PhoneMessage[], running: boolean, live: readonly PhoneEvent[], answersHere = false): PhoneTimeline {
  let timeline: PhoneTimeline = {
    items: messages.map((message) => ({ kind: message.role, text: message.text })),
    running,
    activity: running ? "Working…" : "",
  };
  for (const event of live) timeline = applyPhoneEvent(timeline, event, answersHere);
  return timeline;
}

/** The phone's message, shown at once while the computer starts on it. */
export function withUserMessage(timeline: PhoneTimeline, text: string): PhoneTimeline {
  return { items: [...closeOpen(timeline.items), { kind: "user", text }], running: true, activity: "Sending to your computer…" };
}

function closeOpen(items: readonly PhoneTimelineItem[]): PhoneTimelineItem[] {
  return items.map((item) => (item.open === true ? { kind: item.kind, text: item.text } : item));
}

/**
 * Folds one event into the timeline: streamed text joins the reply it belongs to.
 * `answersHere` says the computer sends its questions to the phone, so the note points at the
 * card on the phone rather than at the computer.
 */
export function applyPhoneEvent(timeline: PhoneTimeline, event: PhoneEvent, answersHere = false): PhoneTimeline {
  const items = [...timeline.items];
  const last = items[items.length - 1];
  switch (event.k) {
    case "text":
      if (last !== undefined && last.kind === "assistant" && last.open === true) items[items.length - 1] = { ...last, text: last.text + event.text };
      else items.push({ kind: "assistant", text: event.text, open: true });
      return { items, running: true, activity: "Writing…" };
    case "thinking":
      return { ...timeline, running: true, activity: "Thinking…" };
    case "tool": {
      const closed = closeOpen(items);
      // A run of the same step ("Reading a.ts", "Reading a.ts") shows once.
      const previous = closed[closed.length - 1];
      if (!(previous?.kind === "tool" && previous.text === event.label)) closed.push({ kind: "tool", text: event.label });
      return { items: closed, running: true, activity: `${event.label}…` };
    }
    case "status":
      return { ...timeline, activity: event.text };
    case "question":
      return {
        items: [...closeOpen(items), { kind: "notice", text: answersHere ? "The assistant asked you something. Answer it below to carry on." : "The assistant asked you something. Answer it on your computer to carry on." }],
        running: true,
        activity: "Waiting for your answer",
      };
    case "error":
      return { items: [...closeOpen(items), { kind: "error", text: event.detail }], running: timeline.running, activity: timeline.activity };
    case "ended":
      return {
        items: [...closeOpen(items), ...(event.ended === "stopped" ? [{ kind: "notice" as const, text: "Stopped." }] : [])],
        running: false,
        activity: "",
      };
  }
}

/** "iPhone · Safari" from a user agent: what the computer shows as the connected phone. */
/*
 * The QR code carries the computer's id (?pc=), so a phone that scans it goes straight to this
 * computer's chats after signing in instead of a list to pick from. The id is not a secret:
 * the relay only lets the same signed-in account reach it.
 */
const COMPUTER_ID = /^[a-f0-9-]{36}$/;

/** The page to open on the phone, pointing at one computer when its id is known. */
export function phonePairUrl(page: string, deviceId: string | null): string {
  if (deviceId === null || !COMPUTER_ID.test(deviceId)) return page;
  const url = new URL(page);
  url.searchParams.set("pc", deviceId);
  return url.toString();
}

/** The computer a scanned link points at, or null. */
export function pairedComputerFrom(search: string): string | null {
  const id = new URLSearchParams(search).get("pc");
  return id !== null && COMPUTER_ID.test(id) ? id : null;
}

export function describeUserAgent(agent: string): string {
  const device = /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad" : /Android/.test(agent) ? "Android phone" : /Macintosh/.test(agent) ? "Mac" : /Windows/.test(agent) ? "Windows PC" : /Linux/.test(agent) ? "Linux" : "Browser";
  const browser = /EdgA?\//.test(agent) ? "Edge" : /SamsungBrowser/.test(agent) ? "Samsung Internet" : /Firefox|FxiOS/.test(agent) ? "Firefox" : /CriOS|Chrome/.test(agent) ? "Chrome" : /Safari/.test(agent) ? "Safari" : "";
  return browser === "" ? device : `${device} · ${browser}`;
}

/** What a sponsored card under a finished reply on the phone is chosen from. */
export interface PhoneSponsoredExchange {
  readonly request: string;
  readonly response: string;
  /** Which user message of the conversation the reply answers, for Zeekend's pacing. */
  readonly turn: number;
}

/**
 * The exchange for a card under the latest reply, or null when there is none to show one for:
 * the computer has sponsored cards off, the chat is still running, or the conversation does
 * not end with a finished reply to a message. Only the last message and its reply are used,
 * exactly as under a reply on the computer.
 */
export function phoneSponsoredExchange(timeline: PhoneTimeline | null, sponsored: boolean | undefined): PhoneSponsoredExchange | null {
  if (sponsored !== true || timeline === null || timeline.running) return null;
  const items = timeline.items;
  let reply = -1;
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index]!;
    if (item.kind === "assistant") { reply = index; break; }
    if (item.kind === "user") return null;
  }
  if (reply < 0 || items[reply]!.open === true) return null;
  let asked = -1;
  for (let index = reply - 1; index >= 0; index--) {
    if (items[index]!.kind === "user") { asked = index; break; }
  }
  if (asked < 0) return null;
  const request = items[asked]!.text.trim();
  const response = items[reply]!.text.trim();
  if (request === "" || response === "") return null;
  const turn = items.slice(0, asked + 1).filter((item) => item.kind === "user").length;
  return { request, response, turn };
}

/**
 * Whether a folder the phone picked may be opened: only one of this computer's recent folders
 * (the phone never names an arbitrary path), and never while a chat works (a project pulled
 * out from under a running turn). Returns the recent folder's own path, or why not.
 */
export function phoneFolderPick(path: string, recents: readonly { readonly path: string }[], chatsWorking: number): { readonly ok: true; readonly path: string } | { readonly ok: false; readonly message: string } {
  if (chatsWorking > 0) return { ok: false, message: "A chat is working. Switch folders once it is done, or stop it first." };
  const same = (a: string, b: string): boolean => a.replace(/[\\/]+$/, "").toLowerCase() === b.replace(/[\\/]+$/, "").toLowerCase();
  const known = recents.find((folder) => same(folder.path, path));
  return known === undefined ? { ok: false, message: "That folder isn't in this computer's recent folders any more." } : { ok: true, path: known.path };
}

/** One folder's chats on the phone's list. */
export interface PhoneChatGroup {
  readonly key: string;
  readonly folder: string | null;
  readonly name: string;
  /** The folder open on the computer: listed first. */
  readonly current: boolean;
  readonly chats: readonly PhoneChatSummary[];
}

const folderKey = (folder: string | null | undefined): string => (folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() || "no-folder";
const folderName = (folder: string | null | undefined): string => (folder === null || folder === undefined || folder.trim() === "" ? "No folder" : folder.split(/[\\/]/).filter(Boolean).pop() ?? folder);

/**
 * The phone's chat list as the desktop's History sorts it: a group per folder, the computer's
 * open folder first, then the folder with the newest chat; newest chat first in each. Working
 * chats are not pulled out of their folder - the row says it is working.
 */
export function phoneChatGroups(chats: readonly PhoneChatSummary[], current: string | null): PhoneChatGroup[] {
  const groups = new Map<string, { folder: string | null; chats: PhoneChatSummary[] }>();
  for (const chat of chats) {
    const key = folderKey(chat.folder);
    const group = groups.get(key) ?? { folder: chat.folder ?? null, chats: [] };
    group.chats.push(chat);
    groups.set(key, group);
  }
  const currentKey = current === null ? null : folderKey(current);
  return [...groups.entries()]
    .map(([key, group]) => ({ key, folder: group.folder, name: folderName(group.folder), current: key === currentKey, chats: [...group.chats].sort((a, b) => b.updatedAt - a.updatedAt) }))
    .sort((a, b) => Number(b.current) - Number(a.current) || (b.chats[0]?.updatedAt ?? 0) - (a.chats[0]?.updatedAt ?? 0));
}
