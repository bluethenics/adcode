import { diffArrays } from "diff";

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

const punctuation = /[,.:;!?，。！？、；：…،؛؟।]/gu;
const separator = new RegExp(`^${punctuation.source}+`, "u");

function tokens(text: string, limit = Infinity) {
  const result: { word: string; start: number; end: number }[] = [];
  // A new phrase can touch the previous period. Without a break the segmenter can
  // treat both words as one. Replace one code unit at a time to retain original offsets.
  for (const { index, segment } of segmenter.segment(text.replace(punctuation, " "))) {
    if (!segment.trim()) continue;
    result.push({ word: segment.toLowerCase(), start: index, end: index + segment.length });
    if (result.length >= limit) break;
  }
  return result;
}

type Words = ReturnType<typeof tokens>;

function joinedByDot(text: string, words: Words, at: number) {
  const left = words[at - 1];
  const right = words[at];
  return left && right && left.end + 1 === right.start && text[left.end] === ".";
}

function dottedSuffix(text: string, words: Words, count: number) {
  let start = count;
  while (joinedByDot(text, words, start - 1)) start--;
  return count - start;
}

// Follow the end of the last edited word through substitutions, insertions and dropped words.
// Only a few words beyond the edit are needed to disambiguate repetitions.
function alignedEnd(before: string[], after: string[], count: number) {
  let oldAt = 0;
  let newAt = 0;
  let matchedOld = 0;
  let matchedNew = 0;
  const changes = diffArrays(before, after, { maxEditLength: 64 });
  if (!changes) return Math.min(count, after.length);
  for (const change of changes) {
    if (change.added) newAt += change.count;
    else if (change.removed) oldAt += change.count;
    else {
      if (count === oldAt) return newAt;
      if (count < oldAt) return Math.min(newAt, matchedNew + count - matchedOld);
      if (count <= oldAt + change.count) return newAt + count - oldAt;
      oldAt += change.count;
      newAt += change.count;
      matchedOld = oldAt;
      matchedNew = newAt;
    }
  }
  return Math.min(newAt, matchedNew + count - matchedOld);
}

/** Keep the user's wording through their last correction and let recognition revise the rest. */
export function editLiveTranscript(original: string, edited: string) {
  if (edited === original) return null;
  const limit = Math.min(original.length, edited.length);
  let common = 0;
  while (common < limit && original[common] === edited[common]) common++;
  let shared = 0;
  while (
    shared < limit - common &&
    original[original.length - shared - 1] === edited[edited.length - shared - 1]
  )
    shared++;
  const words = tokens(original);
  let boundary = original.length - shared;
  // A correction can join several spoken words into one name, such as "foo dot ts" → "foo.ts".
  const typed = segmenter.segment(edited).containing(edited.length - shared);
  if (typed && typed.index < edited.length - shared) {
    boundary = original.length - (edited.length - typed.index - typed.segment.length);
  }
  const last = words.find(({ start, end }) => start < boundary && boundary < end);
  if (last) boundary = last.end;
  const prefix = edited.slice(0, edited.length - original.length + boundary);
  const fixed = original.slice(0, boundary);
  const anchor = words.filter(({ end }) => end <= boundary).length;
  const before = words.slice(0, anchor + 8).map(({ word }) => word);
  const corrected = fixed.toLowerCase().startsWith(prefix.toLowerCase()) ? [] : tokens(prefix);
  const originalSuffix = dottedSuffix(original, words, anchor);
  const suffix = Math.max(originalSuffix, dottedSuffix(prefix, corrected, corrected.length));
  return (recognized: string) => {
    if (recognized === original) return edited;
    // An unchanged phrase followed by more speech needs no alignment. Repeated words in
    // the next sentence can otherwise look like the correction itself.
    if (
      recognized.startsWith(original) &&
      /\s/u.test(recognized.charAt(original.length)) &&
      !recognized.startsWith(edited)
    ) {
      const rest = recognized.slice(original.length);
      return edited + (/\s$/u.test(edited) ? rest.trimStart() : rest);
    }
    const next = tokens(recognized, Math.max(anchor + 8, corrected.length));
    const sameCorrection =
      corrected.length > 0 && corrected.every(({ word }, i) => next[i]?.word === word);
    if (!fixed && !sameCorrection) return prefix + recognized;
    let end = sameCorrection
      ? corrected.length
      : alignedEnd(
          before,
          next.map(({ word }) => word),
          anchor - originalSuffix,
        );
    if (suffix && !sameCorrection) {
      // Align a filename or version at its first component. A new guess for the
      // extension should neither duplicate the correction nor consume a later word.
      let remaining = suffix - dottedSuffix(recognized, next, end);
      while (remaining > 0 && joinedByDot(recognized, next, end)) {
        end++;
        remaining--;
      }
    }
    const word = next[end - 1];
    let tail = recognized.slice(word?.end ?? 0);
    // Keep a possessive or contraction added after the word that was corrected.
    const originalWord = before[anchor - 1];
    if (
      corrected.length > 0 &&
      !sameCorrection &&
      originalWord &&
      word?.word.startsWith(originalWord)
    ) {
      const suffix = recognized.slice(word.start + originalWord.length, word.end);
      if (/^['’]/u.test(suffix)) tail = suffix + tail;
    }
    if (!prefix) return tail.trimStart().replace(separator, "").trimStart();
    const following = next[end];
    const droppedWord =
      !sameCorrection && end < anchor && following && following.word === before[anchor];
    if (droppedWord || separator.test(prefix.slice(-1)) || separator.test(fixed.slice(-1))) {
      tail = tail.replace(separator, "");
    }
    if (/\s$/u.test(prefix)) tail = tail.trimStart();
    return prefix + tail;
  };
}
