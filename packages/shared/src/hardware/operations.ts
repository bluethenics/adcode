import type {
  HardwareBusProtocol,
  HardwareConnection,
  HardwareDesign,
  HardwarePart,
  HardwarePatchOp,
  HardwareSignalKind,
  HardwareTemplateId,
  HardwareTemplateSummary,
} from "@t3tools/contracts";
import { findCatalogPin, getCatalogEntry } from "./catalog.ts";
import { resolveHardwareLayout } from "./geometry.ts";

function findMatchingPinName(part: HardwarePart, candidates: ReadonlyArray<string>): string | null {
  for (const name of candidates) {
    const spec = findCatalogPin(part.type, name);
    if (spec) return spec.name;
  }
  return null;
}

function makeBusConnections(
  design: HardwareDesign,
  protocol: HardwareBusProtocol,
  fromId: string,
  toId: string,
  includePower: boolean,
): HardwareConnection[] {
  const fromPart = design.parts.find((p) => p.id === fromId);
  const toPart = design.parts.find((p) => p.id === toId);
  if (!fromPart || !toPart) return [];

  const created: HardwareConnection[] = [];
  const addLink = (
    suffix: string,
    fromCandidates: ReadonlyArray<string>,
    toCandidates: ReadonlyArray<string>,
    net: string,
    signal: HardwareSignalKind,
    voltage?: number,
  ) => {
    const fp = findMatchingPinName(fromPart, fromCandidates);
    const tp = findMatchingPinName(toPart, toCandidates);
    if (!fp || !tp) return;
    const id = `c_${fromId}_${toId}_${suffix}`.replace(/[^a-zA-Z0-9_]/g, "_");
    created.push({
      id,
      kind: "wire",
      from: `${fromId}.${fp}`,
      to: `${toId}.${tp}`,
      net,
      signal,
      ...(voltage !== undefined ? { voltage } : {}),
    });
  };

  if (
    protocol === "power_3v3" ||
    (includePower && protocol !== "power_5v" && protocol !== "power_12v" && protocol !== "motor")
  ) {
    addLink(
      "3v3",
      ["3V3", "OUT3V3", "VCC", "VOUT"],
      ["VCC", "3V3", "VDD", "+"],
      "3V3",
      "power",
      3.3,
    );
    addLink("gnd", ["GND", "OUT-", "IN-"], ["GND", "K", "-", "IN-"], "GND", "ground", 0);
  }
  if (protocol === "power_5v") {
    addLink(
      "5v",
      ["5V", "VBUS", "OUT5V", "VOUT", "VCC"],
      ["5V", "VBUS", "VCC", "VIN", "M+", "+"],
      "5V",
      "power",
      5,
    );
    addLink("gnd", ["GND", "OUT-", "IN-"], ["GND", "M-", "K", "-", "IN-"], "GND", "ground", 0);
  }
  if (protocol === "power_12v") {
    addLink("12v", ["12V", "VOUT", "VCC"], ["12V", "IN+", "VCC", "A+", "M+"], "12V", "power", 12);
    addLink("gnd", ["GND", "OUT-"], ["GND", "IN-", "A-", "M-"], "GND", "ground", 0);
  }
  if (protocol === "i2c") {
    addLink("sda", ["SDA"], ["SDA"], "I2C_SDA", "i2c", 3.3);
    addLink("scl", ["SCL"], ["SCL"], "I2C_SCL", "i2c", 3.3);
  }
  if (protocol === "spi") {
    addLink("mosi", ["MOSI"], ["MOSI"], "SPI_MOSI", "spi", 3.3);
    addLink("miso", ["MISO"], ["MISO"], "SPI_MISO", "spi", 3.3);
    addLink("sck", ["SCK"], ["SCK"], "SPI_SCK", "spi", 3.3);
    addLink("cs", ["CS"], ["CS"], "SPI_CS", "spi", 3.3);
  }
  if (protocol === "uart") {
    // Automatically cross TX -> RX and RX -> TX to prevent the classic UART bug.
    addLink("tx_rx", ["TX"], ["RX"], "UART_TX", "uart", 3.3);
    addLink("rx_tx", ["RX"], ["TX"], "UART_RX", "uart", 3.3);
  }
  if (protocol === "usb") {
    addLink("vbus", ["VBUS", "5V"], ["5V", "VBUS"], "5V_VBUS", "power", 5);
    addLink("gnd", ["GND"], ["GND"], "GND", "ground", 0);
    addLink("dp", ["USB_DP"], ["USB_DP"], "USB_DP", "usb", 3.3);
    addLink("dn", ["USB_DN"], ["USB_DN"], "USB_DN", "usb", 3.3);
  }
  if (protocol === "motor") {
    addLink(
      "m_pos",
      ["5V", "12V", "OUT5V", "VOUT", "PWM0"],
      ["M+", "A+", "VCC"],
      "MOTOR_PWR",
      "motor",
      5,
    );
    addLink("m_neg", ["GND", "OUT-"], ["M-", "A-", "GND"], "GND", "ground", 0);
  }

  return created;
}

