import {
  createDecipheriv,
  createECDH,
  createHmac,
  createPublicKey,
  randomBytes,
  verify,
} from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createWebPushPush,
  generateVapidKeys,
  parseWebPushSubscription,
  resolveVapidConfig,
  serializeWebPushSubscription,
  type WebPushSubscription,
} from "./web-push";

/**
 * Web Push (RFC 8030/8291/8188/8292). There is no browser endpoint in the test
 * environment, so the UA side is generated here: the test decrypts the body the
 * server encrypted to prove the aes128gcm record and the VAPID assertion are
 * what a real push service expects, and checks how responses map to the outbox.
 */

function base64url(value: Buffer): string {
  return value.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlDecode(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function hkdfExtract(salt: Buffer, ikm: Buffer): Buffer {
  return createHmac("sha256", salt).update(ikm).digest();
}

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const parts: Buffer[] = [];
  let block = Buffer.alloc(0);
  for (let counter = 1; Buffer.concat(parts).length < length; counter += 1) {
    block = createHmac("sha256", prk)
      .update(Buffer.concat([block, info, Buffer.from([counter])]))
      .digest();
    parts.push(block);
  }
  return Buffer.concat(parts).subarray(0, length);
}

interface UserAgent {
  subscription: WebPushSubscription;
  token: string;
  decrypt(body: Buffer): string;
}

function userAgent(endpoint = "https://fcm.googleapis.com/fcm/send/abc"): UserAgent {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const publicKey = ua.getPublicKey();
  const authSecret = randomBytes(16);
  const subscription: WebPushSubscription = {
    endpoint,
    keys: {
      p256dh: base64url(publicKey),
      auth: base64url(authSecret),
    },
  };
  const token = serializeWebPushSubscription(subscription);

  return {
    subscription,
    token,
    decrypt(body: Buffer): string {
      const salt = body.subarray(0, 16);
      const recordSize = body.readUInt32BE(16);
      if (recordSize !== 4096) throw new Error(`unexpected record size ${recordSize}`);
      const idLength = body[20]!;
      const serverPublic = body.subarray(21, 21 + idLength);
      const ciphertext = body.subarray(21 + idLength);
      const shared = ua.computeSecret(serverPublic);
      const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), publicKey, serverPublic]);
      const prkKey = hkdfExtract(authSecret, shared);
      const ikm = hkdfExpand(prkKey, keyInfo, 32);
      const prk = hkdfExtract(salt, ikm);
      const cek = hkdfExpand(prk, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
      const nonce = hkdfExpand(prk, Buffer.from("Content-Encoding: nonce\0"), 12);
      const tag = ciphertext.subarray(ciphertext.length - 16);
      const encrypted = ciphertext.subarray(0, ciphertext.length - 16);
      const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]);
      // RFC 8188: the last (and here only) record ends with the 0x02 delimiter.
      expect(plaintext.subarray(-1)).toEqual(Buffer.from([0x02]));
      return plaintext.subarray(0, -1).toString("utf8");
    },
  };
}

function fakeFetch(responses: Array<{ status?: number; body?: string }> = []) {
  const calls: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: Buffer;
  }[] = [];
  const fetchFn = vi.fn(async (input: string | URL, init: RequestInit = {}) => {
    calls.push({
      url: String(input),
      method: init.method ?? "GET",
      headers: Object.fromEntries(
        Object.entries((init.headers ?? {}) as Record<string, string>).map(([key, value]) => [
          key.toLowerCase(),
          value,
        ]),
      ),
      body: Buffer.isBuffer(init.body) ? init.body : Buffer.alloc(0),
    });
    const next = responses.shift() ?? {};
    return new Response(next.body ?? "", { status: next.status ?? 201 });
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, calls };
}

