/**
 * A pretend computer for the phone page, in development builds only (`/phone/?demo`).
 *
 * Stands in for the relay and the desktop at once, speaking the real protocol, so every screen
 * - computers, chats, a streamed reply, tool steps, a question to answer (send a message with
 *   "ask" in it), rename and delete, the sleep countdown, the Computer tab (signal, status,
 *   screen, terminal; `?demo&control=0` shows it locked), files changed and the folder
 *   switcher - can be seen and
 * smoke-tested without an account or a running desktop. Production builds never include it:
 * `main.ts` reaches it only behind `__ADCODE_WEB_DEV__`.
 */
import { parsePhoneRequest, type HostMessage, type PhoneChatSummary, type PhoneFolders, type PhoneModels, type PhonePowerState, type PhoneQuestion } from "../shared/phoneProtocol.ts";

const CONTROL = new URLSearchParams(location.search).get("control") !== "0";
/** A pretend network: 60-140 ms each way, now and then a slow one. */
const lag = (): number => 30 + Math.random() * 40 + (Math.random() < 0.08 ? 120 : 0);

/** A made-up desktop, drawn here: no picture is fetched from anywhere. */
function fakeScreen(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 1280; canvas.height = 800;
  const g = canvas.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 1280, 800);
  sky.addColorStop(0, "#1d2a24"); sky.addColorStop(1, "#14120f");
  g.fillStyle = sky; g.fillRect(0, 0, 1280, 800);
  g.fillStyle = "#0e0e0d"; g.fillRect(90, 70, 1100, 640);
  g.fillStyle = "#1a1917"; g.fillRect(90, 70, 1100, 36); g.fillRect(90, 106, 220, 604);
  g.fillStyle = "#6fb98f"; g.fillRect(110, 140, 150, 10);
  g.fillStyle = "#3a3733"; for (let i = 0; i < 12; i += 1) g.fillRect(110, 170 + i * 28, 120 + (i * 37) % 70, 8);
  const colors = ["#c792ea", "#82aaff", "#ebe8e1", "#e0b25c", "#6fb98f"];
  for (let i = 0; i < 18; i += 1) { g.fillStyle = colors[i % colors.length]!; g.fillRect(340 + (i % 3) * 24, 140 + i * 28, 160 + ((i * 53) % 420), 9); }
  g.fillStyle = "#ebe8e1"; g.font = "600 15px sans-serif";
  g.fillText(`ADCode · ${new Date().toLocaleTimeString()}`, 110, 94);
  return canvas.toDataURL("image/jpeg", 0.7);
}

type Listener = (event: { data?: string; code?: number }) => void;

