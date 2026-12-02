/**
 * Agent mascots: Buck, in the agent's colour and kit, with a face that shows how its run is doing.
 *
 * Each saved agent has its own shape and colour (see `mascotStyle.ts`), so a Reviewer and a
 * Tester are told apart at a glance on a busy board. The face follows the run: thinking while
 * it works, alert when it needs you, proud when its work is ready, happy once it has landed,
 * confused when it failed, sleepy when it is waiting or done for the day.
 *
 * The drawings are ADCode's own. The idea of a blob whose expression carries state follows
 * bloub (https://bloub.vercel.app); no bloub artwork or code is used.
 *
 * Decorative by contract: the box's text already says the status, so the mascot is
 * `aria-hidden`. Motion is CSS-only and switched off for reduced-motion users.
 *
 * Drawn to read as a solid toy rather than a flat sticker: a second copy of the body lies
 * over the colour with a light-to-shadow gradient, lit from the upper left, so every shape
 * and every colour gets the same highlight and the same shaded underside without a palette
 * of its own. The face sits on top, unshaded, and the drop shadow is CSS (`agents.css`).
 */
import type { BoxStatus } from "./agentBoardModel.ts";
import type { MascotLook, MascotShape } from "./mascotStyle.ts";

export const AGENT_MOODS = ["sleepy", "thinking", "alert", "proud", "happy", "confused"] as const;
export type AgentMood = (typeof AGENT_MOODS)[number];

const MOOD: Readonly<Record<BoxStatus, AgentMood>> = {
  queued: "sleepy",
  running: "thinking",
  merging: "thinking",
  configured: "alert",
  conflict: "alert",
  budget: "alert",
  paused: "alert",
  ready: "proud",
  applied: "happy",
  completed: "happy",
  failed: "confused",
  cancelled: "sleepy",
  discarded: "sleepy",
  "rolled-back": "sleepy",
};

export function mascotMoodForStatus(status: BoxStatus): AgentMood {
  return MOOD[status];
}

/*
 * Every mascot is Buck (1 December 2026, "remove mascots like that round one and only use
 * different types of Buck everywhere"): ADCode's `<$>` plate with a face, its two brackets for
 * hands. An agent's colour is Buck's edge and hands; its "shape" is now which kind of Buck it is -
 * what he wears - so a board of agents still tells them apart at a glance. Saved looks keep their
 * shape names, so nobody's agent changes identity: a circle agent is the classic Buck, a capsule
 * one wears a headset, and so on.
 */

/** Buck's plate on the 48-unit grid: a rounded square, leaving y 18-34 for the face. */
export const BUCK_PLATE = "M15 9h18a7 7 0 0 1 7 7v16a7 7 0 0 1-7 7H15a7 7 0 0 1-7-7V16a7 7 0 0 1 7-7z";
/** The brackets of `<$>`, held at his sides as hands. */
export const BUCK_HANDS = "M6 18.5 2.5 24 6 29.5M42 18.5 45.5 24 42 29.5";

/** What each kind of Buck wears, by the look's shape name. The classic Buck wears nothing. */
export const MASCOT_BODIES: Readonly<Record<MascotShape, string>> = {
  // Classic: the logo as it is.
  circle: "",
  // Support: a headset with a mic.
  capsule: "M9 21a15 15 0 0 1 30 0M38.5 26q0 7.5-7.5 8.5",
  // Reviewer: glasses.
  pebble: "M13.5 18h8.5v7h-8.5zM26 18h8.5v7H26zM22 21h4",
  // Explorer: an antenna.
  drop: "M24 9V4.5M24 1.6a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 1 1 0-3.2z",
  // Builder: a cap with its visor to the side.
  hexagon: "M13 11.5q11-8 22 0zM34.5 11h7",
  // Host: a bow tie under the plate.
  cloud: "M24 42.5l-5.5-3v6zM24 42.5l5.5-3v6z",
  // Earner: a coin on the forehead.
  squircle: "M24 10.6a2.6 2.6 0 1 1 0 5.2a2.6 2.6 0 1 1 0-5.2z",
  // Grower: a sprout.
  egg: "M24 9V4.8M24 6.4q-4.5-3.8-7.5-.8q3.4 3.2 7.5.8M24 5.2q3.4-4 6.6-1.8q-2.2 3.4-6.6 1.8",
};

/** Faces: eyes and a mouth, drawn in the face colour over the body. */
export const MASCOT_FACES: Readonly<Record<AgentMood, readonly { readonly d: string; readonly fill?: boolean; readonly part: "eye" | "mouth" }[]>> = {
  sleepy: [
    { d: "M15.5 25.5q3 2.2 6 0", part: "eye" },
    { d: "M26.5 25.5q3 2.2 6 0", part: "eye" },
    { d: "M22 32.5h4", part: "mouth" },
  ],
  thinking: [
    { d: "M17.5 20.5a2 2.6 0 1 1 0 .01z", fill: true, part: "eye" },
    { d: "M28.5 20.5a2 2.6 0 1 1 0 .01z", fill: true, part: "eye" },
    { d: "M21 31.5h6", part: "mouth" },
  ],
  alert: [
    { d: "M18.5 21a2.6 3 0 1 1 0 .01z", fill: true, part: "eye" },
    { d: "M29.5 21a2.6 3 0 1 1 0 .01z", fill: true, part: "eye" },
    { d: "M24 30.5a2 2 0 1 1 0 .01z", fill: true, part: "mouth" },
  ],
  proud: [
    { d: "M15.5 25q3-3 6 0", part: "eye" },
    { d: "M26.5 25q3-3 6 0", part: "eye" },
    { d: "M19.5 30.5q4.5 3.5 9 0", part: "mouth" },
  ],
  happy: [
    { d: "M18.5 22.5a2.2 2.8 0 1 1 0 .01z", fill: true, part: "eye" },
    { d: "M29.5 22.5a2.2 2.8 0 1 1 0 .01z", fill: true, part: "eye" },
    { d: "M18 29.5q6 6 12 0", part: "mouth" },
  ],
  confused: [
    { d: "M18.5 22.5a2.2 2.8 0 1 1 0 .01z", fill: true, part: "eye" },
    { d: "M29.5 23a1.6 2 0 1 1 0 .01z", fill: true, part: "eye" },
    { d: "M19 32q2.5-2 5 0t5 0", part: "mouth" },
  ],
};

