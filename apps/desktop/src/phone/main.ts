/**
 * ADCode Remote: the phone page of Phone link (web.bluethenics.com/phone).
 *
 * Sign in with the ADCode account, pick one of your computers that has Phone link on, and chat
 * with the assistant running there. The computer does all the work; this page sends words and
 * draws what comes back (`shared/phoneProtocol.ts`). When the computer is off, asleep or out of
 * battery, there is nobody to talk to, and the page says exactly that.
 *
 * No framework: four screens, each built from DOM nodes, pushed and popped with a slide. The
 * conversation is updated in place - a streamed reply grows its last bubble - so a long answer
 * never rebuilds the list it is part of.
 */
import "../renderer/styles/adcodeMascot.css";
import "./phone.css";
import type { User } from "firebase/auth";
import { createAdcodeMascot, type AdcodeMascot, type AdcodeMascotMood } from "../renderer/mascot/adcodeMascot.ts";
import { currentUser, firebaseConfigured, idToken, onUserChanged, resetPassword, signInWith, signInWithEmail, signOutHere } from "../web/firebaseAuth.ts";
import {
  MAX_CHAT_TITLE,
  MAX_PHONE_ANSWER,
  MAX_PHONE_TEXT,
  PHONE_PROTOCOL,
  applyPhoneEvent,
  describeUserAgent,
  filterPhoneChats,
  pairedComputerFrom,
  phoneChatGroups,
  parsePhoneRequest,
  phoneSignal,
  phoneSponsoredExchange,
  timelineFromChat,
  withUserMessage,
  type HostMessage,
  type PhoneAnswer,
  type PhoneChangedFile,
  type PhoneChatSummary,
  type PhoneComputerStatus,
  type PhoneDevice,
  type PhoneEvent,
  type PhoneFolders,
  type PhoneLatestExchange,
  type PhoneModels,
  type PhonePowerState,
  type PhoneQuestion,
  type PhoneRequest,
  type PhoneSignal,
  type PhoneTimeline,
  type PhoneTimelineItem,
  type PowerActionName,
} from "../shared/phoneProtocol.ts";
import { renderMarkdown } from "./markdown.ts";
import { SPONSOR_ROTATE_MS, createSponsorAsks, createSponsorStrip, type SponsoredExchange } from "../renderer/ai/sponsoredReply.ts";

declare const __ADCODE_RELAY__: string;
declare const __ADCODE_WEB_DEV__: boolean;

/** Development only: `?demo` talks to a pretend computer (demoHost.ts) instead of the relay. */
const DEMO = __ADCODE_WEB_DEV__ && new URLSearchParams(location.search).has("demo");

/* ── Small helpers ───────────────────────────────────────────────────────── */

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== "") node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tap(label: string, className: string, run: () => void): HTMLButtonElement {
  const node = h("button", className, label);
  node.type = "button";
  node.addEventListener("click", run);
  return node;
}

const ICONS = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  send: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  computer: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  bell: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  ask: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17.2v.1"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 9l3 3-3 3M12.5 15H17"/>',
  screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M10 8.5v4l3.5-2z"/>',
  files: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9.5 13.5h5M12 11v5"/>',
  pulse: '<path d="M3 12h4l2.5-6 5 12 2.5-6H21"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 4-6 3-11.5 7"/>',
} as const;

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return template.content.firstElementChild as SVGSVGElement;
}

function iconButton(name: keyof typeof ICONS, label: string, className: string, run: () => void): HTMLButtonElement {
  const node = tap("", `icon-btn ${className}`, run);
  node.setAttribute("aria-label", label);
  node.title = label;
  node.append(icon(name));
  return node;
}

