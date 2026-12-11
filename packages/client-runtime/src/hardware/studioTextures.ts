import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  ExtrudeGeometry,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  Shape,
  SRGBColorSpace,
  type BufferGeometry,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";

export interface StudioEnvironmentHandle {
  readonly texture: Texture;
  readonly dispose: () => void;
}

/**
 * Synthesizes an HDR-style photographic studio light-box cubemap via PMREMGenerator.
 * Gives brushed aluminum, gold ENIG pads, nickel RF shields, copper heatpipes, clearcoat
 * solder masks, and smoked acrylic realistic overhead softbox and rim specular reflections.
 */
export function createStudioEnvironment(renderer: WebGLRenderer): StudioEnvironmentHandle {
  const pmrem = new PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new Scene();
  envScene.background = new Color(0x0d1016);

  // Outer studio room shell for warm/cool ambient bounce
  const room = new Mesh(
    new BoxGeometry(40, 24, 40),
    new MeshStandardMaterial({ color: 0x161b26, roughness: 0.9, side: BackSide }),
  );
  envScene.add(room);

  // Large overhead warm-white main softbox (primary specular reflection on horizontal PCBs & ICs)
  const mainSoftbox = new Mesh(
    new BoxGeometry(18, 0.4, 14),
    new MeshBasicMaterial({ color: new Color(2.8, 2.75, 2.65) }),
  );
  mainSoftbox.position.set(2, 10.5, 3);
  envScene.add(mainSoftbox);

  // High-contrast crisp specular strip light (catches chamfered metal edges & cylindrical knobs)
  const stripLeft = new Mesh(
    new BoxGeometry(0.4, 8, 22),
    new MeshBasicMaterial({ color: new Color(1.9, 2.15, 2.6) }),
  );
  stripLeft.position.set(-16, 4.5, 0);
  envScene.add(stripLeft);

  // Warm gold-tinted fill reflector on opposite side
  const fillRight = new Mesh(
    new BoxGeometry(0.4, 7, 18),
    new MeshBasicMaterial({ color: new Color(1.65, 1.5, 1.35) }),
  );
  fillRight.position.set(16, 3.5, -2);
  envScene.add(fillRight);

  // Crisp cool rim strip behind the assembly for silhouette separation
  const rimBack = new Mesh(
    new BoxGeometry(24, 5, 0.4),
    new MeshBasicMaterial({ color: new Color(1.8, 2.05, 2.55) }),
  );
  rimBack.position.set(0, 6.5, -16);
  envScene.add(rimBack);

  // Subtle front low-intensity fill so dark shadows remain readable on matte epoxy & anodized metal
  const frontFill = new Mesh(
    new BoxGeometry(20, 4, 0.4),
    new MeshBasicMaterial({ color: new Color(0.65, 0.72, 0.85) }),
  );
  frontFill.position.set(0, 2.5, 16);
  envScene.add(frontFill);

  // Dark slate floor bounce to anchor underside metallic reflections
  const floorBounce = new Mesh(
    new BoxGeometry(36, 0.3, 36),
    new MeshBasicMaterial({ color: new Color(0.14, 0.16, 0.2) }),
  );
  floorBounce.position.set(0, -10, 0);
  envScene.add(floorBounce);

  const renderTarget: WebGLRenderTarget = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  for (const child of envScene.children) {
    if (child instanceof Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        for (const m of child.material) m.dispose();
      } else {
        child.material.dispose();
      }
    }
  }

  return {
    texture: renderTarget.texture,
    dispose: () => {
      renderTarget.dispose();
    },
  };
}

