// oxlint-disable effecttsgo/node-builtin-import -- Tests start a stand-in helper process and read what it was asked.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { HelperLaunch } from "./WindowsComputerHelper.ts";

/**
 * Speaks the helper's protocol without touching the desktop. FAKE_MODE picks a behavior;
 * every request is appended to FAKE_LOG with the process id that received it.
 */
const FAKE_HELPER = String.raw`
const fs = require("node:fs");
const readline = require("node:readline");
const mode = process.env.FAKE_MODE || "";
const log = process.env.FAKE_LOG;
const write = (value) => process.stdout.write(JSON.stringify(value) + "\n");
const notepad = { id: 2, title: "Untitled - Notepad", app: "Notepad", x: 100, y: 50, width: 800, height: 600, foreground: mode !== "adcode-front" };
const adcode = { id: 1, title: "ADCode", app: "ADCode", x: 0, y: 0, width: 1920, height: 1080, foreground: mode === "adcode-front", adcode: true };
if (mode === "no-hello") {
  process.stderr.write("Cannot add type. Definition of new types is not supported in this language mode.");
  process.exit(1);
}
write({ id: null, ok: true, result: { version: "1", pid: process.pid } });
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const request = JSON.parse(line);
  if (log) fs.appendFileSync(log, JSON.stringify({ pid: process.pid, op: request.op, args: request.args }) + "\n");
  if (request.op === "exit") process.exit(0);
  const reply = (result) => write({ id: request.id, ok: true, result });
  const refuse = (code, message) => write({ id: request.id, ok: false, code, message });
  switch (request.op) {
    case "windows": return reply({ windows: [adcode, notepad] });
    case "tree":
      if (mode === "adcode-front" && request.args.window === undefined) return refuse("own_window", "That is ADCode's own window.");
      return reply({ window: notepad, tree: "- document \"Text editor\" [ref=e1]", refs: 5 });
    case "screenshot":
      return reply({ mimeType: "image/jpeg", data: "AAAA", width: 1280, height: 720, x: 0, y: 0, sourceWidth: 1920, sourceHeight: 1080, display: { index: 0 } });
    case "act":
      if (mode === "hang-act") return;
      if (mode === "made-up-code") return refuse("brand_new_code", "Something new.");
      return reply({ method: "mouse", foreground: notepad });
    default:
      return reply({});
  }
});
`;

export interface FakeHelper {
  readonly launch: () => Promise<HelperLaunch>;
  /** Every request the fake helpers received, oldest first. */
  readonly requests: () => ReadonlyArray<{
    readonly pid: number;
    readonly op: string;
    readonly args: Readonly<Record<string, unknown>>;
  }>;
  readonly cleanup: () => void;
}

export const fakeHelper = (mode = ""): FakeHelper => {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "adcode-computer-"));
  const log = NodePath.join(directory, "requests.ndjson");
  return {
    launch: async () => ({
      command: process.execPath,
      args: ["-e", FAKE_HELPER],
      env: { ...process.env, FAKE_MODE: mode, FAKE_LOG: log },
    }),
    requests: () =>
      NodeFS.existsSync(log)
        ? NodeFS.readFileSync(log, "utf8")
            .split("\n")
            .filter((line) => line.length > 0)
            .map((line) => JSON.parse(line))
        : [],
    cleanup: () => NodeFS.rmSync(directory, { recursive: true, force: true, maxRetries: 5 }),
  };
};