const ago = (time: number): string => {
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const remember = {
  get(key: string): string | null { try { return localStorage.getItem(`adcode.phone.${key}`); } catch { return null; } },
  set(key: string, value: string | null): void {
    try { if (value === null) localStorage.removeItem(`adcode.phone.${key}`); else localStorage.setItem(`adcode.phone.${key}`, value); } catch { /* Private mode: it just is not remembered. */ }
  },
};

const buzz = (pattern: number | number[]): void => { try { navigator.vibrate?.(pattern); } catch { /* No vibration here. */ } };

/** Copies text, with the old way for a browser that will not let this page use the clipboard. */
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* Fall through. */ }
  const area = h("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;opacity:0;pointer-events:none";
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

/* ── State ───────────────────────────────────────────────────────────────── */

interface HostInfo { readonly id: string; readonly name: string; readonly platform: string; readonly since: number }
type View = "loading" | "signin" | "computers" | "chats" | "chat";
/** The computer's home is one view (`chats`) with two tabs, so everything keyed on the view keeps working. */
type HomeTab = "chats" | "computer";
interface ScreenShot { readonly image: string | null; readonly width: number; readonly height: number; readonly at: number; readonly message?: string }
interface RunView { readonly id: string; readonly command: string; output: string; code: number | null; note: string; running: boolean; readonly startedAt: number }

/*
 * Scanned from a computer's Phone link QR code: that computer is the one to open, so the
 * phone goes from sign-in straight to its chats. The id leaves the address bar at once, so a
 * home-screen shortcut saved later opens the plain page.
 */
const pairedComputer = pairedComputerFrom(location.search);
if (pairedComputer !== null) {
  remember.set("host", pairedComputer);
  const clean = new URL(location.href);
  clean.searchParams.delete("pc");
  history.replaceState(null, "", clean.pathname + clean.search + clean.hash);
}

const state: {
  user: User | null;
  link: "idle" | "connecting" | "open" | "closed";
  linkNote: string;
  hosts: HostInfo[];
  hostId: string | null;
  device: PhoneDevice | null;
  chats: PhoneChatSummary[];
  power: PhonePowerState | null;
  models: PhoneModels | null;
  sessionId: string | null;
  title: string;
  timeline: PhoneTimeline | null;
  view: View;
  pending: Map<string, string>;
  /** Questions the assistant is waiting on, by question id, in any chat. */
  questions: Map<string, PhoneQuestion>;
  /** Chats that finished while this phone was looking at something else. */
  unseen: Set<string>;
  /** What each working chat is doing, for its row in the list. */
  doing: Map<string, string>;
  /** The computer's newest finished exchange, for the sponsored card on connect. */
  latest: PhoneLatestExchange | null;
  query: string;
  /** Which tab of the computer's home is up: its chats, or the computer itself. */
  tab: HomeTab;
  /** How the computer is doing, from its last `status` answer. */
  status: PhoneComputerStatus | null;
  /** The last picture of the computer's screen. Full control only. */
  screen: ScreenShot | null;
  /** Commands this phone ran on the computer, oldest first. Full control only. */
  runs: RunView[];
  /** The folder the computer works in, its branch, and the others it can switch to. */
  folders: PhoneFolders | null;
  /** Where the next new chat starts, picked on this phone; null is the folder open on the computer. */
  newFolder: string | null;
  /** Folder groups folded shut on the chat list, by folder key. */
  folded: Set<string>;
} = {
  user: null,
  link: "idle",
  linkNote: "",
  hosts: [],
  hostId: pairedComputer ?? remember.get("host"),
  device: null,
  chats: [],
  power: null,
  models: null,
  sessionId: null,
  title: "",
  timeline: null,
  view: "loading",
  pending: new Map(),
  questions: new Map(),
  unseen: new Set(),
  doing: new Map(),
  latest: null,
  query: "",
  tab: remember.get("tab") === "computer" ? "computer" : "chats",
  status: null,
  screen: null,
  runs: [],
  folders: null,
  newFolder: null,
  folded: new Set((remember.get("folded") ?? "").split("\n").filter(Boolean)),
};

/** The computer lists every folder's chats and starts a new one in any of them. */
const everywhere = (): boolean => state.device?.everywhere === true;
const sameFolder = (a: string | null | undefined, b: string | null | undefined): boolean =>
  (a ?? "").replace(/[\\/]+$/, "").toLowerCase() === (b ?? "").replace(/[\\/]+$/, "").toLowerCase();
const folderLabel = (path: string | null | undefined): string =>
  path === null || path === undefined || path === "" ? "No folder" : path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** The computer sends its questions here, so the phone answers them itself. */
const answersHere = (): boolean => state.device?.answers === true;

const app = document.getElementById("app")!;
/** Where the screens slide. The sponsored box sits under it, so it stays put from screen to screen. */
const stage = h("div", "stage");
app.append(stage);
let screen: HTMLElement | null = null;
let teardown: (() => void)[] = [];

/* ── Screens and transitions ─────────────────────────────────────────────── */

const ORDER: Record<View, number> = { loading: 0, signin: 1, computers: 2, chats: 3, chat: 4 };

function show(view: View, build: () => HTMLElement): void {
  const from = state.view;
  state.view = view;
  document.body.dataset["view"] = view;
  for (const undo of teardown) undo();
  teardown = [];
  const next = build();
  next.classList.add("screen");
  const direction = ORDER[view] >= ORDER[from] ? "forward" : "back";
  const leaving = screen;
  screen = next;
  paintSponsored();
  if (leaving === null || from === "loading") {
    stage.replaceChildren(next);
    next.dataset["enter"] = "fade";
    return;
  }
  next.dataset["enter"] = direction;
  leaving.dataset["leave"] = direction;
  leaving.setAttribute("aria-hidden", "true");
  leaving.inert = true;
  stage.append(next);
  const done = (): void => leaving.remove();
  leaving.addEventListener("animationend", done, { once: true });
  window.setTimeout(done, 450);
}

function mascot(mood: AdcodeMascotMood, size: number, interactive = true): AdcodeMascot {
  const buck = createAdcodeMascot({ mood, size, interactive, label: "Buck. Tap for a reaction." });
  teardown.push(() => buck.destroy());
  return buck;
}

/* ── Toasts ──────────────────────────────────────────────────────────────── */

const toasts = h("div", "toasts");
toasts.setAttribute("role", "status");
document.body.append(toasts);

/** A short note at the top. With `open`, tapping it goes where it is about. */
function toast(text: string, tone: "info" | "ok" | "warn" = "info", open?: () => void): void {
  const node = open === undefined ? h("div", `toast toast-${tone}`, text) : tap(text, `toast toast-${tone} toast-action`, () => { node.remove(); open(); });
  toasts.append(node);
  window.setTimeout(() => { node.dataset["leave"] = "true"; window.setTimeout(() => node.remove(), 260); }, open === undefined ? 3200 : 5200);
}

/* ── Alerts: the app badge and, if allowed, a notification ───────────────── */

const canNotify = (): boolean => "Notification" in window && "serviceWorker" in navigator && location.protocol === "https:";

/** The number on the home-screen icon: questions waiting, and replies not yet read. */
function paintBadge(): void {
  const count = state.questions.size + state.unseen.size;
  const nav = navigator as Navigator & { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try { void (count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => undefined); } catch { /* No badges here. */ }
}

/**
 * A system notification, only while this page is in the background and only once the person
 * has allowed it. It lives as long as the page does: a phone that has put the page to sleep
 * gets nothing until it is opened again, and then catches up.
 */
function notify(title: string, body: string, tag: string): void {
  if (!canNotify() || Notification.permission !== "granted" || document.visibilityState === "visible") return;
  void navigator.serviceWorker.ready
    .then((registration) => registration.showNotification(title, { body, tag, icon: "./icon-192.png", badge: "./icon-192.png" }))
    .catch(() => undefined);
}

function alertsButton(): HTMLElement | null {
  if (!canNotify()) return null;
  const button = iconButton("bell", "Alerts", "alerts-btn", () => {
    if (Notification.permission === "granted") { toast("Alerts are on. You'll get one when a chat finishes or asks you something while this page is in the background."); return; }
    if (Notification.permission === "denied") { toast("Alerts are blocked for this page. Allow them in your browser's site settings.", "warn"); return; }
    void Notification.requestPermission().then((answer) => {
      button.dataset["on"] = String(answer === "granted");
      toast(answer === "granted" ? "Alerts on. You'll hear when a chat finishes or needs you." : "Alerts stay off.", answer === "granted" ? "ok" : "info");
    });
  });
  button.dataset["on"] = String(Notification.permission === "granted");
  return button;
}

/* ── The relay connection ────────────────────────────────────────────────── */

let socket: WebSocket | null = null;
let retry: number | null = null;
let attempts = 0;
let helloSentTo: string | null = null;

/*
 * Two clocks keep the link honest (2026-12-04):
 *
 *  - The relay's own ping, every 10 s on screen (25 s in the background), proves the socket is
 *    alive. A phone that walks out of Wi-Fi keeps a socket that says "open" and delivers
 *    nothing; no pong within 8 s closes it and connects again at once, instead of hanging.
 *  - An end-to-end ping to the computer every 3 s on screen feeds the signal meter: phone to
 *    relay to computer and back, the delay a person actually feels. A missed one means the
 *    computer is slow or asleep, never that the socket is dead, so it never reconnects.
 *
 * Both stop while the page is hidden (except the slow keep-alive), and stay well inside the
 * relay's 240 frames a minute for a phone.
 */
const RELAY_PING_MS = 10_000;
const RELAY_PING_HIDDEN_MS = 25_000;
const RELAY_PONG_WAIT_MS = 8_000;
const HOST_PING_MS = 3_000;
const MAX_SAMPLES = 30;

const link = {
  relayAt: null as number | null,
  relayTimer: null as number | null,
  relayWatch: null as number | null,
  relaySamples: [] as number[],
  hostTimer: null as number | null,
  hostWaiting: new Map<number, number>(),
  hostSamples: [] as number[],
  hostMissed: 0,
  n: 0,
};

const visible = (): boolean => document.visibilityState === "visible";
const keep = (list: number[], value: number): void => { list.push(Math.round(value)); if (list.length > MAX_SAMPLES) list.shift(); };

function relayPing(): void {
  const ws = socket;
  if (ws === null || ws.readyState !== WebSocket.OPEN) return;
  if (link.relayAt === null) {
    link.relayAt = performance.now();
    try { ws.send(JSON.stringify({ type: "ping" })); } catch { /* The close handler takes it from here. */ }
  }
  if (link.relayWatch !== null) window.clearTimeout(link.relayWatch);
  const sentAt = link.relayAt;
  link.relayWatch = window.setTimeout(() => {
    link.relayWatch = null;
    // Asleep in the background, a phone answers nothing; only judge the socket on screen.
    if (socket === ws && link.relayAt === sentAt && visible()) reconnectNow();
  }, RELAY_PONG_WAIT_MS);
}

function scheduleRelayPing(): void {
  if (link.relayTimer !== null) window.clearTimeout(link.relayTimer);
  link.relayTimer = window.setTimeout(() => { link.relayTimer = null; relayPing(); scheduleRelayPing(); }, visible() ? RELAY_PING_MS : RELAY_PING_HIDDEN_MS);
}

function onRelayPong(): void {
  if (link.relayAt !== null) keep(link.relaySamples, performance.now() - link.relayAt);
  link.relayAt = null;
  if (link.relayWatch !== null) { window.clearTimeout(link.relayWatch); link.relayWatch = null; }
  paintSignal();
}

/** The computer answers `ping` (newer ADCode) and is online. */
const hostMeasurable = (): boolean => state.device?.remote === true && state.hosts.some((host) => host.id === state.hostId);

function hostPing(): void {
  if (!visible() || !hostMeasurable() || (state.view !== "chats" && state.view !== "chat")) return;
  const now = performance.now();
  for (const [n, at] of link.hostWaiting) if (now - at > HOST_PING_MS * 2) { link.hostWaiting.delete(n); link.hostMissed += 1; }
  const n = ++link.n;
  if (send({ t: "ping", n })) link.hostWaiting.set(n, now);
  paintSignal();
}

function startHostPings(): void {
  if (link.hostTimer !== null) return;
  hostPing();
  link.hostTimer = window.setInterval(hostPing, HOST_PING_MS);
}

function stopHostPings(): void {
  if (link.hostTimer !== null) window.clearInterval(link.hostTimer);
  link.hostTimer = null;
  link.hostWaiting.clear();
}

function onHostPong(n: number): void {
  const at = link.hostWaiting.get(n);
  if (at === undefined) return;
  link.hostWaiting.delete(n);
  link.hostMissed = 0;
  keep(link.hostSamples, performance.now() - at);
  paintSignal();
}

function resetSignal(): void {
  link.hostSamples = [];
  link.hostWaiting.clear();
  link.hostMissed = 0;
}

/** What the meter shows right now, and over which path it was measured. */
function currentSignal(): PhoneSignal & { path: "computer" | "relay" | "none"; note: string } {
  const none = (label: PhoneSignal["label"], note: string) => ({ bars: 0 as const, label, rtt: null, jitter: null, path: "none" as const, note });
  if (state.link === "connecting" || state.link === "idle") return none("Measuring", "Connecting…");
  if (state.link !== "open") return none("No signal", state.linkNote || "Offline");
  if (state.hostId !== null && !state.hosts.some((host) => host.id === state.hostId)) return none("No signal", "Your computer is offline");
  if (state.device?.remote === true) return { ...phoneSignal(link.hostSamples, link.hostMissed), path: "computer", note: "" };
  return { ...phoneSignal(link.relaySamples, 0), path: "relay", note: "Measured to ADCode's relay. Update ADCode on your computer to measure all the way to it." };
}

function relayUrl(): string {
  const label = describeUserAgent(navigator.userAgent);
  return `${__ADCODE_RELAY__.replace(/^https:/, "wss:").replace(/^http:/, "ws:")}/phone/phone?name=${encodeURIComponent(label)}`;
}

function stopTimers(): void {
  if (link.relayTimer !== null) window.clearTimeout(link.relayTimer);
  if (link.relayWatch !== null) window.clearTimeout(link.relayWatch);
  link.relayTimer = null;
  link.relayWatch = null;
  link.relayAt = null;
  stopHostPings();
}

async function connect(forceToken = false): Promise<void> {
  if (state.user === null || socket !== null) return;
  state.link = "connecting";
  paintLink();
  const token = DEMO ? "demo" : await idToken(forceToken).catch(() => null);
  if (token === null) { state.link = "closed"; state.linkNote = "Sign in again to continue."; paintLink(); return; }
  if (socket !== null) return;
  const next = DEMO
    ? (new (await import("./demoHost.ts")).DemoSocket() as unknown as WebSocket)
    : new WebSocket(relayUrl(), [PHONE_PROTOCOL, `auth.${token}`]);
  socket = next;
  next.addEventListener("open", () => {
    if (socket !== next) return;
    attempts = 0;
    state.link = "open";
    state.linkNote = "";
    paintLink();
    relayPing();
    scheduleRelayPing();
    startHostPings();
  });
  next.addEventListener("message", (event) => {
    if (socket !== next) return;
    let frame: { type?: unknown; hosts?: unknown; host?: unknown; data?: unknown };
    try { frame = JSON.parse(String(event.data)) as typeof frame; } catch { return; }
    if (frame.type === "pong") { onRelayPong(); return; }
    if (frame.type === "hosts" && Array.isArray(frame.hosts)) { onHosts(frame.hosts as HostInfo[]); return; }
    if (frame.type === "gone") { onHosts(state.hosts.filter((host) => host.id !== frame.host)); return; }
    if (frame.type === "from" && frame.host === state.hostId && typeof frame.data === "string") {
      try { onHost(JSON.parse(frame.data) as HostMessage); } catch { /* A message this page cannot read is skipped. */ }
    }
  });
  next.addEventListener("close", (event) => {
    if (socket !== next) return;
    socket = null;
    helloSentTo = null;
    stopTimers();
    state.link = "closed";
    if (event.code === 4401) { state.linkNote = "Refreshing your sign-in…"; paintLink(); void connect(true); return; }
    if (event.code === 4403) { state.linkNote = "Your computer disconnected this phone."; paintLink(); return; }
    state.linkNote = navigator.onLine ? "Reconnecting…" : "You're offline. Reconnecting when you're back.";
    paintLink();
    const wait = [500, 1_500, 4_000, 8_000, 15_000][Math.min(attempts++, 4)]!;
    if (retry !== null) window.clearTimeout(retry);
    retry = window.setTimeout(() => { retry = null; void connect(); }, wait);
  });
}

/** A socket that stopped answering: drop it and connect again now, not after a back-off. */
function reconnectNow(): void {
  const old = socket;
  socket = null;
  helloSentTo = null;
  stopTimers();
  if (retry !== null) { window.clearTimeout(retry); retry = null; }
  state.link = "closed";
  state.linkNote = "Reconnecting…";
  paintLink();
  try { old?.close(4000, "No answer"); } catch { /* Already gone. */ }
  attempts = 0;
  void connect();
}

function disconnect(): void {
  const old = socket;
  socket = null;
  if (retry !== null) window.clearTimeout(retry);
  retry = null;
  stopTimers();
  old?.close(1000, "Signed out");
}

function send(request: PhoneRequest): boolean {
  if (socket === null || socket.readyState !== WebSocket.OPEN || state.hostId === null) return false;
  socket.send(JSON.stringify({ type: "to", host: state.hostId, data: JSON.stringify(request) }));
  return true;
}

function onHosts(hosts: HostInfo[]): void {
  state.hosts = hosts.filter((host) => typeof host?.id === "string").map((host) => ({ id: host.id, name: String(host.name ?? "Computer"), platform: String(host.platform ?? ""), since: Number(host.since) || Date.now() }));
  const chosen = state.hosts.find((host) => host.id === state.hostId);
  if (chosen !== undefined) {
    if (helloSentTo !== chosen.id) { helloSentTo = chosen.id; send({ t: "hello" }); if (state.view === "chat" && state.sessionId !== null) send({ t: "open", sessionId: state.sessionId }); }
  } else {
    helloSentTo = null;
    if (state.hostId !== null && (state.view === "chats" || state.view === "chat")) paintOffline(true);
  }
  if (state.view === "computers") showComputers();
  if (chosen !== undefined) paintOffline(false);
  paintSignal();
}

function chooseHost(id: string): void {
  state.hostId = id;
  remember.set("host", id);
  state.device = null;
  state.chats = [];
  state.questions.clear();
  state.unseen.clear();
  state.doing.clear();
  state.latest = null;
  state.status = null;
  state.screen = null;
  state.runs = [];
  state.folders = null;
  resetSignal();
  seedAllowed = true;
  sponsorStrip.clear();
  paintBadge();
  helloSentTo = id;
  send({ t: "hello" });
  showChats();
}

/* ── What the computer says ──────────────────────────────────────────────── */

const chatTitle = (sessionId: string): string => state.chats.find((one) => one.id === sessionId)?.title || "A chat";

/** What a working chat's row says it is doing. */
function doingFor(event: PhoneEvent): string | null {
  switch (event.k) {
    case "thinking": return "Thinking…";
    case "text": return "Writing…";
    case "tool": return `${event.label}…`;
    case "status": return event.text;
    case "question": return "Asking you something";
    default: return null;
  }
}

function onHost(message: HostMessage): void {
  switch (message.t) {
    case "hello": {
      const before = state.device;
      state.device = message.device;
      // Full control turned on or off on the computer: the Computer tab shows the new state.
      if (before !== null && (before.control !== message.device.control || before.remote !== message.device.remote)) {
        if (message.device.control !== true) endRuns("Full control was turned off on your computer.");
        if (state.view === "chats" && state.tab === "computer") renderTab();
        toast(message.device.control === true ? "Full control is on: screen and terminal are open." : "Full control is off.", message.device.control === true ? "ok" : "info");
      }
      state.chats = [...message.chats];
      state.power = message.power;
      state.questions = new Map((message.questions ?? []).map((question) => [question.id, question]));
      state.latest = message.latest ?? null;
      if (state.view === "chats") paintChats();
      paintPower();
      paintQuestion();
      paintChatHeader();
      paintBadge();
      paintSponsored();
      paintSignal();
      paintFolder();
      send({ t: "models" });
      if (message.device.folders === true) send({ t: "folders" });
      return;
    }
    case "chats":
      state.chats = [...message.chats];
      for (const id of [...state.unseen]) if (!state.chats.some((one) => one.id === id)) state.unseen.delete(id);
      if (state.view === "chats") paintChats();
      paintBadge();
      return;
    case "chat":
      if (message.sessionId !== state.sessionId) return;
      state.title = message.title;
      state.timeline = timelineFromChat(message.messages, message.running, message.live, answersHere());
      paintChatHeader();
      paintTimeline(true);
      paintQuestion();
      return;
    case "question": {
      const question = message.question;
      state.questions.set(question.id, question);
      paintBadge();
      if (state.view === "chats") paintChats();
      const here = state.view === "chat" && state.sessionId === question.sessionId;
      buzz(here ? [20, 40, 20] : [40, 60, 40]);
      if (here) { paintQuestion(); headerBuck?.play("surprised", 900); }
      else toast(`“${chatTitle(question.sessionId)}” is asking you something`, "warn", () => openChat(question.sessionId, chatTitle(question.sessionId)));
      notify("ADCode needs your answer", `“${chatTitle(question.sessionId)}” is asking you something.`, `question-${question.id}`);
      return;
    }
    case "question-done": {
      const had = state.questions.delete(message.id);
      if (answering === message.id) answering = null;
      else if (had && message.answered && state.view === "chat" && state.sessionId === message.sessionId) toast("Answered on your computer.", "ok");
      paintBadge();
      paintQuestion();
      if (state.view === "chats") paintChats();
      return;
    }
    case "done":
      if (message.what === "rename") { toast("Renamed.", "ok"); return; }
      state.unseen.delete(message.sessionId);
      paintBadge();
      toast("Chat deleted.", "ok");
      if (state.view === "chat" && state.sessionId === message.sessionId) { state.sessionId = null; state.timeline = null; showChats(); }
      return;
    case "sent": {
      const was = state.pending.get(message.nonce);
      state.pending.delete(message.nonce);
      if (was === "new" && state.view === "chat" && state.sessionId === null) state.sessionId = message.sessionId;
      if (state.timeline !== null) { state.timeline = { ...state.timeline, activity: "Working…" }; paintActivity(); }
      return;
    }
    case "event": {
      const chat = state.chats.find((one) => one.id === message.sessionId);
      const open = state.view === "chat" && message.sessionId === state.sessionId;
      if (message.event.k === "ended") {
        state.doing.delete(message.sessionId);
        if (chat !== undefined) state.chats = state.chats.map((one) => (one.id === message.sessionId ? { ...one, running: false, updatedAt: Date.now() } : one));
        if (!open) {
          const title = chat?.title ?? "A chat";
          if (message.event.ended === "finished") {
            state.unseen.add(message.sessionId);
            toast(`“${title}” finished`, "ok", () => openChat(message.sessionId, title));
          }
          buzz(40);
        }
        if (message.event.ended !== "stopped" && (!open || document.visibilityState !== "visible")) {
          notify(message.event.ended === "finished" ? "ADCode finished" : "ADCode ran into a problem", `“${chat?.title ?? "A chat"}” ${message.event.ended === "finished" ? "is done." : "stopped with an error."}`, `ended-${message.sessionId}`);
        }
        paintBadge();
      } else {
        const doing = doingFor(message.event);
        if (doing !== null) state.doing.set(message.sessionId, doing);
        if (chat !== undefined && !chat.running) state.chats = state.chats.map((one) => (one.id === message.sessionId ? { ...one, running: true } : one));
        // An older computer cannot send its question here: say where to answer it.
        if (message.event.k === "question" && !answersHere() && !open) toast(`“${chat?.title ?? "A chat"}” is asking you something. Answer it on your computer.`, "warn");
      }
      if (state.view === "chats") paintChats();
      if (message.sessionId !== state.sessionId || state.timeline === null) return;
      state.timeline = applyPhoneEvent(state.timeline, message.event, answersHere());
      if (message.event.k === "ended") {
        buzz(message.event.ended === "finished" ? [30, 60, 30] : 80);
        headerBuck?.play(message.event.ended === "finished" ? "celebrating" : message.event.ended === "failed" ? "error" : "idle", 1600);
      }
      scheduleTimeline();
      return;
    }
    case "power":
      state.power = message.power;
      paintPower();
      return;
    case "models":
      state.models = message.models;
      if (state.device !== null) state.device = { ...state.device, model: currentModelName() ?? state.device.model };
      paintModels();
      if (state.view === "chats") paintChats();
      return;
    case "pong":
      onHostPong(message.n);
      return;
    case "status":
      state.status = message.status;
      paintStatus();
      return;
    case "changes":
      paintChanges(message.sessionId, message.files);
      return;
    case "screen":
      onScreen(message);
      return;
    case "run-out":
      onRunOut(message.id, message.chunk);
      return;
    case "run-end":
      onRunEnd(message.id, message.code, message.note ?? "");
      return;
    case "folders":
      onFolders(message.folders);
      return;
    case "error":
      if (message.nonce !== undefined) state.pending.delete(message.nonce);
      toast(message.message, "warn");
      if (state.timeline !== null && message.nonce !== undefined) { state.timeline = { ...state.timeline, running: false, activity: "" }; scheduleTimeline(); }
      return;
  }
}

/* ── Live bits painted into whichever screen is up ───────────────────────── */

let linkBadge: HTMLElement | null = null;
let offlineBanner: HTMLElement | null = null;
let powerSlot: HTMLElement | null = null;
let modelSlot: HTMLElement | null = null;
let chatList: HTMLElement | null = null;
let headerBuck: AdcodeMascot | null = null;
let headerTitle: HTMLElement | null = null;
let headerSub: HTMLElement | null = null;
let timelineList: HTMLElement | null = null;
let activityLine: HTMLElement | null = null;
let composerButton: HTMLButtonElement | null = null;
let questionSlot: HTMLElement | null = null;
let menuButton: HTMLButtonElement | null = null;
let folderSlot: HTMLElement | null = null;
let searchSlot: HTMLElement | null = null;
/** The question whose card is up, so a repaint keeps what the person has already picked. */
let questionShown: string | null = null;
/** The question this phone just answered, so its own answer is not announced back to it. */
let answering: string | null = null;
let rendered: PhoneTimelineItem[] = [];

/**
 * The signal meter: four bars and the round trip, in the header of the computer's screens.
 * Tapping it explains what the numbers mean. `compact` drops the milliseconds where room is short.
 */
function signalPill(compact: boolean): HTMLButtonElement {
  const pill = tap("", `signal${compact ? " signal-compact" : ""}`, () => openConnectionSheet());
  const bars = h("span", "signal-bars");
  for (let index = 0; index < 4; index += 1) bars.append(h("i"));
  pill.append(bars);
  if (!compact) pill.append(h("span", "signal-ms"));
  paintSignalNode(pill, currentSignal());
  return pill;
}

const toneOf = (bars: number): string => (bars >= 3 ? "good" : bars === 2 ? "fair" : bars === 1 ? "weak" : "none");

function paintSignalNode(node: HTMLElement, signal: ReturnType<typeof currentSignal>): void {
  node.dataset["bars"] = String(signal.bars);
  node.dataset["tone"] = signal.label === "Measuring" ? "measuring" : toneOf(signal.bars);
  const words = signal.rtt === null ? signal.label : `${signal.label}, ${signal.rtt} ms round trip`;
  node.setAttribute("aria-label", `Connection: ${words}. Details`);
  node.title = words;
  const ms = node.querySelector(".signal-ms");
  if (ms !== null) ms.textContent = signal.rtt === null ? (signal.label === "Measuring" ? "…" : "—") : `${signal.rtt} ms`;
}

/** Repaints every meter on screen, and the Connection card when it is up. */
function paintSignal(): void {
  const signal = currentSignal();
  for (const node of document.querySelectorAll<HTMLElement>(".signal")) paintSignalNode(node, signal);
  paintConnectionCard?.(signal);
}
let paintConnectionCard: ((signal: ReturnType<typeof currentSignal>) => void) | null = null;

function paintLink(): void {
  paintSignal();
  if (linkBadge === null) return;
  linkBadge.dataset["state"] = state.link;
  linkBadge.textContent = state.link === "open" ? "Connected" : state.link === "connecting" ? "Connecting…" : state.linkNote || "Offline";
}

function paintOffline(offline: boolean): void {
  if (offlineBanner === null) return;
  offlineBanner.hidden = !offline;
  headerBuck?.setMood(offline ? "sleeping" : moodFor(state.timeline));
  if (composerButton !== null) composerButton.disabled = offline;
}

function linkPill(): HTMLElement {
  linkBadge = h("span", "link-pill");
  teardown.push(() => { linkBadge = null; });
  paintLink();
  return linkBadge;
}

function offlineNotice(): HTMLElement {
  const box = h("div", "offline");
  box.hidden = true;
  box.append(h("strong", "", "Your computer is offline"), h("span", "", "It may be asleep, shut down or out of battery. Phone link needs ADCode running on it with Phone link on - it can't be woken from here."));
  offlineBanner = box;
  teardown.push(() => { offlineBanner = null; });
  return box;
}

/* ── Sign in ─────────────────────────────────────────────────────────────── */

function showSignIn(): void {
  show("signin", () => {
    const page = h("section", "signin");
    const buck = mascot("greeting", 112);
    const hero = h("div", "signin-hero");
    hero.append(buck.element);
    const title = h("h1", "", "Your computer, in your pocket");
    const lead = h("p", "lead", "Chat with ADCode on your own computer from your phone. It does the work with your projects and tools; you follow along and keep it going from anywhere.");
    const providers = h("div", "signin-buttons");
    const error = h("p", "form-error");
    error.setAttribute("role", "alert");
    const busy = (on: boolean): void => { for (const button of page.querySelectorAll("button")) button.disabled = on; page.dataset["busy"] = on ? "true" : "false"; };
    const attempt = (run: () => Promise<unknown>): void => {
      error.textContent = "";
      busy(true);
      buck.setMood("connecting");
      void run().catch((reason: unknown) => {
        error.textContent = reason instanceof Error ? reason.message.replace(/^Firebase: /, "") : "That didn't work. Try again.";
        buck.play("error", 1200);
        buck.setMood("greeting");
      }).finally(() => busy(false));
    };
    providers.append(
      tap("Continue with Google", "btn btn-primary", () => attempt(() => signInWith("google"))),
      tap("Continue with GitHub", "btn", () => attempt(() => signInWith("github"))),
    );
    const form = h("form", "email-form");
    const email = h("input", "field");
    email.type = "email"; email.placeholder = "Email"; email.autocomplete = "email"; email.required = true; email.inputMode = "email";
    const password = h("input", "field");
    password.type = "password"; password.placeholder = "Password"; password.autocomplete = "current-password"; password.required = true;
    password.addEventListener("focus", () => buck.setMood("listening"));
    password.addEventListener("blur", () => buck.setMood("greeting"));
    const submit = h("button", "btn", "Sign in with email");
    submit.type = "submit";
    const forgot = tap("Forgot password?", "link-btn", () => {
      if (email.value.trim() === "") { error.textContent = "Type your email first."; email.focus(); return; }
      attempt(async () => { await resetPassword(email.value.trim()); toast("Check your email for a reset link.", "ok"); });
    });
    form.append(email, password, submit, forgot);
    form.addEventListener("submit", (event) => { event.preventDefault(); attempt(() => signInWithEmail(email.value.trim(), password.value, false)); });
    const details = h("details", "email-details");
    details.append(h("summary", "", "Use email instead"), form);
    const fine = h("p", "fine", "Use the same account you're signed in with in ADCode on your computer. Your computer must have Phone link turned on.");
    page.append(hero, title, lead, providers, details, error, fine);
    if (!firebaseConfigured()) { error.textContent = "Sign-in isn't set up on this build."; busy(true); }
    return page;
  });
}

/* ── Computers ───────────────────────────────────────────────────────────── */

let installPrompt: (Event & { prompt(): Promise<void> }) | null = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event as Event & { prompt(): Promise<void> };
  document.body.dataset["installable"] = "true";
});
const standalone = (): boolean => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent);