const SVG_NS = "http://www.w3.org/2000/svg";

/** Light from the upper left: a specular spot, a soft fall-off, then the shaded underside. */
const SHADE_STOPS: readonly (readonly [offset: string, color: string, opacity: string])[] = [
  ["0", "#ffffff", "0.7"],
  ["0.14", "#ffffff", "0.32"],
  ["0.42", "#ffffff", "0"],
  ["0.72", "#000000", "0"],
  ["1", "#000000", "0.34"],
];

/** Gradient ids are document-wide, and a board shows many mascots at once. */
let shadeSeq = 0;

export type MascotGaze = "left" | "right" | "ahead";

export interface AgentMascot {
  readonly element: HTMLElement;
  setMood(mood: AgentMood): void;
  setLook(look: MascotLook): void;
  /** Turn towards a teammate, or back to face the user. */
  setGaze(gaze: MascotGaze): void;
  /** One small nod: a message received. */
  nod(): void;
}

export function createAgentMascot(options: { readonly look: MascotLook; readonly mood: AgentMood; readonly size?: number }): AgentMascot {
  const element = document.createElement("span");
  element.className = "agent-mascot";
  element.setAttribute("aria-hidden", "true");
  const size = options.size ?? 40;
  element.style.setProperty("--mascot-size", `${size}px`);
  // Each mascot blinks on its own clock, so a full board never blinks in unison.
  element.style.setProperty("--mascot-blink-delay", `-${(Math.random() * 5).toFixed(2)}s`);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  const body = document.createElementNS(SVG_NS, "path");
  body.setAttribute("class", "agent-mascot-body");
  shadeSeq += 1;
  const shadeId = `agent-mascot-shade-${String(shadeSeq)}`;
  const defs = document.createElementNS(SVG_NS, "defs");
  const gradient = document.createElementNS(SVG_NS, "radialGradient");
  gradient.setAttribute("id", shadeId);
  gradient.setAttribute("cx", "0.38");
  gradient.setAttribute("cy", "0.32");
  gradient.setAttribute("r", "0.78");
  gradient.setAttribute("fx", "0.32");
  gradient.setAttribute("fy", "0.24");
  for (const [offset, color, opacity] of SHADE_STOPS) {
    const stop = document.createElementNS(SVG_NS, "stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", color);
    stop.setAttribute("stop-opacity", opacity);
    gradient.append(stop);
  }
  defs.append(gradient);
  const shade = document.createElementNS(SVG_NS, "path");
  shade.setAttribute("class", "agent-mascot-shade");
  shade.setAttribute("fill", `url(#${shadeId})`);
  const face = document.createElementNS(SVG_NS, "g");
  face.setAttribute("class", "agent-mascot-face");
  // The "!" that pops above an agent that needs you.
  const badge = document.createElementNS(SVG_NS, "g");
  badge.setAttribute("class", "agent-mascot-badge");
  const badgeDot = document.createElementNS(SVG_NS, "circle");
  badgeDot.setAttribute("cx", "40");
  badgeDot.setAttribute("cy", "8");
  badgeDot.setAttribute("r", "6.5");
  const badgeMark = document.createElementNS(SVG_NS, "path");
  badgeMark.setAttribute("d", "M40 4.8v3.8M40 11.2v.1");
  badge.append(badgeDot, badgeMark);
  const hands = document.createElementNS(SVG_NS, "path");
  hands.setAttribute("class", "agent-mascot-hands");
  hands.setAttribute("d", BUCK_HANDS);
  const gear = document.createElementNS(SVG_NS, "path");
  gear.setAttribute("class", "agent-mascot-gear");
  body.setAttribute("d", BUCK_PLATE);
  shade.setAttribute("d", BUCK_PLATE);
  svg.append(defs, hands, body, shade, gear, face, badge);
  element.append(svg);

  function setLook(look: MascotLook): void {
    element.dataset["shape"] = look.shape;
    element.dataset["color"] = look.color;
    gear.setAttribute("d", MASCOT_BODIES[look.shape]);
  }

  function setMood(mood: AgentMood): void {
    if (element.dataset["mood"] === mood) return;
    element.dataset["mood"] = mood;
    face.replaceChildren(...MASCOT_FACES[mood].map((part) => {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", part.d);
      // Eyes blink (motion.css); mouths do not.
      path.setAttribute("data-part", part.part);
      if (part.fill === true) path.setAttribute("class", "agent-mascot-solid");
      return path;
    }));
  }

  function setGaze(gaze: MascotGaze): void {
    if (gaze === "ahead") delete element.dataset["gaze"];
    else element.dataset["gaze"] = gaze;
  }

  function nod(): void {
    element.classList.remove("is-nodding");
    // Reading layout restarts the animation when a second message lands mid-nod.
    void element.offsetWidth;
    element.classList.add("is-nodding");
    element.addEventListener("animationend", () => element.classList.remove("is-nodding"), { once: true });
  }

  setLook(options.look);
  setMood(options.mood);
  return { element, setMood, setLook, setGaze, nod };
}
