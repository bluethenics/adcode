import type {
  EnvironmentId,
  HardwareBusProtocol,
  HardwareDesign,
  HardwareDesignListItem,
  HardwareExportFormat,
  HardwarePartCategory,
  HardwarePartType,
  HardwarePatchOp,
  HardwareSimulationStimulus,
  HardwareTemplateId,
  HardwareTemplateSummary,
  HardwareVerificationReport,
} from "@t3tools/contracts";
import {
  HARDWARE_CATALOG_LIST,
  HARDWARE_TEMPLATE_SUMMARIES,
  exportSvgSchematic,
  getCatalogEntry,
  simulateHardware,
} from "@t3tools/shared/hardware";
import type { HardwareDisplayMode } from "@t3tools/client-runtime/hardware/viewer";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { T, Var, msg, useGT, useMessages } from "gt-react";
import {
  AlertTriangleIcon,
  BotIcon,
  BoxIcon,
  CableIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CpuIcon,
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
  FlaskConicalIcon,
  LayersIcon,
  PackageIcon,
  PanelBottomCloseIcon,
  PanelBottomOpenIcon,
  PlayIcon,
  PlusIcon,
  PowerIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SquareIcon,
  Trash2Icon,
  WrenchIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useHardwareModeStore } from "~/hardwareModeStore";
import { m } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { hardwareEnvironment } from "~/state/hardware";
import { useAtomCommand } from "~/state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { toastManager } from "../ui/toast";
import { HardwareViewport } from "./HardwareViewport";

type InspectorTab = "parts" | "wiring" | "test" | "bom";

const CATEGORY_LABELS: Readonly<Record<HardwarePartCategory, string>> = {
  boards: msg("Boards & Cards"),
  sensors: msg("Displays & Sensors"),
  actuators: msg("Actuators & Controls"),
  power: msg("Power & Connectors"),
  passives: msg("Passives & Thermal"),
  mechanical: msg("Mechanical & CAD"),
};

const BUS_PROTOCOLS: ReadonlyArray<{ readonly id: HardwareBusProtocol; readonly label: string }> = [
  { id: "i2c", label: msg("I2C + 3.3V") },
  { id: "spi", label: msg("SPI + 3.3V") },
  { id: "uart", label: msg("UART (TX/RX)") },
  { id: "power_3v3", label: msg("3.3V Power") },
  { id: "power_5v", label: msg("5V Power") },
  { id: "power_12v", label: msg("12V Power") },
  { id: "usb", label: msg("USB 5V + D+/D-") },
  { id: "motor", label: msg("Motor Drive") },
];

const EXPORT_ITEMS: ReadonlyArray<{
  readonly format: HardwareExportFormat;
  readonly label: string;
}> = [
  { format: "stl", label: msg("3D Print Mesh (.stl)") },
  { format: "obj", label: msg("3D CAD Model (.obj)") },
  { format: "kicad_net", label: msg("KiCad Netlist (.net)") },
  { format: "bom_csv", label: msg("Bill of Materials (.csv)") },
  { format: "svg_schematic", label: msg("Vector Schematic (.svg)") },
];

function triggerBrowserDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface HardwareLabPanelProps {
  readonly environmentId: EnvironmentId;
  readonly workspaceRoot: string | undefined;
  readonly initialRelativePath?: string | undefined;
  readonly workspaceRevision: string | null;
  readonly visible: boolean;
  readonly onSendPromptToChat?: ((prompt: string) => void) | undefined;
}

