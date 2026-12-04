/**
 * Phone link, the computer's side: chat with ADCode on this computer from a phone.
 *
 * Off until the person turns it on. On, this computer keeps one outgoing connection to the
 * relay's room for their account (`apps/collab-relay/src/phoneLink.ts`) - outgoing, so nothing
 * on this computer listens for the internet, and no router or firewall needs changing. A phone
 * signed in to the same account at web.bluethenics.com/phone joins that room and talks to the
 * chat here through `shared/phoneProtocol.ts`.
 *
 * This computer is the host. Its files, model keys and tools never leave it: the phone sends
 * words and gets back what the chat shows. When this computer sleeps, shuts down or loses its
 * network, the phone says the computer is offline - nothing can reach it any other way.
 *
 * From the phone: chat, Stop, answer the assistant's questions, rename and delete chats (never
 * one that works or is open here), switch the model, arm "sleep when done", see how this
 * computer is doing and what each chat changed. With "Full control from my phone" switched on
 * here (off by default), also a picture of the screen and commands run in the open project -
 * each command announced on this computer as it starts.
 *
 * Speed over a long distance (2026-12-04): a streamed reply used to cross the relay as one
 * frame per piece - often over a hundred a second, past the relay's limit, which then closed
 * the connection. Text now leaves in one frame per 60 ms per chat. Every request is answered
 * with a `pong` too, so the phone measures the whole round trip and shows its signal.
 *
 * Every request is checked here (`parsePhoneRequest`); the relay is trusted only to say the
 * phone is signed in to this account. A phone that connects is announced in the window, which
 * can send it away.
 */
import WebSocket from "ws";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cpus, freemem, homedir, hostname, totalmem, uptime } from "node:os";
import { dirname, join } from "node:path";
import { app, BrowserWindow, desktopCapturer, ipcMain, Notification, screen as displays } from "electron";
import { CHANNELS, type PhoneLinkPhoneView, type PhoneLinkStateView } from "../shared/api.ts";
import {
  MAX_CHATS,
  MAX_CHATS_EVERYWHERE,
  parsePhoneRequest,
  phoneEventFor,
  phoneMessages,
  phonePairUrl,
  phoneModelChoices,
  isOfferedModel,
  latestPhoneExchange,
  phoneQuestionFor,
  phoneChangedFiles,
  MAX_PHONE_FOLDERS,
  phoneFolderPick,
  type HostMessage,
  type PhoneFolders,
  type PhoneComputerStatus,
  type PhoneEvent,
  type PhoneChatSummary,
  type PhoneDevice,
  type PhonePowerState,
  type PhoneRequest,
} from "../shared/phoneProtocol.ts";
import { currentGroup, currentWorkspace, groupOfWindow, onWorkspaceRootChanged, openWorkspaceAt } from "./workspace.ts";
import { recentFolders, rememberRecent } from "./recents.ts";
import { gitForWorkspace } from "./sourceControl.ts";
import { aiAnnounceSessionList, aiCancel, aiChatOnScreen, aiChatsEverywhere, aiFindChat, aiSessionCheckpoints, aiDeleteSession, aiLiveTurn, aiPhoneSummary, aiRenameSession, aiRuns, aiSendFromPhone, aiSessions, aiStatus, aiUseModelFromPhone, onChatEvent } from "./ai.ts";
import { answerQuestion, onQuestionChanged, pendingQuestions } from "./aiQuestion.ts";
import { onPowerChanged, powerState, setPowerPreference, cancel as cancelPower } from "./powerAfterTasks.ts";
import { projectServiceOrigin, projectToken } from "./sharedProjects.ts";
import { currentSettings, onSettingsChanged, writeSetting } from "./settings.ts";
import { recordDebug } from "./debugLog.ts";

export const PHONE_LINK_SETTING = "adcode.phone.link";
export const PHONE_CONTROL_SETTING = "adcode.phone.fullControl";
export const PHONE_PAGE_URL = process.env["ADCODE_PHONE_PAGE"] ?? "https://web.bluethenics.com/phone/";

const RETRY_MS = [2_000, 5_000, 15_000, 30_000, 60_000];
const HEARTBEAT_MS = 25_000;

