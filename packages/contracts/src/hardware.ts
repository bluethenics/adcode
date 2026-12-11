import * as Schema from "effect/Schema";
import { TrimmedNonEmptyString } from "./baseSchemas.ts";

export const HARDWARE_DESIGN_EXTENSION = ".adhw.json" as const;

export const HardwarePartCategory = Schema.Literals([
  "boards",
  "sensors",
  "actuators",
  "power",
  "passives",
  "mechanical",
]);
export type HardwarePartCategory = typeof HardwarePartCategory.Type;

export const HardwarePartType = Schema.Literals([
  // Boards & Cards
  "pcb",
  "esp32_s3",
  "rp2040_pico",
  "arduino_nano",
  "rpi_zero",
  "pcie_card",
  // Displays & Sensors
  "oled_096",
  "tft_display",
  "sensor_bme280",
  "sensor_imu",
  "sensor_ultrasonic",
  "sensor_tof",
  "camera_module",
  // Actuators & Controls
  "led",
  "button",
  "rotary_encoder",
  "potentiometer",
  "servo_sg90",
  "motor_dc",
  "motor_stepper",
  "fan_40mm",
  "speaker",
  // Power & Connectors
  "battery_lipo",
  "battery_18650",
  "usb_c_port",
  "buck_converter",
  "relay_module",
  "sd_card_slot",
  "header_pins",
  "screw_terminal",
  // Passives & Thermal
  "resistor",
  "capacitor",
  "ic_chip",
  "heatsink",
  // Mechanical & CAD
  "enclosure",
  "box",
  "cylinder",
  "plate",
  "bracket_l",
  "standoff",
  "screw_m3",
  "gear",
  "wheel",
  "extrusion_2020",
]);
export type HardwarePartType = typeof HardwarePartType.Type;

export const HardwareMaterial = Schema.Literals([
  "fr4",
  "aluminum",
  "steel",
  "brass",
  "acrylic",
  "pla",
  "abs",
  "rubber",
  "copper",
  "glass",
]);
export type HardwareMaterial = typeof HardwareMaterial.Type;

export const HardwareMountFace = Schema.Literals([
  "top",
  "bottom",
  "front",
  "back",
  "left",
  "right",
  "inside",
]);
export type HardwareMountFace = typeof HardwareMountFace.Type;

export const Vec3Tuple = Schema.Tuple([Schema.Number, Schema.Number, Schema.Number]);
export type Vec3Tuple = typeof Vec3Tuple.Type;

export const HardwareMount = Schema.Struct({
  on: TrimmedNonEmptyString,
  face: Schema.optionalKey(HardwareMountFace),
  offset: Schema.optionalKey(Vec3Tuple),
});
export type HardwareMount = typeof HardwareMount.Type;

export const HardwareParamValue = Schema.Union([Schema.String, Schema.Number, Schema.Boolean]);
export type HardwareParamValue = typeof HardwareParamValue.Type;

export const HardwarePart = Schema.Struct({
  id: TrimmedNonEmptyString,
  type: HardwarePartType,
  label: Schema.optionalKey(Schema.String),
  pos: Schema.optionalKey(Vec3Tuple),
  rot: Schema.optionalKey(Vec3Tuple),
  size: Schema.optionalKey(Vec3Tuple),
  mount: Schema.optionalKey(HardwareMount),
  color: Schema.optionalKey(Schema.String),
  material: Schema.optionalKey(HardwareMaterial),
  params: Schema.optionalKey(Schema.Record(Schema.String, HardwareParamValue)),
  hidden: Schema.optionalKey(Schema.Boolean),
});
export type HardwarePart = typeof HardwarePart.Type;

export const HardwareConnectionKind = Schema.Literals([
  "wire",
  "trace",
  "ribbon",
  "bus",
  "mount",
  "shaft",
]);
export type HardwareConnectionKind = typeof HardwareConnectionKind.Type;

export const HardwareSignalKind = Schema.Literals([
  "power",
  "ground",
  "i2c",
  "spi",
  "uart",
  "pwm",
  "analog",
  "gpio",
  "usb",
  "motor",
  "mechanical",
]);
export type HardwareSignalKind = typeof HardwareSignalKind.Type;

