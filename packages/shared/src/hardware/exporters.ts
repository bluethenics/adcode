import type {
  HardwareDesign,
  HardwareExportFormat,
  HardwareExportResult,
  Vec3Tuple,
} from "@t3tools/contracts";
import { getCatalogEntry } from "./catalog.ts";
import { resolveHardwareLayout, rotatePointDeg } from "./geometry.ts";
import { verifyHardwareDesign } from "./verify.ts";

interface BoxTriangles {
  readonly name: string;
  readonly triangles: ReadonlyArray<readonly [Vec3Tuple, Vec3Tuple, Vec3Tuple]>;
}

function makeBoxTriangles(
  name: string,
  center: Vec3Tuple,
  size: Vec3Tuple,
  rotDeg: Vec3Tuple,
): BoxTriangles {
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  const localCorners: ReadonlyArray<Vec3Tuple> = [
    [-hx, -hy, -hz],
    [hx, -hy, -hz],
    [hx, hy, -hz],
    [-hx, hy, -hz],
    [-hx, -hy, hz],
    [hx, -hy, hz],
    [hx, hy, hz],
    [-hx, hy, hz],
  ];
  const corners: Vec3Tuple[] = localCorners.map((p) => {
    const r = rotatePointDeg(p, rotDeg);
    return [center[0] + r[0], center[1] + r[1], center[2] + r[2]];
  });

  const faces: ReadonlyArray<readonly [number, number, number, number]> = [
    [4, 5, 6, 7],
    [1, 0, 3, 2],
    [5, 1, 2, 6],
    [0, 4, 7, 3],
    [3, 7, 6, 2],
    [0, 1, 5, 4],
  ];

  const triangles: Array<readonly [Vec3Tuple, Vec3Tuple, Vec3Tuple]> = [];
  for (const [a, b, c, d] of faces) {
    triangles.push([corners[a]!, corners[b]!, corners[c]!]);
    triangles.push([corners[a]!, corners[c]!, corners[d]!]);
  }
  return { name, triangles };
}