let socket: WebSocket | null = null;
let status: PhoneLinkStateView["status"] = "off";
let detail = "";
let phones: PhoneLinkPhoneView[] = [];
let attempt = 0;
let retry: ReturnType<typeof setTimeout> | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let deviceId: string | null = null;
let stopEvents: (() => void) | null = null;
let stopPower: (() => void) | null = null;
let stopQuestions: (() => void) | null = null;

const enabled = (): boolean => currentSettings()[PHONE_LINK_SETTING] === true;
const fullControl = (): boolean => currentSettings()[PHONE_CONTROL_SETTING] === true;
const deviceName = (): string => hostname().replace(/\.local$/, "").slice(0, 60) || "My computer";

export function phoneLinkState(): PhoneLinkStateView {
  return { fullControl: fullControl(), enabled: enabled(), status: enabled() ? status : "off", detail: enabled() ? detail : "", phones, pageUrl: PHONE_PAGE_URL, pairUrl: phonePairUrl(PHONE_PAGE_URL, deviceId), deviceName: deviceName() };
}

function announce(): void {
  const state = phoneLinkState();
  for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send(CHANNELS.phoneChanged, state);
}

function setStatus(next: PhoneLinkStateView["status"], words: string): void {
  status = next;
  detail = words;
  announce();
}

/** A stable id per computer, so a reconnect replaces its old connection instead of adding one. */
async function ensureDeviceId(): Promise<string> {
  if (deviceId !== null) return deviceId;
  const file = join(app.getPath("userData"), "phone-link", "device.json");
  try {
    const saved = JSON.parse(await readFile(file, "utf8")) as { id?: unknown };
    if (typeof saved.id === "string" && /^[a-f0-9-]{36}$/.test(saved.id)) return (deviceId = saved.id);
  } catch { /* First time on this computer. */ }
  deviceId = randomUUID();
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ id: deviceId }), "utf8");
  } catch { /* An id that changes on restart only means the phone sees it as new. */ }
  return deviceId;
}

/* ── Talking to phones ───────────────────────────────────────────────────── */

function sendTo(phone: string | null, message: HostMessage): void {
  if (socket === null || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ type: "to", ...(phone === null ? {} : { phone }), data: JSON.stringify(message) }));
}

function powerSummary(): PhonePowerState {
  const state = powerState();
  return {
    supported: state.supported,
    action: state.action,
    repeat: state.repeat,
    actions: state.actions,
    countdown: state.countdown === null ? null : { action: state.countdown.action, deadline: state.countdown.deadline },
  };
}

/**
 * Every chat on this computer, not only the open folder's: the open folder's and each recent
 * folder's, each tagged with its folder so the phone can group them as History does. At most
 * MAX_CHATS from one folder, so one busy project cannot push every other off the list.
 */
async function chatList(): Promise<PhoneChatSummary[]> {
  const running = new Set(aiRuns().map((run) => run.sessionId));
  const out: PhoneChatSummary[] = [];
  for (const { root, sessions } of await aiChatsEverywhere().catch(() => [])) {
    for (const session of sessions.filter((one) => one.messages.length > 0 || running.has(one.id)).slice(0, MAX_CHATS)) {
      if (!out.some((known) => known.id === session.id)) out.push({ id: session.id, title: session.title, updatedAt: session.updatedAt, running: running.has(session.id), folder: root });
    }
  }
  return out.sort((a, b) => Number(b.running) - Number(a.running) || b.updatedAt - a.updatedAt).slice(0, MAX_CHATS_EVERYWHERE);
}

/** A folder a phone named for a new chat: the open one or a recent one, else none of ours. */
async function knownFolder(path: string): Promise<string | null> {
  const here = currentWorkspace()?.root ?? null;
  const pick = phoneFolderPick(path, [...(here === null ? [] : [{ path: here }]), ...(await recentFolders().catch(() => []))], 0);
  return pick.ok ? pick.path : null;
}

/**
 * Whether the phone may show a Zeekend card under a finished reply: the same switch as under a
 * reply on this computer, Sponsored cards under AI replies, with sponsored messages on and
 * Frequency not set to Off.
 */
const sponsoredOnPhone = (values: Readonly<Record<string, unknown>> = currentSettings()): boolean =>
  values["adcode.ads.enabled"] !== false && values["adcode.ads.chatSponsored"] === true
  && values["adcode.ads.frequency"] !== "off";

