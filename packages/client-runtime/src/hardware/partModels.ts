import type { HardwareMaterial } from "@t3tools/contracts";
import { getCatalogEntry, type ResolvedHardwarePart } from "@t3tools/shared/hardware";
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from "three";

import {
  createIcPackageTexture,
  createLipoLabelTexture,
  createPcbTexture,
  createRoundedBoxGeometry,
  drawHighResTelemetryDisplay,
  type PbrTextureLibrary,
} from "./studioTextures.ts";

export interface DynamicPartHandles {
  readonly root: Group;
  readonly basePos: Vector3;
  readonly explodeOffset: Vector3;
  readonly lidGroup?: Group;
  readonly spinnerGroup?: Group;
  readonly servoHornGroup?: Group;
  readonly buttonCapMesh?: Mesh;
  readonly knobGroup?: Group;
  readonly ledBulbMat?: MeshPhysicalMaterial;
  readonly ledGlowMesh?: Mesh;
  readonly displayCtx?: CanvasRenderingContext2D;
  readonly displayTexture?: CanvasTexture;
  readonly displayCanvas?: HTMLCanvasElement;
  readonly enclosureMats?: MeshPhysicalMaterial[];
  readonly solidMats: MeshStandardMaterial[];
}

const DEG_TO_RAD = Math.PI / 180;

function physicalMaterialFor(
  material: HardwareMaterial,
  colorHex: string,
  textures: PbrTextureLibrary,
): MeshPhysicalMaterial {
  const color = new Color(colorHex);
  switch (material) {
    case "aluminum":
      return new MeshPhysicalMaterial({
        color,
        roughness: 0.3,
        metalness: 0.9,
        roughnessMap: textures.brushedMetalRoughness,
        bumpMap: textures.brushedMetalBump,
        bumpScale: 0.08,
        clearcoat: 0.15,
        clearcoatRoughness: 0.35,
      });
    case "steel":
      return new MeshPhysicalMaterial({
        color,
        roughness: 0.24,
        metalness: 0.94,
        roughnessMap: textures.brushedMetalRoughness,
        bumpMap: textures.brushedMetalBump,
        bumpScale: 0.06,
      });
    case "brass":
      return new MeshPhysicalMaterial({
        color: 0xd9a845,
        roughness: 0.22,
        metalness: 0.95,
        roughnessMap: textures.brushedMetalRoughness,
        bumpMap: textures.brushedMetalBump,
        bumpScale: 0.04,
      });
    case "copper":
      return new MeshPhysicalMaterial({
        color: 0xd07c4a,
        roughness: 0.24,
        metalness: 0.95,
        roughnessMap: textures.brushedMetalRoughness,
        bumpMap: textures.brushedMetalBump,
        bumpScale: 0.05,
      });
    case "fr4":
      return new MeshPhysicalMaterial({
        color,
        roughness: 0.34,
        metalness: 0.06,
        clearcoat: 0.85,
        clearcoatRoughness: 0.16,
      });
    case "acrylic":
    case "glass":
      return new MeshPhysicalMaterial({
        color,
        roughness: 0.07,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        ior: 1.49,
        reflectivity: 0.9,
        transparent: true,
        opacity: 0.3,
      });
    case "rubber":
      return new MeshPhysicalMaterial({
        color,
        roughness: 0.88,
        metalness: 0.02,
        bumpMap: textures.rubberBump,
        bumpScale: 0.18,
      });
    default:
      return new MeshPhysicalMaterial({
        color,
        roughness: 0.56,
        metalness: 0.06,
        bumpMap: textures.matteGrainBump,
        bumpScale: 0.12,
        clearcoat: 0.1,
        clearcoatRoughness: 0.55,
      });
  }
}

function makeGoldMat(textures: PbrTextureLibrary): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: 0xe6b94c,
    metalness: 0.96,
    roughness: 0.18,
    roughnessMap: textures.brushedMetalRoughness,
    clearcoat: 0.2,
  });
}

function makeSteelMat(textures: PbrTextureLibrary, tint = 0xd6dde6): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: tint,
    metalness: 0.94,
    roughness: 0.24,
    roughnessMap: textures.brushedMetalRoughness,
    bumpMap: textures.brushedMetalBump,
    bumpScale: 0.06,
  });
}

function makeEpoxyMat(textures: PbrTextureLibrary, color = 0x181b21): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color,
    roughness: 0.52,
    metalness: 0.08,
    bumpMap: textures.matteGrainBump,
    bumpScale: 0.1,
  });
}

function addMesh(
  parent: Group,
  geometry: BufferGeometry,
  material: MeshStandardMaterial,
  pos: readonly [number, number, number],
  solidMats: MeshStandardMaterial[],
  partId: string,
  options?: {
    readonly rot?: readonly [number, number, number];
    readonly castShadow?: boolean;
    readonly receiveShadow?: boolean;
    readonly trackSolid?: boolean;
  },
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  if (options?.rot) {
    mesh.rotation.set(options.rot[0], options.rot[1], options.rot[2]);
  }
  mesh.castShadow = options?.castShadow ?? true;
  mesh.receiveShadow = options?.receiveShadow ?? true;
  mesh.userData.partId = partId;
  parent.add(mesh);
  if (options?.trackSolid !== false) {
    solidMats.push(material);
  }
  return mesh;
}

/** Adds gleaming gold ENIG corner mounting holes + dark thru-holes onto any rectangular PCB. */
function addPcbMountingHoles(
  parent: Group,
  w: number,
  h: number,
  d: number,
  inset: number,
  goldMat: MeshStandardMaterial,
  holeMat: MeshStandardMaterial,
  solidMats: MeshStandardMaterial[],
  partId: string,
): void {
  const padGeo = new CylinderGeometry(1.9, 1.9, h + 0.06, 20);
  const boreGeo = new CylinderGeometry(1.05, 1.05, h + 0.14, 16);
  const hx = Math.max(2, w / 2 - inset);
  const hz = Math.max(2, d / 2 - inset);
  for (const [x, z] of [
    [-hx, -hz],
    [hx, -hz],
    [-hx, hz],
    [hx, hz],
  ] as const) {
    addMesh(parent, padGeo, goldMat, [x, 0, z], solidMats, partId, { castShadow: false });
    addMesh(parent, boreGeo, holeMat, [x, 0, z], solidMats, partId, { castShadow: false });
  }
}

/** Scatters ultra-realistic 0603 SMD ceramic capacitors (tan body + silver end-caps) along board edges. */
function addSmdPassiveAccents(
  parent: Group,
  w: number,
  h: number,
  d: number,
  textures: PbrTextureLibrary,
  solidMats: MeshStandardMaterial[],
  partId: string,
): void {
  const capBodyMat = new MeshPhysicalMaterial({
    color: 0xa67c52,
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.4,
  });
  const resBodyMat = new MeshPhysicalMaterial({
    color: 0x1b1e24,
    roughness: 0.42,
    metalness: 0.1,
  });
  const endCapMat = makeSteelMat(textures, 0xe2e8f0);

  const count = Math.min(10, Math.max(4, Math.floor(w / 14)));
  const span = w * 0.68;
  const zEdge = d / 2 - Math.min(4.2, d * 0.12);
  for (let i = 0; i < count; i++) {
    const x = -span / 2 + (span * i) / Math.max(1, count - 1);
    const isCap = i % 2 === 0;
    const smdGroup = new Group();
    smdGroup.position.set(x, h / 2 + 0.35, i % 3 === 0 ? -zEdge : zEdge);
    addMesh(
      smdGroup,
      new BoxGeometry(1.1, 0.65, 0.8),
      isCap ? capBodyMat : resBodyMat,
      [0, 0, 0],
      solidMats,
      partId,
      { castShadow: false },
    );
    addMesh(
      smdGroup,
      new BoxGeometry(0.32, 0.7, 0.84),
      endCapMat,
      [-0.62, 0, 0],
      solidMats,
      partId,
      { castShadow: false },
    );
    addMesh(
      smdGroup,
      new BoxGeometry(0.32, 0.7, 0.84),
      endCapMat,
      [0.62, 0, 0],
      solidMats,
      partId,
      { castShadow: false },
    );
    parent.add(smdGroup);
  }
}

/** Realistic pill-shaped stamped stainless USB-C port with dark cavity and gold contact tongue. */
function addUsbCPortAssembly(
  parent: Group,
  w: number,
  h: number,
  d: number,
  pos: readonly [number, number, number],
  textures: PbrTextureLibrary,
  solidMats: MeshStandardMaterial[],
  partId: string,
): void {
  const port = new Group();
  port.position.set(pos[0], pos[1], pos[2]);
  const shellMat = makeSteelMat(textures, 0xd8dfe8);
  const darkCavityMat = new MeshStandardMaterial({ color: 0x090b0f, roughness: 0.9 });
  const tongueMat = makeGoldMat(textures);

  const body = createRoundedBoxGeometry(w, h, d, Math.min(h * 0.45, 1.3), Math.min(0.28, h * 0.12));
  addMesh(port, body, shellMat, [0, 0, 0], solidMats, partId);
  // Dark recessed mouth on front +Z face
  addMesh(
    port,
    new BoxGeometry(w * 0.78, h * 0.58, 0.35),
    darkCavityMat,
    [0, 0, d / 2 - 0.12],
    solidMats,
    partId,
    { castShadow: false },
  );
  // Central contact tongue with gleaming gold pins
  addMesh(
    port,
    new BoxGeometry(w * 0.64, h * 0.16, 0.5),
    tongueMat,
    [0, 0, d / 2 - 0.18],
    solidMats,
    partId,
    { castShadow: false },
  );
  parent.add(port);
}

