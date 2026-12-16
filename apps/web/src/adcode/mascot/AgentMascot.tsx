import { useId } from "react";

import "./adcodeMascot.css";

const INK = "currentColor";
const LIGHT = "var(--color-agent-light)";
const hands = "M8.5 35 3.5 42l5 7m55-14 5 7-5 7";

const outfits = [
  {
    color: "var(--color-agent-gold)",
    hat: (
      <>
        <path d="M15 22C16 1 54 1 57 22Z" fill="var(--color-agent-gold)" />
        <path d="M20 17Q22 12 27 11" stroke="var(--color-agent-lemon)" strokeWidth="3" />
        <path d="M31 15V8Q31 5 34 5H38Q41 5 41 8V15" fill="var(--color-agent-butter)" />
        <path
          d="M12 23Q12 19 17 19H55Q60 19 60 23Q60 26 56 26H16Q12 26 12 23Z"
          fill="var(--color-agent-butter)"
        />
      </>
    ),
  },
  {
    color: "var(--color-agent-teal)",
    hat: (
      <>
        <path d="M12 39V32C12 2 60 2 60 32V39" strokeWidth="9" />
        <path d="M12 39V32C12 2 60 2 60 32V39" stroke="var(--color-agent-teal)" strokeWidth="4.5" />
        <rect x="7.5" y="31" width="10" height="20" rx="5" fill="var(--color-agent-teal)" />
        <rect x="54.5" y="31" width="10" height="20" rx="5" fill="var(--color-agent-teal)" />
        <path d="M59 47Q59 56 47 56" strokeWidth="5" />
        <path d="M59 47Q59 56 47 56" stroke="var(--color-agent-mint)" strokeWidth="2" />
        <rect x="41" y="53" width="10" height="6" rx="3" fill="var(--color-agent-teal)" />
      </>
    ),
  },
  {
    color: "var(--color-agent-lilac)",
    hat: (
      <>
        <path
          d="M12 30Q9 3 15 6Q24 8 30 16Q36 15 42 16Q48 8 57 6Q63 3 60 30Q55 20 45 20H27Q17 20 12 30Z"
          fill="var(--color-agent-lilac)"
        />
        <path
          d="M16 21 16 12 24 17ZM56 21 56 12 48 17Z"
          fill="var(--color-agent-petal)"
          stroke="none"
        />
      </>
    ),
  },
  {
    color: "var(--color-agent-coral)",
    hat: (
      <>
        <circle cx="31" cy="7" r="3" fill="var(--color-agent-tangerine)" />
        <path d="M12 26C13 3 40 2 49 14L54 22Q35 20 12 26Z" fill="var(--color-agent-coral)" />
        <path d="M32 9Q39 10 40 20" stroke="var(--color-agent-red)" />
        <path d="M21 16Q23 13 27 13" stroke="var(--color-agent-cream)" strokeWidth="3" />
        <path
          d="M17 25C31 23 57 29 65 21Q69 15 58 16Q36 16 17 25Z"
          fill="var(--color-agent-tangerine)"
        />
      </>
    ),
  },
  {
    color: "var(--color-agent-blue)",
    hat: (
      <>
        <path d="M37 19 46 8" strokeWidth="5" />
        <circle cx="47" cy="8" r="6" fill="var(--color-agent-blue)" />
        <circle cx="45" cy="6.5" r="2" fill="var(--color-agent-light)" stroke="none" />
        <path d="M27 19Q28 13 34 13H39Q45 13 46 19Z" fill="var(--color-agent-blue)" />
        <path
          d="M19 4 21 10 27 12 21 14 19 20 17 14 11 12 17 10Z"
          fill="var(--color-agent-ice)"
          strokeWidth="1.5"
        />
      </>
    ),
  },
  {
    color: "var(--color-agent-rose)",
    hat: (
      <g transform="rotate(17 49 16)">
        <path
          d="M48 16Q32 1 32 14Q31 29 48 20Q65 29 64 14Q64 1 48 16Z"
          fill="var(--color-agent-rose)"
        />
        <path d="M39 16 47 18 57 16" stroke="var(--color-agent-berry)" />
        <circle cx="48" cy="17" r="5" fill="var(--color-agent-pink)" />
      </g>
    ),
  },
  {
    color: "var(--color-agent-lime)",
    hat: (
      <>
        <path d="M36 19Q21 20 18 6Q32 4 36 19Z" fill="var(--color-agent-chartreuse)" />
        <path d="M36 19Q37 2 55 3Q55 19 36 19Z" fill="var(--color-agent-green)" />
        <path d="M36 19 46 11" stroke="var(--color-agent-pine)" strokeWidth="2" />
      </>
    ),
  },
  {
    color: "var(--color-agent-periwinkle)",
    hat: (
      <>
        <circle cx="36" cy="8" r="6.5" fill="var(--color-agent-petal)" />
        <path d="M15 23C18 4 54 4 57 23Z" fill="var(--color-agent-indigo)" />
        <path d="M27 21Q28 14 33 11M45 21Q44 14 39 11" stroke="var(--color-agent-violet)" />
        <rect x="11" y="19" width="50" height="9" rx="4.5" fill="var(--color-agent-lavender)" />
        <path d="M20 22V25M26 22V25M32 22V25" stroke="var(--color-agent-violet)" />
        <rect
          x="42"
          y="20.5"
          width="9"
          height="6"
          rx="1.5"
          fill="var(--color-agent-cream)"
          strokeWidth="1.5"
        />
      </>
    ),
  },
] as const;