function installButton(): HTMLElement | null {
  if (standalone()) return null;
  if (installPrompt === null && !isIos()) return null;
  return iconButton("download", "Install the app", "install-btn", () => {
    if (installPrompt !== null) {
      void installPrompt.prompt().then(() => { installPrompt = null; delete document.body.dataset["installable"]; });
      return;
    }
    toast("Tap Share, then Add to Home Screen.");
  });
}

function showComputers(): void {
  const rebuild = state.view === "computers";
  const build = (): HTMLElement => {
    const page = h("section", "computers");
    const bar = h("header", "bar");
    const titles = h("div", "bar-titles");
    titles.append(h("h1", "", "Your computers"), linkPill());
    const actions = h("div", "bar-actions");
    const install = installButton();
    if (install !== null) actions.append(install);
    actions.append(iconButton("out", "Sign out", "", () => void signOutHere()));
    bar.append(titles, actions);
    const list = h("div", "cards");
    if (state.hosts.length === 0) {
      const empty = h("div", "empty");
      const buck = mascot(state.link === "open" ? "sleeping" : "connecting", 96);
      empty.append(buck.element, h("h2", "", state.link === "open" ? "No computer is online" : "Looking for your computers…"));
      if (state.link === "open") {
        const steps = h("ol", "steps");
        for (const text of ["Open ADCode on your computer and sign in with this account.", "Run Phone Link: Chat From Your Phone, and turn it on.", "It appears here by itself - keep this page open."]) steps.append(h("li", "", text));
        empty.append(steps);
      }
      list.append(empty);
    }
    state.hosts.forEach((host, index) => {
      const card = tap("", "card computer", () => chooseHost(host.id));
      card.style.setProperty("--i", String(index));
      const glyph = h("span", "card-icon");
      glyph.append(icon("computer"));
      const copy = h("span", "card-copy");
      copy.append(h("strong", "", host.name), h("small", "", `${host.platform === "darwin" ? "Mac" : host.platform === "win32" ? "Windows" : host.platform === "linux" ? "Linux" : "Computer"} · online ${ago(host.since)}`));
      const dot = h("span", "online-dot");
      dot.setAttribute("aria-label", "Online");
      card.append(glyph, copy, dot);
      list.append(card);
    });
    page.append(bar, list);
    return page;
  };
  if (rebuild && screen !== null) {
    for (const undo of teardown) undo();
    teardown = [];
    const next = build();
    next.classList.add("screen");
    screen.replaceWith(next);
    screen = next;
    return;
  }
  show("computers", build);
}

/* ── Chats ───────────────────────────────────────────────────────────────── */

function deviceLine(): string {
  const device = state.device;
  if (device === null) return "Connecting…";
  const folder = state.folders?.current ?? null;
  return [folder?.name ?? device.project ?? "No project open", folder?.branch ?? null, device.model].filter(Boolean).join(" · ");
}

/** The tab body and the tab buttons of the computer's home, while it is up. */
let tabBody: HTMLElement | null = null;
let homeScroll: HTMLElement | null = null;
let tabButtons: Partial<Record<HomeTab, HTMLButtonElement>> = {};
let tabTeardown: (() => void)[] = [];

function showChats(tab: HomeTab = state.tab): void {
  state.tab = tab;
  show("chats", () => {
    const page = h("section", "home");
    const bar = h("header", "bar bar-float");
    const back = iconButton("back", "Your computers", "", () => { state.hostId = null; remember.set("host", null); showComputers(); });
    const titles = h("div", "bar-titles");
    const host = state.hosts.find((one) => one.id === state.hostId);
    headerTitle = h("h1", "", state.device?.name ?? host?.name ?? "Computer");
    headerSub = h("p", "bar-sub", deviceLine());
    titles.append(headerTitle, headerSub);
    headerBuck = mascot("idle", 36);
    bar.append(back, titles, signalPill(false));
    const alerts = alertsButton();
    if (alerts !== null) bar.append(alerts);
    bar.append(headerBuck.element);
    teardown.push(() => { headerBuck = null; headerTitle = null; headerSub = null; });

    homeScroll = h("div", "home-scroll");
    tabBody = h("div", "tab-body");
    homeScroll.append(tabBody);
    page.append(homeScroll, bar, offlineNotice(), tabBar());
    teardown.push(() => {
      for (const undo of tabTeardown) undo();
      tabTeardown = [];
      tabBody = null; homeScroll = null; tabButtons = {};
    });
    return page;
  });
  renderTab();
  paintOffline(!state.hosts.some((one) => one.id === state.hostId));
}

/** The glass bar at the foot: Chats, a new chat, the computer. */
function tabBar(): HTMLElement {
  const nav = h("nav", "tabbar");
  nav.setAttribute("aria-label", "Sections");
  const list = h("div", "tabbar-tabs");
  list.setAttribute("role", "tablist");
  const button = (tab: HomeTab, name: keyof typeof ICONS, label: string): HTMLButtonElement => {
    const node = tap("", "tab", () => { if (state.tab !== tab) { buzz(6); switchTab(tab); } else homeScroll?.scrollTo({ top: 0, behavior: "smooth" }); });
    node.setAttribute("role", "tab");
    node.append(icon(name), h("span", "", label));
    tabButtons[tab] = node;
    return node;
  };
  const fresh = tap("", "tab-new", () => { buzz(10); openChat(null); });
  fresh.setAttribute("aria-label", "New chat");
  fresh.append(icon("plus"));
  nav.append(button("chats", "chat", "Chats"), fresh, button("computer", "computer", "Computer"));
  paintTabs();
  return nav;
}

function paintTabs(): void {
  for (const [tab, node] of Object.entries(tabButtons) as [HomeTab, HTMLButtonElement][]) node.setAttribute("aria-selected", String(tab === state.tab));
  const waiting = state.questions.size + state.unseen.size;
  const chats = tabButtons.chats;
  if (chats !== undefined) {
    chats.querySelector(".tab-badge")?.remove();
    if (waiting > 0 && state.tab !== "chats") chats.append(h("span", "tab-badge", String(Math.min(waiting, 9))));
  }
}

function switchTab(tab: HomeTab): void {
  state.tab = tab;
  remember.set("tab", tab);
  renderTab();
}

