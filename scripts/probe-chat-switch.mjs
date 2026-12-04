/**
 * How long switching between long chats takes, in the built app.
 *
 * Seeds a throwaway profile with long conversations - thousands of messages with Markdown and
 * code - and a fake local model (Ollama on 127.0.0.1:11434) that keeps one of them working: a
 * long turn of tool calls and streamed text. Then switches between the chats over and over and
 * times each switch from the click to the newest message on screen (two frames after it is in
 * the page, so layout and paint are counted).
 *
 *   npm run desktop:build && node scripts/probe-chat-switch.mjs [rounds]
 *
 * Prints per-kind medians and maxima as JSON. Not part of verify: it is a measurement.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startSmokeBackend } from "./smoke-backend.mjs";

const root = process.cwd();
const rounds = Number(process.argv[2] ?? 8);
const electron = createRequire(join(root, "package.json"))("electron");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ── A fake local model that keeps working ─────────────────────────────── */
let step = 0;
const ollama = createServer(async (req, res) => {
  if (req.url === "/api/tags") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ models: [{ name: "qwen2.5-coder:7b" }] }));
    return;
  }
  for await (const _ of req) { /* drain */ }
  step += 1;
  res.writeHead(200, { "content-type": "text/event-stream" });
  // Some prose, streamed in pieces, then a tool call: the shape of a long agent turn.
  for (let piece = 0; piece < 12; piece += 1) {
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `Step ${step}, part ${piece}: checking the next file in the project. ` } }] })}\n\n`);
    await sleep(Number(process.env.PROBE_PIECE_MS ?? 15));
  }
  const call = { index: 0, id: `call-${step}`, type: "function", function: { name: "list_files", arguments: JSON.stringify({ path: `src/part-${step}` }) } };
  res.end(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [call] }, finish_reason: "tool_calls" }] })}\n\ndata: [DONE]\n\n`);
});
const portFree = await new Promise((resolve) => { ollama.once("error", () => resolve(false)); ollama.listen(11434, "127.0.0.1", () => resolve(true)); });
if (!portFree) { console.log(JSON.stringify({ skipped: "port 11434 is in use" })); process.exit(2); }

/* ── A profile with long chats ─────────────────────────────────────────── */
const backend = await startSmokeBackend();
const profile = mkdtempSync(join(tmpdir(), "adcode-switch-probe-"));
const folder = join(profile, "ai-sessions", createHash("sha256").update("no-workspace").digest("hex").slice(0, 16));
mkdirSync(folder, { recursive: true });
const now = Date.now();
const reply = (n) => [
  `Here is step ${n}. I looked at **the module** and changed a few things:`,
  "",
  "- Renamed the helper so it says what it does",
  "- Moved the constants to the top",
  "- Added a test for the empty case",
  "",
  "```ts",
  ...Array.from({ length: 14 }, (_, line) => `export function helper${n}_${line}(value: number): number { return value * ${line} + ${n}; }`),
  "```",
  "",
  `| File | Lines |\n| --- | --- |\n| a.ts | ${n} |\n| b.ts | ${n * 2} |`,
].join("\n");
const longChat = (id, title, count, marker, at) => {
  const messages = [];
  for (let n = 0; n < count; n += 2) {
    messages.push({ role: "user", text: `Request ${n / 2}: please tidy the next file (${id}).`, at: at - (count - n) * 30_000 });
    messages.push({ role: "assistant", text: reply(n / 2), at: at - (count - n - 1) * 30_000 });
  }
  messages.push({ role: "user", text: `Last question for ${marker}`, at: at - 20_000 });
  messages.push({ role: "assistant", text: `Final answer ${marker}`, at: at - 10_000 });
  writeFileSync(join(folder, `${id}.json`), JSON.stringify({ id, title, renamed: true, createdAt: at - count * 30_000, updatedAt: at, messages }));
};
longChat("long-a", "Long chat A", 3000, "MARK-A", now - 60_000);
longChat("long-b", "Long chat B", 3000, "MARK-B", now - 120_000);
longChat("long-c", "Working chat C", 400, "MARK-C", now - 180_000);
writeFileSync(join(profile, "settings.json"), JSON.stringify({ version: 3, values: { "adcode.ai.provider": "ollama", "adcode.ai.model": "qwen2.5-coder:7b" } }));

