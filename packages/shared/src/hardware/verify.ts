import type {
  HardwareBomItem,
  HardwareCheckIssue,
  HardwareDesign,
  HardwarePowerRailSummary,
  HardwareSimulationStimulus,
  HardwareTestResult,
  HardwareVerificationReport,
} from "@t3tools/contracts";
import { findCatalogPin, getCatalogEntry } from "./catalog.ts";
import {
  parseEndpointRef,
  resolveHardwareLayout,
  type Box3Mm,
  type ResolvedHardwareLayout,
  type ResolvedHardwarePart,
} from "./geometry.ts";

export interface SimulatedPartState {
  readonly partId: string;
  readonly powered: boolean;
  readonly active: boolean;
  readonly voltageV: number;
  readonly drawMa: number;
  readonly ledGlow: number;
  readonly rpm: number;
  readonly servoAngleDeg: number;
  readonly displayLines: ReadonlyArray<string>;
  readonly tempC: number;
}

export interface HardwareSimulationState {
  readonly powerOn: boolean;
  readonly env: {
    readonly temperatureC: number;
    readonly humidityPct: number;
    readonly distanceCm: number;
    readonly lightLux: number;
  };
  readonly inputs: Readonly<Record<string, number>>;
  readonly netVoltages: Readonly<Record<string, number>>;
  readonly activeNets: ReadonlySet<string>;
  readonly parts: Readonly<Record<string, SimulatedPartState>>;
  readonly totalCurrentMa: number;
  readonly totalPowerMw: number;
}

interface NetCluster {
  readonly id: string;
  readonly names: Set<string>;
  readonly endpoints: Array<{
    readonly partId: string;
    readonly pinName: string;
    readonly connectionId: string;
  }>;
  readonly connectionIds: Set<string>;
}

const DEFAULT_ENV = {
  temperatureC: 24.5,
  humidityPct: 48,
  distanceCm: 32,
  lightLux: 420,
} as const;

function buildNetClusters(design: HardwareDesign): ReadonlyArray<NetCluster> {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let curr = parent.get(key) ?? key;
    if (curr !== key) {
      curr = find(curr);
      parent.set(key, curr);
    }
    return curr;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const electrical = design.connections.filter(
    (c) => c.kind !== "mount" && c.kind !== "shaft" && c.signal !== "mechanical",
  );
  const netAnchor = new Map<string, string>();

  for (const conn of electrical) {
    const fromKey = conn.from.trim();
    const toKey = conn.to.trim();
    if (!parent.has(fromKey)) parent.set(fromKey, fromKey);
    if (!parent.has(toKey)) parent.set(toKey, toKey);
    union(fromKey, toKey);
    const net = conn.net?.trim().toUpperCase();
    if (net) {
      const existing = netAnchor.get(net);
      if (existing) {
        union(existing, fromKey);
      } else {
        netAnchor.set(net, fromKey);
      }
    }
  }

  const clusters = new Map<string, NetCluster>();
  for (const conn of electrical) {
    const root = find(conn.from.trim());
    let cluster = clusters.get(root);
    if (!cluster) {
      cluster = {
        id: root,
        names: new Set<string>(),
        endpoints: [],
        connectionIds: new Set<string>(),
      };
      clusters.set(root, cluster);
    }
    if (conn.net?.trim()) cluster.names.add(conn.net.trim().toUpperCase());
    cluster.connectionIds.add(conn.id);
    const fromRef = parseEndpointRef(conn.from);
    const toRef = parseEndpointRef(conn.to);
    if (fromRef.pinName) {
      cluster.endpoints.push({
        partId: fromRef.partId,
        pinName: fromRef.pinName,
        connectionId: conn.id,
      });
    }
    if (toRef.pinName) {
      cluster.endpoints.push({
        partId: toRef.partId,
        pinName: toRef.pinName,
        connectionId: conn.id,
      });
    }
  }

  return Array.from(clusters.values());
}

