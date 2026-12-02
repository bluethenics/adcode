var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.ts
import { DurableObject as DurableObject3 } from "cloudflare:workers";

// ../cloud/node_modules/jose/dist/webapi/lib/buffer_utils.js
var encoder = new TextEncoder();
var decoder = new TextDecoder();
var strictDecoder = new TextDecoder("utf-8", { fatal: true });
var MAX_INT32 = 2 ** 32;
function concat(...buffers) {
  const size = buffers.reduce((acc, { length }) => acc + length, 0);
  const buf = new Uint8Array(size);
  let i = 0;
  for (const buffer of buffers) {
    buf.set(buffer, i);
    i += buffer.length;
  }
  return buf;
}
__name(concat, "concat");
function encode(string) {
  const bytes = new Uint8Array(string.length);
  for (let i = 0; i < string.length; i++) {
    const code = string.charCodeAt(i);
    if (code > 127) {
      throw new TypeError("non-ASCII string encountered in encode()");
    }
    bytes[i] = code;
  }
  return bytes;
}
__name(encode, "encode");

// ../cloud/node_modules/jose/dist/webapi/lib/crypto_key.js
var unusable = /* @__PURE__ */ __name((name, prop = "algorithm.name") => new TypeError(`CryptoKey does not support this operation, its ${prop} must be ${name}`), "unusable");
function checkUsage(key, usage) {
  if (usage && !key.usages.includes(usage)) {
    throw new TypeError(`CryptoKey does not support this operation, its usages must include ${usage}.`);
  }
}
__name(checkUsage, "checkUsage");
function checkModulusLength(alg, key) {
  const { modulusLength } = key.algorithm;
  if (typeof modulusLength !== "number" || modulusLength < 2048) {
    throw new TypeError(`${alg} requires key modulusLength to be 2048 bits or larger`);
  }
}
__name(checkModulusLength, "checkModulusLength");
function checkCryptoKey(key, expected, usage) {
  const algorithm = key.algorithm;
  if (algorithm.name !== expected.name) {
    throw unusable(expected.name);
  }
  if (expected.hash && algorithm.hash?.name !== expected.hash) {
    throw unusable(expected.hash, "algorithm.hash");
  }
  if (expected.namedCurve && algorithm.namedCurve !== expected.namedCurve) {
    throw unusable(expected.namedCurve, "algorithm.namedCurve");
  }
  if (expected.length !== void 0 && algorithm.length !== expected.length) {
    throw unusable(expected.length, "algorithm.length");
  }
  checkUsage(key, usage);
}
__name(checkCryptoKey, "checkCryptoKey");

// ../cloud/node_modules/jose/dist/webapi/lib/invalid_key_input.js
function message(msg, actual, ...types) {
  if (types.length > 2) {
    const last = types.pop();
    msg += `one of type ${types.join(", ")}, or ${last}.`;
  } else if (types.length === 2) {
    msg += `one of type ${types[0]} or ${types[1]}.`;
  } else {
    msg += `of type ${types[0]}.`;
  }
  if (actual == null) {
    msg += ` Received ${actual}`;
  } else if (typeof actual === "function" && actual.name) {
    msg += ` Received function ${actual.name}`;
  } else if (typeof actual === "object" && actual != null) {
    if (actual.constructor?.name) {
      msg += ` Received an instance of ${actual.constructor.name}`;
    }
  }
  return msg;
}
__name(message, "message");
var withAlg = /* @__PURE__ */ __name((alg, actual, ...types) => message(`Key for the ${alg} algorithm must be `, actual, ...types), "withAlg");

// ../cloud/node_modules/jose/dist/webapi/util/errors.js
var JOSEError = class extends Error {
  static {
    __name(this, "JOSEError");
  }
  static code = "ERR_JOSE_GENERIC";
  code = "ERR_JOSE_GENERIC";
  constructor(message2, options) {
    super(message2, options);
    this.name = this.constructor.name;
    Error.captureStackTrace?.(this, this.constructor);
  }
};
var JWTClaimValidationFailed = class extends JOSEError {
  static {
    __name(this, "JWTClaimValidationFailed");
  }
  static code = "ERR_JWT_CLAIM_VALIDATION_FAILED";
  code = "ERR_JWT_CLAIM_VALIDATION_FAILED";
  claim;
  reason;
  payload;
  constructor(message2, payload, claim = "unspecified", reason = "unspecified") {
    super(message2, { cause: { claim, reason, payload } });
    this.claim = claim;
    this.reason = reason;
    this.payload = payload;
  }
};
var JWTExpired = class extends JOSEError {
  static {
    __name(this, "JWTExpired");
  }
  static code = "ERR_JWT_EXPIRED";
  code = "ERR_JWT_EXPIRED";
  claim;
  reason;
  payload;
  constructor(message2, payload, claim = "unspecified", reason = "unspecified") {
    super(message2, { cause: { claim, reason, payload } });
    this.claim = claim;
    this.reason = reason;
    this.payload = payload;
  }
};
var JOSEAlgNotAllowed = class extends JOSEError {
  static {
    __name(this, "JOSEAlgNotAllowed");
  }
  static code = "ERR_JOSE_ALG_NOT_ALLOWED";
  code = "ERR_JOSE_ALG_NOT_ALLOWED";
};
var JOSENotSupported = class extends JOSEError {
  static {
    __name(this, "JOSENotSupported");
  }
  static code = "ERR_JOSE_NOT_SUPPORTED";
  code = "ERR_JOSE_NOT_SUPPORTED";
};
var JWSInvalid = class extends JOSEError {
  static {
    __name(this, "JWSInvalid");
  }
  static code = "ERR_JWS_INVALID";
  code = "ERR_JWS_INVALID";
};
var JWTInvalid = class extends JOSEError {
  static {
    __name(this, "JWTInvalid");
  }
  static code = "ERR_JWT_INVALID";
  code = "ERR_JWT_INVALID";
};
var JWKSInvalid = class extends JOSEError {
  static {
    __name(this, "JWKSInvalid");
  }
  static code = "ERR_JWKS_INVALID";
  code = "ERR_JWKS_INVALID";
};
var JWKSNoMatchingKey = class extends JOSEError {
  static {
    __name(this, "JWKSNoMatchingKey");
  }
  static code = "ERR_JWKS_NO_MATCHING_KEY";
  code = "ERR_JWKS_NO_MATCHING_KEY";
  constructor(message2 = "no applicable key found in the JSON Web Key Set", options) {
    super(message2, options);
  }
};
var JWKSMultipleMatchingKeys = class extends JOSEError {
  static {
    __name(this, "JWKSMultipleMatchingKeys");
  }
  [Symbol.asyncIterator] = async function* () {
  };
  static code = "ERR_JWKS_MULTIPLE_MATCHING_KEYS";
  code = "ERR_JWKS_MULTIPLE_MATCHING_KEYS";
  constructor(message2 = "multiple matching keys found in the JSON Web Key Set", options) {
    super(message2, options);
  }
};
var JWKSTimeout = class extends JOSEError {
  static {
    __name(this, "JWKSTimeout");
  }
  static code = "ERR_JWKS_TIMEOUT";
  code = "ERR_JWKS_TIMEOUT";
  constructor(message2 = "request timed out", options) {
    super(message2, options);
  }
};
var JWSSignatureVerificationFailed = class extends JOSEError {
  static {
    __name(this, "JWSSignatureVerificationFailed");
  }
  static code = "ERR_JWS_SIGNATURE_VERIFICATION_FAILED";
  code = "ERR_JWS_SIGNATURE_VERIFICATION_FAILED";
  constructor(message2 = "signature verification failed", options) {
    super(message2, options);
  }
};

// ../cloud/node_modules/jose/dist/webapi/lib/is_key_like.js
var isCryptoKey = /* @__PURE__ */ __name((key) => {
  if (key?.[Symbol.toStringTag] === "CryptoKey")
    return true;
  try {
    return key instanceof CryptoKey;
  } catch {
    return false;
  }
}, "isCryptoKey");
var isKeyObject = /* @__PURE__ */ __name((key) => key?.[Symbol.toStringTag] === "KeyObject", "isKeyObject");
var isKeyLike = /* @__PURE__ */ __name((key) => isCryptoKey(key) || isKeyObject(key), "isKeyLike");

