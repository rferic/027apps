#!/usr/bin/env node
// Prints a fresh VAPID key pair for Web Push (RFC 8292). Set the three values
// as environment variables of apps/admin; the private key is a server secret.
import { createECDH } from "node:crypto";

function leftPad(bytes, length) {
  if (bytes.length === length) return bytes;
  if (bytes.length > length) throw new RangeError(`expected at most ${length} bytes`);
  const padded = Buffer.alloc(length);
  bytes.copy(padded, length - bytes.length);
  return padded;
}

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
// getPrivateKey() returns minimal big-endian bytes and can drop a leading
// zero byte (31 bytes), so pad the scalar and point to their fixed sizes.
process.stdout.write(`VAPID_PUBLIC_KEY=${leftPad(ecdh.getPublicKey(), 65).toString("base64url")}\n`);
process.stdout.write(`VAPID_PRIVATE_KEY=${leftPad(ecdh.getPrivateKey(), 32).toString("base64url")}\n`);
process.stdout.write("VAPID_SUBJECT=mailto:you@example.com\n");
