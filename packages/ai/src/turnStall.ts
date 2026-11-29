/**
 * A turn that ended on a promise: the agent said what it would do next and then stopped.
 *
 * Reported 29 November 2026 with a screenshot: OpenCode's free model wrote "I'll wait for the
 * exploration to complete before touching anything." and its turn was over - nothing was
 * running, nothing was waiting, and the chat sat there until the person typed "continue". The
 * same happens with any model that narrates a plan and then ends its turn instead of calling
 * the tool it just announced. The chat now notices and sends that "continue" itself, a couple
 * of times at most, so a model that genuinely meant to stop cannot keep a chat busy.
 */

/** Words that announce work still to come, at the start of the answer's last sentence. */
const PROMISE = /^(?:(?:ok(?:ay)?|alright|great|good|now|next|first|then|so)[,.!]?\s+)*(?:i(?:'ll| will| am going to|'m going to| need to| should)|let me|let's|i'm (?:now |going to )?(?:start|wait|go|run|check|look|read|explor|search|open|review|investigat|work|implement|fix|writ|mak|creat|add|updat|test)\w*|(?:now |next,? )?(?:start|wait|go|run|check|look|read|explor|search|open|review|investigat|implement|fix|writ|mak|creat|add|updat|test)ing\b)/i;

/** A last sentence that hands the turn back to the person: it is right to stop there. */
const HANDS_BACK = /\?|\blet me know\b|\b(?:your|you)\b|\bwhen you(?:'re| are)? ready\b|\bif you(?:'d)? like\b|\bwould you\b|\bshall i\b|\bconfirm\b|\bapprov|\bpermission\b|\bfeedback\b|\banswer\b|\bdecid/i;

/** The answer's last sentence, ignoring trailing code, lists and whitespace. */
function lastSentence(answer: string): string {
  const prose = answer.replace(/```[\s\S]*?```/g, " ").trim();
  const lastParagraph = prose.split(/\n\s*\n/).map((part) => part.trim()).filter((part) => part !== "").at(-1) ?? "";
  const line = lastParagraph.split(/\n/).map((part) => part.replace(/^[-*>\d.)\s]+/, "").trim()).filter((part) => part !== "").at(-1) ?? "";
  const sentences = line.split(/(?<=[.!])\s+(?=[A-Z])/);
  return (sentences.at(-1) ?? "").trim();
}

/**
 * Whether an answer ended on a promise of more work, with nothing asked of the person - the
 * agent stopped mid-task rather than finishing.
 */
export function endedOnPromise(answer: string): boolean {
  const sentence = lastSentence(answer);
  if (sentence === "" || sentence.length > 400) return false;
  if (HANDS_BACK.test(sentence)) return false;
  // "I'll leave it there." / "I will stop here." are a finish, not a promise.
  if (/\b(?:leave it|stop here|stop there|that's all|done|finished|complete[ds]?\b(?! the| it| this| that))/i.test(sentence) && !/\bwait\b/i.test(sentence)) return false;
  return PROMISE.test(sentence);
}

/** How many times one message may be carried on this way. */
export const STALL_NUDGES = 2;