// ../cloud/node_modules/jose/dist/webapi/lib/base64.js
function decodeBase64(encoded) {
  if (Uint8Array.fromBase64) {
    return Uint8Array.fromBase64(encoded);
  }
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
__name(decodeBase64, "decodeBase64");

// ../cloud/node_modules/jose/dist/webapi/util/base64url.js
var invalid = "The input to be decoded is not correctly encoded.";
function decode(input) {
  if (Uint8Array.fromBase64) {
    try {
      return Uint8Array.fromBase64(typeof input === "string" ? input : decoder.decode(input), {
        alphabet: "base64url"
      });
    } catch (cause) {
      throw new TypeError(invalid, { cause });
    }
  }
  let encoded = input;
  if (encoded instanceof Uint8Array) {
    encoded = decoder.decode(encoded);
  }
  if (encoded.includes("+") || encoded.includes("/")) {
    throw new TypeError(invalid);
  }
  encoded = encoded.replace(/-/g, "+").replace(/_/g, "/");
  try {
    return decodeBase64(encoded);
  } catch {
    throw new TypeError(invalid);
  }
}
__name(decode, "decode");

// ../cloud/node_modules/jose/dist/webapi/lib/type_checks.js
function isObject(input) {
  if (typeof input !== "object" || input === null || Object.prototype.toString.call(input) !== "[object Object]") {
    return false;
  }
  const prototype = Object.getPrototypeOf(input);
  if (prototype === null) {
    return true;
  }
  let proto = prototype;
  while (Object.getPrototypeOf(proto) !== null) {
    proto = Object.getPrototypeOf(proto);
  }
  return prototype === proto;
}
__name(isObject, "isObject");
function isDisjoint(...headers) {
  const parameters = /* @__PURE__ */ new Set();
  for (const header of headers) {
    if (!header)
      continue;
    for (const parameter of Object.keys(header)) {
      if (parameters.has(parameter)) {
        return false;
      }
      parameters.add(parameter);
    }
  }
  return true;
}
__name(isDisjoint, "isDisjoint");
var isJWK = /* @__PURE__ */ __name((key) => isObject(key) && typeof key.kty === "string", "isJWK");
var isPrivateJWK = /* @__PURE__ */ __name((key) => key.kty !== "oct" && (key.kty === "AKP" && typeof key.priv === "string" || typeof key.d === "string"), "isPrivateJWK");
var isPublicJWK = /* @__PURE__ */ __name((key) => key.kty !== "oct" && key.d === void 0 && key.priv === void 0, "isPublicJWK");
var isSecretJWK = /* @__PURE__ */ __name((key) => key.kty === "oct" && typeof key.k === "string", "isSecretJWK");

// ../cloud/node_modules/jose/dist/webapi/lib/helpers.js
function decodeBase64url(value, label, ErrorClass) {
  try {
    return decode(value);
  } catch {
    throw new ErrorClass(`Failed to base64url decode the ${label}`);
  }
}
__name(decodeBase64url, "decodeBase64url");
function encodeBase64url(value, label, ErrorClass) {
  try {
    return encode(value);
  } catch {
    throw new ErrorClass(`The ${label} is not a valid base64url string`);
  }
}
__name(encodeBase64url, "encodeBase64url");
function parseJoseHeader(b64, ErrorClass, message2) {
  let parsed;
  try {
    parsed = JSON.parse(strictDecoder.decode(decode(b64)));
  } catch {
    throw new ErrorClass(message2);
  }
  if (!isObject(parsed)) {
    throw new ErrorClass(message2);
  }
  return parsed;
}
__name(parseJoseHeader, "parseJoseHeader");

// ../cloud/node_modules/jose/dist/webapi/lib/jwk_to_key.js
async function jwkToKey(entry, jwk) {
  if (jwk.kty === "RSA" && "oth" in jwk && jwk.oth !== void 0) {
    throw new JOSENotSupported('RSA JWK "oth" (Other Primes Info) Parameter value is not supported');
  }
  if (!entry.kty.includes(jwk.kty)) {
    throw new JOSENotSupported('Invalid or unsupported JWK "alg" (Algorithm) Parameter value');
  }
  const algorithm = entry.resolve?.({ kty: jwk.kty, crv: jwk.crv }) ?? entry.subtle;
  const isPrivate = !!(jwk.d || jwk.priv);
  const keyData = { ...jwk };
  if (keyData.kty !== "AKP") {
    delete keyData.alg;
  }
  delete keyData.use;
  return crypto.subtle.importKey("jwk", keyData, algorithm, jwk.ext ?? !isPrivate, jwk.key_ops ?? entry.usages[isPrivate ? 1 : 0]);
}
__name(jwkToKey, "jwkToKey");

// ../cloud/node_modules/jose/dist/webapi/lib/key.js
var tag = /* @__PURE__ */ __name((key) => key[Symbol.toStringTag], "tag");
var jwkMatchesOp = /* @__PURE__ */ __name((entry, key, usage) => {
  const { alg } = entry;
  if (key.use !== void 0) {
    const expected = usage === "sign" || usage === "verify" ? "sig" : "enc";
    if (key.use !== expected) {
      throw new TypeError(`Invalid key for this operation, its "use" must be "${expected}" when present`);
    }
  }
  if (key.alg !== void 0 && key.alg !== alg) {
    throw new TypeError(`Invalid key for this operation, its "alg" must be "${alg}" when present`);
  }
  if (Array.isArray(key.key_ops)) {
    const expectedKeyOp = usage === "encrypt" || usage === "decrypt" ? entry.ops?.[usage === "encrypt" ? 0 : 1] : usage;
    if (expectedKeyOp && !key.key_ops.includes(expectedKeyOp)) {
      throw new TypeError(`Invalid key for this operation, its "key_ops" must include "${expectedKeyOp}" when present`);
    }
  }
}, "jwkMatchesOp");
function checkKeyType(entry, key, usage) {
  const { alg, secret: secret3 } = entry;
  const privateKey = usage === "decrypt" || usage === "sign";
  if (secret3 && key instanceof Uint8Array)
    return [BYTES, key];
  if (isJWK(key)) {
    if (secret3 ? !isSecretJWK(key) : !(privateKey ? isPrivateJWK(key) : isPublicJWK(key))) {
      throw new TypeError(secret3 ? `JSON Web Key for symmetric algorithms must have JWK "kty" (Key Type) equal to "oct" and the JWK "k" (Key Value) present` : `JSON Web Key for this operation must be a ${privateKey ? "private" : "public"} JWK`);
    }
    jwkMatchesOp(entry, key, usage);
    return [JWK, key];
  }
  if (!isKeyLike(key)) {
    throw new TypeError(secret3 ? withAlg(alg, key, "CryptoKey", "KeyObject", "JSON Web Key", "Uint8Array") : withAlg(alg, key, "CryptoKey", "KeyObject", "JSON Web Key"));
  }
  if (secret3) {
    if (key.type !== "secret") {
      throw new TypeError(`${tag(key)} instances for symmetric algorithms must be of type "secret"`);
    }
  } else {
    if (key.type === "secret") {
      throw new TypeError(`${tag(key)} instances for asymmetric algorithms must not be of type "secret"`);
    }
    const expectedType = privateKey ? "private" : "public";
    if ((key.type === "public" || key.type === "private") && key.type !== expectedType) {
      const operation = usage === "sign" ? "signing" : usage === "verify" ? "verifying" : `${usage.slice(0, -1)}tion`;
      throw new TypeError(`${tag(key)} instances for asymmetric algorithm ${operation} must be of type "${expectedType}"`);
    }
  }
  return isCryptoKey(key) ? [CRYPTO, key] : [KEYOBJECT, key];
}
__name(checkKeyType, "checkKeyType");
var BYTES = 0;
var CRYPTO = 1;
var KEYOBJECT = 2;
var JWK = 3;
var cache;
var nist = {
  __proto__: null,
  prime256v1: "P-256",
  secp384r1: "P-384",
  secp521r1: "P-521"
};
function cached(key, alg, value) {
  cache ||= /* @__PURE__ */ new WeakMap();
  const entry = cache.get(key);
  if (value) {
    if (entry) {
      entry[alg] = value;
    } else {
      cache.set(key, { __proto__: null, [alg]: value });
    }
  }
  return value ?? entry?.[alg];
}
__name(cached, "cached");
var handleJWK = /* @__PURE__ */ __name(async (key, jwk, entry) => cached(key, entry.alg) ?? cached(key, entry.alg, await jwkToKey(entry, { ...jwk, alg: entry.alg })), "handleJWK");
var handleKeyObject = /* @__PURE__ */ __name((keyObject, entry) => {
  const hit = cached(keyObject, entry.alg);
  if (hit)
    return hit;
  const isPublic = keyObject.type === "public";
  const usages = entry.usages[isPublic ? 0 : 1];
  const { asymmetricKeyType } = keyObject;
  const crv = nist[keyObject.asymmetricKeyDetails?.namedCurve];
  const params = entry.resolve?.({ crv, asymmetricKeyType }) ?? entry.subtle;
  return cached(keyObject, entry.alg, keyObject.toCryptoKey(params, isPublic, usages));
}, "handleKeyObject");
async function prepareKey(entry, key, usage) {
  const tagged = checkKeyType(entry, key, usage);
  switch (tagged[0]) {
    case BYTES:
    case CRYPTO:
      return tagged[1];
    case JWK: {
      const key2 = tagged[1];
      if (key2.k) {
        return decode(key2.k);
      }
      if (!Object.isFrozen(key2)) {
        const { key_ops } = key2;
        if (Array.isArray(key_ops))
          Object.freeze(key_ops);
        Object.freeze(key2);
      }
      return handleJWK(key2, key2, entry);
    }
    case KEYOBJECT: {
      const keyObject = tagged[1];
      if (keyObject.type === "secret") {
        return keyObject.export();
      }
      if ("toCryptoKey" in keyObject && typeof keyObject.toCryptoKey === "function") {
        return handleKeyObject(keyObject, entry);
      }
      return handleJWK(keyObject, keyObject.export({ format: "jwk" }), entry);
    }
  }
}
__name(prepareKey, "prepareKey");

// ../cloud/node_modules/jose/dist/webapi/lib/key_descriptor.js
function table(entries) {
  const out = { __proto__: null };
  for (const alg in entries) {
    out[alg] = { ...entries[alg], alg };
  }
  return out;
}
__name(table, "table");

// ../cloud/node_modules/jose/dist/webapi/lib/options.js
var JWS_RECOGNIZED = { __proto__: null, b64: true };
function validateAlgorithms(option, algorithms) {
  if (algorithms !== void 0 && (!Array.isArray(algorithms) || algorithms.some((s) => typeof s !== "string"))) {
    throw new TypeError(`"${option}" option must be an array of strings`);
  }
  if (!algorithms) {
    return void 0;
  }
  return new Set(algorithms);
}
__name(validateAlgorithms, "validateAlgorithms");
function validateCrit(Err, recognizedDefault, recognizedOption, protectedHeader, joseHeader) {
  if (joseHeader.crit !== void 0 && protectedHeader?.crit === void 0) {
    throw new Err('"crit" (Critical) Header Parameter MUST be integrity protected');
  }
  if (!protectedHeader || protectedHeader.crit === void 0) {
    return [];
  }
  if (!Array.isArray(protectedHeader.crit) || protectedHeader.crit.length === 0 || protectedHeader.crit.some((input) => typeof input !== "string" || input.length === 0)) {
    throw new Err('"crit" (Critical) Header Parameter MUST be an array of non-empty strings when present');
  }
  const recognized = recognizedOption === void 0 ? recognizedDefault : { __proto__: null, ...recognizedOption, ...recognizedDefault };
  for (const parameter of protectedHeader.crit) {
    if (!(parameter in recognized)) {
      throw new JOSENotSupported(`Extension Header Parameter "${parameter}" is not recognized`);
    }
    if (!Object.hasOwn(joseHeader, parameter) || joseHeader[parameter] === void 0) {
      throw new Err(`Extension Header Parameter "${parameter}" is missing`);
    }
    if (recognized[parameter] && (!Object.hasOwn(protectedHeader, parameter) || protectedHeader[parameter] === void 0)) {
      throw new Err(`Extension Header Parameter "${parameter}" MUST be integrity protected`);
    }
  }
  return protectedHeader.crit;
}
__name(validateCrit, "validateCrit");

// ../cloud/node_modules/jose/dist/webapi/lib/signing.js
async function getSigKey(entry, key, usage) {
  if (key instanceof Uint8Array) {
    return crypto.subtle.importKey("raw", key, entry.subtle, false, [
      usage
    ]);
  }
  checkCryptoKey(key, entry.subtle, usage);
  if (entry.minRsaBits)
    checkModulusLength(entry.alg, key);
  return key;
}
__name(getSigKey, "getSigKey");
async function verify(entry, key, signature, data) {
  const cryptoKey = await getSigKey(entry, key, "verify");
  try {
    return await crypto.subtle.verify(entry.signing, cryptoKey, signature, data);
  } catch {
    return false;
  }
}
__name(verify, "verify");

// ../cloud/node_modules/jose/dist/webapi/lib/jws_algorithms.js
var sig = [["verify"], ["sign"]];
function hmac(bits) {
  const subtle = { name: "HMAC", hash: `SHA-${bits}` };
  return { kty: ["oct"], secret: true, subtle, signing: subtle, usages: sig };
}
__name(hmac, "hmac");
function rsa(bits, saltLength) {
  const name = saltLength ? "RSA-PSS" : "RSASSA-PKCS1-v1_5";
  const subtle = { name, hash: `SHA-${bits}` };
  return {
    kty: ["RSA"],
    subtle,
    signing: saltLength ? { ...subtle, saltLength } : subtle,
    usages: sig,
    minRsaBits: 2048
  };
}
__name(rsa, "rsa");
function ecdsa(crv, bits) {
  return {
    kty: ["EC"],
    crv,
    subtle: { name: "ECDSA", namedCurve: crv },
    signing: { name: "ECDSA", hash: `SHA-${bits}` },
    usages: sig
  };
}
__name(ecdsa, "ecdsa");
function eddsa() {
  const subtle = { name: "Ed25519" };
  return {
    kty: ["OKP"],
    crv: "Ed25519",
    subtle,
    signing: subtle,
    usages: sig
  };
}
__name(eddsa, "eddsa");
function mldsa(bits) {
  const name = `ML-DSA-${bits}`;
  const subtle = { name };
  return {
    kty: ["AKP"],
    subtle,
    signing: subtle,
    usages: sig
  };
}
__name(mldsa, "mldsa");
var JWS = table({
  HS256: hmac(256),
  HS384: hmac(384),
  HS512: hmac(512),
  RS256: rsa(256),
  RS384: rsa(384),
  RS512: rsa(512),
  PS256: rsa(256, 32),
  PS384: rsa(384, 48),
  PS512: rsa(512, 64),
  ES256: ecdsa("P-256", 256),
  ES384: ecdsa("P-384", 384),
  ES512: ecdsa("P-521", 512),
  EdDSA: eddsa(),
  Ed25519: eddsa(),
  "ML-DSA-44": mldsa(44),
  "ML-DSA-65": mldsa(65),
  "ML-DSA-87": mldsa(87)
});
function jwsAlgorithm(alg) {
  const entry = typeof alg === "string" ? JWS[alg] : void 0;
  if (!entry) {
    throw new JOSENotSupported(`alg ${alg} is not supported either by JOSE or your javascript runtime`);
  }
  return entry;
}
__name(jwsAlgorithm, "jwsAlgorithm");

// ../cloud/node_modules/jose/dist/webapi/lib/jws_verify.js
function prepareVerify(options) {
  return [options && validateAlgorithms("algorithms", options.algorithms), options?.crit];
}
__name(prepareVerify, "prepareVerify");
async function verifySignature(jws, shared, key) {
  const { protected: encodedProtected, header, payload: inputPayload } = jws;
  let parsedProt = {};
  if (encodedProtected) {
    parsedProt = parseJoseHeader(encodedProtected, JWSInvalid, "JWS Protected Header is invalid");
  }
  let joseHeader;
  if (header !== void 0) {
    if (!isDisjoint(parsedProt, header)) {
      throw new JWSInvalid("JWS Protected and JWS Unprotected Header Parameter names must be disjoint");
    }
    joseHeader = { ...parsedProt, ...header };
  } else {
    joseHeader = parsedProt;
  }
  const extensions = validateCrit(JWSInvalid, JWS_RECOGNIZED, shared[1], parsedProt, joseHeader);
  let b64 = true;
  if (extensions.includes("b64")) {
    b64 = parsedProt.b64;
    if (typeof b64 !== "boolean") {
      throw new JWSInvalid('The "b64" (base64url-encode payload) Header Parameter must be a boolean');
    }
  }
  const { alg } = joseHeader;
  if (typeof alg !== "string" || !alg) {
    throw new JWSInvalid('JWS "alg" (Algorithm) Header Parameter missing or invalid');
  }
  if (shared[0] && !shared[0].has(alg)) {
    throw new JOSEAlgNotAllowed('"alg" (Algorithm) Header Parameter value not allowed');
  }
  if (b64) {
    if (typeof inputPayload !== "string") {
      throw new JWSInvalid("JWS Payload must be a string");
    }
  } else if (typeof inputPayload !== "string" && !(inputPayload instanceof Uint8Array)) {
    throw new JWSInvalid("JWS Payload must be a string or an Uint8Array instance");
  }
  let resolvedKey = false;
  if (typeof key === "function") {
    key = await key(parsedProt, jws);
    resolvedKey = true;
  }
  const entry = jwsAlgorithm(alg);
  const data = concat(encodedProtected !== void 0 ? encode(encodedProtected) : new Uint8Array(), encode("."), typeof inputPayload === "string" ? b64 ? shared[2] ??= encodeBase64url(inputPayload, "payload", JWSInvalid) : encoder.encode(inputPayload) : inputPayload);
  const signature = decodeBase64url(jws.signature, "signature", JWSInvalid);
  const k = await prepareKey(entry, key, "verify");
  const verified = await verify(entry, k, signature, data);
  if (!verified) {
    throw new JWSSignatureVerificationFailed();
  }
  let payload;
  if (b64) {
    payload = decodeBase64url(inputPayload, "payload", JWSInvalid);
  } else if (typeof inputPayload === "string") {
    payload = encoder.encode(inputPayload);
  } else {
    payload = inputPayload;
  }
  return [payload, parsedProt, b64, k, resolvedKey];
}
__name(verifySignature, "verifySignature");
async function verifyCompact(jws, shared, key) {
  if (jws instanceof Uint8Array) {
    jws = decoder.decode(jws);
  }
  if (typeof jws !== "string") {
    throw new JWSInvalid("Compact JWS must be a string or Uint8Array");
  }
  const { 0: protectedHeader, 1: payload, 2: signature, length } = jws.split(".");
  if (length !== 3) {
    throw new JWSInvalid("Invalid Compact JWS");
  }
  return verifySignature({ payload, protected: protectedHeader, signature }, shared, key);
}
__name(verifyCompact, "verifyCompact");

// ../cloud/node_modules/jose/dist/webapi/lib/jwt_claims_set.js
var epoch = /* @__PURE__ */ __name((date) => Math.floor(date.getTime() / 1e3), "epoch");
var multipliers = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
  w: 604800,
  y: 31557600
};
var REGEX = /^(\+|\-)? ?(\d+|\d+\.\d+) ?(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)(?: (ago|from now))?$/i;
var checkFailed = "check_failed";
function secs(str) {
  const matched = REGEX.exec(str);
  if (!matched || matched[4] && matched[1]) {
    throw new TypeError("Invalid time period format");
  }
  const value = parseFloat(matched[2]);
  const numericDate = Math.round(value * multipliers[matched[3][0].toLowerCase()]);
  if (matched[1] === "-" || matched[4] === "ago") {
    return -numericDate;
  }
  return numericDate;
}
__name(secs, "secs");
function validateInput(label, input) {
  if (!Number.isFinite(input)) {
    throw new TypeError(`Invalid ${label} input`);
  }
  return input;
}
__name(validateInput, "validateInput");
var normalizeTyp = /* @__PURE__ */ __name((value) => {
  if (value.includes("/")) {
    return value.toLowerCase();
  }
  return `application/${value.toLowerCase()}`;
}, "normalizeTyp");
var checkAudiencePresence = /* @__PURE__ */ __name((audPayload, audOption) => {
  if (typeof audPayload === "string") {
    return audOption.includes(audPayload);
  }
  if (Array.isArray(audPayload)) {
    return audOption.some((aud) => audPayload.includes(aud));
  }
  return false;
}, "checkAudiencePresence");
function validateNumericDate(payload, claim, required = false) {
  const value = payload[claim];
  if (value === void 0 && !required)
    return void 0;
  if (typeof value !== "number") {
    throw new JWTClaimValidationFailed(`"${claim}" claim must be a number`, payload, claim, "invalid");
  }
  return value;
}
__name(validateNumericDate, "validateNumericDate");
function unexpectedClaim(payload, claim) {
  throw new JWTClaimValidationFailed(`unexpected "${claim}" claim value`, payload, claim, checkFailed);
}
__name(unexpectedClaim, "unexpectedClaim");
function validateClaimsSet(protectedHeader, encodedPayload, options = {}) {
  let payload;
  try {
    payload = JSON.parse(strictDecoder.decode(encodedPayload));
  } catch {
  }
  if (!isObject(payload)) {
    throw new JWTInvalid("JWT Claims Set must be a top-level JSON object");
  }
  const { typ } = options;
  if (typ && (typeof protectedHeader.typ !== "string" || normalizeTyp(protectedHeader.typ) !== normalizeTyp(typ))) {
    throw new JWTClaimValidationFailed('unexpected "typ" JWT header value', payload, "typ", checkFailed);
  }
  const { requiredClaims = [], issuer, subject, audience, maxTokenAge } = options;
  const presenceCheck = [...requiredClaims];
  if (maxTokenAge !== void 0)
    presenceCheck.push("iat");
  if (audience !== void 0)
    presenceCheck.push("aud");
  if (subject !== void 0)
    presenceCheck.push("sub");
  if (issuer !== void 0)
    presenceCheck.push("iss");
  for (const claim of new Set(presenceCheck.reverse())) {
    if (!Object.hasOwn(payload, claim)) {
      throw new JWTClaimValidationFailed(`missing required "${claim}" claim`, payload, claim, "missing");
    }
  }
  if (issuer !== void 0 && !(Array.isArray(issuer) ? issuer : [issuer]).includes(payload.iss)) {
    unexpectedClaim(payload, "iss");
  }
  if (subject !== void 0 && payload.sub !== subject) {
    unexpectedClaim(payload, "sub");
  }
  if (audience !== void 0 && !checkAudiencePresence(payload.aud, typeof audience === "string" ? [audience] : audience)) {
    unexpectedClaim(payload, "aud");
  }
  const { clockTolerance } = options;
  let tolerance = 0;
  if (typeof clockTolerance === "string") {
    tolerance = secs(clockTolerance);
  } else if (clockTolerance !== void 0) {
    if (typeof clockTolerance !== "number") {
      throw new TypeError("Invalid clockTolerance option type");
    }
    tolerance = clockTolerance;
  }
  validateInput("clockTolerance option", tolerance);
  const { currentDate } = options;
  const now = validateInput("currentDate option", epoch(currentDate || /* @__PURE__ */ new Date()));
  const iat = validateNumericDate(payload, "iat", maxTokenAge !== void 0);
  const nbf = validateNumericDate(payload, "nbf");
  if (nbf !== void 0) {
    if (nbf > now + tolerance) {
      throw new JWTClaimValidationFailed('"nbf" claim timestamp check failed', payload, "nbf", checkFailed);
    }
  }
  const exp = validateNumericDate(payload, "exp");
  if (exp !== void 0) {
    if (exp <= now - tolerance) {
      throw new JWTExpired('"exp" claim timestamp check failed', payload, "exp", checkFailed);
    }
  }
  if (maxTokenAge !== void 0) {
    const age = now - iat;
    const max = typeof maxTokenAge === "number" ? maxTokenAge : secs(maxTokenAge);
    if (age - tolerance > max) {
      throw new JWTExpired('"iat" claim timestamp check failed (too far in the past)', payload, "iat", checkFailed);
    }
    if (age < 0 - tolerance) {
      throw new JWTClaimValidationFailed('"iat" claim timestamp check failed (it should be in the past)', payload, "iat", checkFailed);
    }
  }
  return payload;
}
__name(validateClaimsSet, "validateClaimsSet");

