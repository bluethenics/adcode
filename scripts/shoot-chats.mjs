/**
 * Screenshots of the built desktop app with saved chats in its list, for design review of the
 * sidebar, the chat tabs, switching between chats and the pages beside the chat.
 *
 * Seeds a throwaway profile with chats (pinned, forked, several), launches `apps/desktop`
 * (run `npm run desktop:build` first) against the mock backend, and captures: the home with
 * chats, an open chat, the chat switcher, the Agents / Plugins / Artifacts pages, Settings and
 * the narrow window. Prints console errors and a few layout facts.
 *
 *   node scripts/shoot-chats.mjs <out-dir> [width] [height]
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startSmokeBackend } from "./smoke-backend.mjs";

const root = process.cwd();
const out = process.argv[2] ?? join(tmpdir(), "adcode-chat-shots");
const width = Number(process.argv[3] ?? 1440);
const height = Number(process.argv[4] ?? 900);
mkdirSync(out, { recursive: true });
const electron = createRequire(join(root, "package.json"))("electron");
const backend = await startSmokeBackend();

const profile = mkdtempSync(join(tmpdir(), "adcode-chat-shots-"));
const folder = join(profile, "ai-sessions", createHash("sha256").update("no-workspace").digest("hex").slice(0, 16));
mkdirSync(folder, { recursive: true });
const now = Date.now();
const chats = [
  ["c1", "Landing page for the bakery", 5, "Make the hero warmer and add the opening hours under the logo."],
  ["c2", "Fix the login redirect loop", 25, "After sign-in the app keeps bouncing between /login and /home."],
  ["c3", "Snake game with levels", 90, "Add a level every 10 apples and speed it up a little each time."],
  ["c4", "Refactor the payments module", 60 * 26, "Split stripe.ts into a client, webhooks and a price table."],
  ["c5", "Write tests for the cart", 60 * 50, "Cover adding, removing and the discount code path."],
  ["c6", "Dark mode for settings", 60 * 24 * 4, "The toggles are unreadable in dark mode."],
];
for (const [id, title, minutesAgo, ask] of chats) {
  const at = now - minutesAgo * 60_000;
  writeFileSync(join(folder, `${id}.json`), JSON.stringify({ id, title, renamed: true, createdAt: at - 600_000, updatedAt: at, messages: [
    { role: "user", text: ask, at: at - 60_000 },
    { role: "assistant", text: `Done. I changed the files you mentioned.\n\n- Updated the layout\n- Kept your colours\n\nOpen Preview to see it.`, at },
  ] }));
}
writeFileSync(join(folder, "c2f.json"), JSON.stringify({ id: "c2f", title: "Try a cookie session instead", renamed: true, parentId: "c2", forkedAt: now - 20 * 60_000, createdAt: now - 20 * 60_000, updatedAt: now - 15 * 60_000, messages: [{ role: "user", text: "What if we use a cookie?", at: now - 15 * 60_000 }] }));
writeFileSync(join(profile, "Local Storage-seed.json"), "{}");

const port = Number(process.env.ADCODE_SMOKE_PORT ?? 9581);
const env = { ...process.env, ...backend.env, ADCODE_ACCOUNT_GATE: "off" };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, ["apps/desktop", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--disable-renderer-backgrounding", "--disable-background-timer-throttling"], { cwd: root, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
let logs = ""; child.stdout.on("data", (c) => { logs += c; }); child.stderr.on("data", (c) => { logs += c; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
let socket;
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page" && !t.url.includes("#/ide")); } catch {} if (!target) await sleep(300); }
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { socket.addEventListener("open", r, { once: true }); socket.addEventListener("error", j, { once: true }); });
  let seq = 0; const pending = new Map();
  socket.addEventListener("message", ({ data }) => { const m = JSON.parse(data); if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 300)); else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 300)); });
  const cdp = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); return r.result?.exceptionDetails ? `THREW ${r.result.exceptionDetails.exception?.description}` : r.result?.result?.value; };
  const waitFor = async (expression, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(expression)) return true; await sleep(250); } return false; };
  const shot = async (name) => { await sleep(450); const { result } = await cdp("Page.captureScreenshot", { format: "png" }); writeFileSync(join(out, `${name}.png`), Buffer.from(result.data, "base64")); };
  const key = async (keyName, modifiers = 0, code = keyName) => { await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: keyName, code, modifiers, windowsVirtualKeyCode: keyName.length === 1 ? keyName.toUpperCase().charCodeAt(0) : keyName === "Tab" ? 9 : keyName === "Escape" ? 27 : 0 }); await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: keyName, code, modifiers }); };
  await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  const ready = await waitFor("document.body.dataset.sessionReady === 'true'", 60000);
  await sleep(2500);
  await evaluate("document.querySelector('.welcome-tour-skip')?.click(); document.querySelectorAll('dialog[open]').forEach((d) => d.close())");
  // Pin one chat so the Pinned section shows.
  await evaluate("localStorage.setItem('adcode.chat.pins', JSON.stringify(['c3'])); window.dispatchEvent(new Event('adcode-test-rerender'))");
  await waitFor("document.querySelectorAll('.vibe-history-host .chat-history-row').length >= 4", 15000);
  await shot("1-home-with-chats");
  await evaluate("document.querySelector('.vibe-history-host .chat-history-row[data-session-id=\"c2\"] .chat-history-open')?.click()");
  await sleep(1500);
  await shot("2-open-chat");
  await evaluate("document.querySelector('.vibe-history-host .chat-history-row[data-session-id=\"c1\"] .chat-history-open')?.click()");
  await sleep(1200);
  // Ctrl+Tab goes to the next open chat tab.
  const activeTab = () => evaluate("document.querySelector('.web-tab[data-active=\"true\"] .web-tab-title')?.textContent ?? null");
  const beforeTab = await activeTab();
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", modifiers: 2, windowsVirtualKeyCode: 9 });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", modifiers: 2, windowsVirtualKeyCode: 9 });
  await sleep(1200);
  const afterTab = await activeTab();
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "1", code: "Digit1", modifiers: 2, windowsVirtualKeyCode: 49 });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "1", code: "Digit1", modifiers: 2, windowsVirtualKeyCode: 49 });
  await sleep(1200);
  const firstTab = await activeTab();
  // Drag "Dark mode for settings" above "Landing page for the bakery".
  const drag = await evaluate(`(() => {
    const row = (id) => document.querySelector('.vibe-history-host .chat-history-row[data-session-id="' + id + '"]');
    const from = row("c6"), to = row("c1");
    if (!from || !to) return "rows missing";
    const data = new DataTransfer();
    const box = to.getBoundingClientRect();
    from.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: data }));
    to.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: data, clientY: box.top + 2 }));
    const marked = to.dataset.drop;
    to.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data, clientY: box.top + 2 }));
    from.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: data }));
    return marked;
  })()`);
  await sleep(600);
  const afterDrag = await evaluate("JSON.stringify({ order: [...document.querySelectorAll('.vibe-history-host .chat-project-body > .chat-history-tree > .chat-history-row')].map((r) => r.dataset.sessionId), sort: localStorage.getItem('adcode.chat.sort'), saved: localStorage.getItem('adcode.chat.order') })");
  console.log(JSON.stringify({ beforeTab, afterTab, firstTab, drag, afterDrag: JSON.parse(afterDrag) }));
  await shot("3-after-drag");
  // The chat switcher (Ctrl+E).
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "e", code: "KeyE", modifiers: 2, windowsVirtualKeyCode: 69 });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "e", code: "KeyE", modifiers: 2, windowsVirtualKeyCode: 69 });
  await sleep(700);
  const switcher = await evaluate("JSON.stringify({ open: !!document.querySelector('dialog.chat-switcher[open]'), rows: document.querySelectorAll('.chat-switcher-row').length })");
  console.log("switcher", switcher);
  await shot("3b-switcher");
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
  for (const page of ["agents", "plugins", "artifacts"]) {
    await evaluate(`document.querySelector('.web-rail-item[data-rail="${page}"]')?.click()`);
    await sleep(1200);
    await shot(`4-${page}`);
  }
  await evaluate("document.querySelector('.web-rail-item[data-rail=\"chat\"]')?.click()");
  await sleep(500);
  await evaluate("document.querySelector('.vibe-settings-button')?.click()");
  await sleep(900);
  await shot("5-settings");
  await evaluate("document.querySelectorAll('dialog[open]').forEach((d) => d.close())");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 820, height: 760, deviceScaleFactor: 1, mobile: false });
  await sleep(1200);
  await shot("6-narrow");
  const facts = await evaluate(`JSON.stringify({ rows: [...document.querySelectorAll('.vibe-history-host .chat-history-row')].map((r) => r.dataset.sessionId), draggable: document.querySelector('.vibe-history-host .chat-history-row')?.getAttribute('draggable'), overflow: document.documentElement.scrollWidth - innerWidth, tabs: [...document.querySelectorAll('.web-tab-title')].map((t) => t.textContent) })`);
  console.log(JSON.stringify({ ready, facts: JSON.parse(facts ?? "{}"), errors: errors.slice(0, 10) }, null, 1));
} finally {
  socket?.close(); child.kill();
  await Promise.race([new Promise((r) => child.once("exit", r)), sleep(2000)]);
  await backend.server.close();
}
