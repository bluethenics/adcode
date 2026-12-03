/**
 * The site's ASCII scenes: pure functions from elapsed milliseconds to a frame.
 *
 * Every figure a scene prints is either a real price from `ECONOMICS` or is shown beside the
 * word "example". The brands are invented, because a real company's name in a sample ad
 * reads as an endorsement it never gave.
 */
import { ECONOMICS } from "@/lib/site";
import { Grid, easeOut, highlight, wrap, type Frame } from "./grid";

/** What one verified view costs at the floor, and what the developer who saw it is credited. */
const VIEW_COST_MICROS = ECONOMICS.floorCpmMicros / 1000n;
const VIEW_SHARE_MICROS = (VIEW_COST_MICROS * ECONOMICS.revSharePercent) / 100n;
const usd3 = (micros: bigint): string => `$${(Number(micros) / 1_000_000).toFixed(3)}`;
export const VIEW_COST = usd3(VIEW_COST_MICROS);
export const VIEW_SHARE = usd3(VIEW_SHARE_MICROS);

/* ── The ad stage: an editor at work, a card arriving, a view being verified ───────────── */

export interface StageScenario {
  file: string;
  tag: string;
  code: readonly string[];
  brand: string;
  headline: string;
}

export const STAGE_SCENARIOS: readonly StageScenario[] = [
  {
    file: "deploy.ts",
    tag: "lang:typescript",
    code: ["export async function deploy(env: Env) {", '  const build = await bundle("./src");', "  await upload(build, env.bucket);", "  return verify(env.url);", "}"],
    brand: "Tracewell",
    headline: "Find the line that broke prod",
  },
  {
    file: "main.rs",
    tag: "lang:rust",
    code: ["use std::fs;", "", "fn main() -> Result<(), Error> {", '    let config = fs::read("app.toml")?;', "    serve(parse(&config)?)", "}"],
    brand: "Ferrocache",
    headline: "Remote build cache for cargo",
  },
  {
    file: "jobs.py",
    tag: "fw:django",
    code: ["from django.db import models", "", "def nightly_report(team):", "    rows = Invoice.objects.filter(team=team)", '    return render("report.html", rows)'],
    brand: "Pagewright",
    headline: "Docs your API users finish reading",
  },
];

export const STAGE = { width: 58, height: 15 } as const;
const TYPE_MS = 1800;
const SLIDE_MS = 520;
const VIEW_MS = 4000;
const PAID_MS = 2100;
const LEAVE_MS = 460;
const GAP_MS = 380;
export const STAGE_SCENE_MS = TYPE_MS + SLIDE_MS + VIEW_MS + PAID_MS + LEAVE_MS + GAP_MS;
/** Where the animation starts: code already typed, so the first frame the server sends is a full editor. */
export const STAGE_START_MS = TYPE_MS;
/** The still frame for reduced motion: the card on screen and its view verified. */
export const STAGE_STILL_MS = TYPE_MS + SLIDE_MS + VIEW_MS + 600;

const CARD_W = 26;
const CARD_H = 7;