/** Builds the current tab into the home screen; whatever the old tab kept running stops. */
function renderTab(): void {
  if (tabBody === null) return;
  for (const undo of tabTeardown) undo();
  tabTeardown = [];
  document.body.dataset["tab"] = state.tab;
  const body = state.tab === "computer" ? computerTab() : chatsTab();
  body.classList.add("tab-pane");
  tabBody.replaceChildren(body);
  homeScroll?.scrollTo({ top: 0 });
  paintTabs();
  if (state.tab === "chats") { paintChats(); paintModels(); }
  paintPower();
}

function chatsTab(): HTMLElement {
  const pane = h("div", "pane-chats");
  powerSlot = h("div", "power-slot");
  powerSlot.dataset["mode"] = "compact";
  modelSlot = h("div", "model-slot");
  // Search appears once there are enough chats to need it; what was typed survives a repaint.
  searchSlot = h("label", "search-slot");
  searchSlot.hidden = true;
  const search = h("input", "search-field");
  search.type = "search";
  search.placeholder = "Search chats";
  search.enterKeyHint = "search";
  search.value = state.query;
  search.setAttribute("aria-label", "Search chats");
  search.addEventListener("input", () => { state.query = search.value; paintChats(); });
  searchSlot.append(icon("search"), search);
  chatList = h("div", "chat-list");
  tabTeardown.push(() => { chatList = null; searchSlot = null; powerSlot = null; modelSlot = null; });
  pane.append(powerSlot, modelSlot, searchSlot, chatList);
  return pane;
}

function paintChats(): void {
  paintTabs();
  if (headerTitle !== null) headerTitle.textContent = state.device?.name ?? headerTitle.textContent;
  if (headerSub !== null) headerSub.textContent = deviceLine();
  if (chatList === null) return;
  chatList.replaceChildren();
  if (state.device === null) {
    for (let i = 0; i < 4; i++) chatList.append(h("div", "skeleton"));
    return;
  }
  if (searchSlot !== null) searchSlot.hidden = state.chats.length < 6 && state.query === "";
  if (state.chats.length === 0) {
    const empty = h("div", "empty small");
    empty.append(h("h2", "", "No chats yet"), h("p", "", everywhere() ? "Start one with + below. It runs on your computer, in the folder you pick." : "Start one - it runs on your computer, in the project it has open."));
    chatList.append(empty);
    return;
  }
  const working = state.chats.some((chat) => chat.running);
  const asking = new Set([...state.questions.values()].map((question) => question.sessionId));
  headerBuck?.setMood(asking.size > 0 ? "listening" : working ? "working" : "idle");
  const shown = filterPhoneChats(state.chats, state.query);
  if (shown.length === 0) {
    const empty = h("div", "empty small");
    empty.append(h("h2", "", "No chat matches"), h("p", "", `Nothing is called “${state.query.trim()}”.`));
    chatList.append(empty);
    return;
  }
  // The chats that need the person come first: a question, then a reply not yet read.
  const rank = (chat: PhoneChatSummary): number => (asking.has(chat.id) ? 0 : state.unseen.has(chat.id) ? 1 : 2);
  const order = (chats: readonly PhoneChatSummary[]): PhoneChatSummary[] =>
    chats.map((chat, index) => ({ chat, index })).sort((a, b) => rank(a.chat) - rank(b.chat) || a.index - b.index).map(({ chat }) => chat);
  if (everywhere()) {
    paintChatGroups(shown, order, asking);
    return;
  }
  order(shown).forEach((chat, index) => chatList!.append(chatRow(chat, index, asking)));
}

/**
 * Every folder's chats, a group each: the folder open on the computer first, then the one used
 * most recently. A group folds shut on a tap of its name and remembers it; its + starts a chat
 * in that folder without moving the computer.
 */
function paintChatGroups(shown: readonly PhoneChatSummary[], order: (chats: readonly PhoneChatSummary[]) => PhoneChatSummary[], asking: ReadonlySet<string>): void {
  if (chatList === null) return;
  const searching = state.query.trim() !== "";
  let index = 0;
  for (const group of phoneChatGroups(shown, state.device?.folder ?? null)) {
    const section = h("section", "chat-group");
    const folded = !searching && state.folded.has(group.key);
    section.dataset["folded"] = String(folded);
    const head = h("div", "chat-group-head");
    const toggle = tap("", "chat-group-toggle", () => {
      buzz(6);
      if (state.folded.has(group.key)) state.folded.delete(group.key); else state.folded.add(group.key);
      remember.set("folded", [...state.folded].join("\n") || null);
      paintChats();
    });
    toggle.setAttribute("aria-expanded", String(!folded));
    const waiting = group.chats.filter((chat) => chat.running || asking.has(chat.id) || state.unseen.has(chat.id)).length;
    const name = h("span", "chat-group-name", group.name);
    toggle.append(icon("chevron"), icon("folder"), name);
    if (group.current) toggle.append(h("span", "chat-group-here", "Open"));
    toggle.append(h("span", "chat-group-count", waiting > 0 && folded ? `${waiting} active` : String(group.chats.length)));
    toggle.setAttribute("aria-label", `${group.name}${group.current ? ", open on your computer" : ""}, ${group.chats.length} chat${group.chats.length === 1 ? "" : "s"}`);
    head.append(toggle);
    if (group.folder !== null) {
      const folder = group.folder;
      const add = iconButton("plus", `New chat in ${group.name}`, "chat-group-add", () => { buzz(10); openChat(null, "New chat", folder); });
      head.append(add);
    }
    section.append(head);
    if (!folded) {
      const rows = h("div", "chat-group-rows");
      for (const chat of order(group.chats)) rows.append(chatRow(chat, index++, asking));
      section.append(rows);
    }
    chatList.append(section);
  }
}

function chatRow(chat: PhoneChatSummary, index: number, asking: ReadonlySet<string>): HTMLElement {
  {
    const row = tap("", "chat-row", () => openChat(chat.id, chat.title));
    row.style.setProperty("--i", String(Math.min(index, 12)));
    const glyph = h("span", "chat-glyph");
    glyph.append(icon(asking.has(chat.id) ? "ask" : "chat"));
    const copy = h("span", "chat-copy");
    const status = asking.has(chat.id)
      ? "Asking you something"
      : chat.running ? state.doing.get(chat.id) ?? "Working now"
      : state.unseen.has(chat.id) ? `New reply · ${ago(chat.updatedAt)}` : ago(chat.updatedAt);
    const line = h("small", "", status);
    copy.append(h("strong", "", chat.title || "Untitled chat"), line);
    row.append(glyph, copy);
    if (asking.has(chat.id)) { row.dataset["attention"] = "ask"; const dot = h("span", "row-dot row-dot-ask"); dot.setAttribute("aria-label", "Needs your answer"); row.append(dot); }
    else if (chat.running) { const spin = h("span", "spinner"); spin.setAttribute("aria-label", "Working"); row.append(spin); }
    else if (state.unseen.has(chat.id)) { row.dataset["attention"] = "new"; const dot = h("span", "row-dot"); dot.setAttribute("aria-label", "New reply"); row.append(dot); }
    return row;
  }
}

/* ── Sleep when done ─────────────────────────────────────────────────────── */

const POWER_WORDS: Record<PowerActionName, string> = { nothing: "Off", sleep: "Sleep", hibernate: "Hibernate", shutdown: "Shut down", lock: "Lock" };
let countdownTimer: number | null = null;

function paintPower(): void {
  if (countdownTimer !== null) { window.clearInterval(countdownTimer); countdownTimer = null; }
  if (powerSlot === null) return;
  powerSlot.replaceChildren();
  const power = state.power;
  if (power === null || !power.supported) return;
  if (power.countdown !== null) {
    const banner = h("div", "countdown");
    const words = h("span", "");
    const tick = (): void => {
      const left = Math.max(0, Math.ceil((power.countdown!.deadline - Date.now()) / 1000));
      const verb = power.countdown!.action === "shutdown" ? "Shutting down" : power.countdown!.action === "sleep" ? "Sleeping" : power.countdown!.action === "lock" ? "Locking" : "Hibernating";
      words.textContent = `${verb} in ${left} s`;
    };
    tick();
    countdownTimer = window.setInterval(tick, 500);
    banner.append(icon("moon"), words, tap("Cancel", "btn btn-small", () => send({ t: "power-cancel" })));
    powerSlot.append(banner);
    return;
  }
  // The chats tab shows only a countdown; the choice itself lives on the Computer tab.
  if (powerSlot.dataset["mode"] === "compact") return;
  const card = h("div", "power-card");
  const head = h("div", "power-head");
  head.append(icon("moon"), h("span", "", "When everything's done"));
  const segments = h("div", "segments");
  segments.setAttribute("role", "radiogroup");
  segments.setAttribute("aria-label", "When everything's done");
  const choices = power.actions.filter((action) => action !== "hibernate");
  choices.forEach((action) => {
    const option = tap(POWER_WORDS[action], "segment", () => {
      if (action === power.action) return;
      buzz(10);
      send({ t: "power", action, repeat: power.repeat });
      state.power = { ...power, action };
      paintPower();
    });
    option.setAttribute("role", "radio");
    option.setAttribute("aria-checked", String(action === power.action));
    segments.append(option);
  });
  segments.style.setProperty("--count", String(choices.length));
  segments.style.setProperty("--at", String(Math.max(0, (choices as readonly PowerActionName[]).indexOf(power.action))));
  card.append(head, segments);
  if (power.action !== "nothing") {
    const every = h("label", "every");
    const box = h("input");
    box.type = "checkbox";
    box.checked = power.repeat === "always";
    box.addEventListener("change", () => send({ t: "power", action: power.action, repeat: box.checked ? "always" : "once" }));
    every.append(box, document.createTextNode(" Every time, not just next time"));
    card.append(every);
  }
  powerSlot.append(card);
}

/* ── The Computer tab ────────────────────────────────────────────────────── */

let statusPaint: (() => void) | null = null;
let screenPaint: (() => void) | null = null;
let termLog: HTMLElement | null = null;

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const block = h("section", "cc-section");
  block.append(h("h2", "cc-title", title), ...children);
  return block;
}

function computerTab(): HTMLElement {
  const pane = h("div", "pane-computer");
  const device = state.device;
  pane.append(section("Connection", connectionCard()));
  if (device === null) { pane.append(h("div", "skeleton cc-skeleton")); return pane; }
  if (device.remote !== true) {
    pane.append(section("This computer", lockedCard("Update ADCode on your computer", "This computer runs an older ADCode. Update it to see how it's doing, what each chat changed, its screen and a terminal - all from here.", [])));
  } else {
    pane.append(section("This computer", statusCard()));
  }
  powerSlot = h("div", "power-slot power-slot-full");
  powerSlot.dataset["mode"] = "full";
  tabTeardown.push(() => { powerSlot = null; });
  pane.append(section("When everything's done", powerSlot));
  if (device.remote === true) {
    if (device.control === true) pane.append(section("Screen", screenCard()), section("Terminal", terminalCard()));
    else pane.append(section("Screen and terminal", lockedCard("Locked until you allow it", "Seeing the screen and running commands need your say-so on the computer itself, so nobody can turn them on from a phone.", [
      "On your computer, open Phone Link: Chat From Your Phone.",
      "Turn on Full control from my phone.",
      "This tab unlocks by itself.",
    ])));
  }
  return pane;
}

function lockedCard(title: string, text: string, steps: readonly string[]): HTMLElement {
  const card = h("div", "glass-card locked");
  const head = h("div", "locked-head");
  const badge = h("span", "locked-icon");
  badge.append(icon("lock"));
  head.append(badge, h("strong", "", title));
  card.append(head, h("p", "", text));
  if (steps.length > 0) {
    const list = h("ol", "locked-steps");
    for (const step of steps) list.append(h("li", "", step));
    card.append(list);
  }
  return card;
}

