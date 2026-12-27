import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
  type KeyObject,
} from "node:crypto";

/**
 * Web Push (RFC 8030) with VAPID (RFC 8292) and aes128gcm (RFC 8291/8188).
 *
 * The browser keeps the subscription; the server stores its JSON in the
 * device's `push_token` as `platform = 'web'` and sends data-only payloads so
 * the service worker composes the notification. No new dependency: the
 * encryption and the ES256 assertion are built on `node:crypto`.
 */

export interface WebPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface WebPushVapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export type WebPushResult = {
  token: string;
  error?: "UNREGISTERED" | "INVALID_ARGUMENT" | "RETRY";
};

export interface WebPushPort {
  send(subscriptions: string[], data: Record<string, string>): Promise<WebPushResult[]>;
}

const DEFAULT_SUBJECT = "mailto:webpush@027apps.local";
const RECORD_SIZE = 4096;
const CONCURRENCY = 10;
const VAPID_TTL_SECONDS = 12 * 60 * 60;
const TTL_SECONDS = 24 * 60 * 60;
const MAX_PAYLOAD_BYTES = RECORD_SIZE - 86 - 17;

function base64url(value: Buffer): string {
  return value
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decodeBase64url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null;
  try {
    return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  } catch {
    return null;
  }
}

/**
 * Browser push services this server is willing to POST to. The endpoint comes
 * from the client, so accepting any https URL would be a blind SSRF (A10);
 * every shipping browser uses one of these services. Windows Notification
 * Service hostnames are per-region (`wns2-...notify.windows.com`).
 */
const PUSH_SERVICE_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
]);

function isPushServiceHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return PUSH_SERVICE_HOSTS.has(host) || host.endsWith(".notify.windows.com");
}

function validEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && isPushServiceHost(url.hostname);
  } catch {
    return false;
  }
}

/** A P-256 point must be on the curve or ECDH throws on every send. */
function isOnCurve(bytes: Buffer): boolean {
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    ecdh.computeSecret(bytes);
    return true;
  } catch {
    return false;
  }
}

function leftPad(bytes: Buffer, length: number): Buffer {
  if (bytes.length === length) return bytes;
  if (bytes.length > length) throw new RangeError(`expected at most ${length} bytes`);
  const padded = Buffer.alloc(length);
  bytes.copy(padded, length - bytes.length);
  return padded;
}

/** 65-byte uncompressed P-256 point starting with 0x04, on the curve. */
function validPublicKey(value: string): Buffer | null {
  const bytes = decodeBase64url(value);
  if (!bytes || bytes.length !== 65 || bytes[0] !== 0x04) return null;
  return isOnCurve(bytes) ? bytes : null;
}

/**
 * node:crypto serializes the ECDH scalar as minimal big-endian bytes, so a
 * leading zero byte is omitted (31 bytes). Accept 1..32 bytes and pad back to
 * the fixed 32-byte field to keep already-generated pairs usable.
 */
function validPrivateKey(value: string): Buffer | null {
  const bytes = decodeBase64url(value);
  if (!bytes || bytes.length < 1 || bytes.length > 32) return null;
  return leftPad(bytes, 32);
}

function validAuthSecret(value: string): Buffer | null {
  const bytes = decodeBase64url(value);
  if (!bytes || bytes.length !== 16) return null;
  return bytes;
}

export function parseWebPushSubscription(input: unknown): WebPushSubscription | null {
  let value = input;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!validEndpoint(record.endpoint)) return null;
  const keys = record.keys;
  if (!keys || typeof keys !== "object" || Array.isArray(keys)) return null;
  const { p256dh, auth } = keys as Record<string, unknown>;
  if (typeof p256dh !== "string" || typeof auth !== "string") return null;
  if (!validPublicKey(p256dh) || !validAuthSecret(auth)) return null;
  return {
    endpoint: record.endpoint,
    keys: { p256dh, auth },
  };
}

export function serializeWebPushSubscription(subscription: WebPushSubscription): string {
  return JSON.stringify({
    endpoint: subscription.endpoint,
    keys: {
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    },
  });
}

function privateKeyObject(privateKey: string, publicKey: string): KeyObject | null {
  const d = validPrivateKey(privateKey);
  const point = validPublicKey(publicKey);
  if (!d || !point) return null;
  try {
    return createPrivateKey({
      key: {
        kty: "EC",
        crv: "P-256",
        d: base64url(d),
        x: base64url(point.subarray(1, 33)),
        y: base64url(point.subarray(33, 65)),
      },
      format: "jwk",
    });
  } catch {
    return null;
  }
}

/**
 * Validates the VAPID pair and proves the public key belongs to the private
 * one. A config with an empty subject falls back to a local mailto; an
 * explicit subject must be `mailto:` or an `https:` URL, as RFC 8292 requires.
 */
export function resolveVapidConfig(input: {
  publicKey?: string | null;
  privateKey?: string | null;
  subject?: string | null;
}): WebPushVapidConfig | null {
  const publicKey = input.publicKey?.trim();
  const privateKey = input.privateKey?.trim();
  if (!publicKey || !privateKey) return null;
  const point = validPublicKey(publicKey);
  const d = validPrivateKey(privateKey);
  if (!point || !d) return null;

  const subject = input.subject?.trim() || DEFAULT_SUBJECT;
  if (!/^(mailto:.+@.+|https:\/\/.+)/.test(subject)) return null;

  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(d);
    if (!ecdh.getPublicKey().equals(point)) return null;
  } catch {
    return null;
  }

  const normalizedPrivateKey = base64url(d);
  if (!privateKeyObject(normalizedPrivateKey, publicKey)) return null;
  return { publicKey, privateKey: normalizedPrivateKey, subject };
}

