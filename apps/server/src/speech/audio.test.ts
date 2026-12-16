import { expect, it } from "vite-plus/test";
import { createSpeechAudio } from "./audio.ts";

const frame = 512;
const make = (overrides = {}) =>
  createSpeechAudio({
    frameSamples: frame,
    filterSilence: true,
    nativeStreaming: false,
    longForm: false,
    maxAudioMs: 0,
    ...overrides,
  });
const frames = (count: number) =>
  Float32Array.from({ length: count * frame }, (_, i) => (Math.floor(i / frame) + 1) / 1000);
const seconds = (n: number) => Math.floor((n * 16000) / frame);

it("retains pre-roll, onset and offline/streaming tails without duplicating edges", () => {
  for (const nativeStreaming of [false, true]) {
    const audio = make({ nativeStreaming });
    const pcm = frames(100);
    const chunks: Float32Array[] = [];
    for (let i = 0; i < 100; i++) {
      audio.append(pcm.subarray(i * frame, (i + 1) * frame));
      audio.score(i, [i >= 20 && i < 24 ? 0.9 : 0]);
      chunks.push(...audio.take());
    }
    chunks.push(...audio.take(true));
    const retained = chunks.flatMap((chunk) => [...chunk]);
    expect(retained).toEqual([
      ...pcm.subarray(6 * frame, (24 + (nativeStreaming ? 52 : 15)) * frame),
    ]);
  }
});

it("only previews fresh speech in bounded windows without consuming long-form audio", () => {
  const audio = make({ longForm: true, filterSilence: false });
  const record = (count: number, value: number) => {
    const first = audio.samples() / frame;
    audio.append(new Float32Array(frame * count).fill(value));
    audio.score(first, new Array(count).fill(1));
    return audio.preview();
  };
  expect(record(25, 0)).toBeUndefined();
  expect(record(24, 0.2)).toBeUndefined();
  const first = record(1, 0.2);
  expect(first?.pcm.length).toBe(50 * frame);
  expect(first?.nextWindow).toBe(false);
  expect(record(250, 0.3)?.pcm.length).toBe(300 * frame);
  const next = record(32, 0.4);
  expect(next?.nextWindow).toBe(true);
  expect(next?.pcm.length).toBe(32 * frame);
  expect(record(25, 0)).toBeUndefined();
  expect(audio.take()).toEqual([]);
  expect(audio.take(true)[0]?.length).toBe(357 * frame);
});

it.each([true, false])(
  "starts the next preview in a pause without losing speech (silence filtering: %s)",
  (filterSilence) => {
    const audio = make({ filterSilence });
    const pcm = new Float32Array(210 * frame).fill(0.2);
    pcm.fill(0, 160 * frame, 172 * frame);
    pcm.fill(0.4, 172 * frame);
    const append = (from: number, to: number) => {
      audio.append(pcm.subarray(from * frame, to * frame));
      audio.score(
        from,
        Array.from({ length: to - from }, (_, i) =>
          filterSilence && from + i >= 160 && from + i < 172 ? 0 : 1,
        ),
      );
      return audio.preview();
    };
    expect(append(0, 160)?.nextWindow).toBe(false);
    const first = append(160, 185)!;
    expect(first.pcm.at(-1)).toBe(0);
    const second = append(185, 210)!;
    expect(second.nextWindow).toBe(true);
    expect(second.pcm[0]).toBe(0);
    expect(second.pcm.length + first.pcm.length).toBe(pcm.length);
    expect(second.pcm.at(-1)).toBe(pcm.at(-1));
    expect(audio.take(true)[0]?.length).toBe(pcm.length);
  },
);

it("plans at pauses while recording and preserves ordered audio and final tails", () => {
  const audio = make({ filterSilence: false });
  const pcm = frames(seconds(100));
  const chunks: Float32Array[] = [];
  for (let start = 0; start < pcm.length; start += frame * 7) {
    const piece = pcm.subarray(start, start + frame * 7);
    audio.append(piece);
    audio.score(
      start / frame,
      Array.from({ length: piece.length / frame }, (_, i) => {
        const t = ((start / frame + i) * frame) / 16000;
        return (t >= 28 && t < 29) || (t >= 55 && t < 56) ? 0 : 1;
      }),
    );
    chunks.push(...audio.take());
  }
  expect(chunks.length).toBeGreaterThan(0);
  expect(chunks[0]!.length / 16000).toBeCloseTo(28.5, 1);
  chunks.push(...audio.take(true));
  expect(Float32Array.from(chunks.flatMap((chunk) => [...chunk]))).toEqual(pcm);
  expect(chunks.every((chunk) => chunk.length <= 40 * 16000)).toBe(true);
  expect(chunks.at(-1)!.length).toBeGreaterThanOrEqual(5 * 16000);
});