function triangleNormal(a: Vec3Tuple, b: Vec3Tuple, c: Vec3Tuple): Vec3Tuple {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function collectMeshParts(design: HardwareDesign): BoxTriangles[] {
  const layout = resolveHardwareLayout(design);
  const groups: BoxTriangles[] = [];
  for (const part of layout.parts) {
    if (part.part.hidden) continue;
    const entry = getCatalogEntry(part.part.type);
    if (entry.isEnclosure) {
      // Export realistic 5-wall hollow enclosure tray + lid panel so it is actually 3D-printable.
      const wall = typeof part.part.params?.wallMm === "number" ? part.part.params.wallMm : 2.5;
      const [w, h, d] = part.size;
      const [cx, cy, cz] = part.center;
      groups.push(
        makeBoxTriangles(
          `${part.part.id}_bottom`,
          [cx, cy - h / 2 + wall / 2, cz],
          [w, wall, d],
          part.rotDeg,
        ),
        makeBoxTriangles(
          `${part.part.id}_front`,
          [cx, cy, cz + d / 2 - wall / 2],
          [w, h, wall],
          part.rotDeg,
        ),
        makeBoxTriangles(
          `${part.part.id}_back`,
          [cx, cy, cz - d / 2 + wall / 2],
          [w, h, wall],
          part.rotDeg,
        ),
        makeBoxTriangles(
          `${part.part.id}_left`,
          [cx - w / 2 + wall / 2, cy, cz],
          [wall, h, Math.max(1, d - wall * 2)],
          part.rotDeg,
        ),
        makeBoxTriangles(
          `${part.part.id}_right`,
          [cx + w / 2 - wall / 2, cy, cz],
          [wall, h, Math.max(1, d - wall * 2)],
          part.rotDeg,
        ),
      );
    } else {
      groups.push(makeBoxTriangles(part.part.id, part.center, part.size, part.rotDeg));
    }
  }
  return groups;
}

function exportStl(design: HardwareDesign): string {
  const safeName = design.name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const lines: string[] = [`solid ${safeName}`];
  for (const group of collectMeshParts(design)) {
    for (const [a, b, c] of group.triangles) {
      const [nx, ny, nz] = triangleNormal(a, b, c);
      lines.push(`  facet normal ${nx.toFixed(5)} ${ny.toFixed(5)} ${nz.toFixed(5)}`);
      lines.push("    outer loop");
      lines.push(`      vertex ${a[0].toFixed(3)} ${a[1].toFixed(3)} ${a[2].toFixed(3)}`);
      lines.push(`      vertex ${b[0].toFixed(3)} ${b[1].toFixed(3)} ${b[2].toFixed(3)}`);
      lines.push(`      vertex ${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`);
      lines.push("    endloop");
      lines.push("  endfacet");
    }
  }
  lines.push(`endsolid ${safeName}`);
  return lines.join("\n");
}

function exportObj(design: HardwareDesign): string {
  const lines: string[] = [
    `# ADCode 3D Hardware Lab OBJ Export`,
    `# Design: ${design.name}`,
    `# Units: mm`,
  ];
  let vertexOffset = 1;
  for (const group of collectMeshParts(design)) {
    lines.push(`o ${group.name}`);
    for (const [a, b, c] of group.triangles) {
      lines.push(`v ${a[0].toFixed(3)} ${a[1].toFixed(3)} ${a[2].toFixed(3)}`);
      lines.push(`v ${b[0].toFixed(3)} ${b[1].toFixed(3)} ${b[2].toFixed(3)}`);
      lines.push(`v ${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`);
      lines.push(`f ${vertexOffset} ${vertexOffset + 1} ${vertexOffset + 2}`);
      vertexOffset += 3;
    }
  }
  return lines.join("\n");
}

function csvEscape(value: string | number): string {
  const str = String(value);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function exportBomCsv(design: HardwareDesign): string {
  const report = verifyHardwareDesign(design);
  const header = [
    "Part Type",
    "Component",
    "Category",
    "Qty",
    "Designators",
    "Unit Mass (g)",
    "Total Mass (g)",
    "Unit Cost (USD)",
    "Total Cost (USD)",
  ];
  const rows = report.bom.map((item) =>
    [
      item.type,
      item.label,
      item.category,
      item.qty,
      item.partIds.join(" "),
      item.unitMassG,
      item.totalMassG,
      item.unitCostUsd.toFixed(2),
      item.totalCostUsd.toFixed(2),
    ]
      .map(csvEscape)
      .join(","),
  );
  return [header.join(","), ...rows].join("\n");
}

function exportKicadNetlist(design: HardwareDesign): string {
  const nets = new Map<string, Set<string>>();
  for (const conn of design.connections) {
    if (conn.kind === "mount" || conn.kind === "shaft" || conn.signal === "mechanical") continue;
    const netName = conn.net ?? conn.id;
    const nodes = nets.get(netName) ?? new Set<string>();
    nodes.add(conn.from);
    nodes.add(conn.to);
    nets.set(netName, nodes);
  }
  const components = design.parts
    .map((part) => {
      const entry = getCatalogEntry(part.type);
      return `    (comp (ref "${part.id}") (value "${part.label ?? entry.name}") (footprint "ADCode:${part.type}"))`;
    })
    .join("\n");
  let netCode = 1;
  const netBlocks = Array.from(nets.entries())
    .map(([name, nodes]) => {
      const code = netCode++;
      const nodeLines = Array.from(nodes)
        .map((ep) => {
          const [ref, pin] = ep.split(".");
          return `      (node (ref "${ref ?? ep}") (pin "${pin ?? "1"}"))`;
        })
        .join("\n");
      return `    (net (code "${code}") (name "${name}")\n${nodeLines})`;
    })
    .join("\n");

  return [
    '(export (version "E")',
    `  (design (source "${design.name}") (tool "ADCode 3D Hardware Lab"))`,
    "  (components",
    components,
    "  )",
    "  (nets",
    netBlocks,
    "  )",
    ")",
  ].join("\n");
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function exportSvgSchematic(design: HardwareDesign): string {
  const layout = resolveHardwareLayout(design);
  const report = verifyHardwareDesign(design, undefined, layout);
  const elecParts = design.parts.filter(
    (p) => !getCatalogEntry(p.type).isEnclosure && !getCatalogEntry(p.type).isFastener,
  );

  const cols = Math.max(2, Math.ceil(Math.sqrt(elecParts.length)));
  const cardW = 190;
  const cardH = 112;
  const gapX = 64;
  const gapY = 58;
  const padX = 44;
  const padY = 66;
  const rows = Math.max(1, Math.ceil(elecParts.length / cols));
  const width = padX * 2 + cols * cardW + (cols - 1) * gapX;
  const height = padY + rows * cardH + (rows - 1) * gapY + 56;

  const pinCoords = new Map<string, { x: number; y: number }>();
  const cardSvg: string[] = [];

  elecParts.forEach((part, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = padX + col * (cardW + gapX);
    const y = padY + row * (cardH + gapY);
    const entry = getCatalogEntry(part.type);
    const pins = entry.pins.filter((p) => p.role !== "mechanical").slice(0, 8);
    const leftPins = pins.filter((_, i) => i % 2 === 0);
    const rightPins = pins.filter((_, i) => i % 2 === 1);

    cardSvg.push(
      `<g data-part-id="${escapeXml(part.id)}">`,
      `  <rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="8" fill="#18181b" stroke="#3f3f46" stroke-width="1.5"/>`,
      `  <rect x="${x}" y="${y}" width="${cardW}" height="24" rx="8" fill="#27272a"/>`,
      `  <text x="${x + 10}" y="${y + 16}" font-size="11" font-weight="600" fill="#f4f4f5" font-family="ui-monospace,monospace">${escapeXml(part.id)}</text>`,
      `  <text x="${x + cardW - 10}" y="${y + 16}" text-anchor="end" font-size="9" fill="#a1a1aa" font-family="ui-sans-serif,system-ui">${escapeXml(part.type)}</text>`,
    );

    leftPins.forEach((pinSpec, pi) => {
      const py = y + 40 + pi * 18;
      pinCoords.set(`${part.id}.${pinSpec.name}`, { x, y: py });
      cardSvg.push(
        `  <circle cx="${x}" cy="${py}" r="3.2" fill="#f59e0b"/>`,
        `  <text x="${x + 8}" y="${py + 3}" font-size="9.5" fill="#d4d4d8" font-family="ui-monospace,monospace">${escapeXml(pinSpec.name)}</text>`,
      );
    });
    rightPins.forEach((pinSpec, pi) => {
      const py = y + 40 + pi * 18;
      pinCoords.set(`${part.id}.${pinSpec.name}`, { x: x + cardW, y: py });
      cardSvg.push(
        `  <circle cx="${x + cardW}" cy="${py}" r="3.2" fill="#38bdf8"/>`,
        `  <text x="${x + cardW - 8}" y="${py + 3}" text-anchor="end" font-size="9.5" fill="#d4d4d8" font-family="ui-monospace,monospace">${escapeXml(pinSpec.name)}</text>`,
      );
    });

    cardSvg.push("</g>");
  });

  const wireSvg: string[] = [];
  layout.routes.forEach((route, idx) => {
    if (!route.from || !route.to) return;
    const a = pinCoords.get(`${route.from.partId}.${route.from.pinName}`);
    const b = pinCoords.get(`${route.to.partId}.${route.to.pinName}`);
    if (!a || !b) return;
    const bendOffset = ((idx % 5) - 2) * 8;
    const midX = (a.x + b.x) / 2 + bendOffset;
    const stroke = route.color === "#18181b" ? "#71717a" : route.color;
    wireSvg.push(
      `<path data-connection-id="${escapeXml(route.connection.id)}" d="M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-opacity="0.88" stroke-linejoin="round"/>`,
    );
  });

  const badgeColor = report.passed ? "#16a34a" : "#dc2626";
  const badgeText = report.passed ? `PASS ${report.score}/100` : `${report.errors} ERRORS`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    `  <rect width="100%" height="100%" fill="#09090b"/>`,
    `  <text x="${padX}" y="32" font-size="15" font-weight="600" fill="#fafafa" font-family="ui-sans-serif,system-ui">${escapeXml(design.name)}: Schematic</text>`,
    `  <text x="${padX}" y="48" font-size="11" fill="#a1a1aa" font-family="ui-monospace,monospace">${design.parts.length} parts · ${design.connections.length} nets · ${report.totalCurrentMa}mA · ${report.totalMassG}g</text>`,
    `  <rect x="${width - padX - 110}" y="18" width="110" height="24" rx="12" fill="${badgeColor}" fill-opacity="0.2" stroke="${badgeColor}"/>`,
    `  <text x="${width - padX - 55}" y="34" text-anchor="middle" font-size="10.5" font-weight="600" fill="${badgeColor}" font-family="ui-monospace,monospace">${escapeXml(badgeText)}</text>`,
    ...wireSvg,
    ...cardSvg,
    "</svg>",
  ].join("\n");
}

export function exportHardwareDesign(
  design: HardwareDesign,
  format: HardwareExportFormat,
): HardwareExportResult {
  const slug =
    design.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "hardware-build";

  let content: string;
  let filename: string;
  let mimeType: string;

  switch (format) {
    case "stl":
      content = exportStl(design);
      filename = `${slug}.stl`;
      mimeType = "model/stl";
      break;
    case "obj":
      content = exportObj(design);
      filename = `${slug}.obj`;
      mimeType = "text/plain;charset=utf-8";
      break;
    case "bom_csv":
      content = exportBomCsv(design);
      filename = `${slug}-bom.csv`;
      mimeType = "text/csv;charset=utf-8";
      break;
    case "kicad_net":
      content = exportKicadNetlist(design);
      filename = `${slug}.net`;
      mimeType = "text/plain;charset=utf-8";
      break;
    case "svg_schematic":
      content = exportSvgSchematic(design);
      filename = `${slug}-schematic.svg`;
      mimeType = "image/svg+xml";
      break;
  }

  const bytes = new TextEncoder().encode(content).byteLength;
  return {
    format,
    filename,
    mimeType,
    content,
    bytes,
  };
}
