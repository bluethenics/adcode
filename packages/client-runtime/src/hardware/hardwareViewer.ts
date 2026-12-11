import type { HardwareDesign, Vec3Tuple } from "@t3tools/contracts";
import {
  getCatalogEntry,
  resolveHardwareLayout,
  resolvePinWorld,
  type HardwareSimulationState,
  type ResolvedConnectionRoute,
  type ResolvedHardwareLayout,
} from "@t3tools/shared/hardware";
import {
  ACESFilmicToneMapping,
  Box3,
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";

import { buildPhotorealisticPartMesh, type DynamicPartHandles } from "./partModels.ts";
import {
  createPbrTextureLibrary,
  createStudioEnvironment,
  drawHighResTelemetryDisplay,
} from "./studioTextures.ts";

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

interface WirePulseHandle {
  readonly mesh: Mesh;
  readonly curve: CatmullRomCurve3;
  readonly connectionId: string;
  readonly net: string | undefined;
  readonly phase: number;
}

/**
 * Rounds sharp Manhattan wire corners into gentle natural silicone-cable bend radii
 * so CatmullRomCurve3 produces smooth, authentic wire harnesses with zero spline overshoot.
 */
function smoothWireWaypoints(raw: ReadonlyArray<Vec3Tuple>): Vector3[] {
  const pts = raw.map((p) => new Vector3(p[0], p[1], p[2]));
  if (pts.length <= 2) return pts;

  const out: Vector3[] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1]!;
    const curr = pts[i]!;
    const next = pts[i + 1]!;
    const dPrev = curr.distanceTo(prev);
    const dNext = curr.distanceTo(next);
    if (dPrev < 0.8 || dNext < 0.8) {
      out.push(curr);
      continue;
    }
    const r = Math.min(2.6, dPrev * 0.32, dNext * 0.32);
    const pBefore = curr.clone().addScaledVector(prev.clone().sub(curr).normalize(), r);
    const pAfter = curr.clone().addScaledVector(next.clone().sub(curr).normalize(), r);
    out.push(pBefore, pAfter);
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

function wirePhaseHash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function buildPhotorealisticWireMesh(
  route: ResolvedConnectionRoute,
  selected: boolean,
): { readonly group: Group; readonly pulse: WirePulseHandle } {
  const group = new Group();
  const smoothed = smoothWireWaypoints(route.points);
  const curve = new CatmullRomCurve3(smoothed, false, "centripetal", 0.35);
  const awg = route.connection.gaugeAwg ?? 22;
  const radius = Math.max(0.42, Math.min(1.05, 0.45 + Math.max(0, 26 - awg) * 0.045));
  const segments = Math.max(24, smoothed.length * 10);
  const tubeGeo = new TubeGeometry(curve, segments, selected ? radius * 1.38 : radius, 12, false);
  const wireColor = new Color(route.color);
  // Realistic satin silicone wire insulation
  const tubeMat = new MeshPhysicalMaterial({
    color: wireColor,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.28,
    clearcoatRoughness: 0.38,
    emissive: selected ? wireColor : new Color(0x000000),
    emissiveIntensity: selected ? 0.55 : 0,
  });
  const tubeMesh = new Mesh(tubeGeo, tubeMat);
  tubeMesh.castShadow = true;
  tubeMesh.receiveShadow = true;
  tubeMesh.userData.connectionId = route.connection.id;
  group.add(tubeMesh);

  // Gleaming tinned-silver solder meniscus fillets + tiny matte-black DuPont crimp boots at both ends
  const solderMat = new MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.96,
    roughness: 0.16,
    clearcoat: 0.35,
  });
  const bootMat = new MeshPhysicalMaterial({
    color: 0x15181e,
    roughness: 0.52,
    metalness: 0.06,
  });
  const solderGeo = new ConeGeometry(radius * 1.75, 1.1, 14);
  const bootGeo = new CylinderGeometry(radius * 1.4, radius * 1.4, 2.0, 12);

  for (const endpoint of [smoothed[0], smoothed[smoothed.length - 1]]) {
    if (!endpoint) continue;
    const fillet = new Mesh(solderGeo, solderMat);
    fillet.position.set(endpoint.x, endpoint.y + 0.35, endpoint.z);
    fillet.userData.connectionId = route.connection.id;
    group.add(fillet);

    const boot = new Mesh(bootGeo, bootMat);
    boot.position.set(endpoint.x, endpoint.y + 1.4, endpoint.z);
    boot.userData.connectionId = route.connection.id;
    group.add(boot);
  }

  // Subtle glowing current-flow pulse bead (only visible during active Live Simulation)
  const pulseGeo = new SphereGeometry(radius * 1.8, 12, 10);
  const pulseMat = new MeshStandardMaterial({
    color: 0xffffff,
    emissive: wireColor,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });
  const pulseMesh = new Mesh(pulseGeo, pulseMat);
  pulseMesh.visible = false;
  group.add(pulseMesh);

  return {
    group,
    pulse: {
      mesh: pulseMesh,
      curve,
      connectionId: route.connection.id,
      net: route.connection.net,
      phase: wirePhaseHash(route.connection.id),
    },
  };
}