function makeCanvas(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable for procedural PBR textures");
  }
  return { canvas, ctx };
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function makeRepeatingTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
): CanvasTexture {
  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = LinearFilter;
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface PbrTextureLibrary {
  readonly brushedMetalBump: CanvasTexture;
  readonly brushedMetalRoughness: CanvasTexture;
  readonly matteGrainBump: CanvasTexture;
  readonly knurlBump: CanvasTexture;
  readonly rubberBump: CanvasTexture;
  readonly meshGrilleMap: CanvasTexture;
  readonly meshGrilleBump: CanvasTexture;
  readonly studioMatDark: CanvasTexture;
  readonly studioMatLight: CanvasTexture;
  readonly dispose: () => void;
}

function buildBrushedMetalMaps(): { bump: CanvasTexture; roughness: CanvasTexture } {
  const rand = seededRand(104729);
  const { canvas: bumpC, ctx: bCtx } = makeCanvas(256, 256);
  const { canvas: roughC, ctx: rCtx } = makeCanvas(256, 256);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = "#484848";
  rCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const base = 112 + Math.floor(rand() * 34);
    bCtx.fillStyle = `rgb(${base},${base},${base})`;
    bCtx.fillRect(0, y, 256, 1);

    const rVal = 52 + Math.floor(rand() * 44);
    rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.fillRect(0, y, 256, 1);

    // Fine directional micro-scratches
    for (let k = 0; k < 4; k++) {
      const sx = rand() * 256;
      const len = 24 + rand() * 90;
      const delta = rand() > 0.5 ? 24 : -24;
      const v = Math.max(0, Math.min(255, base + delta));
      bCtx.fillStyle = `rgba(${v},${v},${v},0.45)`;
      bCtx.fillRect(sx, y, len, 1);
    }
  }

  return {
    bump: makeRepeatingTexture(bumpC, 2, 2, false),
    roughness: makeRepeatingTexture(roughC, 2, 2, false),
  };
}

function buildMatteGrainBump(): CanvasTexture {
  const rand = seededRand(33921);
  const { canvas, ctx } = makeCanvas(128, 128);
  const img = ctx.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 104 + Math.floor(rand() * 48);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return makeRepeatingTexture(canvas, 4, 4, false);
}

function buildKnurlBump(): CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = "#505050";
  ctx.fillRect(0, 0, 256, 256);
  const step = 16;
  ctx.strokeStyle = "#dcdcdc";
  ctx.lineWidth = 4;
  for (let i = -256; i < 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }
  // Highlight diamond peaks
  ctx.fillStyle = "#ffffff";
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      ctx.fillRect(x - 1, y - 1, 3, 3);
    }
  }
  return makeRepeatingTexture(canvas, 3, 1.5, false);
}

function buildRubberBump(): CanvasTexture {
  const rand = seededRand(88217);
  const { canvas, ctx } = makeCanvas(128, 128);
  const img = ctx.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 88 + Math.floor(rand() * 82);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return makeRepeatingTexture(canvas, 6, 6, false);
}

function buildMeshGrilleMaps(): { map: CanvasTexture; bump: CanvasTexture } {
  const { canvas: colC, ctx: cCtx } = makeCanvas(128, 128);
  const { canvas: bmpC, ctx: bCtx } = makeCanvas(128, 128);
  cCtx.fillStyle = "#181c22";
  cCtx.fillRect(0, 0, 128, 128);
  bCtx.fillStyle = "#1c1c1c";
  bCtx.fillRect(0, 0, 128, 128);

  const step = 12;
  cCtx.strokeStyle = "#b9c2cf";
  cCtx.lineWidth = 2.4;
  bCtx.strokeStyle = "#e8e8e8";
  bCtx.lineWidth = 2.6;
  for (let i = 0; i <= 128; i += step) {
    cCtx.beginPath();
    cCtx.moveTo(i, 0);
    cCtx.lineTo(i, 128);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(0, i);
    cCtx.lineTo(128, i);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i, 128);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, i);
    bCtx.lineTo(128, i);
    bCtx.stroke();
  }
  return {
    map: makeRepeatingTexture(colC, 2, 2, true),
    bump: makeRepeatingTexture(bmpC, 2, 2, false),
  };
}

