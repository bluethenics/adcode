/**
 * Claude Code marketplaces and plugin folders, on this computer: the reading and fetching.
 *
 * A marketplace is added the way `/plugin marketplace add` takes it - `owner/repo`, a GitHub
 * link, an https link to a marketplace.json, or a folder - and its catalogue is kept in
 * `~/.adcode/plugin-marketplaces.json`, so browsing it works offline and refreshes on demand.
 *
 * Nothing is fetched until the person asks: adding a marketplace reads one JSON file, and a
 * plugin's files are downloaded only when Install is pressed. A GitHub plugin comes as the
 * repository's zip from GitHub's own API, read in memory with the capped zip reader; only the
 * plugin's own folder is kept. What the files mean is decided in `@adcode/community`.
 */
import { homedir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import {
  entryLocation, marketplaceAddress, parseClaudeMarketplace,
  type ClaudeMarketplace, type ClaudeMarketplaceEntry, type MarketplaceAddress,
} from "@adcode/community";
import { readZipDirectory, readZipEntry, safeEntryPath } from "@adcode/connect";

/** Files of one plugin: every file's bytes, and the text of the ones the converter reads. */
export interface PluginFolderFiles {
  readonly bytes: ReadonlyMap<string, Uint8Array>;
  readonly text: Readonly<Record<string, string>>;
  readonly folderName: string;
}

export interface SavedMarketplace {
  readonly name: string;
  readonly address: MarketplaceAddress;
  /** What the person typed, for the list. */
  readonly input: string;
  readonly addedAt: number;
  readonly refreshedAt: number;
  readonly catalogue: ClaudeMarketplace;
}

const MAX_MARKETPLACES = 20;
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_PLUGIN_FILES = 2_000;
const MAX_PLUGIN_BYTES = 32 * 1024 * 1024;
const TEXT_FILE = /(^|\/)(readme|license|licence)(\.[a-z]+)?$|\.(md|json|txt)$/i;

const storePath = (): string => process.env["ADCODE_MARKETPLACES_FILE"] ?? join(homedir(), ".adcode", "plugin-marketplaces.json");
const decoder = new TextDecoder("utf-8", { fatal: false });

async function load(): Promise<SavedMarketplace[]> {
  try {
    const parsed = JSON.parse(await readFile(storePath(), "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedMarketplace[]).filter((one) => typeof one?.name === "string" && Array.isArray(one?.catalogue?.plugins)).slice(0, MAX_MARKETPLACES) : [];
  } catch {
    return [];
  }
}

async function save(list: readonly SavedMarketplace[]): Promise<void> {
  const target = storePath();
  await mkdir(join(target, ".."), { recursive: true });
  await writeFile(`${target}.tmp`, JSON.stringify(list, null, 2));
  await rename(`${target}.tmp`, target);
}

/** A GET over HTTPS with a size cap, or a plain sentence about why not. */
async function fetchBytes(url: string, cap: number, what: string): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { "user-agent": "ADCode", accept: "*/*" }, redirect: "follow", signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new Error(`Could not reach ${new URL(url).host} for ${what}. Check your connection and try again.`);
  }
  if (response.status === 404) throw new Error(`${what} was not found at ${url}.`);
  if (response.status === 403 || response.status === 429) throw new Error("GitHub is limiting requests from this computer. Wait a few minutes and try again.");
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status} for ${what}.`);
  const length = Number(response.headers.get("content-length") ?? "0");
  if (length > cap) throw new Error(`${what} is larger than ${Math.round(cap / 1024 / 1024)} MB.`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > cap) throw new Error(`${what} is larger than ${Math.round(cap / 1024 / 1024)} MB.`);
  return bytes;
}

const rawGitHub = (repo: string, ref: string | null, path: string): string =>
  `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(ref ?? "HEAD")}/${path.split("/").map(encodeURIComponent).join("/")}`;

async function readCatalogue(address: MarketplaceAddress): Promise<ClaudeMarketplace> {
  if (address.kind === "folder") {
    const root = address.path.replace(/^~(?=[\\/])/, homedir());
    for (const candidate of [join(root, ".claude-plugin", "marketplace.json"), join(root, "marketplace.json")]) {
      const text = await readFile(candidate, "utf8").catch(() => null);
      if (text !== null) return parseClaudeMarketplace(text.slice(0, MAX_JSON_BYTES));
    }
    throw new Error("That folder has no .claude-plugin/marketplace.json.");
  }
  const url = address.kind === "github" ? rawGitHub(address.repo, address.ref, ".claude-plugin/marketplace.json") : address.url;
  return parseClaudeMarketplace(decoder.decode(await fetchBytes(url, MAX_JSON_BYTES, "The marketplace")));
}

export const listMarketplaces = (): Promise<SavedMarketplace[]> => load();

/** Read a marketplace and keep it. Adding one that is already there refreshes it. */
export async function addMarketplace(input: unknown): Promise<SavedMarketplace[]> {
  if (typeof input !== "string" || input.length > 2048) throw new Error("Type a marketplace: owner/repo, a GitHub link, a marketplace.json link or a folder.");
  const address = marketplaceAddress(input);
  if (address === null) throw new Error("ADCode reads marketplaces as owner/repo, a github.com link, an https link to a marketplace.json, or a folder on this computer.");
  const catalogue = await readCatalogue(address);
  const list = await load();
  const existing = list.find((one) => one.name === catalogue.name);
  if (existing === undefined && list.length >= MAX_MARKETPLACES) throw new Error(`Up to ${MAX_MARKETPLACES} marketplaces can be added. Remove one first.`);
  const now = Date.now();
  const saved: SavedMarketplace = { name: catalogue.name, address, input: input.trim(), addedAt: existing?.addedAt ?? now, refreshedAt: now, catalogue };
  await save([...list.filter((one) => one.name !== catalogue.name), saved]);
  return load();
}

export async function removeMarketplace(name: unknown): Promise<SavedMarketplace[]> {
  await save((await load()).filter((one) => one.name !== name));
  return load();
}

/** Read every marketplace again; one that cannot be reached keeps its last catalogue. */
export async function refreshMarketplaces(names?: readonly string[]): Promise<{ readonly list: SavedMarketplace[]; readonly problems: string[] }> {
  const list = await load();
  const problems: string[] = [];
  const next: SavedMarketplace[] = [];
  for (const one of list) {
    if (names !== undefined && !names.includes(one.name)) { next.push(one); continue; }
    try {
      next.push({ ...one, catalogue: await readCatalogue(one.address), refreshedAt: Date.now() });
    } catch (error) {
      problems.push(`${one.name}: ${error instanceof Error ? error.message : "could not be read"}`);
      next.push(one);
    }
  }
  await save(next);
  return { list: next, problems };
}

export async function marketplaceEntry(name: unknown, plugin: unknown): Promise<{ readonly market: SavedMarketplace; readonly entry: ClaudeMarketplaceEntry }> {
  const market = (await load()).find((one) => one.name === name);
  if (market === undefined) throw new Error("That marketplace is not added any more.");
  const entry = market.catalogue.plugins.find((one) => one.name === plugin);
  if (entry === undefined) throw new Error(`${market.name} does not list that plugin any more. Refresh the marketplace.`);
  return { market, entry };
}

/** Whether ADCode can fetch a marketplace entry, and if not, why. */
export function entryProblem(market: SavedMarketplace, entry: ClaudeMarketplaceEntry): string | null {
  const where = entryLocation(market.address, entry);
  return "problem" in where ? where.problem : null;
}

function collect(files: Map<string, Uint8Array>, path: string, bytes: Uint8Array, total: { bytes: number }): void {
  if (files.size >= MAX_PLUGIN_FILES) throw new Error(`The plugin has more than ${MAX_PLUGIN_FILES} files.`);
  total.bytes += bytes.byteLength;
  if (total.bytes > MAX_PLUGIN_BYTES) throw new Error(`The plugin is larger than ${MAX_PLUGIN_BYTES / 1024 / 1024} MB.`);
  files.set(path, bytes);
}

function asFolderFiles(bytes: Map<string, Uint8Array>, folderName: string): PluginFolderFiles {
  const text: Record<string, string> = {};
  for (const [path, content] of bytes) if (TEXT_FILE.test(path) && content.byteLength <= MAX_JSON_BYTES) text[path] = decoder.decode(content);
  return { bytes, text, folderName };
}

/** A plugin folder on this computer. Links are skipped, so nothing outside it is read. */
export async function readPluginFolder(path: string): Promise<PluginFolderFiles> {
  const root = resolve(path.replace(/^~(?=[\\/])/, homedir()));
  if (!(await stat(root).catch(() => null))?.isDirectory()) throw new Error("Choose a plugin folder.");
  const files = new Map<string, Uint8Array>();
  const total = { bytes: 0 };
  const walk = async (folder: string): Promise<void> => {
    for (const item of await readdir(folder, { withFileTypes: true })) {
      if (item.isSymbolicLink() || item.name === ".git" || item.name === "node_modules") continue;
      const absolute = join(folder, item.name);
      if (item.isDirectory()) await walk(absolute);
      else if (item.isFile()) collect(files, relative(root, absolute).split(sep).join("/"), new Uint8Array(await readFile(absolute)), total);
    }
  };
  await walk(root);
  return asFolderFiles(files, root.split(/[\\/]/).pop() ?? "plugin");
}

/** One folder of a GitHub repository, from the repository's zip. */
async function readGitHubFolder(repo: string, ref: string | null, path: string): Promise<PluginFolderFiles> {
  const archive = await fetchBytes(`https://api.github.com/repos/${repo}/zipball${ref === null ? "" : `/${encodeURIComponent(ref)}`}`, MAX_ARCHIVE_BYTES, `${repo}'s files`);
  const prefix = path === "" ? "" : `${path.replace(/\/+$/, "")}/`;
  const files = new Map<string, Uint8Array>();
  const total = { bytes: 0 };
  for (const entry of readZipDirectory(archive)) {
    if (entry.directory) continue;
    // GitHub wraps everything in one top folder named after the commit.
    const inside = entry.name.split("/").slice(1).join("/");
    if (inside === "" || !inside.startsWith(prefix)) continue;
    const local = safeEntryPath(inside.slice(prefix.length));
    collect(files, local, readZipEntry(archive, entry), total);
  }
  if (files.size === 0) throw new Error(`${repo} has no folder ${path || "(root)"}.`);
  return asFolderFiles(files, (path.split("/").pop() || repo.split("/")[1]) ?? "plugin");
}

/** The files of one marketplace plugin, fetched or read now. */
export async function fetchEntryFiles(market: SavedMarketplace, entry: ClaudeMarketplaceEntry): Promise<PluginFolderFiles> {
  const where = entryLocation(market.address, entry);
  if ("problem" in where) throw new Error(where.problem);
  if ("folder" in where) {
    const root = resolve(where.folder.replace(/^~(?=[\\/])/, homedir()));
    const target = resolve(root, ...where.path.split("/").filter(Boolean));
    if (target !== root && !target.startsWith(root + sep)) throw new Error("That plugin points outside its marketplace.");
    return readPluginFolder(target);
  }
  return readGitHubFolder(where.repo, where.ref, where.path);
}
