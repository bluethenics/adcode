import type {
  HardwareConnection,
  HardwareDesign,
  HardwarePart,
  HardwareSignalKind,
  Vec3Tuple,
} from "@t3tools/contracts";
import { findCatalogPin, getCatalogEntry, type HardwarePinSpec } from "./catalog.ts";

export interface Box3Mm {
  readonly min: Vec3Tuple;
  readonly max: Vec3Tuple;
}

export interface ResolvedHardwarePart {
  readonly part: HardwarePart;
  readonly center: Vec3Tuple;
  readonly rotDeg: Vec3Tuple;
  readonly size: Vec3Tuple;
  readonly bounds: Box3Mm;
  readonly mountParentId: string | null;
}

export interface ResolvedPinWorld {
  readonly partId: string;
  readonly pinName: string;
  readonly spec: HardwarePinSpec | undefined;
  readonly pos: Vec3Tuple;
}

export interface ResolvedConnectionRoute {
  readonly connection: HardwareConnection;
  readonly from: ResolvedPinWorld | null;
  readonly to: ResolvedPinWorld | null;
  readonly points: ReadonlyArray<Vec3Tuple>;
  readonly color: string;
  readonly signal: HardwareSignalKind;
}

export interface ResolvedHardwareLayout {
  readonly partsById: ReadonlyMap<string, ResolvedHardwarePart>;
  readonly parts: ReadonlyArray<ResolvedHardwarePart>;
  readonly routes: ReadonlyArray<ResolvedConnectionRoute>;
  readonly overallBounds: Box3Mm;
}

const DEG_TO_RAD = Math.PI / 180;

export function rotatePointDeg(point: Vec3Tuple, rotDeg: Vec3Tuple): Vec3Tuple {
  const [rx, ry, rz] = [rotDeg[0] * DEG_TO_RAD, rotDeg[1] * DEG_TO_RAD, rotDeg[2] * DEG_TO_RAD];
  let [x, y, z] = point;
  if (rx !== 0) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }
  if (ry !== 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }
  return [x, y, z];
}

function rotatedBounds(center: Vec3Tuple, size: Vec3Tuple, rotDeg: Vec3Tuple): Box3Mm {
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  if (rotDeg[0] === 0 && rotDeg[1] === 0 && rotDeg[2] === 0) {
    return {
      min: [center[0] - hx, center[1] - hy, center[2] - hz],
      max: [center[0] + hx, center[1] + hy, center[2] + hz],
    };
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const sx of [-hx, hx]) {
    for (const sy of [-hy, hy]) {
      for (const sz of [-hz, hz]) {
        const [rx, ry, rz] = rotatePointDeg([sx, sy, sz], rotDeg);
        const wx = center[0] + rx;
        const wy = center[1] + ry;
        const wz = center[2] + rz;
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wz < minZ) minZ = wz;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
        if (wz > maxZ) maxZ = wz;
      }
    }
  }
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
  };
}

export function signalColor(signal: HardwareSignalKind, voltage?: number): string {
  switch (signal) {
    case "power":
      if (voltage !== undefined && voltage >= 10) return "#f59e0b";
      if (voltage !== undefined && voltage <= 3.6) return "#f97316";
      return "#ef4444";
    case "ground":
      return "#18181b";
    case "i2c":
      return "#3b82f6";
    case "spi":
      return "#a855f7";
    case "uart":
      return "#10b981";
    case "pwm":
      return "#06b6d4";
    case "analog":
      return "#eab308";
    case "usb":
      return "#ec4899";
    case "motor":
      return "#f43f5e";
    case "mechanical":
      return "#94a3b8";
    case "gpio":
    default:
      return "#14b8a6";
  }
}

export function parseEndpointRef(ref: string): {
  readonly partId: string;
  readonly pinName: string | null;
} {
  const dot = ref.indexOf(".");
  if (dot === -1) return { partId: ref.trim(), pinName: null };
  return {
    partId: ref.slice(0, dot).trim(),
    pinName: ref.slice(dot + 1).trim() || null,
  };
}

