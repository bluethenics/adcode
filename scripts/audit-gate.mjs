#!/usr/bin/env node
// The release workflow's dependency gate: `npm audit --audit-level=high`, with one kind of
// narrow, dated exception - a package that only build tools reach, and for which no
// fixed version works with those tools yet. Added with the owner's approval on 2 Dec 2026.
//
// Electron and Monaco are devDependencies but ship in the desktop app, so dev packages cannot
// simply be skipped (`--omit=dev` would hide them). Instead an exception names the package,
// the top-level dependencies allowed to reach it, and an expiry date. If anything else comes
// to depend on it, or the date passes, the gate fails again.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const EXCEPTIONS = [
  {
    name: "tar",
    // node-gyp 12 (via electron-builder -> @electron/rebuild) unpacks Node headers with
    // tar 7; tar 8, the first fixed line, changed extract() and breaks node-pty's build.
    // Only archives from nodejs.org and Electron's own downloads pass through it, on the
    // CI runner, never in the shipped app.
    allowedRoots: ["electron-builder"],
    expires: "2027-01-15",
  },
];

const SEVERE = new Set(["high", "critical"]);

function audit() {
  let out;
  try {
    out = execFileSync("npm", ["audit", "--json"], { encoding: "utf8", shell: process.platform === "win32", maxBuffer: 64 << 20 });
  } catch (error) {
    out = error.stdout; // npm audit exits non-zero whenever it finds anything
  }
  return JSON.parse(out);
}

// Which top-level dependencies reach `target`, by package name through package-lock.json.
// Matching by name over-approximates, so the check errs towards failing.
function rootsReaching(target) {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const pkgs = lock.packages ?? {};
  const depsOf = new Map();
  for (const [location, entry] of Object.entries(pkgs)) {
    if (!location) continue;
    const name = entry.name ?? location.slice(location.lastIndexOf("node_modules/") + "node_modules/".length);
    const set = depsOf.get(name) ?? new Set();
    for (const key of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      for (const dep of Object.keys(entry[key] ?? {})) set.add(dep);
    }
    depsOf.set(name, set);
  }
  const root = pkgs[""] ?? {};
  const topLevel = [...Object.keys(root.dependencies ?? {}), ...Object.keys(root.devDependencies ?? {}), ...Object.keys(root.optionalDependencies ?? {})];
  const reaches = (start) => {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const name = queue.shift();
      if (name === target) return true;
      for (const dep of depsOf.get(name) ?? []) if (!seen.has(dep)) { seen.add(dep); queue.push(dep); }
    }
    return false;
  };
  return topLevel.filter(reaches);
}

const report = audit();
const today = new Date().toISOString().slice(0, 10);
const failures = [];
for (const [name, finding] of Object.entries(report.vulnerabilities ?? {})) {
  if (!SEVERE.has(finding.severity)) continue;
  const exception = EXCEPTIONS.find((e) => e.name === name);
  if (!exception) { failures.push(`${finding.severity} ${name} ${finding.range}`); continue; }
  if (today > exception.expires) { failures.push(`${finding.severity} ${name}: its exception expired ${exception.expires}`); continue; }
  const roots = rootsReaching(name);
  const outside = roots.filter((r) => !exception.allowedRoots.includes(r));
  if (outside.length) { failures.push(`${finding.severity} ${name}: now also reached through ${outside.join(", ")}`); continue; }
  console.log(`allowed until ${exception.expires}: ${finding.severity} ${name} ${finding.range} (only via ${roots.join(", ")})`);
}

const counts = report.metadata?.vulnerabilities ?? {};
console.log(`npm audit: ${counts.critical ?? 0} critical, ${counts.high ?? 0} high, ${counts.moderate ?? 0} moderate`);
if (failures.length) {
  console.error("High or critical advisories:\n  " + failures.join("\n  "));
  process.exit(1);
}