export function stageFrame(elapsed: number, scenarios: readonly StageScenario[] = STAGE_SCENARIOS): Frame {
  const { width: W, height: H } = STAGE;
  const grid = new Grid(W, H);
  const index = Math.floor(elapsed / STAGE_SCENE_MS) % scenarios.length;
  const scene = scenarios[index] ?? STAGE_SCENARIOS[0]!;
  const t = elapsed % STAGE_SCENE_MS;

  // The window.
  grid.box(0, 0, W, H, "a-edge");
  grid.put(2, 0, ` ${scene.file} `, "a-mut");
  grid.put(W - 10, 0, " ADCode ", "a-mut");
  grid.put(0, H - 3, `├${"─".repeat(W - 2)}┤`, "a-edge");

  // The code, typed out at the start of each scene.
  const total = scene.code.reduce((sum, line) => sum + line.length, 0);
  const typed = t >= TYPE_MS ? total : Math.floor((t / TYPE_MS) * total);
  let budget = typed;
  scene.code.forEach((line, row) => {
    grid.put(2, row + 1, String(row + 1).padStart(2, " "), "a-dim");
    let column = 6;
    let remaining = Math.min(line.length, budget);
    for (const [text, className] of highlight(line)) {
      if (remaining <= 0) break;
      const piece = text.slice(0, remaining);
      grid.put(column, row + 1, piece, className);
      column += piece.length;
      remaining -= piece.length;
    }
    if (budget > 0 && budget <= line.length && t < TYPE_MS) grid.put(column, row + 1, "█", "a-caret");
    budget -= line.length;
  });
  for (let row = scene.code.length; row < H - 4; row++) grid.put(2, row + 1, String(row + 1).padStart(2, " "), "a-dim");

  // The card: slides in from the right edge, stays four seconds, slides back out.
  const slideIn = t - TYPE_MS;
  const leaving = t - (TYPE_MS + SLIDE_MS + VIEW_MS + PAID_MS);
  let shown = 0;
  if (slideIn >= 0 && leaving < 0) shown = easeOut(slideIn / SLIDE_MS);
  else if (leaving >= 0 && leaving < LEAVE_MS) shown = 1 - easeOut(leaving / LEAVE_MS);
  if (shown > 0) {
    const restX = W - CARD_W - 2;
    const x = Math.round(restX + (1 - shown) * (CARD_W + 2));
    const y = H - 3 - CARD_H - 1;
    grid.clip(1, W - 2);
    grid.clear(x - 1, y, CARD_W + 1, CARD_H);
    grid.box(x, y, CARD_W, CARD_H, "a-card");
    grid.put(x + 2, y, " Sponsored ", "a-dim");
    grid.put(x + 2, y + 1, "■", "a-money");
    grid.put(x + 4, y + 1, scene.brand, "a-hl");
    wrap(scene.headline, CARD_W - 4, 2).forEach((text, row) => grid.put(x + 2, y + 2 + row, text, "a-txt"));
    grid.put(x + 2, y + 5, "Learn more ->", "a-mut");
    grid.unclip();
  }

  // The status row: what the view is doing right now.
  const viewed = t - (TYPE_MS + SLIDE_MS);
  const status = H - 2;
  if (viewed < 0) {
    grid.put(2, status, t < TYPE_MS ? `editing ${scene.file}` : "card requested", "a-dim");
    grid.put(W - 2 - scene.tag.length, status, scene.tag, "a-mut");
  } else if (viewed < VIEW_MS) {
    const seconds = (viewed / 1000).toFixed(1);
    const filled = Math.round((viewed / VIEW_MS) * 24);
    grid.put(2, status, "on screen", "a-mut");
    grid.put(12, status, "█".repeat(filled), "a-money");
    grid.put(12 + filled, status, "░".repeat(24 - filled), "a-dim");
    grid.put(38, status, `${seconds}s of 4.0s`, "a-txt");
  } else if (leaving < LEAVE_MS) {
    grid.put(2, status, "√ verified view", "a-money");
    grid.put(19, status, `billed ${VIEW_COST}`, "a-txt");
    grid.put(34, status, `${VIEW_SHARE} to the developer`, "a-mut");
  } else {
    grid.put(2, status, "next card in about ten minutes", "a-dim");
  }
  return grid.frame();
}

/* ── The auction: bids arrive, rank, and the winner pays just over the next one ────────── */

export interface AuctionRound {
  bids: readonly { brand: string; bid: number }[];
}

export const AUCTION_ROUNDS: readonly AuctionRound[] = [
  { bids: [{ brand: "Tracewell", bid: 1.8 }, { brand: "Ferrocache", bid: 1.4 }, { brand: "Pagewright", bid: 1 }] },
  { bids: [{ brand: "Pagewright", bid: 2.6 }, { brand: "Tracewell", bid: 1.2 }, { brand: "Ferrocache", bid: 1.1 }] },
  { bids: [{ brand: "Ferrocache", bid: 1 }] },
];

export const AUCTION = { width: 50, height: 11 } as const;
const BID_STEP_MS = 650;
const ROUND_MS = 6200;
export const AUCTION_ROUND_MS = ROUND_MS;

