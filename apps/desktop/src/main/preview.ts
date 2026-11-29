/**
 * One preview per project, two engines each.
 *
 * `liveServer.ts` serves a folder. `devServer.ts` runs the project's own dev script. This
 * decides which one a given folder wants, keeps at most one of them alive for that folder, and
 * gives the renderer a single status to render regardless of which is behind it.
 *
 * Until 30 November 2026 there was one preview for the whole app. Two projects open in two
 * windows - or a chat working in one project while you looked at another - took turns killing
 * each other's server, and every window was told about whichever started last, so a preview
 * showed the other project's pages or closed itself. Now each project folder has its own slot:
 * its own server on its own port, its own output and its own status, and every status names
 * the folder it belongs to so a window can ignore the others'.
 *
 * The choice of engine is automatic and overridable, in that order. Automatic because a
 * beginner should not have to know the difference to press play; overridable because the
 * detection is a guess, and a guess the user cannot correct is worse than no guess at all.
 */
import { createLiveServer, type LiveServer } from "./liveServer.ts";
import { createDevServer, detectProject, type DevServer } from "./devServer.ts";
import { stripAnsi } from "./devCommand.ts";
import type { PreviewMode, PreviewProject, PreviewStatus } from "../shared/api.ts";

export interface PreviewEvents {
  readonly onStatus: (status: PreviewStatus) => void;
  /** A chunk of a dev server's output, and the project folder it came from. */
  readonly onOutput: (chunk: string, root: string) => void;
}

/**
 * Previews kept running at once. Each dev server is a real process with a compiler behind it;
 * past this many, starting another stops the one used longest ago.
 */
export const MAX_PREVIEWS = 6;

interface Slot {
  readonly root: string;
  mode: PreviewMode;
  readonly dev: DevServer;
  readonly live: LiveServer;
  usedAt: number;
}

const slots = new Map<string, Slot>();

/** The same folder written two ways (a trailing slash, another case on Windows) is one preview. */
export function previewKey(root: string, platform: string = process.platform): string {
  const trimmed = root.replace(/[\\/]+$/, "").replace(/\\/g, "/");
  return platform === "win32" || platform === "darwin" ? trimmed.toLowerCase() : trimmed;
}

/** Whether two folder paths name the same project. */
export function sameProject(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && previewKey(a) === previewKey(b);
}

const stopped = (root: string | null): PreviewStatus => ({ running: false, url: null, root, error: null, mode: "static", label: null, starting: false });

/** Every status leaves here naming its folder - also a stopped or failed one - so no window mistakes it for its own. */
const owned = (status: PreviewStatus, root: string): PreviewStatus => (status.root === root ? status : { ...status, root });

function slotFor(root: string): Slot {
  const key = previewKey(root);
  let slot = slots.get(key);
  if (slot === undefined) {
    slot = { root, mode: "static", dev: createDevServer(), live: createLiveServer(), usedAt: Date.now() };
    slots.set(key, slot);
  }
  return slot;
}

function slotStatus(slot: Slot): PreviewStatus {
  return owned(slot.mode === "project" ? slot.dev.status() : slot.live.status(), slot.root);
}

/** This project's preview, or a stopped one naming it. */
export function previewStatus(root: string | null): PreviewStatus {
  if (root === null) return stopped(null);
  const slot = slots.get(previewKey(root));
  return slot === undefined ? stopped(root) : slotStatus(slot);
}

/** Every preview running or starting, one per project. */
export function runningPreviews(): PreviewStatus[] {
  return [...slots.values()].map(slotStatus).filter((status) => status.running || status.starting);
}

/**
 * This project's dev server output. Colour is stripped here, on the way out.
 *
 * The renderer shows this in a plain `<pre>`, and there is exactly one ANSI implementation
 * in this codebase - a second one in the renderer would drift from this one and the drift
 * would show up as escape codes on screen.
 */
export function previewLog(root: string | null): string {
  if (root === null) return "";
  const slot = slots.get(previewKey(root));
  return slot?.mode === "project" ? stripAnsi(slot.dev.log()) : "";
}

export async function detectPreviewProject(root: string | null): Promise<PreviewProject | null> {
  const command = await detectProject(root);
  return command === null ? null : { label: command.label };
}

/** Past MAX_PREVIEWS, the previews used longest ago stop, and say so to whoever shows them. */
async function makeRoom(keep: Slot, events: PreviewEvents): Promise<void> {
  const live = [...slots.values()].filter((slot) => slot !== keep && (slotStatus(slot).running || slotStatus(slot).starting));
  live.sort((a, b) => a.usedAt - b.usedAt);
  while (live.length >= MAX_PREVIEWS) {
    const oldest = live.shift()!;
    await oldest.dev.stop();
    await oldest.live.stop();
    events.onStatus({ ...stopped(oldest.root), error: `Stopped to make room: ADCode keeps ${MAX_PREVIEWS} previews running at most. Press Preview to start it again.` });
  }
}

/**
 * Start this project's preview. Another project's preview is never touched.
 *
 * With no mode, a **recognised framework** wins and nothing else does. Two failure modes
 * are being balanced, and the line falls between them:
 *
 * - Serving a Vite or Next project as static files shows the user their unbuilt
 *   `index.html` - a shell containing one `<script type="module">` that resolves to
 *   nothing. It renders as a blank page with no error anywhere, which is the worst outcome
 *   available. So when a framework config is present, running the dev server is automatic.
 * - Running whatever a project happens to call `dev` is not the same promise. ADCode's own
 *   `dev` script launches Electron and serves no page; other projects' start databases,
 *   watchers, or full builds. Pressing "preview" must not mean "execute an arbitrary
 *   command", so a bare `dev` script is offered in the bar and never started unasked.
 */
export async function startPreview(root: string | null, requested: PreviewMode | undefined, events: PreviewEvents): Promise<PreviewStatus> {
  if (root === null) return { ...stopped(null), error: "Open a folder first - there is nothing to preview yet." };
  const slot = slotFor(root);
  slot.usedAt = Date.now();
  await stopSlot(slot);
  await makeRoom(slot, events);

  const detected = requested === undefined ? await detectProject(root) : null;
  const mode = requested ?? (detected?.framework == null ? "static" : "project");
  slot.mode = mode;

  if (mode === "project") {
    return owned(await slot.dev.start(root, {
      onOutput: (chunk) => events.onOutput(chunk, slot.root),
      onStatus: (status) => events.onStatus(owned(status, slot.root)),
    }), slot.root);
  }
  return owned(await slot.live.start(root), slot.root);
}

/**
 * Both engines, unconditionally. `mode` says which one should be running, and stopping only
 * that one trusts a variable to be right about a subprocess - which is how a dev server
 * survives a mode switch and keeps the port for the rest of the session.
 */
async function stopSlot(slot: Slot): Promise<void> {
  await slot.dev.stop();
  await slot.live.stop();
}

/** Stop this project's preview, and only it. */
export async function stopPreview(root: string | null): Promise<PreviewStatus> {
  if (root === null) return stopped(null);
  const slot = slots.get(previewKey(root));
  if (slot !== undefined) {
    await stopSlot(slot);
    slots.delete(previewKey(root));
  }
  return stopped(root);
}

/** Every project's preview: the app is quitting. */
export async function stopAllPreviews(): Promise<void> {
  const all = [...slots.values()];
  slots.clear();
  await Promise.all(all.map(stopSlot));
}