const openEyes = <path d="M26.5 35V40M45.5 35V40" strokeWidth="7" />;
const smile = <path d="M31 46Q36 51.5 41 46" />;
const blush = <path d="M20 45H23M49 45H52" stroke="var(--color-agent-blush)" strokeWidth="3.5" />;

function expression(status: string) {
  switch (status) {
    case "failed":
    case "error":
    case "limited":
      return (
        <>
          <path d="M23 33 30 38 23 42M49 33 42 38 49 42" />
          <path d="M30 49Q36 43 42 49" />
        </>
      );
    case "waiting":
    case "approval":
    case "input":
    case "request":
      return (
        <>
          {openEyes}
          <ellipse cx="36" cy="47" rx="3.5" ry="4" fill={LIGHT} stroke="none" />
        </>
      );
    case "running":
    case "in_progress":
    case "working":
    case "preparing":
    case "pending":
    case "connecting":
    case "reconnecting":
      return (
        <>
          <path d="M29 34V38M47 34V38" strokeWidth="7" />
          <path d="M33 47H40" />
        </>
      );
    case "done":
    case "completed":
      return (
        <>
          {blush}
          <path d="M22 39Q26 31 30 39M42 39Q46 31 50 39" />
          <path d="M30 45H42Q41 51 36 51T30 45Z" fill={LIGHT} stroke="none" />
        </>
      );
    case "sleeping":
    case "offline":
    case "stopped":
      return <path d="M22 38Q26 42 30 38M42 38Q46 42 50 38M34 47H38" />;
    default:
      return (
        <>
          {openEyes}
          {blush}
          {smile}
        </>
      );
  }
}

export function AgentMascot({ identity, status }: { identity: string; status: string }) {
  const plate = useId();
  let hash = 0;
  for (const char of identity) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const { color, hat } = outfits[((hash ^ (hash >>> 8)) >>> 0) % outfits.length] ?? outfits[0];

  return (
    <svg
      aria-hidden="true"
      data-agent-mascot=""
      className="size-9 shrink-0 text-agent-outline"
      viewBox="0 0 72 72"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      stroke={INK}
      strokeWidth="2.4"
    >
      <defs>
        <linearGradient id={plate} x1="0.3" y1="0" x2="0.6" y2="1">
          <stop stopColor="var(--color-agent-shine)" />
          <stop offset="0.55" stopColor="var(--color-agent-face)" />
          <stop offset="1" stopColor="var(--color-agent-shadow)" />
        </linearGradient>
      </defs>
      <path d={hands} strokeWidth="7" />
      <path d={hands} stroke={color} strokeWidth="4" />
      <rect x="11" y="16" width="50" height="48" rx="16" fill={color} />
      <path d="M14 34Q14 19 29 19H42" stroke={LIGHT} opacity=".55" />
      <rect
        x="15"
        y="21"
        width="42"
        height="37"
        rx="13"
        fill={`url(#${plate})`}
        strokeWidth="1.8"
      />
      <path d="M25 60Q36 62 47 60" stroke={INK} opacity=".2" />
      <g stroke={LIGHT} strokeWidth="3.4">
        {expression(status)}
      </g>
      {hat}
    </svg>
  );
}
