#!/usr/bin/env node
/**
 * Turn `packages/help` into the website's bundled documentation.
 *
 * Every feature in ADCode already carries an explanation - the text behind each `?` in
 * settings, and behind Help → Feature Guide. This writes the same text into the marketing
 * site so `/docs` documents the whole product on day one, before an admin has written a
 * single page, and so a search engine or an answer engine has something to find.
 *
 * A generated file rather than an import. The website does not compile the desktop app's
 * packages: they reach for `@adcode/settings`, they assume this repository's `.ts`-suffixed
 * import style, and none of that belongs in a Next bundle. This is the same arrangement as
 * `packages/ai/src/catalogueSnapshot.ts` and it is committed for the same reason - the
 * output is reviewable, diffable, and needs no build step to be correct.
 *
 * `packages/help/test/docsSeed.test.ts` regenerates it and fails if the committed copy has
 * drifted, so the two cannot quietly disagree.
 *
 *   node scripts/docs-seed.mjs           # write the seed
 *   node scripts/docs-seed.mjs --check   # exit 1 if the committed copy is stale
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "apps", "web", "src", "lib", "docsSeed.ts");
const GUIDE_OUT = join(ROOT, "docs", "features", "complete-feature-guide.md");

/**
 * Read a source file with its line endings normalised.
 *
 * Every pattern below is written against LF. On a Windows checkout with `core.autocrlf`
 * on, these files arrive with CRLF and each one silently matches nothing - which wrote an
 * empty seed rather than failing. The comparison at the bottom already normalised for the
 * same reason; the input needs it just as much.
 */
const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

/**
 * The help entries, read out of the source rather than imported.
 *
 * A regex over TypeScript is usually the wrong tool. It is the right one here because the
 * alternative is a build step that transpiles a package so a *content* file can be
 * generated, and because the shape being read is one this repository controls and a test
 * pins: entries are object literals with double-quoted string fields, and `packages/help`
 * has a test asserting every setting has one.
 */