export class DemoSocket {
  readyState = 0;
  private readonly listeners = new Map<string, Listener[]>();
  private power: PhonePowerState = { supported: true, action: "nothing", repeat: "once", actions: ["nothing", "sleep", "hibernate", "shutdown", "lock"], countdown: null };
  private models: PhoneModels = {
    current: { provider: "anthropic", model: "claude-sonnet-5-5" },
    models: [
      { provider: "anthropic", providerName: "Anthropic", id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", note: "Recommended" },
      { provider: "anthropic", providerName: "Anthropic", id: "claude-opus-5-5", name: "Claude Opus 5.5", note: "" },
      { provider: "anthropic", providerName: "Anthropic", id: "claude-haiku-5-5", name: "Claude Haiku 5.5", note: "" },
      { provider: "tagflow", providerName: "Tagflow AI", id: "tagflow-code-flash-1", name: "Tagflow Code Flash 1", note: "Free" },
      { provider: "ollama", providerName: "Ollama", id: "qwen3-coder:30b", name: "qwen3-coder:30b", note: "" },
    ],
  };
  /** The question the demo is waiting on, and what to do once it is answered. */
  private question: { readonly view: PhoneQuestion; readonly then: (answer: string) => void } | null = null;
  private chats: PhoneChatSummary[] = [
    { id: "s1", title: "Add a dark mode toggle to the settings page", updatedAt: Date.now() - 4 * 60_000, running: false, folder: "/Users/sam/code/bakery-site" },
    { id: "s2", title: "Why does the build fail on CI?", updatedAt: Date.now() - 3 * 3_600_000, running: false, folder: "/Users/sam/code/bakery-site" },
    { id: "s3", title: "Landing page for the bakery", updatedAt: Date.now() - 26 * 3_600_000, running: false, folder: "/Users/sam/code/bakery-site" },
    { id: "p1", title: "Case study page for the new client", updatedAt: Date.now() - 50 * 60_000, running: false, folder: "/Users/sam/code/portfolio" },
    { id: "p2", title: "Compress the hero images", updatedAt: Date.now() - 2 * 86_400_000, running: false, folder: "/Users/sam/code/portfolio" },
    { id: "a1", title: "Port the word-count plugin to the new API", updatedAt: Date.now() - 5 * 3_600_000, running: false, folder: "/Users/sam/code/adcode-plugins" },
    { id: "n1", title: "Sync notes offline", updatedAt: Date.now() - 6 * 86_400_000, running: false, folder: "/Users/sam/projects/notes-app" },
  ];

  private folders: PhoneFolders = {
    current: { name: "bakery-site", path: "/Users/sam/code/bakery-site", branch: "feature/dark-mode" },
    recent: [
      { name: "portfolio", path: "/Users/sam/code/portfolio" },
      { name: "adcode-plugins", path: "/Users/sam/code/adcode-plugins" },
      { name: "notes-app", path: "/Users/sam/projects/notes-app" },
    ],
    busy: false,
  };

  constructor() {
    window.setTimeout(() => {
      this.readyState = 1;
      this.emit("open", {});
      this.frame({ type: "hosts", hosts: [{ id: "demo-host", name: "Studio MacBook", platform: "darwin", since: Date.now() - 42 * 60_000 }] });
    }, 450);
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  close(): void {
    this.readyState = 3;
  }

  send(raw: string): void {
    const frame = JSON.parse(raw) as { type: string; data?: string };
    if (frame.type === "ping") { window.setTimeout(() => this.frame({ type: "pong" }), lag()); return; }
    if (frame.type !== "to" || frame.data === undefined) return;
    const request = parsePhoneRequest(frame.data);
    if (request === null) return;
    switch (request.t) {
      case "hello":
        this.reply({
          t: "hello",
          // No sponsored cards in the demo: it must never ask an ad partner about made-up words.
          device: { name: "Studio MacBook", platform: "darwin", project: this.folders.current?.name ?? null, model: "claude-sonnet-5-5", sponsored: false, answers: true, manage: true, remote: true, control: CONTROL, folders: true, everywhere: true, folder: this.folders.current?.path ?? null },
          chats: this.chats,
          power: this.power,
          questions: this.question === null ? [] : [this.question.view],
          latest: null,
        }, 300);
        return;
      case "chats":
        this.reply({ t: "chats", chats: this.chats });
        return;
      case "open":
        this.reply({
          t: "chat", sessionId: request.sessionId, title: this.chats.find((chat) => chat.id === request.sessionId)?.title ?? "Chat", running: false, live: [],
          messages: [
            { role: "user", text: "Add a dark mode toggle to the settings page", at: Date.now() - 300_000 },
            { role: "assistant", text: "Done. I added a **Theme** row to `Settings.tsx` that switches between light, dark and system:\n\n- the choice is saved in `localStorage`\n- `prefers-color-scheme` is the default\n\n```tsx\n<ThemeToggle value={theme} onChange={setTheme} />\n```\n\nOpen https://localhost:3000/settings to try it.", at: Date.now() - 240_000 },
          ],
        }, 350);
        return;
      case "send": {
        const id = request.sessionId ?? `s${Date.now()}`;
        // "ask" in the message: the demo asks a question before it carries on.
        if (/\bask\b/i.test(request.text)) { this.askThenFinish(id, request.nonce, request.text); return; }
        if (request.sessionId === null) this.chats = [{ id, title: request.text.slice(0, 48), updatedAt: Date.now(), running: true, folder: request.folder ?? this.folders.current?.path ?? null }, ...this.chats];
        this.reply({ t: "sent", nonce: request.nonce, sessionId: id }, 120);
        // A chat in another folder: the list shows it there at once, as the computer's does.
        this.reply({ t: "chats", chats: this.chats }, 160);
        const steps: [number, HostMessage][] = [
          [500, { t: "event", sessionId: id, event: { k: "thinking" } }],
          [1300, { t: "event", sessionId: id, event: { k: "tool", label: "Reading Settings.tsx" } }],
          [2000, { t: "event", sessionId: id, event: { k: "tool", label: "Editing Settings.tsx" } }],
          [2700, { t: "event", sessionId: id, event: { k: "tool", label: "Running npm test" } }],
        ];
        const reply = "All set. The tests pass, and the change is in `Settings.tsx`.\n\nAnything else while I'm here?";
        let at = 3200;
        for (const word of reply.split(/(?<= )/)) { steps.push([at, { t: "event", sessionId: id, event: { k: "text", text: word } }]); at += 45; }
        steps.push([at + 200, { t: "event", sessionId: id, event: { k: "ended", ended: "finished" } }]);
        window.setTimeout(() => { this.chats = this.chats.map((chat) => (chat.id === id ? { ...chat, running: false, updatedAt: Date.now() } : chat)); }, at + 200);
        for (const [delay, message] of steps) this.reply(message, delay);
        if (this.power.action !== "nothing") {
          window.setTimeout(() => { this.power = { ...this.power, countdown: { action: this.power.action, deadline: Date.now() + 60_000 } }; this.reply({ t: "power", power: this.power }); }, at + 600);
        }
        return;
      }
      case "stop":
        this.reply({ t: "event", sessionId: request.sessionId, event: { k: "ended", ended: "stopped" } }, 150);
        return;
      case "power":
        this.power = { ...this.power, action: request.action, repeat: request.repeat };
        this.reply({ t: "power", power: this.power }, 150);
        return;
      case "power-cancel":
        this.power = { ...this.power, countdown: null };
        this.reply({ t: "power", power: this.power }, 120);
        return;
      case "models":
        this.reply({ t: "models", models: this.models }, 160);
        return;
      case "model":
        this.models = { ...this.models, current: { provider: request.provider, model: request.model } };
        this.reply({ t: "models", models: this.models }, 220);
        return;
      case "answer": {
        const waiting = this.question;
        if (waiting === null || waiting.view.id !== request.id) { this.reply({ t: "error", message: "That question was already answered or has ended." }); return; }
        this.question = null;
        this.reply({ t: "question-done", id: request.id, sessionId: waiting.view.sessionId, answered: request.answers.length > 0 }, 120);
        const first = request.answers[0];
        const option = waiting.view.questions[0]?.options.find((one) => first?.optionIds.includes(one.id) === true);
        waiting.then(request.answers.length === 0 ? "my best guess" : option?.label ?? (first?.text || "your answer"));
        return;
      }
      case "rename":
        this.chats = this.chats.map((chat) => (chat.id === request.sessionId ? { ...chat, title: request.title } : chat));
        this.reply({ t: "done", what: "rename", sessionId: request.sessionId }, 160);
        this.reply({ t: "chats", chats: this.chats }, 200);
        return;
      case "ping":
        this.reply({ t: "pong", n: request.n }, lag() * 2);
        return;
      case "status": {
        const running = this.chats.filter((chat) => chat.running).length;
        this.reply({ t: "status", status: {
          name: "Studio MacBook", platform: "darwin", cpu: Math.round(18 + Math.random() * 30 + running * 25), cores: 10,
          memoryUsed: 11.4 * 1024 ** 3 + Math.random() * 1024 ** 3, memoryTotal: 16 * 1024 ** 3, uptime: 3 * 86_400 + 4 * 3_600, appUptime: 2 * 3_600 + 12 * 60,
          project: this.folders.current?.name ?? null, model: "Claude Sonnet 5.5", running, control: CONTROL, at: Date.now(),
        } }, lag() * 2);
        return;
      }
      case "changes":
        this.reply({ t: "changes", sessionId: request.sessionId, files: [
          { path: "src/pages/Settings.tsx", created: false, deleted: false, added: 24, removed: 3, preview: ["-import { Row } from \"./Row\";", "+import { Row } from \"./Row\";", "+import { ThemeToggle } from \"../theme/ThemeToggle\";", "+  const [theme, setTheme] = useTheme();", "+  <ThemeToggle value={theme} onChange={setTheme} />"] },
          { path: "src/theme/ThemeToggle.tsx", created: true, deleted: false, added: 41, removed: 0, preview: ["+export function ThemeToggle({ value, onChange }: Props) {", "+  return <SegmentedControl options={THEMES} value={value} onChange={onChange} />;", "+}"] },
          { path: "src/theme/useTheme.ts", created: true, deleted: false, added: 18, removed: 0, preview: ["+export function useTheme() {", "+  const saved = localStorage.getItem(\"theme\");"] },
        ] }, 400);
        return;
      case "screen":
        if (!CONTROL) { this.reply({ t: "screen", image: null, width: 0, height: 0, at: Date.now(), message: "Full control is off on your computer." }); return; }
        this.reply({ t: "screen", image: fakeScreen(), width: 1280, height: 800, at: Date.now() }, 350 + lag());
        return;
      case "run": {
        if (!CONTROL) { this.reply({ t: "run-end", id: request.id, code: null, note: "Full control is off on your computer." }); return; }
        const lines = /git status/.test(request.command)
          ? ["On branch feature/dark-mode", "Changes not staged for commit:", "  modified:   src/pages/Settings.tsx", "Untracked files:", "  src/theme/"]
          : /test/.test(request.command)
            ? ["> bakery-site@1.0.0 test", "> vitest run", "", " \u001b[32m✓\u001b[39m src/theme/useTheme.test.ts (4 tests) 12ms", " \u001b[32m✓\u001b[39m src/pages/Settings.test.tsx (6 tests) 48ms", "", " Test Files  2 passed (2)", "      Tests  10 passed (10)"]
            : [`${request.command.split(" ")[0]}: done`];
        this.reply({ t: "run-out", id: request.id, chunk: `$ ${request.command}\n` }, 120);
        lines.forEach((line, index) => this.reply({ t: "run-out", id: request.id, chunk: `${line}\n` }, 300 + index * 180));
        this.reply({ t: "run-end", id: request.id, code: 0 }, 400 + lines.length * 180);
        return;
      }
      case "run-stop":
        this.reply({ t: "run-end", id: request.id, code: null, note: "Stopped." }, 120);
        return;
      case "folders":
        this.reply({ t: "folders", folders: { ...this.folders, busy: this.chats.some((chat) => chat.running) } }, lag() * 2);
        return;
      case "open-folder": {
        const next = this.folders.recent.find((one) => one.path === request.path);
        if (next === undefined || this.folders.current === null) { this.reply({ t: "error", message: "That folder isn't in this computer's recent folders any more." }); return; }
        this.folders = { current: { ...next, branch: "main" }, recent: [{ name: this.folders.current.name, path: this.folders.current.path }, ...this.folders.recent.filter((one) => one !== next)], busy: false };
        // Every folder's chats stay listed; only which one is open moves.
        this.reply({ t: "folders", folders: this.folders }, 500);
        this.send(JSON.stringify({ type: "to", data: JSON.stringify({ t: "hello" }) }));
        return;
      }
      case "delete":
        this.chats = this.chats.filter((chat) => chat.id !== request.sessionId);
        this.reply({ t: "done", what: "delete", sessionId: request.sessionId }, 160);
        this.reply({ t: "chats", chats: this.chats }, 200);
        return;
    }
  }

  private askThenFinish(id: string, nonce: string, text: string): void {
    if (!this.chats.some((chat) => chat.id === id)) this.chats = [{ id, title: text.slice(0, 48), updatedAt: Date.now(), running: true, folder: this.folders.current?.path ?? null }, ...this.chats];
    this.reply({ t: "sent", nonce, sessionId: id }, 120);
    this.reply({ t: "event", sessionId: id, event: { k: "thinking" } }, 500);
    this.reply({ t: "event", sessionId: id, event: { k: "tool", label: "Reading Settings.tsx" } }, 1100);
    window.setTimeout(() => {
      const view: PhoneQuestion = {
        id: `q${Date.now()}`,
        sessionId: id,
        questions: [{
          id: "theme",
          header: "Theme",
          multiSelect: false,
          question: "Which themes should the toggle offer?",
          options: [
            { id: "both", label: "Light and dark", description: "Two choices, the simplest toggle" },
            { id: "system", label: "Light, dark and system", description: "Follows the device by default" },
          ],
        }],
      };
      this.question = {
        view,
        then: (answer) => {
          const reply = `Going with **${answer}**. The toggle is in \`Settings.tsx\` and the tests pass.`;
          let at = 300;
          for (const word of reply.split(/(?<= )/)) { this.reply({ t: "event", sessionId: id, event: { k: "text", text: word } }, at); at += 45; }
          this.reply({ t: "event", sessionId: id, event: { k: "ended", ended: "finished" } }, at + 200);
          window.setTimeout(() => { this.chats = this.chats.map((chat) => (chat.id === id ? { ...chat, running: false, updatedAt: Date.now() } : chat)); }, at + 200);
        },
      };
      this.reply({ t: "event", sessionId: id, event: { k: "question" } }, 0);
      this.reply({ t: "question", question: view }, 60);
    }, 1800);
  }

  private reply(message: HostMessage, delay = 200): void {
    window.setTimeout(() => this.frame({ type: "from", host: "demo-host", data: JSON.stringify(message) }), delay);
  }

  private frame(value: unknown): void {
    this.emit("message", { data: JSON.stringify(value) });
  }

  private emit(type: string, event: { data?: string; code?: number }): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}