const port = Number(process.env.ADCODE_SMOKE_PORT ?? 9587);
const env = { ...process.env, ...backend.env, ADCODE_ACCOUNT_GATE: "off", ADCODE_USER_DATA_DIR: profile };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, ["apps/desktop", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--disable-renderer-backgrounding", "--disable-background-timer-throttling"], { cwd: root, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
let logs = "";
child.stdout.on("data", (chunk) => { logs += chunk; });
child.stderr.on("data", (chunk) => { logs += chunk; });

const result = {};
let socket;
try {
  let target;
  for (let i = 0; i < 120 && !target; i += 1) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((one) => one.type === "page" && !one.url.includes("#/ide")); } catch { /* starting */ }
    if (!target) await sleep(300);
  }
  if (!target) throw new Error("no window");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => { const message = JSON.parse(data); if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); } });
  const cdp = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); socket.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async (expression) => { const answer = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); return answer.result?.exceptionDetails ? `THREW ${answer.result.exceptionDetails.exception?.description}` : answer.result?.result?.value; };
  const waitFor = async (expression, ms = 30_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(expression)) return true; await sleep(250); } return false; };
  await cdp("Runtime.enable");
  await waitFor("!!document.querySelector('.chat-transcript')", 60_000);
  await sleep(2500);
  await evaluate("document.querySelector('.welcome-tour-skip')?.click(); document.querySelectorAll('dialog[open]').forEach((d) => d.close())");
  await sleep(1500);
  const row = (session) => `document.querySelector('.chat-history-row[data-session-id="${session}"] .chat-history-open')`;
  if (!(await waitFor(`!!${row("long-a")}`, 20_000))) throw new Error("no history rows");

  // Start the working chat: open C, send, wait for the turn to be well under way.
  await evaluate(`${row("long-c")}.click()`);
  await waitFor("document.querySelector('.chat-transcript')?.textContent.includes('MARK-C')", 20_000);
  await evaluate(`(() => { const input = document.querySelector('.chat-input'); input.value = 'Keep going through every file'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
  await sleep(Number(process.env.PROBE_WARMUP_MS ?? 25_000));
  result.stepsBeforeSwitching = step;

  const log = (...parts) => process.stderr.write(`[probe] ${parts.join(" ")}
`);
  const timeSwitch = (session, marker) => evaluate(`(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
    const started = performance.now();
    ${row(session)}.click();
    const transcript = document.querySelector('.chat-transcript');
    const deadline = started + 20000;
    while (!(transcript.textContent.includes(${JSON.stringify(marker)}) || (${JSON.stringify(marker)} === 'RUNNING' && transcript.querySelector('.chat-working, [data-working], .chat-timeline')))) {
      if (performance.now() > deadline) return -1;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const inPage = performance.now() - started;
    await frame(); await frame();
    return JSON.stringify({ inPage: Math.round(inPage), painted: Math.round(performance.now() - started), nodes: transcript.querySelectorAll('*').length });
  })()`);

  const samples = { idleToIdle: [], idleToRunning: [] };
  for (let round = 0; round < rounds; round += 1) {
    for (const [session, marker, kind] of [["long-a", "MARK-A", "idleToIdle"], ["long-b", "MARK-B", "idleToIdle"], ["long-c", "Step", "idleToRunning"], ["long-a", "MARK-A", "idleToIdle"]]) {
      const answer = await timeSwitch(session, marker);
      log(round, session, String(answer).slice(0, 120), "steps", step);
      samples[kind].push(typeof answer === "string" && answer.startsWith("{") ? JSON.parse(answer) : { error: answer });
      await sleep(400);
    }
  }
  const summary = (list) => {
    const painted = list.map((one) => one.painted).filter((value) => typeof value === "number").sort((a, b) => a - b);
    return { n: painted.length, median: painted[Math.floor(painted.length / 2)] ?? null, max: painted.at(-1) ?? null, nodes: list.at(-1)?.nodes ?? null, errors: list.filter((one) => one.error).length };
  };
  if (process.env.PROBE_PROFILE === "1") {
    // Where one switch to a long chat spends its time, by function (self time).
    await cdp("Profiler.enable");
    await cdp("Profiler.setSamplingInterval", { interval: 200 });
    await cdp("Profiler.start");
    for (const [session, marker] of [["long-b", "MARK-B"], ["long-a", "MARK-A"], ["long-c", "Step"], ["long-b", "MARK-B"]]) { await timeSwitch(session, marker); await sleep(300); }
    const { result: { profile } } = await cdp("Profiler.stop");
    const self = new Map();
    const byId = new Map(profile.nodes.map((node) => [node.id, node]));
    const dt = profile.timeDeltas; let index = 0;
    for (const sample of profile.samples) {
      const node = byId.get(sample); const f = node.callFrame;
      const key = `${f.functionName || "(anon)"} ${(f.url.split("/").pop() || "").slice(0, 40)}:${f.lineNumber}`;
      self.set(key, (self.get(key) ?? 0) + (dt[index++] ?? 0) / 1000);
    }
    result.profileTop = [...self.entries()].filter(([key]) => !key.startsWith("(idle)") && !key.startsWith("(program)")).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([key, ms]) => `${Math.round(ms)}ms ${key}`);
  }
  result.idleToIdle = summary(samples.idleToIdle);
  result.idleToRunning = summary(samples.idleToRunning);
  result.stepsAtEnd = step;
  result.heapMb = await evaluate("Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576)");
} catch (error) {
  result.error = String(error);
  result.logs = logs.slice(-2000);
} finally {
  try { socket?.close(); } catch { /* closed */ }
  child.kill();
  ollama.close();
  await backend.close?.();
}
console.log(JSON.stringify(result, null, 2));
process.exit(0);