export function simulateHardware(
  design: HardwareDesign,
  stimulus?: HardwareSimulationStimulus,
): HardwareSimulationState {
  const powerOn = stimulus?.powerOn ?? true;
  const env = {
    temperatureC: stimulus?.env?.temperatureC ?? DEFAULT_ENV.temperatureC,
    humidityPct: stimulus?.env?.humidityPct ?? DEFAULT_ENV.humidityPct,
    distanceCm: stimulus?.env?.distanceCm ?? DEFAULT_ENV.distanceCm,
    lightLux: stimulus?.env?.lightLux ?? DEFAULT_ENV.lightLux,
  };
  const inputs: Record<string, number> = { ...stimulus?.inputs };
  const partById = new Map(design.parts.map((p) => [p.id, p]));
  const clusters = buildNetClusters(design);

  const clusterVoltage = new Map<string, number>();
  const clusterIsGnd = new Set<string>();

  // Pass 1: primary supplies (batteries, USB-C, PCIe slot) and ground nets.
  for (const cluster of clusters) {
    let isGnd = false;
    let sourceV = 0;
    for (const name of cluster.names) {
      if (name === "GND" || name.includes("GND")) isGnd = true;
    }
    for (const ep of cluster.endpoints) {
      const part = partById.get(ep.partId);
      if (!part) continue;
      const entry = getCatalogEntry(part.type);
      const pinSpec = findCatalogPin(part.type, ep.pinName);
      if (pinSpec?.direction === "ground" || pinSpec?.role === "ground") {
        isGnd = true;
      }
      if (powerOn && !entry.requiresPower && entry.supplyRails) {
        const rail = entry.supplyRails.find(
          (r) =>
            r.pin.toUpperCase() === ep.pinName.toUpperCase() ||
            (pinSpec && r.pin.toUpperCase() === pinSpec.name.toUpperCase()),
        );
        if (rail) sourceV = Math.max(sourceV, rail.voltageV);
      }
    }
    if (isGnd) clusterIsGnd.add(cluster.id);
    if (sourceV > 0 && !isGnd) clusterVoltage.set(cluster.id, sourceV);
  }

  // Helper: map each part -> set of cluster IDs connected to its pins
  const partClusters = new Map<string, Array<{ pinName: string; clusterId: string }>>();
  for (const cluster of clusters) {
    for (const ep of cluster.endpoints) {
      const list = partClusters.get(ep.partId) ?? [];
      list.push({ pinName: ep.pinName, clusterId: cluster.id });
      partClusters.set(ep.partId, list);
    }
  }

  const isPartPowered = (partId: string): { powered: boolean; voltageV: number } => {
    const part = partById.get(partId);
    if (!part || !powerOn) return { powered: false, voltageV: 0 };
    const entry = getCatalogEntry(part.type);
    const links = partClusters.get(partId) ?? [];
    let hasGnd = false;
    let maxV = 0;
    for (const link of links) {
      const pinSpec = findCatalogPin(part.type, link.pinName);
      if (
        clusterIsGnd.has(link.clusterId) &&
        (pinSpec?.role === "ground" || pinSpec?.direction === "ground")
      ) {
        hasGnd = true;
      }
      const v = clusterVoltage.get(link.clusterId) ?? 0;
      if (v > 0 && pinSpec?.direction !== "ground") {
        maxV = Math.max(maxV, v);
      }
    }
    if (!entry.requiresPower && entry.supplyRails && entry.supplyRails.length > 0) {
      return { powered: true, voltageV: entry.supplyRails[0]!.voltageV };
    }
    // Also consider LEDs / buzzers driven from a powered MCU GPIO or rail
    if (part.type === "led" || part.type === "speaker") {
      return { powered: hasGnd && maxV > 0, voltageV: maxV };
    }
    return { powered: hasGnd && maxV > 0, voltageV: maxV };
  };

  // Pass 2 & 3: propagate secondary regulators (buck converters, MCU 3.3V LDOs, GPIO logic).
  for (let pass = 0; pass < 3; pass++) {
    for (const part of design.parts) {
      const entry = getCatalogEntry(part.type);
      const status = isPartPowered(part.id);
      if (!status.powered) continue;
      const links = partClusters.get(part.id) ?? [];
      for (const link of links) {
        if (clusterIsGnd.has(link.clusterId)) continue;
        const pinSpec = findCatalogPin(part.type, link.pinName);
        if (entry.supplyRails) {
          const rail = entry.supplyRails.find(
            (r) =>
              r.pin.toUpperCase() === link.pinName.toUpperCase() ||
              (pinSpec && r.pin.toUpperCase() === pinSpec.name.toUpperCase()),
          );
          if (rail) {
            clusterVoltage.set(
              link.clusterId,
              Math.max(clusterVoltage.get(link.clusterId) ?? 0, rail.voltageV),
            );
          }
        }
        // Active MCU drives signal/PWM/GPIO outputs when powered
        if (
          pinSpec &&
          (pinSpec.direction === "out" || pinSpec.direction === "bidir") &&
          pinSpec.role !== "mechanical" &&
          pinSpec.role !== "ground"
        ) {
          const outV = pinSpec.voltage ?? 3.3;
          clusterVoltage.set(
            link.clusterId,
            Math.max(clusterVoltage.get(link.clusterId) ?? 0, outV),
          );
        }
      }
    }
  }

  const netVoltages: Record<string, number> = {};
  const activeNets = new Set<string>();
  for (const cluster of clusters) {
    const v = clusterIsGnd.has(cluster.id) ? 0 : (clusterVoltage.get(cluster.id) ?? 0);
    const label = cluster.names.values().next().value ?? cluster.id;
    netVoltages[label] = v;
    for (const name of cluster.names) {
      netVoltages[name] = v;
    }
    if (v > 0) {
      activeNets.add(cluster.id);
      for (const name of cluster.names) activeNets.add(name);
      for (const connId of cluster.connectionIds) activeNets.add(connId);
    }
  }

  // Check if any interactive input button/knob is pressed or adjusted
  const anyButtonPressed = design.parts.some((p) => p.type === "button" && (inputs[p.id] ?? 0) > 0);
  const knobValues = design.parts
    .filter((p) => p.type === "rotary_encoder" || p.type === "potentiometer")
    .map((p) => inputs[p.id])
    .filter((v): v is number => typeof v === "number");
  const primaryKnob = knobValues[0] ?? 50;

  // Check if thermal cooling is present near high-power chips
  const hasCoolingFan = design.parts.some(
    (p) => p.type === "fan_40mm" && isPartPowered(p.id).powered,
  );
  const hasHeatsink = design.parts.some((p) => p.type === "heatsink");

  const partsState: Record<string, SimulatedPartState> = {};
  let totalCurrentMa = 0;
  let totalPowerMw = 0;

  for (const part of design.parts) {
    const entry = getCatalogEntry(part.type);
    const { powered, voltageV } = isPartPowered(part.id);
    const overrideInput = inputs[part.id];

    let active = powered;
    let ledGlow = 0;
    let rpm = 0;
    let servoAngleDeg = 90;
    let displayLines: string[] = [];

    if (part.type === "led") {
      const pressed = typeof overrideInput === "number" ? overrideInput > 0 : true;
      active = powered && pressed;
      ledGlow = active ? (anyButtonPressed ? 1.0 : 0.82) : 0;
    } else if (part.type === "fan_40mm") {
      active = powered;
      const thermalFactor = Math.min(1, Math.max(0.35, (env.temperatureC - 15) / 45));
      rpm = active ? Math.round(4500 * thermalFactor * (0.5 + primaryKnob / 100)) : 0;
    } else if (part.type === "motor_dc" || part.type === "motor_stepper") {
      active = powered;
      rpm = active ? Math.round(180 * (0.4 + primaryKnob / 100)) : 0;
    } else if (part.type === "wheel" || part.type === "gear") {
      const drivenByMotor = design.parts.some(
        (other) =>
          (other.type === "motor_dc" || other.type === "motor_stepper") &&
          isPartPowered(other.id).powered,
      );
      active = drivenByMotor;
      rpm = drivenByMotor ? Math.round(120 * (0.4 + primaryKnob / 100)) : 0;
    } else if (part.type === "servo_sg90") {
      active = powered;
      servoAngleDeg = active
        ? Math.round(Math.min(180, Math.max(0, (env.distanceCm / 100) * 180)))
        : 0;
    } else if (part.type === "oled_096" || part.type === "tft_display") {
      active = powered;
      if (active) {
        const customText =
          typeof part.params?.screenText === "string" && part.params.screenText.trim().length > 0
            ? part.params.screenText.trim()
            : null;
        displayLines = customText
          ? customText.split("\n").slice(0, 4)
          : [
              design.name.slice(0, 18).toUpperCase(),
              `T:${env.temperatureC.toFixed(1)}C  H:${Math.round(env.humidityPct)}%`,
              `D:${Math.round(env.distanceCm)}cm  ${anyButtonPressed ? "BTN:ON" : "READY"}`,
              `PWR ${voltageV.toFixed(1)}V  OK`,
            ];
      }
    } else if (part.type === "button") {
      active = (overrideInput ?? 0) > 0;
    } else if (part.type === "rotary_encoder" || part.type === "potentiometer") {
      active = powered || typeof overrideInput === "number";
    }

    const drawMa = active ? (entry.drawMa ?? 0) : 0;
    const powerMw = drawMa * (voltageV || entry.nominalVoltage || 3.3);
    const thermalResistance = hasCoolingFan ? 6 : hasHeatsink ? 12 : 26;
    const tempC = Number((env.temperatureC + (powerMw / 1000) * thermalResistance).toFixed(1));

    totalCurrentMa += drawMa;
    totalPowerMw += powerMw;

    partsState[part.id] = {
      partId: part.id,
      powered,
      active,
      voltageV,
      drawMa,
      ledGlow,
      rpm,
      servoAngleDeg,
      displayLines,
      tempC,
    };
  }

  return {
    powerOn,
    env,
    inputs,
    netVoltages,
    activeNets,
    parts: partsState,
    totalCurrentMa: Number(totalCurrentMa.toFixed(1)),
    totalPowerMw: Number(totalPowerMw.toFixed(1)),
  };
}

