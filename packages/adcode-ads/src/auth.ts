/**
 * Firebase Anonymous Auth, over the REST endpoints.
 *
 * Brief §8.4: first launch performs anonymous auth with no UI and no wall, yielding a
 * UID and an ID token. Earnings accrue against that UID server-side, and at cash-out
 * `linkWithCredential` upgrades the same UID to a real account so the balance carries
 * over with no ledger-merge logic.
 *
 * Spec deviation D2: §8.4 says to use the Firebase Auth SDK directly. This uses the
 * REST endpoints the SDK itself calls, for two reasons. The SDK's auth layer expects
 * browser storage for persistence, and it would be the only runtime dependency in a
 * package whose value proposition (§2) is having none. The security posture is
 * unchanged: identity still comes from a Firebase ID token, and no signing key ships in
 * the binary - §1 is explicit that a key shipped with the app can be extracted by
 * anyone, so client-side signing would be security theatre.
 */
import {
  err,
  ok,
  type AuthError,
  type Clock,
  type FileStore,
  type HttpTransport,
  type Result,
  type TokenProvider,
} from "./types.ts";

const SIGN_UP_URL = "https://identitytoolkit.googleapis.com/v1/accounts:signUp";
const REFRESH_URL = "https://securetoken.googleapis.com/v1/token";
const UPDATE_URL = "https://identitytoolkit.googleapis.com/v1/accounts:update";
const IDP_URL = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp";
const SIGN_IN_PASSWORD_URL =
  "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword";
const LOOKUP_URL = "https://identitytoolkit.googleapis.com/v1/accounts:lookup";
const STORE_KEY = "ads/identity.json";

/**
 * Refresh this long before the token actually expires.
 *
 * A token that is valid when the request is built but expired when it arrives produces
 * a 401 that looks like a bug and costs the user an earning.
 */
export const REFRESH_SKEW_MS = 60_000;

const AUTH_TIMEOUT_MS = 10_000;

const decoder = new TextDecoder();

interface Identity {
  uid: string;
  refreshToken: string;
}

interface CachedToken {
  idToken: string;
  expiresAt: number;
}

const authError = (detail: string): Result<never, AuthError> => err({ kind: "auth", detail });

/**
 * The refusal a caller can do something about.
 *
 * "This credential already belongs to another account" is the only failure where the
 * remedy is mechanical rather than conversational - the credential is good, so signing
 * in as the account it names works. `reason` carries that to the caller; see `AuthError`.
 */
const existsError = (detail: string): Result<never, AuthError> =>
  err({ kind: "auth", detail, reason: "account-exists" });