function deviceSummary(): PhoneDevice {
  const summary = aiPhoneSummary();
  return { name: deviceName(), platform: process.platform, project: summary.project, model: summary.model, sponsored: sponsoredOnPhone(), answers: true, manage: true, remote: true, control: fullControl(), folders: true, everywhere: true, folder: currentWorkspace()?.root ?? null };
}

/**
 * Everything a phone needs on arrival: this computer, its chats, the questions waiting on an
 * answer, and - only while sponsored cards are on here - the newest finished exchange, so the
 * phone's ad box can show a card from the start instead of after the next reply.
 */
async function helloMessage(): Promise<HostMessage> {
  const sessions = await aiSessions().catch(() => []);
  const running = new Set(aiRuns().map((run) => run.sessionId));
  const sponsored = sponsoredOnPhone();
  return {
    t: "hello",
    device: deviceSummary(),
    chats: await chatList(),
    power: powerSummary(),
    questions: pendingQuestions().map(phoneQuestionFor),
    latest: sponsored ? latestPhoneExchange(sessions, running) : null,
  };
}

async function answer(phone: string, request: PhoneRequest): Promise<void> {
  switch (request.t) {
    case "hello":
      sendTo(phone, await helloMessage());
      return;
    case "chats":
      sendTo(phone, { t: "chats", chats: await chatList() });
      return;
    case "open": {
      // In whichever folder it lives: the phone lists every folder's chats.
      const session = (await aiFindChat(request.sessionId).catch(() => null))?.session;
      const running = aiRuns().some((run) => run.sessionId === request.sessionId);
      const live = running
        ? aiLiveTurn(request.sessionId).map((event) => phoneEventFor(event as { kind: string })).filter((event) => event !== null)
        : [];
      // The running turn's user message is already in the saved session; its reply is in `live`.
      sendTo(phone, { t: "chat", sessionId: request.sessionId, title: session?.title ?? "New chat", messages: phoneMessages(session?.messages ?? []), running, live });
      return;
    }
    case "send": {
      try {
        let folder: string | undefined;
        if (request.folder !== undefined) {
          const known = await knownFolder(request.folder);
          if (known === null) { sendTo(phone, { t: "error", message: "That folder isn't in this computer's recent folders any more.", nonce: request.nonce }); return; }
          folder = known;
        }
        const sessionId = aiSendFromPhone(request.text, request.sessionId, folder);
        sendTo(phone, { t: "sent", nonce: request.nonce, sessionId });
        // A new chat: every phone lists it in its folder now, not when its first reply ends.
        if (request.sessionId === null) setTimeout(() => { void chatList().then((chats) => sendTo(null, { t: "chats", chats })).catch(() => undefined); }, 300);
        recordDebug("info", "phone", "A message arrived from a phone");
      } catch (error) {
        sendTo(phone, { t: "error", message: error instanceof Error ? error.message : String(error), nonce: request.nonce });
      }
      return;
    }
    case "stop":
      aiCancel(request.sessionId);
      return;
    case "power":
      try {
        await setPowerPreference(request.action, request.repeat);
      } catch (error) {
        sendTo(phone, { t: "error", message: error instanceof Error ? error.message : String(error) });
      }
      return;
    case "power-cancel":
      cancelPower("Cancelled from your phone");
      return;
    case "models":
      sendTo(phone, { t: "models", models: phoneModelChoices(await aiStatus()) });
      return;
    case "model": {
      // Only a model this computer offered: the phone is a remote, not a way to name anything.
      if (!isOfferedModel(phoneModelChoices(await aiStatus()), request.provider, request.model)) {
        sendTo(phone, { t: "error", message: "That model isn't available on this computer any more." });
        sendTo(phone, { t: "models", models: phoneModelChoices(await aiStatus()) });
        return;
      }
      await aiUseModelFromPhone(request.provider, request.model);
      recordDebug("info", "phone", "A phone switched the model");
      // Every phone hears it, through the settings listener below.
      return;
    }
    case "answer": {
      // The same check as an answer from a window (normalizeQuestionAnswers); the first answer
      // from anywhere settles it, and every window and phone is told the card can go.
      if (!answerQuestion(request.id, request.answers)) {
        sendTo(phone, { t: "error", message: "That question was already answered or has ended." });
        return;
      }
      recordDebug("info", "phone", request.answers.length === 0 ? "A phone skipped the assistant's question" : "A phone answered the assistant's question");
      return;
    }
    case "rename": {
      const known = (await aiFindChat(request.sessionId).catch(() => null)) !== null;
      if (!known) { sendTo(phone, { t: "error", message: "That chat isn't on this computer any more." }); return; }
      await aiRenameSession(request.sessionId, request.title);
      aiAnnounceSessionList();
      sendTo(phone, { t: "done", what: "rename", sessionId: request.sessionId });
      sendTo(null, { t: "chats", chats: await chatList() });
      return;
    }
    case "delete": {
      const known = (await aiFindChat(request.sessionId).catch(() => null)) !== null;
      if (!known) { sendTo(phone, { t: "error", message: "That chat isn't on this computer any more." }); return; }
      // Never from under someone: not while it works, and not while it is open on this computer.
      if (aiRuns().some((run) => run.sessionId === request.sessionId)) { sendTo(phone, { t: "error", message: "This chat is still working. Stop it first, then delete it." }); return; }
      if (aiChatOnScreen(request.sessionId)) { sendTo(phone, { t: "error", message: "This chat is open on your computer. Switch to another chat there, or delete it on the computer." }); return; }
      await aiDeleteSession(request.sessionId);
      aiAnnounceSessionList();
      recordDebug("info", "phone", "A phone deleted a chat");
      sendTo(phone, { t: "done", what: "delete", sessionId: request.sessionId });
      sendTo(null, { t: "chats", chats: await chatList() });
      return;
    }
    case "ping":
      // Answered first and at once: the phone times the round trip from this.
      sendTo(phone, { t: "pong", n: request.n });
      return;
    case "status":
      sendTo(phone, { t: "status", status: computerStatus() });
      return;
    case "changes": {
      const located = await aiFindChat(request.sessionId).catch(() => null);
      const checkpoints = located === null ? [] : await aiSessionCheckpoints(request.sessionId, located.root).catch(() => []);
      sendTo(phone, { t: "changes", sessionId: request.sessionId, files: phoneChangedFiles(checkpoints) });
      return;
    }
    case "screen":
      if (!fullControl()) { sendTo(phone, { t: "screen", image: null, width: 0, height: 0, at: Date.now(), message: CONTROL_OFF }); return; }
      sendTo(phone, await screenPicture());
      return;
    case "run":
      if (!fullControl()) { sendTo(phone, { t: "run-end", id: request.id, code: null, note: CONTROL_OFF }); return; }
      runFromPhone(phone, request.id, request.command);
      return;
    case "run-stop":
      stopRun(phone, request.id);
      return;
    case "folders":
      sendTo(phone, { t: "folders", folders: await phoneFolders() });
      return;
    case "open-folder":
      await openFolderFromPhone(phone, request.path);
      return;
  }
}