export function auctionFrame(elapsed: number, rounds: readonly AuctionRound[] = AUCTION_ROUNDS): Frame {
  const { width: W, height: H } = AUCTION;
  const grid = new Grid(W, H);
  const round = rounds[Math.floor(elapsed / ROUND_MS) % rounds.length] ?? AUCTION_ROUNDS[0]!;
  const t = elapsed % ROUND_MS;
  const ranked = [...round.bids].sort((a, b) => b.bid - a.bid);
  const arrived = Math.min(ranked.length, Math.floor(t / BID_STEP_MS) + 1);
  const settled = t >= BID_STEP_MS * (ranked.length + 1);
  const max = Math.max(...ranked.map((bid) => bid.bid), 1);

  grid.box(0, 0, W, H, "a-edge", "Example auction, one card slot", "a-mut");
  grid.put(2, 2, "bidder", "a-dim");
  grid.put(16, 2, "max bid / 500 views", "a-dim");
  ranked.slice(0, arrived).forEach((entry, row) => {
    const y = 3 + row;
    const winner = settled && row === 0;
    const grow = Math.min(1, (t - row * BID_STEP_MS) / 500);
    grid.put(2, y, entry.brand, winner ? "a-hl" : "a-txt");
    grid.put(16, y, `$${entry.bid.toFixed(2)}`, winner ? "a-money" : "a-mut");
    grid.put(24, y, "█".repeat(Math.max(1, Math.round((entry.bid / max) * 18 * easeOut(grow)))), winner ? "a-money" : "a-dim");
    if (winner) grid.put(44, y, "wins", "a-money");
  });
  if (settled) {
    const winner = ranked[0]!;
    const next = ranked[1];
    const line = next === undefined
      ? `Alone in the slot: ${winner.brand} pays the $1.00 floor.`
      : `${winner.brand} pays just over $${next.bid.toFixed(2)}, not $${winner.bid.toFixed(2)}.`;
    grid.put(2, H - 3, line.slice(0, W - 4), "a-txt");
    grid.put(2, H - 2, "You never pay more than your maximum.", "a-dim");
  } else {
    const dots = ".".repeat((Math.floor(t / 250) % 3) + 1);
    grid.put(2, H - 3, `collecting bids${dots}`, "a-dim");
  }
  return grid.frame();
}

/* ── What counts as a view: four checks tick, two that never bill are struck out ──────── */

export const VIEW_CHECKS: readonly { text: string; billed: boolean }[] = [
  { text: "card drawn in the editor", billed: true },
  { text: "editor window focused", billed: true },
  { text: "on screen for 4.0 seconds", billed: true },
  { text: "receipt synced to the server", billed: true },
  { text: "hidden or minimised window", billed: false },
  { text: "no receipt, or a replayed one", billed: false },
];

export const CHECKS = { width: 46, height: 11 } as const;
const CHECK_STEP_MS = 700;
const CHECK_CYCLE_MS = CHECK_STEP_MS * (VIEW_CHECKS.length + 4);
export const CHECKS_STILL_MS = CHECK_CYCLE_MS - 1;

export function checksFrame(elapsed: number): Frame {
  const { width: W, height: H } = CHECKS;
  const grid = new Grid(W, H);
  const t = elapsed % CHECK_CYCLE_MS;
  const done = Math.floor(t / CHECK_STEP_MS);
  grid.box(0, 0, W, H, "a-edge", "what bills", "a-mut");
  VIEW_CHECKS.forEach((check, index) => {
    const y = index < 4 ? 1 + index : 3 + index;
    const ticked = done > index;
    const mark = !ticked ? "[ ]" : check.billed ? "[√]" : "[x]";
    grid.put(2, y, mark, ticked ? (check.billed ? "a-money" : "a-warn") : "a-dim");
    grid.put(6, y, check.text, ticked ? (check.billed ? "a-txt" : "a-mut") : "a-dim");
    if (ticked && !check.billed) grid.put(W - 12, y, "not billed", "a-warn");
  });
  if (done >= 4) grid.put(2, 5, `=> 1 verified view, ${VIEW_COST} at the floor`, "a-money");
  else grid.put(2, 5, "=> waiting", "a-dim");
  grid.put(2, 6, "─".repeat(W - 4), "a-edge");
  return grid.frame();
}

