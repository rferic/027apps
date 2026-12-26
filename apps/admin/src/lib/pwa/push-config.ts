import {
  resolveVapidConfig,
  type WebPushVapidConfig,
} from "@027apps/core/push/web-push.js";

/**
 * VAPID configuration for Web Push, read from the environment. The public key
 * is also handed to the signed-in browser so `pushManager.subscribe` can bind
 * the subscription to this instance; the private key never leaves the server.
 */
export function webPushVapidFromEnv(
  env: Record<string, string | undefined> = process.env,
): WebPushVapidConfig | null {
  return resolveVapidConfig({
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT,
  });
}

/** The applicationServerKey the browser needs, or null when push is unset. */
export function webPushPublicKeyFromEnv(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return webPushVapidFromEnv(env)?.publicKey ?? null;
}