/** Bars, the round trip, how much it wobbles, and a line of the recent ones. */
function connectionCard(): HTMLElement {
  const card = tap("", "glass-card conn", () => openConnectionSheet());
  card.setAttribute("aria-label", "Connection details");
  const top = h("div", "conn-top");
  const meter = h("span", "signal signal-big");
  const bars = h("span", "signal-bars");
  for (let index = 0; index < 4; index += 1) bars.append(h("i"));
  meter.append(bars);
  const words = h("div", "conn-words");
  const label = h("strong", "conn-label");
  const detail = h("small", "conn-detail");
  words.append(label, detail);
  const ms = h("span", "conn-ms");
  top.append(meter, words, ms);
  const spark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  spark.setAttribute("class", "conn-spark");
  spark.setAttribute("viewBox", "0 0 100 28");
  spark.setAttribute("preserveAspectRatio", "none");
  spark.setAttribute("aria-hidden", "true");
  const route = h("div", "conn-route");
  const host = state.hosts.find((one) => one.id === state.hostId);
  for (const [index, stop] of ["This phone", "ADCode relay", state.device?.name ?? host?.name ?? "Computer"].entries()) {
    if (index > 0) route.append(h("span", "conn-hop"));
    route.append(h("span", "conn-stop", stop));
  }
  card.append(top, spark, route);
  const paint = (signal: ReturnType<typeof currentSignal>): void => {
    paintSignalNode(meter, signal);
    label.textContent = signal.label === "Measuring" && signal.note !== "" ? signal.note : signal.label;
    ms.textContent = signal.rtt === null ? "" : `${signal.rtt} ms`;
    detail.textContent = signal.rtt === null
      ? (signal.note || "Measuring the round trip…")
      : `Round trip to ${signal.path === "computer" ? "your computer" : "the relay"}${signal.jitter === null ? "" : ` · wobbles ${signal.jitter} ms`}`;
    const samples = signal.path === "computer" ? link.hostSamples : link.relaySamples;
    const top = Math.max(300, ...samples);
    const points = samples.map((value, index) => `${samples.length === 1 ? 50 : (index / (samples.length - 1)) * 100},${26 - (value / top) * 24}`).join(" ");
    spark.innerHTML = samples.length < 2 ? "" : `<polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    card.dataset["tone"] = meter.dataset["tone"] ?? "none";
  };
  paintConnectionCard = paint;
  tabTeardown.push(() => { if (paintConnectionCard === paint) paintConnectionCard = null; });
  paint(currentSignal());
  return card;
}

function openConnectionSheet(): void {
  const signal = currentSignal();
  openSheet("Connection", "", () => {
    const rows: HTMLElement[] = [];
    const big = h("div", "sheet-signal");
    const meter = h("span", "signal signal-big");
    const bars = h("span", "signal-bars");
    for (let index = 0; index < 4; index += 1) bars.append(h("i"));
    meter.append(bars);
    paintSignalNode(meter, signal);
    const copy = h("div", "");
    copy.append(h("strong", "", signal.rtt === null ? signal.label : `${signal.label} · ${signal.rtt} ms`), h("small", "", signal.note || (signal.path === "computer" ? "From this phone to your computer and back, through ADCode's relay." : "")));
    big.append(meter, copy);
    rows.push(big);
    const explain = h("ul", "sheet-facts");
    for (const line of [
      "Under 150 ms feels instant. Up to 300 ms is fine for chatting. Over 600 ms, replies still arrive, just later.",
      "Far away is not the problem it was: replies come in bundles, and a dropped connection is noticed within seconds and reopened by itself.",
      "Weak? Move to Wi-Fi or better signal. Nothing is lost while it reconnects.",
    ]) explain.append(h("li", "", line));
    rows.push(explain);
    return rows;
  });
}

/* How the computer is doing: asked every 5 s while this tab is on screen, never in the background. */
const STATUS_MS = 5_000;

function statusCard(): HTMLElement {
  const card = h("div", "glass-card status");
  const tiles = h("div", "tiles");
  const tile = (name: string): { box: HTMLElement; value: HTMLElement; meter: HTMLElement; note: HTMLElement } => {
    const box = h("div", "tile");
    const value = h("strong", "tile-value", "—");
    const meter = h("span", "tile-meter");
    meter.append(h("i"));
    const note = h("small", "tile-note");
    box.append(h("span", "tile-name", name), value, meter, note);
    tiles.append(box);
    return { box, value, meter, note };
  };
  const cpu = tile("Processor");
  const memory = tile("Memory");
  const chats = tile("Chats working");
  const up = tile("Up for");
  const facts = h("dl", "facts");
  const fact = (name: string): HTMLElement => { const value = h("dd", "", "—"); facts.append(h("dt", "", name), value); return value; };
  const project = fact("Project");
  const model = fact("Model");
  const app = fact("ADCode open");
  card.append(tiles, facts);
  const fill = (meter: HTMLElement, percent: number | null): void => {
    const bar = meter.firstElementChild as HTMLElement;
    bar.style.transform = `scaleX(${percent === null ? 0 : Math.max(0.02, Math.min(1, percent / 100))})`;
    meter.dataset["level"] = percent === null ? "none" : percent >= 90 ? "high" : percent >= 70 ? "mid" : "low";
  };
  const paint = (): void => {
    const status = state.status;
    card.dataset["loading"] = String(status === null);
    if (status === null) return;
    cpu.value.textContent = status.cpu === null ? "…" : `${Math.round(status.cpu)}%`;
    cpu.note.textContent = `${status.cores} cores`;
    fill(cpu.meter, status.cpu);
    const usedPercent = status.memoryTotal > 0 ? (status.memoryUsed / status.memoryTotal) * 100 : null;
    memory.value.textContent = usedPercent === null ? "—" : `${Math.round(usedPercent)}%`;
    memory.note.textContent = `${gigabytes(status.memoryUsed)} of ${gigabytes(status.memoryTotal)}`;
    fill(memory.meter, usedPercent);
    chats.value.textContent = String(status.running);
    chats.note.textContent = status.running === 0 ? "All quiet" : status.running === 1 ? "One at work" : "Working in parallel";
    chats.meter.hidden = true;
    up.value.textContent = duration(status.uptime);
    up.note.textContent = status.platform === "darwin" ? "Mac" : status.platform === "win32" ? "Windows" : status.platform === "linux" ? "Linux" : status.platform;
    up.meter.hidden = true;
    project.textContent = status.project ?? "No project open";
    model.textContent = status.model ?? currentModelName() ?? "—";
    app.textContent = duration(status.appUptime);
  };
  statusPaint = paint;
  paint();
  const ask = (): void => { if (visible()) send({ t: "status" }); };
  ask();
  const timer = window.setInterval(ask, STATUS_MS);
  tabTeardown.push(() => { window.clearInterval(timer); if (statusPaint === paint) statusPaint = null; });
  return card;
}

function paintStatus(): void { statusPaint?.(); }

const gigabytes = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(bytes >= 10 * 1024 ** 3 ? 0 : 1)} GB`;

function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} days`;
}

/*
 * The screen, pulled one picture at a time: the next is asked only once the last has arrived,
 * and never sooner than 1.5 s after it, so a fast link cannot flood the relay.
 */
const LIVE_GAP_MS = 1_500;
const SCREEN_WAIT_MS = 15_000;
const screenPull = { waiting: false, live: false, timer: null as number | null, watchdog: null as number | null };

function askScreen(): void {
  if (screenPull.waiting || !visible()) return;
  if (!send({ t: "screen" })) { toast("Your computer isn't reachable right now.", "warn"); return; }
  screenPull.waiting = true;
  screenPaint?.();
  if (screenPull.watchdog !== null) window.clearTimeout(screenPull.watchdog);
  // A picture lost on the way must not stop Live for good.
  screenPull.watchdog = window.setTimeout(() => { screenPull.watchdog = null; screenPull.waiting = false; screenPaint?.(); if (screenPull.live) askScreen(); }, SCREEN_WAIT_MS);
}

function onScreen(shot: ScreenShot): void {
  state.screen = shot;
  screenPull.waiting = false;
  if (screenPull.watchdog !== null) { window.clearTimeout(screenPull.watchdog); screenPull.watchdog = null; }
  if (shot.image === null) screenPull.live = false;
  screenPaint?.();
  const viewer = document.querySelector<HTMLImageElement>(".viewer img");
  if (viewer !== null && shot.image !== null) viewer.src = shot.image;
  if (screenPull.live) {
    if (screenPull.timer !== null) window.clearTimeout(screenPull.timer);
    screenPull.timer = window.setTimeout(() => { screenPull.timer = null; if (screenPull.live) askScreen(); }, LIVE_GAP_MS);
  }
}

function stopLive(): void {
  screenPull.live = false;
  if (screenPull.timer !== null) window.clearTimeout(screenPull.timer);
  screenPull.timer = null;
}

function screenCard(): HTMLElement {
  const card = h("div", "glass-card screen-card");
  const frame = tap("", "screen-frame", () => { if (state.screen?.image) openViewer(); else askScreen(); });
  frame.setAttribute("aria-label", "Open the screen picture");
  const picture = h("img");
  picture.alt = "Your computer's screen";
  picture.decoding = "async";
  const empty = h("span", "screen-empty");
  frame.append(picture, empty);
  const controls = h("div", "screen-controls");
  const when = h("small", "screen-when");
  const refresh = tap("", "chip-btn", () => { buzz(8); askScreen(); });
  refresh.append(icon("refresh"), h("span", "", "Refresh"));
  const live = tap("", "switch", () => {
    screenPull.live = !screenPull.live;
    buzz(8);
    if (screenPull.live) askScreen(); else stopLive();
    paint();
  });
  live.setAttribute("role", "switch");
  live.append(h("span", "switch-track"), h("span", "switch-label", "Live"));
  controls.append(when, refresh, live);
  card.append(frame, controls, h("p", "cc-note", "Only a picture: it can't be clicked from here. Your computer notes each look in its log."));
  let clock: number | null = null;
  const paint = (): void => {
    const shot = state.screen;
    frame.dataset["state"] = screenPull.waiting && shot?.image == null ? "loading" : shot?.image ? "shown" : "empty";
    if (shot?.image) {
      if (picture.getAttribute("src") !== shot.image) picture.src = shot.image;
      frame.style.aspectRatio = `${shot.width} / ${shot.height}`;
    }
    empty.textContent = shot?.image == null && shot?.message ? shot.message : screenPull.waiting ? "Asking your computer…" : "Tap to see the screen";
    when.textContent = shot === null ? "" : screenPull.live ? "Live" : `Taken ${ago(shot.at)}`;
    live.setAttribute("aria-checked", String(screenPull.live));
    refresh.disabled = screenPull.waiting;
    card.dataset["live"] = String(screenPull.live);
  };
  screenPaint = paint;
  paint();
  if (state.screen === null) askScreen();
  clock = window.setInterval(paint, 15_000);
  tabTeardown.push(() => { stopLive(); if (clock !== null) window.clearInterval(clock); if (screenPaint === paint) screenPaint = null; });
  return card;
}

/** The screen picture, full size: pinch to zoom, as with any picture on the phone. */
function openViewer(): void {
  const shot = state.screen;
  if (shot?.image == null) return;
  document.querySelector(".viewer")?.remove();
  const viewer = h("div", "viewer");
  viewer.setAttribute("role", "dialog");
  viewer.setAttribute("aria-label", "Your computer's screen");
  const scroller = h("div", "viewer-scroll");
  const picture = h("img");
  picture.src = shot.image;
  picture.alt = "Your computer's screen";
  scroller.append(picture);
  let zoomed = false;
  picture.addEventListener("dblclick", () => { zoomed = !zoomed; viewer.dataset["zoom"] = String(zoomed); });
  const close = (): void => { viewer.dataset["leave"] = "true"; document.removeEventListener("keydown", onKey); window.setTimeout(() => viewer.remove(), 200); };
  const onKey = (event: KeyboardEvent): void => { if (event.key === "Escape") close(); };
  const shut = iconButton("close", "Close", "viewer-close", close);
  const zoom = tap("2×", "chip-btn viewer-zoom", () => { zoomed = !zoomed; viewer.dataset["zoom"] = String(zoomed); zoom.textContent = zoomed ? "1×" : "2×"; });
  viewer.append(scroller, shut, zoom);
  document.addEventListener("keydown", onKey);
  document.body.append(viewer);
  shut.focus();
}

/* ── Terminal ─────────────────────────────────────────────────────────────── */

const MAX_RUNS_KEPT = 20;
const MAX_RUN_CHARS = 120_000;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*(\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;
const cleanOutput = (chunk: string): string => chunk.replace(ANSI, "").replace(/\r\n/g, "\n").replace(/\r(?!\n)/g, "\n");

function terminalCard(): HTMLElement {
  const card = h("div", "glass-card term");
  termLog = h("div", "term-log");
  termLog.setAttribute("role", "log");
  termLog.setAttribute("aria-live", "polite");
  if (state.runs.length === 0) termLog.append(h("p", "term-empty", "Commands run on your computer, in the project it has open. Output shows here as it comes."));
  for (const run of state.runs) termLog.append(runNode(run));
  const form = h("form", "term-form");
  const prompt = h("span", "term-prompt", "$");
  const input = h("input", "term-input");
  input.placeholder = "Type a command";
  input.autocapitalize = "off";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.enterKeyHint = "go";
  input.setAttribute("autocorrect", "off");
  input.setAttribute("aria-label", "Command to run on your computer");
  const go = h("button", "term-go");
  go.type = "submit";
  go.setAttribute("aria-label", "Run");
  go.append(icon("send"));
  form.append(prompt, input, go);
  const chips = h("div", "term-chips");
  for (const command of ["git status", "git diff --stat", "git log --oneline -5", "npm test"]) {
    chips.append(tap(command, "term-chip", () => { input.value = command; input.focus(); }));
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const command = input.value.trim();
    if (command === "") { input.focus(); return; }
    const id = Math.random().toString(36).slice(2, 12);
    // The same rules the computer applies, so nothing it would drop is sent.
    if (parsePhoneRequest(JSON.stringify({ t: "run", id, command })) === null) { toast("That command is too long or has characters a terminal can't take.", "warn"); return; }
    if (!send({ t: "run", id, command })) { toast("Your computer isn't reachable right now.", "warn"); return; }
    const run: RunView = { id, command, output: "", code: null, note: "", running: true, startedAt: Date.now() };
    state.runs.push(run);
    if (state.runs.length > MAX_RUNS_KEPT) state.runs.shift();
    termLog?.querySelector(".term-empty")?.remove();
    termLog?.append(runNode(run));
    while (termLog !== null && termLog.querySelectorAll(".term-run").length > MAX_RUNS_KEPT) termLog.querySelector(".term-run")?.remove();
    termLog?.scrollTo({ top: termLog.scrollHeight });
    input.value = "";
    buzz(10);
  });
  card.append(termLog, form, chips, h("p", "cc-note", `Runs in ${state.device?.project ?? "your home folder"} on ${state.device?.name ?? "your computer"}, which shows a notice each time. Stop ends it and everything it started.`));
  tabTeardown.push(() => { termLog = null; });
  window.setTimeout(() => termLog?.scrollTo({ top: termLog.scrollHeight }), 0);
  return card;
}

function runNode(run: RunView): HTMLElement {
  const node = h("div", "term-run");
  node.dataset["id"] = run.id;
  const head = h("div", "term-head");
  head.append(h("code", "term-cmd", run.command));
  const chip = h("span", "term-state");
  const stop = tap("Stop", "term-stop", () => { send({ t: "run-stop", id: run.id }); buzz(12); stop.disabled = true; });
  head.append(chip, stop);
  // The computer echoes the command as its first line; the head already shows it.
  const out = h("pre", "term-out", run.output.replace(/^\$ [^\n]*\n/, ""));
  node.append(head, out);
  paintRunHead(node, run);
  return node;
}

function paintRunHead(node: HTMLElement, run: RunView): void {
  const chip = node.querySelector<HTMLElement>(".term-state")!;
  const stop = node.querySelector<HTMLButtonElement>(".term-stop")!;
  node.dataset["state"] = run.running ? "running" : run.code === 0 ? "ok" : "failed";
  chip.textContent = run.running ? "Running" : run.code === null ? "Stopped" : run.code === 0 ? "Done" : `Exit ${run.code}`;
  stop.hidden = !run.running;
  const note = node.querySelector(".term-note");
  if (run.note !== "" && note === null) node.append(h("p", "term-note", run.note));
}

function onRunOut(id: string, chunk: string): void {
  const run = state.runs.find((one) => one.id === id);
  if (run === undefined) return;
  let text = cleanOutput(chunk);
  if (run.output === "") text = text.replace(/^\$ [^\n]*\n/, "");
  run.output += text;
  const node = termLog?.querySelector<HTMLElement>(`.term-run[data-id="${id}"] .term-out`);
  if (node === null || node === undefined) { if (run.output.length > MAX_RUN_CHARS) run.output = run.output.slice(-MAX_RUN_CHARS); return; }
  const pinned = termLog!.scrollHeight - termLog!.scrollTop - termLog!.clientHeight < 40;
  if (run.output.length > MAX_RUN_CHARS) { run.output = run.output.slice(-MAX_RUN_CHARS); node.textContent = run.output; }
  else node.append(document.createTextNode(text));
  if (pinned) termLog!.scrollTop = termLog!.scrollHeight;
}

function onRunEnd(id: string, code: number | null, note: string): void {
  const run = state.runs.find((one) => one.id === id);
  if (run === undefined) return;
  run.running = false;
  run.code = code;
  run.note = note;
  const node = termLog?.querySelector<HTMLElement>(`.term-run[data-id="${id}"]`);
  if (node !== null && node !== undefined) paintRunHead(node, run);
  buzz(code === 0 ? 14 : [20, 40, 20]);
}

function endRuns(note: string): void {
  for (const run of state.runs) if (run.running) { run.running = false; run.note = note; }
}

/* ── What a chat changed ─────────────────────────────────────────────────── */

let changesFor: { sessionId: string; body: HTMLElement } | null = null;

function openChanges(sessionId: string): void {
  openSheet("Files changed", "What this chat changed on your computer. Undone turns are left out.", (close) => {
    const body = h("div", "changes");
    body.append(h("div", "skeleton"), h("div", "skeleton"));
    changesFor = { sessionId, body };
    const done = h("div", "sheet-buttons sheet-buttons-one");
    done.append(tap("Done", "btn", () => { changesFor = null; close(); }));
    return [body, done];
  });
  if (!send({ t: "changes", sessionId })) { changesFor = null; toast("Your computer isn't reachable right now.", "warn"); }
}

function paintChanges(sessionId: string, files: readonly PhoneChangedFile[]): void {
  if (changesFor === null || changesFor.sessionId !== sessionId || !changesFor.body.isConnected) return;
  const body = changesFor.body;
  body.replaceChildren();
  if (files.length === 0) { body.append(h("p", "sheet-note", "Nothing changed yet in this chat.")); return; }
  const added = files.reduce((sum, file) => sum + file.added, 0);
  const removed = files.reduce((sum, file) => sum + file.removed, 0);
  const total = h("p", "changes-total");
  total.append(document.createTextNode(`${files.length} ${files.length === 1 ? "file" : "files"} · `), h("span", "plus", `+${added}`), document.createTextNode(" "), h("span", "minus", `−${removed}`));
  body.append(total);
  files.forEach((file, index) => {
    const item = h("details", "change");
    item.style.setProperty("--i", String(Math.min(index, 14)));
    const summary = h("summary", "change-head");
    const cut = file.path.replace(/\\/g, "/");
    const slash = cut.lastIndexOf("/");
    const name = h("span", "change-name");
    name.append(h("strong", "", slash < 0 ? cut : cut.slice(slash + 1)));
    if (slash > 0) name.append(h("small", "", cut.slice(0, slash)));
    const counts = h("span", "change-counts");
    if (file.created) counts.append(h("span", "change-tag", "New"));
    else if (file.deleted) counts.append(h("span", "change-tag change-tag-gone", "Deleted"));
    counts.append(h("span", "plus", `+${file.added}`), h("span", "minus", `−${file.removed}`));
    summary.append(icon("files"), name, counts);
    item.append(summary);
    if (file.preview.length > 0) {
      const diff = h("pre", "diff");
      for (const line of file.preview) diff.append(h("span", line.startsWith("+") ? "diff-add" : "diff-del", `${line}\n`));
      item.append(diff);
    }
    body.append(item);
  });
}

/* ── One chat ────────────────────────────────────────────────────────────── */

function moodFor(timeline: PhoneTimeline | null): AdcodeMascotMood {
  if (timeline === null || !timeline.running) return "idle";
  if (/Thinking/.test(timeline.activity)) return "thinking";
  if (/Writing/.test(timeline.activity)) return "working";
  if (/Waiting/.test(timeline.activity)) return "listening";
  return "searching";
}

function openChat(sessionId: string | null, title = "New chat", folder: string | null = null): void {
  document.querySelector(".sheet-backdrop")?.remove();
  state.sessionId = sessionId;
  // A new chat starts where it was asked for: a folder's +, else the folder open on the computer.
  state.newFolder = sessionId === null ? folder : null;
  state.title = title;
  state.timeline = sessionId === null ? { items: [], running: false, activity: "" } : null;
  if (sessionId !== null && state.unseen.delete(sessionId)) paintBadge();
  questionShown = null;
  rendered = [];
  show("chat", () => {
    const page = h("section", "chat");
    const bar = h("header", "bar bar-float");
    const back = iconButton("back", "All chats", "", () => { state.sessionId = null; state.timeline = null; showChats(); send({ t: "chats" }); });
    const titles = h("div", "bar-titles");
    headerTitle = h("h1", "", title);
    headerSub = h("p", "bar-sub", state.device?.name ?? "");
    titles.append(headerTitle, headerSub);
    headerBuck = mascot("idle", 34);
    menuButton = iconButton("more", "Chat options", "", () => openChatMenu());
    menuButton.setAttribute("aria-haspopup", "dialog");
    bar.append(back, titles, signalPill(true), menuButton, headerBuck.element);

    const scroller = h("div", "timeline-scroll");
    timelineList = h("ol", "timeline");
    timelineList.setAttribute("aria-live", "polite");
    timelineList.setAttribute("aria-relevant", "additions");
    if (sessionId !== null) for (let i = 0; i < 3; i++) timelineList.append(h("li", `skeleton bubble-${i % 2 === 0 ? "assistant" : "user"}`));
    else {
      const hello = h("li", "welcome");
      const buck = mascot("greeting", 88);
      const where = h("small", "welcome-where", newChatWhere());
      welcomeWhere = where;
      teardown.push(() => { welcomeWhere = null; });
      hello.append(buck.element, h("p", "", `What should ${state.device?.name ?? "your computer"} work on?`), where);
      timelineList.append(hello);
    }
    scroller.append(timelineList);
    activityLine = h("div", "activity");
    activityLine.hidden = true;
    modelSlot = h("div", "model-slot model-slot-chat");
    folderSlot = h("div", "folder-slot");
    // Under the message box: where this chat works, and with which model. Both change from here.
    const context = h("div", "context-row");
    context.append(folderSlot, modelSlot);

    const composer = h("form", "composer");
    const input = h("textarea", "composer-input");
    input.rows = 1;
    input.placeholder = "Message your computer";
    input.maxLength = MAX_PHONE_TEXT;
    input.enterKeyHint = "send";
    // scrollHeight leaves out the border; without it the box is 2px short and grows a scrollbar.
    const grow = (): void => {
      input.style.height = "auto";
      const wanted = input.scrollHeight + (input.offsetHeight - input.clientHeight);
      input.style.height = `${Math.min(wanted, 160)}px`;
      input.style.overflowY = wanted > 160 ? "auto" : "hidden";
    };
    input.addEventListener("input", () => { grow(); paintComposer(); });
    // The keyboard is up: the sponsored box steps aside so the conversation keeps its room.
    input.addEventListener("focus", () => { document.body.dataset["typing"] = "true"; });
    input.addEventListener("blur", () => { delete document.body.dataset["typing"]; });
    input.addEventListener("keydown", (event) => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      if (event.key === "Enter" && !event.shiftKey && !coarse) { event.preventDefault(); composer.requestSubmit(); }
    });
    composerButton = h("button", "send");
    composerButton.type = "submit";
    const paintComposer = (): void => {
      if (composerButton === null) return;
      const running = state.timeline?.running === true;
      composerButton.replaceChildren(icon(running && input.value.trim() === "" ? "stop" : "send"));
      composerButton.setAttribute("aria-label", running && input.value.trim() === "" ? "Stop" : "Send");
      composerButton.dataset["mode"] = running && input.value.trim() === "" ? "stop" : "send";
    };
    composer.addEventListener("submit", (event) => {
      event.preventDefault();
      if (composerButton?.dataset["mode"] === "stop") {
        if (state.sessionId !== null) { send({ t: "stop", sessionId: state.sessionId }); buzz(20); }
        return;
      }
      const text = input.value.trim();
      if (text === "") return;
      const nonce = Math.random().toString(36).slice(2, 12);
      // A new chat in a folder picked here: the computer checks it is one of its own folders.
      const folder = state.sessionId === null && everywhere() && state.newFolder !== null ? { folder: state.newFolder } : {};
      if (!send({ t: "send", text, sessionId: state.sessionId, nonce, ...folder })) { toast("Your computer isn't reachable right now.", "warn"); return; }
      state.pending.set(nonce, state.sessionId ?? "new");
      buzz(12);
      if (state.title === "New chat") { state.title = text.length > 48 ? `${text.slice(0, 46)}…` : text; paintChatHeader(); }
      state.timeline = withUserMessage(state.timeline ?? { items: [], running: false, activity: "" }, text);
      input.value = "";
      grow();
      scheduleTimeline();
      headerBuck?.play("wink", 700);
    });
    composer.append(input, composerButton);
    paintComposerRef = paintComposer;
    paintComposer();

    questionSlot = h("div", "question-slot");
    teardown.push(() => {
      timelineList = null; activityLine = null; composerButton = null; headerBuck = null; headerTitle = null; headerSub = null;
      paintComposerRef = null; modelSlot = null; questionSlot = null; menuButton = null; questionShown = null; folderSlot = null;
      delete document.body.dataset["typing"];
    });
    page.append(scroller, bar, offlineNotice(), activityLine, questionSlot, composer, context);
    return page;
  });
  paintModels();
  paintFolder();
  paintChatHeader();
  paintQuestion();
  paintOffline(!state.hosts.some((one) => one.id === state.hostId));
  if (sessionId !== null) send({ t: "open", sessionId });
}

/* ── The assistant's questions ───────────────────────────────────────────── */

function paintQuestion(): void {
  if (questionSlot === null) return;
  const question = state.sessionId === null ? undefined : [...state.questions.values()].find((one) => one.sessionId === state.sessionId);
  if (question === undefined) {
    if (questionShown !== null) { questionSlot.replaceChildren(); questionShown = null; }
    return;
  }
  // A repaint keeps the card - and whatever the person has already picked or typed.
  if (questionShown === question.id) return;
  questionShown = question.id;
  questionSlot.replaceChildren(questionCard(question));
}

/**
 * The card for one `ask_user` call: each question's options to tap, a line for the person's own
 * words, Send and Skip. The first answer from here or the computer settles it; the computer
 * checks every option against the question it asked.
 */
function questionCard(question: PhoneQuestion): HTMLElement {
  const card = h("form", "question-card");
  card.setAttribute("aria-label", "The assistant's question");
  const picked = new Map<string, Set<string>>();
  const typed = new Map<string, HTMLTextAreaElement>();
  const submit = h("button", "btn btn-primary btn-small", "Send answer");
  submit.type = "submit";
  const ready = (): void => {
    submit.disabled = !question.questions.some((item) => (picked.get(item.id)?.size ?? 0) > 0 || (typed.get(item.id)?.value.trim() ?? "") !== "");
  };
  const head = h("div", "question-head");
  head.append(icon("ask"), h("span", "", question.questions.length === 1 ? "The assistant is asking" : `The assistant has ${question.questions.length} questions`));
  card.append(head);
  for (const item of question.questions) {
    const block = h("fieldset", "question-item");
    if (item.header !== undefined && item.header !== "") block.append(h("small", "question-topic", item.header));
    block.append(h("p", "question-text", item.question));
    const choices = h("div", "question-options");
    choices.setAttribute("role", item.multiSelect ? "group" : "radiogroup");
    const chosen = new Set<string>();
    picked.set(item.id, chosen);
    const buttons: HTMLButtonElement[] = [];
    for (const option of item.options) {
      const choice = tap("", "question-option", () => {
        if (item.multiSelect) { if (chosen.has(option.id)) chosen.delete(option.id); else chosen.add(option.id); }
        else {
          const was = chosen.has(option.id);
          chosen.clear();
          if (!was) chosen.add(option.id);
          // One choice means one thing: a pick replaces the typed words.
          const words = typed.get(item.id);
          if (words !== undefined && chosen.size > 0) words.value = "";
        }
        for (const one of buttons) one.setAttribute("aria-checked", String(chosen.has(one.dataset["id"] ?? "")));
        buzz(8);
        ready();
      });
      choice.dataset["id"] = option.id;
      choice.setAttribute("role", item.multiSelect ? "checkbox" : "radio");
      choice.setAttribute("aria-checked", "false");
      choice.replaceChildren(h("strong", "", option.label));
      if (option.description !== undefined && option.description !== "") choice.append(h("small", "", option.description));
      buttons.push(choice);
      choices.append(choice);
    }
    const own = h("textarea", "question-own");
    own.rows = 1;
    own.maxLength = MAX_PHONE_ANSWER;
    own.placeholder = item.options.length === 0 ? "Type your answer" : "Or type your own answer";
    own.setAttribute("aria-label", `Your own answer to: ${item.question}`);
    own.addEventListener("input", () => {
      if (!item.multiSelect && own.value.trim() !== "" && chosen.size > 0) {
        chosen.clear();
        for (const one of buttons) one.setAttribute("aria-checked", "false");
      }
      own.style.height = "auto";
      own.style.height = `${Math.min(own.scrollHeight + 2, 120)}px`;
      ready();
    });
    typed.set(item.id, own);
    if (item.options.length > 0) block.append(choices);
    block.append(own);
    card.append(block);
  }
  const actions = h("div", "question-actions");
  const skip = tap("Skip", "link-btn", () => {
    if (!send({ t: "answer", id: question.id, answers: [] })) { toast("Your computer isn't reachable right now.", "warn"); return; }
    answering = question.id;
    card.dataset["busy"] = "true";
    toast("Skipped. The assistant carries on with its best guess.");
  });
  actions.append(skip, submit);
  card.append(actions);
  card.addEventListener("submit", (event) => {
    event.preventDefault();
    const answers: PhoneAnswer[] = question.questions.map((item) => ({
      questionId: item.id,
      optionIds: [...(picked.get(item.id) ?? [])],
      text: typed.get(item.id)?.value.trim() ?? "",
    }));
    if (!send({ t: "answer", id: question.id, answers })) { toast("Your computer isn't reachable right now.", "warn"); return; }
    answering = question.id;
    card.dataset["busy"] = "true";
    submit.disabled = true;
    submit.textContent = "Sending…";
    buzz(12);
    headerBuck?.play("wink", 700);
  });
  ready();
  return card;
}

/* ── Chat options: rename, copy, delete ──────────────────────────────────── */

/** A bottom sheet. `fill` builds its body and is handed `close`. */
function openSheet(label: string, intro: string, fill: (close: () => void) => HTMLElement[]): void {
  document.querySelector(".sheet-backdrop")?.remove();
  const backdrop = h("div", "sheet-backdrop");
  const sheet = h("div", "sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-label", label);
  const head = h("div", "sheet-head");
  head.append(h("h2", "", label));
  if (intro !== "") head.append(h("p", "", intro));
  const previous = document.activeElement as HTMLElement | null;
  const close = (): void => {
    if (backdrop.dataset["leave"] === "true") return;
    backdrop.dataset["leave"] = "true";
    document.removeEventListener("keydown", onKey);
    window.setTimeout(() => backdrop.remove(), 220);
    previous?.focus?.();
  };
  const onKey = (event: KeyboardEvent): void => { if (event.key === "Escape") close(); };
  const body = h("div", "sheet-list");
  body.append(...fill(close));
  sheet.append(h("span", "sheet-grip"), head, body);
  backdrop.append(sheet);
  document.addEventListener("keydown", onKey);
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(); });
  document.body.append(backdrop);
  (body.querySelector("input, .sheet-row") as HTMLElement | null)?.focus();
}

function sheetAction(name: keyof typeof ICONS, label: string, detail: string, run: () => void, danger = false): HTMLButtonElement {
  const row = tap("", `sheet-row sheet-action${danger ? " sheet-danger" : ""}`, run);
  const copy = h("span", "sheet-row-copy");
  copy.append(h("strong", "", label));
  if (detail !== "") copy.append(h("small", "", detail));
  row.append(icon(name), copy);
  return row;
}

function lastReply(): string | null {
  const items = state.timeline?.items ?? [];
  for (let index = items.length - 1; index >= 0; index--) if (items[index]!.kind === "assistant") return items[index]!.text;
  return null;
}

function openChatMenu(): void {
  const sessionId = state.sessionId;
  const manage = state.device?.manage === true && sessionId !== null;
  const running = state.timeline?.running === true;
  openSheet("This chat", sessionId === null ? "Send a message first; then you can rename or delete the chat from here." : "", (close) => {
    const rows: HTMLElement[] = [];
    if (running && sessionId !== null) rows.push(sheetAction("stop", "Stop", "The assistant stops where it is. Nothing it already did is undone.", () => { close(); send({ t: "stop", sessionId }); buzz(20); }));
    if (sessionId !== null && state.device?.remote === true) rows.push(sheetAction("files", "Files changed", "Every file this chat touched, with its lines", () => { close(); window.setTimeout(() => openChanges(sessionId), 230); }));
    const reply = lastReply();
    if (reply !== null) rows.push(sheetAction("copy", "Copy the last reply", "As the assistant wrote it, with its code", () => { close(); void copyText(reply).then((ok) => toast(ok ? "Copied." : "This browser wouldn't copy it.", ok ? "ok" : "warn")); }));
    if (manage) {
      rows.push(sheetAction("pencil", "Rename", "The new name shows on your computer too", () => { close(); openRename(sessionId); }));
      rows.push(sheetAction("trash", "Delete chat", running ? "Stop it first" : "From your computer too. It can't be undone.", () => { close(); if (running) { toast("This chat is still working. Stop it first.", "warn"); return; } openDelete(sessionId); }, true));
    } else if (sessionId !== null && state.device !== null && state.device.manage !== true) {
      rows.push(h("p", "sheet-note", "Update ADCode on your computer to rename and delete chats from here."));
    }
    if (rows.length === 0) rows.push(h("p", "sheet-note", "Nothing to do here yet."));
    return rows;
  });
}

function openRename(sessionId: string): void {
  openSheet("Rename chat", "", (close) => {
    const form = h("form", "sheet-form");
    const field = h("input", "field");
    field.value = state.title === "New chat" ? "" : state.title;
    field.maxLength = MAX_CHAT_TITLE;
    field.placeholder = "Chat name";
    field.enterKeyHint = "done";
    field.setAttribute("aria-label", "Chat name");
    const save = h("button", "btn btn-primary", "Save");
    save.type = "submit";
    form.append(field, save);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const title = field.value.trim();
      if (title === "") { field.focus(); return; }
      if (!send({ t: "rename", sessionId, title })) { toast("Your computer isn't reachable right now.", "warn"); return; }
      close();
      state.title = title;
      state.chats = state.chats.map((one) => (one.id === sessionId ? { ...one, title } : one));
      paintChatHeader();
      buzz(10);
    });
    window.setTimeout(() => { field.focus(); field.select(); }, 60);
    return [form];
  });
}

function openDelete(sessionId: string): void {
  const title = state.chats.find((one) => one.id === sessionId)?.title ?? state.title;
  openSheet("Delete this chat?", `“${title}” is removed from your computer too, and can't be undone.`, (close) => {
    const row = h("div", "sheet-buttons");
    row.append(
      tap("Cancel", "btn", () => close()),
      tap("Delete", "btn btn-danger", () => {
        if (!send({ t: "delete", sessionId })) { toast("Your computer isn't reachable right now.", "warn"); return; }
        close();
        buzz([20, 40, 20]);
      }),
    );
    return [row];
  });
}