/** Dual-row or single-row 2.54mm gold pin headers in matte-black PBT shrouds. */
function addPinHeaderStrip(
  parent: Group,
  length: number,
  pos: readonly [number, number, number],
  textures: PbrTextureLibrary,
  solidMats: MeshStandardMaterial[],
  partId: string,
  alongZ = false,
): void {
  const count = Math.max(3, Math.min(18, Math.floor(length / 2.54)));
  const shroudMat = makeEpoxyMat(textures, 0x16181e);
  const goldMat = makeGoldMat(textures);
  const strip = new Group();
  strip.position.set(pos[0], pos[1], pos[2]);
  if (alongZ) strip.rotation.y = Math.PI / 2;

  const actualLen = count * 2.54;
  addMesh(strip, new BoxGeometry(actualLen, 2.2, 2.3), shroudMat, [0, 1.1, 0], solidMats, partId);
  const pinGeo = new BoxGeometry(0.62, 4.0, 0.62);
  for (let i = 0; i < count; i++) {
    const px = -actualLen / 2 + 1.27 + i * 2.54;
    addMesh(strip, pinGeo, goldMat, [px, 2.0, 0], solidMats, partId, { castShadow: false });
  }
  parent.add(strip);
}

/** Adds miniature silver gull-wing or QFN metallic leads around all 4 sides of an IC chip. */
function addIcLeadFrame(
  parent: Group,
  w: number,
  h: number,
  d: number,
  yCenter: number,
  textures: PbrTextureLibrary,
  solidMats: MeshStandardMaterial[],
  partId: string,
): void {
  const leadMat = makeSteelMat(textures, 0xe4eaf2);
  const sidePinsX = Math.max(4, Math.min(14, Math.floor(w / 1.4)));
  const sidePinsZ = Math.max(4, Math.min(14, Math.floor(d / 1.4)));
  const leadGeoX = new BoxGeometry(0.42, Math.min(0.45, h * 0.45), 0.7);
  const leadGeoZ = new BoxGeometry(0.7, Math.min(0.45, h * 0.45), 0.42);
  const yLead = yCenter - h * 0.34;

  for (let i = 0; i < sidePinsX; i++) {
    const x = -w * 0.38 + (w * 0.76 * i) / Math.max(1, sidePinsX - 1);
    addMesh(parent, leadGeoX, leadMat, [x, yLead, d / 2 + 0.12], solidMats, partId, {
      castShadow: false,
    });
    addMesh(parent, leadGeoX, leadMat, [x, yLead, -d / 2 - 0.12], solidMats, partId, {
      castShadow: false,
    });
  }
  for (let i = 0; i < sidePinsZ; i++) {
    const z = -d * 0.38 + (d * 0.76 * i) / Math.max(1, sidePinsZ - 1);
    addMesh(parent, leadGeoZ, leadMat, [w / 2 + 0.12, yLead, z], solidMats, partId, {
      castShadow: false,
    });
    addMesh(parent, leadGeoZ, leadMat, [-w / 2 - 0.12, yLead, z], solidMats, partId, {
      castShadow: false,
    });
  }
}

