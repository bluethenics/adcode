# Voice input

Dictate into the composer, citation comments, diff/file annotations, PR comments, and desktop browser annotations. Transcripts land in your draft for review—nothing is sent to an agent until you submit.

## Choose where audio goes

- **Web and desktop**: When ADCode Studio runs on the computer you are using (the desktop app, or a browser on `localhost`), the first microphone press picks that computer, downloads its speech model once, and keeps your audio there. Anywhere else, nothing is recorded or sent until you choose a destination in **Settings → Voice → Transcribe with**, which is also where you change it:
  - **On this Mac (Apple Speech)** (macOS 26+ desktop): Transcribes locally on your Mac (silence filtering and filler removal unavailable; dictionary applies only with cleanup enabled).
  - **A connected environment**: Sends audio over your authenticated connection to transcribe locally on that host and discards the audio. Never silently fails over to another host.
  - **Cloud providers (OpenAI, Grok Voice Transcribe, OpenRouter, ElevenLabs)**: Configure an API key (or [secret reference](./secrets.md)) on an environment to forward recordings to that provider. For OpenRouter you can choose **Sign in with OpenRouter** instead of pasting a key. Dictation starts on a default OpenRouter model; each user can pick another from its live STT catalog in **Settings → Voice**, and ADCode Studio requests zero data retention.
- **Mobile (iOS and Android)**: Transcribes on-device by default (iOS 26+ or Android 12+ with compatible Google speech services; first use may download a speech model, then works offline). To transcribe on a paired environment or cloud provider instead, configure **Settings → Voice → Transcribe on**. Keep ADCode Studio open while dictating on Android.

## Where settings live

To turn off dictation on this device, open **Settings → Voice**. On web and desktop, choose **Off** under **Transcribe with**. On mobile, turn off **Enable dictation**. This removes the microphone and disables the dictation shortcut. Read aloud stays available.

**Settings → Voice** shows what most people change: **Transcribe with**, the model in use (with a **Download** button if it isn't on disk yet), **Language**, **Your dictionary**, and **Clean up transcripts**. Everything else is under **Advanced**: Microphone, Recognition, Models, the project dictionary, and cleanup options. Settings search opens **Advanced** for you.

## Set up a local transcription model

The **Model** line downloads the selected model. To pick another, open **Advanced → Models**, filter by language, download a model, and select **Use model** (reuses matching files from Handy or the Hugging Face cache, or link an existing file via **Use existing**—Core ML/ONNX/MLX builds aren't supported).

- Under **Advanced → Recognition**, choose the GPU or CPU, set the idle unload timeout and control **Streaming transcription**. **Auto** retries once on the CPU after a GPU error.
- **Unload now** in **Advanced → Recognition** frees the loaded model from memory while the engine is idle. The model stays downloaded and selected. Hovering over or focusing the microphone, or returning to a mobile composer, can load it again before you record. Choose **Immediately** to skip automatic preloading.

## Dictate and shortcuts

- Press the microphone button or `mod+shift+d` to start. Press **Stop** or the shortcut again to put the transcript in your draft for review. Press `Esc` to discard the recording.
- On web and desktop, the timer shows how long you’ve been recording. If you switch threads, the floating control takes you back to the original draft.
- If transcription fails on web or desktop, **Retry** uses the same recording. **Record again** starts a new one. Dismissing an error discards any recording held for retry.
- Configure tap vs. hold behavior in **Settings → Voice → Advanced → Dictation shortcut** (**Auto**, **Hold**, or **Toggle**), or remap the chord in [Keybindings](./keybindings.md).
- Pressing **Send** (or Save/Comment/Submit) while recording finishes transcription and submits automatically.

### Correct words while you speak

In web and desktop chat, choose a model on your computer or a connected environment and leave **Settings → Voice → Advanced → Recognition → Streaming transcription** on. The first words appear in the message box. If you already have a draft, the live text appears above it.

Click or tap the words and type a correction. The microphone stays on. ADCode keeps your wording through the last word you edited and updates the rest as you speak. Editing skips automatic transcript cleanup for that recording. Press **Stop** to insert the result at the original selection and review it. **Esc** discards the whole recording, including your corrections, and leaves your earlier draft in place.

Preview timing depends on the model and computer. Models such as Whisper preview short sections. Slow models may finish after you stop. If your computer falls behind, turn off **Streaming transcription**. Cloud providers and Apple Speech on Mac return text after recording ends.

## Improve recognition and cleanup

- **Language & translation**: Pick a language or **Auto** (plus **Translate to English** where supported).
- **Personal & project dictionaries**: Add custom terms and common misspelling aliases in **Settings → Voice** (device-level) or scoped to a project/environment under **Advanced → Dictionary** (up to 100 combined entries; project entries take priority).
- **Silence filtering & filler removal**: Skip silence (on by default) and strip hesitation words.
- **Transcript cleanup** (off by default): Sends the finished transcript and surrounding draft text (never audio) to your [text generation model](./text-generation.md) (or a dedicated **Cleanup model**) to fix punctuation, numbers, and spoken self-corrections (optionally using a custom **Correction cue** like "scratch that"). Press **Skip** during cleanup to insert raw text.

## Microphones and testing

- **Microphone priority**: Rank built-in, wired, Bluetooth, and CarPlay (iOS) devices—ADCode Studio uses the first connected device in the list. On web and desktop the list is in **Settings → Voice → Advanced → Microphone**; on mobile it is in **Settings → Voice**.
- **Test**: Use **Test microphone** (local 10-second loopback, no transcription) to verify input, and **Test model** to preview raw transcription without cleanup.
- Browser recording requires **HTTPS** or `localhost`—for plain-HTTP remote servers, use the desktop app.
