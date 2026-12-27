import { headers } from "next/headers";
import type { Caller } from "@027apps/core/api/types.js";
import { revokeOtherSessions } from "@027apps/core/auth/other-sessions.js";
import {
  readNotificationPreferences,
  type NotificationPreferencesView,
} from "@027apps/core/devices/preferences.js";
import {
  listDevices,
  registerDevice,
  revokeDevice,
  revokeWebPushSubscription,
  type DeviceView,
} from "@027apps/core/devices/service.js";
import {
  serializeWebPushSubscription,
  type WebPushSubscription,
} from "@027apps/core/push/web-push.js";
import type { NotificationKind } from "@027apps/core/notifications/catalog.js";
import { updateUser, type UserPatch } from "@027apps/core/users/service.js";
import { getInfra, withTransactionClient } from "@/lib/api/door";
import { revokeSessions } from "@/lib/session-revocation";
import type { PanelUser } from "@/lib/panel-guard";

/**
 * Server-side data and use cases for Ajustes. The pages call the Core's own
 * functions (the same ones the API and the Android app use), so the browser
 * never talks to `/api/v1` and no token reaches JavaScript.
 */

/** The caller shape of a signed-in web session; the Core authorizes by role. */
function callerFor(user: PanelUser): Caller {
  return { kind: "session", userId: user.id, role: user.role };
}

/**
 * The instance this deployment serves, read from the request. The iPhone web
 * app always serves the instance it lives on: it is shown, never chosen here.
 */
export async function requestInstance(): Promise<string> {
  const store = await headers();
  const host = store.get("x-forwarded-host") ?? store.get("host");
  return host?.split(",")[0]?.trim() || "027apps";
}

/** Persists the caller's own language and theme through the profile use case. */
export async function saveProfileAppearance(
  user: PanelUser,
  patch: Pick<UserPatch, "locale" | "theme">,
): Promise<void> {
  const { settingsDeps } = await getInfra();
  await updateUser(
    { db: settingsDeps.db, withTransaction: withTransactionClient },
    callerFor(user),
    user.id,
    patch,
  );
}

/** The caller's registered push devices, active first. */
export async function loadAppDevices(user: PanelUser): Promise<DeviceView[]> {
  const { settingsDeps } = await getInfra();
  const devices = await listDevices({ db: settingsDeps.db }, callerFor(user));
  return [...devices].sort((a, b) => {
    const aActive = a.revoked_at === null ? 0 : 1;
    const bActive = b.revoked_at === null ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return b.last_seen_at.localeCompare(a.last_seen_at);
  });
}

/**
 * Stops notifications on one device. It is the owner's own logout of the push
 * registration: the device and its session stay, exactly like `sessions=local`.
 */
export async function removeNotificationDevice(
  user: PanelUser,
  deviceId: string,
): Promise<void> {
  const { settingsDeps } = await getInfra();
  await revokeDevice(
    {
      db: settingsDeps.db,
      revokeSessions: revokeSessions(settingsDeps.db),
    },
    callerFor(user),
    deviceId,
    { revokeSessions: false },
  );
}

/**
 * Registers this browser as a web push device. The subscription is the browser's
 * own PushSubscription JSON; the Core stores it canonically and turns the device
 * master switch back on, because the visitor just asked to receive here.
 */
export async function subscribeWebPushDevice(
  user: PanelUser,
  subscription: WebPushSubscription,
): Promise<DeviceView> {
  const { settingsDeps } = await getInfra();
  return registerDevice({ db: settingsDeps.db }, callerFor(user), {
    platform: "web",
    push_token: serializeWebPushSubscription(subscription),
  });
}

/** Stops notifications for this browser's subscription; its session stays. */
export async function unsubscribeWebPushDevice(
  user: PanelUser,
  endpoint: string,
): Promise<void> {
  const { settingsDeps } = await getInfra();
  await revokeWebPushSubscription({ db: settingsDeps.db }, callerFor(user), endpoint);
}

/**
 * Ends every session of the account except the one asking. This is what expels
 * the other phones: the current browser keeps its cookie.
 */
export async function endOtherSessions(
  user: PanelUser,
  keepSessionId: string,
): Promise<number> {
  const { settingsDeps } = await getInfra();
  const { revoked } = await revokeOtherSessions(
    { db: settingsDeps.db },
    callerFor(user),
    keepSessionId,
  );
  return revoked;
}

/** English labels of the notification catalogue; the page translates each one. */
export interface NotificationGroup {
  /** `null` is the Core's own group, always first. */
  module: { key: string; name: string } | null;
  types: Array<{ key: NotificationKind; enabled: boolean }>;
}

export interface DeviceNotificationPreferences {
  device: DeviceView;
  groups: NotificationGroup[];
}

function toGroups(view: NotificationPreferencesView): NotificationGroup[] {
  return view.groups.map((group) => ({
    module: group.module,
    types: group.types.map((type) => ({
      key: type.key as NotificationKind,
      enabled: type.enabled,
    })),
  }));
}

/**
 * Every active device with the notification preferences it already has. They
 * are preferences of the phone, not of the account (sprint 17), so the web only
 * shows them: changing them is the Android app's job until web push exists.
 */
export async function loadNotificationDevices(
  user: PanelUser,
): Promise<DeviceNotificationPreferences[]> {
  const { settingsDeps } = await getInfra();
  const caller = callerFor(user);
  const devices = (await listDevices({ db: settingsDeps.db }, caller)).filter(
    (device) => device.revoked_at === null,
  );
  return Promise.all(
    devices.map(async (device) => ({
      device,
      groups: toGroups(
        await readNotificationPreferences({ db: settingsDeps.db }, caller, device.id),
      ),
    })),
  );
}

