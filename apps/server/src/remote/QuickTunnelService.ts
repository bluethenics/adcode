import {
  EMPTY_REMOTE_TUNNEL_SNAPSHOT,
  IsoDateTime,
  RemoteTunnelOperationError,
  type RemoteTunnelSnapshot,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as RelayClient from "@t3tools/shared/relayClient";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ServerConfig from "../config.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as ManagedLimits from "../policy/managedLimits.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";

const DEFAULT_ADCODE_REMOTE_ORIGIN = "https://adcode.bluethenics.com";
const QUICK_TUNNEL_URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/iu;
const QUICK_TUNNEL_STARTUP_TIMEOUT = Duration.seconds(35);
const QUICK_TUNNEL_FORCE_KILL_AFTER = Duration.seconds(5);
const REMOTE_BROKER_REQUEST_TIMEOUT = Duration.seconds(15);
const REMOTE_TUNNEL_HEARTBEAT_INTERVAL = Duration.minutes(10);

const RegisterTunnelResponseSchema = Schema.Struct({
  code: Schema.String,
  publicUrl: Schema.String,
  manageToken: Schema.String,
  expiresAt: Schema.String,
});

export interface QuickTunnelServiceShape {
  readonly getStatus: Effect.Effect<RemoteTunnelSnapshot>;
  readonly subscribe: Stream.Stream<RemoteTunnelSnapshot>;
  readonly start: Effect.Effect<RemoteTunnelSnapshot, RemoteTunnelOperationError>;
  readonly stop: Effect.Effect<RemoteTunnelSnapshot>;
}

export class QuickTunnelService extends Context.Service<
  QuickTunnelService,
  QuickTunnelServiceShape
>()("adcode-studio/remote/QuickTunnelService") {}

interface ActiveQuickTunnel {
  readonly id: number;
  readonly child: ChildProcessSpawner.ChildProcessHandle;
  readonly scope: Scope.Closeable;
  readonly code: string;
  readonly publicUrl: string;
  readonly manageToken: string;
  readonly brokerOrigin: string;
}

export function extractQuickTunnelUrl(line: string): string | null {
  const match = QUICK_TUNNEL_URL_PATTERN.exec(line);
  return match ? match[0].toLowerCase() : null;
}

export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const serverEnvironment = yield* ServerEnvironment.ServerEnvironmentIdentity;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const relayClient = yield* RelayClient.RelayClient;
  const managedPolicy = yield* ManagedPolicy.ManagedPolicy;
  const httpClient = HttpClient.withScope(yield* HttpClient.HttpClient);
  const env = yield* HostProcess.Environment;

  const configuredBrokerOrigin = yield* Config.String("ADCODE_REMOTE_ORIGIN").pipe(
    Config.option,
    Effect.orElseSucceed(() => Option.none<string>()),
  );
  const brokerOrigin = Option.getOrElse(configuredBrokerOrigin, () => DEFAULT_ADCODE_REMOTE_ORIGIN)
    .trim()
    .replace(/\/+$/, "");

  const stateRef = yield* Ref.make<RemoteTunnelSnapshot>(EMPTY_REMOTE_TUNNEL_SNAPSHOT);
  const activeRef = yield* Ref.make<ActiveQuickTunnel | null>(null);
  const updates = yield* PubSub.unbounded<RemoteTunnelSnapshot>();
  const semaphore = yield* Semaphore.make(1);
  let nextTunnelId = 1;

  const setState = (next: RemoteTunnelSnapshot) =>
    Ref.set(stateRef, next).pipe(Effect.andThen(PubSub.publish(updates, next)), Effect.as(next));

  const revokeRegistration = (origin: string, code: string, manageToken: string) =>
    httpClient
      .execute(
        HttpClientRequest.delete(`${origin}/v1/remote-tunnels/${encodeURIComponent(code)}`).pipe(
          HttpClientRequest.bearerToken(manageToken),
        ),
      )
      .pipe(
        Effect.scoped,
        Effect.timeoutOption(REMOTE_BROKER_REQUEST_TIMEOUT),
        Effect.ignoreCause,
      );

  const heartbeatRegistration = (origin: string, code: string, manageToken: string) =>
    httpClient
      .execute(
        HttpClientRequest.post(
          `${origin}/v1/remote-tunnels/${encodeURIComponent(code)}/heartbeat`,
        ).pipe(HttpClientRequest.bearerToken(manageToken)),
      )
      .pipe(
        Effect.scoped,
        Effect.timeoutOption(REMOTE_BROKER_REQUEST_TIMEOUT),
        Effect.ignoreCause,
      );

  const isRemoteTunnelOperationError = Schema.is(RemoteTunnelOperationError);

  const registerWithAdcodeDb = Effect.fn("QuickTunnelService.registerWithAdcodeDb")(function* (
    upstreamUrl: string,
  ) {
    const environmentId = yield* serverEnvironment.getEnvironmentId;
    const machineLabel = (env.COMPUTERNAME ?? env.HOSTNAME ?? "").trim() || undefined;
    const request = HttpClientRequest.post(`${brokerOrigin}/v1/remote-tunnels`).pipe(
      HttpClientRequest.bodyJsonUnsafe({
        environmentId,
        ...(machineLabel ? { machineLabel } : {}),
        upstreamUrl,
      }),
    );

    return yield* Effect.gen(function* () {
      const response = yield* httpClient.execute(request);
      if (response.status >= 200 && response.status < 300) {
        return yield* HttpClientResponse.schemaBodyJson(RegisterTunnelResponseSchema)(response);
      }
      const detail = yield* response.text.pipe(Effect.orElseSucceed(() => ""));
      return yield* new RemoteTunnelOperationError({
        message:
          response.status === 404
            ? `ADCode remote gateway (${brokerOrigin}/v1/remote-tunnels) is not deployed yet. Apply the remote_tunnels Supabase migration and deploy the ADCode website Worker.`
            : `Could not register remote link on ${brokerOrigin} (HTTP ${response.status})${detail ? `: ${detail.slice(0, 160)}` : ""}`,
      });
    }).pipe(
      Effect.scoped,
      Effect.timeout(REMOTE_BROKER_REQUEST_TIMEOUT),
      Effect.mapError((cause) =>
        isRemoteTunnelOperationError(cause)
          ? cause
          : new RemoteTunnelOperationError({
              message: `Could not reach ADCode remote gateway at ${brokerOrigin}: ${String(cause)}`,
            }),
      ),
    );
  });

  const stopActive = Effect.gen(function* () {
    const active = yield* Ref.getAndSet(activeRef, null);
    if (!active) return;
    yield* revokeRegistration(active.brokerOrigin, active.code, active.manageToken);
    yield* Scope.close(active.scope, Exit.void).pipe(
      Effect.tap(() =>
        Effect.logInfo("Quick remote tunnel stopped", {
          pid: Number(active.child.pid),
          code: active.code,
          publicUrl: active.publicUrl,
        }),
      ),
      Effect.ignore,
    );
  });

  yield* Effect.addFinalizer(() => stopActive);

  const resolveTargetUrl = () => {
    if (config.staticDir) {
      return `http://127.0.0.1:${config.port}`;
    }
    if (config.devUrl) {
      return config.devUrl.origin;
    }
    return `http://127.0.0.1:${config.port}`;
  };

  const startLocked = Effect.fn("QuickTunnelService.start")(function* () {
    if (!ManagedLimits.allowsRemoteClients(managedPolicy)) {
      return yield* new RemoteTunnelOperationError({
        message: "Remote access is disabled by your organization policy.",
      });
    }

    const existing = yield* Ref.get(activeRef);
    if (existing) {
      const running = yield* existing.child.isRunning.pipe(Effect.orElseSucceed(() => false));
      if (running) {
        return yield* Ref.get(stateRef);
      }
      yield* stopActive;
    }

    let resolved = yield* relayClient.resolve;
    if (resolved.status === "unsupported") {
      const message = `Remote tunnel client is not supported on ${resolved.platform}-${resolved.arch}.`;
      yield* setState({
        ...EMPTY_REMOTE_TUNNEL_SNAPSHOT,
        status: "error",
        error: message,
      });
      return yield* new RemoteTunnelOperationError({ message });
    }

    if (resolved.status === "missing") {
      yield* setState({
        status: "installing",
        code: null,
        publicUrl: null,
        installStage: "checking",
        startedAt: null,
        error: null,
      });
      const installed = yield* relayClient
        .installWithProgress((event) => {
          if (event.type !== "progress") return Effect.void;
          return setState({
            status: "installing",
            code: null,
            publicUrl: null,
            installStage: event.stage,
            startedAt: null,
            error: null,
          }).pipe(Effect.asVoid);
        })
        .pipe(
          Effect.catchTags({
            RelayClientInstallError: (error) =>
              setState({
                ...EMPTY_REMOTE_TUNNEL_SNAPSHOT,
                status: "error",
                error: error.message,
              }).pipe(
                Effect.andThen(
                  Effect.fail(new RemoteTunnelOperationError({ message: error.message })),
                ),
              ),
          }),
        );
      resolved = installed;
    }

    yield* setState({
      status: "starting",
      code: null,
      publicUrl: null,
      installStage: null,
      startedAt: null,
      error: null,
    });

    const targetUrl = resolveTargetUrl();
    const tunnelScope = yield* Scope.make("sequential");
    const tunnelId = nextTunnelId++;
    const urlDeferred = yield* Deferred.make<string, RemoteTunnelOperationError>();

    const child = yield* spawner
      .spawn(
        ChildProcess.make(
          resolved.executablePath,
          [
            "tunnel",
            "--no-autoupdate",
            "--loglevel",
            "info",
            "--metrics",
            "127.0.0.1:0",
            "--url",
            targetUrl,
          ],
          {
            detached: false,
            forceKillAfter: QUICK_TUNNEL_FORCE_KILL_AFTER,
            env,
            shell: false,
            stdout: "pipe",
            stderr: "pipe",
          },
        ),
      )
      .pipe(
        Effect.provideService(Scope.Scope, tunnelScope),
        Effect.catch((cause) =>
          Scope.close(tunnelScope, Exit.void).pipe(
            Effect.ignore,
            Effect.andThen(
              setState({
                ...EMPTY_REMOTE_TUNNEL_SNAPSHOT,
                status: "error",
                error: `Could not launch remote tunnel: ${String(cause)}`,
              }),
            ),
            Effect.andThen(
              Effect.fail(
                new RemoteTunnelOperationError({
                  message: `Could not launch remote tunnel: ${String(cause)}`,
                }),
              ),
            ),
          ),
        ),
      );

    let lastDiagnosticLine: string | null = null;
    const observeOutput = child.all.pipe(
      Stream.decodeText(),
      Stream.splitLines,
      Stream.map((line) => line.trim()),
      Stream.filter((line) => line.length > 0),
      Stream.runForEach((line) => {
        const extracted = extractQuickTunnelUrl(line);
        if (extracted) {
          return Deferred.succeed(urlDeferred, extracted).pipe(Effect.asVoid);
        }
        if (/\b(?:ERR|FTL|error)\b/iu.test(line)) {
          lastDiagnosticLine = line;
        }
        return Effect.void;
      }),
      Effect.ignoreCause,
    );

    const watchExit = Effect.gen(function* () {
      const exitCode = yield* Effect.result(child.exitCode);
      const code = exitCode._tag === "Success" ? Number(exitCode.success) : null;
      const reason =
        lastDiagnosticLine ??
        (code !== null
          ? `Remote tunnel exited unexpectedly (code ${code}).`
          : "Remote tunnel exited unexpectedly.");
      yield* Deferred.fail(urlDeferred, new RemoteTunnelOperationError({ message: reason })).pipe(
        Effect.ignore,
      );
      const currentActive = yield* Ref.get(activeRef);
      if (currentActive?.id !== tunnelId) {
        return;
      }
      yield* Ref.set(activeRef, null);
      yield* revokeRegistration(
        currentActive.brokerOrigin,
        currentActive.code,
        currentActive.manageToken,
      );
      yield* Scope.close(tunnelScope, Exit.void).pipe(Effect.ignore);
      yield* setState({
        ...EMPTY_REMOTE_TUNNEL_SNAPSHOT,
        status: "error",
        error: "Remote tunnel disconnected. Turn it on again to reconnect from your phone.",
      });
    });

    yield* Effect.forkIn(observeOutput, tunnelScope);
    yield* Effect.forkIn(watchExit, tunnelScope);

    const upstreamUrlResult = yield* Deferred.await(urlDeferred).pipe(
      Effect.timeoutOption(QUICK_TUNNEL_STARTUP_TIMEOUT),
      Effect.onInterrupt(() =>
        Scope.close(tunnelScope, Exit.void).pipe(
          Effect.ignore,
          Effect.andThen(setState(EMPTY_REMOTE_TUNNEL_SNAPSHOT)),
        ),
      ),
      Effect.result,
    );

    if (upstreamUrlResult._tag === "Failure") {
      yield* Scope.close(tunnelScope, Exit.void).pipe(Effect.ignore);
      const message = upstreamUrlResult.failure.message;
      yield* setState({
        ...EMPTY_REMOTE_TUNNEL_SNAPSHOT,
        status: "error",
        error: message,
      });
      return yield* new RemoteTunnelOperationError({ message });
    }

    if (Option.isNone(upstreamUrlResult.success)) {
      yield* Scope.close(tunnelScope, Exit.void).pipe(Effect.ignore);
      const message =
        "Timed out waiting for the remote HTTPS tunnel. Check your internet connection and try again.";
      yield* setState({
        ...EMPTY_REMOTE_TUNNEL_SNAPSHOT,
        status: "error",
        error: message,
      });
      return yield* new RemoteTunnelOperationError({ message });
    }

    const upstreamUrl = upstreamUrlResult.success.value;
    const registrationResult = yield* registerWithAdcodeDb(upstreamUrl).pipe(Effect.result);
    if (registrationResult._tag === "Failure") {
      yield* Scope.close(tunnelScope, Exit.void).pipe(Effect.ignore);
      const message = registrationResult.failure.message;
      yield* setState({
        ...EMPTY_REMOTE_TUNNEL_SNAPSHOT,
        status: "error",
        error: message,
      });
      return yield* new RemoteTunnelOperationError({ message });
    }

    const { code, publicUrl, manageToken } = registrationResult.success;
    const startedAt = IsoDateTime.make(DateTime.formatIso(yield* DateTime.now));
    yield* Ref.set(activeRef, {
      id: tunnelId,
      child,
      scope: tunnelScope,
      code,
      publicUrl,
      manageToken,
      brokerOrigin,
    });

    const keepRegistered = Effect.gen(function* () {
      while (true) {
        yield* Effect.sleep(REMOTE_TUNNEL_HEARTBEAT_INTERVAL);
        const current = yield* Ref.get(activeRef);
        if (current?.id !== tunnelId) return;
        yield* heartbeatRegistration(brokerOrigin, code, manageToken);
      }
    });
    yield* Effect.forkIn(keepRegistered, tunnelScope);

    yield* Effect.logInfo("Quick remote tunnel registered on ADCode domain", {
      pid: Number(child.pid),
      code,
      publicUrl,
      targetUrl,
    });
    return yield* setState({
      status: "running",
      code,
      publicUrl,
      installStage: null,
      startedAt,
      error: null,
    });
  });

  const stopLocked = Effect.fn("QuickTunnelService.stop")(function* () {
    yield* stopActive;
    return yield* setState(EMPTY_REMOTE_TUNNEL_SNAPSHOT);
  });

  const getStatus = Ref.get(stateRef);
  const subscribe = Stream.concat(Stream.fromEffect(getStatus), Stream.fromPubSub(updates));

  return QuickTunnelService.of({
    getStatus,
    subscribe,
    start: semaphore.withPermits(1)(startLocked()),
    stop: semaphore.withPermits(1)(stopLocked()),
  });
});

export const layer = Layer.effect(QuickTunnelService, make);