export const HardwareConnection = Schema.Struct({
  id: TrimmedNonEmptyString,
  kind: Schema.optionalKey(HardwareConnectionKind),
  from: TrimmedNonEmptyString,
  to: TrimmedNonEmptyString,
  net: Schema.optionalKey(Schema.String),
  signal: Schema.optionalKey(HardwareSignalKind),
  voltage: Schema.optionalKey(Schema.Number),
  color: Schema.optionalKey(Schema.String),
  gaugeAwg: Schema.optionalKey(Schema.Number),
  waypoints: Schema.optionalKey(Schema.Array(Vec3Tuple)),
});
export type HardwareConnection = typeof HardwareConnection.Type;

export const HardwareSimulationEnvironment = Schema.Struct({
  temperatureC: Schema.optionalKey(Schema.Number),
  humidityPct: Schema.optionalKey(Schema.Number),
  distanceCm: Schema.optionalKey(Schema.Number),
  lightLux: Schema.optionalKey(Schema.Number),
});
export type HardwareSimulationEnvironment = typeof HardwareSimulationEnvironment.Type;

export const HardwareSimulationStimulus = Schema.Struct({
  powerOn: Schema.optionalKey(Schema.Boolean),
  inputs: Schema.optionalKey(Schema.Record(Schema.String, Schema.Number)),
  env: Schema.optionalKey(HardwareSimulationEnvironment),
});
export type HardwareSimulationStimulus = typeof HardwareSimulationStimulus.Type;

export const HardwareTestAssertionKind = Schema.Literals([
  "no_erc_errors",
  "no_collisions",
  "net_voltage",
  "part_powered",
  "part_active",
  "rail_current_max_ma",
  "battery_life_min_h",
  "total_mass_max_g",
  "enclosure_fits",
]);
export type HardwareTestAssertionKind = typeof HardwareTestAssertionKind.Type;

export const HardwareTestAssertion = Schema.Struct({
  kind: HardwareTestAssertionKind,
  target: Schema.optionalKey(Schema.String),
  min: Schema.optionalKey(Schema.Number),
  max: Schema.optionalKey(Schema.Number),
  equals: Schema.optionalKey(HardwareParamValue),
});
export type HardwareTestAssertion = typeof HardwareTestAssertion.Type;

export const HardwareTestCase = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  stimulus: Schema.optionalKey(HardwareSimulationStimulus),
  expect: Schema.Array(HardwareTestAssertion),
});
export type HardwareTestCase = typeof HardwareTestCase.Type;

export const HardwareDesign = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  name: TrimmedNonEmptyString,
  description: Schema.optionalKey(Schema.String),
  units: Schema.optionalKey(Schema.Literal("mm")),
  parts: Schema.Array(HardwarePart),
  connections: Schema.Array(HardwareConnection),
  tests: Schema.optionalKey(Schema.Array(HardwareTestCase)),
});
export type HardwareDesign = typeof HardwareDesign.Type;

export const HardwareBusProtocol = Schema.Literals([
  "power_3v3",
  "power_5v",
  "power_12v",
  "i2c",
  "spi",
  "uart",
  "usb",
  "motor",
]);
export type HardwareBusProtocol = typeof HardwareBusProtocol.Type;

export const HardwarePartPatch = Schema.Struct({
  id: TrimmedNonEmptyString,
  type: Schema.optionalKey(HardwarePartType),
  label: Schema.optionalKey(Schema.String),
  pos: Schema.optionalKey(Vec3Tuple),
  rot: Schema.optionalKey(Vec3Tuple),
  size: Schema.optionalKey(Vec3Tuple),
  mount: Schema.optionalKey(Schema.NullOr(HardwareMount)),
  color: Schema.optionalKey(Schema.String),
  material: Schema.optionalKey(HardwareMaterial),
  params: Schema.optionalKey(Schema.Record(Schema.String, HardwareParamValue)),
  hidden: Schema.optionalKey(Schema.Boolean),
});
export type HardwarePartPatch = typeof HardwarePartPatch.Type;

