import type { HardwareDesign } from "@t3tools/contracts";
import type { HardwareSimulationState } from "@t3tools/shared/hardware";
import type {
  HardwareCameraPreset,
  HardwareDisplayMode,
  HardwareViewer,
} from "@t3tools/client-runtime/hardware/viewer";
import { T, useGT } from "gt-react";
import {
  BoxIcon,
  CrosshairIcon,
  EyeIcon,
  Grid3x3Icon,
  LayersIcon,
  Maximize2Icon,
  OrbitIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useTheme } from "~/hooks/useTheme";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const loadHardwareViewer = () => import("@t3tools/client-runtime/hardware/viewer");

export interface HardwareViewportProps {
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
  readonly focusPartRequest: { readonly partId: string; readonly seq: number } | null;
  readonly onDisplayModeChange: (mode: HardwareDisplayMode) => void;
  readonly onExplodeChange: (value: number) => void;
  readonly onTogglePins: () => void;
  readonly onToggleGrid: () => void;
  readonly onSelectPart: (partId: string | null) => void;
  readonly onSelectConnection: (connectionId: string | null) => void;
  readonly onInteractivePartClick: (partId: string) => void;
}

export function HardwareViewport(props: HardwareViewportProps) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "light" ? "light" : "dark";
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewerRef = useRef<HardwareViewer | null>(null);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const handleSelectPart = useEffectEvent((partId: string | null) => {
    props.onSelectPart(partId);
  });
  const handleSelectConnection = useEffectEvent((connectionId: string | null) => {
    props.onSelectConnection(connectionId);
  });
  const handleInteractivePartClick = useEffectEvent((partId: string) => {
    props.onInteractivePartClick(partId);
  });
  const readInitialTheme = useEffectEvent(() => theme);
  const pushCurrentState = useEffectEvent((viewer: HardwareViewer) => {
    viewer.update({
      design: props.design,
      simulation: props.simulation,
      simulationRunning: props.simulationRunning,
      displayMode: props.displayMode,
      explode: props.explode,
      showPins: props.showPins,
      showGrid: props.showGrid,
      selectedPartId: props.selectedPartId,
      selectedConnectionId: props.selectedConnectionId,
      errorPartIds: props.errorPartIds,
    });
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts and disposes the imperative Three.js WebGL renderer and resize observer
  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    let cancelled = false;
    let cleanupResize: (() => void) | null = null;

    void loadHardwareViewer().then(({ createHardwareViewer }) => {
      if (cancelled) return;
      const viewer = createHardwareViewer({
        canvas,
        theme: readInitialTheme(),
        onSelectPart: (partId) => handleSelectPart(partId),
        onSelectConnection: (connId) => handleSelectConnection(connId),
        onHoverPart: (partId) => setHoveredPartId(partId),
        onInteractivePartClick: (partId) => handleInteractivePartClick(partId),
        onUnavailable: () => setUnavailable(true),
      });
      viewerRef.current = viewer;
      const rect = host.getBoundingClientRect();
      viewer.resize(
        Math.max(1, Math.round(rect.width)),
        Math.max(1, Math.round(rect.height)),
        window.devicePixelRatio || 1,
      );
      pushCurrentState(viewer);
      cleanupResize = observeResize(host, ([entry]) => {
        if (!entry) return;
        const width = Math.max(1, Math.round(entry.contentRect.width));
        const height = Math.max(1, Math.round(entry.contentRect.height));
        viewer.resize(width, height, window.devicePixelRatio || 1);
      });
    });

    return () => {
      cancelled = true;
      cleanupResize?.();
      viewerRef.current?.dispose();
      viewerRef.current = null;
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs theme changes into the imperative Three.js scene background and grid
  useEffect(() => {
    viewerRef.current?.setTheme(theme);
  }, [theme]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes design, simulation, selection, and viewport flags into the imperative Three.js viewer
  useEffect(() => {
    viewerRef.current?.update({
      design: props.design,
      simulation: props.simulation,
      simulationRunning: props.simulationRunning,
      displayMode: props.displayMode,
      explode: props.explode,
      showPins: props.showPins,
      showGrid: props.showGrid,
      selectedPartId: props.selectedPartId,
      selectedConnectionId: props.selectedConnectionId,
      errorPartIds: props.errorPartIds,
    });
  }, [
    props.design,
    props.simulation,
    props.simulationRunning,
    props.displayMode,
    props.explode,
    props.showPins,
    props.showGrid,
    props.selectedPartId,
    props.selectedConnectionId,
    props.errorPartIds,
  ]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- animates the imperative Three.js camera onto a requested part
  useEffect(() => {
    if (!props.focusPartRequest) return;
    viewerRef.current?.focusPart(props.focusPartRequest.partId);
  }, [props.focusPartRequest]);

  const setCameraPreset = (preset: HardwareCameraPreset) => {
    viewerRef.current?.setCameraPreset(preset);
  };

  const hoveredPart = hoveredPartId
    ? (props.design.parts.find((p) => p.id === hoveredPartId) ?? null)
    : null;
  const hoveredSim = hoveredPartId ? (props.simulation?.parts[hoveredPartId] ?? null) : null;

  return (
    <div ref={hostRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-background">
      {unavailable ? (
        <div className="flex size-full flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground text-sm">
          <BoxIcon className="size-8 opacity-50" />
          <p>
            <T>WebGL 3D rendering is unavailable in this browser.</T>
          </p>
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          aria-label={gt`Interactive 3D hardware workbench. Drag to orbit, right-drag or Shift-drag to pan, scroll to zoom, click parts to inspect.`}
          className="block size-full touch-none select-none"
        />
      )}

      {/* Top-left floating camera preset strip */}
      <div className="pointer-events-auto absolute top-2.5 left-2.5 flex items-center gap-0.5 rounded-lg border border-border/70 bg-background/85 p-0.5 backdrop-blur-md">
        {(
          [
            ["iso", gt`Iso`],
            ["top", gt`Top`],
            ["front", gt`Front`],
            ["side", gt`Side`],
          ] as const
        ).map(([preset, label]) => (
          <button
            key={preset}
            type="button"
            onClick={() => setCameraPreset(preset)}
            className="rounded-md px-2 py-1 text-muted-foreground text-xs font-medium transition-colors hover:bg-accent hover:text-foreground"
          >
            {label}
          </button>
        ))}
        <div className="mx-0.5 h-3.5 w-px bg-border/70" />
        <SharedTooltipTrigger
          label={gt`Fit assembly to view`}
          render={
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Fit assembly to view`}
              onClick={() => setCameraPreset("fit")}
            >
              <Maximize2Icon className="size-3.5" />
            </Button>
          }
        />
      </div>

      {/* Top-right display mode & overlay controls */}
      <div className="pointer-events-auto absolute top-2.5 right-2.5 flex items-center gap-1 rounded-lg border border-border/70 bg-background/85 p-0.5 backdrop-blur-md">
        {(
          [
            ["solid", gt`Solid`, BoxIcon],
            ["xray", gt`X-Ray`, EyeIcon],
            ["wireframe", gt`Wire`, LayersIcon],
          ] as const
        ).map(([mode, label, Icon]) => (
          <button
            key={mode}
            type="button"
            onClick={() => props.onDisplayModeChange(mode)}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
              props.displayMode === mode
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <Icon className="size-3" />
            <span>{label}</span>
          </button>
        ))}
        <div className="mx-0.5 h-3.5 w-px bg-border/70" />
        <SharedTooltipTrigger
          label={gt`Show pin markers`}
          render={
            <button
              type="button"
              onClick={props.onTogglePins}
              aria-pressed={props.showPins}
              aria-label={gt`Show pin markers`}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs transition-colors",
                props.showPins
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              <CrosshairIcon className="size-3" />
            </button>
          }
        />
        <SharedTooltipTrigger
          label={gt`Toggle CAD grid`}
          render={
            <button
              type="button"
              onClick={props.onToggleGrid}
              aria-pressed={props.showGrid}
              aria-label={gt`Toggle CAD grid`}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs transition-colors",
                props.showGrid
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              <Grid3x3Icon className="size-3" />
            </button>
          }
        />
      </div>

      {/* Bottom-left hover telemetry pill */}
      {hoveredPart ? (
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-2 rounded-md border border-border/70 bg-background/88 px-2.5 py-1 text-xs backdrop-blur-md">
          <span className="font-mono font-semibold text-foreground">{hoveredPart.id}</span>
          <span className="text-muted-foreground">{hoveredPart.label ?? hoveredPart.type}</span>
          {props.simulationRunning && hoveredSim ? (
            <span className="font-mono text-success">
              {hoveredSim.powered
                ? `${hoveredSim.voltageV.toFixed(1)}V · ${hoveredSim.tempC}°C`
                : gt`OFF`}
            </span>
          ) : null}
        </div>
      ) : (
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 hidden items-center gap-1.5 rounded-md border border-border/50 bg-background/70 px-2 py-0.5 text-2xs text-muted-foreground backdrop-blur-sm sm:flex">
          <OrbitIcon className="size-3 opacity-70" />
          <span>
            <T>Drag to orbit · Shift-drag pan · Scroll zoom · Click parts</T>
          </span>
        </div>
      )}

      {/* Bottom-right Exploded View slider */}
      <div className="pointer-events-auto absolute right-2.5 bottom-2.5 flex items-center gap-2 rounded-lg border border-border/70 bg-background/85 px-2.5 py-1 backdrop-blur-md">
        <span className="text-2xs font-medium text-muted-foreground">
          <T>Explode</T>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(props.explode * 100)}
          aria-label={gt`Exploded view`}
          onChange={(event) => props.onExplodeChange(Number(event.target.value) / 100)}
          className="h-1.5 w-20 cursor-pointer accent-foreground"
        />
        <span className="w-7 text-right font-mono text-2xs text-foreground">
          {`${Math.round(props.explode * 100)}%`}
        </span>
      </div>
    </div>
  );
}
