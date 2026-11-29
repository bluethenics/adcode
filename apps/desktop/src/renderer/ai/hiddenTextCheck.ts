/**
 * AI: Check the Clipboard for Hidden Characters.
 *
 * The chat already cleans whatever is pasted into it. This is the same check for text on
 * its way somewhere else - a prompt about to go into another tool, a snippet from an issue
 * about to be committed: copy it, run the command, read what it hides, and copy back a
 * clean version if you want one.
 */
import { askThemed } from "../dialogs/confirmDialog.ts";
import { copyText } from "../clipboard.ts";
import { describeHiddenText, hiddenTextQuote, stripHiddenText } from "./hiddenText.ts";

export async function checkClipboardForHiddenText(): Promise<void> {
  const text = await window.adcode.clipboard.readText().catch(() => "");
  if (text.length === 0) {
    await askThemed({ title: "Nothing to check", body: "The clipboard has no text. Copy the text you want to check, then run this again.", confirmLabel: "OK" });
    return;
  }
  const result = stripHiddenText(text);
  if (result.removed === 0) {
    await askThemed({ title: "No hidden characters", body: "The text on the clipboard is exactly what it looks like.", confirmLabel: "OK" });
    return;
  }
  const replace = await askThemed({
    title: "The clipboard hides characters",
    body: `Found ${describeHiddenText(result)} that draw nothing on screen.${hiddenTextQuote(result)} Copy a clean version back to the clipboard?`,
    confirmLabel: "Copy clean text",
    cancelLabel: "Leave it",
  });
  if (replace) await copyText(result.text);
}