function disposeObjectTree(obj: Object3D, sharedTextures: ReadonlySet<Texture>): void {
  obj.traverse((child) => {
    if (child instanceof Mesh || child instanceof LineSegments) {
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if ("map" in m && m.map && !sharedTextures.has(m.map as Texture)) {
          (m.map as Texture).dispose();
        }
        if ("bumpMap" in m && m.bumpMap && !sharedTextures.has(m.bumpMap as Texture)) {
          (m.bumpMap as Texture).dispose();
        }
        if (
          "roughnessMap" in m &&
          m.roughnessMap &&
          !sharedTextures.has(m.roughnessMap as Texture)
        ) {
          (m.roughnessMap as Texture).dispose();
        }
        if ("emissiveMap" in m && m.emissiveMap && !sharedTextures.has(m.emissiveMap as Texture)) {
          (m.emissiveMap as Texture).dispose();
        }
        m.dispose();
      }
    }
  });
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
      update: () => {},
      setTheme: () => {},
      setCameraPreset: () => {},
      focusPart: () => {},
      resize: () => {},
      captureDataUrl: () => null,
      dispose: () => {},
    };
  }

  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const studioEnv = createStudioEnvironment(renderer);
  const textures = createPbrTextureLibrary();
  const sharedTextures = new Set<Texture>([
    textures.brushedMetalBump,
    textures.brushedMetalRoughness,
    textures.matteGrainBump,
    textures.knurlBump,
    textures.rubberBump,
    textures.meshGrilleMap,
    textures.meshGrilleBump,
    textures.studioMatDark,
    textures.studioMatLight,
  ]);
  scene.environment = studioEnv.texture;

  // Telephoto product-photography FOV (32 deg) removes wide-angle distortion
  const camera = new PerspectiveCamera(32, 1, 0.5, 4000);

  // Photographic 3-point studio lighting rig
  const hemiLight = new HemisphereLight(0xf4f7fc, 0x161c28, 0.55);
  scene.add(hemiLight);

  const keyLight = new DirectionalLight(0xfff7ed, 2.25);
  keyLight.position.set(110, 185, 130);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 20;
  keyLight.shadow.camera.far = 650;
  keyLight.shadow.camera.left = -130;
  keyLight.shadow.camera.right = 130;
  keyLight.shadow.camera.top = 130;
  keyLight.shadow.camera.bottom = -130;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.035;
  keyLight.shadow.radius = 2.4;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const fillLight = new DirectionalLight(0xc7dcff, 0.62);
  fillLight.position.set(-140, 80, 90);
  scene.add(fillLight);

  const rimLight = new DirectionalLight(0xe0eeff, 0.95);
  rimLight.position.set(-40, 120, -160);
  scene.add(rimLight);

  // Seamless wide studio cyclorama ESD workbench mat with soft cast shadows
  const matMaterial = new MeshStandardMaterial({
    map: options.theme === "dark" ? textures.studioMatDark : textures.studioMatLight,
    roughness: 0.94,
    metalness: 0.02,
  });
  const studioMatMesh = new Mesh(new PlaneGeometry(1200, 1200), matMaterial);
  studioMatMesh.rotation.x = -Math.PI / 2;
  studioMatMesh.position.y = -0.2;
  studioMatMesh.receiveShadow = true;
  scene.add(studioMatMesh);

  // Plain matte fallback surface when grid overlay is hidden (keeps soft cast shadows)
  const plainFloorMat = new MeshStandardMaterial({
    color: options.theme === "dark" ? 0x0a0c11 : 0xeef1f6,
    roughness: 0.95,
    metalness: 0.02,
  });
  const plainFloorMesh = new Mesh(new PlaneGeometry(1200, 1200), plainFloorMat);
  plainFloorMesh.rotation.x = -Math.PI / 2;
  plainFloorMesh.position.y = -0.25;
  plainFloorMesh.receiveShadow = true;
  plainFloorMesh.visible = false;
  scene.add(plainFloorMesh);

  const assemblyGroup = new Group();
  const wiresGroup = new Group();
  const pinsGroup = new Group();
  const overlayGroup = new Group();
  scene.add(assemblyGroup, wiresGroup, pinsGroup, overlayGroup);

  const applyTheme = (theme: "dark" | "light") => {
    const bgHex = theme === "dark" ? 0x0a0c11 : 0xeef1f6;
    scene.background = new Color(bgHex);
    scene.fog = new FogExp2(bgHex, 0.0007);
    scene.environmentIntensity = theme === "dark" ? 1.25 : 0.98;
    hemiLight.intensity = theme === "dark" ? 0.45 : 0.82;
    keyLight.intensity = theme === "dark" ? 2.3 : 1.95;
    matMaterial.map = theme === "dark" ? textures.studioMatDark : textures.studioMatLight;
    matMaterial.needsUpdate = true;
    plainFloorMat.color.setHex(bgHex);
  };
  applyTheme(options.theme);

  // Spherical orbit camera state
  const target = new Vector3(0, 12, 0);
  const desiredTarget = new Vector3(0, 12, 0);
  let radius = 180;
  let desiredRadius = 180;
  let theta = 0.66;
  let desiredTheta = 0.66;
  let phi = 0.94;
  let desiredPhi = 0.94;

  let currentDesignKey = "";
  let currentLayout: ResolvedHardwareLayout | null = null;
  let currentState: HardwareViewerState | null = null;
  let partHandles = new Map<string, DynamicPartHandles>();
  let wirePulses: WirePulseHandle[] = [];
  let hoveredPartId: string | null = null;
  let disposed = false;
  let rafId: number | null = null;
  let lastFrameMs = performance.now();

  const updateCameraTransform = () => {
    const clampedPhi = Math.max(0.08, Math.min(Math.PI - 0.12, phi));
    const sinPhi = Math.sin(clampedPhi);
    camera.position.set(
      target.x + radius * sinPhi * Math.sin(theta),
      target.y + radius * Math.cos(clampedPhi),
      target.z + radius * sinPhi * Math.cos(theta),
    );
    camera.lookAt(target);
  };

  const fitShadowCamera = (boundsMin: Vec3Tuple, boundsMax: Vec3Tuple) => {
    const cx = (boundsMin[0] + boundsMax[0]) / 2;
    const cy = (boundsMin[1] + boundsMax[1]) / 2;
    const cz = (boundsMin[2] + boundsMax[2]) / 2;
    const halfSpan =
      Math.max(
        Math.abs(boundsMax[0] - boundsMin[0]),
        Math.abs(boundsMax[1] - boundsMin[1]),
        Math.abs(boundsMax[2] - boundsMin[2]),
        45,
      ) * 0.85;
    keyLight.target.position.set(cx, cy, cz);
    keyLight.position.set(cx + halfSpan * 1.25, cy + halfSpan * 2.1, cz + halfSpan * 1.35);
    keyLight.shadow.camera.left = -halfSpan;
    keyLight.shadow.camera.right = halfSpan;
    keyLight.shadow.camera.top = halfSpan;
    keyLight.shadow.camera.bottom = -halfSpan;
    keyLight.shadow.camera.near = Math.max(5, halfSpan * 0.2);
    keyLight.shadow.camera.far = halfSpan * 7.5;
    keyLight.shadow.camera.updateProjectionMatrix();
  };

  const fitCameraToBounds = (snap: boolean) => {
    if (!currentLayout) return;
    const b = currentLayout.overallBounds;
    const cx = (b.min[0] + b.max[0]) / 2;
    const cy = (b.min[1] + b.max[1]) / 2;
    const cz = (b.min[2] + b.max[2]) / 2;
    const span = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2], 35);
    desiredTarget.set(cx, cy, cz);
    desiredRadius = Math.max(68, span * 1.98);
    if (snap) {
      target.copy(desiredTarget);
      radius = desiredRadius;
      theta = desiredTheta;
      phi = desiredPhi;
    }
    fitShadowCamera(b.min, b.max);
    studioMatMesh.position.set(cx, b.min[1] - 0.18, cz);
    plainFloorMesh.position.set(cx, b.min[1] - 0.22, cz);
    updateCameraTransform();
  };

  const rebuildOverlays = () => {
    disposeObjectTree(overlayGroup, sharedTextures);
    overlayGroup.clear();
    if (!currentLayout || !currentState) return;

    const addBoxOutline = (partId: string, colorHex: number, inflate: number) => {
      const handle = partHandles.get(partId);
      if (!handle) return;
      const box = new Box3().setFromObject(handle.root);
      if (box.isEmpty()) return;
      const sz = new Vector3();
      const ct = new Vector3();
      box.getSize(sz);
      box.getCenter(ct);
      const geo = new EdgesGeometry(
        new BoxGeometry(sz.x + inflate, sz.y + inflate, sz.z + inflate),
      );
      const mat = new LineBasicMaterial({ color: colorHex });
      const lines = new LineSegments(geo, mat);
      lines.position.copy(ct);
      overlayGroup.add(lines);
    };

    if (currentState.selectedPartId) {
      addBoxOutline(currentState.selectedPartId, 0x38bdf8, 1.4);
    }
    for (const errId of currentState.errorPartIds) {
      addBoxOutline(errId, 0xef4444, 2.2);
    }
  };

  const rebuildWires = () => {
    disposeObjectTree(wiresGroup, sharedTextures);
    wiresGroup.clear();
    wirePulses = [];
    if (!currentLayout || !currentState) return;
    for (const route of currentLayout.routes) {
      const selected = currentState.selectedConnectionId === route.connection.id;
      const { group, pulse } = buildPhotorealisticWireMesh(route, selected);
      wiresGroup.add(group);
      wirePulses.push(pulse);
    }
  };

  const rebuildPins = () => {
    disposeObjectTree(pinsGroup, sharedTextures);
    pinsGroup.clear();
    if (!currentLayout) return;
    const pinGeo = new SphereGeometry(0.62, 10, 8);
    const pinMat = new MeshPhysicalMaterial({
      color: 0xfacc15,
      metalness: 0.92,
      roughness: 0.2,
      emissive: 0x713f12,
      emissiveIntensity: 0.3,
    });
    for (const part of currentLayout.parts) {
      if (part.part.hidden) continue;
      const entry = getCatalogEntry(part.part.type);
      for (const pin of entry.pins) {
        const wp = resolvePinWorld(part, pin.name).pos;
        const dot = new Mesh(pinGeo, pinMat);
        dot.position.set(wp[0], wp[1], wp[2]);
        pinsGroup.add(dot);
      }
    }
  };

  const applyVisualState = () => {
    if (!currentState) return;
    const { explode, displayMode, simulation, simulationRunning, showPins, showGrid } =
      currentState;

    studioMatMesh.visible = showGrid;
    plainFloorMesh.visible = !showGrid;
    pinsGroup.visible = showPins && explode < 0.05;
    wiresGroup.visible = explode < 0.15;

    for (const [partId, handle] of partHandles) {
      handle.root.position.copy(handle.basePos).addScaledVector(handle.explodeOffset, explode);
      if (handle.lidGroup) {
        handle.lidGroup.position.y = explode * 36;
      }

      for (const mat of handle.solidMats) {
        mat.wireframe = displayMode === "wireframe";
        if (displayMode === "xray") {
          mat.transparent = true;
          mat.opacity = handle.enclosureMats?.includes(mat as MeshPhysicalMaterial) ? 0.08 : 0.34;
        } else if (!handle.enclosureMats?.includes(mat as MeshPhysicalMaterial)) {
          if (mat !== handle.ledBulbMat) {
            mat.opacity = 1;
            mat.transparent = false;
          }
        }
      }
      if (handle.enclosureMats && displayMode !== "xray") {
        const [tubMat, lidMat] = handle.enclosureMats;
        if (tubMat) {
          tubMat.transparent = false;
          tubMat.opacity = 1;
        }
        if (lidMat) {
          lidMat.transparent = true;
          lidMat.opacity = 0.2;
          lidMat.depthWrite = false;
        }
      }

      const simPart = simulation?.parts[partId];
      if (handle.ledBulbMat) {
        const lit = Boolean(simulationRunning && simPart?.powered && simPart.ledGlow > 0.05);
        handle.ledBulbMat.emissiveIntensity = lit ? 1.4 + (simPart?.ledGlow ?? 1) * 1.6 : 0.12;
        if (handle.ledGlowMesh) handle.ledGlowMesh.visible = lit;
      }
      if (handle.displayCtx && handle.displayTexture) {
        const partDef = currentState.design.parts.find((p) => p.id === partId);
        const isTft = partDef?.type === "tft_display";
        const powered = Boolean(!simulationRunning || simPart?.powered);
        drawHighResTelemetryDisplay(
          handle.displayCtx,
          isTft,
          powered,
          partDef?.label ?? partId,
          simPart?.displayLines ?? ["STANDBY", "3D HARDWARE LAB"],
        );
        handle.displayTexture.needsUpdate = true;
      }
      if (handle.buttonCapMesh && simPart) {
        handle.buttonCapMesh.position.y = simPart.active ? 0.45 : 1.0;
      }
      if (handle.knobGroup && simulation) {
        const knobVal = simulation.inputs[partId];
        if (typeof knobVal === "number") {
          handle.knobGroup.rotation.y = ((knobVal - 50) / 50) * 2.2;
        }
      }
      if (handle.servoHornGroup && simPart) {
        handle.servoHornGroup.rotation.y = (simPart.servoAngleDeg * Math.PI) / 180;
      }
    }

    for (const pulse of wirePulses) {
      const powered = Boolean(
        simulationRunning &&
        simulation &&
        pulse.net &&
        simulation.activeNets.has(pulse.net) &&
        explode < 0.05,
      );
      pulse.mesh.visible = powered;
    }

    rebuildOverlays();
  };

  const rebuildScene = (design: HardwareDesign) => {
    disposeObjectTree(assemblyGroup, sharedTextures);
    assemblyGroup.clear();
    partHandles = new Map();

    const layout = resolveHardwareLayout(design);
    currentLayout = layout;
    const primaryBoardY =
      layout.parts.find((p) => getCatalogEntry(p.part.type).isBoard)?.center[1] ?? 10;

    for (const resolved of layout.parts) {
      if (resolved.part.hidden) continue;
      const handle = buildPhotorealisticPartMesh(resolved, textures, primaryBoardY);
      partHandles.set(resolved.part.id, handle);
      assemblyGroup.add(handle.root);
    }

    rebuildWires();
    rebuildPins();
    fitCameraToBounds(currentDesignKey === "");
    applyVisualState();
  };

  const renderFrame = (now: number) => {
    rafId = null;
    if (disposed) return;

    const dt = Math.min(0.05, (now - lastFrameMs) / 1000);
    lastFrameMs = now;

    // Smooth camera interpolation
    const damp = 1 - Math.exp(-12 * dt);
    const camMoving =
      target.distanceTo(desiredTarget) > 0.05 ||
      Math.abs(radius - desiredRadius) > 0.05 ||
      Math.abs(theta - desiredTheta) > 0.0005 ||
      Math.abs(phi - desiredPhi) > 0.0005;

    if (camMoving) {
      target.lerp(desiredTarget, damp);
      radius += (desiredRadius - radius) * damp;
      theta += (desiredTheta - theta) * damp;
      phi += (desiredPhi - phi) * damp;
      updateCameraTransform();
    }

    // Live simulation motion (spinning fans/motors/wheels & current pulses)
    let simActive = false;
    if (currentState?.simulationRunning && currentState.simulation) {
      for (const [partId, handle] of partHandles) {
        const simPart = currentState.simulation.parts[partId];
        if (handle.spinnerGroup && simPart?.powered && (simPart.rpm ?? 0) > 0) {
          const radPerSec = Math.min(26, ((simPart.rpm ?? 120) / 60) * Math.PI * 0.25);
          const partType = currentState.design.parts.find((p) => p.id === partId)?.type;
          if (partType === "wheel") {
            handle.spinnerGroup.rotation.z -= radPerSec * dt;
          } else if (partType === "motor_dc" || partType === "motor_stepper") {
            handle.spinnerGroup.rotation.x += radPerSec * dt;
          } else {
            handle.spinnerGroup.rotation.y += radPerSec * dt;
          }
          simActive = true;
        }
      }
      const t = now * 0.00045;
      for (const pulse of wirePulses) {
        if (pulse.mesh.visible) {
          const u = (t + pulse.phase) % 1;
          pulse.curve.getPointAt(u, pulse.mesh.position);
          simActive = true;
        }
      }
    }

    renderer.render(scene, camera);

    if (camMoving || simActive) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
  };

  const requestRender = () => {
    if (disposed || rafId !== null) return;
    lastFrameMs = performance.now();
    rafId = window.requestAnimationFrame(renderFrame);
  };

  // Pointer orbit, pan, zoom, hover & part selection
  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  let dragging: "none" | "orbit" | "pan" = "none";
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let movedDistance = 0;

  const pickAt = (
    clientX: number,
    clientY: number,
  ): { partId: string | null; connId: string | null } => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { partId: null, connId: null };
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    const partHits = raycaster.intersectObjects(assemblyGroup.children, true);
    for (const hit of partHits) {
      const partId = hit.object.userData.partId as string | undefined;
      if (partId) {
        const resolved = currentLayout?.partsById.get(partId);
        if (resolved && getCatalogEntry(resolved.part.type).isEnclosure && partHits.length > 1) {
          const inner = partHits.find((h) => {
            const id = h.object.userData.partId as string | undefined;
            const innerResolved = id ? currentLayout?.partsById.get(id) : undefined;
            return (
              innerResolved &&
              id !== partId &&
              !getCatalogEntry(innerResolved.part.type).isEnclosure
            );
          });
          if (inner?.object.userData.partId) {
            return { partId: inner.object.userData.partId as string, connId: null };
          }
        }
        return { partId, connId: null };
      }
    }

    const wireHits = raycaster.intersectObjects(wiresGroup.children, true);
    for (const hit of wireHits) {
      const connId = hit.object.userData.connectionId as string | undefined;
      if (connId) return { partId: null, connId };
    }
    return { partId: null, connId: null };
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button === 2 || event.button === 1 || event.shiftKey) {
      dragging = "pan";
    } else if (event.button === 0) {
      dragging = "orbit";
    }
    downX = event.clientX;
    downY = event.clientY;
    lastX = event.clientX;
    lastY = event.clientY;
    movedDistance = 0;
    canvas.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    movedDistance += Math.hypot(dx, dy);

    if (dragging === "orbit") {
      desiredTheta -= dx * 0.0085;
      desiredPhi = Math.max(0.1, Math.min(Math.PI - 0.14, desiredPhi - dy * 0.0085));
      requestRender();
      return;
    }

    if (dragging === "pan") {
      const panScale = radius * 0.0014;
      const forward = new Vector3();
      camera.getWorldDirection(forward);
      const right = new Vector3().crossVectors(forward, camera.up).normalize();
      const up = new Vector3().crossVectors(right, forward).normalize();
      desiredTarget.addScaledVector(right, -dx * panScale);
      desiredTarget.addScaledVector(up, dy * panScale);
      requestRender();
      return;
    }

    const hit = pickAt(event.clientX, event.clientY);
    if (hit.partId !== hoveredPartId) {
      hoveredPartId = hit.partId;
      canvas.style.cursor = hit.partId || hit.connId ? "pointer" : "grab";
      options.onHoverPart?.(hit.partId);
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    const wasClick =
      movedDistance < 5 && Math.hypot(event.clientX - downX, event.clientY - downY) < 5;
    dragging = "none";

    if (wasClick) {
      const hit = pickAt(event.clientX, event.clientY);
      if (hit.partId) {
        options.onSelectPart?.(hit.partId);
        const part = currentState?.design.parts.find((p) => p.id === hit.partId);
        if (part && (part.type === "button" || part.type === "rotary_encoder")) {
          options.onInteractivePartClick?.(hit.partId);
        }
      } else if (hit.connId) {
        options.onSelectConnection?.(hit.connId);
      } else {
        options.onSelectPart?.(null);
        options.onSelectConnection?.(null);
      }
    }
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const factor = Math.exp(event.deltaY * 0.0011);
    desiredRadius = Math.max(32, Math.min(900, desiredRadius * factor));
    requestRender();
  };

  const onContextMenu = (event: MouseEvent) => event.preventDefault();

  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", onContextMenu);

  return {
    update: (state) => {
      const prevSelectedConn = currentState?.selectedConnectionId ?? null;
      currentState = state;
      const designKey = JSON.stringify({
        parts: state.design.parts,
        connections: state.design.connections,
      });
      if (designKey !== currentDesignKey) {
        rebuildScene(state.design);
        currentDesignKey = designKey;
      } else {
        if (prevSelectedConn !== state.selectedConnectionId) {
          rebuildWires();
        }
        applyVisualState();
      }
      requestRender();
    },

    setTheme: (theme) => {
      applyTheme(theme);
      requestRender();
    },

    setCameraPreset: (preset) => {
      switch (preset) {
        case "iso":
          desiredTheta = 0.66;
          desiredPhi = 0.94;
          fitCameraToBounds(false);
          break;
        case "top":
          desiredTheta = 0.001;
          desiredPhi = 0.1;
          fitCameraToBounds(false);
          break;
        case "front":
          desiredTheta = 0;
          desiredPhi = Math.PI / 2 - 0.08;
          fitCameraToBounds(false);
          break;
        case "side":
          desiredTheta = Math.PI / 2;
          desiredPhi = Math.PI / 2 - 0.08;
          fitCameraToBounds(false);
          break;
        case "bottom":
          desiredTheta = 0.5;
          desiredPhi = Math.PI - 0.25;
          fitCameraToBounds(false);
          break;
        case "fit":
          fitCameraToBounds(false);
          break;
      }
      requestRender();
    },

    focusPart: (partId) => {
      const handle = partHandles.get(partId);
      if (!handle) return;
      const box = new Box3().setFromObject(handle.root);
      const c = new Vector3();
      const s = new Vector3();
      box.getCenter(c);
      box.getSize(s);
      desiredTarget.copy(c);
      desiredRadius = Math.max(46, Math.max(s.x, s.y, s.z) * 3.1);
      requestRender();
    },

    resize: (width, height, pixelRatio) => {
      if (width <= 0 || height <= 0) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(pixelRatio, 2));
      renderer.setSize(width, height, false);
      requestRender();
    },

    captureDataUrl: () => {
      try {
        renderer.render(scene, camera);
        return canvas.toDataURL("image/png");
      } catch {
        return null;
      }
    },

    dispose: () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      disposeObjectTree(assemblyGroup, sharedTextures);
      disposeObjectTree(wiresGroup, sharedTextures);
      disposeObjectTree(pinsGroup, sharedTextures);
      disposeObjectTree(overlayGroup, sharedTextures);
      studioMatMesh.geometry.dispose();
      matMaterial.dispose();
      plainFloorMesh.geometry.dispose();
      plainFloorMat.dispose();
      textures.dispose();
      studioEnv.dispose();
      renderer.dispose();
    },
  };
}
