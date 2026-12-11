import type { HardwareDesign, HardwareMaterial, Vec3Tuple } from "@t3tools/contracts";
import {
  getCatalogEntry,
  resolveHardwareLayout,
  type HardwareSimulationState,
  type ResolvedConnectionRoute,
  type ResolvedHardwareLayout,
  type ResolvedHardwarePart,
} from "@t3tools/shared/hardware";
import {
  ACESFilmicToneMapping,
  AmbientLight,
  Box3,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  GridHelper,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";

export type HardwareCameraPreset = "iso" | "top" | "front" | "side" | "bottom" | "fit";
export type HardwareDisplayMode = "solid" | "xray" | "wireframe";

export interface HardwareViewerOptions {
  readonly canvas: HTMLCanvasElement;
  readonly theme: "dark" | "light";
  readonly onSelectPart?: (partId: string | null) => void;
  readonly onSelectConnection?: (connectionId: string | null) => void;
  readonly onHoverPart?: (partId: string | null) => void;
  readonly onInteractivePartClick?: (partId: string) => void;
  readonly onUnavailable?: () => void;
}

export interface HardwareViewerState {
  readonly design: HardwareDesign;
  readonly simulation: HardwareSimulationState | null;
  readonly simulationRunning: boolean;
  readonly displayMode: HardwareDisplayMode;
  readonly explode: number;
  readonly showPins: boolean;
  readonly showGrid: boolean;
  readonly selectedPartId: string | null;
  readonly selectedConnectionId: string | null;
  readonly errorPartIds: ReadonlySet<string>;
}

export interface HardwareViewer {
  readonly update: (state: HardwareViewerState) => void;
  readonly setTheme: (theme: "dark" | "light") => void;
  readonly setCameraPreset: (preset: HardwareCameraPreset) => void;
  readonly focusPart: (partId: string) => void;
  readonly resize: (width: number, height: number, pixelRatio: number) => void;
  readonly captureDataUrl: () => string | null;
  readonly dispose: () => void;
}

interface DynamicPartHandles {
  readonly root: Group;
  readonly basePos: Vector3;
  readonly explodeOffset: Vector3;
  readonly lidGroup?: Group;
  readonly spinnerGroup?: Group;
  readonly servoHornGroup?: Group;
  readonly buttonCapMesh?: Mesh;
  readonly knobGroup?: Group;
  readonly ledBulbMat?: MeshStandardMaterial;
  readonly ledGlowMesh?: Mesh;
  readonly displayCtx?: CanvasRenderingContext2D;
  readonly displayTexture?: CanvasTexture;
  readonly displayCanvas?: HTMLCanvasElement;
  readonly enclosureMats?: MeshStandardMaterial[];
  readonly solidMats: MeshStandardMaterial[];
}

interface WirePulseHandle {
  readonly mesh: Mesh;
  readonly curve: CatmullRomCurve3;
  readonly connectionId: string;
  readonly net: string | undefined;
  readonly phase: number;
}

const DEG_TO_RAD = Math.PI / 180;

function materialProps(
  material: HardwareMaterial,
  colorHex: string,
): {
  color: number;
  roughness: number;
  metalness: number;
  transparent?: boolean;
  opacity?: number;
} {
  const color = new Color(colorHex).getHex();
  switch (material) {
    case "aluminum":
      return { color, roughness: 0.34, metalness: 0.78 };
    case "steel":
      return { color, roughness: 0.28, metalness: 0.88 };
    case "brass":
      return { color, roughness: 0.26, metalness: 0.86 };
    case "copper":
      return { color, roughness: 0.25, metalness: 0.9 };
    case "fr4":
      return { color, roughness: 0.56, metalness: 0.08 };
    case "acrylic":
      return { color, roughness: 0.14, metalness: 0.05, transparent: true, opacity: 0.82 };
    case "glass":
      return { color, roughness: 0.08, metalness: 0.1 };
    case "rubber":
      return { color, roughness: 0.92, metalness: 0.02 };
    case "pla":
      return { color, roughness: 0.62, metalness: 0.04 };
    case "abs":
    default:
      return { color, roughness: 0.52, metalness: 0.06 };
  }
}

function makeLabelTexture(
  bgHex: string,
  fgHex: string,
  title: string,
  subtitle?: string,
  style: "pcb" | "metal" | "lipo" = "pcb",
): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (style === "pcb") {
    // Subtle copper trace pattern & solder mask grid
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 3;
    for (let i = 28; i < canvas.width - 24; i += 36) {
      ctx.beginPath();
      ctx.moveTo(i, 20);
      ctx.lineTo(i, 120);
      ctx.lineTo(i + 18, 138);
      ctx.lineTo(i + 18, canvas.height - 20);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
  } else if (style === "metal") {
    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  } else if (style === "lipo") {
    ctx.fillStyle = "rgba(217,119,6,0.55)";
    ctx.fillRect(0, 0, 44, canvas.height);
  }

  ctx.fillStyle = fgHex;
  ctx.font = "600 32px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title.slice(0, 22), canvas.width / 2, subtitle ? 108 : 128);

  if (subtitle) {
    ctx.font = "500 20px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.globalAlpha = 0.72;
    ctx.fillText(subtitle.slice(0, 28), canvas.width / 2, 154);
    ctx.globalAlpha = 1;
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function paintDisplayScreen(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  lines: ReadonlyArray<string>,
  powered: boolean,
  isColorTft: boolean,
) {
  ctx.fillStyle = powered ? (isColorTft ? "#0b1220" : "#040812") : "#07090d";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (!powered) {
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    return;
  }

  // Crisp OLED / TFT header bar
  ctx.fillStyle = isColorTft ? "#0ea5e9" : "#22d3ee";
  ctx.fillRect(0, 0, canvas.width, 32);
  ctx.fillStyle = "#040812";
  ctx.font = "700 18px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(lines[0] ?? "ADCODE 3D LAB", 12, 17);

  ctx.fillStyle = isColorTft ? "#e2e8f0" : "#67e8f9";
  ctx.font = "600 20px ui-monospace, SFMono-Regular, monospace";
  const body = lines.slice(1);
  body.forEach((line, idx) => {
    ctx.fillText(line.slice(0, 24), 12, 62 + idx * 32);
  });

  // Mini telemetry bar at bottom
  ctx.fillStyle = "rgba(34,211,238,0.22)";
  ctx.fillRect(12, canvas.height - 20, canvas.width - 24, 8);
  ctx.fillStyle = isColorTft ? "#38bdf8" : "#22d3ee";
  ctx.fillRect(12, canvas.height - 20, (canvas.width - 24) * 0.78, 8);
}

function disposeObjectTree(root: Object3D) {
  root.traverse((obj) => {
    if (obj instanceof Mesh || obj instanceof LineSegments) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        if ("map" in mat && mat.map instanceof CanvasTexture) {
          mat.map.dispose();
        }
        mat.dispose();
      }
    }
  });
}

function tagInteractive(obj: Object3D, data: { partId?: string; connectionId?: string }) {
  obj.traverse((child) => {
    if (data.partId) child.userData.partId = data.partId;
    if (data.connectionId) child.userData.connectionId = data.connectionId;
  });
}

function buildPartMesh(resolved: ResolvedHardwarePart, explodeOffset: Vector3): DynamicPartHandles {
  const { part, size, center, rotDeg } = resolved;
  const entry = getCatalogEntry(part.type);
  const root = new Group();
  root.name = `part:${part.id}`;
  const basePos = new Vector3(center[0], center[1], center[2]);
  root.position.copy(basePos);
  root.rotation.set(rotDeg[0] * DEG_TO_RAD, rotDeg[1] * DEG_TO_RAD, rotDeg[2] * DEG_TO_RAD);

  const [w, h, d] = size;
  const colorHex = part.color ?? entry.defaultColor;
  const matSpec = materialProps(part.material ?? entry.defaultMaterial, colorHex);
  const solidMats: MeshStandardMaterial[] = [];
  const trackMat = (mat: MeshStandardMaterial): MeshStandardMaterial => {
    solidMats.push(mat);
    return mat;
  };

  const addBox = (
    bw: number,
    bh: number,
    bd: number,
    mat: MeshStandardMaterial,
    pos: Vec3Tuple = [0, 0, 0],
    parent: Object3D = root,
    castShadow = true,
  ): Mesh => {
    const mesh = new Mesh(new BoxGeometry(bw, bh, bd), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const addCyl = (
    rt: number,
    rb: number,
    ch: number,
    segs: number,
    mat: MeshStandardMaterial,
    pos: Vec3Tuple = [0, 0, 0],
    rot: Vec3Tuple = [0, 0, 0],
    parent: Object3D = root,
  ): Mesh => {
    const mesh = new Mesh(new CylinderGeometry(rt, rb, ch, segs), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const goldMat = () =>
    trackMat(new MeshStandardMaterial({ color: 0xeab308, metalness: 0.9, roughness: 0.24 }));
  const steelMat = () =>
    trackMat(new MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.25 }));
  const darkMetalMat = () =>
    trackMat(new MeshStandardMaterial({ color: 0x27272a, metalness: 0.7, roughness: 0.36 }));
  const darkPlasticMat = () =>
    trackMat(new MeshStandardMaterial({ color: 0x18181b, metalness: 0.08, roughness: 0.55 }));
  const copperMat = () =>
    trackMat(new MeshStandardMaterial({ color: 0xd97706, metalness: 0.88, roughness: 0.28 }));

  let lidGroup: Group | undefined;
  let spinnerGroup: Group | undefined;
  let servoHornGroup: Group | undefined;
  let buttonCapMesh: Mesh | undefined;
  let knobGroup: Group | undefined;
  let ledBulbMat: MeshStandardMaterial | undefined;
  let ledGlowMesh: Mesh | undefined;
  let displayCtx: CanvasRenderingContext2D | undefined;
  let displayTexture: CanvasTexture | undefined;
  let displayCanvas: HTMLCanvasElement | undefined;
  let enclosureMats: MeshStandardMaterial[] | undefined;

  switch (part.type) {
    case "pcb":
    case "pcie_card": {
      const labelTex = makeLabelTexture(
        colorHex,
        "#e2e8f0",
        part.label ?? entry.name,
        `${w.toFixed(0)}x${d.toFixed(0)}mm FR4`,
        "pcb",
      );
      const boardMat = trackMat(
        new MeshStandardMaterial({
          ...matSpec,
          ...(labelTex ? { map: labelTex, color: 0xffffff } : {}),
        }),
      );
      addBox(w, h, d, boardMat);
      // 4 ENIG gold corner mounting rings
      const gMat = goldMat();
      const ox = Math.max(4, w / 2 - 4.5);
      const oz = Math.max(4, d / 2 - 4.5);
      for (const sx of [-ox, ox]) {
        for (const sz of [-oz, oz]) {
          addCyl(2.4, 2.4, h + 0.14, 16, gMat, [sx, 0, sz]);
        }
      }
      if (part.type === "pcie_card") {
        // Gold PCIe x8 edge fingers along +Z edge
        const fingerCount = 24;
        for (let i = 0; i < fingerCount; i++) {
          if (i === 6) continue; // key notch gap
          const fx = -36 + i * 2.5;
          addBox(1.5, h + 0.22, 6, gMat, [fx, 0, d / 2 + 1.5]);
        }
        // Stainless rear I/O bracket on -X end
        const sMat = steelMat();
        addBox(1.8, 18, d + 12, sMat, [-w / 2 - 1, 5, 0]);
        addBox(12, 1.8, 18, sMat, [-w / 2 - 6, 13.5, -d / 2 - 2]);
      }
      break;
    }

    case "esp32_s3":
    case "rp2040_pico":
    case "arduino_nano":
    case "rpi_zero": {
      const pcbThick = 1.6;
      const pcbY = -h / 2 + pcbThick / 2;
      const boardMat = trackMat(new MeshStandardMaterial(matSpec));
      addBox(w, pcbThick, d, boardMat, [0, pcbY, 0]);
      // Dual gold header strips along +/-Z edges
      const hPlastic = darkPlasticMat();
      const gMat = goldMat();
      const pinCols = part.type === "rpi_zero" ? 20 : 14;
      const stripW = Math.min(w - 10, pinCols * 2.54);
      const zOffsets = part.type === "rpi_zero" ? [-d / 2 + 3.2] : [-d / 2 + 2.2, d / 2 - 2.2];
      for (const zOff of zOffsets) {
        addBox(stripW, 2.2, part.type === "rpi_zero" ? 4.8 : 2.4, hPlastic, [0, pcbY + 1.8, zOff]);
        for (let i = 0; i < Math.min(pinCols, 16); i++) {
          const px =
            -stripW / 2 + 1.5 + (i / Math.max(1, Math.min(pinCols, 16) - 1)) * (stripW - 3);
          addBox(0.65, 3.8, 0.65, gMat, [px, pcbY + 2.8, zOff]);
        }
      }
      // USB-C port shell on -X edge
      const sMat = steelMat();
      addBox(7.2, 3.2, 8.8, sMat, [-w / 2 + 3.4, pcbY + 2.2, 0]);
      // Main RF shield or SoC chip
      if (part.type === "esp32_s3") {
        const rfTex = makeLabelTexture("#d4d4d8", "#18181b", "ESP32-S3", "Wi-Fi + BLE", "metal");
        const rfMat = trackMat(
          new MeshStandardMaterial({
            color: rfTex ? 0xffffff : 0xd4d4d8,
            metalness: 0.85,
            roughness: 0.25,
            ...(rfTex ? { map: rfTex } : {}),
          }),
        );
        addBox(18, 3.2, 16, rfMat, [8, pcbY + 2.4, 0]);
        // Gold PCB antenna trace at +X end
        addBox(5, 0.3, 14, gMat, [w / 2 - 4, pcbY + 0.9, 0]);
      } else {
        addBox(11, 1.8, 11, darkPlasticMat(), [2, pcbY + 1.6, 0]);
      }
      // Tiny tactile boot/reset buttons
      addBox(2.6, 1.4, 3.4, sMat, [-w / 2 + 11, pcbY + 1.4, 5]);
      addBox(2.6, 1.4, 3.4, sMat, [-w / 2 + 11, pcbY + 1.4, -5]);
      break;
    }

    case "oled_096":
    case "tft_display": {
      const boardMat = trackMat(new MeshStandardMaterial(matSpec));
      addBox(w, 1.6, d, boardMat, [0, -h / 2 + 0.8, 0]);
      // Bezel housing
      addBox(w - 1.5, h - 1.8, d - 3.5, darkPlasticMat(), [0, 0.4, 0.8]);
      // Live dynamic canvas display panel!
      if (typeof document !== "undefined") {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 192;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          paintDisplayScreen(
            ctx,
            canvas,
            [part.label ?? "OLED", "STANDBY"],
            false,
            part.type === "tft_display",
          );
          const tex = new CanvasTexture(canvas);
          tex.colorSpace = SRGBColorSpace;
          displayCanvas = canvas;
          displayCtx = ctx;
          displayTexture = tex;
          const screenMat = trackMat(
            new MeshStandardMaterial({
              map: tex,
              roughness: 0.12,
              metalness: 0.05,
              emissive: new Color(0xffffff),
              emissiveMap: tex,
              emissiveIntensity: 0.55,
            }),
          );
          const screenMesh = new Mesh(new PlaneGeometry(w - 4.5, d - 7.5), screenMat);
          screenMesh.rotation.x = -Math.PI / 2;
          screenMesh.position.set(0, h / 2 + 0.06, 0.8);
          root.add(screenMesh);
        }
      }
      // Header pins along -Z edge
      const gMat = goldMat();
      for (let i = 0; i < 4; i++) {
        addBox(0.7, 3.5, 0.7, gMat, [-4.5 + i * 3, -h / 2 + 1.6, -d / 2 + 1.4]);
      }
      break;
    }

    case "sensor_bme280":
    case "sensor_imu":
    case "sensor_tof": {
      addBox(w, 1.6, d, trackMat(new MeshStandardMaterial(matSpec)), [0, -h / 2 + 0.8, 0]);
      const chipMat = part.type === "sensor_bme280" ? steelMat() : darkPlasticMat();
      addBox(Math.min(5, w * 0.32), 1.4, Math.min(5, d * 0.35), chipMat, [0, 0.4, 1]);
      const gMat = goldMat();
      for (let i = 0; i < 4; i++) {
        addBox(0.65, 2.8, 0.65, gMat, [-w * 0.3 + i * (w * 0.2), -h / 2 + 1.4, -d / 2 + 1.8]);
      }
      break;
    }

    case "sensor_ultrasonic": {
      addBox(
        w,
        h,
        2,
        trackMat(new MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5, metalness: 0.1 })),
        [0, 0, -d / 2 + 1],
      );
      const sMat = steelMat();
      const meshMat = darkMetalMat();
      for (const xOff of [-w * 0.28, w * 0.28]) {
        addCyl(7.6, 7.6, d - 2.5, 24, sMat, [xOff, 0, 1], [Math.PI / 2, 0, 0]);
        addCyl(6.2, 6.2, 0.8, 20, meshMat, [xOff, 0, d / 2 - 0.3], [Math.PI / 2, 0, 0]);
      }
      break;
    }

    case "camera_module": {
      addBox(w, 2, d, darkPlasticMat(), [0, -h / 2 + 1, 0]);
      addBox(12, 6, 12, darkMetalMat(), [0, -h / 2 + 5, 0]);
      addCyl(5.5, 6.2, h - 6, 24, darkMetalMat(), [0, 3, 0]);
      addCyl(
        3.8,
        3.8,
        1.2,
        20,
        trackMat(new MeshStandardMaterial({ color: 0x0f172a, roughness: 0.05, metalness: 0.4 })),
        [0, h / 2 - 0.3, 0],
      );
      break;
    }

    case "led": {
      const leadMat = steelMat();
      addCyl(0.32, 0.32, 4, 8, leadMat, [-1.27, -h / 2 + 2, 0]);
      addCyl(0.32, 0.32, 4, 8, leadMat, [1.27, -h / 2 + 2, 0]);
      const bulbMat = trackMat(
        new MeshStandardMaterial({
          color: new Color(colorHex).getHex(),
          emissive: new Color(colorHex).getHex(),
          emissiveIntensity: 0.15,
          roughness: 0.12,
          metalness: 0.05,
          transparent: true,
          opacity: 0.9,
        }),
      );
      ledBulbMat = bulbMat;
      addCyl(w * 0.44, w * 0.48, h * 0.45, 18, bulbMat, [0, 0.8, 0]);
      const dome = new Mesh(new SphereGeometry(w * 0.44, 18, 12), bulbMat);
      dome.position.set(0, h * 0.25, 0);
      root.add(dome);
      // Soft halo sphere visible when lit in simulation
      const glowMat = trackMat(
        new MeshStandardMaterial({
          color: new Color(colorHex).getHex(),
          emissive: new Color(colorHex).getHex(),
          emissiveIntensity: 1.4,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const glow = new Mesh(new SphereGeometry(w * 0.9, 14, 10), glowMat);
      glow.position.set(0, h * 0.22, 0);
      root.add(glow);
      ledGlowMesh = glow;
      break;
    }

    case "button": {
      addBox(w, h * 0.55, d, darkMetalMat(), [0, -h * 0.22, 0]);
      addBox(w + 1.2, 0.8, d * 0.7, steelMat(), [0, -h * 0.42, 0]);
      buttonCapMesh = addCyl(
        w * 0.3,
        w * 0.32,
        h * 0.48,
        18,
        trackMat(new MeshStandardMaterial(matSpec)),
        [0, h * 0.22, 0],
      );
      break;
    }

    case "rotary_encoder":
    case "potentiometer": {
      addBox(w * 0.75, h * 0.34, d * 0.75, steelMat(), [0, -h * 0.33, 0]);
      const knob = new Group();
      knob.position.set(0, h * 0.15, 0);
      const kMat = trackMat(new MeshStandardMaterial(matSpec));
      addCyl(w * 0.46, w * 0.48, h * 0.58, 28, kMat, [0, 0, 0], [0, 0, 0], knob);
      // White position indicator tick on top of knob
      addBox(
        1.4,
        0.5,
        w * 0.36,
        trackMat(new MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })),
        [0, h * 0.3, -w * 0.16],
        knob,
      );
      root.add(knob);
      knobGroup = knob;
      break;
    }

    case "servo_sg90": {
      const bodyMat = trackMat(
        new MeshStandardMaterial({ ...matSpec, transparent: true, opacity: 0.9 }),
      );
      addBox(w, h * 0.72, d, bodyMat, [0, -h * 0.12, 0]);
      addBox(w + 8, 2.2, d, bodyMat, [0, h * 0.14, 0]); // mounting ears
      addCyl(5, 5, h * 0.22, 20, bodyMat, [5, h * 0.32, 0]);
      const horn = new Group();
      horn.position.set(5, h * 0.46, 0);
      const hornMat = trackMat(new MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
      addCyl(2.6, 2.6, 2.2, 16, hornMat, [0, 0, 0], [0, 0, 0], horn);
      addBox(14, 1.8, 3.6, hornMat, [5, 0, 0], horn);
      root.add(horn);
      servoHornGroup = horn;
      break;
    }

    case "fan_40mm": {
      const fMat = darkPlasticMat();
      const wall = 3.2;
      addBox(w, h, wall, fMat, [0, 0, d / 2 - wall / 2]);
      addBox(w, h, wall, fMat, [0, 0, -d / 2 + wall / 2]);
      addBox(wall, h, d - wall * 2, fMat, [w / 2 - wall / 2, 0, 0]);
      addBox(wall, h, d - wall * 2, fMat, [-w / 2 + wall / 2, 0, 0]);
      // Spinning 7-blade impeller
      const spinner = new Group();
      addCyl(w * 0.18, w * 0.18, h * 0.72, 20, darkMetalMat(), [0, 0, 0], [0, 0, 0], spinner);
      const bladeMat = trackMat(
        new MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.45, metalness: 0.12 }),
      );
      const bladeCount = 7;
      for (let i = 0; i < bladeCount; i++) {
        const angle = (i / bladeCount) * Math.PI * 2;
        const blade = new Mesh(new BoxGeometry(w * 0.28, h * 0.56, 1.4), bladeMat);
        blade.position.set(Math.cos(angle) * w * 0.28, 0, Math.sin(angle) * w * 0.28);
        blade.rotation.y = -angle;
        blade.rotation.x = 0.42;
        spinner.add(blade);
      }
      root.add(spinner);
      spinnerGroup = spinner;
      break;
    }

    case "motor_dc": {
      addCyl(w / 2, w / 2, d * 0.72, 24, steelMat(), [0, 0, -d * 0.08], [Math.PI / 2, 0, 0]);
      addCyl(w * 0.46, w * 0.46, d * 0.12, 20, copperMat(), [0, 0, -d * 0.44], [Math.PI / 2, 0, 0]);
      const spinner = new Group();
      addCyl(2.2, 2.2, d * 0.34, 14, steelMat(), [0, 0, d * 0.36], [Math.PI / 2, 0, 0], spinner);
      root.add(spinner);
      spinnerGroup = spinner;
      break;
    }

    case "motor_stepper": {
      addBox(w, h, d * 0.55, darkMetalMat());
      addBox(w, h, d * 0.16, steelMat(), [0, 0, d * 0.35]);
      addBox(w, h, d * 0.16, steelMat(), [0, 0, -d * 0.35]);
      const spinner = new Group();
      addCyl(2.5, 2.5, 16, 14, steelMat(), [0, 0, d * 0.52], [Math.PI / 2, 0, 0], spinner);
      root.add(spinner);
      spinnerGroup = spinner;
      break;
    }

    case "wheel": {
      const spinner = new Group();
      const tireMat = trackMat(
        new MeshStandardMaterial({ color: 0x18181b, roughness: 0.92, metalness: 0.02 }),
      );
      addCyl(w / 2, w / 2, d, 28, tireMat, [0, 0, 0], [Math.PI / 2, 0, 0], spinner);
      addCyl(
        w * 0.34,
        w * 0.34,
        d + 0.6,
        20,
        trackMat(new MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.38, metalness: 0.45 })),
        [0, 0, 0],
        [Math.PI / 2, 0, 0],
        spinner,
      );
      addCyl(4.5, 4.5, d + 1.4, 14, steelMat(), [0, 0, 0], [Math.PI / 2, 0, 0], spinner);
      root.add(spinner);
      spinnerGroup = spinner;
      break;
    }

    case "gear": {
      const spinner = new Group();
      const gMat = trackMat(new MeshStandardMaterial(matSpec));
      const teeth =
        typeof part.params?.teeth === "number"
          ? Math.max(8, Math.min(36, Math.round(part.params.teeth)))
          : 16;
      const bodyR = Math.min(w, d) * 0.41;
      addCyl(bodyR, bodyR, h, 24, gMat, [0, 0, 0], [0, 0, 0], spinner);
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        const tooth = new Mesh(new BoxGeometry(3.2, h, 2.6), gMat);
        tooth.position.set(Math.cos(a) * (bodyR + 1.2), 0, Math.sin(a) * (bodyR + 1.2));
        tooth.rotation.y = -a;
        spinner.add(tooth);
      }
      addCyl(3.5, 3.5, h + 1, 14, darkMetalMat(), [0, 0, 0], [0, 0, 0], spinner);
      root.add(spinner);
      spinnerGroup = spinner;
      break;
    }

    case "battery_lipo": {
      const mah = typeof part.params?.capacityMah === "number" ? part.params.capacityMah : 1800;
      const tex = makeLabelTexture(
        "#d4d4d8",
        "#27272a",
        `LiPo ${mah}mAh`,
        "3.7V / 5V BOOST",
        "lipo",
      );
      const foilMat = trackMat(
        new MeshStandardMaterial({
          color: tex ? 0xffffff : 0xd4d4d8,
          metalness: 0.65,
          roughness: 0.32,
          ...(tex ? { map: tex } : {}),
        }),
      );
      addBox(w, h, d, foilMat);
      // Amber Kapton protection tape along -X edge + white JST-PH plug
      addBox(
        5,
        h + 0.15,
        d + 0.15,
        trackMat(
          new MeshStandardMaterial({
            color: 0xd97706,
            roughness: 0.25,
            metalness: 0.15,
            transparent: true,
            opacity: 0.85,
          }),
        ),
        [-w / 2 + 2.5, 0, 0],
      );
      addBox(5, 4.5, 7, trackMat(new MeshStandardMaterial({ color: 0xf4f4f5, roughness: 0.45 })), [
        -w / 2 - 2.2,
        0,
        0,
      ]);
      break;
    }

    case "battery_18650": {
      addBox(w, h * 0.5, d, darkPlasticMat(), [0, -h * 0.22, 0]);
      addCyl(
        9,
        9,
        w - 8,
        24,
        trackMat(new MeshStandardMaterial(matSpec)),
        [0, 1.5, 0],
        [0, 0, Math.PI / 2],
      );
      addCyl(4.5, 4.5, 2, 16, steelMat(), [-w / 2 + 3, 1.5, 0], [0, 0, Math.PI / 2]);
      addCyl(4.5, 4.5, 2, 16, steelMat(), [w / 2 - 3, 1.5, 0], [0, 0, Math.PI / 2]);
      break;
    }

    case "usb_c_port": {
      addBox(w, 1.6, d, trackMat(new MeshStandardMaterial({ color: 0x14532d, roughness: 0.55 })), [
        0,
        -h / 2 + 0.8,
        0,
      ]);
      addBox(7.5, 3.2, 9.0, steelMat(), [-w / 2 + 3.8, 0.6, 0]);
      addBox(1.5, 1.6, 6.8, darkPlasticMat(), [-w / 2 + 0.3, 0.6, 0]);
      break;
    }

    case "buck_converter": {
      addBox(w, 1.6, d, trackMat(new MeshStandardMaterial(matSpec)), [0, -h / 2 + 0.8, 0]);
      // Copper toroidal inductor + twin caps + brass trim pot
      const coil = new Mesh(new TorusGeometry(4.2, 1.7, 12, 24), copperMat());
      coil.position.set(2, 0.5, 0);
      root.add(coil);
      addCyl(3.2, 3.2, 7.5, 16, steelMat(), [-8, 0.2, -4]);
      addCyl(3.2, 3.2, 7.5, 16, steelMat(), [-8, 0.2, 4]);
      addBox(
        4.5,
        5,
        4.5,
        trackMat(new MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 })),
        [9, 0, -4],
      );
      addCyl(1.1, 1.1, 1, 12, goldMat(), [9, 2.8, -4]);
      break;
    }

    case "heatsink": {
      const hsMat = trackMat(new MeshStandardMaterial(matSpec));
      const baseH = Math.max(2.5, h * 0.22);
      addBox(w, baseH, d, hsMat, [0, -h / 2 + baseH / 2, 0]);
      const finCount = Math.max(5, Math.min(13, Math.floor(w / 4)));
      const finH = h - baseH;
      for (let i = 0; i < finCount; i++) {
        const fx = -w / 2 + 1.2 + (i / (finCount - 1)) * (w - 2.4);
        addBox(1.2, finH, d, hsMat, [fx, -h / 2 + baseH + finH / 2, 0]);
      }
      break;
    }

    case "ic_chip": {
      addBox(w, h, d, darkPlasticMat());
      addBox(w * 0.72, 0.3, d * 0.72, darkMetalMat(), [0, h / 2 + 0.1, 0]);
      // Pin 1 index dot
      addCyl(
        1.1,
        1.1,
        0.35,
        12,
        trackMat(new MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })),
        [-w * 0.32, h / 2 + 0.15, -d * 0.32],
      );
      break;
    }

    case "capacitor": {
      addCyl(w / 2, w / 2, h * 0.82, 20, trackMat(new MeshStandardMaterial(matSpec)), [
        0,
        h * 0.08,
        0,
      ]);
      addCyl(w * 0.46, w * 0.46, 0.6, 20, steelMat(), [0, h * 0.5, 0]);
      break;
    }

    case "standoff": {
      addCyl(w / 2, w / 2, h, 6, goldMat());
      break;
    }

    case "screw_m3": {
      addCyl(w / 2, w / 2, h * 0.32, 16, steelMat(), [0, h * 0.34, 0]);
      addCyl(1.5, 1.5, h * 0.68, 12, steelMat(), [0, -h * 0.16, 0]);
      break;
    }

    case "enclosure": {
      const wall = typeof part.params?.wallMm === "number" ? part.params.wallMm : 2.5;
      const lidTranslucent = part.params?.lidTranslucent !== false;
      const shellMat = trackMat(
        new MeshStandardMaterial({
          ...matSpec,
          transparent: true,
          opacity: 0.92,
          side: DoubleSide,
        }),
      );
      const lidMat = trackMat(
        new MeshStandardMaterial({
          color: new Color(colorHex).offsetHSL(0, 0, 0.14).getHex(),
          roughness: lidTranslucent ? 0.18 : 0.45,
          metalness: 0.12,
          transparent: true,
          opacity: lidTranslucent ? 0.28 : 0.88,
          depthWrite: !lidTranslucent,
        }),
      );
      enclosureMats = [shellMat, lidMat];
      const trayH = Math.max(4, h - wall);
      // Hollow 5-wall bottom tray
      addBox(w, wall, d, shellMat, [0, -h / 2 + wall / 2, 0], root, false);
      addBox(w, trayH, wall, shellMat, [0, -wall / 2, d / 2 - wall / 2], root, false);
      addBox(w, trayH, wall, shellMat, [0, -wall / 2, -d / 2 + wall / 2], root, false);
      addBox(
        wall,
        trayH,
        Math.max(1, d - wall * 2),
        shellMat,
        [-w / 2 + wall / 2, -wall / 2, 0],
        root,
        false,
      );
      addBox(
        wall,
        trayH,
        Math.max(1, d - wall * 2),
        shellMat,
        [w / 2 - wall / 2, -wall / 2, 0],
        root,
        false,
      );
      // Crisp CAD wireframe edges around the enclosure shell
      const edgeGeom = new EdgesGeometry(new BoxGeometry(w, h, d));
      const edgeLine = new LineSegments(
        edgeGeom,
        new LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.32 }),
      );
      root.add(edgeLine);
      // Separate top lid that glides upward in Exploded View!
      const lid = new Group();
      addBox(w + 0.2, wall, d + 0.2, lidMat, [0, h / 2 - wall / 2, 0], lid, false);
      root.add(lid);
      lidGroup = lid;
      break;
    }

    case "extrusion_2020": {
      const alMat = trackMat(new MeshStandardMaterial(matSpec));
      addBox(w, h, d, alMat);
      const slotMat = darkMetalMat();
      addBox(w + 0.2, 5, 2, slotMat, [0, 0, d / 2 - 0.6]);
      addBox(w + 0.2, 5, 2, slotMat, [0, 0, -d / 2 + 0.6]);
      addBox(w + 0.2, 2, 5, slotMat, [0, h / 2 - 0.6, 0]);
      addBox(w + 0.2, 2, 5, slotMat, [0, -h / 2 + 0.6, 0]);
      break;
    }

    case "bracket_l": {
      const m = trackMat(new MeshStandardMaterial(matSpec));
      const t = 3;
      addBox(w, t, d, m, [0, -h / 2 + t / 2, 0]);
      addBox(t, h, d, m, [-w / 2 + t / 2, 0, 0]);
      break;
    }

    case "cylinder":
    case "speaker": {
      addCyl(w / 2, w / 2, h, 24, trackMat(new MeshStandardMaterial(matSpec)));
      if (part.type === "speaker") {
        addCyl(w * 0.22, w * 0.22, 0.5, 16, darkMetalMat(), [0, h / 2 + 0.1, 0]);
      }
      break;
    }

    default: {
      addBox(w, h, d, trackMat(new MeshStandardMaterial(matSpec)));
      break;
    }
  }

  tagInteractive(root, { partId: part.id });

  return {
    root,
    basePos,
    explodeOffset,
    ...(lidGroup ? { lidGroup } : {}),
    ...(spinnerGroup ? { spinnerGroup } : {}),
    ...(servoHornGroup ? { servoHornGroup } : {}),
    ...(buttonCapMesh ? { buttonCapMesh } : {}),
    ...(knobGroup ? { knobGroup } : {}),
    ...(ledBulbMat ? { ledBulbMat } : {}),
    ...(ledGlowMesh ? { ledGlowMesh } : {}),
    ...(displayCtx ? { displayCtx } : {}),
    ...(displayTexture ? { displayTexture } : {}),
    ...(displayCanvas ? { displayCanvas } : {}),
    ...(enclosureMats ? { enclosureMats } : {}),
    solidMats,
  };
}