/* ── The folder the computer works in ────────────────────────────────────── */

const samePath = (a: string, b: string): boolean => a.replace(/[\\/]+$/, "").toLowerCase() === b.replace(/[\\/]+$/, "").toLowerCase();

/** Where the computer works, on which branch, and the folders it opened before. */
async function phoneFolders(): Promise<PhoneFolders> {
  const open = currentWorkspace();
  const branch = open === null ? null : await gitForWorkspace()?.status().then((status) => status.branch ?? null, () => null) ?? null;
  const recent = (await recentFolders().catch(() => []))
    .filter((folder) => open === null || !samePath(folder.path, open.root))
    .slice(0, MAX_PHONE_FOLDERS)
    .map((folder) => ({ name: folder.name, path: folder.path }));
  return { current: open === null ? null : { name: open.name, path: open.root, branch }, recent, busy: aiRuns().length > 0 };
}

/**
 * Opens a folder the phone picked, in the window used last, exactly as Recent does on the
 * computer. Only a folder `phoneFolders` listed can be opened, and never while a chat works:
 * the phone cannot point the computer at an arbitrary path, or pull a project out from under
 * a running turn.
 */
async function openFolderFromPhone(phone: string | null, path: string): Promise<void> {
  const pick = phoneFolderPick(path, await recentFolders().catch(() => []), aiRuns().length);
  if (!pick.ok) { sendTo(phone, { t: "error", message: pick.message }); return; }
  const group = currentGroup();
  const opened = openWorkspaceAt(pick.path);
  if (opened === null) { sendTo(phone, { t: "error", message: "That folder is no longer there." }); return; }
  await rememberRecent(opened.root).catch(() => undefined);
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && groupOfWindow(window.webContents.id) === group) window.webContents.send(CHANNELS.workspaceChanged, opened);
  }
  recordDebug("info", "phone", "A phone switched the open folder");
  // Every phone hears the new folder, its chats and its branch.
  sendTo(null, await helloMessage());
  sendTo(null, { t: "chats", chats: await chatList() });
  sendTo(null, { t: "folders", folders: await phoneFolders() });
}