function buildStudioMatTexture(theme: "dark" | "light"): CanvasTexture {
  const size = 1024;
  const { canvas, ctx } = makeCanvas(size, size);
  const bg = theme === "dark" ? "#0a0c11" : "#eef1f6";
  const centerGlow = theme === "dark" ? "#151923" : "#f8fafd";

  const grad = ctx.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, centerGlow);
  grad.addColorStop(0.55, bg);
  grad.addColorStop(1, bg);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle precision ESD cutting mat hairline grid (fades smoothly into obsidian studio floor)
  const cells = 48;
  const step = size / cells;
  for (let i = 1; i < cells; i++) {
    const pos = i * step;
    const isMajor = i % 4 === 0;
    ctx.strokeStyle =
      theme === "dark"
        ? isMajor
          ? "rgba(148, 163, 184, 0.11)"
          : "rgba(148, 163, 184, 0.035)"
        : isMajor
          ? "rgba(71, 85, 105, 0.14)"
          : "rgba(71, 85, 105, 0.045)";
    ctx.lineWidth = isMajor ? 1.1 : 0.7;

    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  // Radial cyclorama vignette seamlessly fading grid into exact background color
  const c = size / 2;
  const mask = ctx.createRadialGradient(c, c, size * 0.18, c, c, size * 0.46);
  mask.addColorStop(0, "rgba(0,0,0,0)");
  mask.addColorStop(1, theme === "dark" ? "rgba(10,12,17,1)" : "rgba(238,241,246,1)");
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createPbrTextureLibrary(): PbrTextureLibrary {
  const metal = buildBrushedMetalMaps();
  const matteGrainBump = buildMatteGrainBump();
  const knurlBump = buildKnurlBump();
  const rubberBump = buildRubberBump();
  const grille = buildMeshGrilleMaps();
  const studioMatDark = buildStudioMatTexture("dark");
  const studioMatLight = buildStudioMatTexture("light");

  return {
    brushedMetalBump: metal.bump,
    brushedMetalRoughness: metal.roughness,
    matteGrainBump,
    knurlBump,
    rubberBump,
    meshGrilleMap: grille.map,
    meshGrilleBump: grille.bump,
    studioMatDark,
    studioMatLight,
    dispose: () => {
      metal.bump.dispose();
      metal.roughness.dispose();
      matteGrainBump.dispose();
      knurlBump.dispose();
      rubberBump.dispose();
      grille.map.dispose();
      grille.bump.dispose();
      studioMatDark.dispose();
      studioMatLight.dispose();
    },
  };
}

/**
 * Generates an ultra-crisp 1024x1024 FR4 PCB solder-mask texture with woven substrate,
 * 45-degree routed copper bus traces, tented vias, ENIG gold pads, fiducials, and
 * micro-typography engineering silkscreen.
 */
export function createPcbTexture(opts: {
  readonly baseHex: string;
  readonly label: string;
  readonly widthMm: number;
  readonly depthMm: number;
  readonly seed?: number;
}): { readonly map: CanvasTexture; readonly bump: CanvasTexture } {
  const size = 1024;
  const { canvas, ctx } = makeCanvas(size, size);
  const { canvas: bumpC, ctx: bCtx } = makeCanvas(size, size);
  const rand = seededRand(opts.seed ?? 9187);

  const base = new Color(opts.baseHex);
  const traceColor = base.clone().offsetHSL(0, 0.08, 0.1);
  const darkWeave = base.clone().multiplyScalar(0.86);

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#787878";
  bCtx.fillRect(0, 0, size, size);

  // Subtle woven FR4 glass-epoxy grid pattern under solder mask
  ctx.fillStyle = `#${darkWeave.getHexString()}`;
  ctx.globalAlpha = 0.22;
  for (let y = 0; y < size; y += 16) {
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 16) {
    ctx.fillRect(x, 0, 1, size);
  }
  ctx.globalAlpha = 1;

  // Routed 45-degree differential & bus copper trace bundles under solder mask
  const drawTraceBundle = (
    startX: number,
    startY: number,
    midX: number,
    midY: number,
    endX: number,
    endY: number,
    count: number,
    spacing: number,
  ) => {
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * spacing;
      ctx.strokeStyle = `#${traceColor.getHexString()}`;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(startX + off, startY);
      ctx.lineTo(midX + off, midY + off * 0.5);
      ctx.lineTo(endX + off, endY);
      ctx.stroke();

      // Raised solder-mask-over-copper bump profile
      bCtx.strokeStyle = "#b8b8b8";
      bCtx.lineWidth = 4.5;
      bCtx.beginPath();
      bCtx.moveTo(startX + off, startY);
      bCtx.lineTo(midX + off, midY + off * 0.5);
      bCtx.lineTo(endX + off, endY);
      bCtx.stroke();

      // Gold ENIG via pad at termination
      ctx.fillStyle = "#d4a843";
      ctx.beginPath();
      ctx.arc(endX + off, endY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0e1116";
      ctx.beginPath();
      ctx.arc(endX + off, endY, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawTraceBundle(160, 220, 410, 430, 740, 430, 6, 12);
  drawTraceBundle(200, 780, 470, 560, 820, 560, 5, 11);
  drawTraceBundle(320, 160, 320, 320, 590, 320, 4, 10);
  drawTraceBundle(660, 810, 660, 640, 870, 640, 4, 10);

  // Scattered ground-plane stitching vias around board perimeter
  for (let i = 0; i < 42; i++) {
    const vx = 70 + rand() * (size - 140);
    const vy = 70 + rand() * (size - 140);
    ctx.fillStyle = "#c89f3c";
    ctx.beginPath();
    ctx.arc(vx, vy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#101318";
    ctx.beginPath();
    ctx.arc(vx, vy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp white silkscreen outer engineering border & corner tick marks
  ctx.strokeStyle = "rgba(244, 248, 255, 0.45)";
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 30, size - 60, size - 60);

  // Optical fiducial marks (gold disc inside bare solder-mask ring)
  for (const [fx, fy] of [
    [98, 98],
    [size - 98, size - 98],
  ] as const) {
    ctx.strokeStyle = "rgba(244, 248, 255, 0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(fx, fy, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#eab64d";
    ctx.beginPath();
    ctx.arc(fx, fy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle authentic micro-silkscreen reference designators & legend
  ctx.fillStyle = "rgba(244, 248, 255, 0.78)";
  ctx.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(opts.label.toUpperCase().slice(0, 24), 56, size - 54);

  ctx.fillStyle = "rgba(244, 248, 255, 0.48)";
  ctx.font = "500 16px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(
    `${Math.round(opts.widthMm)}x${Math.round(opts.depthMm)}MM  FR4-TG170  ENIG  REV 1.2`,
    56,
    72,
  );
  ctx.fillText("J1", 56, 128);
  ctx.fillText("U1", 495, 492);
  ctx.fillText("TP_3V3", size - 150, 72);
  ctx.fillText("GND", size - 110, size - 54);

  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const bump = new CanvasTexture(bumpC);
  bump.anisotropy = 4;
  bump.needsUpdate = true;

  return { map, bump };
}

/** Laser-etched matte black IC package texture with pin-1 dimple & crisp silver markings. */
export function createIcPackageTexture(title: string, code: string): CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 512);
  const rand = seededRand(5150);

  ctx.fillStyle = "#17191e";
  ctx.fillRect(0, 0, 512, 512);

  // Fine molded epoxy micro-speckle
  for (let i = 0; i < 1800; i++) {
    const v = 18 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  // Subtle outer chamfer frame
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 476, 476);

  // Recessed Pin-1 circular index dot
  ctx.fillStyle = "#0b0c10";
  ctx.beginPath();
  ctx.arc(68, 68, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(220,230,245,0.32)";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Crisp laser-etched silver typography
  ctx.fillStyle = "rgba(218, 226, 238, 0.72)";
  ctx.font = "700 44px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.fillText(title.toUpperCase().slice(0, 12), 256, 236);

  ctx.fillStyle = "rgba(182, 194, 212, 0.5)";
  ctx.font = "500 26px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(code.slice(0, 16), 256, 290);
  ctx.fillText("2648  TW", 256, 336);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Realistic silver aluminum-laminate LiPo pouch label texture. */
export function createLipoLabelTexture(mah: number): CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, "#cfd5df");
  grad.addColorStop(0.35, "#e2e7ef");
  grad.addColorStop(0.7, "#bcc4d0");
  grad.addColorStop(1, "#d5dce6");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle pouch foil sheen stripes
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(0, 22, 512, 14);
  ctx.fillStyle = "rgba(0,0,0,0.06)";
  ctx.fillRect(0, 218, 512, 12);

  // Crisp black industrial printing on foil pouch
  const wh = ((3.7 * mah) / 1000).toFixed(2);
  ctx.fillStyle = "#1e2430";
  ctx.font = "700 32px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`Li-Polymer  3.7V`, 36, 94);
  ctx.font = "600 28px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`${mah}mAh   ${wh}Wh`, 36, 138);
  ctx.fillStyle = "#475569";
  ctx.font = "500 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("+ RED   - BLK   NTC PROTECTED   CE", 36, 188);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp high-DPI live OLED / TFT display canvas renderer. */
export function drawHighResTelemetryDisplay(
  ctx: CanvasRenderingContext2D,
  isTft: boolean,
  powered: boolean,
  title: string,
  lines: ReadonlyArray<string>,
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (!powered) {
    // Deep optical black glass with faint reflection gradient
    const offGrad = ctx.createLinearGradient(0, 0, w, h);
    offGrad.addColorStop(0, "#0b0f16");
    offGrad.addColorStop(0.5, "#05070b");
    offGrad.addColorStop(1, "#0d121a");
    ctx.fillStyle = offGrad;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  ctx.fillStyle = isTft ? "#061121" : "#030a12";
  ctx.fillRect(0, 0, w, h);

  const accent = isTft ? "#38bdf8" : "#67e8f9";
  const accentSoft = isTft ? "rgba(56, 189, 248, 0.22)" : "rgba(103, 232, 249, 0.18)";

  // Status header bar
  ctx.fillStyle = accentSoft;
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 44, w, 2);

  // Header title
  ctx.fillStyle = "#f0f9ff";
  ctx.font = "700 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(title.toUpperCase().slice(0, 18), 16, 30);

  // Tiny battery + signal indicator on top right
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(w - 58, 13, 36, 18);
  ctx.fillStyle = "#34d399";
  ctx.fillRect(w - 54, 17, 26, 10);
  ctx.fillStyle = accent;
  ctx.fillRect(w - 22, 18, 4, 8);

  // Crisp primary telemetry rows
  lines.slice(0, 4).forEach((line, idx) => {
    const y = 92 + idx * 38;
    ctx.fillStyle = idx === 0 ? "#ffffff" : idx === 1 ? accent : "#94a3b8";
    ctx.font =
      idx === 0
        ? "700 30px ui-monospace, SFMono-Regular, Menlo, monospace"
        : "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(line.slice(0, 26), 18, y);
  });

  // Mini bottom live bar visualization
  const barY = h - 24;
  ctx.fillStyle = "rgba(148, 163, 184, 0.2)";
  ctx.fillRect(18, barY, w - 36, 8);
  ctx.fillStyle = accent;
  ctx.fillRect(18, barY, (w - 36) * 0.72, 8);

  // Subtle OLED pixel scanline texture for realistic close-up authenticity
  ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1);
  }
}

/**
 * Creates a centered, Y-up rounded & chamfered box geometry using ExtrudeGeometry.
 * Eliminates harsh synthetic 90-degree cube edges so studio lighting catches real metallic/ABS bevels.
 */
export function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  cornerRadius?: number,
  bevelSize?: number,
): BufferGeometry {
  const minPlan = Math.min(width, depth);
  const b = Math.min(
    bevelSize ?? Math.min(0.45, height * 0.22, minPlan * 0.08),
    height * 0.4,
    minPlan * 0.25,
  );
  const r = Math.min(
    cornerRadius ?? Math.min(1.6, minPlan * 0.12),
    Math.max(0.1, (width - b * 2) * 0.45),
    Math.max(0.1, (depth - b * 2) * 0.45),
  );

  const innerW = Math.max(0.2, width - b * 2);
  const innerD = Math.max(0.2, depth - b * 2);
  const innerH = Math.max(0.1, height - b * 2);
  const hw = innerW / 2;
  const hd = innerD / 2;
  const rad = Math.min(r, hw * 0.9, hd * 0.9);

  const shape = new Shape();
  shape.moveTo(-hw + rad, -hd);
  shape.lineTo(hw - rad, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + rad);
  shape.lineTo(hw, hd - rad);
  shape.quadraticCurveTo(hw, hd, hw - rad, hd);
  shape.lineTo(-hw + rad, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - rad);
  shape.lineTo(-hw, -hd + rad);
  shape.quadraticCurveTo(-hw, -hd, -hw + rad, -hd);

  const geom = new ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: b > 0.04,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
    curveSegments: 6,
  });

  // Rotate from XY+Z extrusion to XZ plane with Y-up height, centered at (0, 0, 0)
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, -innerH / 2, 0);
  geom.computeVertexNormals();
  return geom;
}