function readEntries() {
  const dir = join(ROOT, "packages", "help", "src", "entries");
  const index = read(join(dir, "index.ts"));

  const files = [...index.matchAll(/from "\.\/([a-zA-Z]+)\.ts"/g)].map((m) => m[1]);
  const entries = [];

  for (const file of files) {
    const source = read(join(dir, `${file}.ts`));
    let count = 0;

    // Each entry is a `{ ... }` at one indent level inside the exported array.
    for (const block of source.matchAll(/\n  \{\n([\s\S]*?)\n  \},/g)) {
      count += 1;
      const body = block[1];

      const field = (name) => {
        // `(?:^|\n)` rather than `\n`: the first field of a block has no newline before it.
        const match = new RegExp(`(?:^|\\n)\\s*${name}:\\s*\\n?\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(body);
        return match === null ? null : match[1].replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      };

      const list = (name) => {
        const match = new RegExp(`${name}:\\s*\\[([^\\]]*)\\]`).exec(body);
        if (match === null) return [];
        return [...match[1].matchAll(/"([^"]+)"/g)].map((one) => one[1]);
      };

      const id = field("id");
      const title = field("title");
      const plain = field("plain");
      const why = field("why");
      const how = field("how");
      const group = field("group");

      if (id === null || title === null || plain === null || why === null || how === null) {
        throw new Error(`entries/${file}.ts: an entry is missing a required field (id ${String(id)})`);
      }

      entries.push({
        id,
        title,
        plain,
        why,
        how,
        group: group ?? file,
        settingIds: list("settingIds"),
        related: list("related"),
        shortcut: field("shortcut"),
      });
    }

    // A file that parses to zero entries almost certainly changed shape (single quotes,
    // different indent, new literal style) rather than becoming empty. Fail loudly instead
    // of writing a seed silently missing those routes.
    if (count === 0) {
      throw new Error(`entries/${file}.ts: parsed 0 entries - the source shape has changed`);
    }
  }

  // Reading source with regexes fails by matching nothing, which looks exactly like a
  // package with no entries in it. Refuse to write an empty catalogue over a full one.
  if (entries.length === 0) {
    throw new Error(`no help entries found in ${dir} - the source shape has changed`);
  }

  return entries;
}

/**
 * Read direct command routes and extra search language that cannot be inferred from a
 * setting. The deliberately small literal in `features.ts` also powers the desktop.
 */
function readMetadata() {
  const source = read(join(ROOT, "packages", "help", "src", "features.ts"));
  const result = new Map();

  /*
   * A label may contain an apostrophe ("Open the project's rules") and an argument an
   * escaped quote, so each is read up to its own closing quote rather than to any quote
   * character. The earlier `[^"']+` form matched none of those and dropped the whole
   * call silently - a route missing from the seed with nothing failing.
   */
  const literal = `(?:"((?:[^"\\\\]|\\\\.)*)"|'((?:[^'\\\\]|\\\\.)*)')`;
  const callPattern = new RegExp(`command\\(\\s*${literal}\\s*,\\s*${literal}\\s*\\)`, "g");
  const unquote = (text) => text.replace(/\\(["'\\])/g, "$1");
  let readCalls = 0;

  for (const block of source.matchAll(/\n  ["']([^"']+)["']: \{\n([\s\S]*?)\n  \},/g)) {
    const id = block[1];
    const body = block[2];
    const actions = [...body.matchAll(callPattern)].map((match) => {
      readCalls += 1;
      return {
        command: unquote(match[1] ?? match[2]),
        label: unquote(match[3] ?? match[4]),
      };
    });
    const keywordsBlock = /keywords:\s*\[([^\]]*)\]/.exec(body)?.[1] ?? "";
    const keywords = [...keywordsBlock.matchAll(/["']([^"']+)["']/g)].map((match) => match[1]);
    result.set(id, { actions, keywords });
  }

  // Counted over the whole file rather than per block: a call the pattern cannot read
  // still counts, wherever it sits, and a call the block pattern never reached counts too.
  const callsInSource = [...source.matchAll(/command\(\s*["']/g)].length;
  if (readCalls !== callsInSource) {
    throw new Error(
      `features.ts: read ${readCalls} command routes but the file holds ${callsInSource} command(...) calls - one call's shape was not read`,
    );
  }

  if (result.size === 0) {
    throw new Error("no feature metadata found in features.ts - the source shape has changed");
  }

  return result;
}

/**
 * Which settings are a plain on/off switch.
 *
 * `features.ts` turns every boolean setting into a "Turn on or off" action so a reader can
 * flip it where they found it. That route belongs in the docs too, and the only way to tell
 * a boolean from an enum here is to read the schema the same way everything else in this
 * file reads source - by regex, over a shape this repository controls and a test pins.
 */
function readBooleanSettings() {
  const source = read(join(ROOT, "packages", "settings", "src", "index.ts"));
  const ids = new Set([...source.matchAll(/(?:^|[^a-zA-Z])bool\(\s*"([^"]+)"/g)].map((match) => match[1]));

  if (ids.size === 0) {
    throw new Error("no boolean settings found in packages/settings - the source shape has changed");
  }

  return ids;
}

/** What each group is called on the website, and the order the sidebar shows them in. */
const GROUP_TITLES = {
  editing: "Editing",
  navigation: "Finding your way",
  formatting: "Formatting",
  structure: "Understanding a project",
  language: "Languages",
  ai: "The assistant",
  git: "Git",
  session: "Your session",
  workbench: "The workbench",
  appearance: "Appearance",
  account: "Account",
  gestures: "Files and gestures",
  ads: "Ads and earnings",
  updates: "Updates",
  privacy: "Privacy",
};

const ORDER = Object.keys(GROUP_TITLES);

/** A URL-safe slug from an entry id: `adcode.editing.formatOnSave` -> `editing-format-on-save`. */
function slugFor(id) {
  return id
    .replace(/^adcode\./, "")
    .replace(/\./g, "-")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

const quote = (text) => JSON.stringify(text);

const unique = (items) => [...new Set(items)];

function accessFor(entry, metadata, booleanSettings) {
  return unique([
    `All Features → ${entry.title}`,
    ...metadata.actions.map((action) => `${action.label} (command:${action.command})`),
    ...entry.settingIds
      .filter((settingId) => booleanSettings.has(settingId))
      .map((settingId) => `Turn on or off (setting:${settingId})`),
    ...entry.settingIds.map((settingId) => `Settings → ${settingId}`),
    ...(entry.shortcut === null ? [] : [`Keyboard → ${entry.shortcut}`]),
  ]);
}

/** Turn catalogue routes into the labels a person sees in ADCode. */
function publicAccessFor(entry, metadata, booleanSettings) {
  return unique(
    accessFor(entry, metadata, booleanSettings)
      .filter((route) => !/^Developer tools\b/i.test(route))
      .map((route) =>
        route
          .replace(/\s+\((?:command|setting):[^)]+\)/gi, "")
          .replace(/Settings\s*→\s*adcode\.[a-z0-9_.-]+/gi, "Settings")
          .replace(/CmdOrCtrl/gi, "Ctrl/Cmd"),
      ),
  );
}

function render(entries, metadataById, booleanSettings) {
  const known = entries.filter((entry) => ORDER.includes(entry.group));
  const bySlug = new Map(known.map((entry) => [entry.id, slugFor(entry.id)]));

  const sorted = [...known].sort((a, b) => {
    const group = ORDER.indexOf(a.group) - ORDER.indexOf(b.group);
    return group !== 0 ? group : a.title.localeCompare(b.title);
  });

  const rows = sorted
    .map((entry) => {
      const metadata = metadataById.get(entry.id) ?? { actions: [], keywords: [] };
      const related = entry.related
        .map((id) => bySlug.get(id))
        .filter((slug) => slug !== undefined);
      const keywords = unique([entry.title, GROUP_TITLES[entry.group], ...metadata.keywords]);
      const access = accessFor(entry, metadata, booleanSettings);

      return `  {
    slug: ${quote(slugFor(entry.id))},
    title: ${quote(entry.title)},
    section: ${quote(GROUP_TITLES[entry.group])},
    description: ${quote(entry.plain)},
    why: ${quote(entry.why)},
    how: ${quote(entry.how)},${entry.shortcut === null ? "" : `\n    shortcut: ${quote(entry.shortcut)},`}
    keywords: [${keywords.map(quote).join(", ")}],
    access: [${access.map(quote).join(", ")}],
    related: [${related.map(quote).join(", ")}],
  },`;
    })
    .join("\n");

  /*
   * The authored sections lead, then the generated reference.
   *
   * `docsBySection` puts any section it does not recognise after the ones it does, in
   * alphabetical order - which filed the getting-started guide and the essays *below*
   * fifty-odd generated feature pages. Somebody arriving from a search result wants the
   * writing, so the writing goes first. These titles carry no seeded pages of their own;
   * they are the homes the posts in `posts.ts` are filed under.
   */
  const authored = ["Start here", "ADCode 3", "How ADCode works", "Earning and advertising", "Comparisons"]
    .map((title) => `  ${quote(title)},`)
    .join("\n");

  const sections = ORDER.filter((group) => sorted.some((entry) => entry.group === group))
    .map((group) => `  ${quote(GROUP_TITLES[group])},`)
    .join("\n");

  return `/**
 * Every feature ADCode has, explained.
 *
 * GENERATED by \`node scripts/docs-seed.mjs\` from \`packages/help\` - the same text that sits
 * behind each \`?\` in the editor's settings and behind Help → Feature Guide. Do not edit this
 * file; edit the help entries and regenerate. \`packages/help/test/docsSeed.test.ts\` fails if
 * the two drift apart.
 *
 * It exists so \`/docs\` documents the whole product before an admin has written anything,
 * and so there is one description of each feature rather than two that disagree.
 */

export interface DocSeed {
  readonly slug: string;
  readonly title: string;
  readonly section: string;
  /** One sentence, plain enough for a child. */
  readonly description: string;
  readonly why: string;
  readonly how: string;
  readonly shortcut?: string;
  /** Terms accepted by the desktop Universal Search for this feature. */
  readonly keywords: readonly string[];
  /** Safe routes a person can use to reach the feature. */
  readonly access: readonly string[];
  readonly related: readonly string[];
}

/** The sidebar order. The authored writing first, then the generated reference. */
export const DOC_SECTIONS: readonly string[] = [
${authored}
${sections}
];

export const DOC_SEED: readonly DocSeed[] = [
${rows}
];
`;
}

function guideShortcut(shortcut) {
  return shortcut.replaceAll("CmdOrCtrl", "Ctrl/Cmd");
}

function renderGuide(entries, metadataById, booleanSettings) {
  const sorted = [...entries].sort((a, b) => {
    const group = ORDER.indexOf(a.group) - ORDER.indexOf(b.group);
    return group !== 0 ? group : a.title.localeCompare(b.title);
  });

  const inventory = ORDER.filter((group) => sorted.some((entry) => entry.group === group))
    .map((group) => {
      const features = sorted
        .filter((entry) => entry.group === group)
        .map((entry) => {
          const metadata = metadataById.get(entry.id) ?? { actions: [], keywords: [] };
          const routes = publicAccessFor(entry, metadata, booleanSettings);
          return `<!-- feature:${entry.id} -->
### ${entry.title}

${entry.plain}

Why use it: ${entry.why}

How to use it: ${entry.how}

Access: ${routes.map((route) => `\`${route}\``).join("; ")}.
`;
        })
        .join("\n");
      return `## ${GROUP_TITLES[group]}\n\n${features}`;
    })
    .join("\n");

  const shortcuts = entries
    .filter((entry) => entry.shortcut !== null)
    .map((entry) => `- ${entry.title}: \`${guideShortcut(entry.shortcut)}\``)
    .join("\n");

  return `# Complete ADCode feature guide

This guide explains every item in ADCode's **All Features** library: what it does, when it
helps, and where to find it. You can also search for any of these features from Universal
Search in the title bar or from Help → Feature Guide.

## Find and open anything

- Open **All Features** with the four-cell icon below Earnings or with **View → All
  Features**.
- Use the title-bar **Universal Search** when you know what you want but not where it
  lives. It searches features, actions, files, recent projects, and workspace symbols.
  Start with \`>\` to favour actions.
- Use **Quick Open** (\`Ctrl+P\`) when you only want a file.
- Use the **Command Palette** (\`Ctrl+Shift+P\`) when you only want a command.
- Use **Symbol Search** (\`Ctrl+T\`) when you only want a function, class, or symbol.
- Use project **Content Search** (\`Ctrl+Shift+F\`) when you want text inside files.

Search results are grouped by kind and update as you type, so the list always matches your
latest query.

## Use the Feature Library

1. Open **All Features** using the icon, View menu, Feature Guide, or Universal Search.
2. Type a goal such as “multiple AI”, “format on save”, or “preview phone”.
3. Filter by category if you want to browse instead of search.
4. Select **Open**, **Search**, **Connect**, **Schedule**, or the Settings route shown on the
   card.
5. Select the \`?\` explanation for **What it does**, **Why use it**, and **How to use it**.

## AI work without giving up normal coding

AI features are optional. Files, menus, editor shortcuts, terminals, source control,
debugging, and extensions continue to work normally without connecting a model.

- **Apply automatically** is the default: the assistant edits your files as it works, and
  each turn that changed files gets an **Undo** card in the conversation that puts them back.
- **Team** can divide one goal among multiple AI roles. ADCode shows the shared goal,
  ownership, trace, token use, and each proposed change instead of hiding parallel work.
- **Review every change** is one click away in the chat's approval menu. Edits are staged in
  an isolated copy of the project, and when the turn ends one card offers **Apply all
  changes** or **Discard** - nothing reaches the working project until you apply.
- **Scheduled messages** are delivered only while ADCode is open. Built-in chat is always
  supported; terminal delivery requires a visibly waiting compatible agent and a one-time
  permission. Missed one-time messages wait for you to choose **Run now**.
- **Auto-continuation** resumes a paused supported agent only under the configured limits.
  It never bypasses provider usage limits, token budgets, approvals, or a closed ADCode
  window.
- **Trace and review** show requests, tool activity, file changes, costs, pauses, and errors.
  Secrets stay in the operating system credential store, and every AI change to the real
  project can be undone or, in Review mode, waits for the user to apply it.

Read [AI workspaces and automation](./ai-workspaces.md) for the end-to-end workflow and
[AI workspace security](../architecture/ai-workspace-security.md) for the trust boundary,
privacy rules, validation, and rollback guarantees.

## Keyboard routes

On macOS, use Command where a shortcut below says Ctrl.

${shortcuts}

# Feature inventory

Every item below is also a searchable card in **All Features**. Use the matching menu,
button, or shortcut shown for each feature.

${inventory}`;
}

const entries = readEntries();
const metadata = readMetadata();
const booleanSettings = readBooleanSettings();

// A command belongs to exactly one feature, and a feature the docs cannot reach is a
// feature that does not exist. Fail loudly instead of writing a seed missing routes.
{
  const entryIds = new Set(entries.map((entry) => entry.id));
  const orphanMetadata = [...metadata.keys()].filter((id) => !entryIds.has(id));
  if (orphanMetadata.length > 0) {
    throw new Error(`features.ts metadata without a help entry: ${orphanMetadata.join(", ")}`);
  }
  const unknownGroups = [...new Set(entries.map((entry) => entry.group))].filter(
    (group) => !ORDER.includes(group),
  );
  if (unknownGroups.length > 0) {
    throw new Error(`help entries with an unknown group (missing from GROUP_TITLES): ${unknownGroups.join(", ")}`);
  }
}
const rendered = render(entries, metadata, booleanSettings);
const renderedGuide = renderGuide(entries, metadata, booleanSettings);

if (process.argv.includes("--check")) {
  let existing = "";
  try {
    existing = readFileSync(OUT, "utf8");
  } catch {
    existing = "";
  }

  if (existing.replace(/\r\n/g, "\n") !== rendered) {
    console.error("apps/web/src/lib/docsSeed.ts is stale. Run: node scripts/docs-seed.mjs");
    process.exitCode = 1;
  } else {
    console.log("docsSeed.ts is up to date.");
  }

  let existingGuide = "";
  try {
    existingGuide = readFileSync(GUIDE_OUT, "utf8");
  } catch {
    existingGuide = "";
  }

  if (existingGuide.replace(/\r\n/g, "\n") !== renderedGuide) {
    console.error("docs/features/complete-feature-guide.md is stale. Run: node scripts/docs-seed.mjs");
    process.exitCode = 1;
  } else {
    console.log("complete-feature-guide.md is up to date.");
  }
} else {
  writeFileSync(OUT, rendered, "utf8");
  writeFileSync(GUIDE_OUT, renderedGuide, "utf8");
  console.log(`Wrote ${OUT}`);
  console.log(`Wrote ${GUIDE_OUT}`);
}