export function buildPhotorealisticPartMesh(
  resolved: ResolvedHardwarePart,
  textures: PbrTextureLibrary,
  primaryBoardY = 10,
): DynamicPartHandles {
  const { part, center, size } = resolved;
  const catalog = getCatalogEntry(part.type);
  const [w, h, d] = size;
  const root = new Group();
  root.position.set(center[0], center[1], center[2]);
  root.rotation.set(
    resolved.rotDeg[0] * DEG_TO_RAD,
    resolved.rotDeg[1] * DEG_TO_RAD,
    resolved.rotDeg[2] * DEG_TO_RAD,
  );
  root.userData.partId = part.id;

  const solidMats: MeshStandardMaterial[] = [];
  const baseColorHex = part.color ?? catalog.defaultColor;
  const baseMaterial = part.material ?? catalog.defaultMaterial;
  const goldMat = makeGoldMat(textures);
  const steelMat = makeSteelMat(textures);
  const epoxyMat = makeEpoxyMat(textures);
  const darkHoleMat = new MeshStandardMaterial({ color: 0x07090d, roughness: 0.95 });

  let lidGroup: Group | undefined;
  let spinnerGroup: Group | undefined;
  let servoHornGroup: Group | undefined;
  let buttonCapMesh: Mesh | undefined;
  let knobGroup: Group | undefined;
  let ledBulbMat: MeshPhysicalMaterial | undefined;
  let ledGlowMesh: Mesh | undefined;
  let displayCtx: CanvasRenderingContext2D | undefined;
  let displayTexture: CanvasTexture | undefined;
  let displayCanvas: HTMLCanvasElement | undefined;
  let enclosureMats: MeshPhysicalMaterial[] | undefined;

  const addPcbSlab = (
    pcbW: number,
    pcbH: number,
    pcbD: number,
    hex: string,
    label: string,
    yPos = 0,
    cornerR = 1.6,
  ) => {
    const { map, bump } = createPcbTexture({
      baseHex: hex,
      label,
      widthMm: pcbW,
      depthMm: pcbD,
      seed: part.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 17),
    });
    // Authentic tan fiberglass FR4 core visible along the board edge
    const coreMat = new MeshStandardMaterial({
      color: 0xa4946c,
      roughness: 0.72,
      metalness: 0.04,
      bumpMap: textures.matteGrainBump,
      bumpScale: 0.08,
    });
    addMesh(
      root,
      createRoundedBoxGeometry(pcbW, pcbH, pcbD, cornerR, Math.min(0.22, pcbH * 0.14)),
      coreMat,
      [0, yPos, 0],
      solidMats,
      part.id,
    );
    // Clearcoat solder-mask top face with copper traces & micro silkscreen
    const maskTopMat = new MeshPhysicalMaterial({
      map,
      bumpMap: bump,
      bumpScale: 0.08,
      roughness: 0.28,
      metalness: 0.08,
      clearcoat: 0.88,
      clearcoatRoughness: 0.14,
    });
    const topPlane = new PlaneGeometry(pcbW - 0.6, pcbD - 0.6);
    addMesh(root, topPlane, maskTopMat, [0, yPos + pcbH / 2 + 0.03, 0], solidMats, part.id, {
      rot: [-Math.PI / 2, 0, 0],
      castShadow: false,
    });
    // Bottom solder-mask coating
    const maskBottomMat = physicalMaterialFor("fr4", hex, textures);
    addMesh(
      root,
      new PlaneGeometry(pcbW - 0.6, pcbD - 0.6),
      maskBottomMat,
      [0, yPos - pcbH / 2 - 0.03, 0],
      solidMats,
      part.id,
      { rot: [Math.PI / 2, 0, 0], castShadow: false },
    );
  };

  switch (part.type) {
    case "pcb": {
      addPcbSlab(w, h, d, baseColorHex, part.label ?? part.id, 0, 2.0);
      addPcbMountingHoles(
        root,
        w,
        h,
        d,
        Math.min(4.2, w * 0.08),
        goldMat,
        darkHoleMat,
        solidMats,
        part.id,
      );
      addSmdPassiveAccents(root, w, h, d, textures, solidMats, part.id);
      break;
    }

    case "pcie_card": {
      addPcbSlab(w, h, d, baseColorHex, part.label ?? "PCIE-GEN4", 0, 1.5);
      addPcbMountingHoles(root, w, h, d, 4.5, goldMat, darkHoleMat, solidMats, part.id);
      addSmdPassiveAccents(root, w, h, d, textures, solidMats, part.id);

      // Notched PCIe beveled edge finger tab along front +Z edge
      const fingerTabMat = new MeshStandardMaterial({ color: 0x8f825e, roughness: 0.55 });
      const fingerSpan = w * 0.56;
      addMesh(
        root,
        createRoundedBoxGeometry(fingerSpan, h * 0.9, 6.2, 0.8, 0.2),
        fingerTabMat,
        [-w * 0.08, 0, d / 2 + 2.6],
        solidMats,
        part.id,
      );
      // Individual gleaming ENIG gold contact fingers on top & bottom
      const fingerCount = 28;
      const fingerGeo = new BoxGeometry(1.15, h + 0.12, 5.2);
      for (let i = 0; i < fingerCount; i++) {
        if (i === 7) continue; // PCIe key notch gap
        const fx = -w * 0.08 - fingerSpan / 2 + 2.4 + (i * (fingerSpan - 4.8)) / (fingerCount - 1);
        addMesh(root, fingerGeo, goldMat, [fx, 0, d / 2 + 2.5], solidMats, part.id, {
          castShadow: false,
        });
      }

      // Stamped brushed stainless-steel PCIe rear I/O L-bracket
      const bracketMat = makeSteelMat(textures, 0xcbd5e1);
      addMesh(
        root,
        createRoundedBoxGeometry(2.0, 20, d + 11, 0.8, 0.25),
        bracketMat,
        [-w / 2 - 1.2, 8.2, 0],
        solidMats,
        part.id,
      );
      // Top mounting flange tab with screw cutout
      addMesh(
        root,
        createRoundedBoxGeometry(10, 1.8, 12, 1.2, 0.25),
        bracketMat,
        [-w / 2 - 5.2, 17.4, -d / 2 + 2],
        solidMats,
        part.id,
      );
      // Ventilation dark louver slots along bracket face
      const slotMat = new MeshStandardMaterial({ color: 0x090b10, roughness: 0.9 });
      for (let i = 0; i < 6; i++) {
        const sz = -d * 0.34 + i * (d * 0.13);
        addMesh(
          root,
          new BoxGeometry(2.2, 7.2, 3.6),
          slotMat,
          [-w / 2 - 1.2, 9.5, sz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }

      // VRM solid-polymer aluminum capacitors & R22 shielded inductors near rear VRM zone
      const chokeMat = makeEpoxyMat(textures, 0x262a33);
      const capCanMat = makeSteelMat(textures, 0xe2e8f0);
      const capStripeMat = new MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 });
      for (let i = 0; i < 3; i++) {
        const cz = -d * 0.25 + i * 11;
        addMesh(
          root,
          createRoundedBoxGeometry(6.5, 4.2, 6.5, 0.8, 0.3),
          chokeMat,
          [-w * 0.32, h / 2 + 2.1, cz],
          solidMats,
          part.id,
        );
        addMesh(
          root,
          new CylinderGeometry(2.7, 2.7, 5.4, 20),
          capCanMat,
          [-w * 0.22, h / 2 + 2.7, cz],
          solidMats,
          part.id,
        );
        addMesh(
          root,
          new CylinderGeometry(2.55, 2.55, 0.25, 20),
          capStripeMat,
          [-w * 0.22, h / 2 + 5.42, cz],
          solidMats,
          part.id,
          { castShadow: false },
        );
      }
      break;
    }

    case "esp32_s3": {
      const pcbH = Math.min(1.6, h * 0.24);
      const pcbY = -h / 2 + pcbH / 2 + 1.1;
      addPcbSlab(w, pcbH, d, baseColorHex, "ESP32-S3", pcbY, 1.3);

      // Stamped brushed-nickel EMI RF shield can with laser-etched markings
      const rfW = w * 0.38;
      const rfH = Math.max(2.6, h * 0.42);
      const rfD = d * 0.64;
      const rfMat = makeSteelMat(textures, 0xd4dbe4);
      addMesh(
        root,
        createRoundedBoxGeometry(rfW, rfH, rfD, 1.0, 0.35),
        rfMat,
        [w * 0.08, pcbY + pcbH / 2 + rfH / 2, 0],
        solidMats,
        part.id,
      );
      const shieldTex = createIcPackageTexture("ESP32-S3", "WROOM-1  WiFi/BLE");
      addMesh(
        root,
        new PlaneGeometry(rfW * 0.78, rfD * 0.72),
        new MeshStandardMaterial({
          map: shieldTex,
          roughness: 0.4,
          metalness: 0.6,
          transparent: true,
          opacity: 0.8,
        }),
        [w * 0.08, pcbY + pcbH / 2 + rfH + 0.05, 0],
        solidMats,
        part.id,
        { rot: [-Math.PI / 2, 0, 0], castShadow: false },
      );

      // Gold PCB meander WiFi antenna trace on the overhanging nose
      const antBaseX = w * 0.36;
      for (let i = 0; i < 4; i++) {
        const az = -d * 0.24 + i * (d * 0.16);
        addMesh(
          root,
          new BoxGeometry(w * 0.14, 0.12, 0.9),
          goldMat,
          [antBaseX, pcbY + pcbH / 2 + 0.08, az],
          solidMats,
          part.id,
          { castShadow: false },
        );
      }
      addMesh(
        root,
        new BoxGeometry(0.9, 0.12, d * 0.54),
        goldMat,
        [antBaseX + w * 0.06, pcbY + pcbH / 2 + 0.08, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );

      // Pill-shaped stainless USB-C port on opposite edge
      addUsbCPortAssembly(
        root,
        7.4,
        3.2,
        8.8,
        [-w / 2 + 3.2, pcbY + pcbH / 2 + 1.6, 0],
        textures,
        solidMats,
        part.id,
      );

      // Miniature BOOT & RST micro tactile switches + silver crystal
      for (const bz of [-d * 0.26, d * 0.26]) {
        addMesh(
          root,
          new BoxGeometry(3.2, 1.3, 2.2),
          steelMat,
          [-w * 0.26, pcbY + pcbH / 2 + 0.65, bz],
          solidMats,
          part.id,
          { castShadow: false },
        );
        addMesh(
          root,
          new CylinderGeometry(0.7, 0.7, 0.6, 12),
          epoxyMat,
          [-w * 0.26, pcbY + pcbH / 2 + 1.45, bz],
          solidMats,
          part.id,
          { castShadow: false },
        );
      }

      // Dual-side 2.54mm gold pin headers
      addPinHeaderStrip(
        root,
        w * 0.8,
        [-w * 0.04, -h / 2, d / 2 - 1.6],
        textures,
        solidMats,
        part.id,
      );
      addPinHeaderStrip(
        root,
        w * 0.8,
        [-w * 0.04, -h / 2, -d / 2 + 1.6],
        textures,
        solidMats,
        part.id,
      );
      break;
    }

    case "rp2040_pico": {
      const pcbH = Math.min(1.6, h * 0.34);
      addPcbSlab(w, pcbH, d, baseColorHex, "RP2040 PICO", -h / 2 + pcbH / 2, 0.9);
      // Castellated gold edge half-pads along both long edges
      const castGeo = new CylinderGeometry(0.65, 0.65, pcbH + 0.12, 10);
      const count = 16;
      for (let i = 0; i < count; i++) {
        const px = -w * 0.42 + (w * 0.84 * i) / (count - 1);
        addMesh(root, castGeo, goldMat, [px, -h / 2 + pcbH / 2, d / 2 - 0.35], solidMats, part.id, {
          castShadow: false,
        });
        addMesh(
          root,
          castGeo,
          goldMat,
          [px, -h / 2 + pcbH / 2, -d / 2 + 0.35],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }
      // Diagonally rotated laser-etched RP2040 QFN chip
      const chipY = -h / 2 + pcbH + 0.65;
      const chipMat = new MeshPhysicalMaterial({
        map: createIcPackageTexture("RP2040", "B2  2440"),
        roughness: 0.45,
        metalness: 0.1,
      });
      const chip = addMesh(
        root,
        createRoundedBoxGeometry(7.2, 1.2, 7.2, 0.5, 0.2),
        chipMat,
        [0, chipY, 0],
        solidMats,
        part.id,
        { rot: [0, Math.PI / 4, 0] },
      );
      chip.castShadow = true;
      // White BOOTSEL tactile switch + USB port
      addMesh(
        root,
        createRoundedBoxGeometry(4.2, 1.6, 3.2, 0.5, 0.2),
        new MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.35, clearcoat: 0.3 }),
        [-w * 0.22, -h / 2 + pcbH + 0.8, 0],
        solidMats,
        part.id,
      );
      addUsbCPortAssembly(
        root,
        6.2,
        2.8,
        7.8,
        [-w / 2 + 2.6, -h / 2 + pcbH + 1.4, 0],
        textures,
        solidMats,
        part.id,
      );
      break;
    }

    case "arduino_nano":
    case "rpi_zero": {
      const pcbH = 1.6;
      const pcbY = -h / 2 + pcbH / 2;
      addPcbSlab(w, pcbH, d, baseColorHex, part.label ?? part.type.toUpperCase(), pcbY, 2.0);
      addPcbMountingHoles(root, w, pcbH, d, 3.0, goldMat, darkHoleMat, solidMats, part.id);

      if (part.type === "rpi_zero") {
        // Brushed aluminum BCM SoC IHS heatspreader + WiFi shield + microSD slot + 40-pin GPIO
        addMesh(
          root,
          createRoundedBoxGeometry(12.5, 1.8, 12.5, 0.8, 0.3),
          makeSteelMat(textures, 0xdde3eb),
          [-w * 0.06, pcbY + pcbH / 2 + 0.9, 0],
          solidMats,
          part.id,
        );
        addMesh(
          root,
          createRoundedBoxGeometry(9.5, 1.5, 7.5, 0.6, 0.2),
          steelMat,
          [-w * 0.28, pcbY + pcbH / 2 + 0.75, d * 0.12],
          solidMats,
          part.id,
        );
        addUsbCPortAssembly(
          root,
          6.2,
          2.6,
          7.2,
          [w * 0.12, pcbY + pcbH / 2 + 1.3, d / 2 - 2.6],
          textures,
          solidMats,
          part.id,
        );
        addUsbCPortAssembly(
          root,
          6.2,
          2.6,
          7.2,
          [w * 0.3, pcbY + pcbH / 2 + 1.3, d / 2 - 2.6],
          textures,
          solidMats,
          part.id,
        );
        addPinHeaderStrip(
          root,
          w * 0.78,
          [0, pcbY + pcbH / 2, -d / 2 + 2.8],
          textures,
          solidMats,
          part.id,
        );
      } else {
        // Arduino Nano compact board with rotated ATmega328P QFP, USB-C, tactile reset & dual pin headers
        const qfpMat = new MeshPhysicalMaterial({
          map: createIcPackageTexture("ATMEGA328P", "AU  2442"),
          roughness: 0.46,
          metalness: 0.1,
        });
        addMesh(
          root,
          createRoundedBoxGeometry(7.2, 1.3, 7.2, 0.4, 0.18),
          qfpMat,
          [0, pcbY + pcbH / 2 + 0.65, 0],
          solidMats,
          part.id,
          { rot: [0, Math.PI / 4, 0] },
        );
        addUsbCPortAssembly(
          root,
          6.4,
          2.8,
          7.6,
          [-w / 2 + 2.8, pcbY + pcbH / 2 + 1.4, 0],
          textures,
          solidMats,
          part.id,
        );
        addPinHeaderStrip(
          root,
          w * 0.76,
          [w * 0.04, pcbY + pcbH / 2, -d / 2 + 1.6],
          textures,
          solidMats,
          part.id,
        );
        addPinHeaderStrip(
          root,
          w * 0.76,
          [w * 0.04, pcbY + pcbH / 2, d / 2 - 1.6],
          textures,
          solidMats,
          part.id,
        );
      }
      break;
    }

    case "ic_chip": {
      const icTex = createIcPackageTexture(part.label ?? "ASIC", "NPU-X8  4NM");
      const pkgMat = new MeshPhysicalMaterial({
        map: icTex,
        bumpMap: textures.matteGrainBump,
        bumpScale: 0.09,
        roughness: 0.44,
        metalness: 0.1,
        clearcoat: 0.14,
      });
      // Green/black BGA interposer substrate beneath the silicon package
      addMesh(
        root,
        createRoundedBoxGeometry(w, h * 0.38, d, 0.9, 0.18),
        physicalMaterialFor("fr4", "#0f3d28", textures),
        [0, -h * 0.31, 0],
        solidMats,
        part.id,
      );
      // Matte-black laser-etched silicon epoxy molding
      addMesh(
        root,
        createRoundedBoxGeometry(w * 0.92, h * 0.68, d * 0.92, 0.7, 0.28),
        pkgMat,
        [0, h * 0.16, 0],
        solidMats,
        part.id,
      );
      addIcLeadFrame(root, w * 0.92, h * 0.68, d * 0.92, h * 0.16, textures, solidMats, part.id);
      break;
    }

    case "oled_096":
    case "tft_display": {
      const pcbH = Math.min(1.6, h * 0.36);
      const pcbY = -h / 2 + pcbH / 2;
      addPcbSlab(
        w,
        pcbH,
        d,
        baseColorHex,
        part.type === "tft_display" ? "TFT-IPS" : "OLED-128x64",
        pcbY,
        1.4,
      );
      addPcbMountingHoles(root, w, pcbH, d, 2.3, goldMat, darkHoleMat, solidMats, part.id);

      // Amber polyimide FPC flex ribbon cable folded beneath the glass module
      const fpcMat = new MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.34,
        metalness: 0.2,
        clearcoat: 0.7,
      });
      addMesh(
        root,
        new BoxGeometry(w * 0.42, 0.4, 3.2),
        fpcMat,
        [0, pcbY + pcbH / 2 + 0.3, d * 0.42],
        solidMats,
        part.id,
        { castShadow: false },
      );

      // Glossy beveled optical black glass display module
      const glassH = Math.max(1.8, h * 0.54);
      const bezelMat = new MeshPhysicalMaterial({
        color: 0x090c12,
        roughness: 0.06,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        ior: 1.52,
      });
      addMesh(
        root,
        createRoundedBoxGeometry(w * 0.9, glassH, d * 0.76, 1.0, 0.25),
        bezelMat,
        [0, pcbY + pcbH / 2 + glassH / 2, 0.6],
        solidMats,
        part.id,
      );

      // High-DPI live retina canvas display surface
      displayCanvas = document.createElement("canvas");
      displayCanvas.width = 512;
      displayCanvas.height = 256;
      const ctx = displayCanvas.getContext("2d");
      if (ctx) {
        displayCtx = ctx;
        drawHighResTelemetryDisplay(
          ctx,
          part.type === "tft_display",
          true,
          part.label ?? "TELEMETRY",
          ["T: 24.5 C   H: 48%", "RAIL 3.3V  OK", "NETS: VERIFIED"],
        );
      }
      displayTexture = new CanvasTexture(displayCanvas);
      displayTexture.colorSpace = SRGBColorSpace;
      displayTexture.anisotropy = 4;
      const screenMat = new MeshStandardMaterial({
        map: displayTexture,
        emissive: 0x1e3a5f,
        emissiveMap: displayTexture,
        emissiveIntensity: 0.95,
        roughness: 0.14,
        metalness: 0.05,
      });
      addMesh(
        root,
        new PlaneGeometry(w * 0.81, d * 0.64),
        screenMat,
        [0, pcbY + pcbH / 2 + glassH + 0.04, 0.6],
        solidMats,
        part.id,
        { rot: [-Math.PI / 2, 0, 0], castShadow: false },
      );

      // Top 4-pin gold header strip
      addPinHeaderStrip(
        root,
        Math.min(w * 0.45, 11),
        [0, pcbY + pcbH / 2, -d / 2 + 1.8],
        textures,
        solidMats,
        part.id,
      );
      break;
    }

    case "sensor_bme280":
    case "sensor_imu":
    case "sensor_tof": {
      const pcbH = Math.min(1.6, h * 0.45);
      const pcbY = -h / 2 + pcbH / 2;
      addPcbSlab(
        w,
        pcbH,
        d,
        baseColorHex,
        part.type.replace("sensor_", "").toUpperCase(),
        pcbY,
        1.1,
      );
      addPcbMountingHoles(root, w, pcbH, d, 2.0, goldMat, darkHoleMat, solidMats, part.id);

      if (part.type === "sensor_bme280") {
        // Iconic tiny stamped brushed-nickel Bosch BME280 LGA lid with central vent pinhole
        addMesh(
          root,
          createRoundedBoxGeometry(3.2, 1.1, 3.2, 0.35, 0.15),
          steelMat,
          [0, pcbY + pcbH / 2 + 0.55, 0],
          solidMats,
          part.id,
        );
        addMesh(
          root,
          new CylinderGeometry(0.32, 0.32, 0.15, 12),
          darkHoleMat,
          [0.45, pcbY + pcbH / 2 + 1.12, -0.45],
          solidMats,
          part.id,
          { castShadow: false },
        );
      } else {
        const sensorChipMat = new MeshPhysicalMaterial({
          map: createIcPackageTexture(part.type === "sensor_imu" ? "MPU6050" : "VL53L1X", "MEMS"),
          roughness: 0.45,
          metalness: 0.1,
        });
        addMesh(
          root,
          createRoundedBoxGeometry(4.6, 1.1, 4.6, 0.35, 0.16),
          sensorChipMat,
          [0, pcbY + pcbH / 2 + 0.55, 0],
          solidMats,
          part.id,
        );
      }
      addMesh(
        root,
        new BoxGeometry(2.6, 1.0, 1.6),
        epoxyMat,
        [w * 0.24, pcbY + pcbH / 2 + 0.5, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
        },
      );
      addPinHeaderStrip(
        root,
        Math.min(w * 0.72, 11),
        [0, pcbY + pcbH / 2, d / 2 - 1.6],
        textures,
        solidMats,
        part.id,
      );
      break;
    }

    case "camera_module": {
      const pcbH = 1.6;
      const pcbY = -h / 2 + pcbH / 2;
      addPcbSlab(w, pcbH, d, baseColorHex, "CAM-12MP", pcbY, 1.2);
      addPcbMountingHoles(root, w, pcbH, d, 2.2, goldMat, darkHoleMat, solidMats, part.id);
      const lensH = Math.max(4.5, h - pcbH);
      addMesh(
        root,
        createRoundedBoxGeometry(w * 0.48, lensH * 0.5, d * 0.48, 0.9, 0.2),
        epoxyMat,
        [0, pcbY + pcbH / 2 + lensH * 0.25, 0],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        new CylinderGeometry(Math.min(w, d) * 0.22, Math.min(w, d) * 0.24, lensH * 0.55, 28),
        makeEpoxyMat(textures, 0x111318),
        [0, pcbY + pcbH / 2 + lensH * 0.72, 0],
        solidMats,
        part.id,
      );
      // Multi-coated optical camera glass lens element
      addMesh(
        root,
        new SphereGeometry(Math.min(w, d) * 0.16, 24, 16),
        new MeshPhysicalMaterial({
          color: 0x1e3a8a,
          roughness: 0.04,
          metalness: 0.15,
          clearcoat: 1.0,
          ior: 1.56,
        }),
        [0, pcbY + pcbH / 2 + lensH * 0.96, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );
      break;
    }

    case "sensor_ultrasonic": {
      const pcbD = 1.8;
      const pcbZ = -d / 2 + pcbD / 2;
      // Vertical cobalt breakout PCB
      const pcbMat = physicalMaterialFor("fr4", baseColorHex, textures);
      addMesh(
        root,
        createRoundedBoxGeometry(w, h, pcbD, 1.2, 0.2),
        pcbMat,
        [0, 0, pcbZ],
        solidMats,
        part.id,
      );
      // Twin machined aluminum acoustic barrels + recessed fine stainless mesh grilles
      const barrelR = Math.min(h * 0.41, w * 0.19);
      const barrelLen = Math.max(8, d - pcbD);
      const barrelGeo = new CylinderGeometry(barrelR, barrelR, barrelLen, 32);
      const innerRimGeo = new TorusGeometry(barrelR * 0.88, 0.42, 12, 28);
      const meshMat = new MeshPhysicalMaterial({
        map: textures.meshGrilleMap,
        bumpMap: textures.meshGrilleBump,
        bumpScale: 0.25,
        metalness: 0.82,
        roughness: 0.32,
      });
      const meshCapGeo = new CylinderGeometry(barrelR * 0.86, barrelR * 0.86, 0.4, 24);
      for (const side of [-1, 1]) {
        const bx = side * (w * 0.27);
        addMesh(
          root,
          barrelGeo,
          steelMat,
          [bx, 0, pcbZ + pcbD / 2 + barrelLen / 2],
          solidMats,
          part.id,
          {
            rot: [Math.PI / 2, 0, 0],
          },
        );
        addMesh(
          root,
          innerRimGeo,
          steelMat,
          [bx, 0, pcbZ + pcbD / 2 + barrelLen],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
        addMesh(
          root,
          meshCapGeo,
          meshMat,
          [bx, 0, pcbZ + pcbD / 2 + barrelLen - 0.55],
          solidMats,
          part.id,
          {
            rot: [Math.PI / 2, 0, 0],
            castShadow: false,
          },
        );
      }
      // Silver HC-49 4.000MHz crystal oscillator between the barrels
      addMesh(
        root,
        createRoundedBoxGeometry(9.2, 3.6, 3.6, 1.5, 0.3),
        makeSteelMat(textures, 0xe2e8f0),
        [0, h * 0.34, pcbZ + 2.5],
        solidMats,
        part.id,
      );
      break;
    }

    case "fan_40mm": {
      const frameMat = makeEpoxyMat(textures, 0x1a1e26);
      const wallT = Math.max(2.6, w * 0.1);
      // Chamfered matte-PBT outer shroud walls with cylindrical air duct look
      addMesh(
        root,
        createRoundedBoxGeometry(w, h, wallT, 1.2, 0.35),
        frameMat,
        [0, 0, d / 2 - wallT / 2],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        createRoundedBoxGeometry(w, h, wallT, 1.2, 0.35),
        frameMat,
        [0, 0, -d / 2 + wallT / 2],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        createRoundedBoxGeometry(wallT, h, d - wallT * 1.4, 0.6, 0.3),
        frameMat,
        [w / 2 - wallT / 2, 0, 0],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        createRoundedBoxGeometry(wallT, h, d - wallT * 1.4, 0.6, 0.3),
        frameMat,
        [-w / 2 + wallT / 2, 0, 0],
        solidMats,
        part.id,
      );

      // Cylindrical inner shroud ring + 4 corner brass mounting inserts & rubber damper pads
      const ringR = Math.min(w, d) * 0.45;
      addMesh(
        root,
        new TorusGeometry(ringR, 1.2, 14, 36),
        frameMat,
        [0, h * 0.38, 0],
        solidMats,
        part.id,
        { rot: [Math.PI / 2, 0, 0] },
      );
      const cornerOff = w / 2 - 3.6;
      const damperMat = physicalMaterialFor("rubber", "#111318", textures);
      for (const [cx, cz] of [
        [-cornerOff, -cornerOff],
        [cornerOff, -cornerOff],
        [-cornerOff, cornerOff],
        [cornerOff, cornerOff],
      ] as const) {
        addMesh(
          root,
          new CylinderGeometry(2.4, 2.4, h + 0.3, 14),
          damperMat,
          [cx, 0, cz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
        addMesh(
          root,
          new CylinderGeometry(1.5, 1.5, h + 0.5, 14),
          goldMat,
          [cx, 0, cz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
        addMesh(
          root,
          new CylinderGeometry(1.0, 1.0, h + 0.65, 12),
          darkHoleMat,
          [cx, 0, cz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }

      // 4 angled rear stator struts + copper stator winding hint
      const copperMat = physicalMaterialFor("copper", "#c8713c", textures);
      addMesh(
        root,
        new CylinderGeometry(ringR * 0.32, ringR * 0.32, h * 0.42, 20),
        copperMat,
        [0, -h * 0.14, 0],
        solidMats,
        part.id,
      );
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        addMesh(
          root,
          new BoxGeometry(ringR * 0.9, 1.2, 1.6),
          frameMat,
          [Math.cos(a) * ringR * 0.45, -h * 0.36, Math.sin(a) * ringR * 0.45],
          solidMats,
          part.id,
          { rot: [0, -a, 0], castShadow: false },
        );
      }

      // Dynamic spinning 7-blade curved airfoil impeller
      spinnerGroup = new Group();
      const hubMat = makeEpoxyMat(textures, 0x202530);
      addMesh(
        spinnerGroup,
        new CylinderGeometry(ringR * 0.36, ringR * 0.38, h * 0.62, 28),
        hubMat,
        [0, 0.3, 0],
        solidMats,
        part.id,
      );
      // Brushed machined aluminum hub center cap
      addMesh(
        spinnerGroup,
        new CylinderGeometry(ringR * 0.24, ringR * 0.24, 0.5, 24),
        makeSteelMat(textures, 0xcbd5e1),
        [0, h * 0.33, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );

      const bladeMat = new MeshPhysicalMaterial({
        color: 0x28303e,
        roughness: 0.36,
        metalness: 0.12,
        clearcoat: 0.28,
      });
      const bladeCount = 7;
      for (let i = 0; i < bladeCount; i++) {
        const angle = (i / bladeCount) * Math.PI * 2;
        const bladePivot = new Group();
        bladePivot.rotation.y = angle;
        const blade = new Mesh(
          createRoundedBoxGeometry(ringR * 0.62, 0.85, ringR * 0.36, 1.8, 0.15),
          bladeMat,
        );
        blade.position.set(ringR * 0.58, 0.1, 0);
        blade.rotation.set(0.46, 0.16, 0.08);
        blade.castShadow = true;
        blade.userData.partId = part.id;
        bladePivot.add(blade);
        spinnerGroup.add(bladePivot);
      }
      solidMats.push(bladeMat);
      root.add(spinnerGroup);
      break;
    }

    case "heatsink": {
      const mat = physicalMaterialFor(baseMaterial, baseColorHex, textures);
      const baseH = Math.max(2.4, h * 0.24);
      addMesh(
        root,
        createRoundedBoxGeometry(w, baseH, d, 1.0, 0.28),
        mat,
        [0, -h / 2 + baseH / 2, 0],
        solidMats,
        part.id,
      );
      // Brushed copper heatpipes embedded along the base
      const copperMat = physicalMaterialFor("copper", "#d07c4a", textures);
      for (const pz of [-d * 0.24, d * 0.24]) {
        addMesh(
          root,
          new CylinderGeometry(1.15, 1.15, w + 1.2, 16),
          copperMat,
          [0, -h / 2 + baseH * 0.6, pz],
          solidMats,
          part.id,
          { rot: [0, 0, Math.PI / 2] },
        );
      }
      // Precision chamfered extruded aluminum cooling fins
      const finCount = Math.max(6, Math.min(18, Math.floor(w / 2.9)));
      const finW = Math.min(1.1, (w / finCount) * 0.38);
      const finH = h - baseH;
      const finGeo = createRoundedBoxGeometry(finW, finH, d * 0.96, 0.25, 0.14);
      for (let i = 0; i < finCount; i++) {
        const fx = -w / 2 + finW / 2 + 0.6 + ((w - finW - 1.2) * i) / Math.max(1, finCount - 1);
        addMesh(root, finGeo, mat, [fx, -h / 2 + baseH + finH / 2, 0], solidMats, part.id);
      }
      break;
    }

    case "button": {
      if (w >= 11) {
        // Mechanical sculpted PBT keycap sitting on switch housing
        const housingMat = makeEpoxyMat(textures, 0x1a1e26);
        addMesh(
          root,
          createRoundedBoxGeometry(w * 0.88, h * 0.45, d * 0.88, 1.0, 0.25),
          housingMat,
          [0, -h * 0.27, 0],
          solidMats,
          part.id,
        );
        const capMat = new MeshPhysicalMaterial({
          color: new Color(baseColorHex),
          roughness: 0.48,
          metalness: 0.04,
          bumpMap: textures.matteGrainBump,
          bumpScale: 0.14,
          clearcoat: 0.14,
        });
        buttonCapMesh = addMesh(
          root,
          createRoundedBoxGeometry(w * 0.96, h * 0.58, d * 0.96, 1.8, 0.6),
          capMat,
          [0, h * 0.2, 0],
          solidMats,
          part.id,
        );
      } else {
        // Classic 6x6mm PCB tactile switch with brushed steel bezel & 4 brass gull-wing legs
        const bodyH = h * 0.56;
        addMesh(
          root,
          createRoundedBoxGeometry(w * 0.92, bodyH, d * 0.92, 0.7, 0.18),
          epoxyMat,
          [0, -h / 2 + bodyH / 2, 0],
          solidMats,
          part.id,
        );
        addMesh(
          root,
          createRoundedBoxGeometry(w * 0.86, 0.45, d * 0.86, 0.5, 0.1),
          steelMat,
          [0, -h / 2 + bodyH + 0.18, 0],
          solidMats,
          part.id,
        );
        // 4 brass corner gull-wing legs
        for (const [lx, lz] of [
          [-w * 0.48, -d * 0.3],
          [w * 0.48, -d * 0.3],
          [-w * 0.48, d * 0.3],
          [w * 0.48, d * 0.3],
        ] as const) {
          addMesh(
            root,
            new BoxGeometry(1.1, 0.4, 0.65),
            goldMat,
            [lx, -h / 2 + 0.2, lz],
            solidMats,
            part.id,
            {
              castShadow: false,
            },
          );
        }
        const plungerMat = new MeshPhysicalMaterial({
          color: new Color(baseColorHex === "#1f2937" ? "#262b36" : baseColorHex),
          roughness: 0.36,
          clearcoat: 0.3,
        });
        buttonCapMesh = addMesh(
          root,
          new CylinderGeometry(Math.min(w, d) * 0.28, Math.min(w, d) * 0.31, h * 0.48, 24),
          plungerMat,
          [0, h * 0.22, 0],
          solidMats,
          part.id,
        );
      }
      break;
    }

    case "rotary_encoder":
    case "potentiometer": {
      const baseH = h * 0.34;
      addMesh(
        root,
        createRoundedBoxGeometry(w, baseH, d, 1.0, 0.25),
        makeEpoxyMat(textures, 0x1d2330),
        [0, -h / 2 + baseH / 2, 0],
        solidMats,
        part.id,
      );
      // Threaded brass hex nut collar
      addMesh(
        root,
        new CylinderGeometry(w * 0.32, w * 0.32, h * 0.14, 6),
        goldMat,
        [0, -h / 2 + baseH + h * 0.07, 0],
        solidMats,
        part.id,
      );

      // Machined diamond-knurled anodized aluminum knob with chamfered silver ring
      knobGroup = new Group();
      knobGroup.position.set(0, -h / 2 + baseH + h * 0.12, 0);
      const knobR = Math.min(w, d) * 0.44;
      const knobH = h * 0.56;
      const knurledMat = new MeshPhysicalMaterial({
        color: new Color(baseColorHex),
        metalness: 0.88,
        roughness: 0.3,
        bumpMap: textures.knurlBump,
        bumpScale: 0.32,
        clearcoat: 0.18,
      });
      addMesh(
        knobGroup,
        new CylinderGeometry(knobR, knobR * 1.02, knobH, 36),
        knurledMat,
        [0, knobH / 2, 0],
        solidMats,
        part.id,
      );
      // Machined chamfered silver top bevel ring
      addMesh(
        knobGroup,
        new TorusGeometry(knobR * 0.94, 0.38, 12, 36),
        makeSteelMat(textures, 0xe8edf5),
        [0, knobH, 0],
        solidMats,
        part.id,
        { rot: [Math.PI / 2, 0, 0], castShadow: false },
      );
      // Brushed top cap + crisp indicator notch
      addMesh(
        knobGroup,
        new CylinderGeometry(knobR * 0.92, knobR * 0.92, 0.35, 32),
        makeSteelMat(textures, 0x475569),
        [0, knobH - 0.05, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );
      addMesh(
        knobGroup,
        new BoxGeometry(1.1, 0.5, knobR * 0.58),
        new MeshStandardMaterial({
          color: 0xf8fafc,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.45,
          roughness: 0.25,
        }),
        [0, knobH + 0.15, -knobR * 0.38],
        solidMats,
        part.id,
        { castShadow: false },
      );
      root.add(knobGroup);
      break;
    }

    case "led": {
      const ledColor = new Color(baseColorHex);
      const r = Math.min(w, d) * 0.44;
      // Twin metallic silver anode/cathode leads
      const legGeo = new CylinderGeometry(0.28, 0.28, h * 0.38, 8);
      addMesh(root, legGeo, steelMat, [-r * 0.4, -h * 0.35, 0], solidMats, part.id, {
        castShadow: false,
      });
      addMesh(root, legGeo, steelMat, [r * 0.4, -h * 0.35, 0], solidMats, part.id, {
        castShadow: false,
      });

      // Internal metallic reflector anvil cup visible inside optical dome
      addMesh(
        root,
        new CylinderGeometry(r * 0.32, r * 0.18, h * 0.28, 12),
        steelMat,
        [0, -h * 0.02, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
        },
      );

      // Translucent optical glass/epoxy dome lens + molded rim flange
      ledBulbMat = new MeshPhysicalMaterial({
        color: ledColor,
        emissive: ledColor,
        emissiveIntensity: 1.4,
        roughness: 0.06,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        ior: 1.52,
        transparent: true,
        opacity: 0.94,
      });
      const flange = addMesh(
        root,
        new CylinderGeometry(r * 1.12, r * 1.12, h * 0.12, 20),
        ledBulbMat,
        [0, -h * 0.14, 0],
        solidMats,
        part.id,
      );
      const body = addMesh(
        root,
        new CylinderGeometry(r, r, h * 0.42, 20),
        ledBulbMat,
        [0, h * 0.08, 0],
        solidMats,
        part.id,
      );
      const dome = addMesh(
        root,
        new SphereGeometry(r, 20, 14),
        ledBulbMat,
        [0, h * 0.29, 0],
        solidMats,
        part.id,
      );
      flange.renderOrder = 2;
      body.renderOrder = 2;
      dome.renderOrder = 2;

      // Soft volumetric light halo when powered
      const glowMat = new MeshStandardMaterial({
        color: ledColor,
        emissive: ledColor,
        emissiveIntensity: 2.2,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      ledGlowMesh = addMesh(
        root,
        new SphereGeometry(r * 2.1, 16, 12),
        glowMat,
        [0, h * 0.22, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
          receiveShadow: false,
          trackSolid: false,
        },
      );
      ledGlowMesh.renderOrder = 3;
      break;
    }

    case "usb_c_port": {
      addUsbCPortAssembly(root, w, h, d, [0, 0, 0], textures, solidMats, part.id);
      // 4 side stainless shield mounting tabs
      for (const [tx, tz] of [
        [-w / 2 - 0.3, -d * 0.25],
        [w / 2 + 0.3, -d * 0.25],
        [-w / 2 - 0.3, d * 0.25],
        [w / 2 + 0.3, d * 0.25],
      ] as const) {
        addMesh(
          root,
          new BoxGeometry(0.6, h * 0.65, 1.3),
          steelMat,
          [tx, -h * 0.2, tz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }
      break;
    }

    case "battery_lipo": {
      const mah = typeof part.params?.mah === "number" ? part.params.mah : 1800;
      const pouchTex = createLipoLabelTexture(mah);
      const pouchMat = new MeshPhysicalMaterial({
        map: pouchTex,
        bumpMap: textures.brushedMetalBump,
        bumpScale: 0.05,
        metalness: 0.72,
        roughness: 0.28,
        clearcoat: 0.32,
        clearcoatRoughness: 0.26,
      });
      // Pillowed foil pouch body
      addMesh(
        root,
        createRoundedBoxGeometry(w * 0.94, h * 0.92, d * 0.88, 2.2, Math.min(1.4, h * 0.3)),
        pouchMat,
        [0, 0, 0],
        solidMats,
        part.id,
      );
      // Heat-sealed crimped foil edge flanges
      const flangeMat = makeSteelMat(textures, 0xcbd2dc);
      addMesh(
        root,
        new BoxGeometry(w, 0.35, d * 0.96),
        flangeMat,
        [0, -h * 0.1, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
        },
      );
      // Iconic translucent amber Kapton polyimide tape across top protection circuit header
      const kaptonMat = new MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.14,
        metalness: 0.06,
        clearcoat: 0.95,
        transparent: true,
        opacity: 0.78,
      });
      addMesh(
        root,
        createRoundedBoxGeometry(w * 0.96, h * 0.74, 5.2, 0.8, 0.2),
        kaptonMat,
        [0, 0, -d * 0.44],
        solidMats,
        part.id,
      );
      // White JST-PH 2-pin connector plug
      addMesh(
        root,
        createRoundedBoxGeometry(6.0, 4.2, 4.5, 0.5, 0.18),
        new MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.38 }),
        [w * 0.2, 0, -d * 0.52],
        solidMats,
        part.id,
      );
      break;
    }

    case "battery_18650": {
      const sledMat = makeEpoxyMat(textures, 0x15181e);
      addMesh(
        root,
        createRoundedBoxGeometry(w, h * 0.44, d, 1.6, 0.35),
        sledMat,
        [0, -h * 0.28, 0],
        solidMats,
        part.id,
      );
      const cellCount = d >= 34 ? 2 : 1;
      const cellR = Math.min(9.0, h * 0.45, (d / cellCount) * 0.44);
      const wrapMat = new MeshPhysicalMaterial({
        color: new Color(baseColorHex),
        roughness: 0.2,
        metalness: 0.18,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
      });
      const ringMat = new MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
      for (let i = 0; i < cellCount; i++) {
        const cz = cellCount === 1 ? 0 : i === 0 ? -d * 0.24 : d * 0.24;
        addMesh(
          root,
          new CylinderGeometry(cellR, cellR, w * 0.88, 32),
          wrapMat,
          [0, h * 0.04, cz],
          solidMats,
          part.id,
          { rot: [0, 0, Math.PI / 2] },
        );
        // White insulator ring + stainless positive button cap
        addMesh(
          root,
          new CylinderGeometry(cellR * 0.86, cellR * 0.86, 0.6, 24),
          ringMat,
          [w * 0.44, h * 0.04, cz],
          solidMats,
          part.id,
          { rot: [0, 0, Math.PI / 2], castShadow: false },
        );
        addMesh(
          root,
          new CylinderGeometry(cellR * 0.46, cellR * 0.46, 1.8, 20),
          steelMat,
          [w * 0.455, h * 0.04, cz],
          solidMats,
          part.id,
          { rot: [0, 0, Math.PI / 2] },
        );
        // Negative nickel end plate
        addMesh(
          root,
          new CylinderGeometry(cellR * 0.82, cellR * 0.82, 0.9, 20),
          steelMat,
          [-w * 0.445, h * 0.04, cz],
          solidMats,
          part.id,
          { rot: [0, 0, Math.PI / 2] },
        );
      }
      break;
    }

    case "motor_dc":
    case "motor_stepper": {
      const r = Math.min(h, d) * 0.47;
      // Brushed stainless steel cylindrical motor can
      addMesh(
        root,
        new CylinderGeometry(r, r, w * 0.7, 32),
        makeSteelMat(textures, 0xcbd5e1),
        [-w * 0.08, 0, 0],
        solidMats,
        part.id,
        { rot: [0, 0, Math.PI / 2] },
      );
      // Black nylon rear end-bell + twin brass solder tabs
      addMesh(
        root,
        new CylinderGeometry(r * 0.96, r * 0.92, w * 0.14, 24),
        epoxyMat,
        [-w * 0.46, 0, 0],
        solidMats,
        part.id,
        { rot: [0, 0, Math.PI / 2] },
      );
      for (const tz of [-r * 0.45, r * 0.45]) {
        addMesh(
          root,
          new BoxGeometry(3.2, 0.6, 2.0),
          goldMat,
          [-w * 0.54, 0, tz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }
      // Planetary gearbox front collar
      addMesh(
        root,
        new CylinderGeometry(r * 0.72, r * 0.88, w * 0.14, 24),
        makeSteelMat(textures, 0x94a3b8),
        [w * 0.32, 0, 0],
        solidMats,
        part.id,
        { rot: [0, 0, Math.PI / 2] },
      );
      // Spinning D-cut hardened stainless steel drive shaft
      spinnerGroup = new Group();
      addMesh(
        spinnerGroup,
        new CylinderGeometry(r * 0.18, r * 0.18, w * 0.28, 16),
        makeSteelMat(textures, 0xe2e8f0),
        [w * 0.48, 0, 0],
        solidMats,
        part.id,
        { rot: [0, 0, Math.PI / 2] },
      );
      root.add(spinnerGroup);
      break;
    }

    case "wheel": {
      // Wheel defaultSize is [56, 56, 22]: diameter in XY plane, axle along Z.
      spinnerGroup = new Group();
      const tireR = Math.min(w, h) * 0.48;
      const tireWidth = d;
      const tireMat = physicalMaterialFor("rubber", "#16181e", textures);
      // Main molded rubber tire carcass (axle along Z)
      addMesh(
        spinnerGroup,
        new CylinderGeometry(tireR * 0.95, tireR * 0.95, tireWidth, 32),
        tireMat,
        [0, 0, 0],
        solidMats,
        part.id,
        { rot: [Math.PI / 2, 0, 0] },
      );
      // 20 molded 3D rubber tread blocks wrapped around outer circumference in XY plane
      const treadCount = 20;
      const treadArc = Math.max(2.6, ((tireR * 2 * Math.PI) / treadCount) * 0.56);
      const treadGeo = new BoxGeometry(treadArc, 1.5, tireWidth * 0.92);
      for (let i = 0; i < treadCount; i++) {
        const a = (i / treadCount) * Math.PI * 2;
        addMesh(
          spinnerGroup,
          treadGeo,
          tireMat,
          [Math.cos(a) * (tireR * 0.96), Math.sin(a) * (tireR * 0.96), 0],
          solidMats,
          part.id,
          { rot: [0, 0, a + Math.PI / 2], castShadow: false },
        );
      }
      // Recessed anodized alloy wheel barrel & 5-spoke precision rim facing +Z and -Z
      const rimMat = new MeshPhysicalMaterial({
        color: new Color(
          baseColorHex === "#18181b" || baseColorHex === "#111827" ? "#eab308" : baseColorHex,
        ),
        metalness: 0.84,
        roughness: 0.24,
        clearcoat: 0.4,
      });
      for (const zSide of [-1, 1]) {
        addMesh(
          spinnerGroup,
          new TorusGeometry(tireR * 0.64, tireR * 0.085, 12, 28),
          rimMat,
          [0, 0, zSide * tireWidth * 0.44],
          solidMats,
          part.id,
          { castShadow: false },
        );
      }
      // Inner dark wheel barrel core
      addMesh(
        spinnerGroup,
        new CylinderGeometry(tireR * 0.64, tireR * 0.64, tireWidth * 0.72, 24),
        makeEpoxyMat(textures, 0x1e2430),
        [0, 0, 0],
        solidMats,
        part.id,
        { rot: [Math.PI / 2, 0, 0], castShadow: false },
      );
      // 5 machined alloy spokes + machined stainless center hub
      const spokeGeo = new BoxGeometry(tireR * 0.62, tireR * 0.14, tireWidth * 0.96);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        addMesh(
          spinnerGroup,
          spokeGeo,
          rimMat,
          [Math.cos(a) * tireR * 0.32, Math.sin(a) * tireR * 0.32, 0],
          solidMats,
          part.id,
          { rot: [0, 0, a], castShadow: false },
        );
      }
      addMesh(
        spinnerGroup,
        new CylinderGeometry(tireR * 0.22, tireR * 0.22, tireWidth * 1.05, 20),
        steelMat,
        [0, 0, 0],
        solidMats,
        part.id,
        { rot: [Math.PI / 2, 0, 0], castShadow: false },
      );
      root.add(spinnerGroup);
      break;
    }

    case "servo_sg90": {
      const bodyMat = physicalMaterialFor(baseMaterial, baseColorHex, textures);
      addMesh(
        root,
        createRoundedBoxGeometry(w, h * 0.78, d, 1.2, 0.35),
        bodyMat,
        [0, -h * 0.1, 0],
        solidMats,
        part.id,
      );
      // Side mounting ears with brass eyelets
      addMesh(
        root,
        createRoundedBoxGeometry(w + 9, 2.4, d * 0.92, 1.0, 0.25),
        bodyMat,
        [0, h * 0.08, 0],
        solidMats,
        part.id,
      );
      for (const sx of [-w / 2 - 2.4, w / 2 + 2.4]) {
        addMesh(
          root,
          new CylinderGeometry(1.4, 1.4, 2.8, 12),
          goldMat,
          [sx, h * 0.08, 0],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }
      // Brass spline output shaft + articulating nylon servo horn
      addMesh(
        root,
        new CylinderGeometry(2.8, 2.8, h * 0.26, 18),
        goldMat,
        [w * 0.22, h * 0.38, 0],
        solidMats,
        part.id,
      );
      servoHornGroup = new Group();
      servoHornGroup.position.set(w * 0.22, h * 0.48, 0);
      const hornMat = new MeshPhysicalMaterial({
        color: 0xf1f5f9,
        roughness: 0.34,
        clearcoat: 0.2,
      });
      addMesh(
        servoHornGroup,
        new CylinderGeometry(3.4, 3.4, 2.0, 20),
        hornMat,
        [0, 0, 0],
        solidMats,
        part.id,
      );
      addMesh(
        servoHornGroup,
        createRoundedBoxGeometry(15, 1.8, 4.4, 1.8, 0.25),
        hornMat,
        [6, 0, 0],
        solidMats,
        part.id,
      );
      addMesh(
        servoHornGroup,
        new CylinderGeometry(1.1, 1.1, 2.3, 12),
        steelMat,
        [0, 0.15, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
        },
      );
      root.add(servoHornGroup);
      break;
    }

    case "buck_converter": {
      const pcbH = 1.6;
      const pcbY = -h / 2 + pcbH / 2;
      addPcbSlab(w, pcbH, d, baseColorHex, "DC-DC BUCK", pcbY, 1.1);
      // Molded matte-ferrite power inductor (4R7) with chamfered top
      addMesh(
        root,
        createRoundedBoxGeometry(
          Math.min(11, w * 0.34),
          Math.max(4.5, h * 0.55),
          Math.min(11, d * 0.52),
          1.0,
          0.4,
        ),
        makeEpoxyMat(textures, 0x262b36),
        [-w * 0.12, pcbY + pcbH / 2 + Math.max(2.25, h * 0.275), 0],
        solidMats,
        part.id,
      );
      // Twin gleaming silver solid-polymer radial capacitors
      const capMat = makeSteelMat(textures, 0xe2e8f0);
      for (const cx of [-w * 0.34, w * 0.32]) {
        addMesh(
          root,
          new CylinderGeometry(3.4, 3.4, Math.max(5.5, h * 0.65), 20),
          capMat,
          [cx, pcbY + pcbH / 2 + Math.max(2.75, h * 0.325), 0],
          solidMats,
          part.id,
        );
      }
      // Classic blue Bourns-style precision trimmer potentiometer with brass adjustment screw
      addMesh(
        root,
        createRoundedBoxGeometry(5.5, 5.8, 3.6, 0.4, 0.18),
        new MeshPhysicalMaterial({ color: 0x1d4ed8, roughness: 0.36, clearcoat: 0.3 }),
        [w * 0.12, pcbY + pcbH / 2 + 2.9, d * 0.25],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        new CylinderGeometry(1.1, 1.1, 0.8, 14),
        goldMat,
        [w * 0.12, pcbY + pcbH / 2 + 6.0, d * 0.25],
        solidMats,
        part.id,
        { castShadow: false },
      );
      break;
    }

    case "standoff": {
      const r = Math.min(w, d) * 0.48;
      // Real 6-sided machined hexagonal brass M3 standoff + threaded steel stud
      const brassMat = physicalMaterialFor("brass", "#d9a845", textures);
      addMesh(root, new CylinderGeometry(r, r, h, 6), brassMat, [0, 0, 0], solidMats, part.id);
      addMesh(
        root,
        new CylinderGeometry(r * 0.48, r * 0.48, 2.6, 14),
        steelMat,
        [0, h / 2 + 1.1, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
        },
      );
      break;
    }

    case "enclosure": {
      const wall = typeof part.params?.wallMm === "number" ? part.params.wallMm : 2.5;
      const translucentLid = part.params?.lidTranslucent !== false;
      const tubMat = new MeshPhysicalMaterial({
        color: new Color(baseColorHex),
        roughness: 0.46,
        metalness: 0.18,
        bumpMap: textures.matteGrainBump,
        bumpScale: 0.16,
        clearcoat: 0.16,
        clearcoatRoughness: 0.45,
        transparent: false,
        opacity: 1,
      });
      const lidMat = new MeshPhysicalMaterial({
        color: new Color(baseColorHex).clone().offsetHSL(0, 0.04, 0.16),
        roughness: translucentLid ? 0.06 : 0.42,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        ior: 1.49,
        reflectivity: 0.92,
        transparent: true,
        opacity: translucentLid ? 0.2 : 0.96,
        depthWrite: !translucentLid,
      });
      enclosureMats = [tubMat, lidMat];

      // Chamfered bottom tray + 4 precision beveled walls
      const wallH = h - wall * 1.6;
      addMesh(
        root,
        createRoundedBoxGeometry(w, wall, d, 3.0, 0.5),
        tubMat,
        [0, -h / 2 + wall / 2, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );
      addMesh(
        root,
        createRoundedBoxGeometry(w, wallH, wall, 1.2, 0.3),
        tubMat,
        [0, -wall * 0.25, d / 2 - wall / 2],
        solidMats,
        part.id,
        { castShadow: false },
      );
      addMesh(
        root,
        createRoundedBoxGeometry(w, wallH, wall, 1.2, 0.3),
        tubMat,
        [0, -wall * 0.25, -d / 2 + wall / 2],
        solidMats,
        part.id,
        { castShadow: false },
      );
      addMesh(
        root,
        createRoundedBoxGeometry(wall, wallH, d - wall * 1.8, 0.8, 0.25),
        tubMat,
        [-w / 2 + wall / 2, -wall * 0.25, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );
      addMesh(
        root,
        createRoundedBoxGeometry(wall, wallH, d - wall * 1.8, 0.8, 0.25),
        tubMat,
        [w / 2 - wall / 2, -wall * 0.25, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );

      // Side thermal louver vents on left & right enclosure walls
      const ventMat = new MeshStandardMaterial({ color: 0x080a0f, roughness: 0.9 });
      for (let i = 0; i < 5; i++) {
        const vz = -d * 0.28 + i * (d * 0.14);
        addMesh(
          root,
          new BoxGeometry(wall + 0.3, 1.4, d * 0.08),
          ventMat,
          [w / 2 - wall / 2, 0, vz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
        addMesh(
          root,
          new BoxGeometry(wall + 0.3, 1.4, d * 0.08),
          ventMat,
          [-w / 2 + wall / 2, 0, vz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }

      // 4 corner brass heat-set inserts at the top rim
      for (const [bx, bz] of [
        [-w / 2 + wall * 1.6, -d / 2 + wall * 1.6],
        [w / 2 - wall * 1.6, -d / 2 + wall * 1.6],
        [-w / 2 + wall * 1.6, d / 2 - wall * 1.6],
        [w / 2 - wall * 1.6, d / 2 - wall * 1.6],
      ] as const) {
        addMesh(
          root,
          new CylinderGeometry(2.1, 2.1, wallH * 0.8, 12),
          tubMat,
          [bx, -wall * 0.25, bz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
        addMesh(
          root,
          new CylinderGeometry(1.3, 1.3, 1.4, 14),
          goldMat,
          [bx, h / 2 - wall * 1.15, bz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }

      // Smoked clearcoat optical polycarbonate lid with subtle chamfered rim & stainless corner screws
      lidGroup = new Group();
      const lidMesh = addMesh(
        lidGroup,
        createRoundedBoxGeometry(w + 0.4, wall * 0.9, d + 0.4, 3.0, 0.45),
        lidMat,
        [0, h / 2 - wall * 0.45, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );
      lidMesh.renderOrder = 4;
      const edgeLine = new LineSegments(
        new EdgesGeometry(lidMesh.geometry, 28),
        new LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.35 }),
      );
      edgeLine.position.copy(lidMesh.position);
      lidGroup.add(edgeLine);
      // 4 countersunk M3 stainless hex screws in lid corners
      for (const [sx, sz] of [
        [-w / 2 + wall * 1.6, -d / 2 + wall * 1.6],
        [w / 2 - wall * 1.6, -d / 2 + wall * 1.6],
        [-w / 2 + wall * 1.6, d / 2 - wall * 1.6],
        [w / 2 - wall * 1.6, d / 2 - wall * 1.6],
      ] as const) {
        addMesh(
          lidGroup,
          new CylinderGeometry(1.5, 1.5, 0.6, 16),
          steelMat,
          [sx, h / 2 + 0.08, sz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }
      root.add(lidGroup);
      break;
    }

    case "plate": {
      const mat = physicalMaterialFor(baseMaterial, baseColorHex, textures);
      addMesh(
        root,
        createRoundedBoxGeometry(w, h, d, 4.0, 0.45),
        mat,
        [0, 0, 0],
        solidMats,
        part.id,
      );
      // Machined stainless mounting corner bolts + weight-relief slotted accents
      const boltOffX = w / 2 - 6;
      const boltOffZ = d / 2 - 6;
      for (const [bx, bz] of [
        [-boltOffX, -boltOffZ],
        [boltOffX, -boltOffZ],
        [-boltOffX, boltOffZ],
        [boltOffX, boltOffZ],
      ] as const) {
        addMesh(
          root,
          new CylinderGeometry(2.0, 2.0, h + 0.8, 16),
          steelMat,
          [bx, 0.3, bz],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }
      break;
    }

    case "sd_card_slot": {
      addMesh(
        root,
        createRoundedBoxGeometry(w, h, d, 0.8, 0.2),
        makeSteelMat(textures, 0xd4dbe5),
        [0, 0, 0],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        new BoxGeometry(w * 0.8, h * 0.45, 0.5),
        darkHoleMat,
        [0, 0, d / 2 - 0.1],
        solidMats,
        part.id,
        { castShadow: false },
      );
      break;
    }

    case "speaker": {
      const r = Math.min(w, d) * 0.48;
      addMesh(root, new CylinderGeometry(r, r, h, 32), epoxyMat, [0, 0, 0], solidMats, part.id);
      addMesh(
        root,
        new CylinderGeometry(r * 0.84, r * 0.84, 0.4, 28),
        new MeshPhysicalMaterial({
          map: textures.meshGrilleMap,
          bumpMap: textures.meshGrilleBump,
          bumpScale: 0.25,
          metalness: 0.78,
          roughness: 0.35,
        }),
        [0, h / 2 + 0.1, 0],
        solidMats,
        part.id,
        { castShadow: false },
      );
      break;
    }

    case "header_pins": {
      addPinHeaderStrip(root, Math.max(w, d), [0, -h / 2, 0], textures, solidMats, part.id, d > w);
      break;
    }

    case "screw_terminal": {
      addMesh(
        root,
        createRoundedBoxGeometry(w, h, d, 0.8, 0.2),
        new MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.38, clearcoat: 0.3 }),
        [0, 0, 0],
        solidMats,
        part.id,
      );
      const count = Math.max(2, Math.min(6, Math.floor(w / 5)));
      for (let i = 0; i < count; i++) {
        const sx = -w * 0.32 + (w * 0.64 * i) / Math.max(1, count - 1);
        addMesh(
          root,
          new CylinderGeometry(1.5, 1.5, 0.6, 16),
          steelMat,
          [sx, h / 2 + 0.15, 0],
          solidMats,
          part.id,
          {
            castShadow: false,
          },
        );
      }
      break;
    }

    case "relay_module": {
      const pcbH = 1.6;
      const pcbY = -h / 2 + pcbH / 2;
      addPcbSlab(w, pcbH, d, baseColorHex, "RELAY-5V", pcbY, 1.2);
      addMesh(
        root,
        createRoundedBoxGeometry(w * 0.55, h - pcbH, d * 0.72, 1.0, 0.3),
        new MeshPhysicalMaterial({ color: 0x1d4ed8, roughness: 0.34, clearcoat: 0.45 }),
        [-w * 0.08, pcbY + pcbH / 2 + (h - pcbH) / 2, 0],
        solidMats,
        part.id,
      );
      break;
    }

    case "screw_m3": {
      const r = Math.min(w, d) * 0.48;
      addMesh(
        root,
        new CylinderGeometry(r, r, h * 0.35, 24),
        steelMat,
        [0, h * 0.32, 0],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        new CylinderGeometry(r * 0.52, r * 0.52, h * 0.75, 16),
        steelMat,
        [0, -h * 0.12, 0],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        new CylinderGeometry(r * 0.45, r * 0.45, 0.4, 6),
        darkHoleMat,
        [0, h * 0.49, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
        },
      );
      break;
    }

    case "extrusion_2020": {
      const aluMat = physicalMaterialFor("aluminum", baseColorHex, textures);
      addMesh(
        root,
        createRoundedBoxGeometry(w, h, d, 1.4, 0.35),
        aluMat,
        [0, 0, 0],
        solidMats,
        part.id,
      );
      const slotGeo = new BoxGeometry(w + 0.4, h * 0.28, 2.2);
      addMesh(root, slotGeo, darkHoleMat, [0, 0, d / 2 - 0.8], solidMats, part.id, {
        castShadow: false,
      });
      addMesh(root, slotGeo, darkHoleMat, [0, 0, -d / 2 + 0.8], solidMats, part.id, {
        castShadow: false,
      });
      break;
    }

    case "bracket_l": {
      const mat = physicalMaterialFor(baseMaterial, baseColorHex, textures);
      const t = Math.max(2.2, Math.min(w, h) * 0.16);
      addMesh(
        root,
        createRoundedBoxGeometry(w, t, d, 0.8, 0.25),
        mat,
        [0, -h / 2 + t / 2, 0],
        solidMats,
        part.id,
      );
      addMesh(
        root,
        createRoundedBoxGeometry(t, h, d, 0.8, 0.25),
        mat,
        [-w / 2 + t / 2, 0, 0],
        solidMats,
        part.id,
      );
      break;
    }

    case "gear": {
      spinnerGroup = new Group();
      const r = Math.min(w, d) * 0.44;
      const mat = physicalMaterialFor(baseMaterial, baseColorHex, textures);
      addMesh(spinnerGroup, new CylinderGeometry(r, r, h, 32), mat, [0, 0, 0], solidMats, part.id);
      const teeth = 16;
      const toothGeo = createRoundedBoxGeometry(2.2, h * 0.94, 2.8, 0.3, 0.12);
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        addMesh(
          spinnerGroup,
          toothGeo,
          mat,
          [Math.cos(a) * (r + 0.8), 0, Math.sin(a) * (r + 0.8)],
          solidMats,
          part.id,
          { rot: [0, -a, 0] },
        );
      }
      addMesh(
        spinnerGroup,
        new CylinderGeometry(r * 0.28, r * 0.28, h + 0.4, 16),
        darkHoleMat,
        [0, 0, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
        },
      );
      root.add(spinnerGroup);
      break;
    }

    case "capacitor": {
      const r = Math.min(w, d) * 0.46;
      const bodyMat = new MeshPhysicalMaterial({
        color: new Color(baseColorHex),
        roughness: 0.24,
        metalness: 0.35,
        clearcoat: 0.75,
      });
      addMesh(root, new CylinderGeometry(r, r, h, 24), bodyMat, [0, 0, 0], solidMats, part.id);
      addMesh(
        root,
        new CylinderGeometry(r * 0.9, r * 0.9, 0.4, 24),
        steelMat,
        [0, h / 2 + 0.08, 0],
        solidMats,
        part.id,
        {
          castShadow: false,
        },
      );
      break;
    }

    case "resistor": {
      const r = Math.min(h, d) * 0.44;
      const bodyMat = new MeshPhysicalMaterial({
        color: 0xd6b888,
        roughness: 0.36,
        clearcoat: 0.4,
      });
      addMesh(
        root,
        new CylinderGeometry(r, r, w * 0.7, 20),
        bodyMat,
        [0, 0, 0],
        solidMats,
        part.id,
        {
          rot: [0, 0, Math.PI / 2],
        },
      );
      addMesh(
        root,
        new CylinderGeometry(r * 0.28, r * 0.28, w, 12),
        steelMat,
        [0, 0, 0],
        solidMats,
        part.id,
        {
          rot: [0, 0, Math.PI / 2],
          castShadow: false,
        },
      );
      for (const [bx, c] of [
        [-w * 0.2, 0xdc2626],
        [-w * 0.06, 0x16a34a],
        [w * 0.08, 0x2563eb],
        [w * 0.22, 0xeab308],
      ] as const) {
        addMesh(
          root,
          new CylinderGeometry(r * 1.03, r * 1.03, 0.55, 20),
          new MeshStandardMaterial({ color: c, roughness: 0.35 }),
          [bx, 0, 0],
          solidMats,
          part.id,
          { rot: [0, 0, Math.PI / 2], castShadow: false },
        );
      }
      break;
    }

    case "cylinder": {
      const r = Math.min(w, d) * 0.5;
      addMesh(
        root,
        new CylinderGeometry(r, r, h, 32),
        physicalMaterialFor(baseMaterial, baseColorHex, textures),
        [0, 0, 0],
        solidMats,
        part.id,
      );
      break;
    }

    default: {
      addMesh(
        root,
        createRoundedBoxGeometry(
          w,
          h,
          d,
          Math.min(1.6, Math.min(w, d) * 0.14),
          Math.min(0.4, h * 0.18),
        ),
        physicalMaterialFor(baseMaterial, baseColorHex, textures),
        [0, 0, 0],
        solidMats,
        part.id,
      );
      break;
    }
  }

  // Textbook industrial-design exploded separation: bottom parts drop cleanly below PCB, top parts lift above
  const explodeOffset = catalog.isEnclosure
    ? new Vector3(0, -14, 0)
    : catalog.isBoard
      ? new Vector3(0, 0, 0)
      : center[1] < primaryBoardY - 1
        ? new Vector3(
            center[0] * 0.14,
            -Math.max(10, (primaryBoardY - center[1]) * 1.4),
            center[2] * 0.14,
          )
        : new Vector3(
            center[0] * 0.22,
            Math.max(14, (center[1] - primaryBoardY) * 1.15 + 10),
            center[2] * 0.22,
          );

  return {
    root,
    basePos: new Vector3(center[0], center[1], center[2]),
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