function boxOverlapDepth(a: Box3Mm, b: Box3Mm): number {
  const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
  const oy = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1]);
  const oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
  if (ox <= 0 || oy <= 0 || oz <= 0) return 0;
  return Math.min(ox, oy, oz);
}

function isBoxInsideEnclosure(
  inner: Box3Mm,
  enclosure: ResolvedHardwarePart,
): {
  readonly fits: boolean;
  readonly overflowMm: number;
} {
  const wall =
    typeof enclosure.part.params?.wallMm === "number" ? enclosure.part.params.wallMm : 2.5;
  const innerMinX = enclosure.bounds.min[0] + wall - 0.5;
  const innerMinY = enclosure.bounds.min[1] + wall - 0.5;
  const innerMinZ = enclosure.bounds.min[2] + wall - 0.5;
  const innerMaxX = enclosure.bounds.max[0] - wall + 0.5;
  const innerMaxY = enclosure.bounds.max[1] - wall + 0.5;
  const innerMaxZ = enclosure.bounds.max[2] - wall + 0.5;

  const overflow = Math.max(
    0,
    innerMinX - inner.min[0],
    innerMinY - inner.min[1],
    innerMinZ - inner.min[2],
    inner.max[0] - innerMaxX,
    inner.max[1] - innerMaxY,
    inner.max[2] - innerMaxZ,
  );
  return { fits: overflow <= 0.5, overflowMm: Number(overflow.toFixed(2)) };
}