export function resolvePinWorld(
  resolved: ResolvedHardwarePart,
  pinName: string | null,
): ResolvedPinWorld {
  const entry = getCatalogEntry(resolved.part.type);
  const spec = pinName ? findCatalogPin(resolved.part.type, pinName) : entry.pins[0];
  const scaleX = entry.defaultSize[0] > 0 ? resolved.size[0] / entry.defaultSize[0] : 1;
  const scaleY = entry.defaultSize[1] > 0 ? resolved.size[1] / entry.defaultSize[1] : 1;
  const scaleZ = entry.defaultSize[2] > 0 ? resolved.size[2] / entry.defaultSize[2] : 1;
  const local: Vec3Tuple = spec
    ? [spec.offset[0] * scaleX, spec.offset[1] * scaleY, spec.offset[2] * scaleZ]
    : [0, resolved.size[1] / 2, 0];
  const rotated = rotatePointDeg(local, resolved.rotDeg);
  return {
    partId: resolved.part.id,
    pinName: spec?.name ?? pinName ?? "CENTER",
    spec,
    pos: [
      resolved.center[0] + rotated[0],
      resolved.center[1] + rotated[1],
      resolved.center[2] + rotated[2],
    ],
  };
}

function inferSignal(
  connection: HardwareConnection,
  fromPin: ResolvedPinWorld | null,
  toPin: ResolvedPinWorld | null,
): HardwareSignalKind {
  if (connection.signal) return connection.signal;
  if (connection.kind === "mount" || connection.kind === "shaft") return "mechanical";
  if (fromPin?.spec && fromPin.spec.role !== "gpio") return fromPin.spec.role;
  if (toPin?.spec && toPin.spec.role !== "gpio") return toPin.spec.role;
  const net = (connection.net ?? "").toUpperCase();
  if (net === "GND" || net.includes("GND")) return "ground";
  if (
    net.includes("3V3") ||
    net.includes("5V") ||
    net.includes("12V") ||
    net.includes("VCC") ||
    net.includes("VBUS")
  ) {
    return "power";
  }
  if (net.includes("SDA") || net.includes("SCL") || net.includes("I2C")) return "i2c";
  if (net.includes("MOSI") || net.includes("MISO") || net.includes("SCK") || net.includes("SPI"))
    return "spi";
  if (net.includes("TX") || net.includes("RX") || net.includes("UART")) return "uart";
  if (net.includes("PWM")) return "pwm";
  return fromPin?.spec?.role ?? toPin?.spec?.role ?? "gpio";
}

function routeConnectionWaypoints(
  connection: HardwareConnection,
  from: ResolvedPinWorld,
  to: ResolvedPinWorld,
  routeIndex: number,
  partsById: ReadonlyMap<string, ResolvedHardwarePart>,
): ReadonlyArray<Vec3Tuple> {
  if (connection.waypoints && connection.waypoints.length >= 2) {
    return connection.waypoints;
  }
  const [x1, y1, z1] = from.pos;
  const [x2, y2, z2] = to.pos;
  if (connection.kind === "mount" || connection.kind === "shaft") {
    return [from.pos, to.pos];
  }

  // Lift wires gracefully above the connecting boards/components with slight per-net lane separation
  // so bundled wires look like clean real-world harnesses and avoid z-fighting.
  const fromPart = partsById.get(from.partId);
  const toPart = partsById.get(to.partId);
  const laneSpread = ((routeIndex % 5) - 2) * 1.1;
  const isTrace = connection.kind === "trace";
  const clearance = isTrace ? 0.45 : 4.5 + (routeIndex % 4) * 1.4;
  const maxLocalTop = Math.max(
    y1,
    y2,
    isTrace
      ? Math.max(y1, y2)
      : Math.max(fromPart?.bounds.max[1] ?? y1, toPart?.bounds.max[1] ?? y2),
  );
  const travelY = isTrace ? Math.max(y1, y2) + 0.35 : maxLocalTop + clearance;
  const midX = (x1 + x2) / 2 + laneSpread;

  if (Math.hypot(x2 - x1, y2 - y1, z2 - z1) < 2) {
    return [from.pos, to.pos];
  }

  return [
    [x1, y1, z1],
    [x1, travelY, z1],
    [midX, travelY, z1],
    [midX, travelY, z2],
    [x2, travelY, z2],
    [x2, y2, z2],
  ];
}

