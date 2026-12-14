import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthEnvironmentMaintainScope,
  AuthStandardClientScopes,
  EMPTY_REMOTE_TUNNEL_SNAPSHOT,
  type AdvertisedEndpoint,
  type EnvironmentId,
  type RelayClientInstallProgressStage,
} from "@t3tools/contracts";
import { setPairingTokenOnUrl } from "@t3tools/shared/remote";
import { useNavigate } from "@tanstack/react-router";
import { AsyncResult } from "effect/reactivity";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  KeyRoundIcon,
  QrCodeIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
  WifiIcon,
} from "lucide-react";
import { useState } from "react";

import { isElectron } from "~/env";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { trackFeatureUsage } from "~/lib/usageTracker";
import { readLocalApi } from "~/localApi";
import { authEnvironment } from "~/state/auth";
import {
  desktopNetworkAccessStateAtom,
  refreshDesktopNetworkAccessState,
} from "~/state/desktopNetworkAccess";
import { useEnvironment, usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { useEnvironmentScope, useEnvironmentSessionState } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { QRCodeSvg } from "../ui/qr-code";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { ANYWHERE_ACCESS_AVAILABLE } from "./anywhereAccess";
import { stackedThreadToast, toastManager } from "../ui/toast";

const QUICK_TUNNEL_ENDPOINT_ID = "remote-quick-tunnel";

interface RemoteEndpointCandidate {
  readonly id: string;
  readonly label: string;
  readonly httpBaseUrl: string;
  readonly reachability: AdvertisedEndpoint["reachability"];
  readonly isQuickTunnel?: boolean;
}

function buildRemoteUrl(
  candidate: RemoteEndpointCandidate,
  pairingCredential: string | null,
): string {
  try {
    const url = new URL(candidate.httpBaseUrl);
    if (candidate.isQuickTunnel) {
      if (pairingCredential) {
        return setPairingTokenOnUrl(url, pairingCredential).toString();
      }
      url.search = "";
      url.hash = "";
      return url.toString();
    }
    if (pairingCredential) {
      url.pathname = "/pair";
      url.searchParams.set("next", "/remote");
      return setPairingTokenOnUrl(url, pairingCredential).toString();
    }
    url.pathname = "/remote";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return candidate.isQuickTunnel
      ? candidate.httpBaseUrl
      : `${candidate.httpBaseUrl.replace(/\/$/, "")}/remote`;
  }
}

function displayRemoteUrl(candidate: RemoteEndpointCandidate | null): string {
  if (!candidate) return "";
  return candidate.isQuickTunnel ? candidate.httpBaseUrl : `${candidate.httpBaseUrl}/remote`;
}

function endpointRank(candidate: RemoteEndpointCandidate): number {
  if (candidate.isQuickTunnel) return -1;
  switch (candidate.reachability) {
    case "public":
      return 0;
    case "private-network":
      return 1;
    case "lan":
      return 2;
    case "loopback":
      return 3;
  }
}

export function RemotePwaLauncherDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly environmentId?: EnvironmentId | null;
}) {
  const gt = useGT();
  const resolveMessage = useMessages();
  const navigate = useNavigate();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const targetEnvironmentId = props.environmentId ?? primaryEnvironmentId;
  const environment = useEnvironment(targetEnvironmentId);
  const session = useEnvironmentSessionState(targetEnvironmentId);
  const canReadAccess = useEnvironmentScope(targetEnvironmentId, AuthAccessReadScope);
  const canWriteAccess = useEnvironmentScope(targetEnvironmentId, AuthAccessWriteScope);
  const canMaintain = useEnvironmentScope(targetEnvironmentId, AuthEnvironmentMaintainScope);
  const desktopBridge = typeof window !== "undefined" ? window.desktopBridge : undefined;
  const desktopNetworkResult = useAtomValue(desktopNetworkAccessStateAtom);
  const desktopNetwork = AsyncResult.isSuccess(desktopNetworkResult)
    ? desktopNetworkResult.value
    : null;

  const remoteTunnelQuery = useEnvironmentQuery(
    props.open && canReadAccess && targetEnvironmentId !== null
      ? authEnvironment.remoteTunnel({
          environmentId: targetEnvironmentId,
          input: null,
        })
      : null,
    resolveMessage,
  );
  const remoteTunnel = remoteTunnelQuery.data ?? EMPTY_REMOTE_TUNNEL_SNAPSHOT;

  const accessChangesQuery = useEnvironmentQuery(
    props.open && canReadAccess && targetEnvironmentId !== null
      ? authEnvironment.accessChanges({
          environmentId: targetEnvironmentId,
          input: null,
        })
      : null,
    resolveMessage,
  );
  const remoteClientCount =
    accessChangesQuery.data?.type === "snapshot"
      ? accessChangesQuery.data.payload.clientSessions.filter(
          (entry) => entry.connected && !entry.current,
        ).length
      : 0;

  const createPairingCredential = useAtomCommand(authEnvironment.createPairingCredential, {
    reportFailure: false,
  });
  const startRemoteTunnel = useAtomCommand(authEnvironment.startRemoteTunnel, {
    reportFailure: false,
  });
  const stopRemoteTunnel = useAtomCommand(authEnvironment.stopRemoteTunnel, {
    reportFailure: false,
  });

  const [selectedEndpointId, setSelectedEndpointId] = useState<string | null>(null);
  const [pairingCredential, setPairingCredential] = useState<string | null>(null);
  const [creatingPair, setCreatingPair] = useState(false);
  const [togglingTunnel, setTogglingTunnel] = useState(false);
  const [enablingLan, setEnablingLan] = useState(false);

  const { copyToClipboard, isCopied } = useCopyToClipboard({
    onError: () => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not copy link`,
        }),
      );
    },
  });

  const candidates: RemoteEndpointCandidate[] = [];
  const seenUrls = new Set<string>();
  const addCandidate = (candidate: RemoteEndpointCandidate) => {
    const normalized = candidate.httpBaseUrl.replace(/\/$/, "");
    if (seenUrls.has(normalized)) return;
    seenUrls.add(normalized);
    candidates.push({ ...candidate, httpBaseUrl: normalized });
  };

  if (remoteTunnel.status === "running" && remoteTunnel.publicUrl) {
    addCandidate({
      id: QUICK_TUNNEL_ENDPOINT_ID,
      label: gt`ADCode Remote (Anywhere)`,
      httpBaseUrl: remoteTunnel.publicUrl,
      reachability: "public",
      isQuickTunnel: true,
    });
  }

  for (const endpoint of desktopNetwork?.advertisedEndpoints ?? []) {
    if (endpoint.status === "unavailable") continue;
    addCandidate({
      id: endpoint.id,
      label: endpoint.label,
      httpBaseUrl: endpoint.httpBaseUrl,
      reachability: endpoint.reachability,
    });
  }

  if (typeof window !== "undefined" && window.location.origin.startsWith("http")) {
    const host = window.location.hostname;
    const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
    addCandidate({
      id: "current-origin",
      label: isLoopback ? gt`This device (localhost)` : gt`Current host`,
      httpBaseUrl: window.location.origin,
      reachability: isLoopback ? "loopback" : "lan",
    });
  }

  candidates.sort((a, b) => endpointRank(a) - endpointRank(b));

  const activeEndpoint =
    candidates.find((candidate) => candidate.id === selectedEndpointId) ?? candidates[0] ?? null;

  const remoteUrl = activeEndpoint ? buildRemoteUrl(activeEndpoint, pairingCredential) : null;
  const isLoopbackOnly = activeEndpoint?.reachability === "loopback";
  const isTunnelBusy =
    togglingTunnel || remoteTunnel.status === "installing" || remoteTunnel.status === "starting";
  const isTunnelRunning = remoteTunnel.status === "running" && remoteTunnel.publicUrl !== null;

  const sessionScopes = session.data?.scopes ?? [];
  const canCreatePairing =
    targetEnvironmentId !== null && sessionScopes.includes(AuthAccessWriteScope);
  const canEnableDesktopLan =
    Boolean(desktopBridge) &&
    targetEnvironmentId !== null &&
    targetEnvironmentId === primaryEnvironmentId &&
    canMaintain &&
    desktopNetwork?.serverExposureState?.mode !== "network-accessible";

  const describeInstallStage = (stage: RelayClientInstallProgressStage | null): string => {
    switch (stage) {
      case "downloading":
        return gt`Downloading secure tunnel client…`;
      case "verifying":
        return gt`Verifying tunnel client checksum…`;
      case "installing":
      case "validating":
      case "activating":
        return gt`Setting up tunnel client…`;
      default:
        return gt`Preparing tunnel client…`;
    }
  };

  const mintPairingCredential = async (silentSuccess = false): Promise<string | null> => {
    if (!targetEnvironmentId || !canCreatePairing) return null;
    const grantedScopes = AuthStandardClientScopes.filter((scope) => sessionScopes.includes(scope));
    if (grantedScopes.length === 0) return null;

    setCreatingPair(true);
    trackFeatureUsage("remote.qr_generate_pairing", "remote");
    const result = await createPairingCredential({
      environmentId: targetEnvironmentId,
      input: {
        // oxlint-disable-next-line t3code/no-untranslated-copy -- product name stays English
        label: "ADCode Remote PWA",
        scopes: grantedScopes,
      },
    });
    setCreatingPair(false);

    if (result._tag === "Success") {
      setPairingCredential(result.value.credential);
      if (!silentSuccess) {
        toastManager.add(
          stackedThreadToast({
            type: "success",
            title: gt`One-time phone pairing QR ready`,
          }),
        );
      }
      return result.value.credential;
    }

    if (!isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not generate pairing link`,
          description: thrownErrorMessage(error, resolveMessage) ?? String(error),
        }),
      );
    }
    return null;
  };

  const handleToggleAnywhereTunnel = async (enabled: boolean) => {
    if (!targetEnvironmentId || !canWriteAccess || isTunnelBusy) return;
    setTogglingTunnel(true);
    trackFeatureUsage(enabled ? "remote.tunnel_enable" : "remote.tunnel_disable", "remote");

    if (enabled) {
      const result = await startRemoteTunnel({
        environmentId: targetEnvironmentId,
        input: {},
      });
      setTogglingTunnel(false);
      if (result._tag === "Success" && result.value.publicUrl) {
        setSelectedEndpointId(QUICK_TUNNEL_ENDPOINT_ID);
        if (!pairingCredential && canCreatePairing) {
          await mintPairingCredential(true);
        }
        toastManager.add(
          stackedThreadToast({
            type: "success",
            title: gt`Anywhere HTTPS access is live`,
            description: gt`Scan the QR code from your phone on cellular or any Wi-Fi.`,
          }),
        );
        return;
      }
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Could not start Anywhere HTTPS tunnel`,
            description: thrownErrorMessage(error, resolveMessage) ?? String(error),
          }),
        );
      }
      return;
    }

    const result = await stopRemoteTunnel({
      environmentId: targetEnvironmentId,
      input: {},
    });
    setTogglingTunnel(false);
    if (result._tag === "Success") {
      if (selectedEndpointId === QUICK_TUNNEL_ENDPOINT_ID) {
        setSelectedEndpointId(null);
      }
      toastManager.add(
        stackedThreadToast({
          type: "info",
          title: gt`Anywhere HTTPS access turned off`,
        }),
      );
      return;
    }
    if (!isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not stop tunnel`,
          description: thrownErrorMessage(error, resolveMessage) ?? String(error),
        }),
      );
    }
  };

  const handleEnableDesktopLan = async () => {
    if (!desktopBridge || enablingLan) return;
    setEnablingLan(true);
    trackFeatureUsage("remote.enable_lan", "remote");
    try {
      await desktopBridge.setServerExposureMode("network-accessible");
      refreshDesktopNetworkAccessState();
      toastManager.add(
        stackedThreadToast({
          type: "success",
          title: gt`Local Wi-Fi access enabled`,
        }),
      );
    } catch (error) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not enable local Wi-Fi access`,
          description:
            error instanceof Error
              ? (thrownErrorMessage(error, resolveMessage) ?? error.message)
              : String(error),
        }),
      );
    }
    setEnablingLan(false);
  };

  const handleOpenRemoteHere = () => {
    trackFeatureUsage("remote.open_pwa", "remote");
    props.onOpenChange(false);
    if (isElectron && activeEndpoint) {
      const url = buildRemoteUrl(activeEndpoint, pairingCredential);
      const api = readLocalApi();
      if (api) {
        void api.shell.openExternal(url);
        return;
      }
    }
    void navigate({ to: "/remote" });
  };

  const handleOpenAccessSettings = () => {
    props.onOpenChange(false);
    void navigate({ to: "/settings/access" });
  };

  const reachabilityBadgeLabel = (() => {
    if (!activeEndpoint) return null;
    if (activeEndpoint.isQuickTunnel || activeEndpoint.reachability === "public") {
      return gt`Works anywhere (4G/5G & Wi-Fi)`;
    }
    if (activeEndpoint.reachability === "private-network") {
      return gt`Works anywhere over Tailscale`;
    }
    if (activeEndpoint.reachability === "lan") {
      return gt`Same Wi-Fi network`;
    }
    return gt`Localhost only`;
  })();

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) {
          setPairingCredential(null);
        }
        props.onOpenChange(open);
      }}
    >
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SmartphoneIcon aria-hidden className="size-4 text-muted-foreground" />
              <DialogTitle>
                <T>Phone Remote Control</T>
              </DialogTitle>
            </div>
            {remoteClientCount > 0 ? (
              <Badge variant="success" size="sm">
                <T>
                  <Var>{remoteClientCount}</Var> connected
                </T>
              </Badge>
            ) : null}
          </div>
          <DialogDescription>
            <T>
              Control agents, approve prompts, and stop background processes on{" "}
              <Var>{environment?.label ?? gt`this computer`}</Var> from your phone while you are
              away.
            </T>
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="flex flex-col gap-3.5">
            {ANYWHERE_ACCESS_AVAILABLE && canReadAccess ? (
              <div className="rounded-2xl border border-border/75 bg-card/80 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <GlobeIcon
                        aria-hidden
                        className={
                          isTunnelRunning
                            ? "size-3.5 shrink-0 text-success"
                            : "size-3.5 shrink-0 text-muted-foreground"
                        }
                      />
                      <span className="text-xs font-semibold text-foreground">
                        <T>Anywhere access (away from device)</T>
                      </span>
                      {isTunnelRunning ? (
                        <Badge variant="success" size="sm">
                          <T>Live</T>
                        </Badge>
                      ) : isTunnelBusy ? (
                        <Badge variant="outline" size="sm">
                          <Spinner aria-hidden size="xs" />
                          <T>Connecting</T>
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-2xs leading-relaxed text-muted-foreground">
                      {remoteTunnel.status === "installing" ? (
                        describeInstallStage(remoteTunnel.installStage)
                      ) : remoteTunnel.status === "starting" ? (
                        <T>Opening encrypted HTTPS tunnel…</T>
                      ) : isTunnelRunning ? (
                        <T>
                          Encrypted HTTPS tunnel is active. Works on mobile data (4G/5G) and any
                          Wi-Fi.
                        </T>
                      ) : (
                        <T>
                          Turn on to reach this computer from cellular data or any Wi-Fi without
                          router setup or accounts.
                        </T>
                      )}
                    </p>
                    {remoteTunnel.error ? (
                      <p className="mt-1.5 text-2xs text-destructive">{remoteTunnel.error}</p>
                    ) : null}
                  </div>
                  <Switch
                    checked={isTunnelRunning || isTunnelBusy}
                    disabled={!canWriteAccess || isTunnelBusy}
                    onCheckedChange={(checked) => void handleToggleAnywhereTunnel(checked)}
                    aria-label={gt`Enable anywhere HTTPS access`}
                  />
                </div>
              </div>
            ) : null}

            {candidates.length > 1 ? (
              <div className="flex flex-wrap gap-1.5">
                {candidates.map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => setSelectedEndpointId(candidate.id)}
                    className={
                      candidate.id === activeEndpoint?.id
                        ? "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-accent px-2.5 py-1 text-xs font-medium text-foreground"
                        : "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border/60 bg-transparent px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                    }
                  >
                    {candidate.isQuickTunnel || candidate.reachability === "public" ? (
                      <GlobeIcon aria-hidden className="size-3" />
                    ) : (
                      <WifiIcon aria-hidden className="size-3" />
                    )}
                    <span>{candidate.label}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {remoteUrl ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-border/70 bg-muted/25 p-4">
                {isLoopbackOnly ? (
                  <div className="flex flex-col items-center gap-2.5 py-2 text-center">
                    <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-warning/15 text-warning">
                      <SmartphoneIcon aria-hidden className="size-5" />
                    </span>
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-foreground">
                        <T>Ready to connect your phone</T>
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {ANYWHERE_ACCESS_AVAILABLE ? (
                          <T>
                            Turn on Anywhere access above to generate a secure HTTPS QR code that
                            works over 4G/5G and away from home.
                          </T>
                        ) : (
                          <T>
                            Turn on Same Wi-Fi access to get a QR code your phone can scan on this
                            network.
                          </T>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {ANYWHERE_ACCESS_AVAILABLE && canWriteAccess ? (
                        <Button
                          size="sm"
                          disabled={isTunnelBusy}
                          onClick={() => void handleToggleAnywhereTunnel(true)}
                        >
                          {isTunnelBusy ? (
                            <Spinner aria-hidden size="xs" />
                          ) : (
                            <GlobeIcon aria-hidden className="size-3.5" />
                          )}
                          <T>Enable Anywhere Access</T>
                        </Button>
                      ) : null}
                      {canEnableDesktopLan ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={enablingLan}
                          onClick={() => void handleEnableDesktopLan()}
                        >
                          {enablingLan ? (
                            <Spinner aria-hidden size="xs" />
                          ) : (
                            <WifiIcon aria-hidden className="size-3.5" />
                          )}
                          <T>Same Wi-Fi only</T>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl bg-white p-3 shadow-xs">
                      <QRCodeSvg
                        value={remoteUrl}
                        size={172}
                        level="M"
                        marginSize={1}
                        title={gt`ADCode Remote PWA QR code`}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {pairingCredential ? (
                        <Badge variant="success" size="sm">
                          <KeyRoundIcon aria-hidden className="size-3" />
                          <T>One-time pairing included</T>
                        </Badge>
                      ) : (
                        <Badge variant="outline" size="sm">
                          <QrCodeIcon aria-hidden className="size-3" />
                          <T>Direct Remote PWA URL</T>
                        </Badge>
                      )}
                      {reachabilityBadgeLabel ? (
                        <Badge
                          variant={
                            activeEndpoint?.reachability === "public" ||
                            activeEndpoint?.reachability === "private-network"
                              ? "info"
                              : "outline"
                          }
                          size="sm"
                        >
                          {reachabilityBadgeLabel}
                        </Badge>
                      ) : null}
                    </div>

                    <p className="w-full truncate rounded-lg border border-border/60 bg-background/70 px-2.5 py-1.5 text-center font-mono text-2xs text-muted-foreground select-all">
                      {displayRemoteUrl(activeEndpoint)}
                    </p>

                    <div className="flex w-full items-start gap-2 rounded-xl border border-border/50 bg-background/60 px-3 py-2 text-2xs text-muted-foreground">
                      <ShieldCheckIcon
                        aria-hidden
                        className="mt-0.5 size-3.5 shrink-0 text-success"
                      />
                      <span>
                        <T>
                          1. Scan with your phone camera · 2. Auto-pairs &amp; opens Remote Control
                          · 3. Tap Install or Add to Home Screen.
                        </T>
                      </span>
                    </div>
                  </>
                )}
              </div>
            ) : null}

            {!isLoopbackOnly ? (
              <div className="flex flex-wrap items-center gap-2">
                {canCreatePairing ? (
                  <Button
                    size="sm"
                    variant={pairingCredential ? "outline" : "default"}
                    disabled={creatingPair}
                    onClick={() => void mintPairingCredential(false)}
                  >
                    {creatingPair ? (
                      <Spinner aria-hidden size="xs" />
                    ) : pairingCredential ? (
                      <RefreshCwIcon aria-hidden className="size-3.5" />
                    ) : (
                      <KeyRoundIcon aria-hidden className="size-3.5" />
                    )}
                    {pairingCredential ? (
                      <T>New pairing QR</T>
                    ) : (
                      <T>Include one-time phone pairing</T>
                    )}
                  </Button>
                ) : null}

                {remoteUrl ? (
                  <Button size="sm" variant="outline" onClick={() => copyToClipboard(remoteUrl)}>
                    {isCopied ? (
                      <CheckIcon aria-hidden className="size-3.5 text-success" />
                    ) : (
                      <CopyIcon aria-hidden className="size-3.5" />
                    )}
                    {isCopied ? <T>Copied</T> : <T>Copy phone link</T>}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </DialogPanel>

        <DialogFooter>
          <Button variant="ghost" size="sm" className="mr-auto" onClick={handleOpenAccessSettings}>
            <T>Sharing &amp; Access</T>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => props.onOpenChange(false)}>
            <T>Close</T>
          </Button>
          <Button variant="outline" size="sm" onClick={handleOpenRemoteHere}>
            <ExternalLinkIcon aria-hidden className="size-3.5" />
            <T>Open Remote PWA</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