export function HardwareLabPanel(props: HardwareLabPanelProps) {
  const gt = useGT();
  const messages = useMessages();
  const { environmentId, workspaceRoot, workspaceRevision, visible } = props;

  const listCmd = useAtomCommand(hardwareEnvironment.list, { reportFailure: false });
  const readCmd = useAtomCommand(hardwareEnvironment.read, { reportFailure: false });
  const patchCmd = useAtomCommand(hardwareEnvironment.patch, { reportFailure: false });
  const createCmd = useAtomCommand(hardwareEnvironment.createFromTemplate, {
    reportFailure: false,
  });
  const exportCmd = useAtomCommand(hardwareEnvironment.exportDesign, { reportFailure: false });

  const rememberedPath = useHardwareModeStore((state) =>
    workspaceRoot ? (state.activeDesignPathByWorkspace[workspaceRoot] ?? null) : null,
  );
  const setActiveDesignPath = useHardwareModeStore((state) => state.setActiveDesignPath);

  const [designs, setDesigns] = useState<ReadonlyArray<HardwareDesignListItem>>([]);
  const [templates, setTemplates] = useState<ReadonlyArray<HardwareTemplateSummary>>(
    HARDWARE_TEMPLATE_SUMMARIES,
  );
  const [activePath, setActivePath] = useState<string | null>(
    props.initialRelativePath ?? rememberedPath,
  );
  const [design, setDesign] = useState<HardwareDesign | null>(null);
  const [report, setReport] = useState<HardwareVerificationReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Viewport & inspector state
  const [displayMode, setDisplayMode] = useState<HardwareDisplayMode>("solid");
  const [explode, setExplode] = useState(0);
  const [showPins, setShowPins] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("parts");
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [focusPartRequest, setFocusPartRequest] = useState<{
    readonly partId: string;
    readonly seq: number;
  } | null>(null);

  // Add-part & connect-bus drawer state
  const [showCatalogPicker, setShowCatalogPicker] = useState(false);
  const [catalogCategory, setCatalogCategory] = useState<HardwarePartCategory>("boards");
  const [busFrom, setBusFrom] = useState("");
  const [busTo, setBusTo] = useState("");
  const [busProtocol, setBusProtocol] = useState<HardwareBusProtocol>("i2c");

  // Live simulation controls
  const [simulationRunning, setSimulationRunning] = useState(true);
  const [powerOn, setPowerOn] = useState(true);
  const [simInputs, setSimInputs] = useState<Record<string, number>>({});
  const [simTempC, setSimTempC] = useState(24.5);
  const [simHumidityPct, setSimHumidityPct] = useState(48);
  const [simDistanceCm, setSimDistanceCm] = useState(32);

  const loadSeqRef = useRef(0);

  const loadWorkspaceAndDesign = async (preferredPath?: string | null) => {
    if (!workspaceRoot) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setLoadError(null);
    const listResult = await listCmd({
      environmentId,
      input: { cwd: workspaceRoot },
    });
    if (seq !== loadSeqRef.current) return;
    if (listResult._tag !== "Success") {
      setLoading(false);
      if (isAtomCommandInterrupted(listResult)) return;
      const err = squashAtomCommandFailure(listResult);
      setLoadError(
        err instanceof Error
          ? (thrownErrorMessage(err, m) ?? err.message)
          : gt`Could not load 3D Hardware Lab.`,
      );
      return;
    }

    const foundDesigns = listResult.value.designs;
    setDesigns(foundDesigns);
    setTemplates(listResult.value.templates);

    const targetPath =
      (preferredPath && foundDesigns.some((d) => d.relativePath === preferredPath)
        ? preferredPath
        : null) ??
      (activePath && foundDesigns.some((d) => d.relativePath === activePath) ? activePath : null) ??
      foundDesigns[0]?.relativePath ??
      null;

    setActivePath(targetPath);
    if (!targetPath) {
      setDesign(null);
      setReport(null);
      setLoading(false);
      return;
    }

    setActiveDesignPath(workspaceRoot, targetPath);
    const readResult = await readCmd({
      environmentId,
      input: { cwd: workspaceRoot, relativePath: targetPath },
    });
    if (seq !== loadSeqRef.current) return;
    setLoading(false);
    if (readResult._tag !== "Success") {
      if (isAtomCommandInterrupted(readResult)) return;
      const err = squashAtomCommandFailure(readResult);
      setLoadError(
        err instanceof Error
          ? (thrownErrorMessage(err, m) ?? err.message)
          : gt`Could not read hardware build.`,
      );
      return;
    }
    setDesign(readResult.value.design);
    setReport(readResult.value.report);
  };

  const loadFromEffect = useEffectEvent(
    (initialPath: string | undefined, _envId: EnvironmentId, _rev: string | null) => {
      void loadWorkspaceAndDesign(initialPath ?? activePath ?? rememberedPath);
    },
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads and auto-refreshes workspace hardware designs when panel opens or agent mutates workspace files
  useEffect(() => {
    if (!visible || !workspaceRoot) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) loadFromEffect(props.initialRelativePath, environmentId, workspaceRevision);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, environmentId, workspaceRoot, workspaceRevision, props.initialRelativePath]);

  const applyOps = async (ops: ReadonlyArray<HardwarePatchOp>, successToast?: string) => {
    if (!workspaceRoot || !activePath) return;
    setBusy(true);
    const result = await patchCmd({
      environmentId,
      input: { cwd: workspaceRoot, relativePath: activePath, ops },
    });
    setBusy(false);
    if (result._tag !== "Success") {
      if (isAtomCommandInterrupted(result)) return;
      const err = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: gt`Could not update hardware build`,
        description:
          err instanceof Error
            ? (thrownErrorMessage(err, m) ?? err.message)
            : gt`An error occurred.`,
      });
      return;
    }
    setDesign(result.value.design);
    setReport(result.value.report);
    if (successToast) {
      toastManager.add({ type: "success", title: successToast });
    }
  };

  const handleCreateTemplate = async (templateId: HardwareTemplateId) => {
    if (!workspaceRoot) return;
    setBusy(true);
    const result = await createCmd({
      environmentId,
      input: { cwd: workspaceRoot, templateId },
    });
    setBusy(false);
    if (result._tag !== "Success") {
      if (isAtomCommandInterrupted(result)) return;
      const err = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: gt`Could not create 3D hardware build`,
        description:
          err instanceof Error
            ? (thrownErrorMessage(err, m) ?? err.message)
            : gt`An error occurred.`,
      });
      return;
    }
    const created = result.value;
    setActivePath(created.relativePath);
    setActiveDesignPath(workspaceRoot, created.relativePath);
    setDesign(created.design);
    setReport(created.report);
    setSelectedPartId(null);
    setSelectedConnectionId(null);
    void loadWorkspaceAndDesign(created.relativePath);
  };

  const handleExport = async (format: HardwareExportFormat) => {
    if (!workspaceRoot || !activePath) return;
    setBusy(true);
    const result = await exportCmd({
      environmentId,
      input: { cwd: workspaceRoot, relativePath: activePath, format },
    });
    setBusy(false);
    if (result._tag !== "Success") {
      if (isAtomCommandInterrupted(result)) return;
      const err = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: gt`Could not export hardware build`,
        description:
          err instanceof Error
            ? (thrownErrorMessage(err, m) ?? err.message)
            : gt`An error occurred.`,
      });
      return;
    }
    triggerBrowserDownload(result.value.filename, result.value.content, result.value.mimeType);
    toastManager.add({
      type: "success",
      title: gt`Exported ${{ filename: result.value.filename }}`,
    });
  };

  const handleAddCatalogPart = (type: HardwarePartType) => {
    if (!design) return;
    const entry = getCatalogEntry(type);
    let idx = 1;
    while (design.parts.some((p) => p.id === `${type}_${idx}`)) idx += 1;
    const id = `${type}_${idx}`;
    const primaryBoard = design.parts.find((p) => getCatalogEntry(p.type).isBoard);
    const offsetX = ((design.parts.length % 5) - 2) * 18;
    const offsetZ = (Math.floor(design.parts.length / 5) % 3) * 14 - 10;
    const newPart =
      primaryBoard && !entry.isEnclosure && !entry.isBoard
        ? {
            id,
            type,
            label: entry.name,
            mount: {
              on: primaryBoard.id,
              face: "top" as const,
              offset: [offsetX, 0, offsetZ] as [number, number, number],
            },
          }
        : {
            id,
            type,
            label: entry.name,
            pos: [offsetX, entry.defaultSize[1] / 2 + 2, offsetZ] as [number, number, number],
          };
    void applyOps([{ op: "add_parts", parts: [newPart] }], gt`Added ${{ name: entry.name }}`);
    setSelectedPartId(id);
    setShowCatalogPicker(false);
  };

  const handleConnectBus = () => {
    if (!busFrom || !busTo || busFrom === busTo) return;
    void applyOps(
      [{ op: "connect_bus", protocol: busProtocol, from: busFrom, to: busTo, includePower: true }],
      gt`Connected bus between ${{ from: busFrom }} and ${{ to: busTo }}`,
    );
  };

  const handleAutoEnclose = () => {
    void applyOps(
      [{ op: "auto_enclose", addStandoffs: true, lidTranslucent: true }],
      gt`Generated parametric enclosure with standoffs`,
    );
  };

  const handleDeletePart = (partId: string) => {
    if (selectedPartId === partId) setSelectedPartId(null);
    void applyOps([{ op: "remove_parts", ids: [partId] }]);
  };

  const handleTogglePartHidden = (partId: string, currentlyHidden: boolean) => {
    void applyOps([{ op: "update_parts", parts: [{ id: partId, hidden: !currentlyHidden }] }]);
  };

  const handleInteractivePartClick = (partId: string) => {
    setSimInputs((prev) => ({
      ...prev,
      [partId]: (prev[partId] ?? 0) > 0 ? 0 : 1,
    }));
  };

  const focusPartIn3d = (partId: string) => {
    setSelectedPartId(partId);
    setSelectedConnectionId(null);
    setFocusPartRequest((prev) => ({ partId, seq: (prev?.seq ?? 0) + 1 }));
  };

  const stimulus: HardwareSimulationStimulus = {
    powerOn,
    inputs: simInputs,
    env: {
      temperatureC: simTempC,
      humidityPct: simHumidityPct,
      distanceCm: simDistanceCm,
    },
  };
  const liveSimulation = design ? simulateHardware(design, stimulus) : null;

  const errorPartIds = new Set<string>();
  if (report) {
    for (const issue of report.issues) {
      if (issue.severity === "error" && issue.partIds) {
        for (const id of issue.partIds) errorPartIds.add(id);
      }
    }
  }

  const selectedPart =
    design && selectedPartId ? (design.parts.find((p) => p.id === selectedPartId) ?? null) : null;
  const schematicSvg = design && inspectorTab === "wiring" ? exportSvgSchematic(design) : null;

  if (!workspaceRoot) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground text-sm">
        <CpuIcon className="size-8 opacity-50" />
        <p>
          <T>Open a project thread to build and test 3D hardware designs.</T>
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background" data-hardware-lab-panel>
      {/* Top Workbench Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Menu>
            <MenuTrigger
              render={
                <Button size="xs" variant="outline">
                  <BoxIcon className="size-3.5" />
                  <span className="max-w-40 truncate">
                    {design ? design.name : gt`Select 3D build`}
                  </span>
                  <ChevronDownIcon className="size-3 opacity-60" />
                </Button>
              }
            />
            <MenuPopup align="start" side="bottom" sideOffset={6} className="w-64">
              {designs.length > 0 ? (
                <>
                  {designs.map((item) => (
                    <MenuItem
                      key={item.relativePath}
                      onClick={() => void loadWorkspaceAndDesign(item.relativePath)}
                    >
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium text-xs">{item.name}</span>
                        <span className="truncate font-mono text-3xs text-muted-foreground">
                          {item.relativePath}
                        </span>
                      </div>
                    </MenuItem>
                  ))}
                  <MenuSeparator />
                </>
              ) : null}
              {templates.map((tpl) => (
                <MenuItem key={tpl.id} onClick={() => void handleCreateTemplate(tpl.id)}>
                  <PlusIcon className="size-3.5" />
                  <span className="truncate">{tpl.name}</span>
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>

          {report ? (
            <button
              type="button"
              onClick={() => {
                setInspectorOpen(true);
                setInspectorTab("test");
              }}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-2xs font-medium transition-colors",
                report.passed
                  ? "border-success/30 bg-success/10 text-success hover:bg-success/20"
                  : "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20",
              )}
            >
              {report.passed ? (
                <CheckCircle2Icon className="size-3" />
              ) : (
                <AlertTriangleIcon className="size-3" />
              )}
              <span>
                {report.passed
                  ? gt`PASS ${{ score: report.score }}`
                  : gt`${{ count: report.errors }} err`}
              </span>
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          {design ? (
            <>
              <Button
                size="xs"
                variant={simulationRunning ? "secondary" : "outline"}
                onClick={() => setSimulationRunning((v) => !v)}
              >
                {simulationRunning ? (
                  <SquareIcon className="size-3" />
                ) : (
                  <PlayIcon className="size-3" />
                )}
                <span>{simulationRunning ? gt`Live Sim` : gt`Simulate`}</span>
              </Button>

              <Menu>
                <MenuTrigger
                  render={
                    <Button size="xs" variant="outline" disabled={busy}>
                      <DownloadIcon className="size-3.5" />
                      <span className="hidden sm:inline">
                        <T>Export</T>
                      </span>
                    </Button>
                  }
                />
                <MenuPopup align="end" side="bottom" sideOffset={6}>
                  {EXPORT_ITEMS.map((item) => (
                    <MenuItem key={item.format} onClick={() => void handleExport(item.format)}>
                      <DownloadIcon className="size-3.5" />
                      <span>{messages(item.label)}</span>
                    </MenuItem>
                  ))}
                </MenuPopup>
              </Menu>
            </>
          ) : null}

          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Refresh 3D build`}
            disabled={loading || busy}
            onClick={() => void loadWorkspaceAndDesign(activePath)}
          >
            <RefreshCwIcon className={cn("size-3.5", loading && "animate-spin")} />
          </Button>

          {design ? (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={
                inspectorOpen ? gt`Hide engineering inspector` : gt`Show engineering inspector`
              }
              onClick={() => setInspectorOpen((v) => !v)}
            >
              {inspectorOpen ? (
                <PanelBottomCloseIcon className="size-3.5" />
              ) : (
                <PanelBottomOpenIcon className="size-3.5" />
              )}
            </Button>
          ) : null}
        </div>
      </div>

      {loadError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertTriangleIcon className="size-7 text-destructive" />
          <p className="max-w-sm text-sm text-muted-foreground">{loadError}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadWorkspaceAndDesign(activePath)}
          >
            <T>Try again</T>
          </Button>
        </div>
      ) : !design ? (
        /* Starter Template Gallery when workspace has no .adhw.json builds yet */
        <ScrollArea className="min-h-0 flex-1">
          <div className="@container mx-auto flex max-w-2xl flex-col gap-5 p-5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <FlaskConicalIcon className="size-4 text-muted-foreground" />
                <h2 className="font-semibold text-base text-foreground">
                  <T>3D Hardware Lab</T>
                </h2>
                <Badge size="sm" variant="secondary">
                  <T>Labs</T>
                </Badge>
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed">
                <T>
                  Build, wire, enclose, and simulate real 3D hardware products with AI using compact
                  parametric blueprints: fewer tokens, instant ERC &amp; 3D collision verification,
                  and 1-click STL &amp; KiCad export.
                </T>
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateTemplate(tpl.id)}
                  className="group flex flex-col gap-1.5 rounded-lg border border-border/80 bg-card/50 p-3.5 text-left transition-colors hover:border-foreground/30 hover:bg-accent/50"
                >
                  <div className="flex flex-col items-start gap-1">
                    <Badge size="sm" variant="outline">
                      {tpl.category}
                    </Badge>
                    <span className="font-medium text-sm text-foreground">{tpl.name}</span>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{tpl.description}</p>
                  <div className="mt-auto flex items-center gap-3 pt-1 font-mono text-2xs text-muted-foreground">
                    <span>
                      <T>
                        <Var>{tpl.partCount}</Var> parts
                      </T>
                    </span>
                    <span>
                      <T>
                        <Var>{tpl.connectionCount}</Var> links
                      </T>
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {props.onSendPromptToChat ? (
              <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/30 p-3.5">
                <span className="font-medium text-xs text-foreground">
                  <T>Or build from scratch with AI</T>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    gt`Build a pocket ESP32-S3 air-quality monitor with OLED, BME280, LiPo battery, USB-C, and vented enclosure, then verify it.`,
                    gt`Design a PCIe compute expansion card with ASIC, heatsink, 40mm PWM fan, and VRM buck regulator, then run ERC and thermal checks.`,
                    gt`Create a 2WD autonomous rover with dual DC motors, wheels, ultrasonic rangefinder, IMU, and 18650 battery pack.`,
                  ].map((promptText) => (
                    <Button
                      key={promptText}
                      size="xs"
                      variant="outline"
                      onClick={() => props.onSendPromptToChat?.(promptText)}
                    >
                      <BotIcon className="size-3" />
                      <span className="max-w-64 truncate">{promptText}</span>
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </ScrollArea>
      ) : (
        /* Active 3D Workbench + Collapsible Engineering Inspector */
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-[260px] flex-1 flex-col">
            <HardwareViewport
              design={design}
              simulation={liveSimulation}
              simulationRunning={simulationRunning}
              displayMode={displayMode}
              explode={explode}
              showPins={showPins}
              showGrid={showGrid}
              selectedPartId={selectedPartId}
              selectedConnectionId={selectedConnectionId}
              errorPartIds={errorPartIds}
              focusPartRequest={focusPartRequest}
              onDisplayModeChange={setDisplayMode}
              onExplodeChange={setExplode}
              onTogglePins={() => setShowPins((v) => !v)}
              onToggleGrid={() => setShowGrid((v) => !v)}
              onSelectPart={(id) => {
                setSelectedPartId(id);
                if (id) setSelectedConnectionId(null);
              }}
              onSelectConnection={(id) => {
                setSelectedConnectionId(id);
                if (id) setSelectedPartId(null);
              }}
              onInteractivePartClick={handleInteractivePartClick}
            />
          </div>

          {inspectorOpen ? (
            <div className="@container flex h-[44%] min-h-[220px] max-h-[380px] shrink-0 flex-col border-t border-border/80 bg-background">
              {/* Inspector Tab Bar */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-3 py-1.5">
                <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
                  {(
                    [
                      ["parts", gt`Parts`, LayersIcon, design.parts.length],
                      ["wiring", gt`Wiring`, CableIcon, design.connections.length],
                      ["test", gt`Test & Verify`, ShieldCheckIcon, report?.errors ?? 0],
                      ["bom", gt`BOM`, PackageIcon, report?.bom.length ?? 0],
                    ] as const
                  ).map(([tab, label, Icon, count]) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setInspectorTab(tab)}
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        inspectorTab === tab
                          ? "bg-accent text-foreground"
                          : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                      )}
                    >
                      <Icon className="size-3.5 shrink-0" />
                      <span>{label}</span>
                      <span
                        className={cn(
                          "font-mono text-3xs",
                          tab === "test" && count > 0
                            ? "text-destructive font-semibold"
                            : "opacity-65",
                        )}
                      >
                        {count}
                      </span>
                    </button>
                  ))}
                </div>

                {report ? (
                  <div className="hidden shrink-0 items-center gap-3 whitespace-nowrap font-mono text-2xs text-muted-foreground @2xl:flex">
                    <span>
                      <T>
                        <Var>{report.boundsMm.width}</Var>×<Var>{report.boundsMm.height}</Var>×
                        <Var>{report.boundsMm.depth}</Var>mm
                      </T>
                    </span>
                    <span>{`${report.totalCurrentMa}mA`}</span>
                    <span>{`${report.totalMassG}g`}</span>
                    <span>{`$${report.totalCostUsd.toFixed(2)}`}</span>
                  </div>
                ) : null}
              </div>

              {/* Tab Content */}
              <ScrollArea className="min-h-0 flex-1">
                {inspectorTab === "parts" ? (
                  <div className="flex flex-col gap-3 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="xs"
                          variant={showCatalogPicker ? "secondary" : "outline"}
                          disabled={busy}
                          onClick={() => setShowCatalogPicker((v) => !v)}
                        >
                          <PlusIcon className="size-3.5" />
                          <T>Add part</T>
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy}
                          onClick={handleAutoEnclose}
                        >
                          <BoxIcon className="size-3.5" />
                          <T>Auto-enclose</T>
                        </Button>
                      </div>
                      {activePath ? (
                        <span className="font-mono text-2xs text-muted-foreground">
                          {activePath}
                        </span>
                      ) : null}
                    </div>

                    {showCatalogPicker ? (
                      <div className="flex flex-col gap-2 rounded-lg border border-border/80 bg-muted/25 p-2.5">
                        <div className="flex flex-wrap gap-1">
                          {(Object.keys(CATEGORY_LABELS) as HardwarePartCategory[]).map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setCatalogCategory(cat)}
                              className={cn(
                                "rounded-md px-2 py-0.5 text-2xs font-medium transition-colors",
                                catalogCategory === cat
                                  ? "bg-foreground text-background"
                                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
                              )}
                            >
                              {messages(CATEGORY_LABELS[cat])}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                          {HARDWARE_CATALOG_LIST.filter((e) => e.category === catalogCategory).map(
                            (entry) => (
                              <button
                                key={entry.type}
                                type="button"
                                disabled={busy}
                                onClick={() => handleAddCatalogPart(entry.type)}
                                className="flex flex-col rounded-md border border-border/60 bg-background px-2 py-1.5 text-left transition-colors hover:border-foreground/30 hover:bg-accent/50"
                              >
                                <span className="truncate font-medium text-xs text-foreground">
                                  {entry.name}
                                </span>
                                <span className="font-mono text-3xs text-muted-foreground">
                                  <T>
                                    <Var>{entry.defaultSize[0]}</Var>×
                                    <Var>{entry.defaultSize[1]}</Var>×
                                    <Var>{entry.defaultSize[2]}</Var>mm
                                  </T>
                                </span>
                              </button>
                            ),
                          )}
                        </div>
                      </div>
                    ) : null}

                    {/* Selected part inspector card */}
                    {selectedPart ? (
                      <div className="flex flex-col gap-2 rounded-lg border border-info/40 bg-info/5 p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-xs text-foreground">
                              {selectedPart.id}
                            </span>
                            <Badge size="sm" variant="secondary">
                              {selectedPart.type}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-1">
                            {props.onSendPromptToChat ? (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() =>
                                  props.onSendPromptToChat?.(
                                    `Update part \`${selectedPart.id}\` (${selectedPart.type}) in \`${activePath}\`: `,
                                  )
                                }
                              >
                                <BotIcon className="size-3" />
                                <T>Ask AI</T>
                              </Button>
                            ) : null}
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              aria-label={gt`Delete part`}
                              onClick={() => handleDeletePart(selectedPart.id)}
                            >
                              <Trash2Icon className="size-3.5 text-destructive" />
                            </Button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {getCatalogEntry(selectedPart.type).pins.map((p) => (
                            <span
                              key={p.name}
                              className="rounded border border-border/70 bg-background px-1.5 py-0.5 font-mono text-3xs text-muted-foreground"
                            >
                              {p.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {/* Hierarchy rows */}
                    <div className="flex flex-col divide-y divide-border/50 rounded-lg border border-border/70">
                      {design.parts.map((part) => {
                        const entry = getCatalogEntry(part.type);
                        const simPart = liveSimulation?.parts[part.id];
                        const hasErr = errorPartIds.has(part.id);
                        return (
                          <div
                            key={part.id}
                            className={cn(
                              "flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs",
                              selectedPartId === part.id && "bg-accent/60",
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => focusPartIn3d(part.id)}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              <span
                                className={cn(
                                  "size-2 shrink-0 rounded-full",
                                  hasErr
                                    ? "bg-destructive"
                                    : simPart?.powered
                                      ? "bg-success"
                                      : "bg-muted-foreground/40",
                                )}
                              />
                              <span className="truncate font-mono font-medium text-foreground">
                                {part.id}
                              </span>
                              <span className="truncate text-muted-foreground">
                                {part.label ?? entry.name}
                              </span>
                            </button>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {simPart && simPart.drawMa > 0 ? (
                                <span className="font-mono text-3xs text-muted-foreground">
                                  {`${simPart.drawMa}mA`}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                aria-label={part.hidden ? gt`Show part` : gt`Hide part`}
                                onClick={() =>
                                  handleTogglePartHidden(part.id, Boolean(part.hidden))
                                }
                                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                              >
                                {part.hidden ? (
                                  <EyeOffIcon className="size-3" />
                                ) : (
                                  <EyeIcon className="size-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : inspectorTab === "wiring" ? (
                  <div className="flex flex-col gap-3 p-3">
                    {/* Quick 1-click Bus Auto-Wiring */}
                    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-muted/25 p-2">
                      <select
                        aria-label={gt`Source part`}
                        value={busFrom}
                        onChange={(e) => setBusFrom(e.target.value)}
                        className="h-7 rounded-md border border-border bg-background px-2 font-mono text-xs text-foreground"
                      >
                        <option value="">{gt`From part…`}</option>
                        {design.parts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.id}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={gt`Target part`}
                        value={busTo}
                        onChange={(e) => setBusTo(e.target.value)}
                        className="h-7 rounded-md border border-border bg-background px-2 font-mono text-xs text-foreground"
                      >
                        <option value="">{gt`To part…`}</option>
                        {design.parts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.id}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={gt`Bus protocol`}
                        value={busProtocol}
                        onChange={(e) => setBusProtocol(e.target.value as HardwareBusProtocol)}
                        className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                      >
                        {BUS_PROTOCOLS.map((proto) => (
                          <option key={proto.id} value={proto.id}>
                            {messages(proto.label)}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={busy || !busFrom || !busTo || busFrom === busTo}
                        onClick={handleConnectBus}
                      >
                        <CableIcon className="size-3" />
                        <T>Wire bus</T>
                      </Button>
                    </div>

                    {/* Crisp 2D SVG Schematic Preview */}
                    {schematicSvg ? (
                      <div className="overflow-hidden rounded-lg border border-border/70 bg-code p-2">
                        <img
                          alt={gt`2D electrical schematic`}
                          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(schematicSvg)}`}
                          className="max-h-56 w-full object-contain"
                        />
                      </div>
                    ) : null}

                    {/* Connection Netlist Table */}
                    <div className="flex flex-col divide-y divide-border/50 rounded-lg border border-border/70">
                      {design.connections.length === 0 ? (
                        <div className="p-3 text-center text-xs text-muted-foreground">
                          <T>
                            No electrical connections yet. Use Wire bus above or ask AI to connect
                            parts.
                          </T>
                        </div>
                      ) : (
                        design.connections.map((conn) => (
                          <div
                            key={conn.id}
                            className={cn(
                              "flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs",
                              selectedConnectionId === conn.id && "bg-accent/60",
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedConnectionId(conn.id);
                                setSelectedPartId(null);
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left font-mono"
                            >
                              <span className="truncate text-foreground">{conn.from}</span>
                              <span className="text-muted-foreground">→</span>
                              <span className="truncate text-foreground">{conn.to}</span>
                            </button>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {conn.net ? (
                                <Badge size="sm" variant="outline">
                                  {conn.net}
                                </Badge>
                              ) : null}
                              <button
                                type="button"
                                aria-label={gt`Remove connection`}
                                onClick={() =>
                                  void applyOps([{ op: "remove_connections", ids: [conn.id] }])
                                }
                                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                              >
                                <Trash2Icon className="size-3" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : inspectorTab === "test" ? (
                  <div className="flex flex-col gap-3 p-3">
                    {/* Interactive Live Test Bench Controls */}
                    <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/25 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-xs text-foreground">
                          <T>Interactive Test Bench</T>
                        </span>
                        <div className="flex items-center gap-2">
                          {liveSimulation ? (
                            <span className="font-mono text-2xs text-muted-foreground">
                              <T>
                                <Var>{liveSimulation.totalCurrentMa}</Var>mA ·{" "}
                                <Var>{(liveSimulation.totalPowerMw / 1000).toFixed(2)}</Var>W
                              </T>
                            </span>
                          ) : null}
                          <Button
                            size="xs"
                            variant={powerOn ? "default" : "outline"}
                            onClick={() => setPowerOn((v) => !v)}
                          >
                            <PowerIcon className="size-3" />
                            <span>{powerOn ? gt`Power ON` : gt`Power OFF`}</span>
                          </Button>
                        </div>
                      </div>

                      {/* Virtual environment sliders */}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <label className="flex flex-col gap-1 text-2xs text-muted-foreground">
                          <span className="flex justify-between font-mono">
                            <span>
                              <T>Temp</T>
                            </span>
                            <span className="text-foreground">{`${simTempC.toFixed(1)}°C`}</span>
                          </span>
                          <input
                            type="range"
                            min={-10}
                            max={85}
                            step={0.5}
                            value={simTempC}
                            onChange={(e) => setSimTempC(Number(e.target.value))}
                            className="h-1.5 w-full cursor-pointer accent-foreground"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-2xs text-muted-foreground">
                          <span className="flex justify-between font-mono">
                            <span>
                              <T>Humidity</T>
                            </span>
                            <span className="text-foreground">{`${simHumidityPct}%`}</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={simHumidityPct}
                            onChange={(e) => setSimHumidityPct(Number(e.target.value))}
                            className="h-1.5 w-full cursor-pointer accent-foreground"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-2xs text-muted-foreground">
                          <span className="flex justify-between font-mono">
                            <span>
                              <T>Distance</T>
                            </span>
                            <span className="text-foreground">{`${simDistanceCm}cm`}</span>
                          </span>
                          <input
                            type="range"
                            min={2}
                            max={150}
                            value={simDistanceCm}
                            onChange={(e) => setSimDistanceCm(Number(e.target.value))}
                            className="h-1.5 w-full cursor-pointer accent-foreground"
                          />
                        </label>
                      </div>

                      {/* Interactive hardware switches & knobs */}
                      {design.parts.some(
                        (p) =>
                          p.type === "button" ||
                          p.type === "rotary_encoder" ||
                          p.type === "potentiometer",
                      ) ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {design.parts
                            .filter((p) => p.type === "button")
                            .map((btn) => {
                              const pressed = (simInputs[btn.id] ?? 0) > 0;
                              return (
                                <Button
                                  key={btn.id}
                                  size="xs"
                                  variant={pressed ? "default" : "outline"}
                                  onClick={() => handleInteractivePartClick(btn.id)}
                                >
                                  <span>{`${btn.label ?? btn.id}: ${pressed ? "ON" : "OFF"}`}</span>
                                </Button>
                              );
                            })}
                          {design.parts
                            .filter(
                              (p) => p.type === "rotary_encoder" || p.type === "potentiometer",
                            )
                            .map((knob) => {
                              const val = simInputs[knob.id] ?? 50;
                              return (
                                <label
                                  key={knob.id}
                                  className="flex items-center gap-2 rounded-md border border-border/70 bg-background px-2 py-1 text-2xs"
                                >
                                  <span className="font-mono text-muted-foreground">{knob.id}</span>
                                  <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    value={val}
                                    onChange={(e) =>
                                      setSimInputs((prev) => ({
                                        ...prev,
                                        [knob.id]: Number(e.target.value),
                                      }))
                                    }
                                    className="h-1.5 w-20 cursor-pointer accent-foreground"
                                  />
                                  <span className="w-7 text-right font-mono">{`${val}%`}</span>
                                </label>
                              );
                            })}
                        </div>
                      ) : null}
                    </div>

                    {/* Power Rails & Battery */}
                    {report && report.rails.length > 0 ? (
                      <div className="flex flex-col gap-1.5 rounded-lg border border-border/70 p-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-foreground">
                            <T>Power Rails</T>
                          </span>
                          {report.estimatedBatteryHours !== null ? (
                            <span className="font-mono text-2xs text-success">
                              <T>
                                Est. battery: <Var>{report.estimatedBatteryHours}</Var>h
                              </T>
                            </span>
                          ) : null}
                        </div>
                        {report.rails.map((rail) => (
                          <div key={rail.rail} className="flex items-center gap-2 text-xs">
                            <span className="w-12 font-mono font-medium">{rail.rail}</span>
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn(
                                  "h-full rounded-full",
                                  rail.status === "overload" || rail.status === "unpowered"
                                    ? "bg-destructive"
                                    : rail.status === "warn"
                                      ? "bg-warning"
                                      : "bg-success",
                                )}
                                style={{ width: `${Math.min(100, rail.loadPct)}%` }}
                              />
                            </div>
                            <span className="w-28 text-right font-mono text-2xs text-muted-foreground">
                              {`${rail.drawMa} / ${rail.supplyMa}mA`}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {/* Verification Issues + Ask AI to Fix */}
                    {report ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-xs text-foreground">
                            <T>ERC, 3D Clearances &amp; Automated Tests</T>
                          </span>
                          {!report.passed && props.onSendPromptToChat ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => {
                                const errLines = report.issues
                                  .filter((i) => i.severity === "error")
                                  .map(
                                    (i) =>
                                      `- [${i.code}] ${i.message}${i.suggestedFix ? ` (${i.suggestedFix})` : ""}`,
                                  )
                                  .join("\n");
                                props.onSendPromptToChat?.(
                                  `Fix these hardware verification issues in \`${activePath}\` using hw_studio patch and re-verify until clean:\n${errLines}`,
                                );
                              }}
                            >
                              <WrenchIcon className="size-3" />
                              <T>Fix with AI</T>
                            </Button>
                          ) : null}
                        </div>

                        {report.issues.length === 0 ? (
                          <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/5 px-3 py-2 text-xs text-success">
                            <CheckCircle2Icon className="size-4 shrink-0" />
                            <span>
                              <T>
                                Zero electrical errors, zero 3D collisions, all clearances verified.
                              </T>
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            {report.issues.map((issue) => (
                              <button
                                key={issue.id}
                                type="button"
                                onClick={() => {
                                  const firstPart = issue.partIds?.[0];
                                  if (firstPart) focusPartIn3d(firstPart);
                                }}
                                className={cn(
                                  "flex flex-col gap-0.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors",
                                  issue.severity === "error"
                                    ? "border-destructive/40 bg-destructive/5 hover:bg-destructive/10"
                                    : "border-warning/40 bg-warning-surface hover:bg-warning/15",
                                )}
                              >
                                <div className="flex items-center gap-1.5 font-mono text-2xs font-semibold">
                                  <span
                                    className={
                                      issue.severity === "error"
                                        ? "text-destructive"
                                        : "text-warning-foreground"
                                    }
                                  >
                                    {issue.code}
                                  </span>
                                  <span className="text-muted-foreground">
                                    {issue.category.toUpperCase()}
                                  </span>
                                </div>
                                <span className="text-foreground">{issue.message}</span>
                                {issue.suggestedFix ? (
                                  <span className="text-2xs text-muted-foreground">
                                    {issue.suggestedFix}
                                  </span>
                                ) : null}
                              </button>
                            ))}
                          </div>
                        )}

                        {report.testResults.length > 0 ? (
                          <div className="flex flex-col divide-y divide-border/50 rounded-lg border border-border/70">
                            {report.testResults.map((test) => (
                              <div
                                key={test.id}
                                className="flex items-start justify-between gap-2 px-2.5 py-2 text-xs"
                              >
                                <div className="flex flex-col gap-0.5">
                                  <span className="font-medium text-foreground">{test.name}</span>
                                  <span className="font-mono text-2xs text-muted-foreground">
                                    {test.details.join(" · ")}
                                  </span>
                                </div>
                                <Badge
                                  size="sm"
                                  variant={test.passed ? "secondary" : "destructive"}
                                >
                                  {test.passed ? gt`PASS` : gt`FAIL`}
                                </Badge>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  /* BOM & Exports Tab */
                  <div className="flex flex-col gap-3 p-3">
                    {report ? (
                      <>
                        <div className="grid grid-cols-3 gap-2">
                          <div className="rounded-lg border border-border/70 p-2">
                            <div className="text-3xs text-muted-foreground">
                              <T>Dimensions</T>
                            </div>
                            <div className="font-mono font-semibold text-xs text-foreground">
                              <T>
                                <Var>{report.boundsMm.width}</Var>×
                                <Var>{report.boundsMm.height}</Var>×
                                <Var>{report.boundsMm.depth}</Var>mm
                              </T>
                            </div>
                          </div>
                          <div className="rounded-lg border border-border/70 p-2">
                            <div className="text-3xs text-muted-foreground">
                              <T>Total Mass</T>
                            </div>
                            <div className="font-mono font-semibold text-xs text-foreground">
                              {`${report.totalMassG}g`}
                            </div>
                          </div>
                          <div className="rounded-lg border border-border/70 p-2">
                            <div className="text-3xs text-muted-foreground">
                              <T>Est. BOM Cost</T>
                            </div>
                            <div className="font-mono font-semibold text-xs text-foreground">
                              {`$${report.totalCostUsd.toFixed(2)}`}
                            </div>
                          </div>
                        </div>

                        <div className="overflow-x-auto rounded-lg border border-border/70">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-border/70 bg-muted/40 text-2xs text-muted-foreground">
                              <tr>
                                <th className="px-2.5 py-1.5 font-medium">
                                  <T>Component</T>
                                </th>
                                <th className="px-2 py-1.5 font-medium">
                                  <T>Qty</T>
                                </th>
                                <th className="px-2 py-1.5 font-medium">
                                  <T>Mass</T>
                                </th>
                                <th className="px-2.5 py-1.5 text-right font-medium">
                                  <T>Est. Cost</T>
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                              {report.bom.map((row) => (
                                <tr key={row.type}>
                                  <td className="px-2.5 py-1.5">
                                    <div className="font-medium text-foreground">{row.label}</div>
                                    <div className="font-mono text-3xs text-muted-foreground">
                                      {row.partIds.join(", ")}
                                    </div>
                                  </td>
                                  <td className="px-2 py-1.5 font-mono">{row.qty}</td>
                                  <td className="px-2 py-1.5 font-mono text-muted-foreground">
                                    {`${row.totalMassG}g`}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-mono">
                                    {`$${row.totalCostUsd.toFixed(2)}`}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ) : null}
                  </div>
                )}
              </ScrollArea>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