let paintComposerRef: (() => void) | null = null;

/* ── Model ───────────────────────────────────────────────────────────────── */

function currentModelName(): string | null {
  const models = state.models;
  if (models === null || models.current === null) return null;
  const { provider, model } = models.current;
  return models.models.find((one) => one.provider === provider && one.id === model)?.name ?? model;
}

/** The chip that says which model answers, and opens the list to change it. */
function paintModels(): void {
  if (modelSlot === null) return;
  modelSlot.replaceChildren();
  const models = state.models;
  if (models === null || models.models.length === 0) return;
  const name = currentModelName() ?? "Choose a model";
  const chip = tap("", "model-chip", () => openModelSheet());
  chip.setAttribute("aria-haspopup", "dialog");
  chip.setAttribute("aria-label", `Model: ${name}. Change model`);
  chip.append(icon("spark"), h("span", "model-chip-name", name), icon("chevron"));
  modelSlot.append(chip);
}

function openModelSheet(): void {
  const models = state.models;
  if (models === null) return;
  document.querySelector(".sheet-backdrop")?.remove();
  const backdrop = h("div", "sheet-backdrop");
  const sheet = h("div", "sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-label", "Choose a model");
  const grip = h("span", "sheet-grip");
  const head = h("div", "sheet-head");
  head.append(h("h2", "", "Model"), h("p", "", "Your computer answers with this from the next message. Only models it has connected are listed."));
  const list = h("div", "sheet-list");
  let lastProvider = "";
  let index = 0;
  for (const model of models.models) {
    if (model.provider !== lastProvider) {
      lastProvider = model.provider;
      list.append(h("h3", "sheet-group", model.providerName));
    }
    const current = models.current?.provider === model.provider && models.current.model === model.id;
    const row = tap("", "sheet-row", () => {
      close();
      if (current) return;
      if (!send({ t: "model", provider: model.provider, model: model.id })) { toast("Your computer isn't reachable right now.", "warn"); return; }
      // Shown at once; the computer confirms with the list it now has.
      state.models = { ...models, current: { provider: model.provider, model: model.id } };
      if (state.device !== null) state.device = { ...state.device, model: model.name };
      paintModels();
      if (state.view === "chats") paintChats();
      buzz(12);
      toast(`Now using ${model.name}`, "ok");
    });
    row.style.setProperty("--i", String(Math.min(index++, 14)));
    row.setAttribute("aria-current", String(current));
    const copy = h("span", "sheet-row-copy");
    copy.append(h("strong", "", model.name));
    if (model.note !== "") copy.append(h("small", "", model.note));
    row.append(copy);
    if (current) row.append(icon("check"));
    list.append(row);
  }
  sheet.append(grip, head, list);
  backdrop.append(sheet);
  const previous = document.activeElement as HTMLElement | null;
  const close = (): void => {
    if (backdrop.dataset["leave"] === "true") return;
    backdrop.dataset["leave"] = "true";
    document.removeEventListener("keydown", onKey);
    window.setTimeout(() => backdrop.remove(), 220);
    previous?.focus?.();
  };
  const onKey = (event: KeyboardEvent): void => { if (event.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(); });
  document.body.append(backdrop);
  (list.querySelector('[aria-current="true"]') as HTMLElement | null ?? list.querySelector(".sheet-row") as HTMLElement | null)?.focus();
  send({ t: "models" });
}

