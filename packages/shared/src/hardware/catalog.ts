import type {
  HardwareMaterial,
  HardwarePartCategory,
  HardwarePartType,
  HardwareSignalKind,
  Vec3Tuple,
} from "@t3tools/contracts";

export interface HardwarePinSpec {
  readonly name: string;
  readonly aliases?: ReadonlyArray<string>;
  readonly role: HardwareSignalKind;
  readonly direction: "in" | "out" | "bidir" | "power_out" | "power_in" | "ground" | "mech";
  readonly voltage?: number;
  readonly maxVoltage?: number;
  /** Local offset in mm relative to part center (scaled proportionally if size is overridden). */
  readonly offset: Vec3Tuple;
}

export interface HardwareCatalogEntry {
  readonly type: HardwarePartType;
  readonly name: string;
  readonly category: HardwarePartCategory;
  readonly summary: string;
  /** Default physical dimensions [widthX, heightY, depthZ] in mm (Y is vertical up). */
  readonly defaultSize: Vec3Tuple;
  readonly defaultColor: string;
  readonly defaultMaterial: HardwareMaterial;
  readonly massG: number;
  readonly costUsd: number;
  /** Active electronics require power + ground connections in ERC. */
  readonly requiresPower?: boolean;
  /** Typical operating current draw in mA (at nominal voltage). */
  readonly drawMa?: number;
  /** Nominal operating voltage in V. */
  readonly nominalVoltage?: number;
  /** Max output current capacity in mA for power supplies / regulators / MCUs. */
  readonly supplyRails?: ReadonlyArray<{
    readonly pin: string;
    readonly voltageV: number;
    readonly maxMa: number;
  }>;
  /** Battery energy capacity in mAh when applicable. */
  readonly defaultBatteryMah?: number;
  readonly isEnclosure?: boolean;
  readonly isFastener?: boolean;
  readonly isBoard?: boolean;
  readonly isInteractiveInput?: boolean;
  readonly isDisplay?: boolean;
  readonly isRotaryActuator?: boolean;
  readonly pins: ReadonlyArray<HardwarePinSpec>;
}

const pin = (
  name: string,
  role: HardwareSignalKind,
  direction: HardwarePinSpec["direction"],
  offset: Vec3Tuple,
  opts?: { voltage?: number; maxVoltage?: number; aliases?: ReadonlyArray<string> },
): HardwarePinSpec => ({
  name,
  role,
  direction,
  offset,
  ...opts,
});