/* ── Where the money goes: advertiser -> verified view -> developer ───────────────────── */

export const FLOW = { width: 60, height: 7 } as const;
const FLOW_MS = 3200;

export function flowFrame(elapsed: number): Frame {
  const { width: W, height: H } = FLOW;
  const grid = new Grid(W, H);
  const t = (elapsed % FLOW_MS) / FLOW_MS;
  grid.box(0, 1, 16, 5, "a-edge");
  grid.put(2, 2, "advertiser", "a-hl");
  grid.put(2, 3, `pays ${VIEW_COST}`, "a-mut");
  grid.box(22, 1, 16, 5, "a-edge");
  grid.put(24, 2, "ADCode", "a-hl");
  grid.put(24, 3, "verifies view", "a-mut");
  grid.box(44, 1, 16, 5, "a-card");
  grid.put(46, 2, "developer", "a-hl");
  grid.put(46, 3, `earns ${VIEW_SHARE}`, "a-money");
  grid.put(16, 3, "──────", "a-dim");
  grid.put(38, 3, "──────", "a-dim");
  // A coin travels the first wire, then the second.
  const first = Math.round(easeOut(Math.min(t * 2, 1)) * 5);
  const second = Math.round(easeOut(Math.max(t * 2 - 1, 0)) * 5);
  if (t < 0.5) grid.put(16 + first, 3, "$", "a-money");
  else grid.put(38 + second, 3, "$", "a-money");
  const caption = "half of every verified view goes to the developer";
  grid.put(Math.floor((W - caption.length) / 2), 6, caption, "a-dim");
  return grid.frame();
}

/* ── The 404's spinning torus, the way terminal demos have drawn it since 2006 ────────── */

export const DONUT = { width: 44, height: 16 } as const;
/*
 * Columns and rows per unit. A character cell is about twice as tall as it is wide, so the
 * rows get half the columns' scale, or the torus draws as an egg. At these numbers no frame
 * of a full turn touches the edge (pinned in test/asciiScenes.test.ts).
 */
const DONUT_SCALE_X = 18.4;
const DONUT_SCALE_Y = 9.2;
const LUMINANCE = ".,-~:;=!*#$@";

export function donutFrame(elapsed: number): Frame {
  const { width: W, height: H } = DONUT;
  const a = elapsed * 0.0009;
  const b = elapsed * 0.0005;
  const output = new Array<string>(W * H).fill(" ");
  const depth = new Array<number>(W * H).fill(0);
  const [sinA, cosA, sinB, cosB] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)];
  for (let theta = 0; theta < 6.28; theta += 0.07) {
    const [sinT, cosT] = [Math.sin(theta), Math.cos(theta)];
    for (let phi = 0; phi < 6.28; phi += 0.02) {
      const [sinP, cosP] = [Math.sin(phi), Math.cos(phi)];
      const circle = cosT + 2;
      const inverse = 1 / (sinP * circle * sinA + sinT * cosA + 5);
      const t = sinP * circle * cosA - sinT * sinA;
      const x = Math.floor(W / 2 + DONUT_SCALE_X * inverse * (cosP * circle * cosB - t * sinB));
      const y = Math.floor(H / 2 + DONUT_SCALE_Y * inverse * (cosP * circle * sinB + t * cosB));
      const n = Math.floor(8 * ((sinT * sinA - sinP * cosT * cosA) * cosB - sinP * cosT * sinA - sinT * cosA - cosP * cosT * sinB));
      const index = x + W * y;
      if (y >= 0 && y < H && x >= 0 && x < W && inverse > (depth[index] ?? 0)) {
        depth[index] = inverse;
        output[index] = LUMINANCE[Math.max(n, 0)] ?? ".";
      }
    }
  }
  const grid = new Grid(W, H);
  for (let row = 0; row < H; row++) grid.put(0, row, output.slice(row * W, (row + 1) * W).join(""), "a-mut");
  return grid.frame();
}