export const HardwarePatchOp = Schema.Union([
  Schema.Struct({
    op: Schema.Literal("set_meta"),
    name: Schema.optionalKey(TrimmedNonEmptyString),
    description: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    op: Schema.Literal("add_parts"),
    parts: Schema.Array(HardwarePart),
  }),
  Schema.Struct({
    op: Schema.Literal("update_parts"),
    parts: Schema.Array(HardwarePartPatch),
  }),
  Schema.Struct({
    op: Schema.Literal("remove_parts"),
    ids: Schema.Array(TrimmedNonEmptyString),
  }),
  Schema.Struct({
    op: Schema.Literal("add_connections"),
    connections: Schema.Array(HardwareConnection),
  }),
  Schema.Struct({
    op: Schema.Literal("remove_connections"),
    ids: Schema.Array(TrimmedNonEmptyString),
  }),
  Schema.Struct({
    op: Schema.Literal("connect_bus"),
    protocol: HardwareBusProtocol,
    from: TrimmedNonEmptyString,
    to: TrimmedNonEmptyString,
    includePower: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({
    op: Schema.Literal("auto_enclose"),
    id: Schema.optionalKey(TrimmedNonEmptyString),
    label: Schema.optionalKey(Schema.String),
    marginMm: Schema.optionalKey(Schema.Number),
    wallMm: Schema.optionalKey(Schema.Number),
    material: Schema.optionalKey(HardwareMaterial),
    color: Schema.optionalKey(Schema.String),
    lidTranslucent: Schema.optionalKey(Schema.Boolean),
    addStandoffs: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({
    op: Schema.Literal("set_tests"),
    tests: Schema.Array(HardwareTestCase),
  }),
  Schema.Struct({
    op: Schema.Literal("add_tests"),
    tests: Schema.Array(HardwareTestCase),
  }),
]);
export type HardwarePatchOp = typeof HardwarePatchOp.Type;

export const HardwareCheckSeverity = Schema.Literals(["error", "warning", "info"]);
export type HardwareCheckSeverity = typeof HardwareCheckSeverity.Type;

export const HardwareCheckCategory = Schema.Literals(["erc", "drc", "power", "thermal", "test"]);
export type HardwareCheckCategory = typeof HardwareCheckCategory.Type;

export const HardwareCheckIssue = Schema.Struct({
  id: Schema.String,
  severity: HardwareCheckSeverity,
  category: HardwareCheckCategory,
  code: Schema.String,
  message: Schema.String,
  partIds: Schema.optionalKey(Schema.Array(Schema.String)),
  connectionIds: Schema.optionalKey(Schema.Array(Schema.String)),
  overlapMm: Schema.optionalKey(Schema.Number),
  suggestedFix: Schema.optionalKey(Schema.String),
});
export type HardwareCheckIssue = typeof HardwareCheckIssue.Type;

export const HardwarePowerRailSummary = Schema.Struct({
  rail: Schema.String,
  voltageV: Schema.Number,
  supplyMa: Schema.Number,
  drawMa: Schema.Number,
  loadPct: Schema.Number,
  status: Schema.Literals(["ok", "warn", "overload", "unpowered"]),
});
export type HardwarePowerRailSummary = typeof HardwarePowerRailSummary.Type;

export const HardwareBomItem = Schema.Struct({
  type: HardwarePartType,
  label: Schema.String,
  category: HardwarePartCategory,
  qty: Schema.Int,
  unitMassG: Schema.Number,
  totalMassG: Schema.Number,
  unitCostUsd: Schema.Number,
  totalCostUsd: Schema.Number,
  partIds: Schema.Array(Schema.String),
});
export type HardwareBomItem = typeof HardwareBomItem.Type;

export const HardwareTestResult = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  passed: Schema.Boolean,
  details: Schema.Array(Schema.String),
});
export type HardwareTestResult = typeof HardwareTestResult.Type;

export const HardwareBoundsMm = Schema.Struct({
  width: Schema.Number,
  height: Schema.Number,
  depth: Schema.Number,
});
export type HardwareBoundsMm = typeof HardwareBoundsMm.Type;

export const HardwareVerificationReport = Schema.Struct({
  passed: Schema.Boolean,
  score: Schema.Int,
  summary: Schema.String,
  errors: Schema.Int,
  warnings: Schema.Int,
  infos: Schema.Int,
  issues: Schema.Array(HardwareCheckIssue),
  rails: Schema.Array(HardwarePowerRailSummary),
  totalCurrentMa: Schema.Number,
  totalPowerMw: Schema.Number,
  estimatedBatteryHours: Schema.NullOr(Schema.Number),
  totalMassG: Schema.Number,
  totalCostUsd: Schema.Number,
  boundsMm: HardwareBoundsMm,
  bom: Schema.Array(HardwareBomItem),
  testResults: Schema.Array(HardwareTestResult),
});
export type HardwareVerificationReport = typeof HardwareVerificationReport.Type;

export const HardwareExportFormat = Schema.Literals([
  "stl",
  "obj",
  "bom_csv",
  "kicad_net",
  "svg_schematic",
]);
export type HardwareExportFormat = typeof HardwareExportFormat.Type;

export const HardwareTemplateId = Schema.Literals([
  "iot-weather-station",
  "macro-keypad",
  "smart-rover",
  "pcie-accelerator-card",
  "blank-pcb",
]);
export type HardwareTemplateId = typeof HardwareTemplateId.Type;

export const HardwareTemplateSummary = Schema.Struct({
  id: HardwareTemplateId,
  name: Schema.String,
  description: Schema.String,
  category: Schema.String,
  partCount: Schema.Int,
  connectionCount: Schema.Int,
});
export type HardwareTemplateSummary = typeof HardwareTemplateSummary.Type;

export const HardwareDesignListItem = Schema.Struct({
  relativePath: Schema.String,
  name: Schema.String,
  description: Schema.optionalKey(Schema.String),
  partCount: Schema.Int,
  connectionCount: Schema.Int,
  updatedAtMs: Schema.Number,
});
export type HardwareDesignListItem = typeof HardwareDesignListItem.Type;

// ── RPC payloads ─────────────────────────────────────────────────────────────

export const HardwareListInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
});
export type HardwareListInput = typeof HardwareListInput.Type;