function shouldSkipCollisionPair(a: ResolvedHardwarePart, b: ResolvedHardwarePart): boolean {
  const entryA = getCatalogEntry(a.part.type);
  const entryB = getCatalogEntry(b.part.type);
  if (entryA.isEnclosure || entryB.isEnclosure) return true;
  if (a.mountParentId === b.part.id || b.mountParentId === a.part.id) return true;
  if (entryA.isFastener || entryB.isFastener) return true;
  // Heatsink directly seated on an IC or board
  if (
    (a.part.type === "heatsink" && (b.part.type === "ic_chip" || entryB.isBoard)) ||
    (b.part.type === "heatsink" && (a.part.type === "ic_chip" || entryA.isBoard))
  ) {
    return true;
  }
  return false;
}

export function verifyHardwareDesign(
  design: HardwareDesign,
  stimulus?: HardwareSimulationStimulus,
  precomputedLayout?: ResolvedHardwareLayout,
): HardwareVerificationReport {
  const layout = precomputedLayout ?? resolveHardwareLayout(design);
  const sim = simulateHardware(design, stimulus);
  const issues: HardwareCheckIssue[] = [];
  let issueCounter = 0;
  const pushIssue = (issue: Omit<HardwareCheckIssue, "id">) => {
    issueCounter += 1;
    issues.push({ id: `chk_${issueCounter}`, ...issue });
  };

  // ── 1. Electrical Rule Checks (ERC) ────────────────────────────────────────
  const partIds = new Set(design.parts.map((p) => p.id));
  for (const conn of design.connections) {
    const from = parseEndpointRef(conn.from);
    const to = parseEndpointRef(conn.to);
    if (!partIds.has(from.partId)) {
      pushIssue({
        severity: "error",
        category: "erc",
        code: "ERR_MISSING_PART",
        message: `Connection "${conn.id}" references missing source part "${from.partId}".`,
        connectionIds: [conn.id],
        suggestedFix: `Remove connection "${conn.id}" or add part "${from.partId}".`,
      });
      continue;
    }
    if (!partIds.has(to.partId)) {
      pushIssue({
        severity: "error",
        category: "erc",
        code: "ERR_MISSING_PART",
        message: `Connection "${conn.id}" references missing target part "${to.partId}".`,
        connectionIds: [conn.id],
        suggestedFix: `Remove connection "${conn.id}" or add part "${to.partId}".`,
      });
      continue;
    }
    const fromPart = layout.partsById.get(from.partId)!;
    const toPart = layout.partsById.get(to.partId)!;
    const fromPin = from.pinName ? findCatalogPin(fromPart.part.type, from.pinName) : undefined;
    const toPin = to.pinName ? findCatalogPin(toPart.part.type, to.pinName) : undefined;

    // Catch classic UART TX->TX / RX->RX mistakes
    if (fromPin?.role === "uart" && toPin?.role === "uart") {
      if (fromPin.direction === "out" && toPin.direction === "out") {
        pushIssue({
          severity: "error",
          category: "erc",
          code: "ERR_UART_TX_TO_TX",
          message: `UART contention on "${conn.id}": ${conn.from} (TX) is wired to ${conn.to} (TX).`,
          partIds: [from.partId, to.partId],
          connectionIds: [conn.id],
          suggestedFix: `Connect ${from.partId}.TX to ${to.partId}.RX instead.`,
        });
      } else if (fromPin.direction === "in" && toPin.direction === "in") {
        pushIssue({
          severity: "warning",
          category: "erc",
          code: "WARN_UART_RX_TO_RX",
          message: `UART mismatch on "${conn.id}": ${conn.from} (RX) is wired to ${conn.to} (RX).`,
          partIds: [from.partId, to.partId],
          connectionIds: [conn.id],
          suggestedFix: `Connect ${from.partId}.RX to ${to.partId}.TX.`,
        });
      }
    }

    // Catch I2C SDA <-> SCL crossover
    if (fromPin?.role === "i2c" && toPin?.role === "i2c") {
      const fUp = fromPin.name.toUpperCase();
      const tUp = toPin.name.toUpperCase();
      if ((fUp === "SDA" && tUp === "SCL") || (fUp === "SCL" && tUp === "SDA")) {
        pushIssue({
          severity: "error",
          category: "erc",
          code: "ERR_I2C_CROSSED",
          message: `I2C bus crossed on "${conn.id}": ${conn.from} wired to ${conn.to}.`,
          partIds: [from.partId, to.partId],
          connectionIds: [conn.id],
          suggestedFix: "Wire SDA to SDA and SCL to SCL.",
        });
      }
    }
  }

  // Cluster-level ERC: shorts & overvoltage
  const clusters = buildNetClusters(design);
  for (const cluster of clusters) {
    let hasGnd = false;
    let maxDriveV = 0;
    const driveParts: string[] = [];

    for (const ep of cluster.endpoints) {
      const resolved = layout.partsById.get(ep.partId);
      if (!resolved) continue;
      const pinSpec = findCatalogPin(resolved.part.type, ep.pinName);
      if (!pinSpec) continue;
      if (pinSpec.direction === "ground" || pinSpec.role === "ground") {
        hasGnd = true;
      }
      if (pinSpec.direction === "power_out" && (pinSpec.voltage ?? 0) > 0) {
        maxDriveV = Math.max(maxDriveV, pinSpec.voltage ?? 0);
        driveParts.push(`${ep.partId}.${pinSpec.name}`);
      }
    }

    if (hasGnd && maxDriveV > 0) {
      pushIssue({
        severity: "error",
        category: "erc",
        code: "ERR_POWER_GND_SHORT",
        message: `Direct power-to-ground short circuit: ${driveParts.join(", ")} (${maxDriveV}V) is shorted to GND.`,
        partIds: Array.from(new Set(cluster.endpoints.map((e) => e.partId))),
        connectionIds: Array.from(cluster.connectionIds),
        suggestedFix: "Remove the connection joining the power rail to GND.",
      });
      continue;
    }

    if (maxDriveV > 0) {
      for (const ep of cluster.endpoints) {
        const resolved = layout.partsById.get(ep.partId);
        if (!resolved) continue;
        const pinSpec = findCatalogPin(resolved.part.type, ep.pinName);
        if (pinSpec?.maxVoltage !== undefined && maxDriveV > pinSpec.maxVoltage + 0.15) {
          pushIssue({
            severity: "error",
            category: "erc",
            code: "ERR_VOLTAGE_MISMATCH",
            message: `Overvoltage on ${ep.partId}.${pinSpec.name}: net driven at ${maxDriveV}V exceeds pin max ${pinSpec.maxVoltage}V.`,
            partIds: [ep.partId],
            connectionIds: Array.from(cluster.connectionIds),
            suggestedFix: `Use a buck_converter or a ${pinSpec.voltage ?? 3.3}V rail for ${ep.partId}.${pinSpec.name}.`,
          });
        }
      }
    }
  }

  // Unpowered active modules check
  for (const part of design.parts) {
    const entry = getCatalogEntry(part.type);
    const state = sim.parts[part.id];
    if (entry.requiresPower && sim.powerOn && state && !state.powered) {
      pushIssue({
        severity: "error",
        category: "erc",
        code: "ERR_UNPOWERED_PART",
        message: `Active component "${part.id}" (${entry.name}) is missing a powered supply rail or GND connection.`,
        partIds: [part.id],
        suggestedFix: `Use connect_bus (power_${entry.nominalVoltage === 12 ? "12v" : entry.nominalVoltage === 5 ? "5v" : "3v3"}) to power "${part.id}".`,
      });
    }
  }

  // ── 2. Mechanical 3D Clearance & Collision DRC ─────────────────────────────
  const visibleParts = layout.parts.filter((p) => !p.part.hidden);
  for (let i = 0; i < visibleParts.length; i++) {
    for (let j = i + 1; j < visibleParts.length; j++) {
      const a = visibleParts[i]!;
      const b = visibleParts[j]!;
      if (shouldSkipCollisionPair(a, b)) continue;
      const overlap = boxOverlapDepth(a.bounds, b.bounds);
      if (overlap > 0.35) {
        pushIssue({
          severity: "error",
          category: "drc",
          code: "ERR_COLLISION",
          message: `3D collision between "${a.part.id}" and "${b.part.id}" (${overlap.toFixed(1)}mm overlap).`,
          partIds: [a.part.id, b.part.id],
          overlapMm: Number(overlap.toFixed(2)),
          suggestedFix: `Offset "${b.part.id}" by at least ${(overlap + 1.5).toFixed(1)}mm along X, Y, or Z.`,
        });
      }
    }
  }

  // Enclosure containment check
  const enclosures = visibleParts.filter((p) => getCatalogEntry(p.part.type).isEnclosure);
  let enclosureFitsAll = true;
  if (enclosures.length > 0) {
    const mainEnclosure = enclosures[0]!;
    for (const part of visibleParts) {
      if (part.part.id === mainEnclosure.part.id) continue;
      const entry = getCatalogEntry(part.part.type);
      // External wheels, antennas, external sensors/buttons mounted on outer faces are allowed to protrude slightly
      if (
        part.part.type === "wheel" ||
        part.part.type === "extrusion_2020" ||
        part.part.mount?.face === "front" ||
        part.part.mount?.face === "back" ||
        part.part.mount?.face === "top" ||
        entry.isFastener
      ) {
        continue;
      }
      const fit = isBoxInsideEnclosure(part.bounds, mainEnclosure);
      if (!fit.fits) {
        enclosureFitsAll = false;
        pushIssue({
          severity: "warning",
          category: "drc",
          code: "WARN_ENCLOSURE_FIT",
          message: `Part "${part.part.id}" protrudes ${fit.overflowMm}mm outside enclosure "${mainEnclosure.part.id}" cavity.`,
          partIds: [part.part.id, mainEnclosure.part.id],
          overlapMm: fit.overflowMm,
          suggestedFix: `Run auto_enclose or expand "${mainEnclosure.part.id}" by ${(fit.overflowMm * 2 + 4).toFixed(0)}mm.`,
        });
      }
    }
  }

  // ── 3. Power & Thermal Analysis ────────────────────────────────────────────
  const railSupply = new Map<string, { voltageV: number; supplyMa: number }>();
  const railDraw = new Map<string, number>();
  let totalBatteryMah = 0;

  for (const part of design.parts) {
    const entry = getCatalogEntry(part.type);
    const state = sim.parts[part.id];
    if (entry.defaultBatteryMah) {
      const cap =
        typeof part.params?.capacityMah === "number"
          ? part.params.capacityMah
          : entry.defaultBatteryMah;
      totalBatteryMah += cap;
    }
    if (entry.supplyRails && (!entry.requiresPower || state?.powered)) {
      for (const rail of entry.supplyRails) {
        const key = `${rail.voltageV}V`;
        const prev = railSupply.get(key) ?? { voltageV: rail.voltageV, supplyMa: 0 };
        railSupply.set(key, {
          voltageV: rail.voltageV,
          supplyMa: prev.supplyMa + rail.maxMa,
        });
      }
    }
    if (state?.active && state.drawMa > 0) {
      const vKey = `${entry.nominalVoltage ?? (state.voltageV || 3.3)}V`;
      railDraw.set(vKey, (railDraw.get(vKey) ?? 0) + state.drawMa);
    }

    // Thermal check for high-power components
    if (state && state.tempC > 75) {
      pushIssue({
        severity: "warning",
        category: "thermal",
        code: "WARN_THERMAL_HIGH",
        message: `"${part.id}" reaches estimated ${state.tempC}°C (${((state.drawMa * state.voltageV) / 1000).toFixed(2)}W) with limited cooling.`,
        partIds: [part.id],
        suggestedFix: `Mount a heatsink or fan_40mm near "${part.id}".`,
      });
    }
  }

  const allRailKeys = new Set([...railSupply.keys(), ...railDraw.keys()]);
  const rails: HardwarePowerRailSummary[] = Array.from(allRailKeys)
    .sort()
    .map((key) => {
      const supply = railSupply.get(key);
      const drawMa = Number((railDraw.get(key) ?? 0).toFixed(1));
      const supplyMa = supply?.supplyMa ?? 0;
      const voltageV = supply?.voltageV ?? Number.parseFloat(key);
      const loadPct =
        supplyMa > 0 ? Number(((drawMa / supplyMa) * 100).toFixed(1)) : drawMa > 0 ? 999 : 0;
      const status =
        supplyMa === 0 && drawMa > 0
          ? "unpowered"
          : loadPct > 100
            ? "overload"
            : loadPct >= 80
              ? "warn"
              : "ok";
      if (status === "overload") {
        pushIssue({
          severity: "error",
          category: "power",
          code: "ERR_RAIL_OVERLOAD",
          message: `${key} rail overloaded: ${drawMa}mA draw exceeds ${supplyMa}mA supply capacity.`,
          suggestedFix: "Add a buck_converter or higher-current power source.",
        });
      } else if (status === "warn") {
        pushIssue({
          severity: "warning",
          category: "power",
          code: "WARN_RAIL_HEADROOM",
          message: `${key} rail at ${loadPct}% capacity (${drawMa}mA / ${supplyMa}mA); recommend <80% load.`,
        });
      }
      return {
        rail: key,
        voltageV,
        supplyMa,
        drawMa,
        loadPct,
        status,
      };
    });

  const estimatedBatteryHours =
    totalBatteryMah > 0 && sim.totalCurrentMa > 0
      ? Number(((totalBatteryMah / sim.totalCurrentMa) * 0.85).toFixed(1))
      : null;

  // ── 4. BOM & Physical Totals ───────────────────────────────────────────────
  const bomGroups = new Map<string, HardwareBomItem>();
  let totalMassG = 0;
  let totalCostUsd = 0;
  for (const part of design.parts) {
    const entry = getCatalogEntry(part.type);
    totalMassG += entry.massG;
    totalCostUsd += entry.costUsd;
    const existing = bomGroups.get(part.type);
    if (existing) {
      bomGroups.set(part.type, {
        ...existing,
        qty: existing.qty + 1,
        totalMassG: Number((existing.totalMassG + entry.massG).toFixed(1)),
        totalCostUsd: Number((existing.totalCostUsd + entry.costUsd).toFixed(2)),
        partIds: [...existing.partIds, part.id],
      });
    } else {
      bomGroups.set(part.type, {
        type: part.type,
        label: entry.name,
        category: entry.category,
        qty: 1,
        unitMassG: entry.massG,
        totalMassG: entry.massG,
        unitCostUsd: entry.costUsd,
        totalCostUsd: entry.costUsd,
        partIds: [part.id],
      });
    }
  }
  const bom = Array.from(bomGroups.values()).sort((a, b) => b.totalCostUsd - a.totalCostUsd);

  const boundsMm = {
    width: Number((layout.overallBounds.max[0] - layout.overallBounds.min[0]).toFixed(1)),
    height: Number((layout.overallBounds.max[1] - layout.overallBounds.min[1]).toFixed(1)),
    depth: Number((layout.overallBounds.max[2] - layout.overallBounds.min[2]).toFixed(1)),
  };

  // ── 5. Declarative Hardware Test Bench ─────────────────────────────────────
  const ercErrorCount = issues.filter((i) => i.category === "erc" && i.severity === "error").length;
  const collisionCount = issues.filter((i) => i.code === "ERR_COLLISION").length;
  const testResults: HardwareTestResult[] = (design.tests ?? []).map((test) => {
    const testSim = test.stimulus ? simulateHardware(design, test.stimulus) : sim;
    const details: string[] = [];
    let passed = true;

    for (const assertion of test.expect) {
      switch (assertion.kind) {
        case "no_erc_errors": {
          const ok = ercErrorCount === 0;
          if (!ok) passed = false;
          details.push(ok ? "ERC clean (0 errors)" : `ERC failed (${ercErrorCount} errors)`);
          break;
        }
        case "no_collisions": {
          const ok = collisionCount === 0;
          if (!ok) passed = false;
          details.push(
            ok ? "3D clearances clean (0 collisions)" : `${collisionCount} 3D collisions detected`,
          );
          break;
        }
        case "enclosure_fits": {
          if (!enclosureFitsAll) passed = false;
          details.push(
            enclosureFitsAll
              ? "All internal parts fit inside enclosure"
              : "Parts overflow enclosure",
          );
          break;
        }
        case "part_powered": {
          const target = assertion.target ?? "";
          const st = testSim.parts[target];
          const expected = assertion.equals === undefined ? true : Boolean(assertion.equals);
          const ok = Boolean(st?.powered) === expected;
          if (!ok) passed = false;
          details.push(
            ok
              ? `Part "${target}" powered=${expected}`
              : `Part "${target}" powered=${Boolean(st?.powered)} (expected ${expected})`,
          );
          break;
        }
        case "part_active": {
          const target = assertion.target ?? "";
          const st = testSim.parts[target];
          const expected = assertion.equals === undefined ? true : Boolean(assertion.equals);
          const ok = Boolean(st?.active) === expected;
          if (!ok) passed = false;
          details.push(
            ok
              ? `Part "${target}" active=${expected}`
              : `Part "${target}" active=${Boolean(st?.active)} (expected ${expected})`,
          );
          break;
        }
        case "net_voltage": {
          const target = (assertion.target ?? "").toUpperCase();
          const actual = testSim.netVoltages[target] ?? 0;
          const minOk = assertion.min === undefined || actual >= assertion.min;
          const maxOk = assertion.max === undefined || actual <= assertion.max;
          const eqOk =
            assertion.equals === undefined || Math.abs(actual - Number(assertion.equals)) < 0.25;
          const ok = minOk && maxOk && eqOk;
          if (!ok) passed = false;
          details.push(
            ok
              ? `Net "${target}" = ${actual.toFixed(1)}V`
              : `Net "${target}" = ${actual.toFixed(1)}V outside expected range`,
          );
          break;
        }
        case "rail_current_max_ma": {
          const maxAllowed = assertion.max ?? 1000;
          const actual = assertion.target
            ? (rails.find((r) => r.rail.toUpperCase() === assertion.target?.toUpperCase())
                ?.drawMa ?? testSim.totalCurrentMa)
            : testSim.totalCurrentMa;
          const ok = actual <= maxAllowed;
          if (!ok) passed = false;
          details.push(
            ok
              ? `Current ${actual}mA <= ${maxAllowed}mA`
              : `Current ${actual}mA exceeds limit ${maxAllowed}mA`,
          );
          break;
        }
        case "battery_life_min_h": {
          const minH = assertion.min ?? 1;
          const ok = estimatedBatteryHours !== null && estimatedBatteryHours >= minH;
          if (!ok) passed = false;
          details.push(
            ok
              ? `Battery runtime ${estimatedBatteryHours}h >= ${minH}h`
              : `Battery runtime ${estimatedBatteryHours ?? 0}h < ${minH}h`,
          );
          break;
        }
        case "total_mass_max_g": {
          const maxG = assertion.max ?? 500;
          const ok = totalMassG <= maxG;
          if (!ok) passed = false;
          details.push(
            ok
              ? `Mass ${totalMassG.toFixed(1)}g <= ${maxG}g`
              : `Mass ${totalMassG.toFixed(1)}g > ${maxG}g`,
          );
          break;
        }
      }
    }

    if (!passed) {
      pushIssue({
        severity: "error",
        category: "test",
        code: "ERR_TEST_FAILED",
        message: `Test "${test.name}" failed: ${details.join("; ")}`,
      });
    }

    return {
      id: test.id,
      name: test.name,
      passed,
      details,
    };
  });

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  const infos = issues.filter((i) => i.severity === "info").length;
  const passed = errors === 0;
  const score = Math.max(0, Math.min(100, 100 - errors * 25 - warnings * 6));
  const testsPassed = testResults.filter((t) => t.passed).length;
  const summary = passed
    ? `PASS (${score}/100) · ${design.parts.length} parts, ${design.connections.length} links, ${testsPassed}/${testResults.length} tests · ${boundsMm.width}×${boundsMm.height}×${boundsMm.depth}mm · ${sim.totalCurrentMa}mA`
    : `FAIL (${errors} err, ${warnings} warn) · ${testsPassed}/${testResults.length} tests · ${issues
        .filter((i) => i.severity === "error")
        .slice(0, 3)
        .map((i) => `${i.code}: ${i.message}`)
        .join(" | ")}`;

  return {
    passed,
    score,
    summary,
    errors,
    warnings,
    infos,
    issues,
    rails,
    totalCurrentMa: sim.totalCurrentMa,
    totalPowerMw: sim.totalPowerMw,
    estimatedBatteryHours,
    totalMassG: Number(totalMassG.toFixed(1)),
    totalCostUsd: Number(totalCostUsd.toFixed(2)),
    boundsMm,
    bom,
    testResults,
  };
}

