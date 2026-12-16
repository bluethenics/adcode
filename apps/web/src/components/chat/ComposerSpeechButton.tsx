import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { speechModelDownloadPercent } from "@t3tools/shared/speech";
import { msg, useGT, useMessages } from "gt-react";
import { MicIcon, PencilLineIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, type PointerEvent } from "react";

import { VoiceInputErrorPill } from "./VoiceInputErrorPill";
import { VoiceLevelLine } from "./VoiceLevelLine";
import { VoiceInputPill } from "./VoiceInputPill";
import { useNowSecond } from "~/hooks/useNowSecond";
import { m, type MessageResolver } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { useVoiceTranscriptionDestination } from "~/speech/useEnvironmentSpeechInput";
import {
  SILENT_LEVEL_HISTORY,
  useRetainedVoiceInputSession,
  useVoiceInputSessionActivity,
  useVoiceInputSessionSnapshot,
  type VoiceInputSession,
} from "~/speech/voiceInputSession";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

type DownloadProgress = { downloaded: number; total: number } | null;

const keepFocus = (event: PointerEvent) => event.preventDefault();

const statusTransition =
  "motion-safe:transition-[opacity,scale] motion-safe:duration-150 motion-safe:ease-out motion-safe:starting:scale-95 motion-safe:starting:opacity-0";

/** One short status line per phase; also mirrored into the preview annotation editor. */
export function resolveSpeechPresentation(
  state: VoiceInputState,
  progress: DownloadProgress,
  resolve: MessageResolver = m,
): { status: string | null; active: boolean } {
  switch (state.phase) {
    case "idle":
      return { status: null, active: false };
    case "error":
      return { status: state.error ?? resolve(msg("Voice input failed")), active: false };
    case "preparing":
      return {
        status: progress
          ? resolve(
              msg`Downloading model ${{
                percent: speechModelDownloadPercent(
                  progress.downloaded,
                  Math.max(1, progress.total),
                ),
              }}%`,
            )
          : resolve(msg("Starting…")),
        active: true,
      };
    case "recording":
      return {
        status: resolve(msg({ context: "voice input status" })`Recording`),
        active: true,
      };
    case "transcribing":
      return { status: resolve(msg("Transcribing…")), active: true };
    case "post-processing":
      return { status: resolve(msg("Cleaning up…")), active: true };
  }
}

/** The recording-stop square, the same shape as the composer's Interrupt glyph. */
export function StopGlyph() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="currentColor"
      aria-hidden="true"
      className="size-3 text-destructive"
    >
      <rect x="2" y="2" width="8" height="8" rx="1.5" />
    </svg>
  );
}

type SpeechControlsProps = {
  state: VoiceInputState;
  shortcutLabel?: string | null | undefined;
  disabled?: boolean | undefined;
  needsSetup?: boolean | undefined;
  /** Compact matches the `xs` buttons beside text-field editors. */
  size?: "default" | "compact" | undefined;
  /**
   * Errors, a model download and transcript cleanup report in `ComposerSpeechNotice`, floating
   * beside this control, so the control keeps one size in every state.
   */
  floatingStatus?: boolean | undefined;
  /** A first-use model download in progress: the mic waits as a spinner until it ends. */
  download?: DownloadProgress | undefined;
  onStart(): void;
  onStop(): void;
  /** Called when the pointer or focus reaches the idle mic, so the model loads before a press. */
  onPrewarm?: (() => void) | undefined;
};

/**
 * The one dictation control: a mic that becomes Stop while it records and a spinner while
 * dictation starts or the transcript is on its way. It never moves or grows.
 */
