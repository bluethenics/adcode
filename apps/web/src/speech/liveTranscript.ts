import { diffArrays } from "diff";

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

function tokens(text: string, limit = Infinity) {
  const result: { word: string; start: number; end: number }[] = [];
  for (const { index, segment } of segmenter.segment(text)) {
    if (!segment.trim()) continue;
    result.push({ word: segment.toLowerCase(), start: index, end: index + segment.length });
    if (result.length >= limit) break;
  }
  return result;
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
      if (count <= oldAt) return Math.min(newAt, matchedNew + count - matchedOld);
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
  let shared = 0;
  while (
    shared < Math.min(original.length, edited.length) &&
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
  const lower = prefix.toLowerCase();
  const replaced = !fixed.toLowerCase().startsWith(lower);
  return (recognized: string) => {
    if (recognized === original) return edited;
    if (!fixed) return prefix + recognized;
    // Recognition can make the same edit. Don't swallow the next words, or split a longer word.
    if (replaced && recognized.slice(0, prefix.length).toLowerCase() === lower) {
      const rest = recognized.slice(prefix.length);
      const following = segmenter.segment(recognized).containing(prefix.length);
      if (!following || following.index === prefix.length || /^\p{P}/u.test(rest)) {
        return prefix + rest;
      }
    }
    const next = tokens(recognized, anchor + 8);
    const end = alignedEnd(
      before,
      next.map(({ word }) => word),
      anchor,
    );
    let tail = recognized.slice(next[end - 1]?.end ?? 0);
    if (!prefix) return tail.replace(/^[\s,.:!?，。！？]+/u, "");
    if (/[,.:!?，。！？]$/u.test(prefix)) tail = tail.replace(/^[,.:!?，。！？]+/u, "");
    if (/\s$/u.test(prefix)) tail = tail.trimStart();
    return prefix + tail;
  };
}