export const HardwareListResult = Schema.Struct({
  designs: Schema.Array(HardwareDesignListItem),
  templates: Schema.Array(HardwareTemplateSummary),
});
export type HardwareListResult = typeof HardwareListResult.Type;

export const HardwareReadInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: TrimmedNonEmptyString,
});
export type HardwareReadInput = typeof HardwareReadInput.Type;

export const HardwareDesignBundle = Schema.Struct({
  relativePath: Schema.String,
  design: HardwareDesign,
  report: HardwareVerificationReport,
});
export type HardwareDesignBundle = typeof HardwareDesignBundle.Type;

export const HardwareSaveInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: TrimmedNonEmptyString,
  design: HardwareDesign,
});
export type HardwareSaveInput = typeof HardwareSaveInput.Type;

export const HardwarePatchInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: TrimmedNonEmptyString,
  ops: Schema.Array(HardwarePatchOp),
});
export type HardwarePatchInput = typeof HardwarePatchInput.Type;

export const HardwareCreateFromTemplateInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  templateId: HardwareTemplateId,
  relativePath: Schema.optionalKey(TrimmedNonEmptyString),
  name: Schema.optionalKey(TrimmedNonEmptyString),
});
export type HardwareCreateFromTemplateInput = typeof HardwareCreateFromTemplateInput.Type;

export const HardwareVerifyInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: TrimmedNonEmptyString,
  stimulus: Schema.optionalKey(HardwareSimulationStimulus),
});
export type HardwareVerifyInput = typeof HardwareVerifyInput.Type;

export const HardwareExportInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: TrimmedNonEmptyString,
  format: HardwareExportFormat,
  writeToRelativePath: Schema.optionalKey(TrimmedNonEmptyString),
});
export type HardwareExportInput = typeof HardwareExportInput.Type;

export const HardwareExportResult = Schema.Struct({
  format: HardwareExportFormat,
  filename: Schema.String,
  mimeType: Schema.String,
  content: Schema.String,
  writtenPath: Schema.optionalKey(Schema.String),
  bytes: Schema.Int,
});
export type HardwareExportResult = typeof HardwareExportResult.Type;

export class HardwareLabError extends Schema.TaggedError<HardwareLabError>()("HardwareLabError", {
  code: Schema.Literals(["disabled", "not_found", "invalid_path", "invalid_design", "io_error"]),
  message: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
}) {}
