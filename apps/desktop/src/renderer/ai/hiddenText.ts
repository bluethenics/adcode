/**
 * Hidden characters in a prompt: found, taken out, and said out loud.
 *
 * Text copied from a web page, an issue or a chat message can carry characters that draw
 * nothing on screen but still reach the model: Unicode tag characters that spell out a
 * second, invisible instruction ("ASCII smuggling"), runs of variation selectors that
 * encode bytes behind an emoji, zero-width spaces, and direction controls that make text
 * read differently from how it looks. The person sees a harmless prompt; the model reads
 * the hidden one too. The idea comes from T3 Code (MIT), which strips such characters from
 * prompt links and warns; this is ADCode's own implementation, applied to everything that
 * goes through the composer.
 *
 * What stays: the same code points do real work in emoji and in some scripts, and removing
 * them there would break text people meant to send. A zero-width joiner inside a family
 * emoji, the tag sequence of a subdivision flag, a zero-width non-joiner in Persian or
 * Hindi, a variation selector after a Han character and direction controls in Arabic or
 * Hebrew text are all kept.
 *
 * Plain TypeScript: no DOM, so the rules are tested without a window.
 */

export type HiddenKind = "tag" | "variation" | "zero-width" | "direction";

export interface HiddenTextResult {
  /** The text with the hidden characters taken out. */
  readonly text: string;
  /** How many code points were removed. */
  readonly removed: number;
  /** Which kinds were found, in a fixed order. */
  readonly kinds: readonly HiddenKind[];
  /** What tag characters or variation-selector runs spelled out, when they spelled anything. */
  readonly hiddenMessage: string;
}

const KIND_ORDER: readonly HiddenKind[] = ["tag", "variation", "zero-width", "direction"];

const BLACK_FLAG = 0x1f3f4;
const CANCEL_TAG = 0xe007f;
const PICTOGRAPH = /\p{Extended_Pictographic}/u;
const HAN = /\p{Script=Han}/u;
const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]|\p{Script=Hebrew}|\p{Script=Arabic}|\p{Script=Syriac}|\p{Script=Thaana}/u;

const isTag = (cp: number): boolean => cp >= 0xe0000 && cp <= 0xe007f;
const isBasicSelector = (cp: number): boolean => cp >= 0xfe00 && cp <= 0xfe0f;
const isSupplementSelector = (cp: number): boolean => cp >= 0xe0100 && cp <= 0xe01ef;
const isSelector = (cp: number): boolean => isBasicSelector(cp) || isSupplementSelector(cp);
const isSkinTone = (cp: number): boolean => cp >= 0x1f3fb && cp <= 0x1f3ff;
/** Embedding, override and isolate controls: the ones "Trojan Source" uses. */
const isDirection = (cp: number): boolean => (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069);
/** Never meant to be in a prompt: word joiner, invisible operators, Mongolian vowel separator, BOM. */
const isAlwaysInvisible = (cp: number): boolean => cp === 0x2060 || (cp >= 0x2061 && cp <= 0x2064) || cp === 0x180e || cp === 0xfeff;
/** Zero-width space, non-joiner and joiner: real work in some scripts and in emoji. */
const isJoinerLike = (cp: number): boolean => cp === 0x200b || cp === 0x200c || cp === 0x200d;

/** Built in slices: a spread of a whole big paste would overflow the argument limit. */
function fromCodePoints(cps: readonly number[]): string {
  let out = "";
  for (let at = 0; at < cps.length; at += 8_192) out += String.fromCodePoint(...cps.slice(at, at + 8_192));
  return out;
}

const charOf = (cp: number | undefined): string => (cp === undefined ? "" : String.fromCodePoint(cp));

/** A neighbour that makes a zero-width character plausible: a letter or mark outside ASCII, or a pictograph. */
function meaningfulNeighbour(cp: number | undefined): boolean {
  if (cp === undefined || cp < 0x80) return false;
  if (isSelector(cp) || isSkinTone(cp)) return true;
  const ch = charOf(cp);
  return PICTOGRAPH.test(ch) || /[\p{L}\p{M}]/u.test(ch);
}

/** Bytes a variation-selector run encodes: FE00-FE0F are 0-15, E0100-E01EF are 16-255. */
function selectorByte(cp: number): number {
  return isBasicSelector(cp) ? cp - 0xfe00 : cp - 0xe0100 + 16;
}

function decodeBytes(bytes: readonly number[]): string {
  if (bytes.length === 0) return "";
  return new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(bytes));
}

/** Keep only what reads as text: a decoded run of noise is not a message. */
function readable(text: string): string {
  const cleaned = text.replace(/[^\P{C}\n\t]/gu, "").trim();
  return /[\p{L}\p{N}]/u.test(cleaned) ? cleaned : "";
}

/** Any code point this module might remove; most text has none and returns at once. */
const CANDIDATE = /[​-‍‪-‮⁠-⁤⁦-⁩᠎︀-️﻿]|[\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]/u;