describe("parseWebPushSubscription", () => {
  it("accepts the JSON a PushSubscription serializes", () => {
    const ua = userAgent();
    expect(parseWebPushSubscription(JSON.parse(ua.token))).toEqual(ua.subscription);
    expect(parseWebPushSubscription(ua.token)).toEqual(ua.subscription);
  });

  it("rejects a non-https endpoint, missing keys or truncated key material", () => {
    const ua = userAgent();
    expect(
      parseWebPushSubscription({ ...ua.subscription, endpoint: "http://fcm.googleapis.com/x" }),
    ).toBeNull();
    expect(parseWebPushSubscription({ endpoint: ua.subscription.endpoint })).toBeNull();
    expect(
      parseWebPushSubscription({
        ...ua.subscription,
        keys: { p256dh: base64url(Buffer.alloc(10, 4)), auth: ua.subscription.keys.auth },
      }),
    ).toBeNull();
    expect(parseWebPushSubscription("not-json")).toBeNull();
    // A subscription is not an FCM token: arbitrary strings never pass.
    expect(parseWebPushSubscription("fcm-token-0001")).toBeNull();
  });

  it("refuses an endpoint outside the browser push services (A10)", () => {
    const ua = userAgent();
    for (const endpoint of [
      "https://attacker.example/collect",
      "https://fcm.googleapis.com.attacker.example/x",
      "https://169.254.169.254/latest/meta-data",
      "http://fcm.googleapis.com/fcm/send/abc",
    ]) {
      expect(parseWebPushSubscription({ ...ua.subscription, endpoint })).toBeNull();
    }
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-bl2p.notify.windows.com/w/?token=abc",
    ]) {
      expect(parseWebPushSubscription({ ...ua.subscription, endpoint })).not.toBeNull();
    }
  });

  it("refuses a 65-byte P-256 point that is not on the curve", () => {
    const ua = userAgent();
    const offCurve = base64url(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]));
    expect(
      parseWebPushSubscription({
        ...ua.subscription,
        keys: { ...ua.subscription.keys, p256dh: offCurve },
      }),
    ).toBeNull();
  });
});

describe("VAPID keys", () => {
  // A genuine P-256 pair whose scalar starts with 0x00: node:crypto's
  // getPrivateKey() returns the minimal 31 bytes instead of 32.
  const legacyPrivateKey = "-5tqbr_kuOyLPhV01RW_qoYyt_AbhLG6MBbpl6e6eA";
  const legacyKeys = {
    publicKey:
      "BJQS2kMx3smapsiuJ5LaIMVhVTn60N_05gR6wPdGUVP_h9y56FeJLffPJcQyYsJQ-Ti_Ybj4aZASzKx89c_NVwM",
    privateKey: legacyPrivateKey,
  };
  const paddedPrivateKey = base64url(
    Buffer.concat([Buffer.alloc(1), base64urlDecode(legacyPrivateKey)]),
  );

  it("generates a pair that resolves and rejects a mismatched pair", () => {
    const keys = generateVapidKeys();
    expect(resolveVapidConfig({ ...keys, subject: "mailto:ops@example.test" })).not.toBeNull();

    const other = generateVapidKeys();
    expect(resolveVapidConfig({ publicKey: other.publicKey, privateKey: keys.privateKey })).toBeNull();
    expect(resolveVapidConfig({ publicKey: "x", privateKey: keys.privateKey })).toBeNull();
  });

  it("accepts a legacy pair whose private key is a 31-byte base64url scalar", () => {
    expect(base64urlDecode(legacyPrivateKey)).toHaveLength(31);
    expect(legacyPrivateKey).toHaveLength(42);
    const resolved = resolveVapidConfig({ ...legacyKeys, subject: "mailto:ops@example.test" });
    expect(resolved).not.toBeNull();
    expect(resolved!.privateKey).toBe(paddedPrivateKey);
    expect(base64urlDecode(resolved!.privateKey)).toHaveLength(32);
    expect(createWebPushPush(legacyKeys)).not.toBeNull();
  });

  it("rejects private keys that are empty or longer than 32 bytes", () => {
    expect(resolveVapidConfig({ ...legacyKeys, privateKey: "" })).toBeNull();
    const tooLong = Buffer.concat([
      Buffer.from([1]),
      base64urlDecode(paddedPrivateKey),
    ]).toString("base64url");
    expect(resolveVapidConfig({ ...legacyKeys, privateKey: tooLong })).toBeNull();
    expect(resolveVapidConfig({ ...legacyKeys, publicKey: "x" })).toBeNull();
  });

  it("always generates a 32-byte private key and a resolvable pair", () => {
    for (let iteration = 0; iteration < 1024; iteration += 1) {
      const keys = generateVapidKeys();
      expect(base64urlDecode(keys.privateKey)).toHaveLength(32);
      expect(base64urlDecode(keys.publicKey)).toHaveLength(65);
      expect(resolveVapidConfig(keys)).not.toBeNull();
    }
  });
});