export function resolveHardwareLayout(design: HardwareDesign): ResolvedHardwareLayout {
  const rawById = new Map<string, HardwarePart>();
  for (const part of design.parts) {
    rawById.set(part.id, part);
  }
  const resolvedMap = new Map<string, ResolvedHardwarePart>();
  const visiting = new Set<string>();

  const resolvePart = (part: HardwarePart): ResolvedHardwarePart => {
    const cached = resolvedMap.get(part.id);
    if (cached) return cached;
    const entry = getCatalogEntry(part.type);
    const size: Vec3Tuple = part.size ?? entry.defaultSize;
    const rotDeg: Vec3Tuple = part.rot ?? [0, 0, 0];

    let center: Vec3Tuple = part.pos ?? [0, size[1] / 2, 0];
    let mountParentId: string | null = null;

    if (part.mount && !visiting.has(part.id)) {
      const parentRaw = rawById.get(part.mount.on);
      if (parentRaw && parentRaw.id !== part.id) {
        visiting.add(part.id);
        const parent = resolvePart(parentRaw);
        visiting.delete(part.id);
        mountParentId = parent.part.id;
        const face = part.mount.face ?? "top";
        const offset = part.mount.offset ?? [0, 0, 0];
        const selfBoundsLocal = rotatedBounds([0, 0, 0], size, rotDeg);
        const selfHalfX = (selfBoundsLocal.max[0] - selfBoundsLocal.min[0]) / 2;
        const selfHalfY = (selfBoundsLocal.max[1] - selfBoundsLocal.min[1]) / 2;
        const selfHalfZ = (selfBoundsLocal.max[2] - selfBoundsLocal.min[2]) / 2;
        const parentWall =
          typeof parent.part.params?.wallMm === "number" ? parent.part.params.wallMm : 2.5;

        switch (face) {
          case "top":
            center = [
              parent.center[0] + offset[0],
              parent.bounds.max[1] + selfHalfY + offset[1],
              parent.center[2] + offset[2],
            ];
            break;
          case "bottom":
            center = [
              parent.center[0] + offset[0],
              parent.bounds.min[1] - selfHalfY + offset[1],
              parent.center[2] + offset[2],
            ];
            break;
          case "front":
            center = [
              parent.center[0] + offset[0],
              parent.center[1] + offset[1],
              parent.bounds.max[2] + selfHalfZ + offset[2],
            ];
            break;
          case "back":
            center = [
              parent.center[0] + offset[0],
              parent.center[1] + offset[1],
              parent.bounds.min[2] - selfHalfZ + offset[2],
            ];
            break;
          case "right":
            center = [
              parent.bounds.max[0] + selfHalfX + offset[0],
              parent.center[1] + offset[1],
              parent.center[2] + offset[2],
            ];
            break;
          case "left":
            center = [
              parent.bounds.min[0] - selfHalfX + offset[0],
              parent.center[1] + offset[1],
              parent.center[2] + offset[2],
            ];
            break;
          case "inside":
            center = [
              parent.center[0] + offset[0],
              parent.bounds.min[1] + parentWall + selfHalfY + offset[1],
              parent.center[2] + offset[2],
            ];
            break;
        }
      }
    }

    const bounds = rotatedBounds(center, size, rotDeg);
    const resolved: ResolvedHardwarePart = {
      part,
      center,
      rotDeg,
      size,
      bounds,
      mountParentId,
    };
    resolvedMap.set(part.id, resolved);
    return resolved;
  };

  const parts = design.parts.map(resolvePart);

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const resolved of parts) {
    if (resolved.part.hidden) continue;
    if (resolved.bounds.min[0] < minX) minX = resolved.bounds.min[0];
    if (resolved.bounds.min[1] < minY) minY = resolved.bounds.min[1];
    if (resolved.bounds.min[2] < minZ) minZ = resolved.bounds.min[2];
    if (resolved.bounds.max[0] > maxX) maxX = resolved.bounds.max[0];
    if (resolved.bounds.max[1] > maxY) maxY = resolved.bounds.max[1];
    if (resolved.bounds.max[2] > maxZ) maxZ = resolved.bounds.max[2];
  }
  const overallBounds: Box3Mm = Number.isFinite(minX)
    ? { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] }
    : { min: [-20, 0, -20], max: [20, 20, 20] };

  const routes: ResolvedConnectionRoute[] = design.connections.map((connection, index) => {
    const fromParsed = parseEndpointRef(connection.from);
    const toParsed = parseEndpointRef(connection.to);
    const fromPart = resolvedMap.get(fromParsed.partId);
    const toPart = resolvedMap.get(toParsed.partId);
    const from = fromPart ? resolvePinWorld(fromPart, fromParsed.pinName) : null;
    const to = toPart ? resolvePinWorld(toPart, toParsed.pinName) : null;
    const signal = inferSignal(connection, from, to);
    const voltage = connection.voltage ?? from?.spec?.voltage ?? to?.spec?.voltage;
    const color = connection.color ?? signalColor(signal, voltage);
    const points =
      from && to ? routeConnectionWaypoints(connection, from, to, index, resolvedMap) : [];
    return {
      connection,
      from,
      to,
      points,
      color,
      signal,
    };
  });

  return {
    partsById: resolvedMap,
    parts,
    routes,
    overallBounds,
  };
}