// ../cloud/node_modules/jose/dist/webapi/jwt/verify.js
async function jwtVerify(jwt, key, options) {
  const verified = await verifyCompact(jwt, prepareVerify(options), key);
  if (!verified[2]) {
    throw new JWTInvalid("JWTs MUST NOT use unencoded payload");
  }
  const payload = validateClaimsSet(verified[1], verified[0], options);
  const result = { payload, protectedHeader: verified[1] };
  if (typeof key === "function") {
    return { ...result, key: verified[3] };
  }
  return result;
}
__name(jwtVerify, "jwtVerify");

// ../cloud/node_modules/jose/dist/webapi/jwks/local.js
function signatureAlgorithm(alg) {
  const entry = typeof alg === "string" ? JWS[alg] : void 0;
  if (!entry || entry.secret) {
    throw new JOSENotSupported('Unsupported "alg" value for a JSON Web Key Set');
  }
  return entry;
}
__name(signatureAlgorithm, "signatureAlgorithm");
function isJWKSLike(jwks) {
  if (!jwks || typeof jwks !== "object") {
    return false;
  }
  const { keys } = jwks;
  return Array.isArray(keys) && keys.every(isObject);
}
__name(isJWKSLike, "isJWKSLike");
var LocalJWKSetImpl = class {
  static {
    __name(this, "LocalJWKSetImpl");
  }
  #jwks;
  #cached = /* @__PURE__ */ new WeakMap();
  constructor(jwks) {
    if (!isJWKSLike(jwks)) {
      throw new JWKSInvalid("JSON Web Key Set malformed");
    }
    this.#jwks = structuredClone(jwks);
  }
  jwks() {
    return this.#jwks;
  }
  async getKey(protectedHeader, token) {
    const { alg, kid } = { ...protectedHeader, ...token?.header };
    const entry = signatureAlgorithm(alg);
    const candidates = this.#jwks.keys.filter((jwk2) => entry.kty.includes(jwk2.kty) && (typeof kid !== "string" || kid === jwk2.kid) && (!(typeof jwk2.alg === "string" || jwk2.kty === "AKP") || alg === jwk2.alg) && (typeof jwk2.use !== "string" || jwk2.use === "sig") && (!Array.isArray(jwk2.key_ops) || jwk2.key_ops.includes("verify")) && (!entry.crv || jwk2.crv === entry.crv));
    const { 0: jwk, length } = candidates;
    if (length === 0) {
      throw new JWKSNoMatchingKey();
    }
    if (length !== 1) {
      const error = new JWKSMultipleMatchingKeys();
      const _cached = this.#cached;
      error[Symbol.asyncIterator] = async function* () {
        for (const jwk2 of candidates) {
          try {
            yield await importWithAlgCache(_cached, jwk2, entry);
          } catch {
          }
        }
      };
      throw error;
    }
    return importWithAlgCache(this.#cached, jwk, entry);
  }
};
async function importWithAlgCache(cache2, jwk, entry) {
  const cached2 = cache2.get(jwk) || cache2.set(jwk, { __proto__: null }).get(jwk);
  if (cached2[entry.alg] === void 0) {
    const key = await jwkToKey(entry, { ...jwk, alg: entry.alg, ext: true });
    if (key.type !== "public") {
      throw new JWKSInvalid("JSON Web Key Set members must be public keys");
    }
    cached2[entry.alg] = key;
  }
  return cached2[entry.alg];
}
__name(importWithAlgCache, "importWithAlgCache");
function createLocalJWKSet(jwks) {
  const set = new LocalJWKSetImpl(jwks);
  const localJWKSet = /* @__PURE__ */ __name(async (protectedHeader, token) => set.getKey(protectedHeader, token), "localJWKSet");
  Object.defineProperty(localJWKSet, "jwks", {
    value: /* @__PURE__ */ __name(() => structuredClone(set.jwks()), "value")
  });
  return localJWKSet;
}
__name(createLocalJWKSet, "createLocalJWKSet");

// ../cloud/node_modules/jose/dist/webapi/jwks/remote.js
function isCloudflareWorkers() {
  return typeof WebSocketPair !== "undefined" || typeof navigator !== "undefined" && true || typeof EdgeRuntime !== "undefined" && EdgeRuntime === "vercel";
}
__name(isCloudflareWorkers, "isCloudflareWorkers");
var USER_AGENT;
if (typeof navigator === "undefined" || !"Cloudflare-Workers"?.startsWith?.("Mozilla/5.0 ")) {
  const NAME = "jose";
  const VERSION = "v6.2.9";
  USER_AGENT = `${NAME}/${VERSION}`;
}
var customFetch = /* @__PURE__ */ Symbol();
async function fetchJwks(url, headers, signal, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    method: "GET",
    signal,
    redirect: "manual",
    headers
  }).catch((err) => {
    if (err.name === "TimeoutError") {
      throw new JWKSTimeout();
    }
    throw err;
  });
  if (response.status !== 200) {
    throw new JOSEError("Expected 200 OK from the JSON Web Key Set HTTP response");
  }
  try {
    return await response.json();
  } catch {
    throw new JOSEError("Failed to parse the JSON Web Key Set HTTP response as JSON");
  }
}
__name(fetchJwks, "fetchJwks");
var jwksCache = /* @__PURE__ */ Symbol();
function isFreshJwksCache(input, cacheMaxAge) {
  if (typeof input !== "object" || input === null) {
    return false;
  }
  if (!("uat" in input) || typeof input.uat !== "number" || Date.now() - input.uat >= cacheMaxAge) {
    return false;
  }
  if (!("jwks" in input) || !isObject(input.jwks) || !Array.isArray(input.jwks.keys) || !Array.prototype.every.call(input.jwks.keys, isObject)) {
    return false;
  }
  return true;
}
__name(isFreshJwksCache, "isFreshJwksCache");
var RemoteJWKSetImpl = class {
  static {
    __name(this, "RemoteJWKSetImpl");
  }
  #url;
  #timeoutDuration;
  #cooldownDuration;
  #cacheMaxAge;
  #jwksTimestamp;
  #pendingFetch;
  #headers;
  #customFetch;
  #local;
  #cache;
  constructor(url, options) {
    if (!(url instanceof URL)) {
      throw new TypeError("url must be an instance of URL");
    }
    this.#url = new URL(url.href);
    const opts = options ?? {};
    this.#timeoutDuration = typeof opts.timeoutDuration === "number" ? opts.timeoutDuration : 5e3;
    this.#cooldownDuration = typeof opts.cooldownDuration === "number" ? opts.cooldownDuration : 3e4;
    this.#cacheMaxAge = typeof opts.cacheMaxAge === "number" ? opts.cacheMaxAge : 6e5;
    this.#headers = new Headers(opts.headers);
    if (USER_AGENT && !this.#headers.has("User-Agent")) {
      this.#headers.set("User-Agent", USER_AGENT);
    }
    if (!this.#headers.has("accept")) {
      this.#headers.set("accept", "application/json");
      this.#headers.append("accept", "application/jwk-set+json");
    }
    this.#customFetch = opts[customFetch];
    const cache2 = opts[jwksCache];
    if (cache2 !== void 0) {
      this.#cache = cache2;
      if (isFreshJwksCache(cache2, this.#cacheMaxAge)) {
        this.#jwksTimestamp = this.#cache.uat;
        this.#local = createLocalJWKSet(this.#cache.jwks);
      }
    }
  }
  pendingFetch() {
    return !!this.#pendingFetch;
  }
  #validFor(duration) {
    return typeof this.#jwksTimestamp === "number" && Date.now() < this.#jwksTimestamp + duration;
  }
  coolingDown() {
    return this.#validFor(this.#cooldownDuration);
  }
  fresh() {
    return this.#validFor(this.#cacheMaxAge);
  }
  jwks() {
    return this.#local?.jwks();
  }
  async getKey(protectedHeader, token) {
    if (!this.#local || !this.fresh()) {
      await this.reload();
    }
    try {
      return await this.#local(protectedHeader, token);
    } catch (err) {
      if (err instanceof JWKSNoMatchingKey) {
        if (this.coolingDown() === false) {
          await this.reload();
          return this.#local(protectedHeader, token);
        }
      }
      throw err;
    }
  }
  async reload() {
    if (this.#pendingFetch && isCloudflareWorkers()) {
      this.#pendingFetch = void 0;
    }
    this.#pendingFetch ||= fetchJwks(this.#url.href, this.#headers, AbortSignal.timeout(this.#timeoutDuration), this.#customFetch).then((json2) => {
      this.#local = createLocalJWKSet(json2);
      if (this.#cache) {
        this.#cache.uat = Date.now();
        this.#cache.jwks = json2;
      }
      this.#jwksTimestamp = Date.now();
    }).finally(() => {
      this.#pendingFetch = void 0;
    });
    await this.#pendingFetch;
  }
};
function createRemoteJWKSet(url, options) {
  const set = new RemoteJWKSetImpl(url, options);
  const remoteJWKSet = /* @__PURE__ */ __name(async (protectedHeader, token) => set.getKey(protectedHeader, token), "remoteJWKSet");
  Object.defineProperties(remoteJWKSet, {
    coolingDown: {
      get: /* @__PURE__ */ __name(() => set.coolingDown(), "get"),
      enumerable: true
    },
    fresh: {
      get: /* @__PURE__ */ __name(() => set.fresh(), "get"),
      enumerable: true
    },
    reload: {
      value: /* @__PURE__ */ __name(() => set.reload(), "value"),
      enumerable: true
    },
    reloading: {
      get: /* @__PURE__ */ __name(() => set.pendingFetch(), "get"),
      enumerable: true
    },
    jwks: {
      value: /* @__PURE__ */ __name(() => set.jwks(), "value"),
      enumerable: true
    }
  });
  return remoteJWKSet;
}
__name(createRemoteJWKSet, "createRemoteJWKSet");

