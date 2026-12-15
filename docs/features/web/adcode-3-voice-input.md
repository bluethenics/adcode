---
slug: adcode-3-voice-input
title: Dictate a message in ADCode 3.1
description: Choose where ADCode transcribes your voice, teach it project names and retry a failed recording. Learn when your words become a draft and when they get sent.
section: ADCode 3
published: 2026-12-15
order: 13
related: adcode-3-multiple-accounts, adcode-3-phone-remote, adcode-3-notices-and-reports, adcode-3-1-benchmarks
---

# Dictate a message in ADCode 3.1

Try this in a thread with an empty message box. Say “Find the test for the empty search page and explain what it covers.” Stop recording, check the words and send the message when you’re ready.

## Choose where your audio goes

Open **Settings → Voice → Transcribe with** before you dictate. The destination determines where ADCode turns the recording into text.

- **On your computer.** In the desktop app or a browser running on localhost, the first microphone press can select the local computer and download a speech model. When you use a local model, the audio stays on that computer. The desktop app also offers **On this Mac** with Apple Speech on supported Macs running macOS 26 or later.
- **On an environment.** Choose a connected computer to handle transcription. ADCode sends the recording to that host over your authenticated connection. Check its name before recording. If the host goes offline, reconnect or choose another destination.
- **With a cloud provider.** Set up the provider under **Voice**. Your connected environment forwards the recording to that provider. Check its terms and rates before using it.

In a remote browser, choose a destination first. The browser needs HTTPS or localhost for microphone access. A phone paired over a local HTTP address may let you send typed messages while microphone access is unavailable.

## Record, review or cancel

1. Click in the message box. Press the microphone or tap **Ctrl+Shift+D** (**Cmd+Shift+D** on Mac). Allow microphone access if prompted. On first use, a model download may need to finish before you can speak.
2. Look for **Recording**, the waveform and the timer. If you switch threads while speaking, use the floating recording control to return to the original draft.
3. Choose **Stop** or tap the shortcut again. While **Transcribing** is visible, wait for the text to appear. Check filenames, commands and anything you want the agent to leave alone.
4. Edit the draft, then choose **Send**. If you press **Send** during recording, ADCode finishes transcription and submits the result automatically.
5. To discard a recording, press **Esc** while recording. Your earlier draft stays in place.

If you prefer to hold the shortcut while speaking, open **Settings → Voice → Advanced → Microphone → Dictation shortcut**. **Hold** stops on release. **Toggle** starts and stops on separate taps. **Auto** supports both. Put focus back in the message box first. The default shortcut splits the terminal when the terminal has focus.

## Teach ADCode a name

Under **Settings → Voice → Your dictionary**, type a term such as `GitHub` and choose **Add**. If you often see the same misspelling, choose **Alias** beside the saved term and enter the misspelling. A second copy with different capitalization, such as `github`, counts as a duplicate. Keep each entry to 50 characters or fewer. The counter shows how many of the 100 entries you’ve used.

Use **Advanced → Dictionary** for a project or shared environment. Other people who dictate in that scope can use those words, so keep private terms in your personal dictionary. To undo a correction, remove the term. With Apple Speech, dictionary corrections require transcript cleanup.

## Decide whether to clean up drafts

**Clean up transcripts** starts off. Turning it on sends the transcript and nearby draft text to the cleanup model, which can fix punctuation or spoken corrections. The cleanup step does not receive the audio. This setting matters even if you transcribe locally.

While **Cleaning up** is visible, press **Skip** to insert the raw transcript. Turn cleanup off under **Settings → Voice** to stop using it for later drafts.

## Dictate a review comment

You can also use the microphone in a file annotation, a comment on a change or a pull request comment. Stop recording to review the wording first. Like **Send**, a **Save**, **Comment** or **Submit** action during recording completes transcription and applies the result.

## If the text doesn’t appear

- **Transcription failed.** When **Retry** appears, it uses the same recording. Choose it before dismissing the error. Dismissing the error discards the recording held for retry. If you see **Record again**, start a fresh recording.
- **No speech heard** or **Mic blocked**. Check the app or browser permission. Open **Advanced → Microphone**, select the intended input and use **Test microphone** to listen locally.
- **The wrong words appear.** Check **Language**. Use **Test model** to read the raw result before changing your dictionary or cleanup settings.
- **The computer slows down during dictation.** If the model supports it, turn off **Streaming transcription** in **Advanced → Recognition** to process speech after you stop.

To remove the microphone and disable the dictation shortcut on this device, select **Off** under **Transcribe with**. Choose a destination again to bring them back.

See the [3.1 benchmarks](/docs/adcode-3-1-benchmarks) for the microphone sample rates we tested and what happened when we cancelled a retry and started a new recording.