const CONTROL_OFF = "Full control is off on your computer. Turn on Full control from my phone in Phone link there.";

/* ── How this computer is doing ──────────────────────────────────────────── */

let lastCpu: { idle: number; total: number } | null = null;

function cpuTimes(): { idle: number; total: number } {
  let idle = 0;
  let total = 0;
  for (const core of cpus()) {
    const times = core.times;
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.irq + times.idle;
  }
  return { idle, total };
}

function computerStatus(): PhoneComputerStatus {
  const now = cpuTimes();
  const before = lastCpu;
  lastCpu = now;
  const busy = before === null || now.total <= before.total ? null : Math.round(100 * (1 - (now.idle - before.idle) / (now.total - before.total)));
  const summary = aiPhoneSummary();
  return {
    name: deviceName(),
    platform: process.platform,
    cpu: busy === null ? null : Math.max(0, Math.min(100, busy)),
    cores: cpus().length,
    memoryUsed: totalmem() - freemem(),
    memoryTotal: totalmem(),
    uptime: Math.round(uptime()),
    appUptime: Math.round(process.uptime()),
    project: summary.project,
    model: summary.model,
    running: aiRuns().length,
    control: fullControl(),
    at: Date.now(),
  };
}

/* ── Full control: the screen ────────────────────────────────────────────── */

/** The relay forwards frames up to 512 KB; a picture stays well under it. */
const MAX_PICTURE_CHARS = 420_000;

async function screenPicture(): Promise<HostMessage> {
  const at = Date.now();
  try {
    const primary = displays.getPrimaryDisplay();
    const scale = Math.min(1, 1280 / Math.max(1, primary.size.width));
    const width = Math.round(primary.size.width * scale);
    const height = Math.round(primary.size.height * scale);
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width, height } });
    const source = sources.find((one) => one.display_id === String(primary.id)) ?? sources[0];
    if (source === undefined || source.thumbnail.isEmpty()) {
      return { t: "screen", image: null, width: 0, height: 0, at, message: process.platform === "darwin" ? "macOS has not allowed ADCode to record the screen. Allow it in System Settings, Privacy & Security, Screen Recording." : "The screen could not be captured." };
    }
    let picture = source.thumbnail;
    let image = "";
    for (const quality of [62, 48, 34]) {
      image = `data:image/jpeg;base64,${picture.toJPEG(quality).toString("base64")}`;
      if (image.length <= MAX_PICTURE_CHARS) break;
    }
    if (image.length > MAX_PICTURE_CHARS) {
      picture = source.thumbnail.resize({ width: Math.round(width * 0.6) });
      image = `data:image/jpeg;base64,${picture.toJPEG(40).toString("base64")}`;
    }
    // Still too big for the relay: a frame over its limit would close this computer's link for
    // every phone, so say so instead of sending it.
    if (image.length > MAX_PICTURE_CHARS) {
      return { t: "screen", image: null, width: 0, height: 0, at, message: "The screen is too detailed to send right now. Try again in a moment." };
    }
    const size = picture.getSize();
    recordDebug("info", "phone", "A phone looked at the screen");
    return { t: "screen", image, width: size.width, height: size.height, at };
  } catch (error) {
    return { t: "screen", image: null, width: 0, height: 0, at, message: error instanceof Error ? error.message : "The screen could not be captured." };
  }
}

/* ── Full control: commands ──────────────────────────────────────────────── */

const MAX_RUNS = 3;
const MAX_RUN_OUTPUT = 400_000;
const RUN_TIMEOUT_MS = 20 * 60_000;
const runs = new Map<string, { phone: string; child: ChildProcess; sent: number; buffer: string; flush: ReturnType<typeof setTimeout> | null; timeout: ReturnType<typeof setTimeout> }>();

function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (process.platform === "win32") {
    try { spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); } catch { child.kill(); }
  } else {
    try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
  }
}