export function applyHardwarePatch(
  design: HardwareDesign,
  ops: ReadonlyArray<HardwarePatchOp>,
): HardwareDesign {
  let name = design.name;
  let description = design.description;
  let parts: HardwarePart[] = [...design.parts];
  let connections: HardwareConnection[] = [...design.connections];
  let tests: Array<NonNullable<HardwareDesign["tests"]>[number]> | undefined = design.tests
    ? [...design.tests]
    : undefined;

  const snapshot = (): HardwareDesign => ({
    ...design,
    name,
    ...(description !== undefined ? { description } : {}),
    parts,
    connections,
    ...(tests !== undefined ? { tests } : {}),
  });

  for (const op of ops) {
    switch (op.op) {
      case "set_meta": {
        if (op.name !== undefined) name = op.name;
        if (op.description !== undefined) description = op.description;
        break;
      }
      case "add_parts": {
        const byId = new Map(parts.map((p) => [p.id, p]));
        for (const part of op.parts) {
          byId.set(part.id, part);
        }
        parts = Array.from(byId.values());
        break;
      }
      case "update_parts": {
        const updates = new Map(op.parts.map((p) => [p.id, p]));
        parts = parts.map((existing) => {
          const patch = updates.get(existing.id);
          if (!patch) return existing;
          const mergedParams =
            patch.params !== undefined ? { ...existing.params, ...patch.params } : existing.params;
          const { mount, ...rest } = patch;
          const updated: HardwarePart = {
            ...existing,
            ...rest,
            ...(mergedParams !== undefined ? { params: mergedParams } : {}),
          };
          if (mount === null) {
            const { mount: _removed, ...withoutMount } = updated;
            return withoutMount;
          }
          if (mount !== undefined) {
            return { ...updated, mount };
          }
          return updated;
        });
        break;
      }
      case "remove_parts": {
        const drop = new Set(op.ids);
        parts = parts.filter((p) => !drop.has(p.id));
        connections = connections.filter((c) => {
          const fromPart = c.from.split(".")[0]?.trim() ?? "";
          const toPart = c.to.split(".")[0]?.trim() ?? "";
          return !drop.has(fromPart) && !drop.has(toPart);
        });
        break;
      }
      case "add_connections": {
        const byId = new Map(connections.map((c) => [c.id, c]));
        for (const conn of op.connections) {
          byId.set(conn.id, conn);
        }
        connections = Array.from(byId.values());
        break;
      }
      case "remove_connections": {
        const drop = new Set(op.ids);
        connections = connections.filter((c) => !drop.has(c.id));
        break;
      }
      case "connect_bus": {
        const generated = makeBusConnections(
          snapshot(),
          op.protocol,
          op.from,
          op.to,
          op.includePower ?? true,
        );
        const byId = new Map(connections.map((c) => [c.id, c]));
        for (const conn of generated) {
          byId.set(conn.id, conn);
        }
        connections = Array.from(byId.values());
        break;
      }
      case "auto_enclose": {
        const enclosureId = op.id ?? "enclosure_main";
        const withoutOld = parts.filter(
          (p) => p.id !== enclosureId && !getCatalogEntry(p.type).isEnclosure,
        );
        const layout = resolveHardwareLayout({ ...snapshot(), parts: withoutOld });
        const wall = op.wallMm ?? 2.5;
        const margin = op.marginMm ?? 6;
        const minX = layout.overallBounds.min[0] - margin - wall;
        const minY = layout.overallBounds.min[1] - margin - wall;
        const minZ = layout.overallBounds.min[2] - margin - wall;
        const maxX = layout.overallBounds.max[0] + margin + wall;
        const maxY = layout.overallBounds.max[1] + margin + wall;
        const maxZ = layout.overallBounds.max[2] + margin + wall;
        const width = Math.max(40, Number((maxX - minX).toFixed(1)));
        const height = Math.max(20, Number((maxY - minY).toFixed(1)));
        const depth = Math.max(30, Number((maxZ - minZ).toFixed(1)));
        const center: [number, number, number] = [
          Number(((minX + maxX) / 2).toFixed(1)),
          Number(((minY + maxY) / 2).toFixed(1)),
          Number(((minZ + maxZ) / 2).toFixed(1)),
        ];

        const enclosurePart: HardwarePart = {
          id: enclosureId,
          type: "enclosure",
          label: op.label ?? `${name} Enclosure`,
          pos: center,
          size: [width, height, depth],
          material: op.material ?? "abs",
          color: op.color ?? "#334155",
          params: {
            wallMm: wall,
            lidTranslucent: op.lidTranslucent ?? true,
            ventSlots: true,
          },
        };

        const extraParts: HardwarePart[] = [enclosurePart];
        if (op.addStandoffs) {
          const primaryBoard = layout.parts.find((p) => getCatalogEntry(p.part.type).isBoard);
          if (primaryBoard) {
            const standoffH = Math.max(
              4,
              Number((primaryBoard.bounds.min[1] - (minY + wall)).toFixed(1)),
            );
            const dx = Math.max(8, primaryBoard.size[0] / 2 - 5);
            const dz = Math.max(8, primaryBoard.size[2] / 2 - 5);
            const sy = Number((minY + wall + standoffH / 2).toFixed(1));
            const corners: ReadonlyArray<readonly [string, number, number]> = [
              ["fl", -dx, dz],
              ["fr", dx, dz],
              ["bl", -dx, -dz],
              ["br", dx, -dz],
            ];
            for (const [suffix, ox, oz] of corners) {
              extraParts.push({
                id: `standoff_${suffix}`,
                type: "standoff",
                label: "M3 Brass Standoff",
                pos: [
                  Number((primaryBoard.center[0] + ox).toFixed(1)),
                  sy,
                  Number((primaryBoard.center[2] + oz).toFixed(1)),
                ],
                size: [5.5, standoffH, 5.5],
              });
            }
          }
        }

        const byId = new Map(parts.map((p) => [p.id, p]));
        for (const p of extraParts) byId.set(p.id, p);
        parts = Array.from(byId.values());
        break;
      }
      case "set_tests": {
        tests = [...op.tests];
        break;
      }
      case "add_tests": {
        const byId = new Map((tests ?? []).map((t) => [t.id, t]));
        for (const t of op.tests) byId.set(t.id, t);
        tests = Array.from(byId.values());
        break;
      }
    }
  }

  return snapshot();
}

