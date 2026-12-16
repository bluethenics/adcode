// Buck's original ADCode agent outfits. The surrounding card owns the accessible status.
const BUCK_PLATE = "M15 9h18a7 7 0 0 1 7 7v16a7 7 0 0 1-7 7H15a7 7 0 0 1-7-7V16a7 7 0 0 1 7-7z";
const BUCK_HANDS = "M6 18.5 2.5 24 6 29.5M42 18.5 45.5 24 42 29.5";
const outfits = [
  "",
  "M9 21a15 15 0 0 1 30 0M38.5 26q0 7.5-7.5 8.5",
  "M13.5 18h8.5v7h-8.5zM26 18h8.5v7H26zM22 21h4",
  "M24 9V4.5M24 1.6a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 1 1 0-3.2z",
  "M13 11.5q11-8 22 0zM34.5 11h7",
  "M24 42.5l-5.5-3v6zM24 42.5l5.5-3v6z",
  "M24 10.6a2.6 2.6 0 1 1 0 5.2a2.6 2.6 0 1 1 0-5.2z",
  "M24 9V4.8M24 6.4q-4.5-3.8-7.5-.8q3.4 3.2 7.5.8M24 5.2q3.4-4 6.6-1.8q-2.2 3.4-6.6 1.8",
] as const;

const colors = [
  "#65c6ae",
  "#91b7ff",
  "#d9a3f7",
  "#f5b961",
  "#64d8ee",
  "#ff9e90",
  "#a9d477",
  "#f4a8cf",
];
const faces = {
  sleepy: "M15.5 25.5q3 2.2 6 0M26.5 25.5q3 2.2 6 0M22 32.5h4",
  thinking: "M17.5 20.5a2 2.6 0 1 1 0 .01zM28.5 20.5a2 2.6 0 1 1 0 .01zM21 31.5h6",
  alert: "M18.5 21a2.6 3 0 1 1 0 .01zM29.5 21a2.6 3 0 1 1 0 .01zM24 30.5a2 2 0 1 1 0 .01z",
  proud: "M15.5 25q3-3 6 0M26.5 25q3-3 6 0M19.5 30.5q4.5 3.5 9 0",
  happy: "M18.5 22.5a2.2 2.8 0 1 1 0 .01zM29.5 22.5a2.2 2.8 0 1 1 0 .01zM18 29.5q6 6 12 0",
  confused: "M18.5 22.5a2.2 2.8 0 1 1 0 .01zM29.5 23a1.6 2 0 1 1 0 .01zM19 32q2.5-2 5 0t5 0",
};

export function AgentMascot({ identity, status }: { identity: string; status: string }) {
  let hash = 0;
  for (const char of identity) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const color = colors[hash % colors.length];
  const outfit = outfits[(hash >>> 5) % outfits.length];
  const face =
    status === "failed" || status === "error" || status === "limited"
      ? faces.confused
      : status === "input" || status === "approval" || status === "request" || status === "waiting"
        ? faces.alert
        : status === "running" ||
            status === "in_progress" ||
            status === "working" ||
            status === "preparing" ||
            status === "pending"
          ? faces.thinking
          : status === "done"
            ? faces.proud
            : status === "completed"
              ? faces.happy
              : faces.sleepy;

  return (
    <svg
      aria-hidden="true"
      className="size-8 shrink-0 text-agent-outline"
      viewBox="0 0 48 48"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <path d={BUCK_HANDS} stroke={color} strokeWidth="3.5" />
      <path d={BUCK_PLATE} fill={color} stroke="currentColor" strokeWidth="1.3" />
      <path d={face} stroke="currentColor" strokeWidth="2.4" />
      {outfit ? <path d={outfit} stroke="currentColor" strokeWidth="2.3" /> : null}
    </svg>
  );
}
