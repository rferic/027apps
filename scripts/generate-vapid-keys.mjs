#!/usr/bin/env node
// Prints a fresh VAPID key pair for Web Push (RFC 8292). Set the three values
// as environment variables of apps/admin; the private key is a server secret.
import { createECDH } from "node:crypto";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
process.stdout.write(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString("base64url")}\n`);
process.stdout.write(`VAPID_PRIVATE_KEY=${ecdh.getPrivateKey().toString("base64url")}\n`);
process.stdout.write("VAPID_SUBJECT=mailto:you@example.com\n");