function ComposerSpeechButton(props: SpeechControlsProps) {
  const gt = useGT();
  const m = useMessages();
  const { phase } = props.state;
  if (phase === "error" && !props.floatingStatus) return null;
  const download = props.download ?? null;
  const recording = phase === "recording";
  // With its notice floating, a failed dictation leaves the mic ready to record again.
  const idle = (phase === "idle" || phase === "error") && download === null;
  const label = idle
    ? props.state.retainedRecording
      ? gt`Retry transcription`
      : props.needsSetup
        ? gt`Set up voice input`
        : gt`Start voice input`
    : recording
      ? gt`Stop voice input`
      : (resolveSpeechPresentation(
          download ? { ...props.state, phase: "preparing" } : props.state,
          download,
          m,
        ).status ?? "");
  const showsShortcut = (idle || recording) && props.shortcutLabel;
  const onClick = () => {
    if (recording) props.onStop();
    else if (idle && !props.disabled) props.onStart();
  };

  return (
    <SharedTooltipTrigger
      side={props.floatingStatus && (phase !== "idle" || download) ? "left" : "top"}
      render={
        <Button
          type="button"
          size={props.size === "compact" ? "icon-xs" : "icon-sm"}
          variant="ghost"
          aria-label={label}
          aria-busy={!idle && !recording ? true : undefined}
          aria-disabled={!idle && !recording ? true : undefined}
          disabled={idle && props.disabled}
          onPointerDown={keepFocus}
          onPointerEnter={idle ? props.onPrewarm : undefined}
          onFocus={idle ? props.onPrewarm : undefined}
          onClick={onClick}
          className="shrink-0"
        />
      }
      label={
        <>
          <div>
            {label}
            {showsShortcut ? ` (${props.shortcutLabel})` : ""}
          </div>
          {recording ? <div>{gt`Esc discards the recording`}</div> : null}
        </>
      }
    >
      {idle ? (
        <MicIcon />
      ) : (
        <span
          key={phase}
          className={cn("inline-flex items-center justify-center", statusTransition)}
        >
          {recording ? <StopGlyph /> : <Spinner aria-hidden size="sm" />}
        </span>
      )}
    </SharedTooltipTrigger>
  );
}

/** Every dictation state for one editor: the mic, its error, and Skip while a transcript is cleaned up. */
export function ComposerSpeechControls(
  props: SpeechControlsProps & { onCancel(): void; onSkipPostProcessing(): void },
) {
  const gt = useGT();
  if (props.floatingStatus) return <ComposerSpeechButton {...props} />;
  if (props.state.phase === "error") {
    return (
      <VoiceInputErrorPill
        size={props.size}
        state={props.state}
        disabled={props.disabled ?? false}
        cancelShortcutLabel="Esc"
        onRetry={props.onStart}
        onDismiss={props.onCancel}
      />
    );
  }
  return (
    <>
      {props.state.phase !== "post-processing" ? null : (
        <Button
          type="button"
          size={props.size === "compact" ? "xs-pill" : "sm-pill"}
          variant="ghost"
          onPointerDown={keepFocus}
          onClick={props.onSkipPostProcessing}
          className="shrink-0"
        >
          {gt({ context: "verb, skips cleaning up the transcript" })`Skip`}
        </Button>
      )}
      <ComposerSpeechButton {...props} />
    </>
  );
}