function paintChatHeader(): void {
  if (state.view !== "chat") return;
  if (headerTitle !== null) headerTitle.textContent = state.title || "Chat";
}

function paintActivity(): void {
  const timeline = state.timeline;
  if (activityLine === null || timeline === null) return;
  activityLine.hidden = !timeline.running;
  activityLine.replaceChildren(h("span", "pulse"), h("span", "", timeline.activity || "Working…"));
  headerBuck?.setMood(moodFor(timeline));
  paintComposerRef?.();
}

let timelineFrame: number | null = null;
function scheduleTimeline(): void {
  if (timelineFrame !== null) return;
  timelineFrame = requestAnimationFrame(() => { timelineFrame = null; paintTimeline(false); });
}

function itemNode(item: PhoneTimelineItem, fresh: boolean): HTMLLIElement {
  const node = h("li", `item item-${item.kind}`);
  if (fresh) node.dataset["fresh"] = "true";
  fillItem(node, item);
  return node;
}

function copyButton(label: string, text: () => string, className: string): HTMLButtonElement {
  const button = tap("", `copy-btn ${className}`, () => {
    void copyText(text()).then((ok) => {
      buzz(8);
      button.dataset["done"] = String(ok);
      button.lastElementChild!.textContent = ok ? "Copied" : "Couldn't copy";
      window.setTimeout(() => { delete button.dataset["done"]; button.lastElementChild!.textContent = label; }, 1400);
    });
  });
  button.setAttribute("aria-label", label);
  button.append(icon("copy"), h("span", "", label));
  return button;
}

function fillItem(node: HTMLElement, item: PhoneTimelineItem): void {
  if (item.kind === "assistant") {
    const body = h("div", "bubble bubble-assistant md");
    renderMarkdown(body, item.text);
    if (item.open === true) body.append(h("span", "caret"));
    else {
      // Each code block copies on its own; the whole reply copies from under it.
      for (const block of body.querySelectorAll("pre")) {
        const code = block.textContent ?? "";
        block.append(copyButton("Copy", () => code, "copy-code"));
      }
    }
    node.replaceChildren(body);
    if (item.open !== true && item.text.trim() !== "") {
      const actions = h("div", "item-actions");
      actions.append(copyButton("Copy", () => item.text, "copy-reply"));
      node.append(actions);
    }
  } else if (item.kind === "user") {
    node.replaceChildren(h("div", "bubble bubble-user", item.text));
  } else if (item.kind === "tool") {
    const row = h("div", "tool-row");
    row.append(icon("tool"), h("span", "", item.text));
    node.replaceChildren(row);
  } else {
    node.replaceChildren(h("div", `note note-${item.kind}`, item.text));
  }
}

const OPEN_PAINT_MS = 100;
let openPaintedAt = 0;
let openTimer: number | null = null;

function paintTimeline(reset: boolean): void {
  const list = timelineList;
  const timeline = state.timeline;
  if (list === null || timeline === null) return;
  const scroller = list.parentElement!;
  const pinned = reset || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
  if (reset || rendered.length > timeline.items.length) {
    list.replaceChildren(...timeline.items.map((item) => itemNode(item, false)));
    openPaintedAt = performance.now();
    if (timeline.items.length === 0) {
      const empty = h("li", "welcome");
      empty.append(h("p", "", "Nothing here yet."));
      list.append(empty);
    }
    rendered = [...timeline.items];
  } else {
    list.querySelector(".welcome")?.remove();
    const nodes = list.children;
    const now = performance.now();
    const next = [...timeline.items];
    let held = false;
    timeline.items.forEach((item, index) => {
      const before = rendered[index];
      if (before === undefined) { list.append(itemNode(item, true)); if (item.open === true) openPaintedAt = now; return; }
      if (before.text === item.text && before.open === item.open && before.kind === item.kind) return;
      // A reply still streaming: its Markdown is drawn again at most every 100 ms, not per word.
      if (item.open === true && before.open === true && before.kind === item.kind && now - openPaintedAt < OPEN_PAINT_MS) { next[index] = before; held = true; return; }
      fillItem(nodes[index] as HTMLElement, item);
      if (item.open === true) openPaintedAt = now;
    });
    rendered = next;
    if (held && openTimer === null) openTimer = window.setTimeout(() => { openTimer = null; scheduleTimeline(); }, OPEN_PAINT_MS);
  }
  paintActivity();
  paintSponsored();
  // Smooth only for a whole new message; a growing reply follows at once, or it lags and judders.
  if (pinned) scroller.scrollTo({ top: scroller.scrollHeight, behavior: reset || timeline.running ? "auto" : "smooth" });
}

/* ── The folder the chat works in ────────────────────────────────────────── */