/** Generates a fresh VAPID pair in the base64url form the env variables use. */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    publicKey: base64url(leftPad(ecdh.getPublicKey(), 65)),
    privateKey: base64url(leftPad(ecdh.getPrivateKey(), 32)),
  };
}

function hkdfExtract(salt: Buffer, ikm: Buffer): Buffer {
  return createHmac("sha256", salt).update(ikm).digest();
}

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const parts: Buffer[] = [];
  let block = Buffer.alloc(0);
  for (let counter = 1; parts.reduce((total, part) => total + part.length, 0) < length; counter += 1) {
    block = createHmac("sha256", prk)
      .update(Buffer.concat([block, info, Buffer.from([counter])]))
      .digest();
    parts.push(block);
  }
  return Buffer.concat(parts).subarray(0, length);
}

function encryptPayload(
  uaPublic: Buffer,
  authSecret: Buffer,
  payload: Buffer,
): Buffer | null {
  if (payload.length > MAX_PAYLOAD_BYTES) return null;

  const ephemeral = createECDH("prime256v1");
  ephemeral.generateKeys();
  const asPublic = ephemeral.getPublicKey();
  const shared = ephemeral.computeSecret(uaPublic);

  // RFC 8291 §3.3: the IKM binds both public keys and the auth secret.
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, authSecret, keyInfo, 32));

  // RFC 8188: the content coding derives CEK and nonce from a fresh salt.
  const salt = randomBytes(16);
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdfExpand(prk, Buffer.from("Content-Encoding: nonce\0"), 12);

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const encrypted = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([0x02])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header[20] = asPublic.length;
  asPublic.copy(header, 21);
  return Buffer.concat([header, encrypted]);
}

function vapidAssertion(
  config: WebPushVapidConfig,
  key: KeyObject,
  endpoint: string,
  nowSeconds: number,
): string {
  const header = base64url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64url(
    Buffer.from(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: nowSeconds + VAPID_TTL_SECONDS,
        sub: config.subject,
      }),
    ),
  );
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), {
    key,
    dsaEncoding: "ieee-p1363",
  });
  return `${header}.${claims}.${base64url(signature)}`;
}

export function createWebPushPush(
  input: {
    publicKey?: string | null;
    privateKey?: string | null;
    subject?: string | null;
  },
  fetchFn: typeof fetch = fetch,
  now: () => number = Date.now,
): WebPushPort | null {
  const resolved = resolveVapidConfig(input);
  if (!resolved) return null;
  const config: WebPushVapidConfig = resolved;
  const signingKey = privateKeyObject(config.privateKey, config.publicKey);
  if (!signingKey) return null;
  const keyObject: KeyObject = signingKey;

  async function sendOne(
    token: string,
    data: Record<string, string>,
  ): Promise<WebPushResult> {
    const subscription = parseWebPushSubscription(token);
    if (!subscription) return { token, error: "INVALID_ARGUMENT" };
    const uaPublic = validPublicKey(subscription.keys.p256dh)!;
    const authSecret = validAuthSecret(subscription.keys.auth)!;
    let body: Buffer | null = null;
    let assertion: string;
    try {
      body = encryptPayload(uaPublic, authSecret, Buffer.from(JSON.stringify(data), "utf8"));
      if (!body) return { token, error: "INVALID_ARGUMENT" };
      assertion = vapidAssertion(
        config,
        keyObject,
        subscription.endpoint,
        Math.floor(now() / 1000),
      );
    } catch {
      // A stored row can predate the registration checks or be edited through
      // RLS: never let one bad subscription abort the whole delivery batch.
      return { token, error: "INVALID_ARGUMENT" };
    }
    try {
      const res = await fetchFn(subscription.endpoint, {
        method: "POST",
        headers: {
          authorization: `vapid t=${assertion}, k=${config.publicKey}`,
          "content-encoding": "aes128gcm",
          "content-type": "application/octet-stream",
          ttl: String(TTL_SECONDS),
          urgency: "normal",
        },
        body: body as unknown as RequestInit["body"],
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return { token };
      if (res.status === 404 || res.status === 410) return { token, error: "UNREGISTERED" };
      if (res.status === 400 || res.status === 403 || res.status === 413) {
        return { token, error: "INVALID_ARGUMENT" };
      }
      // 401/403 on VAPID is a server configuration problem: retry, never revoke.
      return { token, error: "RETRY" };
    } catch {
      return { token, error: "RETRY" };
    }
  }

  return {
    async send(subscriptions, data) {
      const results: WebPushResult[] = [];
      for (let offset = 0; offset < subscriptions.length; offset += CONCURRENCY) {
        const chunk = subscriptions.slice(offset, offset + CONCURRENCY);
        results.push(...(await Promise.all(chunk.map((token) => sendOne(token, data)))));
      }
      return results;
    },
  };
}