/** Ultra-compact spatial & electrical summary for AI agents (~150 tokens instead of 2,000+ raw JSON). */
export function formatCompactDesignSummary(
  design: HardwareDesign,
  report: HardwareVerificationReport,
): string {
  const layout = resolveHardwareLayout(design);
  const partsLines = layout.parts.map((p) => {
    const [x, y, z] = p.center.map((n) => Number(n.toFixed(1)));
    const [w, h, d] = p.size.map((n) => Number(n.toFixed(1)));
    const mountNote = p.mountParentId ? ` on:${p.mountParentId}` : "";
    return `  ${p.part.id}:${p.part.type} @(${x},${y},${z}) [${w}x${h}x${d}mm]${mountNote}`;
  });
  const netGroups = new Map<string, string[]>();
  for (const conn of design.connections) {
    const key = conn.net ?? conn.signal ?? "wire";
    const list = netGroups.get(key) ?? [];
    list.push(`${conn.from}->${conn.to}`);
    netGroups.set(key, list);
  }
  const connLines = Array.from(netGroups.entries()).map(
    ([net, pairs]) => `  ${net}: ${pairs.join(", ")}`,
  );
  const issueLines = report.issues.map(
    (i) =>
      `  [${i.severity.toUpperCase()} ${i.code}] ${i.message}${i.suggestedFix ? ` -> Fix: ${i.suggestedFix}` : ""}`,
  );
  return [
    `# ${design.name} (${report.summary})`,
    `Parts (${design.parts.length}):`,
    ...partsLines,
    `Nets (${design.connections.length}):`,
    ...(connLines.length > 0 ? connLines : ["  (none)"]),
    ...(issueLines.length > 0 ? ["Checks:", ...issueLines] : ["Checks: ALL CLEAN"]),
  ].join("\n");
}