describe("createWebPushPush", () => {
  const keys = generateVapidKeys();

  it("returns null for an unusable configuration", () => {
    expect(createWebPushPush({ publicKey: "", privateKey: "" })).toBeNull();
    expect(createWebPushPush({ ...keys, subject: "http://not-a-mailto-or-https" })).toBeNull();
  });

  it("encrypts the data payload per RFC 8291 and signs the VAPID assertion", async () => {
    const ua = userAgent();
    const { fetchFn, calls } = fakeFetch([{ status: 201 }]);
    const push = createWebPushPush(
      { ...keys, subject: "mailto:ops@example.test" },
      fetchFn,
      () => Date.UTC(2026, 11, 26, 10, 0, 0),
    )!;

    const data = { key: "push.dates_reminder", module: "dates", resource_id: "ev-1" };
    const results = await push.send([ua.token], data);

    expect(results).toEqual([{ token: ua.token }]);
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe(ua.subscription.endpoint);
    expect(call.headers["content-encoding"]).toBe("aes128gcm");
    expect(call.headers["content-type"]).toBe("application/octet-stream");
    expect(call.headers.ttl).toBeTruthy();
    expect(call.headers.authorization).toMatch(/^vapid t=[^,]+, k=.+$/);
    expect(call.headers.authorization).toContain(`k=${keys.publicKey}`);

    const jwt = /^vapid t=([^,]+), k=/.exec(call.headers.authorization!)![1]!;
    const [header, claims, signature] = jwt.split(".");
    expect(JSON.parse(base64urlDecode(header!).toString())).toEqual({ typ: "JWT", alg: "ES256" });
    const parsedClaims = JSON.parse(base64urlDecode(claims!).toString()) as {
      aud: string;
      exp: number;
      sub: string;
    };
    expect(parsedClaims.aud).toBe("https://fcm.googleapis.com");
    expect(parsedClaims.sub).toBe("mailto:ops@example.test");
    expect(parsedClaims.exp).toBeGreaterThan(Math.floor(Date.UTC(2026, 11, 26, 10, 0, 0) / 1000));
    // Verify the ES256 signature against the raw P-256 VAPID public key.
    const p256 = Buffer.from(keys.publicKey.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    const x = p256.subarray(1, 33).toString("base64url");
    const y = p256.subarray(33, 65).toString("base64url");
    const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x, y }, format: "jwk" });
    expect(
      verify(
        "sha256",
        Buffer.from(`${header}.${claims}`),
        { key, dsaEncoding: "ieee-p1363" },
        base64urlDecode(signature!),
      ),
    ).toBe(true);

    expect(JSON.parse(ua.decrypt(call.body))).toEqual(data);
  });

  it("maps push-service answers to the outbox result shape", async () => {
    const tokens = [userAgent("https://fcm.googleapis.com/gone").token,
      userAgent("https://fcm.googleapis.com/bad").token,
      userAgent("https://fcm.googleapis.com/busy").token,
      userAgent("https://fcm.googleapis.com/unauthorized").token];
    const { fetchFn } = fakeFetch([
      { status: 410 },
      { status: 400 },
      { status: 503 },
      { status: 401 },
    ]);
    const push = createWebPushPush(keys, fetchFn)!;

    const results = await push.send(tokens, { key: "push.x" });

    expect(results).toEqual([
      { token: tokens[0], error: "UNREGISTERED" },
      { token: tokens[1], error: "INVALID_ARGUMENT" },
      { token: tokens[2], error: "RETRY" },
      { token: tokens[3], error: "RETRY" },
    ]);
  });

  it("treats an invalid stored subscription as unusable and a network failure as retry", async () => {
    const ua = userAgent();
    const fetchFn = vi.fn(async () => {
      throw new TypeError("connection refused");
    }) as unknown as typeof fetch;
    const push = createWebPushPush(keys, fetchFn)!;

    const results = await push.send(["not-a-subscription", ua.token], { key: "push.x" });

    expect(results).toEqual([
      { token: "not-a-subscription", error: "INVALID_ARGUMENT" },
      { token: ua.token, error: "RETRY" },
    ]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("rejects a stored subscription whose point is off-curve or whose endpoint is foreign without aborting the batch", async () => {
    const ua = userAgent();
    const offCurve = base64url(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]));
    const offCurveToken = serializeWebPushSubscription({
      endpoint: ua.subscription.endpoint,
      keys: { ...ua.subscription.keys, p256dh: offCurve },
    });
    const foreignToken = serializeWebPushSubscription({
      ...ua.subscription,
      endpoint: "https://attacker.example/collect",
    });
    const { fetchFn } = fakeFetch([{ status: 201 }]);
    const push = createWebPushPush(keys, fetchFn)!;

    const results = await push.send([offCurveToken, foreignToken, ua.token], { key: "push.x" });

    expect(results).toEqual([
      { token: offCurveToken, error: "INVALID_ARGUMENT" },
      { token: foreignToken, error: "INVALID_ARGUMENT" },
      { token: ua.token },
    ]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("keeps a bounded concurrency while sending many subscriptions", async () => {
    const agents = Array.from({ length: 25 }, (_, index) =>
      userAgent(`https://fcm.googleapis.com/${index}`),
    );
    let active = 0;
    let peak = 0;
    const fetchFn = vi.fn(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;
    const push = createWebPushPush(keys, fetchFn)!;

    await push.send(agents.map((agent) => agent.token), { key: "push.x" });

    expect(fetchFn).toHaveBeenCalledTimes(25);
    expect(peak).toBeLessThanOrEqual(10);
  });
});