// ── Curated Verified Starter Templates ───────────────────────────────────────

const IOT_WEATHER_STATION: HardwareDesign = {
  schemaVersion: 1,
  name: "AeroSense IoT Weather Node",
  description:
    'Battery-powered ESP32-S3 smart environmental monitor with BME280 sensor, live 0.96" OLED display, USB-C charging, tactile button, status LED, custom carrier PCB, and vented enclosure.',
  units: "mm",
  parts: [
    {
      id: "carrier_pcb",
      type: "pcb",
      label: "Main Carrier PCB",
      pos: [0, 12, 0],
      size: [92, 1.6, 60],
      color: "#14532d",
      material: "fr4",
    },
    {
      id: "esp32",
      type: "esp32_s3",
      label: "ESP32-S3 MCU",
      mount: { on: "carrier_pcb", face: "top", offset: [-16, 0, -12] },
    },
    {
      id: "oled",
      type: "oled_096",
      label: '0.96" Live OLED',
      mount: { on: "carrier_pcb", face: "top", offset: [26, 0, -10] },
    },
    {
      id: "bme280",
      type: "sensor_bme280",
      label: "BME280 Sensor",
      mount: { on: "carrier_pcb", face: "top", offset: [26, 0, 16] },
    },
    {
      id: "usbc",
      type: "usb_c_port",
      label: "USB-C Power",
      mount: { on: "carrier_pcb", face: "top", offset: [-38, 0, 14] },
    },
    {
      id: "btn_wake",
      type: "button",
      label: "Mode Button",
      mount: { on: "carrier_pcb", face: "top", offset: [-8, 0, 18] },
    },
    {
      id: "led_ok",
      type: "led",
      label: "Status LED",
      color: "#22c55e",
      mount: { on: "carrier_pcb", face: "top", offset: [6, 0, 18] },
    },
    {
      id: "lipo",
      type: "battery_lipo",
      label: "1800mAh LiPo",
      pos: [0, 6.5, 0],
      size: [54, 6.5, 36],
      params: { capacityMah: 1800 },
    },
    {
      id: "standoff_fl",
      type: "standoff",
      pos: [-40, 7.2, 24],
      size: [5.5, 8, 5.5],
    },
    {
      id: "standoff_fr",
      type: "standoff",
      pos: [40, 7.2, 24],
      size: [5.5, 8, 5.5],
    },
    {
      id: "standoff_bl",
      type: "standoff",
      pos: [-40, 7.2, -24],
      size: [5.5, 8, 5.5],
    },
    {
      id: "standoff_br",
      type: "standoff",
      pos: [40, 7.2, -24],
      size: [5.5, 8, 5.5],
    },
    {
      id: "enclosure_main",
      type: "enclosure",
      label: "Vented ABS Enclosure",
      pos: [0, 16, 0],
      size: [108, 32, 76],
      color: "#1e293b",
      material: "abs",
      params: { wallMm: 2.5, lidTranslucent: true, ventSlots: true },
    },
  ],
  connections: [
    {
      id: "c_usb_5v",
      kind: "wire",
      from: "usbc.VBUS",
      to: "esp32.5V",
      net: "5V",
      signal: "power",
      voltage: 5,
    },
    {
      id: "c_usb_gnd",
      kind: "wire",
      from: "usbc.GND",
      to: "esp32.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_bat_5v",
      kind: "wire",
      from: "lipo.VOUT",
      to: "esp32.5V",
      net: "5V",
      signal: "power",
      voltage: 5,
    },
    {
      id: "c_bat_gnd",
      kind: "wire",
      from: "lipo.GND",
      to: "esp32.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_oled_3v3",
      kind: "wire",
      from: "esp32.3V3",
      to: "oled.VCC",
      net: "3V3",
      signal: "power",
      voltage: 3.3,
    },
    {
      id: "c_oled_gnd",
      kind: "wire",
      from: "esp32.GND",
      to: "oled.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_oled_sda",
      kind: "wire",
      from: "esp32.SDA",
      to: "oled.SDA",
      net: "I2C_SDA",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_oled_scl",
      kind: "wire",
      from: "esp32.SCL",
      to: "oled.SCL",
      net: "I2C_SCL",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_bme_3v3",
      kind: "wire",
      from: "esp32.3V3",
      to: "bme280.VCC",
      net: "3V3",
      signal: "power",
      voltage: 3.3,
    },
    {
      id: "c_bme_gnd",
      kind: "wire",
      from: "esp32.GND",
      to: "bme280.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_bme_sda",
      kind: "wire",
      from: "esp32.SDA",
      to: "bme280.SDA",
      net: "I2C_SDA",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_bme_scl",
      kind: "wire",
      from: "esp32.SCL",
      to: "bme280.SCL",
      net: "I2C_SCL",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_led_sig",
      kind: "trace",
      from: "esp32.GPIO6",
      to: "led_ok.A",
      net: "LED_STAT",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_led_gnd",
      kind: "trace",
      from: "led_ok.K",
      to: "esp32.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_btn_sig",
      kind: "trace",
      from: "btn_wake.SIG",
      to: "esp32.GPIO7",
      net: "BTN_WAKE",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_btn_gnd",
      kind: "trace",
      from: "btn_wake.GND",
      to: "esp32.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
  ],
  tests: [
    {
      id: "t_erc_drc",
      name: "Electrical & 3D Clearance Integrity",
      expect: [{ kind: "no_erc_errors" }, { kind: "no_collisions" }, { kind: "enclosure_fits" }],
    },
    {
      id: "t_power_boot",
      name: "Power-On Boot & OLED Display Active",
      stimulus: { powerOn: true, env: { temperatureC: 26, humidityPct: 52 } },
      expect: [
        { kind: "part_powered", target: "esp32", equals: true },
        { kind: "part_active", target: "oled", equals: true },
        { kind: "part_active", target: "bme280", equals: true },
        { kind: "net_voltage", target: "3V3", min: 3.1, max: 3.5 },
        { kind: "battery_life_min_h", min: 8 },
      ],
    },
    {
      id: "t_btn_led",
      name: "Button Press Illuminates Status LED",
      stimulus: { powerOn: true, inputs: { btn_wake: 1 } },
      expect: [{ kind: "part_active", target: "led_ok", equals: true }],
    },
  ],
};

const MACRO_KEYPAD: HardwareDesign = {
  schemaVersion: 1,
  name: "StudioPad RP2040 Macro Deck",
  description:
    "CNC anodized aluminum desktop macro keypad with RP2040 Pico, matte-black custom PCB card, EC11 rotary encoder knob, 4 tactile keys, status LEDs, OLED readout, and USB-C.",
  units: "mm",
  parts: [
    {
      id: "deck_pcb",
      type: "pcb",
      label: "Macro Deck PCB",
      pos: [0, 8, 0],
      size: [104, 1.6, 68],
      color: "#111827",
      material: "fr4",
    },
    {
      id: "pico",
      type: "rp2040_pico",
      label: "RP2040 Controller",
      mount: { on: "deck_pcb", face: "top", offset: [-14, 0, -18] },
    },
    {
      id: "oled_deck",
      type: "oled_096",
      label: "Layer OLED",
      mount: { on: "deck_pcb", face: "top", offset: [32, 0, -16] },
    },
    {
      id: "knob",
      type: "rotary_encoder",
      label: "Volume / Jog Knob",
      mount: { on: "deck_pcb", face: "top", offset: [34, 0, 18] },
    },
    {
      id: "key_1",
      type: "button",
      label: "Key 1",
      mount: { on: "deck_pcb", face: "top", offset: [-34, 0, 12] },
    },
    {
      id: "key_2",
      type: "button",
      label: "Key 2",
      mount: { on: "deck_pcb", face: "top", offset: [-16, 0, 12] },
    },
    {
      id: "key_3",
      type: "button",
      label: "Key 3",
      mount: { on: "deck_pcb", face: "top", offset: [2, 0, 12] },
    },
    {
      id: "key_4",
      type: "button",
      label: "Key 4",
      mount: { on: "deck_pcb", face: "top", offset: [-16, 0, 26] },
    },
    {
      id: "led_layer",
      type: "led",
      label: "Layer LED",
      color: "#38bdf8",
      mount: { on: "deck_pcb", face: "top", offset: [14, 0, -16] },
    },
    {
      id: "usbc_deck",
      type: "usb_c_port",
      label: "USB-C Host",
      mount: { on: "deck_pcb", face: "top", offset: [-44, 0, 0] },
    },
    {
      id: "case_cnc",
      type: "enclosure",
      label: "Anodized Aluminum Case",
      pos: [0, 18, 0],
      size: [118, 34, 82],
      color: "#475569",
      material: "aluminum",
      params: { wallMm: 3, lidTranslucent: true },
    },
  ],
  connections: [
    {
      id: "c_u_5v",
      kind: "wire",
      from: "usbc_deck.VBUS",
      to: "pico.VBUS",
      net: "5V",
      signal: "power",
      voltage: 5,
    },
    {
      id: "c_u_gnd",
      kind: "wire",
      from: "usbc_deck.GND",
      to: "pico.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_ol_v",
      kind: "wire",
      from: "pico.3V3",
      to: "oled_deck.VCC",
      net: "3V3",
      signal: "power",
      voltage: 3.3,
    },
    {
      id: "c_ol_g",
      kind: "wire",
      from: "pico.GND",
      to: "oled_deck.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_ol_sda",
      kind: "wire",
      from: "pico.SDA",
      to: "oled_deck.SDA",
      net: "I2C_SDA",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_ol_scl",
      kind: "wire",
      from: "pico.SCL",
      to: "oled_deck.SCL",
      net: "I2C_SCL",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_k1",
      kind: "trace",
      from: "key_1.SIG",
      to: "pico.GP2",
      net: "KEY1",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_k2",
      kind: "trace",
      from: "key_2.SIG",
      to: "pico.GP3",
      net: "KEY2",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_k3",
      kind: "trace",
      from: "key_3.SIG",
      to: "pico.GP6",
      net: "KEY3",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_k4",
      kind: "trace",
      from: "key_4.SIG",
      to: "pico.GP7",
      net: "KEY4",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_enc_clk",
      kind: "trace",
      from: "knob.CLK",
      to: "pico.GP8",
      net: "ENC_CLK",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_enc_g",
      kind: "trace",
      from: "knob.GND",
      to: "pico.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_led_a",
      kind: "trace",
      from: "pico.PWM0",
      to: "led_layer.A",
      net: "LED_PWM",
      signal: "pwm",
      voltage: 3.3,
    },
    {
      id: "c_led_k",
      kind: "trace",
      from: "led_layer.K",
      to: "pico.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
  ],
  tests: [
    {
      id: "t_deck_drc",
      name: "Zero ERC / Zero 3D Collisions",
      expect: [{ kind: "no_erc_errors" }, { kind: "no_collisions" }],
    },
    {
      id: "t_deck_active",
      name: "Controller, OLED & LED Active on USB-C Power",
      stimulus: { powerOn: true },
      expect: [
        { kind: "part_powered", target: "pico", equals: true },
        { kind: "part_active", target: "oled_deck", equals: true },
        { kind: "part_active", target: "led_layer", equals: true },
        { kind: "rail_current_max_ma", max: 400 },
      ],
    },
  ],
};

const SMART_ROVER: HardwareDesign = {
  schemaVersion: 1,
  name: "ScoutBot Autonomous Rover",
  description:
    "2WD autonomous robotics platform with aluminum chassis deck, dual DC gear motors & rubber wheels, 18650 battery + DC-DC buck regulator, ESP32-S3, ultrasonic rangefinder, and 6-axis IMU.",
  units: "mm",
  parts: [
    {
      id: "chassis",
      type: "plate",
      label: "Aluminum Chassis Deck",
      pos: [0, 32, 0],
      size: [140, 3.5, 96],
      color: "#475569",
      material: "aluminum",
    },
    {
      id: "esp32",
      type: "esp32_s3",
      label: "ESP32-S3 Brain",
      mount: { on: "chassis", face: "top", offset: [-18, 0, -14] },
    },
    {
      id: "buck",
      type: "buck_converter",
      label: "12V->5V/3V3 Buck",
      mount: { on: "chassis", face: "top", offset: [-36, 0, 22] },
    },
    {
      id: "imu",
      type: "sensor_imu",
      label: "MPU6050 IMU",
      mount: { on: "chassis", face: "top", offset: [24, 0, -14] },
    },
    {
      id: "sonar",
      type: "sensor_ultrasonic",
      label: "Front Rangefinder",
      mount: { on: "chassis", face: "top", offset: [46, 0, 18] },
    },
    {
      id: "bat_pack",
      type: "battery_18650",
      label: "18650 12V Pack",
      mount: { on: "chassis", face: "bottom", offset: [-12, 0, 0] },
    },
    {
      id: "motor_l",
      type: "motor_dc",
      label: "Left Drive Motor",
      pos: [28, 17, -34],
      rot: [0, 0, 0],
    },
    {
      id: "motor_r",
      type: "motor_dc",
      label: "Right Drive Motor",
      pos: [28, 17, 34],
      rot: [0, 180, 0],
    },
    { id: "wheel_l", type: "wheel", label: "Left Wheel", pos: [28, 28, -66] },
    { id: "wheel_r", type: "wheel", label: "Right Wheel", pos: [28, 28, 66] },
  ],
  connections: [
    {
      id: "c_bat_buck_p",
      kind: "wire",
      from: "bat_pack.VOUT",
      to: "buck.IN+",
      net: "12V_BAT",
      signal: "power",
      voltage: 12,
    },
    {
      id: "c_bat_buck_g",
      kind: "wire",
      from: "bat_pack.GND",
      to: "buck.IN-",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_buck_esp_5v",
      kind: "wire",
      from: "buck.OUT5V",
      to: "esp32.5V",
      net: "5V",
      signal: "power",
      voltage: 5,
    },
    {
      id: "c_buck_esp_g",
      kind: "wire",
      from: "buck.OUT-",
      to: "esp32.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_imu_3v3",
      kind: "wire",
      from: "esp32.3V3",
      to: "imu.VCC",
      net: "3V3",
      signal: "power",
      voltage: 3.3,
    },
    {
      id: "c_imu_g",
      kind: "wire",
      from: "esp32.GND",
      to: "imu.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_imu_sda",
      kind: "wire",
      from: "esp32.SDA",
      to: "imu.SDA",
      net: "I2C_SDA",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_imu_scl",
      kind: "wire",
      from: "esp32.SCL",
      to: "imu.SCL",
      net: "I2C_SCL",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_sonar_5v",
      kind: "wire",
      from: "buck.OUT5V",
      to: "sonar.VCC",
      net: "5V",
      signal: "power",
      voltage: 5,
    },
    {
      id: "c_sonar_g",
      kind: "wire",
      from: "buck.OUT-",
      to: "sonar.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_sonar_trig",
      kind: "wire",
      from: "esp32.GPIO6",
      to: "sonar.TRIG",
      net: "SONAR_TRIG",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_sonar_echo",
      kind: "wire",
      from: "sonar.ECHO",
      to: "esp32.GPIO7",
      net: "SONAR_ECHO",
      signal: "gpio",
      voltage: 3.3,
    },
    {
      id: "c_ml_p",
      kind: "wire",
      from: "buck.OUT5V",
      to: "motor_l.M+",
      net: "MOTOR_L",
      signal: "motor",
      voltage: 5,
    },
    {
      id: "c_ml_g",
      kind: "wire",
      from: "buck.OUT-",
      to: "motor_l.M-",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_mr_p",
      kind: "wire",
      from: "buck.OUT5V",
      to: "motor_r.M+",
      net: "MOTOR_R",
      signal: "motor",
      voltage: 5,
    },
    {
      id: "c_mr_g",
      kind: "wire",
      from: "buck.OUT-",
      to: "motor_r.M-",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_shaft_l",
      kind: "shaft",
      from: "motor_l.SHAFT",
      to: "wheel_l.HUB",
      signal: "mechanical",
    },
    {
      id: "c_shaft_r",
      kind: "shaft",
      from: "motor_r.SHAFT",
      to: "wheel_r.HUB",
      signal: "mechanical",
    },
  ],
  tests: [
    {
      id: "t_rover_checks",
      name: "Rover Mechanical & Power Safety",
      expect: [
        { kind: "no_erc_errors" },
        { kind: "no_collisions" },
        { kind: "part_powered", target: "esp32", equals: true },
        { kind: "part_active", target: "motor_l", equals: true },
        { kind: "part_active", target: "motor_r", equals: true },
        { kind: "battery_life_min_h", min: 2 },
      ],
    },
  ],
};

const PCIE_ACCELERATOR_CARD: HardwareDesign = {
  schemaVersion: 1,
  name: "TensorEdge PCIe AI Card",
  description:
    "Half-height PCIe expansion card with gold edge fingers, ASIC compute processor, finned aluminum heatsink, 40mm PWM cooling fan, DC-DC VRM buck regulator, thermal sensor, and status LEDs.",
  units: "mm",
  parts: [
    {
      id: "pcie_board",
      type: "pcie_card",
      label: "PCIe x8 PCB Card",
      pos: [0, 4, 0],
      color: "#0f172a",
      material: "fr4",
    },
    {
      id: "asic",
      type: "ic_chip",
      label: "Compute ASIC",
      mount: { on: "pcie_board", face: "top", offset: [4, 0, -2] },
    },
    {
      id: "heatsink_main",
      type: "heatsink",
      label: "Extruded Heatsink",
      mount: { on: "asic", face: "top", offset: [0, 0, 0] },
      size: [42, 12, 42],
    },
    {
      id: "fan_cool",
      type: "fan_40mm",
      label: "40mm PWM Fan",
      mount: { on: "heatsink_main", face: "top", offset: [0, 0.5, 0] },
    },
    {
      id: "vrm_buck",
      type: "buck_converter",
      label: "12V->3V3 VRM",
      mount: { on: "pcie_board", face: "top", offset: [-44, 0, -6] },
    },
    {
      id: "temp_sensor",
      type: "sensor_bme280",
      label: "Board Temp Sensor",
      mount: { on: "pcie_board", face: "top", offset: [46, 0, -10] },
    },
    {
      id: "cap_bulk",
      type: "capacitor",
      label: "470uF Filter Cap",
      mount: { on: "pcie_board", face: "top", offset: [-48, 0, 14] },
    },
    {
      id: "led_pwr",
      type: "led",
      label: "PWR Good LED",
      color: "#22c55e",
      mount: { on: "pcie_board", face: "top", offset: [56, 0, 16] },
    },
  ],
  connections: [
    {
      id: "c_vrm_12v",
      kind: "trace",
      from: "pcie_board.12V",
      to: "vrm_buck.IN+",
      net: "12V_PCIE",
      signal: "power",
      voltage: 12,
    },
    {
      id: "c_vrm_gnd",
      kind: "trace",
      from: "pcie_board.GND",
      to: "vrm_buck.IN-",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_asic_vdd",
      kind: "trace",
      from: "vrm_buck.OUT3V3",
      to: "asic.VDD",
      net: "3V3_CORE",
      signal: "power",
      voltage: 3.3,
    },
    {
      id: "c_asic_gnd",
      kind: "trace",
      from: "vrm_buck.OUT-",
      to: "asic.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_fan_12v",
      kind: "wire",
      from: "pcie_board.12V",
      to: "fan_cool.VCC",
      net: "12V_PCIE",
      signal: "power",
      voltage: 12,
    },
    {
      id: "c_fan_gnd",
      kind: "wire",
      from: "pcie_board.GND",
      to: "fan_cool.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_fan_pwm",
      kind: "wire",
      from: "pcie_board.PWM0",
      to: "fan_cool.PWM",
      net: "FAN_PWM",
      signal: "pwm",
      voltage: 3.3,
    },
    {
      id: "c_tmp_3v3",
      kind: "trace",
      from: "vrm_buck.OUT3V3",
      to: "temp_sensor.VCC",
      net: "3V3_CORE",
      signal: "power",
      voltage: 3.3,
    },
    {
      id: "c_tmp_gnd",
      kind: "trace",
      from: "vrm_buck.OUT-",
      to: "temp_sensor.GND",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
    {
      id: "c_tmp_sda",
      kind: "trace",
      from: "pcie_board.SDA",
      to: "temp_sensor.SDA",
      net: "SMBUS_SDA",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_tmp_scl",
      kind: "trace",
      from: "pcie_board.SCL",
      to: "temp_sensor.SCL",
      net: "SMBUS_SCL",
      signal: "i2c",
      voltage: 3.3,
    },
    {
      id: "c_led_a",
      kind: "trace",
      from: "vrm_buck.OUT3V3",
      to: "led_pwr.A",
      net: "3V3_CORE",
      signal: "power",
      voltage: 3.3,
    },
    {
      id: "c_led_k",
      kind: "trace",
      from: "led_pwr.K",
      to: "vrm_buck.OUT-",
      net: "GND",
      signal: "ground",
      voltage: 0,
    },
  ],
  tests: [
    {
      id: "t_card_integrity",
      name: "PCIe Card ERC, Clearance & Active Cooling",
      stimulus: { powerOn: true, env: { temperatureC: 35 } },
      expect: [
        { kind: "no_erc_errors" },
        { kind: "no_collisions" },
        { kind: "part_powered", target: "asic", equals: true },
        { kind: "part_active", target: "fan_cool", equals: true },
        { kind: "part_active", target: "led_pwr", equals: true },
      ],
    },
  ],
};

const BLANK_PCB: HardwareDesign = {
  schemaVersion: 1,
  name: "Custom Hardware Build",
  description: "Blank 80x56mm double-sided FR4 PCB card ready for parts, wiring, and enclosure.",
  units: "mm",
  parts: [
    {
      id: "main_pcb",
      type: "pcb",
      label: "Main PCB",
      pos: [0, 4, 0],
      size: [80, 1.6, 56],
      color: "#14532d",
      material: "fr4",
    },
  ],
  connections: [],
  tests: [
    {
      id: "t_baseline",
      name: "Baseline ERC & Clearance Check",
      expect: [{ kind: "no_erc_errors" }, { kind: "no_collisions" }],
    },
  ],
};

export const HARDWARE_TEMPLATES: Readonly<
  Record<HardwareTemplateId, { readonly category: string; readonly design: HardwareDesign }>
> = {
  "iot-weather-station": { category: "IoT & Enclosed Product", design: IOT_WEATHER_STATION },
  "macro-keypad": { category: "Desktop Hardware & CNC", design: MACRO_KEYPAD },
  "smart-rover": { category: "Robotics & Motion", design: SMART_ROVER },
  "pcie-accelerator-card": { category: "Cards & High-Power PCB", design: PCIE_ACCELERATOR_CARD },
  "blank-pcb": { category: "Blank Starter", design: BLANK_PCB },
};

export const HARDWARE_TEMPLATE_SUMMARIES: ReadonlyArray<HardwareTemplateSummary> = (
  Object.entries(HARDWARE_TEMPLATES) as Array<
    [HardwareTemplateId, { readonly category: string; readonly design: HardwareDesign }]
  >
).map(([id, entry]) => ({
  id,
  name: entry.design.name,
  description: entry.design.description ?? "",
  category: entry.category,
  partCount: entry.design.parts.length,
  connectionCount: entry.design.connections.length,
}));

export function createDesignFromTemplate(
  templateId: HardwareTemplateId,
  customName?: string,
): HardwareDesign {
  const base = HARDWARE_TEMPLATES[templateId].design;
  return {
    ...structuredClone(base),
    ...(customName?.trim() ? { name: customName.trim() } : {}),
  };
}
