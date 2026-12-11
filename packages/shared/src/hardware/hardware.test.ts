import { describe, expect, it } from "@effect/vitest";
import {
  HARDWARE_TEMPLATE_SUMMARIES,
  applyHardwarePatch,
  createDesignFromTemplate,
  exportHardwareDesign,
  formatCompactCatalog,
  formatCompactDesignSummary,
  simulateHardware,
  verifyHardwareDesign,
} from "./index.ts";

describe("3D Hardware Lab shared engine", () => {
  it("verifies every curated starter template with zero errors and passing tests", () => {
    for (const summary of HARDWARE_TEMPLATE_SUMMARIES) {
      const design = createDesignFromTemplate(summary.id);
      const report = verifyHardwareDesign(design);
      expect(report.errors, `${summary.id}: ${report.summary}`).toBe(0);
      expect(report.passed, `${summary.id}: ${report.summary}`).toBe(true);
      for (const test of report.testResults) {
        expect(test.passed, `${summary.id} / ${test.name}: ${test.details.join("; ")}`).toBe(true);
      }
    }
  });

  it("detects power-to-ground shorts, overvoltage, UART TX->TX, and 3D collisions", () => {
    const base = createDesignFromTemplate("blank-pcb");
    const broken = applyHardwarePatch(base, [
      {
        op: "add_parts",
        parts: [
          { id: "usb", type: "usb_c_port", pos: [-30, 10, -10] },
          { id: "usb2", type: "usb_c_port", pos: [-30, 10, 12] },
          { id: "esp", type: "esp32_s3", pos: [0, 10, 0] },
          { id: "bme", type: "sensor_bme280", pos: [0, 10, 0] }, // collides directly with esp!
          { id: "mcu2", type: "rp2040_pico", pos: [25, 24, 0] },
        ],
      },
      {
        op: "add_connections",
        connections: [
          // Short 5V to GND!
          { id: "c_short", from: "usb.VBUS", to: "esp.GND", net: "SHORT_NET" },
          // 5V directly to 3.3V-max BME280 VCC!
          { id: "c_overv", from: "usb2.VBUS", to: "bme.VCC", net: "FIVE_VOLT" },
          // UART TX -> TX contention!
          { id: "c_tx_tx", from: "esp.TX", to: "mcu2.TX", net: "BAD_UART" },
        ],
      },
    ]);

    const report = verifyHardwareDesign(broken);
    const codes = new Set(report.issues.map((i) => i.code));
    expect(report.passed).toBe(false);
    expect(codes.has("ERR_POWER_GND_SHORT")).toBe(true);
    expect(codes.has("ERR_VOLTAGE_MISMATCH")).toBe(true);
    expect(codes.has("ERR_UART_TX_TO_TX")).toBe(true);
    expect(codes.has("ERR_COLLISION")).toBe(true);
  });

  it("wires full buses and auto-encloses designs in minimal patch ops", () => {
    const start = createDesignFromTemplate("blank-pcb", "Quick Node");
    const built = applyHardwarePatch(start, [
      {
        op: "add_parts",
        parts: [
          {
            id: "usb",
            type: "usb_c_port",
            mount: { on: "main_pcb", face: "top", offset: [-30, 0, 18] },
          },
          {
            id: "mcu",
            type: "esp32_s3",
            mount: { on: "main_pcb", face: "top", offset: [-14, 0, -14] },
          },
          {
            id: "oled",
            type: "oled_096",
            mount: { on: "main_pcb", face: "top", offset: [24, 0, 15] },
          },
        ],
      },
      { op: "connect_bus", protocol: "power_5v", from: "usb", to: "mcu" },
      { op: "connect_bus", protocol: "i2c", from: "mcu", to: "oled", includePower: true },
      { op: "auto_enclose", addStandoffs: true },
    ]);

    const report = verifyHardwareDesign(built);
    expect(report.errors, report.summary).toBe(0);
    expect(report.passed).toBe(true);
    expect(built.parts.some((p) => p.type === "enclosure")).toBe(true);
    expect(built.parts.filter((p) => p.type === "standoff").length).toBe(4);

    // Compact summary & catalog stay super lean for AI token efficiency.
    const summary = formatCompactDesignSummary(built, report);
    expect(summary.length).toBeLessThan(1200);
    expect(formatCompactCatalog({ category: "boards" })).toContain("esp32_s3");
  });

  it("simulates live sensors, displays, LEDs, and fans", () => {
    const design = createDesignFromTemplate("iot-weather-station");
    const sim = simulateHardware(design, {
      powerOn: true,
      inputs: { btn_wake: 1 },
      env: { temperatureC: 31.4, humidityPct: 62 },
    });
    expect(sim.parts.esp32?.powered).toBe(true);
    expect(sim.parts.oled?.displayLines.join(" ")).toContain("31.4C");
    expect(sim.parts.led_ok?.ledGlow).toBe(1);

    const poweredOff = simulateHardware(design, { powerOn: false });
    expect(poweredOff.parts.esp32?.powered).toBe(false);
    expect(poweredOff.parts.oled?.displayLines.length).toBe(0);
  });

  it("exports valid STL, OBJ, BOM CSV, KiCad Netlist, and SVG Schematic", () => {
    const design = createDesignFromTemplate("pcie-accelerator-card");
    const stl = exportHardwareDesign(design, "stl");
    expect(stl.content).toContain("solid ");
    expect(stl.content).toContain("facet normal");
    expect(stl.content).toContain("endsolid ");

    const obj = exportHardwareDesign(design, "obj");
    expect(obj.content).toContain("o pcie_board");
    expect(obj.content).toContain("f 1 2 3");

    const bom = exportHardwareDesign(design, "bom_csv");
    expect(bom.content).toContain("Part Type,Component");
    expect(bom.content).toContain("pcie_card");

    const net = exportHardwareDesign(design, "kicad_net");
    expect(net.content).toContain("(export (version");
    expect(net.content).toContain("12V_PCIE");

    const svg = exportHardwareDesign(design, "svg_schematic");
    expect(svg.content).toContain("<svg ");
    expect(svg.content).toContain("PASS");
  });
});
