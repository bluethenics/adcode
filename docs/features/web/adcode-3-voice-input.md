---
slug: adcode-3-voice-input
title: Dictate a message in ADCode 3.1
description: See words appear in chat, fix a mistake without stopping the microphone and choose where ADCode transcribes your voice. Learn how to review or discard a recording.
section: ADCode 3
published: 2026-12-15
order: 13
related: adcode-3-multiple-accounts, adcode-3-phone-remote, adcode-3-notices-and-reports, adcode-3-1-benchmarks
---

# Dictate a message in ADCode 3.1

Say “Please open the file.” When those words appear in chat, replace “open” with “inspect” and keep speaking. Add “and review the latest changes.” Choose **Stop** and read the full request before sending it.

## Choose where your audio goes

Open **Settings → Voice → Transcribe with** before you dictate. The destination determines where ADCode turns the recording into text.

- **On your computer.** In the desktop app or a browser running on localhost, the first microphone press can select the local computer and download a speech model. When you use a local model, the audio stays on that computer. The desktop app also offers **On this Mac** with Apple Speech on supported Macs running macOS 26 or later.
- **On an environment.** Choose a connected computer to handle transcription. ADCode sends the recording to that host over your authenticated connection. Check its name before recording. If the host goes offline, reconnect or choose another destination.
- **With a cloud provider.** Set up the provider under **Voice**. Your connected environment forwards the recording to that provider. Check its terms and rates before using it.

In a remote browser, choose a destination first. The browser needs HTTPS or localhost for microphone access. A phone paired over a local HTTP address may let you send typed messages while microphone access is unavailable.

## Correct words while the microphone stays on

In desktop or web chat, use a speech model on your computer or a connected environment. Leave **Settings → Voice → Advanced → Recognition → Streaming transcription** on. A streaming model such as Parakeet can send words as it recognizes them. Models such as Whisper preview short sections of speech. The delay depends on your computer, model and connection.

1. Click in the message box. Press the microphone or tap **Ctrl+Shift+D** (**Cmd+Shift+D** on Mac). Allow microphone access if prompted. On first use, a model download may need to finish before you can speak.
2. Start speaking when the timer appears. The waveform gives way to your words. If the message box already contains text, the live transcript appears just above it.
3. Click or tap a word beside the pencil icon and type your correction. Keep talking. ADCode keeps your wording through the last word you edited and updates the rest as you speak. If you switch threads, the floating recording control takes you back to the original draft.
4. Choose **Stop** or tap the shortcut again. If your underlying draft is unchanged, ADCode inserts the result at your original cursor or replaces your selection. If the draft changed while you spoke, ADCode keeps those edits and inserts the result after the selection. Check filenames and commands, then choose **Send** when you’re ready.

![The recording timer is running while the live transcript shows “Please inspect the file and review the latest changes.” The pencil marks the editable text.](/images/adcode3/live-dictation.png)

**Esc** discards the recording and its corrections. Your earlier draft stays in place. **Send** during recording finishes transcription and submits the result automatically.

Cloud providers and **On this Mac** with Apple Speech return text after you stop. Choosing a different destination changes where you send audio. You can review and edit the finished draft on any destination.

If you prefer to hold the shortcut while speaking, open **Settings → Voice → Advanced → Microphone → Dictation shortcut**. **Hold** stops on release. **Toggle** starts and stops on separate taps. **Auto** supports both. Put focus back in the message box first. The default shortcut splits the terminal when the terminal has focus.

## Teach ADCode a name

Under **Settings → Voice → Your dictionary**, type a term such as `GitHub` and choose **Add**. For a frequent misspelling, choose **Alias** beside the saved term. Type the misspelling and press **Enter** to save it. Clicking away cancels the change.

A second copy with different capitalization, such as `github`, counts as a duplicate. Keep each entry to 50 characters or fewer. The counter shows how many of the 100 entries you’ve used.

Use **Advanced → Dictionary** for a project or shared environment. Other people who dictate in that scope can use those words. ADCode uses up to 100 entries at a time, starting with the project dictionary. To undo a correction, remove the term. With Apple Speech, dictionary corrections require transcript cleanup.

Your personal dictionary is saved on this device. When you dictate, a connected computer can receive your dictionary entries and the project name. Some cloud providers receive terms and the project name as spelling hints. Leave out sensitive names or use a local model with cleanup off. [See what travels with a recording](/privacy#voice-input).

## Decide whether to clean up drafts

**Clean up transcripts** starts off. Turning it on sends the transcript and nearby draft text to the cleanup model, which can fix punctuation or spoken corrections. The cleanup step does not receive the audio. This setting matters even if you transcribe locally.

If you edit the live words, ADCode skips automatic cleanup for that recording so the cleanup model cannot rewrite your correction. For other recordings, press **Skip** while **Cleaning up** is visible to insert the raw transcript. Turn cleanup off under **Settings → Voice** to stop using it for later drafts.

## Dictate a review comment

You can also use the microphone in a file annotation, a comment on a change or a pull request comment. Stop recording to review the wording first. Like **Send**, a **Save**, **Comment** or **Submit** action during recording completes transcription and applies the result.

## If the text doesn’t appear

- **Transcription failed.** If you edited the live text, use **Copy edited transcript** beside the error to keep the last corrected wording. Paste it into the draft and check the last few words. **Retry** reuses the same recording when it’s available. If you see **Record again**, start a fresh recording. Copy any edits you need before dismissing the error or starting over.
- **No speech heard** or **Mic blocked**. Check the app or browser permission. Open **Advanced → Microphone**, move your preferred microphone to the top of the list and use **Test microphone** to listen locally.
- **The wrong words appear.** Check **Language**. For a downloaded model on your computer or a connected environment, open **Advanced → Models → Test model** to check the raw result. Cloud destinations do not offer this test.
- **You see the timer but no words.** Check your destination and **Advanced → Recognition → Streaming transcription**. Some models need a longer phrase. A slow model can pause previews and finish after you stop. If you use a connected computer, check its ADCode version too.
- **The computer slows down during dictation.** Turn off **Streaming transcription** in **Advanced → Recognition** to reduce processing while recording.

To remove the microphone and disable the dictation shortcut on this device, select **Off** under **Transcribe with**. Choose a destination again to bring them back.

See the [3.1 benchmarks](/docs/adcode-3-1-benchmarks) for the microphone sample rates we tested and what happened when we cancelled a retry and started a new recording.