// ../cloud/src/auth.ts
var GOOGLE_KEYS = new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
var remoteKeys = null;
function googleKeys() {
  remoteKeys ??= createRemoteJWKSet(GOOGLE_KEYS, { cacheMaxAge: 60 * 6e4 });
  return remoteKeys;
}
__name(googleKeys, "googleKeys");
async function verifyIdToken(token, projectId, keys = googleKeys()) {
  if (projectId.length === 0 || token.length === 0 || token.length > 8192) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["RS256"],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`
    });
    const uid = payload.sub;
    if (typeof uid !== "string" || uid.length === 0 || uid.length > 128) return null;
    const authTime = payload["auth_time"];
    if (typeof authTime === "number" && authTime > Math.floor(Date.now() / 1e3) + 60) return null;
    if (typeof payload.exp !== "number") return null;
    const email = typeof payload["email"] === "string" ? payload["email"] : null;
    return { uid, email, exp: payload.exp };
  } catch {
    return null;
  }
}
__name(verifyIdToken, "verifyIdToken");

// src/projects.ts
import { DurableObject } from "cloudflare:workers";

// ../../packages/collab/src/invite.ts
var PREFIX = "adcode1:";
var MAX_LABEL = 64;
function fromBase64Url(text2) {
  if (!/^[A-Za-z0-9\-_]*$/.test(text2)) return null;
  const padded = text2.replace(/-/g, "+").replace(/_/g, "/");
  const remainder = padded.length % 4;
  if (remainder === 1) return null;
  try {
    const binary = atob(padded + "=".repeat(remainder === 0 ? 0 : 4 - remainder));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}
__name(fromBase64Url, "fromBase64Url");
function isPlausibleHost(host) {
  if (host.length === 0 || host.length > 253) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return host.split(".").every((part) => {
      const value = Number(part);
      return value <= 255 && String(value) === part;
    });
  }
  if (/^[\d.]+$/.test(host)) return false;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i.test(host);
}
__name(isPlausibleHost, "isPlausibleHost");
function isPlausiblePort(port) {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}
__name(isPlausiblePort, "isPlausiblePort");
function decodeInvite(code) {
  if (typeof code !== "string") return null;
  const trimmed = code.trim();
  if (!trimmed.startsWith(PREFIX)) return null;
  const bytes = fromBase64Url(trimmed.slice(PREFIX.length));
  if (bytes === null || bytes.length === 0) return null;
  let parsed;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed;
  const host = record["h"];
  const port = record["p"];
  const token = record["t"];
  const label = record["l"];
  const project = record["r"];
  if (typeof host !== "string" || !isPlausibleHost(host)) return null;
  if (typeof port !== "number" || !isPlausiblePort(port)) return null;
  if (typeof token !== "string" || token.length === 0 || token.length > 128) return null;
  if (typeof label !== "string" || label.length > MAX_LABEL) return null;
  if (project !== void 0 && (typeof project !== "string" || project.length > 200 || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(project))) return null;
  return { host, port, token, label, ...project === void 0 ? {} : { project } };
}
__name(decodeInvite, "decodeInvite");

// ../../packages/collab/src/projects.ts
var PROJECT_PLANS = {
  free: { projects: 1, members: 3 },
  weekly: { projects: 3, members: 5 },
  monthly: { projects: 5, members: 8 },
  pro: { projects: 15, members: 15 },
  max: { projects: 50, members: 30 },
  unlimited: { projects: 100, members: 50 }
};
function projectLimits(entitlement, now) {
  const plan = entitlement && entitlement.endsAt > now && Object.hasOwn(PROJECT_PLANS, entitlement.plan) ? entitlement.plan : "free";
  return { plan, ...PROJECT_PLANS[plan] };
}
__name(projectLimits, "projectLimits");
var PROJECT_INVITE = /^adproject:([a-f0-9]{64}):([a-f0-9]{64})$/;
var validRepository = /* @__PURE__ */ __name((value) => typeof value === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) && value.length <= 200, "validRepository");

// src/projects.ts
var ProjectError = class extends Error {
  constructor(status, message2) {
    super(message2);
    this.status = status;
  }
  status;
  static {
    __name(this, "ProjectError");
  }
};
var deny = /* @__PURE__ */ __name((status, message2) => {
  throw new ProjectError(status, message2);
}, "deny");
var secret = /* @__PURE__ */ __name(() => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", ""), "secret");
var text = /* @__PURE__ */ __name((value, label, maximum) => typeof value === "string" && value.trim().length > 0 && value.length <= maximum ? value.trim() : deny(400, `${label} must contain 1\u2013${maximum} characters.`), "text");
var identifier = /* @__PURE__ */ __name((value) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : deny(400, "Invalid identifier."), "identifier");
var ProjectDirectory = class extends DurableObject {
  static {
    __name(this, "ProjectDirectory");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY, name TEXT, repository TEXT, ownerId TEXT, owned INTEGER, archived INTEGER)");
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS entitlement(id INTEGER PRIMARY KEY CHECK(id=1), plan TEXT NOT NULL, endsAt INTEGER NOT NULL)");
  }
  limits() {
    const entitlement = this.ctx.storage.sql.exec("SELECT plan, endsAt FROM entitlement WHERE id=1").toArray()[0];
    return projectLimits(entitlement ?? null, Date.now());
  }
  setEntitlement(value) {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO entitlement VALUES(1,?,?)", value.plan, value.endsAt);
  }
  entries() {
    return this.ctx.storage.sql.exec("SELECT * FROM entries ORDER BY name").toArray();
  }
  reserve(entry) {
    return this.ctx.storage.transactionSync(() => {
      const previous = this.ctx.storage.sql.exec("SELECT * FROM entries WHERE id=?", entry.id).toArray()[0];
      if (previous?.owned && !previous.archived) return;
      const count = this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM entries WHERE owned=1 AND archived=0").one().n;
      const limits = this.limits();
      if (count >= limits.projects) deny(402, `${limits.plan === "free" ? "Free" : limits.plan} allows ${limits.projects} owned project${limits.projects === 1 ? "" : "s"}. Archive a project or upgrade for more.`);
      this.ctx.storage.sql.exec("INSERT OR REPLACE INTO entries VALUES(?,?,?,?,1,0)", entry.id, entry.name, entry.repository, entry.ownerId);
    });
  }
  remember(entry) {
    if (this.entries().length >= 500 && !this.entries().some((e) => e.id === entry.id)) deny(409, "Your shared-project library is full.");
    this.ctx.storage.sql.exec("INSERT INTO entries VALUES(?,?,?,?,0,0) ON CONFLICT(id) DO UPDATE SET name=excluded.name", entry.id, entry.name, entry.repository, entry.ownerId);
  }
  archive(id) {
    this.ctx.storage.sql.exec("UPDATE entries SET archived=1 WHERE id=?", id);
  }
  forget(id) {
    this.ctx.storage.sql.exec("DELETE FROM entries WHERE id=? AND owned=0", id);
  }
};
var SharedProject = class extends DurableObject {
  static {
    __name(this, "SharedProject");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS project(id TEXT PRIMARY KEY, name TEXT, repository TEXT, ownerId TEXT, archived INTEGER, invite TEXT, liveInvite TEXT, liveHost TEXT, liveUntil INTEGER)");
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS members(uid TEXT PRIMARY KEY, name TEXT NOT NULL, joinedAt INTEGER NOT NULL)");
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,title TEXT NOT NULL,createdBy TEXT NOT NULL,createdAt INTEGER NOT NULL,updatedAt INTEGER NOT NULL,pendingUid TEXT,pendingKey TEXT,pendingUntil INTEGER NOT NULL DEFAULT 0)");
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS messages(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL,sessionId TEXT NOT NULL,authorId TEXT NOT NULL,authorName TEXT NOT NULL,kind TEXT NOT NULL,text TEXT NOT NULL,at INTEGER NOT NULL,UNIQUE(sessionId,authorId,id))");
    this.ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS messages_session ON messages(sessionId,seq)");
  }
  meta() {
    return this.ctx.storage.sql.exec("SELECT * FROM project").toArray()[0] ?? deny(404, "Project not found.");
  }
  member(uid) {
    return this.ctx.storage.sql.exec("SELECT * FROM members WHERE uid=?", uid).toArray()[0] ?? deny(403, "You are not a member of this project.");
  }
  writable(uid) {
    this.member(uid);
    if (this.meta().archived) deny(409, "This project is archived. Its chat history is read-only.");
  }
  owner(uid) {
    const meta = this.meta();
    if (meta.ownerId !== uid) deny(403, "Only the owner can manage this project.");
    return meta;
  }
  async summary(uid) {
    this.member(uid);
    const meta = this.meta(), limits = await ownerLimits(this.env, meta.ownerId);
    return { id: meta.id, name: meta.name, repository: meta.repository, ownerId: meta.ownerId, archived: !!meta.archived, memberCount: this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM members").one().n, memberLimit: limits.members };
  }
  initialize(id, uid, name, repository, displayName) {
    this.ctx.storage.transactionSync(() => {
      const previous = this.ctx.storage.sql.exec("SELECT * FROM project").toArray()[0];
      if (previous && (previous.ownerId !== uid || previous.repository !== repository)) deny(409, "Project identity does not match.");
      if (previous) this.ctx.storage.sql.exec("UPDATE project SET archived=0 WHERE id=?", id);
      else this.ctx.storage.sql.exec("INSERT INTO project VALUES(?,?,?,?,0,?,NULL,NULL,0)", id, name, repository, uid, secret());
      this.ctx.storage.sql.exec("INSERT INTO members VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET name=excluded.name", uid, displayName, Date.now());
    });
  }
  async admit(uid, name, key) {
    const meta = this.meta(), limits = await ownerLimits(this.env, meta.ownerId);
    this.ctx.storage.transactionSync(() => {
      const current = this.meta();
      if (current.archived || current.invite !== key) deny(403, "This project invite has expired or was replaced.");
      const exists = this.ctx.storage.sql.exec("SELECT uid FROM members WHERE uid=?", uid).toArray().length > 0;
      if (!exists && this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM members").one().n >= limits.members) deny(402, `This project's ${limits.plan} plan allows ${limits.members} people, including the owner. Ask the owner to upgrade or remove a member.`);
      this.ctx.storage.sql.exec("INSERT INTO members VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET name=excluded.name", uid, name, Date.now());
    });
    return { id: meta.id, name: meta.name, repository: meta.repository, ownerId: meta.ownerId };
  }
  canUse(uid) {
    this.writable(uid);
    return { repository: this.meta().repository };
  }
  async snapshot(uid, selected, before) {
    const summary = await this.summary(uid);
    this.member(uid);
    const meta = this.meta();
    const sessions = this.ctx.storage.sql.exec("SELECT * FROM sessions ORDER BY updatedAt DESC LIMIT 100").toArray();
    const session = selected ? sessions.find((s) => s.id === selected) : sessions[0];
    if (selected && !session) deny(404, "Chat session not found in this project.");
    const rows = session ? this.ctx.storage.sql.exec("SELECT seq,id,sessionId,authorId,authorName,kind,text,at FROM messages WHERE sessionId=? AND seq<? ORDER BY seq DESC LIMIT 101", session.id, before ?? Number.MAX_SAFE_INTEGER).toArray() : [];
    const members = this.ctx.storage.sql.exec("SELECT uid,name,joinedAt,(SELECT COUNT(*) FROM messages WHERE authorId=members.uid AND kind='member') messages,(SELECT COUNT(*) FROM sessions WHERE createdBy=members.uid) sessions FROM members ORDER BY joinedAt").toArray();
    return { ...summary, selfId: uid, members, sessions: sessions.map((s) => ({ id: s.id, title: s.title, createdBy: s.createdBy, createdAt: s.createdAt, updatedAt: s.updatedAt, pending: s.pendingUntil > Date.now() })), messages: rows.slice(0, 100).reverse(), selectedSession: session?.id ?? null, hasOlder: rows.length > 100, invite: uid === meta.ownerId ? `adproject:${meta.id}:${meta.invite}` : null, liveInvite: meta.liveUntil > Date.now() ? meta.liveInvite : null };
  }
  createSession(uid, title, id) {
    this.writable(uid);
    if (this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM sessions").one().n >= 100) deny(409, "This project has reached its 100-session limit.");
    const now = Date.now();
    this.ctx.storage.sql.exec("INSERT OR IGNORE INTO sessions(id,title,createdBy,createdAt,updatedAt) VALUES(?,?,?,?,?)", id, title, uid, now, now);
    return id;
  }
  post(uid, sessionId, message2, id, ask) {
    return this.ctx.storage.transactionSync(() => {
      this.writable(uid);
      const member = this.member(uid);
      const session = this.ctx.storage.sql.exec("SELECT * FROM sessions WHERE id=?", sessionId).toArray()[0] ?? deny(404, "Chat session not found.");
      const duplicate = this.ctx.storage.sql.exec("SELECT seq FROM messages WHERE sessionId=? AND authorId=? AND id=?", sessionId, uid, id).toArray().length > 0;
      if (duplicate) return { duplicate: true, lease: null };
      if (ask && session.pendingUntil > Date.now()) deny(409, "The assistant is already replying in this session. You can still send a team message.");
      if (this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM messages WHERE sessionId=?", sessionId).one().n >= 5e3) deny(409, "Start a new session to continue this conversation.");
      const recent = this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM messages WHERE authorId=? AND at>?", uid, Date.now() - 6e4).one().n;
      if (recent >= 30) deny(429, "Please wait a moment before sending more messages.");
      this.ctx.storage.sql.exec("INSERT INTO messages(id,sessionId,authorId,authorName,kind,text,at) VALUES(?,?,?,?,'member',?,?)", id, sessionId, uid, member.name, message2, Date.now());
      const lease = ask ? secret() : null;
      if (ask) this.ctx.storage.sql.exec("UPDATE sessions SET pendingUid=?,pendingKey=?,pendingUntil=?,updatedAt=? WHERE id=?", uid, lease, Date.now() + 10 * 6e4, Date.now(), sessionId);
      else this.ctx.storage.sql.exec("UPDATE sessions SET updatedAt=? WHERE id=?", Date.now(), sessionId);
      return { duplicate: false, lease };
    });
  }
  finish(uid, sessionId, lease, message2, failed) {
    this.ctx.storage.transactionSync(() => {
      this.writable(uid);
      const session = this.ctx.storage.sql.exec("SELECT * FROM sessions WHERE id=?", sessionId).toArray()[0];
      if (!session || session.pendingUid !== uid || session.pendingKey !== lease || session.pendingUntil <= Date.now()) deny(409, "This assistant turn expired. Start a new one.");
      this.ctx.storage.sql.exec("INSERT INTO messages(id,sessionId,authorId,authorName,kind,text,at) VALUES(?,?,?,'Assistant',?,?,?)", crypto.randomUUID(), sessionId, uid, failed ? "error" : "assistant", message2, Date.now());
      this.ctx.storage.sql.exec("UPDATE sessions SET pendingUid=NULL,pendingKey=NULL,pendingUntil=0,updatedAt=? WHERE id=?", Date.now(), sessionId);
    });
  }
  renewTurn(uid, sessionId, lease) {
    this.writable(uid);
    const session = this.ctx.storage.sql.exec("SELECT * FROM sessions WHERE id=?", sessionId).toArray()[0];
    if (!session || session.pendingUid !== uid || session.pendingKey !== lease || session.pendingUntil <= Date.now()) deny(409, "This assistant turn expired.");
    this.ctx.storage.sql.exec("UPDATE sessions SET pendingUntil=? WHERE id=?", Date.now() + 10 * 6e4, sessionId);
  }
  remove(uid, target) {
    this.member(uid);
    const meta = this.meta();
    if (target === meta.ownerId) deny(409, "The owner must archive the project instead of leaving.");
    if (uid !== meta.ownerId && uid !== target) deny(403, "Only the owner can remove other members.");
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec("DELETE FROM members WHERE uid=?", target);
      this.ctx.storage.sql.exec("UPDATE project SET invite=?", secret());
    });
  }
  archive(uid) {
    this.owner(uid);
    this.ctx.storage.sql.exec("UPDATE project SET archived=1,liveInvite=NULL,liveUntil=0");
  }
  rotate(uid) {
    this.owner(uid);
    this.ctx.storage.sql.exec("UPDATE project SET invite=?", secret());
  }
  setLive(uid, invite) {
    this.writable(uid);
    if (invite === null && this.meta().liveHost !== uid) return;
    this.ctx.storage.sql.exec("UPDATE project SET liveInvite=?,liveHost=?,liveUntil=?", invite, uid, invite ? Date.now() + 24 * 60 * 6e4 : 0);
  }
  endLive(key) {
    const meta = this.meta();
    if (meta.liveInvite && decodeInvite(meta.liveInvite)?.token === key) this.ctx.storage.sql.exec("UPDATE project SET liveInvite=NULL,liveHost=NULL,liveUntil=0");
  }
};
async function boundedJson(request) {
  if (!request.body) return {};
  const reader = request.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (; ; ) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 128e3) {
        await reader.cancel();
        deny(413, "Request too large.");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const raw = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) deny(400, "Expected an object.");
    return raw;
  } catch (error) {
    if (error instanceof ProjectError) throw error;
    return deny(400, "Invalid JSON.");
  }
}
__name(boundedJson, "boundedJson");
async function ownerLimits(env, uid) {
  const entitlement = await env.ENTITLEMENTS.getPlan(uid);
  return projectLimits(entitlement, Date.now());
}
__name(ownerLimits, "ownerLimits");
async function refreshEntitlement(_request, env, uid) {
  const verified = await env.ENTITLEMENTS.getPlan(uid);
  await env.PROJECT_ACCOUNTS.getByName(uid).setEntitlement(verified);
}
__name(refreshEntitlement, "refreshEntitlement");
async function projectRoute(request, env, uid) {
  const url = new URL(request.url), directory = env.PROJECT_ACCOUNTS.getByName(uid);
  const json2 = /* @__PURE__ */ __name((value, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store" } }), "json");
  try {
    if (url.pathname === "/projects" && request.method === "GET") {
      await refreshEntitlement(request, env, uid);
      const entries = await directory.entries(), projects = [];
      for (const entry of entries) {
        try {
          projects.push(await env.SHARED_PROJECTS.getByName(entry.id).summary(uid));
        } catch {
        }
      }
      return json2({ projects, limits: await directory.limits(), owned: entries.filter((e) => e.owned && !e.archived).length });
    }
    const body = request.method === "GET" ? {} : await boundedJson(request);
    if (url.pathname === "/projects/create" && request.method === "POST") {
      if (!validRepository(body.repository)) deny(400, "Connect a GitHub repository before sharing this project.");
      await refreshEntitlement(request, env, uid);
      const repository = body.repository.toLowerCase(), name = text(body.name, "Project name", 100), displayName = text(body.displayName, "Your name", 64);
      const id2 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uid}\0${repository}`)))).map((v) => v.toString(16).padStart(2, "0")).join("");
      await directory.reserve({ id: id2, name, repository, ownerId: uid });
      const project2 = env.SHARED_PROJECTS.getByName(id2);
      await project2.initialize(id2, uid, name, repository, displayName);
      return json2(await project2.snapshot(uid));
    }
    if (url.pathname === "/projects/join" && request.method === "POST") {
      const match2 = PROJECT_INVITE.exec(text(body.invite, "Project invite", 300));
      if (!match2) deny(400, "Paste a shared-project invite beginning with adproject:.");
      const project2 = env.SHARED_PROJECTS.getByName(match2[1]);
      const entry = await project2.admit(uid, text(body.displayName, "Your name", 64), match2[2]);
      await directory.remember(entry);
      return json2(await project2.snapshot(uid));
    }
    const match = /^\/projects\/([a-f0-9]{64})(?:\/(sessions|messages|finish|renew|members|archive|invite|live))?$/.exec(url.pathname);
    if (!match) return json2({ error: "Not found." }, 404);
    const id = match[1], project = env.SHARED_PROJECTS.getByName(id), action = match[2];
    if (!action && request.method === "GET") {
      const selected = url.searchParams.get("session") ?? void 0, before = url.searchParams.has("before") ? Number(url.searchParams.get("before")) : void 0;
      if (before !== void 0 && (!Number.isSafeInteger(before) || before < 1)) deny(400, "Invalid history cursor.");
      return json2(await project.snapshot(uid, selected, before));
    }
    if (request.method !== "POST") return json2({ error: "Method not allowed." }, 405);
    if (action === "sessions") {
      const sessionId = await project.createSession(uid, text(body.title, "Session title", 100), identifier(body.id));
      return json2(await project.snapshot(uid, sessionId));
    }
    if (action === "messages") {
      const sessionId = identifier(body.sessionId), result = await project.post(uid, sessionId, text(body.text, "Message", 8e3), identifier(body.id), body.ask === true);
      return json2({ ...result, snapshot: await project.snapshot(uid, sessionId) });
    }
    if (action === "finish") {
      await project.finish(uid, identifier(body.sessionId), text(body.lease, "Turn", 100), text(body.text, "Assistant reply", 6e4), body.failed === true);
      return json2({ ok: true });
    }
    if (action === "renew") {
      await project.renewTurn(uid, identifier(body.sessionId), text(body.lease, "Turn", 100));
      return json2({ ok: true });
    }
    if (action === "members") {
      const target = text(body.uid, "Member", 128);
      await project.remove(uid, target);
      await env.ROOMS.getByName(id).removeAccount(target);
      await env.PROJECT_ACCOUNTS.getByName(target).forget(id);
      return json2({ ok: true });
    }
    if (action === "archive") {
      await project.archive(uid);
      await directory.archive(id);
      await env.ROOMS.getByName(id).endProject();
      return json2({ ok: true });
    }
    if (action === "invite") {
      await project.rotate(uid);
      return json2(await project.snapshot(uid));
    }
    if (action === "live") {
      await project.setLive(uid, body.invite === null ? null : text(body.invite, "Live invite", 2e3));
      return json2({ ok: true });
    }
    return json2({ error: "Not found." }, 404);
  } catch (error) {
    const message2 = error instanceof Error ? error.message : "Project service unavailable.";
    return json2({ error: message2.replace(/^remote exception: /, ""), upgrade: /allows .* (?:owned project|people)/.test(message2) }, error instanceof ProjectError ? error.status : /not a member|Only the owner|invite.*(?:expired|replaced)/.test(message2) ? 403 : /allows .* (?:owned project|people)/.test(message2) ? 402 : 409);
  }
}
__name(projectRoute, "projectRoute");

// src/priority.ts
import { DurableObject as DurableObject2, WorkerEntrypoint } from "cloudflare:workers";

// ../../services/api/src/requestPriority.ts
var REQUEST_PRIORITY = { free: 0, weekly: 1, monthly: 2, pro: 3, max: 4, unlimited: 5 };
function requestTier(state, now) {
  return state.plan && state.plan.endsAt > now && Object.hasOwn(REQUEST_PRIORITY, state.plan.id) ? state.plan.id : "free";
}
__name(requestTier, "requestTier");

// src/priority.ts
var PriorityQueue = class extends DurableObject2 {
  static {
    __name(this, "PriorityQueue");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY,uid TEXT,rank INTEGER,created INTEGER,expires INTEGER,active INTEGER,planEnds INTEGER)");
    this.ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS queue_order ON tickets(active,created)");
  }
  drain() {
    const now = Date.now();
    this.ctx.storage.sql.exec("DELETE FROM tickets WHERE expires<=?", now);
    this.ctx.storage.sql.exec("UPDATE tickets SET rank=0 WHERE planEnds<=?", now);
    const active = this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM tickets WHERE active=1").one().n;
    const rows = this.ctx.storage.sql.exec("SELECT * FROM tickets WHERE active=0 ORDER BY created-rank*2000 ASC, id ASC LIMIT ?", Math.max(0, 16 - active)).toArray();
    for (const row of rows) this.ctx.storage.sql.exec("UPDATE tickets SET active=1,expires=? WHERE id=?", now + 9e4, row.id);
  }
  enter(uid, plan) {
    return this.ctx.storage.transactionSync(() => {
      this.drain();
      const count = this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM tickets").one().n;
      if (count >= 256) return { error: "The provider queue is full. Please try again shortly." };
      const tier = requestTier({ plan }, Date.now()), perAccount = tier === "free" ? 2 : 8;
      if (this.ctx.storage.sql.exec("SELECT COUNT(*) n FROM tickets WHERE uid=?", uid).one().n >= perAccount) return { error: "Your account already has several requests in progress. Please wait for one to finish." };
      const id = crypto.randomUUID();
      this.ctx.storage.sql.exec("INSERT INTO tickets VALUES(?,?,?,?,?,0,?)", id, uid, REQUEST_PRIORITY[tier], Date.now(), Date.now() + 9e4, plan?.endsAt ?? 0);
      this.drain();
      return { id, admitted: this.ctx.storage.sql.exec("SELECT * FROM tickets WHERE id=?", id).one().active === 1, tier };
    });
  }
  check(uid, id) {
    this.drain();
    const ticket = this.ctx.storage.sql.exec("SELECT * FROM tickets WHERE id=? AND uid=?", id, uid).toArray()[0];
    return { admitted: ticket?.active === 1, expired: !ticket };
  }
  renew(uid, id) {
    this.drain();
    const ticket = this.ctx.storage.sql.exec("SELECT * FROM tickets WHERE id=? AND uid=? AND active=1", id, uid).toArray()[0];
    if (!ticket) return false;
    this.ctx.storage.sql.exec("UPDATE tickets SET expires=? WHERE id=?", Date.now() + 9e4, id);
    return true;
  }
  release(uid, id) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec("DELETE FROM tickets WHERE id=? AND uid=?", id, uid);
      this.drain();
    });
  }
};
var RequestPriority = class extends WorkerEntrypoint {
  static {
    __name(this, "RequestPriority");
  }
  providerQueue(pool) {
    if (!/^[a-z0-9_-]{1,80}$/.test(pool)) throw new Error("Invalid provider queue.");
    return this.env.REQUEST_QUEUES.getByName(pool);
  }
  enter(uid, pool, plan) {
    if (!uid || uid.length > 128) throw new Error("Invalid account.");
    return this.providerQueue(pool).enter(uid, plan);
  }
  check(uid, pool, id) {
    return this.providerQueue(pool).check(uid, id);
  }
  renew(uid, pool, id) {
    return this.providerQueue(pool).renew(uid, id);
  }
  release(uid, pool, id) {
    return this.providerQueue(pool).release(uid, id);
  }
};

// src/index.ts
var json = /* @__PURE__ */ __name((value, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store" } }), "json");
var secret2 = /* @__PURE__ */ __name(() => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", ""), "secret");
var CollabRoom = class extends DurableObject3 {
  static {
    __name(this, "CollabRoom");
  }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    let keys = await this.ctx.storage.get("keys");
    if (path === "/create") {
      return this.ctx.blockConcurrencyWhile(async () => {
        keys = await this.ctx.storage.get("keys");
        if (keys && keys.expires > Date.now() && (this.ctx.getWebSockets("host").length > 0 || keys.expires - Date.now() > 24 * 60 * 6e4 - 3e4)) return json({ error: "End your current shared project first. If its connection failed, wait 30 seconds before trying again." }, 409);
        const body = await request.json();
        if (typeof body.guestKey !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(body.guestKey)) return json({ error: "Invalid invite." }, 400);
        keys = { host: secret2(), guest: body.guestKey, expires: Date.now() + 24 * 60 * 6e4, generation: crypto.randomUUID(), ...body.projectId ? { projectId: body.projectId } : {} };
        await this.ctx.storage.put("keys", keys);
        await this.ctx.storage.setAlarm(keys.expires);
        return json({ hostKey: keys.host });
      });
    }
    if (!keys || keys.expires <= Date.now()) return json({ error: "This session ended. Ask for a new invite." }, 410);
    const role = path === "/host" ? "host" : path === "/guest" ? "guest" : null;
    if (!role || request.headers.get("authorization") !== `Bearer ${keys[role]}`) return json({ error: "Invalid invite." }, 403);
    let uid;
    if (keys.projectId) {
      const who = await verifyIdToken(request.headers.get("x-adcode-account-token") ?? "", this.env.FIREBASE_PROJECT_ID);
      if (!who) return json({ error: "Sign in and join this shared project first." }, 401);
      try {
        await this.env.SHARED_PROJECTS.getByName(keys.projectId).canUse(who.uid);
      } catch {
        return json({ error: "Join this project with its permanent project invite before entering the live session." }, 403);
      }
      uid = who.uid;
      if (this.ctx.getWebSockets().some((socket) => socket.deserializeAttachment().uid === uid)) return json({ error: "You are already connected to this project's live session." }, 409);
    }
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "WebSocket required." }, 426);
    if (role === "host" && this.ctx.getWebSockets("host").length) return json({ error: "Host already connected." }, 409);
    if (role === "guest" && (!this.ctx.getWebSockets("host").length || this.ctx.getWebSockets("guest").length >= (keys.projectId ? 63 : 31))) return json({ error: "The host is offline or the session is full." }, 409);
    const pair = new WebSocketPair();
    const meta = { role, ...uid ? { uid } : {}, id: crypto.randomUUID(), generation: keys.generation, minute: 0, count: 0, bytes: 0 };
    pair[1].serializeAttachment(meta);
    this.ctx.acceptWebSocket(pair[1], [role]);
    if (role === "guest") this.sendHost({ type: "connected", peer: meta.id });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  sendHost(value) {
    for (const socket of this.ctx.getWebSockets("host")) try {
      socket.send(JSON.stringify(value));
    } catch {
      socket.close(1011, "Connection failed");
    }
  }
  webSocketMessage(socket, raw) {
    const meta = socket.deserializeAttachment();
    if (typeof raw !== "string" || raw.length > 16 * 1024 * 1024) {
      socket.close(1009, "Frame too large");
      return;
    }
    const minute = Math.floor(Date.now() / 6e4);
    if (meta.minute !== minute) {
      meta.minute = minute;
      meta.count = 0;
      meta.bytes = 0;
    }
    meta.count++;
    meta.bytes += raw.length;
    if (meta.count > (meta.role === "host" ? 8e3 : 2e3) || meta.bytes > (meta.role === "host" ? 256 : 64) * 1024 * 1024) {
      socket.close(1008, "Session traffic limit");
      return;
    }
    socket.serializeAttachment(meta);
    if (meta.role === "guest") {
      this.sendHost({ type: "message", peer: meta.id, data: raw });
      return;
    }
    let frame;
    try {
      frame = JSON.parse(raw);
    } catch {
      socket.close(1003, "Invalid frame");
      return;
    }
    if (typeof frame.peer !== "string") return;
    for (const peer of this.ctx.getWebSockets("guest")) {
      if (peer.deserializeAttachment().id !== frame.peer) continue;
      if (frame.close === true) peer.close(1e3, "Removed by host");
      else if (typeof frame.data === "string") try {
        peer.send(frame.data);
      } catch {
        peer.close(1011, "Connection failed");
      }
    }
  }
  async webSocketClose(socket) {
    const meta = socket.deserializeAttachment();
    if (meta.role === "host" && (await this.ctx.storage.get("keys"))?.generation === meta.generation) await this.end();
    else this.sendHost({ type: "closed", peer: meta.id });
  }
  async webSocketError(socket) {
    socket.close(1011, "Connection failed");
    await this.webSocketClose(socket);
  }
  async end() {
    const keys = await this.ctx.storage.get("keys");
    if (keys?.projectId) await this.env.SHARED_PROJECTS.getByName(keys.projectId).endLive(keys.guest).catch(() => {
    });
    for (const socket of this.ctx.getWebSockets()) try {
      socket.close(1e3, "Session ended");
    } catch {
    }
    await this.ctx.storage.deleteAll();
  }
  async alarm() {
    await this.end();
  }
  async removeAccount(uid) {
    for (const socket of this.ctx.getWebSockets()) {
      const meta = socket.deserializeAttachment();
      if (meta.uid !== uid) continue;
      if (meta.role === "host") {
        await this.end();
        return;
      }
      socket.close(1008, "Project access removed");
    }
  }
  async endProject() {
    await this.end();
  }
};
var index_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true });
    if (url.pathname === "/projects" || url.pathname.startsWith("/projects/")) {
      const who = await verifyIdToken((request.headers.get("authorization") ?? "").replace(/^Bearer /, ""), env.FIREBASE_PROJECT_ID);
      if (!who?.email) return json({ error: "Sign in with Google, GitHub, or email to use shared projects." }, 401);
      return projectRoute(request, env, who.uid);
    }
    if (url.pathname === "/rooms" && request.method === "POST") {
      if (Number(request.headers.get("content-length") ?? 0) > 1024) return json({ error: "Request too large." }, 413);
      const who = await verifyIdToken((request.headers.get("authorization") ?? "").replace(/^Bearer /, ""), env.FIREBASE_PROJECT_ID);
      if (!who) return json({ error: "Sign in to share a project." }, 401);
      try {
        const body = await boundedJson(request);
        if (body.projectId !== void 0 && (typeof body.projectId !== "string" || !/^[a-f0-9]{64}$/.test(body.projectId))) return json({ error: "Invalid shared project." }, 400);
        if (typeof body.projectId === "string") await env.SHARED_PROJECTS.getByName(body.projectId).canUse(who.uid);
        const id = typeof body.projectId === "string" ? body.projectId : Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(who.uid)))).map((x) => x.toString(16).padStart(2, "0")).join("");
        const response = await env.ROOMS.getByName(id).fetch(new Request("https://room/create", { method: "POST", body: JSON.stringify(body) }));
        if (!response.ok) return response;
        return json({ ...await response.json(), id });
      } catch {
        return json({ error: "Could not create the session." }, 400);
      }
    }
    const match = /^\/room\/([a-f0-9]{64})\/(host|guest)$/.exec(url.pathname);
    if (!match) return json({ error: "Not found." }, 404);
    return env.ROOMS.getByName(match[1]).fetch(new Request(`https://room/${match[2]}`, request));
  }
};
export {
  CollabRoom,
  PriorityQueue,
  ProjectDirectory,
  RequestPriority,
  SharedProject,
  index_default as default
};
//# sourceMappingURL=index.js.map