/** A first-use model download, reported where the mic sits until dictation can start. */
function ComposerSpeechDownload(props: {
  progress: NonNullable<DownloadProgress>;
  onCancel(): void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { status } = resolveSpeechPresentation(
    { phase: "preparing", error: null, errorAction: null },
    props.progress,
    m,
  );
  return (
    <VoiceInputPill>
      <SharedTooltipTrigger
        render={
          <Button
            type="button"
            size="icon-sm-pill"
            variant="ghost"
            aria-label={gt`Cancel download`}
            onPointerDown={keepFocus}
            onClick={props.onCancel}
            className="shrink-0"
          />
        }
        label={gt`Cancel download`}
      >
        <XIcon />
      </SharedTooltipTrigger>
      <div role="status" className="flex min-w-0 items-center gap-2 pe-2.5">
        <Spinner aria-hidden size="sm" tone="muted" className="shrink-0" />
        <span className="min-w-0 truncate text-sm text-muted-foreground">{status}</span>
      </div>
    </VoiceInputPill>
  );
}

export function VoiceRecordingTime({ startedAt }: { startedAt: number }) {
  const gt = useGT();
  const elapsed = Math.max(0, Math.floor((useNowSecond() - startedAt) / 1_000));
  return (
    <span
      role="timer"
      aria-label={gt`Recording time`}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 text-xs font-medium tabular-nums",
        statusTransition,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-destructive" />
      <span dir="ltr">
        {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
      </span>
    </span>
  );
}

function LiveTranscriptEditor(props: {
  session: VoiceInputSession;
  ownerKey: string;
  recognized: string;
  text: string;
  live: boolean;
}) {
  const gt = useGT();
  const field = useRef<HTMLTextAreaElement>(null);
  const composing = useRef<string | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- changing a textarea value moves its caret and can interrupt an IME composition
  useLayoutEffect(() => {
    const input = field.current;
    if (!input || composing.current !== undefined) return;
    const focused = input.ownerDocument.activeElement === input;
    if (input.value !== props.text) {
      const { selectionStart, selectionEnd, selectionDirection } = input;
      input.value = props.text;
      if (focused) input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    }
    if (!focused) input.scrollTop = input.scrollHeight;
  }, [props.text]);
  return (
    <label className="pointer-events-auto flex min-w-0 flex-1 cursor-text items-center gap-2 rounded-md px-1.5 py-1 ring-inset focus-within:ring-1 focus-within:ring-ring/60">
      <textarea
        ref={field}
        data-voice-transcript="true"
        aria-label={gt`Live transcript`}
        aria-description={gt`Edit words while you speak. Stop to add them to your draft.`}
        dir="auto"
        rows={1}
        className="field-sizing-content max-h-[5lh] min-h-[1lh] min-w-0 flex-1 resize-none bg-transparent text-base leading-6 wrap-anywhere outline-none sm:text-sm sm:leading-5"
        readOnly={!props.live}
        onCompositionStart={() => {
          composing.current = props.recognized;
        }}
        onCompositionEnd={(event) => {
          props.session.editTranscript(
            props.ownerKey,
            event.currentTarget.value,
            composing.current,
          );
          composing.current = undefined;
        }}
        onChange={(event) =>
          props.session.editTranscript(props.ownerKey, event.currentTarget.value, composing.current)
        }
      />
      {props.live ? (
        <SharedTooltipTrigger
          render={<span aria-hidden className="inline-flex shrink-0 text-muted-foreground" />}
          label={gt`Edit words while you speak`}
        >
          <PencilLineIcon className="size-3.5" />
        </SharedTooltipTrigger>
      ) : null}
    </label>
  );
}

/** The preview stays outside the draft so interim words can't be saved, sent, or added to undo. */
export function ComposerDictationLevel(props: {
  ownerKey: string;
  live: boolean;
  editable?: boolean;
  /** `row` fills an empty draft; `pill` is the short meter that floats above a draft with text. `compact` shares the controls row. */
  size?: "row" | "pill" | "compact";
}) {
  const session = useRetainedVoiceInputSession(useVoiceTranscriptionDestination());
  const { recordingStartedAt, state, target } = useVoiceInputSessionSnapshot(session);
  const { levels, preview, editedPreview } = useVoiceInputSessionActivity(session, props.ownerKey);
  const gt = useGT();
  const showStatus = props.size !== "compact" && target?.ownerKey === props.ownerKey;
  if (preview && (preview.committed || preview.tentative || editedPreview !== null)) {
    const recognized = preview.committed + preview.tentative;
    return (
      <span
        className={cn(
          "flex min-w-0 items-center gap-3 text-sm leading-5 text-foreground",
          props.size === "pill"
            ? "w-[min(32rem,100%)] rounded-2xl bg-popover px-3 py-2 shadow-lg ring-1 ring-border"
            : props.size === "compact"
              ? "order-first basis-full"
              : "min-h-8 w-full py-1",
        )}
      >
        {showStatus && recordingStartedAt !== null ? (
          <VoiceRecordingTime startedAt={recordingStartedAt} />
        ) : showStatus && state.phase === "transcribing" ? (
          <span role="status" className="flex shrink-0 items-center">
            <Spinner aria-hidden size="sm" tone="muted" />
            <span className="sr-only">{gt`Transcribing…`}</span>
          </span>
        ) : null}
        {props.editable && session ? (
          <LiveTranscriptEditor
            session={session}
            ownerKey={props.ownerKey}
            recognized={recognized}
            text={editedPreview ?? recognized}
            live={props.live}
          />
        ) : (
          <span
            data-voice-transcript="true"
            dir="auto"
            className={cn(
              "flex min-w-0 flex-col justify-end overflow-hidden text-start",
              props.size === "compact" ? "max-h-[2lh]" : "max-h-[3lh]",
            )}
          >
            <span className="shrink-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
              {preview.committed}
              <span className="text-foreground/80">{preview.tentative}</span>
            </span>
          </span>
        )}
      </span>
    );
  }
  // After Stop the bars hold their last shape, dimmed, until the transcript takes their place.
  const meter = (
    <span
      className={cn(
        "flex items-center gap-2 text-foreground",
        props.size === "pill"
          ? "h-5 w-40 shrink-0"
          : props.size === "compact"
            ? "h-5 min-w-6 flex-1"
            : "h-8 w-full",
      )}
    >
      {showStatus && recordingStartedAt !== null ? (
        <VoiceRecordingTime startedAt={recordingStartedAt} />
      ) : showStatus && state.phase === "transcribing" ? (
        <span
          role="status"
          className={cn("max-w-3/4 truncate text-xs text-muted-foreground", statusTransition)}
        >
          {gt`Transcribing…`}
        </span>
      ) : null}
      <VoiceLevelLine
        revision={levels}
        history={session?.getLevelHistory() ?? SILENT_LEVEL_HISTORY}
        fadeEdges
        className={cn(
          "h-full flex-1 motion-safe:transition-opacity motion-safe:duration-150",
          !props.live && "opacity-50",
        )}
      />
    </span>
  );
  if (props.size !== "pill") return meter;
  return (
    // The capsule is translucent; this backs it so the conversation under it does not show through.
    <div className="rounded-full bg-popover shadow-lg">
      <VoiceInputPill>
        <span className="flex items-center px-3">{meter}</span>
      </VoiceInputPill>
    </div>
  );
}

export function ComposerDictationLevelPill(props: {
  ownerKey: string;
  live: boolean;
  editable?: boolean;
}) {
  return <ComposerDictationLevel size="pill" {...props} />;
}

/**
 * Silence is not a failure: its note is quiet and clears itself. True while `state` is that note,
 * which `onDismiss` ends after a moment.
 */
export function useQuietNoSpeech(state: VoiceInputState, onDismiss: () => void): boolean {
  const heardNothing = state.phase === "error" && state.errorCode === "no-speech";
  const dismiss = useEffectEvent(onDismiss);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer clears the "no speech" note
  useEffect(() => {
    if (!heardNothing) return;
    const timer = window.setTimeout(dismiss, 2_500);
    return () => window.clearTimeout(timer);
  }, [heardNothing]);
  return heardNothing;
}

/**
 * What dictation has to say while its control stays put: a failure and how to recover, a model
 * download with its cancel, or transcript cleanup with Skip. Null when there is nothing to say.
 */
export function ComposerSpeechNotice(props: {
  state: VoiceInputState;
  download: DownloadProgress;
  disabled?: boolean;
  onStart(): void;
  onCancel(): void;
  onCancelDownload(): void;
  onSkipPostProcessing(): void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { phase } = props.state;
  const heardNothing = useQuietNoSpeech(props.state, props.onCancel);

  const content =
    phase === "idle" && props.download ? (
      <ComposerSpeechDownload progress={props.download} onCancel={props.onCancelDownload} />
    ) : heardNothing ? (
      <VoiceInputPill>
        <span role="status" className="px-3 text-sm text-muted-foreground">
          {gt`No speech heard`}
        </span>
      </VoiceInputPill>
    ) : phase === "error" ? (
      <VoiceInputErrorPill
        state={props.state}
        disabled={props.disabled ?? false}
        cancelShortcutLabel="Esc"
        onRetry={props.onStart}
        onDismiss={props.onCancel}
      />
    ) : phase === "post-processing" ? (
      <VoiceInputPill>
        <div role="status" className="flex min-w-0 items-center gap-2 ps-3">
          <Spinner aria-hidden size="sm" tone="muted" className="shrink-0" />
          <span className="min-w-0 truncate text-sm text-muted-foreground">
            {resolveSpeechPresentation(props.state, null, m).status}
          </span>
        </div>
        <Button
          type="button"
          size="sm-pill"
          variant="ghost"
          onPointerDown={keepFocus}
          onClick={props.onSkipPostProcessing}
          className="shrink-0"
        >
          {gt({ context: "verb, skips cleaning up the transcript" })`Skip`}
        </Button>
      </VoiceInputPill>
    ) : null;
  // The capsules are translucent; this backs them so text under the notice does not show through.
  return content ? (
    <div className="absolute end-0 bottom-full z-20 mb-2 w-max max-w-[min(22rem,100%)] rounded-full bg-popover shadow-lg">
      {content}
    </div>
  ) : null;
}
