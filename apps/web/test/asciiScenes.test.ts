import { describe, expect, it } from "vitest";
import { frameToText, type Frame } from "../src/components/ascii/grid";
import {
  AUCTION, AUCTION_ROUND_MS, CHECKS, DONUT, FLOW, STAGE, STAGE_SCENE_MS,
  auctionFrame, checksFrame, donutFrame, flowFrame, stageFrame,
} from "../src/components/ascii/scenes";

const rows = (frame: Frame) => frameToText(frame).split("\n");

/*
 * A scene that writes past its own size wraps on a phone and shoves the panel wider than the
 * page; one that writes over its own boxes looks broken. Every frame of a full cycle is
 * checked, because the bad ones are usually the frames halfway through a move.
 */
const SCENES = [
  { name: "stage", size: STAGE, draw: stageFrame, cycle: STAGE_SCENE_MS * 3 },
  { name: "auction", size: AUCTION, draw: auctionFrame, cycle: AUCTION_ROUND_MS * 3 },
  { name: "checks", size: CHECKS, draw: checksFrame, cycle: 12_000 },
  { name: "flow", size: FLOW, draw: flowFrame, cycle: 6_000 },
  { name: "donut", size: DONUT, draw: donutFrame, cycle: 14_000 },
] as const;

describe("the ASCII scenes", () => {
  for (const scene of SCENES) {
    it(`${scene.name} stays inside ${scene.size.width}x${scene.size.height} on every frame`, () => {
      for (let elapsed = 0; elapsed <= scene.cycle; elapsed += 125) {
        const lines = rows(scene.draw(elapsed));
        expect(lines.length, `${scene.name} at ${elapsed}ms`).toBeLessThanOrEqual(scene.size.height);
        for (const line of lines) expect([...line].length, `${scene.name} at ${elapsed}ms: ${line}`).toBeLessThanOrEqual(scene.size.width);
      }
    });
  }

  it("draws the donut whole: no frame of a turn touches the edge", () => {
    for (let elapsed = 0; elapsed <= 14_000; elapsed += 125) {
      const lines = rows(donutFrame(elapsed)).map((line) => line.padEnd(DONUT.width));
      while (lines.length < DONUT.height) lines.push(" ".repeat(DONUT.width));
      expect(lines[0]?.trim(), `top at ${elapsed}ms`).toBe("");
      expect(lines[DONUT.height - 1]?.trim(), `bottom at ${elapsed}ms`).toBe("");
      for (const line of lines) {
        expect(line[0], `left at ${elapsed}ms`).toBe(" ");
        expect(line[DONUT.width - 1], `right at ${elapsed}ms`).toBe(" ");
      }
    }
  });

  it("captions where the money goes in one line that fits the scene", () => {
    const text = frameToText(flowFrame(0));
    expect(text).toContain("half of every verified view goes to the developer");
  });
});