function runFromPhone(phone: string, id: string, command: string): void {
  const key = `${phone}:${id}`;
  if (runs.has(key)) return;
  if ([...runs.values()].filter((run) => run.phone === phone).length >= MAX_RUNS) {
    sendTo(phone, { t: "run-end", id, code: null, note: `${String(MAX_RUNS)} commands are already running. Stop one first.` });
    return;
  }
  const cwd = currentWorkspace()?.root ?? homedir();
  // Said on this computer, every time: somebody at the desk sees what a phone is doing.
  recordDebug("info", "phone", `A phone ran: ${command.slice(0, 200)}`);
  try {
    if (Notification.isSupported()) new Notification({ title: "Your phone ran a command", body: `${command.slice(0, 120)}\nin ${cwd}`, silent: true }).show();
  } catch { /* Notifications off: the debug log still has it. */ }
  let child: ChildProcess;
  try {
    child = spawn(command, { cwd, shell: true, windowsHide: true, detached: process.platform !== "win32", env: { ...process.env, ADCODE_FROM_PHONE: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    sendTo(phone, { t: "run-end", id, code: null, note: error instanceof Error ? error.message : String(error) });
    return;
  }
  const run = { phone, child, sent: 0, buffer: "", flush: null as ReturnType<typeof setTimeout> | null, timeout: setTimeout(() => { killTree(child); }, RUN_TIMEOUT_MS) };
  runs.set(key, run);
  sendTo(phone, { t: "run-out", id, chunk: `$ ${command}\n` });
  const flush = (): void => {
    run.flush = null;
    if (run.buffer === "") return;
    sendTo(phone, { t: "run-out", id, chunk: run.buffer });
    run.buffer = "";
  };
  const take = (data: Buffer): void => {
    if (run.sent >= MAX_RUN_OUTPUT) return;
    let text = data.toString("utf8");
    if (run.sent + text.length > MAX_RUN_OUTPUT) text = `${text.slice(0, MAX_RUN_OUTPUT - run.sent)}\n… output cut here; the command keeps running.\n`;
    run.sent += text.length;
    run.buffer += text;
    // Output goes out in batches, like a reply: a frame per 100 ms, not per line.
    run.flush ??= setTimeout(flush, 100);
  };
  child.stdout?.on("data", take);
  child.stderr?.on("data", take);
  child.on("error", (error) => { run.buffer += `\n${error.message}\n`; });
  child.on("close", (code) => {
    clearTimeout(run.timeout);
    if (run.flush !== null) clearTimeout(run.flush);
    flush();
    runs.delete(key);
    sendTo(phone, { t: "run-end", id, code });
  });
}

function stopRun(phone: string, id: string): void {
  const run = runs.get(`${phone}:${id}`);
  if (run !== undefined) killTree(run.child);
}

function stopAllRuns(): void {
  for (const run of runs.values()) killTree(run.child);
}

/* ── Sending a reply in batches ──────────────────────────────────────────── */

const TEXT_BATCH_MS = 60;
const pendingText = new Map<string, { text: string; timer: ReturnType<typeof setTimeout> }>();

function flushText(sessionId: string): void {
  const pending = pendingText.get(sessionId);
  if (pending === undefined) return;
  clearTimeout(pending.timer);
  pendingText.delete(sessionId);
  sendTo(null, { t: "event", sessionId, event: { k: "text", text: pending.text } });
}

/** Text joins the pending batch for its chat; anything else sends that batch first, keeping order. */
function forward(sessionId: string, event: PhoneEvent): void {
  if (event.k === "text") {
    const pending = pendingText.get(sessionId);
    if (pending !== undefined) { pending.text += event.text; return; }
    pendingText.set(sessionId, { text: event.text, timer: setTimeout(() => flushText(sessionId), TEXT_BATCH_MS) });
    return;
  }
  flushText(sessionId);
  sendTo(null, { t: "event", sessionId, event });
}

/** Tell every phone which model is in use now: the desktop or another phone changed it. */
async function announceModels(): Promise<void> {
  if (socket === null || socket.readyState !== WebSocket.OPEN) return;
  sendTo(null, { t: "models", models: phoneModelChoices(await aiStatus()) });
}

/* ── The connection ──────────────────────────────────────────────────────── */

function clearTimers(): void {
  if (retry !== null) { clearTimeout(retry); retry = null; }
  if (heartbeat !== null) { clearInterval(heartbeat); heartbeat = null; }
}

function disconnect(): void {
  clearTimers();
  stopAllRuns();
  for (const sessionId of [...pendingText.keys()]) { clearTimeout(pendingText.get(sessionId)!.timer); pendingText.delete(sessionId); }
  const old = socket;
  socket = null;
  phones = [];
  if (old !== null) { old.removeAllListeners(); try { old.close(1000, "Phone link off"); } catch { /* Already gone. */ } }
}

function scheduleRetry(): void {
  if (!enabled() || retry !== null) return;
  const wait = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]!;
  attempt += 1;
  retry = setTimeout(() => { retry = null; void connect(); }, wait);
}

async function connect(): Promise<void> {
  if (!enabled() || socket !== null) return;
  setStatus("connecting", "Reaching ADCode's relay…");
  let token: string;
  try {
    token = await projectToken();
  } catch {
    setStatus("signed-out", "Sign in to ADCode on this computer, with the same account you use on your phone.");
    scheduleRetry();
    return;
  }
  const id = await ensureDeviceId();
  const query = new URLSearchParams({ device: id, name: deviceName(), platform: process.platform });
  const url = `${projectServiceOrigin().replace(/^https:/, "wss:").replace(/^http:/, "ws:")}/phone/host?${query.toString()}`;
  const next = new WebSocket(url, { headers: { authorization: `Bearer ${token}` }, maxPayload: 1024 * 1024, handshakeTimeout: 15_000 });
  socket = next;
  next.on("open", () => {
    attempt = 0;
    setStatus("online", "Scan the code with your phone to start.");
    heartbeat = setInterval(() => { if (next.readyState === WebSocket.OPEN) next.send(JSON.stringify({ type: "ping" })); }, HEARTBEAT_MS);
  });
  next.on("message", (raw) => {
    let frame: { type?: unknown; phone?: unknown; data?: unknown; phones?: unknown };
    try { frame = JSON.parse(String(raw)) as typeof frame; } catch { return; }
    if (frame.type === "phones" && Array.isArray(frame.phones)) {
      const before = new Set(phones.map((phone) => phone.id));
      phones = frame.phones
        .filter((one): one is { id: string; label: string; since: number } => typeof one === "object" && one !== null && typeof (one as { id?: unknown }).id === "string")
        .map((one) => ({ id: one.id, label: String(one.label ?? "Phone").slice(0, 60), since: Number(one.since) || Date.now() }));
      const joined = phones.filter((phone) => !before.has(phone.id));
      if (joined.length > 0) recordDebug("info", "phone", `${joined.map((phone) => phone.label).join(", ")} connected`);
      setStatus("online", phones.length === 0 ? "Scan the code with your phone to start." : `${phones.length} phone${phones.length === 1 ? "" : "s"} connected.`);
      return;
    }
    if (frame.type !== "from" || typeof frame.phone !== "string" || typeof frame.data !== "string") return;
    const request = parsePhoneRequest(frame.data);
    if (request === null) return;
    const phone = frame.phone;
    void answer(phone, request).catch((error: unknown) => {
      sendTo(phone, { t: "error", message: error instanceof Error ? error.message : String(error) });
    });
  });
  next.on("close", (code) => {
    if (socket !== next) return;
    socket = null;
    phones = [];
    clearTimers();
    if (!enabled()) { setStatus("off", ""); return; }
    setStatus("offline", code === 1008 ? "Too many messages. Reconnecting shortly." : "Lost the connection. Reconnecting…");
    scheduleRetry();
  });
  next.on("error", (error) => {
    recordDebug("warn", "phone", `Phone link connection: ${error.message}`);
    // A refused upgrade (signed out, too many computers) arrives here and then as close.
    if (/401/.test(error.message)) setStatus("signed-out", "Your sign-in expired. Sign in to ADCode again.");
  });
}

function sync(): void {
  if (enabled()) {
    if (stopEvents === null) {
      stopEvents = onChatEvent((event) => {
        const sessionId = event["sessionId"];
        if (typeof sessionId !== "string") return;
        const phoneEvent = phoneEventFor(event);
        if (phoneEvent !== null) forward(sessionId, phoneEvent);
        if (phoneEvent?.k === "ended") void chatList().then((chats) => sendTo(null, { t: "chats", chats }));
      });
      stopPower = onPowerChanged(() => sendTo(null, { t: "power", power: powerSummary() }));
      // The assistant's questions go to every phone too; the first answer from anywhere wins.
      stopQuestions = onQuestionChanged((change) => {
        if (change.kind === "asked") sendTo(null, { t: "question", question: phoneQuestionFor(change.view) });
        else sendTo(null, { t: "question-done", id: change.id, sessionId: change.sessionId, answered: change.answered });
      });
    }
    attempt = 0;
    void connect();
    return;
  }
  stopEvents?.();
  stopPower?.();
  stopQuestions?.();
  stopEvents = null;
  stopPower = null;
  stopQuestions = null;
  disconnect();
  setStatus("off", "");
}

export function startPhoneLink(): void {
  // Known before the dialog first asks, so its QR code points at this computer.
  void ensureDeviceId();
  ipcMain.handle(CHANNELS.phoneState, async () => { await ensureDeviceId(); return phoneLinkState(); });
  ipcMain.handle(CHANNELS.phoneSetEnabled, async (_event, on: unknown) => {
    await writeSetting(PHONE_LINK_SETTING, on === true);
    sync();
    return phoneLinkState();
  });
  ipcMain.handle(CHANNELS.phoneSetFullControl, async (_event, on: unknown) => {
    await writeSetting(PHONE_CONTROL_SETTING, on === true);
    return phoneLinkState();
  });
  ipcMain.handle(CHANNELS.phoneDisconnect, (_event, phoneId: unknown) => {
    if (typeof phoneId === "string" && socket !== null && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "kick", phone: phoneId }));
    return phoneLinkState();
  });
  let was = enabled();
  let modelWas = `${String(currentSettings()["adcode.ai.provider"] ?? "")}/${String(currentSettings()["adcode.ai.model"] ?? "")}`;
  let sponsoredWas = sponsoredOnPhone();
  let controlWas = fullControl();
  // A folder opened at the computer: every phone moves its "open here" group, once the burst of
  // a window switch settles.
  let folderNews: ReturnType<typeof setTimeout> | null = null;
  onWorkspaceRootChanged(() => {
    if (phones.length === 0) return;
    if (folderNews !== null) clearTimeout(folderNews);
    folderNews = setTimeout(() => {
      folderNews = null;
      void helloMessage().then((hello) => sendTo(null, hello)).catch(() => undefined);
    }, 400);
  });
  onSettingsChanged((values) => {
    // Full control on or off: every phone hears at once, and commands stop when it goes off.
    const controlNow = values[PHONE_CONTROL_SETTING] === true;
    if (controlNow !== controlWas) {
      controlWas = controlNow;
      if (!controlNow) stopAllRuns();
      void helloMessage().then((hello) => sendTo(null, hello)).catch(() => undefined);
      announce();
    }
    const modelNow = `${String(values["adcode.ai.provider"] ?? "")}/${String(values["adcode.ai.model"] ?? "")}`;
    if (modelNow !== modelWas) { modelWas = modelNow; void announceModels().catch(() => undefined); }
    // Switching sponsored cards off here takes them off every connected phone at once.
    const sponsoredNow = sponsoredOnPhone(values);
    if (sponsoredNow !== sponsoredWas) {
      sponsoredWas = sponsoredNow;
      void helloMessage().then((hello) => sendTo(null, hello)).catch(() => undefined);
    }
    const now = values[PHONE_LINK_SETTING] === true;
    if (now === was) return;
    was = now;
    sync();
  });
  // The settings file loads asynchronously; give it a moment before the first connection.
  setTimeout(() => sync(), 3_000).unref?.();
}

/** The web version's sandbox: there is no computer of the person's here to link to. */
export function registerPhoneLinkUnsupported(): void {
  const state = (): PhoneLinkStateView => ({ fullControl: false, enabled: false, status: "unsupported", detail: "Phone link connects your phone to ADCode on your own computer. Turn it on in the desktop app.", phones: [], pageUrl: PHONE_PAGE_URL, pairUrl: PHONE_PAGE_URL, deviceName: "" });
  ipcMain.handle(CHANNELS.phoneState, state);
  ipcMain.handle(CHANNELS.phoneSetEnabled, state);
  ipcMain.handle(CHANNELS.phoneSetFullControl, state);
  ipcMain.handle(CHANNELS.phoneDisconnect, state);
}