export const HARDWARE_CATALOG: Readonly<Record<HardwarePartType, HardwareCatalogEntry>> = {
  // ── Boards & Cards ─────────────────────────────────────────────────────────
  pcb: {
    type: "pcb",
    name: "Custom FR4 PCB Card",
    category: "boards",
    summary: "Parametric double-sided FR4 circuit board with mounting holes and silkscreen",
    defaultSize: [80, 1.6, 56],
    defaultColor: "#14532d",
    defaultMaterial: "fr4",
    massG: 14,
    costUsd: 2.5,
    isBoard: true,
    pins: [
      pin("3V3", "power", "bidir", [-34, 0.8, -22], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("5V", "power", "bidir", [-34, 0.8, -16], { voltage: 5, maxVoltage: 5.5 }),
      pin("GND", "ground", "ground", [-34, 0.8, -10], { voltage: 0 }),
      pin("SDA", "i2c", "bidir", [34, 0.8, -10], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("SCL", "i2c", "bidir", [34, 0.8, -4], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("MNT_FL", "mechanical", "mech", [-35, 0, 23]),
      pin("MNT_FR", "mechanical", "mech", [35, 0, 23]),
      pin("MNT_BL", "mechanical", "mech", [-35, 0, -23]),
      pin("MNT_BR", "mechanical", "mech", [35, 0, -23]),
    ],
  },
  esp32_s3: {
    type: "esp32_s3",
    name: "ESP32-S3 DevKit",
    category: "boards",
    summary: "Dual-core Wi-Fi/BLE MCU board with USB-C, 3.3V LDO, I2C, SPI, UART, and PWM pins",
    defaultSize: [52, 6.5, 25.4],
    defaultColor: "#18181b",
    defaultMaterial: "fr4",
    massG: 11,
    costUsd: 6.5,
    isBoard: true,
    requiresPower: true,
    nominalVoltage: 5,
    drawMa: 95,
    supplyRails: [
      { pin: "3V3", voltageV: 3.3, maxMa: 500 },
      { pin: "5V", voltageV: 5, maxMa: 500 },
    ],
    pins: [
      pin("5V", "power", "power_in", [-20, 1.5, -10.5], {
        voltage: 5,
        maxVoltage: 5.5,
        aliases: ["VBUS", "VIN", "VCC"],
      }),
      pin("3V3", "power", "power_out", [-15, 1.5, -10.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GND", "ground", "ground", [-10, 1.5, -10.5], { voltage: 0 }),
      pin("SDA", "i2c", "bidir", [-2, 1.5, -10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO8", "GPIO21"],
      }),
      pin("SCL", "i2c", "bidir", [3, 1.5, -10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO9", "GPIO22"],
      }),
      pin("TX", "uart", "out", [8, 1.5, -10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["UART_TX", "GPIO43"],
      }),
      pin("RX", "uart", "in", [13, 1.5, -10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["UART_RX", "GPIO44"],
      }),
      pin("MOSI", "spi", "out", [-15, 1.5, 10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO11"],
      }),
      pin("MISO", "spi", "in", [-10, 1.5, 10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO13"],
      }),
      pin("SCK", "spi", "out", [-5, 1.5, 10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["CLK", "GPIO12"],
      }),
      pin("CS", "spi", "out", [0, 1.5, 10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["SS", "GPIO10"],
      }),
      pin("PWM0", "pwm", "out", [5, 1.5, 10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO4", "D4"],
      }),
      pin("PWM1", "pwm", "out", [10, 1.5, 10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO5", "D5"],
      }),
      pin("GPIO6", "gpio", "bidir", [15, 1.5, 10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["D6"],
      }),
      pin("GPIO7", "gpio", "bidir", [20, 1.5, 10.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["D7"],
      }),
      pin("ADC0", "analog", "in", [18, 1.5, -10.5], {
        voltage: 3.3,
        maxVoltage: 3.3,
        aliases: ["A0", "GPIO1"],
      }),
      pin("USB_DP", "usb", "bidir", [-25, 2.2, -1], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("USB_DN", "usb", "bidir", [-25, 2.2, 1], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },
  rp2040_pico: {
    type: "rp2040_pico",
    name: "RP2040 Pico",
    category: "boards",
    summary: "Dual-core ARM Cortex-M0+ microcontroller board with PIO, I2C, SPI, USB",
    defaultSize: [51, 4.5, 21],
    defaultColor: "#15803d",
    defaultMaterial: "fr4",
    massG: 7,
    costUsd: 4.0,
    isBoard: true,
    requiresPower: true,
    nominalVoltage: 5,
    drawMa: 45,
    supplyRails: [{ pin: "3V3", voltageV: 3.3, maxMa: 300 }],
    pins: [
      pin("VBUS", "power", "power_in", [-20, 1, -8.5], {
        voltage: 5,
        maxVoltage: 5.5,
        aliases: ["5V", "VSYS", "VCC"],
      }),
      pin("3V3", "power", "power_out", [-14, 1, -8.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GND", "ground", "ground", [-8, 1, -8.5], { voltage: 0 }),
      pin("SDA", "i2c", "bidir", [-2, 1, -8.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GP4"],
      }),
      pin("SCL", "i2c", "bidir", [4, 1, -8.5], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GP5"] }),
      pin("TX", "uart", "out", [10, 1, -8.5], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GP0"] }),
      pin("RX", "uart", "in", [16, 1, -8.5], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GP1"] }),
      pin("GP2", "gpio", "bidir", [-16, 1, 8.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GP3", "gpio", "bidir", [-10, 1, 8.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GP6", "gpio", "bidir", [-4, 1, 8.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GP7", "gpio", "bidir", [2, 1, 8.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GP8", "gpio", "bidir", [8, 1, 8.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("PWM0", "pwm", "out", [14, 1, 8.5], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GP9"] }),
      pin("PWM1", "pwm", "out", [20, 1, 8.5], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GP10"] }),
      pin("MOSI", "spi", "out", [18, 1, -4], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GP19"] }),
      pin("MISO", "spi", "in", [18, 1, 0], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GP16"] }),
      pin("SCK", "spi", "out", [18, 1, 4], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GP18"] }),
    ],
  },
  arduino_nano: {
    type: "arduino_nano",
    name: "Arduino Nano",
    category: "boards",
    summary: "Compact 5V AVR MCU board with analog inputs, PWM, I2C, SPI, UART",
    defaultSize: [45, 5.5, 18],
    defaultColor: "#0e7490",
    defaultMaterial: "fr4",
    massG: 7,
    costUsd: 5.0,
    isBoard: true,
    requiresPower: true,
    nominalVoltage: 5,
    drawMa: 35,
    supplyRails: [
      { pin: "5V", voltageV: 5, maxMa: 400 },
      { pin: "3V3", voltageV: 3.3, maxMa: 150 },
    ],
    pins: [
      pin("5V", "power", "power_in", [-16, 1.2, -7], {
        voltage: 5,
        maxVoltage: 5.5,
        aliases: ["VIN", "VCC"],
      }),
      pin("3V3", "power", "power_out", [-10, 1.2, -7], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GND", "ground", "ground", [-4, 1.2, -7], { voltage: 0 }),
      pin("SDA", "i2c", "bidir", [4, 1.2, -7], { voltage: 5, maxVoltage: 5.5, aliases: ["A4"] }),
      pin("SCL", "i2c", "bidir", [10, 1.2, -7], { voltage: 5, maxVoltage: 5.5, aliases: ["A5"] }),
      pin("TX", "uart", "out", [-14, 1.2, 7], { voltage: 5, maxVoltage: 5.5, aliases: ["D1"] }),
      pin("RX", "uart", "in", [-8, 1.2, 7], { voltage: 5, maxVoltage: 5.5, aliases: ["D0"] }),
      pin("PWM0", "pwm", "out", [0, 1.2, 7], { voltage: 5, maxVoltage: 5.5, aliases: ["D3"] }),
      pin("PWM1", "pwm", "out", [6, 1.2, 7], { voltage: 5, maxVoltage: 5.5, aliases: ["D5"] }),
      pin("GPIO6", "gpio", "bidir", [12, 1.2, 7], { voltage: 5, maxVoltage: 5.5, aliases: ["D6"] }),
      pin("ADC0", "analog", "in", [16, 1.2, -7], { voltage: 5, maxVoltage: 5.5, aliases: ["A0"] }),
    ],
  },
  rpi_zero: {
    type: "rpi_zero",
    name: "Raspberry Pi Zero 2 W",
    category: "boards",
    summary: "Quad-core Linux SBC with 40-pin GPIO header, Wi-Fi/BLE, CSI camera, mini-HDMI",
    defaultSize: [65, 5.2, 30],
    defaultColor: "#15803d",
    defaultMaterial: "fr4",
    massG: 12,
    costUsd: 15.0,
    isBoard: true,
    requiresPower: true,
    nominalVoltage: 5,
    drawMa: 280,
    supplyRails: [
      { pin: "3V3", voltageV: 3.3, maxMa: 500 },
      { pin: "5V", voltageV: 5, maxMa: 1000 },
    ],
    pins: [
      pin("5V", "power", "power_in", [-24, 2, -12], {
        voltage: 5,
        maxVoltage: 5.25,
        aliases: ["VCC"],
      }),
      pin("3V3", "power", "power_out", [-18, 2, -12], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GND", "ground", "ground", [-12, 2, -12], { voltage: 0 }),
      pin("SDA", "i2c", "bidir", [-4, 2, -12], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO2"],
      }),
      pin("SCL", "i2c", "bidir", [2, 2, -12], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO3"],
      }),
      pin("TX", "uart", "out", [8, 2, -12], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GPIO14"] }),
      pin("RX", "uart", "in", [14, 2, -12], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GPIO15"] }),
      pin("MOSI", "spi", "out", [-8, 2, -9], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO10"],
      }),
      pin("MISO", "spi", "in", [-2, 2, -9], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GPIO9"] }),
      pin("SCK", "spi", "out", [4, 2, -9], { voltage: 3.3, maxVoltage: 3.6, aliases: ["GPIO11"] }),
      pin("PWM0", "pwm", "out", [20, 2, -12], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["GPIO18"],
      }),
    ],
  },
  pcie_card: {
    type: "pcie_card",
    name: "PCIe Expansion Card",
    category: "boards",
    summary: "Half-height PCIe x4/x8 add-in card PCB with gold edge fingers and I/O bracket",
    defaultSize: [145, 2.0, 68.9],
    defaultColor: "#0f172a",
    defaultMaterial: "fr4",
    massG: 58,
    costUsd: 18.0,
    isBoard: true,
    supplyRails: [
      { pin: "12V", voltageV: 12, maxMa: 2100 },
      { pin: "3V3", voltageV: 3.3, maxMa: 3000 },
    ],
    pins: [
      pin("12V", "power", "power_out", [-30, 1, 32], { voltage: 12, maxVoltage: 12.6 }),
      pin("3V3", "power", "power_out", [-18, 1, 32], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GND", "ground", "ground", [-6, 1, 32], { voltage: 0 }),
      pin("SDA", "i2c", "bidir", [12, 1, 32], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["SMBDAT"],
      }),
      pin("SCL", "i2c", "bidir", [20, 1, 32], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["SMBCLK"],
      }),
      pin("PWM0", "pwm", "out", [32, 1, 20], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },

  // ── Displays & Sensors ─────────────────────────────────────────────────────
  oled_096: {
    type: "oled_096",
    name: '0.96" I2C OLED Display',
    category: "sensors",
    summary: "128x64 monochrome OLED glass panel with SSD1306 controller and 4-pin I2C header",
    defaultSize: [27.3, 4.2, 27.8],
    defaultColor: "#1d4ed8",
    defaultMaterial: "glass",
    massG: 5,
    costUsd: 3.8,
    requiresPower: true,
    nominalVoltage: 3.3,
    drawMa: 22,
    isDisplay: true,
    pins: [
      pin("VCC", "power", "power_in", [-4.5, 0, -12.5], {
        voltage: 3.3,
        maxVoltage: 5.0,
        aliases: ["3V3", "VDD"],
      }),
      pin("GND", "ground", "ground", [-1.5, 0, -12.5], { voltage: 0 }),
      pin("SCL", "i2c", "in", [1.5, 0, -12.5], { voltage: 3.3, maxVoltage: 5.0, aliases: ["SCK"] }),
      pin("SDA", "i2c", "bidir", [4.5, 0, -12.5], { voltage: 3.3, maxVoltage: 5.0 }),
    ],
  },
  tft_display: {
    type: "tft_display",
    name: '2.4" SPI TFT Display',
    category: "sensors",
    summary: "320x240 IPS color TFT display module with backlight and SPI interface",
    defaultSize: [60, 5.5, 42],
    defaultColor: "#b91c1c",
    defaultMaterial: "glass",
    massG: 24,
    costUsd: 11.5,
    requiresPower: true,
    nominalVoltage: 3.3,
    drawMa: 85,
    isDisplay: true,
    pins: [
      pin("VCC", "power", "power_in", [-26, 0, -14], { voltage: 3.3, maxVoltage: 5.0 }),
      pin("GND", "ground", "ground", [-26, 0, -9], { voltage: 0 }),
      pin("SCK", "spi", "in", [-26, 0, -4], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("MOSI", "spi", "in", [-26, 0, 1], { voltage: 3.3, maxVoltage: 3.6, aliases: ["SDI"] }),
      pin("CS", "spi", "in", [-26, 0, 6], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("BL", "pwm", "in", [-26, 0, 11], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },
  sensor_bme280: {
    type: "sensor_bme280",
    name: "BME280 Env Sensor",
    category: "sensors",
    summary: "Precision I2C temperature, humidity, and barometric pressure sensor breakout",
    defaultSize: [15.5, 3.0, 12],
    defaultColor: "#6d28d9",
    defaultMaterial: "fr4",
    massG: 2,
    costUsd: 4.5,
    requiresPower: true,
    nominalVoltage: 3.3,
    drawMa: 1.5,
    pins: [
      pin("VCC", "power", "power_in", [-4.5, 0, -4.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["3V3"],
      }),
      pin("GND", "ground", "ground", [-1.5, 0, -4.5], { voltage: 0 }),
      pin("SCL", "i2c", "in", [1.5, 0, -4.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("SDA", "i2c", "bidir", [4.5, 0, -4.5], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },
  sensor_imu: {
    type: "sensor_imu",
    name: "6-Axis IMU (MPU6050)",
    category: "sensors",
    summary: "3-axis accelerometer + 3-axis gyroscope I2C motion tracking breakout",
    defaultSize: [20, 3.2, 15.5],
    defaultColor: "#1d4ed8",
    defaultMaterial: "fr4",
    massG: 2.5,
    costUsd: 3.5,
    requiresPower: true,
    nominalVoltage: 3.3,
    drawMa: 4,
    pins: [
      pin("VCC", "power", "power_in", [-7.5, 0, -6], { voltage: 3.3, maxVoltage: 5.0 }),
      pin("GND", "ground", "ground", [-2.5, 0, -6], { voltage: 0 }),
      pin("SCL", "i2c", "in", [2.5, 0, -6], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("SDA", "i2c", "bidir", [7.5, 0, -6], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },
  sensor_ultrasonic: {
    type: "sensor_ultrasonic",
    name: "HC-SR04 Ultrasonic",
    category: "sensors",
    summary: "Dual-transducer ultrasonic distance sensor (2cm - 400cm range)",
    defaultSize: [45, 20, 15],
    defaultColor: "#1e40af",
    defaultMaterial: "aluminum",
    massG: 9,
    costUsd: 2.2,
    requiresPower: true,
    nominalVoltage: 5,
    drawMa: 15,
    pins: [
      pin("VCC", "power", "power_in", [-4.5, -8, -4], { voltage: 5, maxVoltage: 5.5 }),
      pin("TRIG", "gpio", "in", [-1.5, -8, -4], { voltage: 3.3, maxVoltage: 5.5 }),
      pin("ECHO", "gpio", "out", [1.5, -8, -4], { voltage: 3.3, maxVoltage: 5.5 }),
      pin("GND", "ground", "ground", [4.5, -8, -4], { voltage: 0 }),
    ],
  },
  sensor_tof: {
    type: "sensor_tof",
    name: "VL53L0X Laser ToF",
    category: "sensors",
    summary: "940nm laser time-of-flight ranging sensor breakout over I2C",
    defaultSize: [18, 3.2, 13],
    defaultColor: "#4c1d95",
    defaultMaterial: "fr4",
    massG: 2,
    costUsd: 5.5,
    requiresPower: true,
    nominalVoltage: 3.3,
    drawMa: 19,
    pins: [
      pin("VCC", "power", "power_in", [-5, 0, -5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GND", "ground", "ground", [-1.7, 0, -5], { voltage: 0 }),
      pin("SCL", "i2c", "in", [1.7, 0, -5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("SDA", "i2c", "bidir", [5, 0, -5], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },
  camera_module: {
    type: "camera_module",
    name: "OV2640 Camera Module",
    category: "sensors",
    summary: "2MP CMOS camera module with M12 optical lens barrel and I2C/CSI interface",
    defaultSize: [25, 16, 24],
    defaultColor: "#111827",
    defaultMaterial: "abs",
    massG: 8,
    costUsd: 9.0,
    requiresPower: true,
    nominalVoltage: 3.3,
    drawMa: 110,
    pins: [
      pin("VCC", "power", "power_in", [-6, -6, -10], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GND", "ground", "ground", [-2, -6, -10], { voltage: 0 }),
      pin("SDA", "i2c", "bidir", [2, -6, -10], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("SCL", "i2c", "in", [6, -6, -10], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },

  // ── Actuators & Controls ───────────────────────────────────────────────────
  led: {
    type: "led",
    name: "Status LED",
    category: "actuators",
    summary: "5mm indicator LED dome (emits live glow during simulation)",
    defaultSize: [5.5, 8.5, 5.5],
    defaultColor: "#22c55e",
    defaultMaterial: "acrylic",
    massG: 0.4,
    costUsd: 0.15,
    requiresPower: false,
    nominalVoltage: 3.3,
    drawMa: 12,
    pins: [
      pin("A", "gpio", "in", [-1.27, -4, 0], {
        voltage: 3.3,
        maxVoltage: 5.0,
        aliases: ["IN", "VCC", "+"],
      }),
      pin("K", "ground", "ground", [1.27, -4, 0], { voltage: 0, aliases: ["GND", "-"] }),
    ],
  },
  button: {
    type: "button",
    name: "Tactile Switch",
    category: "actuators",
    summary: "6x6mm momentary tactile push button (clickable in live simulation)",
    defaultSize: [8, 6.5, 8],
    defaultColor: "#3f3f46",
    defaultMaterial: "abs",
    massG: 0.8,
    costUsd: 0.25,
    isInteractiveInput: true,
    pins: [
      pin("SIG", "gpio", "out", [-3, -2.5, 0], {
        voltage: 3.3,
        maxVoltage: 5.5,
        aliases: ["OUT", "A"],
      }),
      pin("GND", "ground", "ground", [3, -2.5, 0], { voltage: 0, aliases: ["B"] }),
    ],
  },
  rotary_encoder: {
    type: "rotary_encoder",
    name: "EC11 Rotary Encoder",
    category: "actuators",
    summary: "Machined aluminum rotary encoder knob with quadrature outputs and push switch",
    defaultSize: [16, 22, 16],
    defaultColor: "#a1a1aa",
    defaultMaterial: "aluminum",
    massG: 9,
    costUsd: 2.4,
    isInteractiveInput: true,
    pins: [
      pin("CLK", "gpio", "out", [-4, -10, -5], { voltage: 3.3, maxVoltage: 5.5, aliases: ["A"] }),
      pin("DT", "gpio", "out", [0, -10, -5], { voltage: 3.3, maxVoltage: 5.5, aliases: ["B"] }),
      pin("SW", "gpio", "out", [4, -10, -5], { voltage: 3.3, maxVoltage: 5.5 }),
      pin("GND", "ground", "ground", [0, -10, 5], { voltage: 0 }),
    ],
  },
  potentiometer: {
    type: "potentiometer",
    name: "10k Potentiometer",
    category: "actuators",
    summary: "Rotary analog potentiometer knob (adjustable in live simulation)",
    defaultSize: [16, 20, 16],
    defaultColor: "#52525b",
    defaultMaterial: "aluminum",
    massG: 8,
    costUsd: 1.5,
    isInteractiveInput: true,
    pins: [
      pin("VCC", "power", "power_in", [-4, -9, -5], { voltage: 3.3, maxVoltage: 5.5 }),
      pin("OUT", "analog", "out", [0, -9, -5], {
        voltage: 3.3,
        maxVoltage: 5.5,
        aliases: ["WIPER"],
      }),
      pin("GND", "ground", "ground", [4, -9, -5], { voltage: 0 }),
    ],
  },
  servo_sg90: {
    type: "servo_sg90",
    name: "SG90 Micro Servo",
    category: "actuators",
    summary: "180-degree PWM micro servo motor with articulating horn",
    defaultSize: [23, 28, 12.2],
    defaultColor: "#2563eb",
    defaultMaterial: "abs",
    massG: 9,
    costUsd: 2.5,
    requiresPower: true,
    nominalVoltage: 5,
    drawMa: 140,
    isRotaryActuator: true,
    pins: [
      pin("VCC", "power", "power_in", [-10, -6, 0], { voltage: 5, maxVoltage: 6.0 }),
      pin("GND", "ground", "ground", [-10, -8, 0], { voltage: 0 }),
      pin("PWM", "pwm", "in", [-10, -10, 0], { voltage: 3.3, maxVoltage: 5.5, aliases: ["SIG"] }),
      pin("SHAFT", "mechanical", "mech", [5, 14, 0]),
    ],
  },
  motor_dc: {
    type: "motor_dc",
    name: "DC Gear Motor",
    category: "actuators",
    summary: "Cylindrical brushed DC motor with steel drive shaft",
    defaultSize: [25, 25, 38],
    defaultColor: "#9ca3af",
    defaultMaterial: "steel",
    massG: 65,
    costUsd: 5.5,
    requiresPower: true,
    nominalVoltage: 5,
    drawMa: 260,
    isRotaryActuator: true,
    pins: [
      pin("M+", "motor", "power_in", [-4, 0, -18], {
        voltage: 5,
        maxVoltage: 12.0,
        aliases: ["VCC", "+"],
      }),
      pin("M-", "ground", "ground", [4, 0, -18], { voltage: 0, aliases: ["GND", "-"] }),
      pin("SHAFT", "mechanical", "mech", [0, 0, 19]),
    ],
  },
  motor_stepper: {
    type: "motor_stepper",
    name: "NEMA-17 Stepper",
    category: "actuators",
    summary: "42x42mm bipolar stepper motor with 5mm D-shaft and mounting flange",
    defaultSize: [42, 42, 40],
    defaultColor: "#27272a",
    defaultMaterial: "steel",
    massG: 280,
    costUsd: 12.0,
    requiresPower: true,
    nominalVoltage: 12,
    drawMa: 650,
    isRotaryActuator: true,
    pins: [
      pin("A+", "motor", "power_in", [-6, -18, -16], { voltage: 12, maxVoltage: 24 }),
      pin("A-", "ground", "ground", [-2, -18, -16], { voltage: 0 }),
      pin("B+", "motor", "power_in", [2, -18, -16], { voltage: 12, maxVoltage: 24 }),
      pin("B-", "ground", "ground", [6, -18, -16], { voltage: 0 }),
      pin("SHAFT", "mechanical", "mech", [0, 0, 22]),
    ],
  },
  fan_40mm: {
    type: "fan_40mm",
    name: "40mm Cooling Fan",
    category: "actuators",
    summary: "40x40x10mm brushless axial fan with spinning 7-blade impeller and PWM control",
    defaultSize: [40, 10, 40],
    defaultColor: "#27272a",
    defaultMaterial: "abs",
    massG: 18,
    costUsd: 4.5,
    requiresPower: true,
    nominalVoltage: 12,
    drawMa: 120,
    isRotaryActuator: true,
    pins: [
      pin("VCC", "power", "power_in", [-18, 0, -16], {
        voltage: 12,
        maxVoltage: 13.2,
        aliases: ["12V", "5V"],
      }),
      pin("GND", "ground", "ground", [-18, 0, -12], { voltage: 0 }),
      pin("PWM", "pwm", "in", [-18, 0, -8], { voltage: 3.3, maxVoltage: 5.5 }),
    ],
  },
  speaker: {
    type: "speaker",
    name: "Piezo Buzzer / Speaker",
    category: "actuators",
    summary: "Miniature acoustic transducer / buzzer for audio alerts",
    defaultSize: [14, 9, 14],
    defaultColor: "#18181b",
    defaultMaterial: "abs",
    massG: 3,
    costUsd: 1.1,
    requiresPower: false,
    nominalVoltage: 3.3,
    drawMa: 25,
    pins: [
      pin("SIG", "pwm", "in", [-3.5, -4, 0], { voltage: 3.3, maxVoltage: 5.5, aliases: ["+"] }),
      pin("GND", "ground", "ground", [3.5, -4, 0], { voltage: 0, aliases: ["-"] }),
    ],
  },

  // ── Power & Connectors ─────────────────────────────────────────────────────
  battery_lipo: {
    type: "battery_lipo",
    name: "LiPo Pouch Battery",
    category: "power",
    summary: "3.7V / 5V boosted LiPo battery pouch cell with Kapton protection and JST-PH lead",
    defaultSize: [50, 7, 34],
    defaultColor: "#d4d4d8",
    defaultMaterial: "aluminum",
    massG: 34,
    costUsd: 7.5,
    defaultBatteryMah: 1800,
    supplyRails: [{ pin: "VOUT", voltageV: 5, maxMa: 1500 }],
    pins: [
      pin("VOUT", "power", "power_out", [-24, 0, -4], {
        voltage: 5,
        maxVoltage: 5.5,
        aliases: ["+", "BAT+", "5V", "VCC"],
      }),
      pin("GND", "ground", "ground", [-24, 0, 4], { voltage: 0, aliases: ["-", "BAT-"] }),
    ],
  },
  battery_18650: {
    type: "battery_18650",
    name: "18650 Li-Ion Cell Pack",
    category: "power",
    summary: "High-capacity 18650 cylindrical lithium-ion cell with sled holder",
    defaultSize: [74, 21, 22],
    defaultColor: "#0284c7",
    defaultMaterial: "abs",
    massG: 56,
    costUsd: 6.5,
    defaultBatteryMah: 3200,
    supplyRails: [{ pin: "VOUT", voltageV: 12, maxMa: 3000 }],
    pins: [
      pin("VOUT", "power", "power_out", [-35, 0, -4], {
        voltage: 12,
        maxVoltage: 12.6,
        aliases: ["+", "12V"],
      }),
      pin("GND", "ground", "ground", [-35, 0, 4], { voltage: 0, aliases: ["-"] }),
    ],
  },
  usb_c_port: {
    type: "usb_c_port",
    name: "USB-C PD Breakout",
    category: "power",
    summary: "USB-C receptacle breakout board supplying 5V VBUS + USB D+/D- lines",
    defaultSize: [14, 4.8, 12],
    defaultColor: "#14532d",
    defaultMaterial: "steel",
    massG: 2.5,
    costUsd: 1.8,
    supplyRails: [{ pin: "VBUS", voltageV: 5, maxMa: 2000 }],
    pins: [
      pin("VBUS", "power", "power_out", [5.5, 0, -3.5], {
        voltage: 5,
        maxVoltage: 5.5,
        aliases: ["5V", "VCC"],
      }),
      pin("GND", "ground", "ground", [5.5, 0, -1], { voltage: 0 }),
      pin("USB_DP", "usb", "bidir", [5.5, 0, 1.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["D+"],
      }),
      pin("USB_DN", "usb", "bidir", [5.5, 0, 3.5], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["D-"],
      }),
    ],
  },
  buck_converter: {
    type: "buck_converter",
    name: "DC-DC Buck Regulator",
    category: "power",
    summary: "High-efficiency step-down voltage regulator (12V -> 5V / 3.3V up to 3A)",
    defaultSize: [28, 9.5, 18],
    defaultColor: "#1e3a8a",
    defaultMaterial: "fr4",
    massG: 8,
    costUsd: 3.2,
    requiresPower: true,
    nominalVoltage: 12,
    drawMa: 15,
    supplyRails: [
      { pin: "OUT5V", voltageV: 5, maxMa: 2500 },
      { pin: "OUT3V3", voltageV: 3.3, maxMa: 1500 },
    ],
    pins: [
      pin("IN+", "power", "power_in", [-12, 1, -5], {
        voltage: 12,
        maxVoltage: 28,
        aliases: ["VIN", "12V"],
      }),
      pin("IN-", "ground", "ground", [-12, 1, 5], { voltage: 0, aliases: ["GND"] }),
      pin("OUT5V", "power", "power_out", [12, 1, -6], {
        voltage: 5,
        maxVoltage: 5.5,
        aliases: ["5V", "OUT+"],
      }),
      pin("OUT3V3", "power", "power_out", [12, 1, 0], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["3V3"],
      }),
      pin("OUT-", "ground", "ground", [12, 1, 6], { voltage: 0, aliases: ["GND"] }),
    ],
  },
  relay_module: {
    type: "relay_module",
    name: "5V Relay Module",
    category: "power",
    summary: "Opto-isolated electromechanical relay with COM/NO/NC screw terminals",
    defaultSize: [34, 18, 22],
    defaultColor: "#2563eb",
    defaultMaterial: "abs",
    massG: 16,
    costUsd: 2.8,
    requiresPower: true,
    nominalVoltage: 5,
    drawMa: 70,
    pins: [
      pin("VCC", "power", "power_in", [-15, 0, -5], { voltage: 5, maxVoltage: 5.5 }),
      pin("GND", "ground", "ground", [-15, 0, 0], { voltage: 0 }),
      pin("IN", "gpio", "in", [-15, 0, 5], { voltage: 3.3, maxVoltage: 5.5 }),
      pin("COM", "power", "bidir", [15, 4, 0], { voltage: 12, maxVoltage: 240 }),
      pin("NO", "power", "out", [15, 4, 6], { voltage: 12, maxVoltage: 240 }),
    ],
  },
  sd_card_slot: {
    type: "sd_card_slot",
    name: "MicroSD Card Module",
    category: "power",
    summary: "Spring-loaded MicroSD SPI storage slot with card",
    defaultSize: [24, 4.5, 20],
    defaultColor: "#1e40af",
    defaultMaterial: "steel",
    massG: 4,
    costUsd: 1.9,
    requiresPower: true,
    nominalVoltage: 3.3,
    drawMa: 40,
    pins: [
      pin("VCC", "power", "power_in", [-10, 0, -7.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("GND", "ground", "ground", [-10, 0, -4.5], { voltage: 0 }),
      pin("MISO", "spi", "out", [-10, 0, -1.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("MOSI", "spi", "in", [-10, 0, 1.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("SCK", "spi", "in", [-10, 0, 4.5], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("CS", "spi", "in", [-10, 0, 7.5], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },
  header_pins: {
    type: "header_pins",
    name: "2.54mm Pin Header",
    category: "power",
    summary: "Configurable male/female 2.54mm pitch gold header strip",
    defaultSize: [20.3, 11, 2.54],
    defaultColor: "#18181b",
    defaultMaterial: "brass",
    massG: 1.2,
    costUsd: 0.3,
    isFastener: true,
    pins: [
      pin("P1", "gpio", "bidir", [-7.6, 4, 0], { voltage: 3.3, maxVoltage: 5.5 }),
      pin("P2", "gpio", "bidir", [-2.5, 4, 0], { voltage: 3.3, maxVoltage: 5.5 }),
      pin("P3", "gpio", "bidir", [2.5, 4, 0], { voltage: 3.3, maxVoltage: 5.5 }),
      pin("P4", "gpio", "bidir", [7.6, 4, 0], { voltage: 3.3, maxVoltage: 5.5 }),
    ],
  },
  screw_terminal: {
    type: "screw_terminal",
    name: "Screw Terminal Block",
    category: "power",
    summary: "3-way 5.08mm green Phoenix-style high-current screw terminal",
    defaultSize: [15.5, 10, 8],
    defaultColor: "#16a34a",
    defaultMaterial: "abs",
    massG: 4,
    costUsd: 0.75,
    pins: [
      pin("T1", "power", "bidir", [-5, 0, 0], { voltage: 12, maxVoltage: 24 }),
      pin("T2", "ground", "ground", [0, 0, 0], { voltage: 0 }),
      pin("T3", "gpio", "bidir", [5, 0, 0], { voltage: 5, maxVoltage: 24 }),
    ],
  },

  // ── Passives & Thermal ─────────────────────────────────────────────────────
  resistor: {
    type: "resistor",
    name: "Axial Resistor",
    category: "passives",
    summary: "Through-hole precision metal-film resistor with color bands",
    defaultSize: [10, 3.2, 3.2],
    defaultColor: "#60a5fa",
    defaultMaterial: "copper",
    massG: 0.3,
    costUsd: 0.05,
    pins: [
      pin("A", "gpio", "bidir", [-5, -1, 0], { maxVoltage: 24 }),
      pin("B", "gpio", "bidir", [5, -1, 0], { maxVoltage: 24 }),
    ],
  },
  capacitor: {
    type: "capacitor",
    name: "Electrolytic Capacitor",
    category: "passives",
    summary: "Radial aluminum electrolytic decoupling capacitor",
    defaultSize: [8, 12, 8],
    defaultColor: "#1e3a8a",
    defaultMaterial: "aluminum",
    massG: 1.5,
    costUsd: 0.18,
    pins: [
      pin("+", "power", "power_in", [-1.75, -6, 0], { maxVoltage: 25 }),
      pin("-", "ground", "ground", [1.75, -6, 0], { voltage: 0 }),
    ],
  },
  ic_chip: {
    type: "ic_chip",
    name: "QFN / ASIC Processor IC",
    category: "passives",
    summary: "Surface-mount silicon processor / FPGA / accelerator IC package",
    defaultSize: [22, 2.8, 22],
    defaultColor: "#18181b",
    defaultMaterial: "abs",
    massG: 4,
    costUsd: 24.0,
    requiresPower: true,
    nominalVoltage: 3.3,
    drawMa: 850,
    pins: [
      pin("VDD", "power", "power_in", [-11, 0, -4], {
        voltage: 3.3,
        maxVoltage: 3.6,
        aliases: ["VCC", "3V3"],
      }),
      pin("GND", "ground", "ground", [-11, 0, 4], { voltage: 0 }),
      pin("SDA", "i2c", "bidir", [11, 0, -4], { voltage: 3.3, maxVoltage: 3.6 }),
      pin("SCL", "i2c", "bidir", [11, 0, 4], { voltage: 3.3, maxVoltage: 3.6 }),
    ],
  },
  heatsink: {
    type: "heatsink",
    name: "Finned Aluminum Heatsink",
    category: "passives",
    summary: "Extruded black/silver anodized finned thermal heatsink block",
    defaultSize: [40, 14, 40],
    defaultColor: "#27272a",
    defaultMaterial: "aluminum",
    massG: 32,
    costUsd: 3.6,
    pins: [pin("BASE", "mechanical", "mech", [0, -7, 0])],
  },

  // ── Mechanical & CAD ───────────────────────────────────────────────────────
  enclosure: {
    type: "enclosure",
    name: "Parametric Enclosure",
    category: "mechanical",
    summary: "Hollow walled electronics case with lid, ventilation slots, and auto cutouts",
    defaultSize: [104, 34, 76],
    defaultColor: "#334155",
    defaultMaterial: "abs",
    massG: 62,
    costUsd: 8.5,
    isEnclosure: true,
    pins: [pin("CENTER", "mechanical", "mech", [0, 0, 0])],
  },
  box: {
    type: "box",
    name: "CAD Block",
    category: "mechanical",
    summary: "Parametric solid block in millimeters",
    defaultSize: [30, 10, 30],
    defaultColor: "#64748b",
    defaultMaterial: "aluminum",
    massG: 15,
    costUsd: 1.5,
    pins: [pin("CENTER", "mechanical", "mech", [0, 0, 0])],
  },
  cylinder: {
    type: "cylinder",
    name: "CAD Cylinder / Shaft",
    category: "mechanical",
    summary: "Parametric cylindrical post, boss, or axle",
    defaultSize: [12, 24, 12],
    defaultColor: "#94a3b8",
    defaultMaterial: "steel",
    massG: 10,
    costUsd: 1.0,
    pins: [pin("CENTER", "mechanical", "mech", [0, 0, 0])],
  },
  plate: {
    type: "plate",
    name: "Chassis Plate",
    category: "mechanical",
    summary: "Structural aluminum/acrylic mounting plate or robotics deck",
    defaultSize: [130, 3, 95],
    defaultColor: "#475569",
    defaultMaterial: "aluminum",
    massG: 48,
    costUsd: 6.0,
    isBoard: true,
    pins: [pin("CENTER", "mechanical", "mech", [0, 1.5, 0])],
  },
  bracket_l: {
    type: "bracket_l",
    name: "L-Bracket Mount",
    category: "mechanical",
    summary: "90-degree bent aluminum structural mounting bracket",
    defaultSize: [24, 24, 18],
    defaultColor: "#94a3b8",
    defaultMaterial: "aluminum",
    massG: 11,
    costUsd: 1.2,
    pins: [pin("MOUNT", "mechanical", "mech", [0, -12, 0])],
  },
  standoff: {
    type: "standoff",
    name: "M3 Brass Standoff",
    category: "mechanical",
    summary: "Hexagonal threaded brass PCB mounting spacer",
    defaultSize: [5.5, 8, 5.5],
    defaultColor: "#ca8a04",
    defaultMaterial: "brass",
    massG: 1.8,
    costUsd: 0.25,
    isFastener: true,
    pins: [
      pin("TOP", "mechanical", "mech", [0, 4, 0]),
      pin("BOT", "mechanical", "mech", [0, -4, 0]),
    ],
  },
  screw_m3: {
    type: "screw_m3",
    name: "M3 Socket Screw",
    category: "mechanical",
    summary: "Stainless M3 socket-head cap fastener",
    defaultSize: [5.5, 8, 5.5],
    defaultColor: "#d4d4d8",
    defaultMaterial: "steel",
    massG: 0.9,
    costUsd: 0.1,
    isFastener: true,
    pins: [pin("HEAD", "mechanical", "mech", [0, 4, 0])],
  },
  gear: {
    type: "gear",
    name: "Spur Gear",
    category: "mechanical",
    summary: "Parametric toothed spur gear (customizable teeth & bore)",
    defaultSize: [32, 6, 32],
    defaultColor: "#d97706",
    defaultMaterial: "brass",
    massG: 14,
    costUsd: 2.2,
    isRotaryActuator: true,
    pins: [pin("HUB", "mechanical", "mech", [0, 0, 0])],
  },
  wheel: {
    type: "wheel",
    name: "Robotics Wheel",
    category: "mechanical",
    summary: "Treaded rubber tire with spoked hub for rovers and bots",
    defaultSize: [56, 56, 22],
    defaultColor: "#18181b",
    defaultMaterial: "rubber",
    massG: 32,
    costUsd: 3.5,
    isRotaryActuator: true,
    pins: [pin("HUB", "mechanical", "mech", [0, 0, 0])],
  },
  extrusion_2020: {
    type: "extrusion_2020",
    name: "2020 T-Slot Extrusion",
    category: "mechanical",
    summary: "Anodized 20x20mm aluminum T-slot structural framing rail",
    defaultSize: [140, 20, 20],
    defaultColor: "#cbd5e1",
    defaultMaterial: "aluminum",
    massG: 68,
    costUsd: 4.0,
    pins: [
      pin("END_A", "mechanical", "mech", [-70, 0, 0]),
      pin("END_B", "mechanical", "mech", [70, 0, 0]),
    ],
  },
};

export const HARDWARE_CATALOG_LIST: ReadonlyArray<HardwareCatalogEntry> =
  Object.values(HARDWARE_CATALOG);

export function getCatalogEntry(type: HardwarePartType): HardwareCatalogEntry {
  return HARDWARE_CATALOG[type];
}

export function findCatalogPin(
  type: HardwarePartType,
  pinName: string,
): HardwarePinSpec | undefined {
  const entry = HARDWARE_CATALOG[type];
  const needle = pinName.trim().toUpperCase();
  return entry.pins.find(
    (p) =>
      p.name.toUpperCase() === needle ||
      (p.aliases?.some((alias) => alias.toUpperCase() === needle) ?? false),
  );
}

/** Compact, ultra-low-token catalog summary for AI agents (~450 tokens for all 44 parts). */
export function formatCompactCatalog(filter?: {
  readonly category?: HardwarePartCategory | undefined;
  readonly query?: string | undefined;
}): string {
  const q = filter?.query?.trim().toLowerCase() ?? "";
  const items = HARDWARE_CATALOG_LIST.filter((entry) => {
    if (filter?.category && entry.category !== filter.category) return false;
    if (!q) return true;
    return (
      entry.type.toLowerCase().includes(q) ||
      entry.name.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q) ||
      entry.category.toLowerCase().includes(q)
    );
  });
  if (items.length === 0) return "No matching hardware catalog parts.";
  const byCategory = new Map<string, string[]>();
  for (const item of items) {
    const [w, h, d] = item.defaultSize;
    const pinNames = item.pins
      .filter((p) => p.role !== "mechanical")
      .map((p) => p.name)
      .slice(0, 8)
      .join(",");
    const line = `  ${item.type} (${w}x${h}x${d}mm${pinNames ? ` | pins: ${pinNames}` : ""})`;
    const list = byCategory.get(item.category) ?? [];
    list.push(line);
    byCategory.set(item.category, list);
  }
  return Array.from(byCategory.entries())
    .map(([category, lines]) => `[${category}]\n${lines.join("\n")}`)
    .join("\n");
}
