// @effect-diagnostics nodeBuiltinImport:off globalFetch:off globalTimers:off globalDate:off globalRandom:off -- ADCode account and ads run as plain Electron main-process code, deliberately outside Effect (see AdcodeHost.ts).
/**
 * Where the ADCode cloud is, and how this machine proves who it is to it.
 *
 * One Firebase identity for the whole main process: linking an account rotates the refresh
 * token, so a second instance would keep using the revoked one and start failing.
 * Anything built on this may fail quietly: an unreachable backend costs a feature, never the app.
 */
import {
  createFirebaseAuth,
  type Clock,
  type FileStore,
  type FirebaseAuth,
  type HttpTransport,
  type TokenProvider,
} from "@adcode/ads";

export const DEFAULT_API_ORIGIN = "https://adcode.bluethenics.com";

/**
 * A Firebase web API key is a public project identifier, not a credential: it ships in every
 * Firebase web app. Token verification on the API and the database rules guard the data.
 */
const DEFAULT_FIREBASE_API_KEY = "AIzaSyATZzX5Fw2HjR34VxB3UQWTmljprA5uXqE";

export const apiOrigin = (): string => process.env["ADCODE_AD_SERVER"] ?? DEFAULT_API_ORIGIN;
export const apiBaseUrl = (): string => `${apiOrigin()}/v1`;

let shared: FirebaseAuth | null = null;

interface Deps {
  readonly http: HttpTransport;
  readonly clock: Clock;
  readonly store: FileStore;
}

/** Null against a dev server with no auth emulator, or with no key: nothing to link. */
export function backendAccount(deps: Deps): FirebaseAuth | null {
  if (shared !== null) return shared;
  const emulator = process.env["ADCODE_AUTH_EMULATOR"];
  if (process.env["ADCODE_AD_SERVER"] !== undefined && emulator === undefined) return null;
  const apiKey = process.env["ADCODE_FIREBASE_API_KEY"] ?? DEFAULT_FIREBASE_API_KEY;
  if (apiKey.length === 0) return null;
  shared = createFirebaseAuth({
    ...deps,
    apiKey,
    ...(emulator === undefined ? {} : { emulatorOrigin: emulator }),
  });
  return shared;
}

export function createBackendTokens(deps: Deps): TokenProvider {
  return (
    backendAccount(deps) ?? {
      getToken: async () => ({ ok: true, value: "dev-token" }),
      invalidate: () => undefined,
    }
  );
}