export function stripHiddenText(input: string): HiddenTextResult {
  if (!CANDIDATE.test(input)) return { text: input, removed: 0, kinds: [], hiddenMessage: "" };
  const cps = Array.from(input, (ch) => ch.codePointAt(0)!);
  const keepDirection = RTL.test(input);
  const kept: number[] = [];
  const found = new Set<HiddenKind>();
  const messages: string[] = [];
  let removed = 0;
  let tagText = "";
  let selectorBytes: number[] = [];

  const flushTags = (): void => {
    if (tagText.length > 0) messages.push(tagText);
    tagText = "";
  };
  const flushSelectors = (): void => {
    const decoded = decodeBytes(selectorBytes);
    if (decoded.length > 0) messages.push(decoded);
    selectorBytes = [];
  };

  for (let i = 0; i < cps.length; i += 1) {
    const cp = cps[i]!;

    if (isTag(cp)) {
      // A subdivision flag: black flag, tag letters, cancel tag. Kept whole.
      if (cp !== CANCEL_TAG && kept[kept.length - 1] === BLACK_FLAG) {
        let end = i;
        while (end < cps.length && isTag(cps[end]!) && cps[end] !== CANCEL_TAG) end += 1;
        if (end < cps.length && cps[end] === CANCEL_TAG && end - i >= 2 && end - i <= 6) {
          for (let j = i; j <= end; j += 1) kept.push(cps[j]!);
          i = end;
          continue;
        }
      }
      found.add("tag");
      removed += 1;
      if (cp >= 0xe0020 && cp <= 0xe007e) tagText += String.fromCodePoint(cp - 0xe0000);
      continue;
    }
    flushTags();

    if (isSelector(cp)) {
      const previous = kept[kept.length - 1];
      const afterSelector = i > 0 && isSelector(cps[i - 1]!);
      const legitimate = previous !== undefined && !afterSelector && !isSelector(previous)
        && (isBasicSelector(cp) || HAN.test(charOf(previous)))
        && !(i + 1 < cps.length && isSelector(cps[i + 1]!));
      if (legitimate) {
        kept.push(cp);
        continue;
      }
      found.add("variation");
      removed += 1;
      selectorBytes.push(selectorByte(cp));
      continue;
    }
    flushSelectors();

    if (isAlwaysInvisible(cp)) {
      found.add("zero-width");
      removed += 1;
      continue;
    }

    if (isJoinerLike(cp)) {
      const previous = kept[kept.length - 1];
      const next = cps[i + 1];
      const joinsEmoji = cp === 0x200d && previous !== undefined && next !== undefined
        && (PICTOGRAPH.test(charOf(previous)) || isBasicSelector(previous) || isSkinTone(previous))
        && PICTOGRAPH.test(charOf(next));
      if (joinsEmoji || meaningfulNeighbour(previous) || meaningfulNeighbour(next)) {
        kept.push(cp);
        continue;
      }
      found.add("zero-width");
      removed += 1;
      continue;
    }

    if (isDirection(cp) && !keepDirection) {
      found.add("direction");
      removed += 1;
      continue;
    }

    kept.push(cp);
  }
  flushTags();
  flushSelectors();

  if (removed === 0) return { text: input, removed: 0, kinds: [], hiddenMessage: "" };
  return {
    text: fromCodePoints(kept),
    removed,
    kinds: KIND_ORDER.filter((kind) => found.has(kind)),
    hiddenMessage: readable(messages.join(" ")),
  };
}

const KIND_WORDS: Readonly<Record<HiddenKind, string>> = {
  tag: "hidden tag characters",
  variation: "stacked variation selectors",
  "zero-width": "zero-width characters",
  direction: "text-direction controls",
};

/** "18 hidden characters (hidden tag characters and zero-width characters)". */
export function describeHiddenText(result: HiddenTextResult): string {
  const count = `${result.removed.toLocaleString("en-US")} hidden character${result.removed === 1 ? "" : "s"}`;
  const kinds = result.kinds.map((kind) => KIND_WORDS[kind]);
  const what = kinds.length <= 1 ? kinds.join("") : `${kinds.slice(0, -1).join(", ")} and ${kinds[kinds.length - 1]!}`;
  return `${count} (${what})`;
}

/** ` They said: "…"` when the hidden characters spelled words, else "". */
export function hiddenTextQuote(result: HiddenTextResult, maxQuote = 140): string {
  if (result.hiddenMessage.length === 0) return "";
  const quote = result.hiddenMessage.length > maxQuote ? `${result.hiddenMessage.slice(0, maxQuote - 1)}…` : result.hiddenMessage;
  return ` They said: "${quote}"`;
}

/** What the composer says after taking hidden characters out; null when there were none. */
export function hiddenTextNotice(result: HiddenTextResult, maxQuote = 140): string | null {
  if (result.removed === 0) return null;
  return `Removed ${describeHiddenText(result)} - the model would have read them, you would not have seen them.${hiddenTextQuote(result, maxQuote)}`;
}