/**
 * Under the message box: the folder the computer works in and its git branch, as one chip.
 * Tapping it lists the folders opened before on the computer; picking one opens it there, as
 * Recent does on the computer itself. An older computer shows the project name only.
 */
function paintFolder(): void {
  if (folderSlot === null) return;
  folderSlot.replaceChildren();
  const device = state.device;
  if (device === null) return;
  if (everywhere()) { paintChatFolder(folderSlot); return; }
  const current = state.folders?.current ?? null;
  const name = current?.name ?? device.project ?? "No folder open";
  const chip = tap("", "folder-chip", () => openFolderSheet());
  chip.setAttribute("aria-haspopup", "dialog");
  chip.append(icon("folder"), h("span", "folder-name", name));
  if (current?.branch) {
    const branch = h("span", "folder-branch");
    branch.append(icon("branch"), h("span", "", current.branch));
    chip.append(branch);
  }
  chip.setAttribute("aria-label", `Working in ${name}${current?.branch ? `, on branch ${current.branch}` : ""}. Switch folder`);
  if (device.folders === true) chip.append(icon("chevron"));
  else chip.disabled = true;
  folderSlot.append(chip);
}

/** The words under a new chat's greeting: where it will work. */
let welcomeWhere: HTMLElement | null = null;
function newChatWhere(): string {
  if (state.device === null) return "It works in whatever project ADCode has open.";
  if (!everywhere()) return state.device.project === null ? "It works in whatever project ADCode has open." : `In ${state.device.project}.`;
  const path = state.newFolder ?? state.device.folder ?? null;
  return path === null ? "It works without a folder. Tap the folder below to pick one." : `In ${folderLabel(path)}. Tap the folder below to start somewhere else.`;
}

/**
 * The folder chip on a computer that works in many folders at once. A chat that exists shows
 * its own folder, where it keeps working whatever the computer opens next; a new chat shows
 * where it will start, and tapping picks another of the computer's folders - without opening it
 * there, so a chat in another folder carries on undisturbed.
 */
function paintChatFolder(slot: HTMLElement): void {
  const fresh = state.sessionId === null;
  const path = chatFolderPath();
  const open = state.folders?.current ?? null;
  const name = folderLabel(path);
  const chip = tap("", "folder-chip", () => openChatFolderSheet());
  chip.setAttribute("aria-haspopup", "dialog");
  chip.append(icon("folder"), h("span", "folder-name", name));
  const branch = open !== null && sameFolder(open.path, path) ? open.branch : null;
  if (branch) {
    const tag = h("span", "folder-branch");
    tag.append(icon("branch"), h("span", "", branch));
    chip.append(tag);
  }
  chip.setAttribute("aria-label", fresh ? `Starts in ${name}. Pick another folder` : `Works in ${name}${branch ? `, on branch ${branch}` : ""}`);
  chip.append(icon("chevron"));
  slot.append(chip);
  if (welcomeWhere !== null) welcomeWhere.textContent = newChatWhere();
}

/**
 * Where the open chat works: its own folder from the list, or - a new chat, or one just started
 * and not listed yet - the folder picked for it, else the one open on the computer.
 */
function chatFolderPath(): string | null {
  const known = state.sessionId === null ? undefined : state.chats.find((chat) => chat.id === state.sessionId);
  if (known !== undefined) return known.folder ?? null;
  return state.newFolder ?? state.device?.folder ?? null;
}

/** A new chat: pick its folder. A chat that exists: where it works, and that it stays there. */
function openChatFolderSheet(): void {
  send({ t: "folders" });
  const fresh = state.sessionId === null;
  openSheet(fresh ? "Start in" : "Folder", fresh
    ? "Pick the folder this chat works in. Your computer keeps what it has open, so chats in other folders carry on."
    : "This chat works in its own folder, whatever your computer opens next. Start a new chat to work somewhere else.", (close) => {
    const body = h("div", "folders");
    chatFolderSheet = { body, close };
    fillChatFolderSheet(true);
    return [body];
  });
}

let chatFolderSheet: { body: HTMLElement; close: () => void } | null = null;

function fillChatFolderSheet(building = false): void {
  if (chatFolderSheet === null) return;
  if (!building && !chatFolderSheet.body.isConnected) { chatFolderSheet = null; return; }
  const { body, close } = chatFolderSheet;
  const folders = state.folders;
  body.replaceChildren();
  if (folders === null) { body.append(h("div", "skeleton"), h("div", "skeleton")); return; }
  const fresh = state.sessionId === null;
  const picked = chatFolderPath();
  const all = [...(folders.current === null ? [] : [{ name: folders.current.name, path: folders.current.path, open: true }]), ...folders.recent.map((folder) => ({ ...folder, open: false }))];
  if (!fresh) {
    const now = h("div", "folder-current");
    const glyph = h("span", "folder-glyph");
    glyph.append(icon("folder"));
    const copy = h("span", "sheet-row-copy");
    copy.append(h("strong", "", folderLabel(picked)), h("small", "", picked ?? "No folder"));
    now.append(glyph, copy);
    body.append(h("h3", "sheet-group", "Works in"), now);
    const fresher = tap("", "sheet-row sheet-action", () => { close(); buzz(10); openChat(null, "New chat", picked); });
    const label = h("span", "sheet-row-copy");
    label.append(h("strong", "", "New chat here"), h("small", "", `Another chat in ${folderLabel(picked)}`));
    fresher.append(icon("plus"), label);
    body.append(fresher);
    return;
  }
  if (all.length === 0) { body.append(h("p", "sheet-note", "No folders yet. Open one on your computer and it shows up here.")); return; }
  body.append(h("h3", "sheet-group", "Your computer's folders"));
  all.forEach((folder, index) => {
    const chosen = sameFolder(folder.path, picked);
    const row = tap("", "sheet-row sheet-action", () => {
      buzz(8);
      state.newFolder = folder.open ? null : folder.path;
      close();
      paintFolder();
    });
    row.style.setProperty("--i", String(Math.min(index, 14)));
    row.setAttribute("aria-pressed", String(chosen));
    const copy = h("span", "sheet-row-copy");
    copy.append(h("strong", "", folder.name), h("small", "", folder.open ? `Open on your computer · ${folder.path}` : folder.path));
    row.append(icon("folder"), copy);
    if (chosen) row.append(icon("check"));
    body.append(row);
  });
}

function openFolderSheet(): void {
  if (state.device?.folders !== true) return;
  send({ t: "folders" });
  openSheet("Folder", "Where your computer works. Chats belong to their folder, so the list changes with it.", (close) => {
    const body = h("div", "folders");
    folderSheetBody = { body, close };
    fillFolderSheet(true);
    return [body];
  });
}

let folderSheetBody: { body: HTMLElement; close: () => void } | null = null;

/** `building`: the sheet is still being made, so it is not on the page yet. */
function fillFolderSheet(building = false): void {
  if (folderSheetBody === null) return;
  if (!building && !folderSheetBody.body.isConnected) { folderSheetBody = null; return; }
  const { body, close } = folderSheetBody;
  const folders = state.folders;
  body.replaceChildren();
  if (folders === null) { body.append(h("div", "skeleton"), h("div", "skeleton")); return; }
  if (folders.current !== null) {
    const now = h("div", "folder-current");
    const glyph = h("span", "folder-glyph");
    glyph.append(icon("folder"));
    const copy = h("span", "sheet-row-copy");
    copy.append(h("strong", "", folders.current.name), h("small", "", folders.current.path));
    now.append(glyph, copy);
    if (folders.current.branch !== null) {
      const branch = h("span", "folder-branch");
      branch.append(icon("branch"), h("span", "", folders.current.branch));
      now.append(branch);
    }
    body.append(h("h3", "sheet-group", "Open now"), now);
  }
  if (folders.busy) body.append(h("p", "sheet-note", "A chat is working. You can switch once it is done."));
  if (folders.recent.length === 0) { body.append(h("p", "sheet-note", "No other folders yet. Open one on your computer and it shows up here.")); return; }
  body.append(h("h3", "sheet-group", "Switch to"));
  folders.recent.forEach((folder, index) => {
    const row = tap("", "sheet-row sheet-action", () => {
      if (folders.busy) { toast("A chat is working. Switch once it is done.", "warn"); return; }
      if (!send({ t: "open-folder", path: folder.path })) { toast("Your computer isn't reachable right now.", "warn"); return; }
      close();
      buzz(12);
      toast(`Opening ${folder.name} on your computer…`);
    });
    row.disabled = folders.busy;
    row.style.setProperty("--i", String(Math.min(index, 14)));
    const copy = h("span", "sheet-row-copy");
    copy.append(h("strong", "", folder.name), h("small", "", folder.path));
    row.append(icon("folder"), copy);
    body.append(row);
  });
}

function onFolders(folders: PhoneFolders): void {
  const before = state.folders?.current?.path ?? null;
  state.folders = folders;
  paintFolder();
  fillFolderSheet();
  fillChatFolderSheet();
  if (headerSub !== null && state.view === "chats") headerSub.textContent = deviceLine();
  // Switched: the open chat belongs to the old folder, so go back to the new folder's chats -
  // unless the computer keeps each chat in its own folder, when the open chat carries on.
  if (before !== null && folders.current !== null && before !== folders.current.path) {
    toast(`Now working in ${folders.current.name}.`, "ok");
    if (everywhere()) { if (state.view === "chats") paintChats(); return; }
    if (state.view === "chat" && state.sessionId !== null) { state.sessionId = null; state.timeline = null; showChats("chats"); }
  }
}

/* ── Sponsored card ──────────────────────────────────────────────────────── */

/**
 * One sponsored card at the foot of the app for as long as this phone is connected to a
 * computer that has Sponsored cards under AI replies on - on the chat list and inside a chat
 * alike. It lives outside the screens, so moving between them never reloads it: a reloaded card
 * would ask its partner again about an exchange it has already heard.
 *
 * The card is ADCode's walled-off /sponsored/chat page in a sandboxed frame, chosen the same way
 * as under a reply on the computer: partner code never runs in this page, which holds the
 * sign-in. A new card replaces the old one only once it has arrived; a reply with no card leaves
 * the last one in place. It steps aside while the keyboard is up (phone.css).
 */
const sponsorStrip = createSponsorStrip();
sponsorStrip.element.classList.add("phone-dock");
app.append(sponsorStrip.element);

/** Which exchanges a partner has been asked about, once each, and the user turn each one is. */
const phoneSponsorAsks = createSponsorAsks();
const phoneSponsorSession = `phone-${Date.now().toString(36)}`;
/** The computer's newest exchange may fill the box once, before a reply on the phone has. */
let seedAllowed = true;

function sponsorAllowed(): boolean {
  return state.device?.sponsored === true
    && (state.view === "chats" || state.view === "chat")
    && state.hosts.some((host) => host.id === state.hostId);
}

/**
 * What the box asks a partner for: the open chat's last finished exchange, the first time only;
 * failing that, once per computer, the newest finished exchange the computer reported on
 * connect. Null when there is nothing new - nothing is ever invented, nothing is asked again
 * on a timer, and nothing else from the project is ever sent.
 */
function phoneSponsorExchange(): SponsoredExchange | null {
  if (state.view === "chat") {
    const finished = phoneSponsoredExchange(state.timeline, true);
    const sessionId = state.sessionId ?? phoneSponsorSession;
    const turn = phoneSponsorAsks.claim(sessionId, finished);
    if (finished !== null && turn !== null) {
      seedAllowed = false;
      // The phone page is dark only (phone.css).
      return { request: finished.request, response: finished.response, sessionId, theme: "dark", turn, layout: "banner" };
    }
  }
  const latest = state.latest;
  if (!seedAllowed || latest === null) return null;
  seedAllowed = false;
  const turn = phoneSponsorAsks.claim(latest.sessionId, latest);
  return turn === null ? null : { request: latest.request, response: latest.response, sessionId: latest.sessionId, theme: "dark", turn, layout: "banner" };
}

function paintSponsored(): void {
  // Off on the computer, or back at sign-in or the list of computers: the box goes.
  if (state.device?.sponsored !== true || state.view === "signin" || state.view === "computers") { sponsorStrip.clear(); return; }
  if (!sponsorAllowed() || document.visibilityState !== "visible") return;
  const next = phoneSponsorExchange();
  if (next !== null) sponsorStrip.show(next);
}

// Kept filled while it is on screen; each beat asks only about an exchange not heard before.
sponsorStrip.keepFilled(phoneSponsorExchange, SPONSOR_ROTATE_MS, () => document.visibilityState === "visible" && sponsorAllowed());

/* ── Start ───────────────────────────────────────────────────────────────── */

function route(): void {
  if (state.user === null) { disconnect(); showSignIn(); return; }
  void connect();
  if (state.hostId !== null) showChats(); else showComputers();
}

document.addEventListener("visibilitychange", () => {
  if (state.user === null) return;
  if (document.visibilityState !== "visible") { stopLive(); scheduleRelayPing(); return; }
  if (socket === null) { attempts = 0; if (retry !== null) { window.clearTimeout(retry); retry = null; } void connect(); return; }
  // Back on screen: is the socket still alive? A pong within 8 s says so; silence reconnects.
  link.relayAt = null;
  relayPing();
  scheduleRelayPing();
  // Back from the background: catch up on what happened while the phone slept.
  send({ t: "hello" });
  if (state.view === "chat" && state.sessionId !== null) send({ t: "open", sessionId: state.sessionId });
});
window.addEventListener("online", () => {
  if (state.user === null) return;
  if (socket === null) { attempts = 0; if (retry !== null) { window.clearTimeout(retry); retry = null; } void connect(); return; }
  // A new network (Wi-Fi to mobile data) usually leaves the old socket dead: check it now.
  link.relayAt = null;
  relayPing();
});

if ("serviceWorker" in navigator && location.protocol === "https:") {
  void navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => undefined);
}

void (DEMO ? Promise.resolve({ uid: "demo" } as User) : currentUser()).then((user) => {
  state.user = user;
  route();
  if (DEMO) return;
  onUserChanged((next) => {
    const changed = (next?.uid ?? null) !== (state.user?.uid ?? null);
    state.user = next;
    if (changed) { disconnect(); state.hosts = []; route(); }
  });
});