function readJson(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(decoder.decode(bytes));
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * What a refusal code means, whichever status carried it.
 *
 * `returnIdpCredential` changes how this endpoint reports failure: instead of an error
 * status with `{ error: { message } }`, it answers 200 with a top-level `errorMessage`
 * string. Nothing was looking for that, so a real refusal fell through to the token check
 * and was reported as a malformed response. Both shapes arrive here now, because the same
 * codes appear in both and reading them one way and not the other is how the 200 case got
 * missed in the first place.
 *
 * The codes below are the ones a person can act on. Anything else is passed through as
 * sent, because an unrecognised code is still a better clue than a paraphrase of it.
 */
function refusalOf(code: string): Result<never, AuthError> {
  if (code.startsWith("EMAIL_NOT_FOUND")) {
    return authError("no account here uses that email address");
  }
  if (code.startsWith("INVALID_PASSWORD") || code.startsWith("INVALID_LOGIN_CREDENTIALS")) {
    return authError("that password does not match the account");
  }
  if (code.startsWith("FEDERATED_USER_ID_ALREADY_LINKED")) {
    return existsError(
      "that account is already attached to a different sign-in here - sign in with it instead of linking it",
    );
  }
  if (code.startsWith("EMAIL_EXISTS")) {
    return existsError(
      "that email already has an account here - sign in with the method you used before",
    );
  }
  if (code.startsWith("CREDENTIAL_TOO_OLD_LOGIN_AGAIN")) {
    return authError("that sign-in took too long to come back - try again");
  }
  if (code.startsWith("INVALID_IDP_RESPONSE")) {
    return authError("the provider's response was not accepted - try again");
  }
  return authError(code);
}

/** Firebase reports failures as `{ error: { message } }`; surface that message. */
function errorMessage(body: Record<string, unknown> | null, status: number): string {
  const error = body?.["error"];
  if (typeof error === "object" && error !== null) {
    const message = (error as Record<string, unknown>)["message"];
    if (typeof message === "string") return message;
  }
  return `HTTP ${status}`;
}

export interface FirebaseAuthDeps {
  readonly http: HttpTransport;
  readonly clock: Clock;
  readonly store: FileStore;
  readonly apiKey: string;
  /**
   * Send every identity call here instead of to Google, e.g. `http://127.0.0.1:9099`.
   *
   * The paths follow Firebase's own Auth emulator - `<origin>/identitytoolkit.googleapis.com/v1/...`
   * - so the emulator and the mock server both answer. Without this, every smoke run signed
   * up a real anonymous account in production and counted as a new developer.
   */
  readonly emulatorOrigin?: string;
}

/**
 * What a linked account looks like.
 *
 * Every field is optional at the provider's discretion - a Google account without a
 * picture returns no `photoUrl`, and the UI has to survive that rather than render a
 * broken image.
 */
export interface LinkedProfile {
  readonly email: string | null;
  readonly displayName: string | null;
  readonly photoUrl: string | null;
  /** e.g. `["google.com"]`. Empty means the account is still anonymous. */
  readonly providers: readonly string[];
}

export interface FirebaseAuth extends TokenProvider {
  /** The stable pseudonymous identifier earnings accrue against. */
  uid(): string | null;
  /** Rehydrate a persisted identity, so a restart does not create a second one. */
  load(): Promise<void>;
  /** Forfeits any unclaimed balance. The settings screen must warn before calling. */
  reset(): Promise<void>;
  /** Becomes an identity an older ADCode saved, leaving the current one behind like `reset`. */
  adopt(saved: { readonly uid: string; readonly refreshToken: string }): Promise<void>;

  /**
   * Attach an email and password to the anonymous account.
   *
   * The UID is preserved, which is the whole point: earnings already accrued against it
   * carry over with no ledger merge. If the provider ever returns a different UID the
   * link is refused rather than accepted, because accepting it would strand the balance.
   */
  linkPassword(email: string, password: string): Promise<Result<LinkedProfile, AuthError>>;

  /**
   * The same, with a credential from an identity provider.
   *
   * The two providers hand back different things and Firebase wants them named
   * differently: Google issues an OpenID `id_token`, GitHub issues an OAuth
   * `access_token`. The host's OAuth flow obtains one; this attaches it.
   */
  linkGoogle(googleIdToken: string): Promise<Result<LinkedProfile, AuthError>>;
  linkGitHub(githubAccessToken: string): Promise<Result<LinkedProfile, AuthError>>;

  /**
   * Adopt an account that already exists, instead of linking to this one.
   *
   * The mirror image of `link*`, and the thing that was missing: every link call names
   * the current anonymous account in an `idToken`, which is exactly what makes Firebase
   * treat it as a link and refuse when the credential belongs to somebody. Sending the
   * same credential *without* an `idToken` signs in as its owner instead.
   *
   * This deliberately does the thing `link*` exists to prevent - the UID changes, so
   * anything this machine earned anonymously stays on the UID being left behind. There
   * is no merge; the server owns the ledger and it is keyed by UID. Call this only once
   * the caller knows what is being given up, which in practice means after asking the
   * server what the anonymous account's balance is.
   */
  signInGoogle(googleIdToken: string): Promise<Result<LinkedProfile, AuthError>>;
  signInGitHub(githubAccessToken: string): Promise<Result<LinkedProfile, AuthError>>;
  signInPassword(email: string, password: string): Promise<Result<LinkedProfile, AuthError>>;

  /** Null when the account is still anonymous. */
  profile(): Promise<Result<LinkedProfile | null, AuthError>>;

  /**
   * Sign in again as the account this machine already is, for an action that needs a recent
   * sign-in (deleting the account). The fresh tokens are kept only when the credential names
   * this same UID; a different account is refused and this machine stays exactly as it was.
   */
  reauthenticateGoogle(googleIdToken: string): Promise<Result<LinkedProfile, AuthError>>;
  reauthenticateGitHub(githubAccessToken: string): Promise<Result<LinkedProfile, AuthError>>;
  reauthenticatePassword(
    email: string,
    password: string,
  ): Promise<Result<LinkedProfile, AuthError>>;
}

/**
 * Refresh refusals that mean the identity really is gone.
 *
 * Only these justify signing up again. Anything else - a 429, a 5xx, a code this client has
 * never seen - says nothing about whether the account exists, and treating it as gone hands
 * the person a fresh account and leaves their earnings on the old one. `USER_DISABLED` is
 * not here either: an account switched off server-side must not be replaced by a new one.
 */
const DEAD_REFRESH_CODES = ["TOKEN_EXPIRED", "INVALID_REFRESH_TOKEN", "USER_NOT_FOUND"];

export function createFirebaseAuth(deps: FirebaseAuthDeps): FirebaseAuth {
  /** An endpoint with the key attached, at Google or at the emulator standing in for it. */
  const endpoint = (url: string): string => {
    const at =
      deps.emulatorOrigin === undefined
        ? url
        : `${deps.emulatorOrigin}/${url.slice("https://".length)}`;
    return `${at}?key=${encodeURIComponent(deps.apiKey)}`;
  };

  let identity: Identity | null = null;
  let cached: CachedToken | null = null;
  let loaded = false;

  /*
   * One read of the saved identity and one token request in flight, however many callers
   * ask at once.
   *
   * The ad client, the account screen, the activity reporter and the notice poller all
   * ask for a token as the app opens. `loaded` used to flip before the read finished, so
   * the second caller saw no identity and signed up its own - on first launch, one install
   * became two or three accounts (181 of the first 633), and on a restart it could swap a
   * returning person onto a brand-new account.
   */
  let loading: Promise<void> | null = null;
  let acquiring: Promise<Result<string, AuthError>> | null = null;

  /**
   * Bumped whenever the identity is replaced on purpose - a sign-in, a link, a reset - so a
   * token request that was already in flight cannot write the old account back over it.
   */
  let epoch = 0;

  async function persist(): Promise<void> {
    if (identity === null) return;
    await deps.store.write(STORE_KEY, new TextEncoder().encode(JSON.stringify(identity)));
  }

  function load(): Promise<void> {
    if (loaded) return Promise.resolve();
    loading ??= (async () => {
      const startedAt = epoch;
      const bytes = await deps.store.read(STORE_KEY);
      // A sign-in or reset decided the identity while the file was being read.
      if (bytes === null || epoch !== startedAt) return;

      const parsed = readJson(bytes);
      const uid = parsed?.["uid"];
      const refreshToken = parsed?.["refreshToken"];
      if (typeof uid === "string" && typeof refreshToken === "string") {
        identity = { uid, refreshToken };
      }
    })().finally(() => {
      loaded = true;
      loading = null;
    });
    return loading;
  }

  /** Sign up or refresh, shared by everyone who asks while it is running. */
  function acquire(): Promise<Result<string, AuthError>> {
    acquiring ??= (identity === null ? signUp() : refresh()).finally(() => {
      acquiring = null;
    });
    return acquiring;
  }

  async function signUp(): Promise<Result<string, AuthError>> {
    const startedAt = epoch;
    let response;
    try {
      response = await deps.http.request({
        method: "POST",
        url: endpoint(SIGN_UP_URL),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ returnSecureToken: true }),
        timeoutMs: AUTH_TIMEOUT_MS,
      });
    } catch (error) {
      return authError(error instanceof Error ? error.message : "sign-up transport failure");
    }

    const body = readJson(response.body);
    if (response.status < 200 || response.status >= 300) {
      return authError(errorMessage(body, response.status));
    }

    const idToken = body?.["idToken"];
    const refreshToken = body?.["refreshToken"];
    const localId = body?.["localId"];
    const expiresIn = body?.["expiresIn"];

    if (
      typeof idToken !== "string" ||
      typeof refreshToken !== "string" ||
      typeof localId !== "string"
    ) {
      return authError("malformed sign-up response");
    }
    if (epoch !== startedAt) return settledElsewhere();

    identity = { uid: localId, refreshToken };
    cached = {
      idToken,
      expiresAt: deps.clock.now() + secondsToMs(expiresIn),
    };
    await persist();
    return ok(idToken);
  }

  /** What a token request returns when a sign-in replaced the identity while it ran. */
  function settledElsewhere(): Result<string, AuthError> {
    return cached !== null
      ? ok(cached.idToken)
      : authError("the account changed while signing in - try again");
  }

  async function refresh(): Promise<Result<string, AuthError>> {
    if (identity === null) return signUp();
    const startedAt = epoch;

    let response;
    try {
      response = await deps.http.request({
        method: "POST",
        url: endpoint(REFRESH_URL),
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(identity.refreshToken)}`,
        timeoutMs: AUTH_TIMEOUT_MS,
      });
    } catch (error) {
      return authError(error instanceof Error ? error.message : "refresh transport failure");
    }

    const body = readJson(response.body);
    if (epoch !== startedAt) return settledElsewhere();

    if (response.status < 200 || response.status >= 300) {
      const code = errorMessage(body, response.status);
      // A refresh token the service has disowned means the identity is gone server-side.
      // Signing up again is the only way back, and it is better than leaving the user
      // unable to earn. Anything else is kept and retried on the next call.
      if (DEAD_REFRESH_CODES.some((dead) => code.startsWith(dead))) {
        identity = null;
        cached = null;
        return signUp();
      }
      return authError(`token refresh failed: ${code}`);
    }

    const idToken = body?.["id_token"];
    const refreshToken = body?.["refresh_token"];
    const userId = body?.["user_id"];

    if (typeof idToken !== "string") return authError("malformed refresh response");

    identity = {
      uid: typeof userId === "string" ? userId : identity.uid,
      refreshToken: typeof refreshToken === "string" ? refreshToken : identity.refreshToken,
    };
    cached = { idToken, expiresAt: deps.clock.now() + secondsToMs(body?.["expires_in"]) };
    await persist();
    return ok(idToken);
  }

  function secondsToMs(value: unknown): number {
    const seconds =
      typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 3_600_000;
  }

  /** Providers Firebase reports for the current user, as plain strings. */
  function providersOf(body: Record<string, unknown> | null): string[] {
    const info = body?.["providerUserInfo"];
    if (!Array.isArray(info)) return [];
    return info
      .map((entry) =>
        typeof entry === "object" && entry !== null
          ? (entry as Record<string, unknown>)["providerId"]
          : null,
      )
      .filter((id): id is string => typeof id === "string");
  }

  const asText = (value: unknown): string | null =>
    typeof value === "string" && value.length > 0 ? value : null;

  /**
   * Adopt the tokens a link call returns.
   *
   * Linking rotates the refresh token, so the stored identity has to be replaced. Keeping
   * the old one would work until the next restart and then silently sign the user out.
   */
  async function adoptTokens(body: Record<string, unknown>): Promise<boolean> {
    const idToken = body["idToken"];
    const refreshToken = body["refreshToken"];
    const localId = body["localId"];
    const expiresIn = body["expiresIn"];

    if (
      typeof idToken !== "string" ||
      typeof refreshToken !== "string" ||
      typeof localId !== "string"
    ) {
      return false;
    }

    epoch += 1;
    identity = { uid: localId, refreshToken };
    const seconds = typeof expiresIn === "string" ? Number(expiresIn) : 3600;
    cached = {
      idToken,
      expiresAt: deps.clock.now() + (Number.isFinite(seconds) ? seconds : 3600) * 1000,
    };
    await persist();
    return true;
  }

  /** A token for the account as it stands, so a link call can name who is linking. */
  async function currentToken(): Promise<Result<string, AuthError>> {
    await load();
    if (cached !== null && deps.clock.now() < cached.expiresAt - REFRESH_SKEW_MS)
      return ok(cached.idToken);
    return acquire();
  }

  /**
   * An identity-provider credential, as the endpoint wants it.
   *
   * The same body whether the credential is being linked or signed in with - what makes
   * the difference is the `idToken` the caller does or does not add alongside it.
   *
   * `requestUri` is required by the endpoint and unused when the credential arrives in a
   * post body, so any absolute URL satisfies it.
   */
  const idpPayload = (
    providerId: string,
    field: "id_token" | "access_token",
    credential: string,
  ): Record<string, unknown> => ({
    postBody: `${field}=${encodeURIComponent(credential)}&providerId=${providerId}`,
    requestUri: "http://localhost",
    returnIdpCredential: true,
  });

  /**
   * One call to an identity endpoint, with every way it says no already read.
   *
   * Shared by linking and signing in, which differ only in whether the request names the
   * account already held (`idToken`) and in whether a change of UID is acceptable.
   */
  async function post(
    url: string,
    payload: Record<string, unknown>,
  ): Promise<Result<Record<string, unknown>, AuthError>> {
    let response;
    try {
      response = await deps.http.request({
        method: "POST",
        url: endpoint(url),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, returnSecureToken: true }),
        timeoutMs: AUTH_TIMEOUT_MS,
      });
    } catch (error) {
      return authError(error instanceof Error ? error.message : "link transport failure");
    }

    const body = readJson(response.body);
    if (response.status < 200 || response.status >= 300) {
      return refusalOf(errorMessage(body, response.status));
    }
    if (body === null) return authError("the sign-in service returned something unreadable");

    /*
     * A 200 that is not a link.
     *
     * `returnIdpCredential` makes this endpoint answer "that email already belongs to a
     * different sign-in method" with HTTP 200, `needConfirmation: true`, and no tokens -
     * not with an error status. Falling through to the token check reported it as a
     * malformed response, which names a bug in this client instead of the one thing the
     * person can actually do something about.
     */
    // A 200 carrying a refusal. Checked before anything reads a token, because there will
    // not be one.
    const refused = body["errorMessage"];
    if (typeof refused === "string" && refused.length > 0) return refusalOf(refused);

    if (body["needConfirmation"] === true) {
      /*
       * Not marked `account-exists`, despite sounding like it.
       *
       * This one is not fixable by signing in with the same credential - the account uses
       * a different method entirely, so re-sending this one without an `idToken` answers
       * `needConfirmation` again. Only the person choosing another method resolves it.
       */
      return authError(
        "that email already signs in a different way - use that method instead, or pick another account",
      );
    }

    return ok(body);
  }

  /** Take the tokens a successful call returned, and describe who was signed in. */
  async function settle(body: Record<string, unknown>): Promise<Result<LinkedProfile, AuthError>> {
    if (!(await adoptTokens(body))) {
      // Name the fields that were missing. "Malformed" sent whoever hit this reading this
      // client's parsing code, when the answer is always in what the service sent back.
      const absent = ["idToken", "refreshToken", "localId"].filter(
        (key) => typeof body[key] !== "string",
      );
      return authError(`the sign-in service did not return ${absent.join(", ")}`);
    }

    return ok({
      email: asText(body["email"]),
      displayName: asText(body["displayName"]),
      photoUrl: asText(body["photoUrl"]),
      providers: providersOf(body),
    });
  }

  async function link(
    url: string,
    payload: Record<string, unknown>,
  ): Promise<Result<LinkedProfile, AuthError>> {
    const token = await currentToken();
    if (!token.ok) return token;

    const before = identity?.uid ?? null;

    const body = await post(url, { ...payload, idToken: token.value });
    if (!body.ok) return body;

    /*
     * The UID must not change.
     *
     * If it did, the link created or switched to a different account and everything this
     * machine has earned is now attached to a UID nobody is signed in as. Refusing keeps
     * the anonymous identity intact so the balance is still reachable.
     *
     * Marked `account-exists`: the credential is good and names a real account, so the
     * caller can offer to sign in as it once it knows what that would cost.
     */
    const localId = body.value["localId"];
    if (before !== null && typeof localId === "string" && localId !== before) {
      return existsError(
        "that account is already in use, so linking it would strand this machine's earnings",
      );
    }

    return settle(body.value);
  }

  /**
   * The same call without the `idToken`, which is what makes it a sign-in.
   *
   * No UID check here, deliberately: changing UID is the point. Whatever the anonymous
   * account held stays with the anonymous account.
   */
  async function signIn(
    url: string,
    payload: Record<string, unknown>,
  ): Promise<Result<LinkedProfile, AuthError>> {
    // Nothing on disk, and no token request already in flight, may overwrite the identity
    // this is about to adopt.
    loaded = true;
    epoch += 1;

    const body = await post(url, payload);
    if (!body.ok) return body;

    return settle(body.value);
  }

  /** A sign-in that must land on the UID already here (see `reauthenticate*`). */
  async function reauthenticate(
    url: string,
    payload: Record<string, unknown>,
  ): Promise<Result<LinkedProfile, AuthError>> {
    const before = identity?.uid ?? null;
    if (before === null) return authError("there is no account on this machine to confirm");
    const body = await post(url, payload);
    if (!body.ok) return body;
    if (body.value["localId"] !== before) {
      return authError("that is a different account. Sign in with the account you are deleting");
    }
    return settle(body.value);
  }

  return {
    uid: () => identity?.uid ?? null,

    async reauthenticateGoogle(googleIdToken: string): Promise<Result<LinkedProfile, AuthError>> {
      return reauthenticate(IDP_URL, idpPayload("google.com", "id_token", googleIdToken));
    },

    async reauthenticateGitHub(
      githubAccessToken: string,
    ): Promise<Result<LinkedProfile, AuthError>> {
      return reauthenticate(IDP_URL, idpPayload("github.com", "access_token", githubAccessToken));
    },

    async reauthenticatePassword(
      email: string,
      password: string,
    ): Promise<Result<LinkedProfile, AuthError>> {
      return reauthenticate(SIGN_IN_PASSWORD_URL, { email, password });
    },

    load,

    getToken: currentToken,

    invalidate(): void {
      cached = null;
    },

    async linkPassword(email: string, password: string): Promise<Result<LinkedProfile, AuthError>> {
      return link(UPDATE_URL, { email, password });
    },

    async linkGoogle(googleIdToken: string): Promise<Result<LinkedProfile, AuthError>> {
      return link(IDP_URL, idpPayload("google.com", "id_token", googleIdToken));
    },

    async linkGitHub(githubAccessToken: string): Promise<Result<LinkedProfile, AuthError>> {
      return link(IDP_URL, idpPayload("github.com", "access_token", githubAccessToken));
    },

    async signInGoogle(googleIdToken: string): Promise<Result<LinkedProfile, AuthError>> {
      return signIn(IDP_URL, idpPayload("google.com", "id_token", googleIdToken));
    },

    async signInGitHub(githubAccessToken: string): Promise<Result<LinkedProfile, AuthError>> {
      return signIn(IDP_URL, idpPayload("github.com", "access_token", githubAccessToken));
    },

    async signInPassword(
      email: string,
      password: string,
    ): Promise<Result<LinkedProfile, AuthError>> {
      return signIn(SIGN_IN_PASSWORD_URL, { email, password });
    },

    async profile(): Promise<Result<LinkedProfile | null, AuthError>> {
      const token = await currentToken();
      if (!token.ok) return token;

      let response;
      try {
        response = await deps.http.request({
          method: "POST",
          url: endpoint(LOOKUP_URL),
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idToken: token.value }),
          timeoutMs: AUTH_TIMEOUT_MS,
        });
      } catch (error) {
        return authError(error instanceof Error ? error.message : "lookup transport failure");
      }

      const body = readJson(response.body);
      if (response.status < 200 || response.status >= 300) {
        return authError(errorMessage(body, response.status));
      }

      const users = body?.["users"];
      const user = Array.isArray(users) ? users[0] : null;
      if (typeof user !== "object" || user === null) return ok(null);

      const record = user as Record<string, unknown>;
      const providers = providersOf(record);

      // No provider means the account is still anonymous, which is not an error - it is
      // the state every account starts in.
      if (providers.length === 0) return ok(null);

      return ok({
        email: asText(record["email"]),
        displayName: asText(record["displayName"]),
        photoUrl: asText(record["photoUrl"]),
        providers,
      });
    },

    async reset(): Promise<void> {
      epoch += 1;
      identity = null;
      cached = null;
      loaded = true;
      await deps.store.delete(STORE_KEY);
    },

    async adopt(saved): Promise<void> {
      epoch += 1;
      identity = { uid: saved.uid, refreshToken: saved.refreshToken };
      cached = null;
      loaded = true;
      await persist();
    },
  };
}