function computeExplodeOffset(resolved: ResolvedHardwarePart, overallCenter: Vector3): Vector3 {
  const entry = getCatalogEntry(resolved.part.type);
  if (entry.isEnclosure) return new Vector3(0, -14, 0);
  if (resolved.part.type === "wheel" || resolved.part.type === "motor_dc") {
    const dirZ = Math.sign(resolved.center[2] - overallCenter.z) || 1;
    return new Vector3(0, 0, dirZ * 22);
  }
  if (resolved.part.type === "battery_lipo" || resolved.part.type === "battery_18650") {
    return new Vector3(0, -10, 0);
  }
  if (entry.isBoard) return new Vector3(0, 4, 0);
  if (entry.isFastener) return new Vector3(0, -4, 0);
  return new Vector3(
    (resolved.center[0] - overallCenter.x) * 0.18,
    24 + Math.max(0, resolved.center[1] - overallCenter.y) * 0.45,
    (resolved.center[2] - overallCenter.z) * 0.18,
  );
}

export function createHardwareViewer(options: HardwareViewerOptions): HardwareViewer {
  const { canvas } = options;
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
  } catch {
    options.onUnavailable?.();
    return {
      update: () => undefined,
      setTheme: () => undefined,
      setCameraPreset: () => undefined,
      focusPart: () => undefined,
      resize: () => undefined,
      captureDataUrl: () => null,
      dispose: () => undefined,
    };
  }

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.5, 2500);

  // Studio 3-point PBR lighting
  const hemiLight = new HemisphereLight(0xf1f5f9, 0x1e293b, 1.35);
  const keyLight = new DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(110, 180, 120);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.near = 20;
  keyLight.shadow.camera.far = 600;
  const shadowExtent = 160;
  keyLight.shadow.camera.left = -shadowExtent;
  keyLight.shadow.camera.right = shadowExtent;
  keyLight.shadow.camera.top = shadowExtent;
  keyLight.shadow.camera.bottom = -shadowExtent;
  keyLight.shadow.bias = -0.0005;

  const rimLight = new DirectionalLight(0x93c5fd, 0.9);
  rimLight.position.set(-120, 90, -110);
  const ambientLight = new AmbientLight(0xffffff, 0.45);
  scene.add(hemiLight, keyLight, rimLight, ambientLight);

  let gridHelper: GridHelper | null = null;
  const assemblyRoot = new Group();
  const wiresRoot = new Group();
  const pinsRoot = new Group();
  const overlaysRoot = new Group();
  const pulsesRoot = new Group();
  scene.add(assemblyRoot, wiresRoot, pinsRoot, overlaysRoot, pulsesRoot);

  // Spherical orbit camera state
  const target = new Vector3(0, 12, 0);
  let radius = 190;
  let theta = Math.PI * 0.26;
  let phi = Math.PI * 0.32;
  let cameraAnim: {
    readonly startedAt: number;
    readonly durationMs: number;
    readonly fromTarget: Vector3;
    readonly toTarget: Vector3;
    readonly fromRadius: number;
    readonly toRadius: number;
    readonly fromTheta: number;
    readonly toTheta: number;
    readonly fromPhi: number;
    readonly toPhi: number;
  } | null = null;

  let disposed = false;
  let rafId: number | null = null;
  let lastFrameMs = performance.now();
  let simClockSec = 0;

  let currentTheme = options.theme;
  let lastDesignKey = "";
  let currentLayout: ResolvedHardwareLayout | null = null;
  let currentState: HardwareViewerState | null = null;
  let partHandles = new Map<string, DynamicPartHandles>();
  let wireMeshes = new Map<
    string,
    { readonly mesh: Mesh; readonly mat: MeshStandardMaterial; readonly baseColor: number }
  >();
  let wirePulses: WirePulseHandle[] = [];
  let hasFittedInitial = false;

  const applyThemeColors = (theme: "dark" | "light") => {
    currentTheme = theme;
    scene.background = new Color(theme === "dark" ? 0x0b0d12 : 0xf4f5f8);
    if (gridHelper) {
      scene.remove(gridHelper);
      gridHelper.geometry.dispose();
      const mats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
      for (const m of mats) m.dispose();
    }
    gridHelper = new GridHelper(
      360,
      36,
      theme === "dark" ? 0x334155 : 0x94a3b8,
      theme === "dark" ? 0x1e293b : 0xdbe2ec,
    );
    gridHelper.position.y = -0.1;
    gridHelper.visible = currentState?.showGrid ?? true;
    scene.add(gridHelper);
  };
  applyThemeColors(options.theme);

  const syncCamera = () => {
    const clampedPhi = Math.max(0.08, Math.min(Math.PI - 0.08, phi));
    const clampedRadius = Math.max(24, Math.min(900, radius));
    const sinPhi = Math.sin(clampedPhi);
    camera.position.set(
      target.x + clampedRadius * sinPhi * Math.sin(theta),
      target.y + clampedRadius * Math.cos(clampedPhi),
      target.z + clampedRadius * sinPhi * Math.cos(theta),
    );
    camera.lookAt(target);
  };
  syncCamera();

  const animateCameraTo = (
    nextTarget: Vector3,
    nextRadius: number,
    nextTheta: number,
    nextPhi: number,
  ) => {
    cameraAnim = {
      startedAt: performance.now(),
      durationMs: 280,
      fromTarget: target.clone(),
      toTarget: nextTarget.clone(),
      fromRadius: radius,
      toRadius: nextRadius,
      fromTheta: theta,
      toTheta: nextTheta,
      fromPhi: phi,
      toPhi: nextPhi,
    };
    scheduleRender();
  };

  const fitBounds = (animate: boolean, presetTheta?: number, presetPhi?: number) => {
    if (!currentLayout) return;
    const b = currentLayout.overallBounds;
    const box = new Box3(
      new Vector3(b.min[0], b.min[1], b.min[2]),
      new Vector3(b.max[0], b.max[1], b.max[2]),
    );
    const center = new Vector3();
    const size = new Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(45, size.x, size.y, size.z);
    const fitRadius = maxDim * 1.95;
    const nextTheta = presetTheta ?? theta;
    const nextPhi = presetPhi ?? phi;
    if (animate) {
      animateCameraTo(center, fitRadius, nextTheta, nextPhi);
    } else {
      target.copy(center);
      radius = fitRadius;
      theta = nextTheta;
      phi = nextPhi;
      syncCamera();
    }
  };

  const rebuildOverlays = () => {
    disposeObjectTree(overlaysRoot);
    overlaysRoot.clear();
    if (!currentState || !currentLayout) return;

    const addBoxOverlay = (resolved: ResolvedHardwarePart, colorHex: number, expandMm: number) => {
      const handle = partHandles.get(resolved.part.id);
      if (!handle) return;
      const [w, h, d] = resolved.size;
      const geom = new BoxGeometry(w + expandMm, h + expandMm, d + expandMm);
      const edges = new EdgesGeometry(geom);
      geom.dispose();
      const line = new LineSegments(edges, new LineBasicMaterial({ color: colorHex }));
      line.position.copy(handle.root.position);
      line.rotation.copy(handle.root.rotation);
      overlaysRoot.add(line);
    };

    if (currentState.selectedPartId) {
      const sel = currentLayout.partsById.get(currentState.selectedPartId);
      if (sel) addBoxOverlay(sel, 0x38bdf8, 1.4);
    }

    for (const errId of currentState.errorPartIds) {
      const errPart = currentLayout.partsById.get(errId);
      if (errPart) addBoxOverlay(errPart, 0xef4444, 2.2);
    }
  };

  const rebuildGeometry = (design: HardwareDesign) => {
    disposeObjectTree(assemblyRoot);
    disposeObjectTree(wiresRoot);
    disposeObjectTree(pinsRoot);
    disposeObjectTree(pulsesRoot);
    assemblyRoot.clear();
    wiresRoot.clear();
    pinsRoot.clear();
    pulsesRoot.clear();
    partHandles = new Map();
    wireMeshes = new Map();
    wirePulses = [];

    const layout = resolveHardwareLayout(design);
    currentLayout = layout;
    const overallCenter = new Vector3(
      (layout.overallBounds.min[0] + layout.overallBounds.max[0]) / 2,
      (layout.overallBounds.min[1] + layout.overallBounds.max[1]) / 2,
      (layout.overallBounds.min[2] + layout.overallBounds.max[2]) / 2,
    );

    for (const resolved of layout.parts) {
      if (resolved.part.hidden) continue;
      const explodeOffset = computeExplodeOffset(resolved, overallCenter);
      const handle = buildPartMesh(resolved, explodeOffset);
      assemblyRoot.add(handle.root);
      partHandles.set(resolved.part.id, handle);

      // Pin markers (toggled via showPins)
      const entry = getCatalogEntry(resolved.part.type);
      const scaleX = entry.defaultSize[0] > 0 ? resolved.size[0] / entry.defaultSize[0] : 1;
      const scaleY = entry.defaultSize[1] > 0 ? resolved.size[1] / entry.defaultSize[1] : 1;
      const scaleZ = entry.defaultSize[2] > 0 ? resolved.size[2] / entry.defaultSize[2] : 1;
      for (const pinSpec of entry.pins) {
        if (pinSpec.role === "mechanical") continue;
        const marker = new Mesh(
          new SphereGeometry(0.85, 8, 8),
          new MeshStandardMaterial({
            color:
              pinSpec.role === "power" ? 0xef4444 : pinSpec.role === "ground" ? 0x52525b : 0x38bdf8,
            emissive: pinSpec.role === "power" ? 0xef4444 : 0x0ea5e9,
            emissiveIntensity: 0.35,
          }),
        );
        marker.position.set(
          resolved.center[0] + pinSpec.offset[0] * scaleX,
          resolved.center[1] + pinSpec.offset[1] * scaleY + 0.8,
          resolved.center[2] + pinSpec.offset[2] * scaleZ,
        );
        pinsRoot.add(marker);
      }
    }

    // 3D Routed Wires & PCB Traces
    layout.routes.forEach((route: ResolvedConnectionRoute, index: number) => {
      if (route.points.length < 2) return;
      const vecs = route.points.map((p) => new Vector3(p[0], p[1], p[2]));
      const curve = new CatmullRomCurve3(vecs, false, "catmullrom", 0.14);
      const tubeRadius =
        route.connection.kind === "trace"
          ? 0.32
          : route.connection.kind === "shaft"
            ? 1.1
            : route.signal === "power" || route.signal === "ground"
              ? 0.62
              : 0.48;
      const baseColor = new Color(route.color).getHex();
      const mat = new MeshStandardMaterial({
        color: baseColor,
        roughness: route.connection.kind === "trace" ? 0.3 : 0.48,
        metalness: route.connection.kind === "trace" ? 0.65 : 0.1,
      });
      const mesh = new Mesh(
        new TubeGeometry(curve, Math.max(12, vecs.length * 8), tubeRadius, 8, false),
        mat,
      );
      mesh.castShadow = route.connection.kind !== "trace";
      tagInteractive(mesh, { connectionId: route.connection.id });
      wiresRoot.add(mesh);
      wireMeshes.set(route.connection.id, { mesh, mat, baseColor });

      // Metallic solder joints at each endpoint
      const solderMat = new MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.92,
        roughness: 0.2,
      });
      const startBead = new Mesh(new SphereGeometry(tubeRadius * 1.35, 8, 8), solderMat);
      startBead.position.copy(vecs[0]!);
      const endBead = new Mesh(new SphereGeometry(tubeRadius * 1.35, 8, 8), solderMat);
      endBead.position.copy(vecs[vecs.length - 1]!);
      wiresRoot.add(startBead, endBead);

      if (route.signal !== "mechanical") {
        const pulseMesh = new Mesh(
          new SphereGeometry(tubeRadius * 1.75, 10, 10),
          new MeshStandardMaterial({
            color: 0xffffff,
            emissive: baseColor === 0x18181b ? 0x94a3b8 : baseColor,
            emissiveIntensity: 1.8,
          }),
        );
        pulseMesh.visible = false;
        pulsesRoot.add(pulseMesh);
        wirePulses.push({
          mesh: pulseMesh,
          curve,
          connectionId: route.connection.id,
          net: route.connection.net?.toUpperCase(),
          phase: (index * 0.21) % 1,
        });
      }
    });

    if (!hasFittedInitial) {
      hasFittedInitial = true;
      fitBounds(false, Math.PI * 0.25, Math.PI * 0.31);
    }
  };

  const applyVisualState = (state: HardwareViewerState) => {
    const explode = Math.max(0, Math.min(1, state.explode));
    const isWireframe = state.displayMode === "wireframe";
    const isXray = state.displayMode === "xray";

    if (gridHelper) gridHelper.visible = state.showGrid;
    pinsRoot.visible = state.showPins;
    wiresRoot.visible = explode < 0.72;

    for (const [partId, handle] of partHandles.entries()) {
      handle.root.position.set(
        handle.basePos.x + handle.explodeOffset.x * explode,
        handle.basePos.y + handle.explodeOffset.y * explode,
        handle.basePos.z + handle.explodeOffset.z * explode,
      );
      if (handle.lidGroup) {
        handle.lidGroup.position.y = explode * 36;
      }
      for (const mat of handle.solidMats) {
        mat.wireframe = isWireframe;
      }
      if (handle.enclosureMats) {
        const [shellMat, lidMat] = handle.enclosureMats;
        if (shellMat) {
          shellMat.opacity = isXray ? 0.14 : 0.92;
          shellMat.depthWrite = !isXray;
        }
        if (lidMat) {
          lidMat.opacity = isXray ? 0.08 : 0.28;
        }
      }

      // Live Simulation Visuals
      const partSim = state.simulation?.parts[partId];
      if (handle.ledBulbMat) {
        const glow = state.simulationRunning && partSim ? partSim.ledGlow : 0;
        handle.ledBulbMat.emissiveIntensity = glow > 0 ? 0.4 + glow * 2.2 : 0.12;
        if (handle.ledGlowMesh) {
          const gMat = handle.ledGlowMesh.material as MeshStandardMaterial;
          gMat.opacity = glow > 0 ? 0.22 * glow : 0;
        }
      }
      if (handle.buttonCapMesh) {
        const pressed = Boolean(partSim?.active);
        handle.buttonCapMesh.position.y = pressed ? 0.4 : 1.4;
      }
      if (handle.knobGroup) {
        const val = state.simulation?.inputs[partId] ?? 50;
        handle.knobGroup.rotation.y = ((val - 50) / 50) * Math.PI * 0.75;
      }
      if (handle.servoHornGroup && partSim) {
        handle.servoHornGroup.rotation.y = (partSim.servoAngleDeg - 90) * DEG_TO_RAD;
      }
      if (handle.displayCtx && handle.displayCanvas && handle.displayTexture) {
        const powered = Boolean(state.simulationRunning && partSim?.active);
        const partMeta = currentLayout?.partsById.get(partId);
        paintDisplayScreen(
          handle.displayCtx,
          handle.displayCanvas,
          partSim?.displayLines ?? [partMeta?.part.label ?? "OLED"],
          powered,
          partMeta?.part.type === "tft_display",
        );
        handle.displayTexture.needsUpdate = true;
      }
    }

    // Highlight selected wire
    for (const [connId, wire] of wireMeshes.entries()) {
      const selected = state.selectedConnectionId === connId;
      wire.mat.emissive.setHex(selected ? 0x38bdf8 : 0x000000);
      wire.mat.emissiveIntensity = selected ? 0.9 : 0;
    }

    rebuildOverlays();
  };

  const needsContinuousTick = (): boolean => {
    if (cameraAnim !== null) return true;
    if (!currentState?.simulationRunning || !currentState.simulation?.powerOn) return false;
    return true;
  };

  const renderFrame = (nowMs: number) => {
    rafId = null;
    if (disposed) return;

    const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (cameraAnim) {
      const t = Math.min(1, (nowMs - cameraAnim.startedAt) / cameraAnim.durationMs);
      const ease = 1 - Math.pow(1 - t, 3);
      target.lerpVectors(cameraAnim.fromTarget, cameraAnim.toTarget, ease);
      radius = cameraAnim.fromRadius + (cameraAnim.toRadius - cameraAnim.fromRadius) * ease;
      theta = cameraAnim.fromTheta + (cameraAnim.toTheta - cameraAnim.fromTheta) * ease;
      phi = cameraAnim.fromPhi + (cameraAnim.toPhi - cameraAnim.fromPhi) * ease;
      syncCamera();
      if (t >= 1) cameraAnim = null;
    }

    if (currentState?.simulationRunning && currentState.simulation?.powerOn) {
      simClockSec += dtSec;
      for (const [partId, handle] of partHandles.entries()) {
        const partSim = currentState.simulation.parts[partId];
        if (handle.spinnerGroup && partSim && partSim.rpm > 0) {
          const partType = currentLayout?.partsById.get(partId)?.part.type;
          const speed = Math.min(28, (partSim.rpm / 60) * Math.PI * 2 * 0.25);
          if (partType === "fan_40mm" || partType === "gear") {
            handle.spinnerGroup.rotation.y += speed * dtSec;
          } else {
            handle.spinnerGroup.rotation.z += speed * dtSec;
          }
        }
      }
      const activeNets = currentState.simulation.activeNets;
      const showPulses = currentState.explode < 0.72;
      for (const pulse of wirePulses) {
        const active =
          showPulses &&
          (activeNets.has(pulse.connectionId) ||
            (pulse.net !== undefined && activeNets.has(pulse.net)));
        pulse.mesh.visible = active;
        if (active) {
          const u = (simClockSec * 0.45 + pulse.phase) % 1;
          pulse.curve.getPointAt(u, pulse.mesh.position);
        }
      }
    } else {
      for (const pulse of wirePulses) pulse.mesh.visible = false;
    }

    renderer.render(scene, camera);

    if (needsContinuousTick()) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  const scheduleRender = () => {
    if (disposed || rafId !== null) return;
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(renderFrame);
  };

  // ── Pointer & Wheel CAD Controls ───────────────────────────────────────────
  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  let dragMode: "orbit" | "pan" | null = null;
  let dragPointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let prevX = 0;
  let prevY = 0;
  let movedDistance = 0;
  let lastHoverId: string | null = null;

  const pickAt = (
    clientX: number,
    clientY: number,
  ): { partId: string | null; connectionId: string | null } => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { partId: null, connectionId: null };
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects([assemblyRoot, wiresRoot], true);
    for (const hit of hits) {
      const partId =
        typeof hit.object.userData.partId === "string" ? hit.object.userData.partId : null;
      const connectionId =
        typeof hit.object.userData.connectionId === "string"
          ? hit.object.userData.connectionId
          : null;
      if (partId || connectionId) return { partId, connectionId };
    }
    return { partId: null, connectionId: null };
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    cameraAnim = null;
    dragPointerId = event.pointerId;
    dragMode = event.button === 2 || event.button === 1 || event.shiftKey ? "pan" : "orbit";
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    prevX = event.clientX;
    prevY = event.clientY;
    movedDistance = 0;
    canvas.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (dragMode !== null && event.pointerId === dragPointerId) {
      const dx = event.clientX - prevX;
      const dy = event.clientY - prevY;
      prevX = event.clientX;
      prevY = event.clientY;
      movedDistance += Math.hypot(dx, dy);

      if (dragMode === "orbit") {
        theta -= dx * 0.0075;
        phi = Math.max(0.1, Math.min(Math.PI - 0.1, phi - dy * 0.0075));
      } else {
        const panScale = radius * 0.0014;
        const forward = new Vector3().subVectors(target, camera.position).normalize();
        const right = new Vector3().crossVectors(forward, camera.up).normalize();
        const up = new Vector3().crossVectors(right, forward).normalize();
        target.addScaledVector(right, -dx * panScale);
        target.addScaledVector(up, dy * panScale);
      }
      syncCamera();
      scheduleRender();
      return;
    }

    if (options.onHoverPart) {
      const { partId } = pickAt(event.clientX, event.clientY);
      if (partId !== lastHoverId) {
        lastHoverId = partId;
        canvas.style.cursor = partId ? "pointer" : "grab";
        options.onHoverPart(partId);
      }
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerId !== dragPointerId) return;
    const wasClick = movedDistance < 5 && event.button === 0;
    dragMode = null;
    dragPointerId = null;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    if (wasClick) {
      const { partId, connectionId } = pickAt(dragStartX, dragStartY);
      if (partId) {
        const partType = currentLayout?.partsById.get(partId)?.part.type;
        if (currentState?.simulationRunning && partType === "button") {
          options.onInteractivePartClick?.(partId);
        }
        options.onSelectPart?.(partId);
      } else if (connectionId) {
        options.onSelectConnection?.(connectionId);
      } else {
        options.onSelectPart?.(null);
      }
    }
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    cameraAnim = null;
    const factor = event.deltaY > 0 ? 1.1 : 0.91;
    radius = Math.max(24, Math.min(900, radius * factor));
    syncCamera();
    scheduleRender();
  };

  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", onContextMenu);

  return {
    update: (state) => {
      currentState = state;
      const designKey = JSON.stringify(state.design);
      if (designKey !== lastDesignKey) {
        lastDesignKey = designKey;
        rebuildGeometry(state.design);
      }
      applyVisualState(state);
      scheduleRender();
    },
    setTheme: (theme) => {
      if (theme === currentTheme) return;
      applyThemeColors(theme);
      scheduleRender();
    },
    setCameraPreset: (preset) => {
      switch (preset) {
        case "iso":
          fitBounds(true, Math.PI * 0.25, Math.PI * 0.31);
          break;
        case "top":
          fitBounds(true, 0.001, 0.09);
          break;
        case "bottom":
          fitBounds(true, 0.001, Math.PI - 0.09);
          break;
        case "front":
          fitBounds(true, 0, Math.PI * 0.48);
          break;
        case "side":
          fitBounds(true, Math.PI * 0.5, Math.PI * 0.48);
          break;
        case "fit":
          fitBounds(true);
          break;
      }
    },
    focusPart: (partId) => {
      const handle = partHandles.get(partId);
      const resolved = currentLayout?.partsById.get(partId);
      if (!handle || !resolved) return;
      const maxDim = Math.max(24, resolved.size[0], resolved.size[1], resolved.size[2]);
      animateCameraTo(handle.root.position.clone(), maxDim * 2.8, theta, phi);
    },
    resize: (width, height, pixelRatio) => {
      if (width <= 0 || height <= 0) return;
      renderer.setPixelRatio(Math.min(2, pixelRatio));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      scheduleRender();
    },
    captureDataUrl: () => {
      if (disposed) return null;
      renderer.render(scene, camera);
      try {
        return canvas.toDataURL("image/png");
      } catch {
        return null;
      }
    },
    dispose: () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      disposeObjectTree(assemblyRoot);
      disposeObjectTree(wiresRoot);
      disposeObjectTree(pinsRoot);
      disposeObjectTree(overlaysRoot);
      disposeObjectTree(pulsesRoot);
      if (gridHelper) {
        gridHelper.geometry.dispose();
        const mats = Array.isArray(gridHelper.material)
          ? gridHelper.material
          : [gridHelper.material];
        for (const m of mats) m.dispose();
      }
      renderer.dispose();
    },
  };
}
