import { describe, expect, it, vi } from "vitest";
import { generateVapidKeys } from "@027apps/core/push/web-push.js";
import {
  pushBody,
  pushTargetUrl,
  pushTitle,
  subscribeWebPush,
  unsubscribeWebPush,
  urlBase64ToUint8Array,
  type PushEnvironment,
  type PushSubscriptionLike,
} from "./push";

const SUBSCRIPTION = {
  endpoint: "https://push.example.test/subscriptions/abc",
  expirationTime: null,
  keys: { p256dh: "p256dh", auth: "auth" },
};

function subscription(): PushSubscriptionLike & { unsubscribe: ReturnType<typeof vi.fn> } {
  const unsubscribe = vi.fn(async () => true);
  return {
    endpoint: SUBSCRIPTION.endpoint,
    toJSON: () => SUBSCRIPTION,
    unsubscribe,
  };
}

function environment(overrides: Partial<PushEnvironment> = {}): PushEnvironment {
  return {
    permission: "granted",
    requestPermission: vi.fn(async () => "granted" as const),
    pushManager: {
      getSubscription: vi.fn(async () => null),
      subscribe: vi.fn(async () => subscription()),
    },
    ...overrides,
  };
}

describe("subscribeWebPush", () => {
  it("refuses to subscribe when notification permission is denied", async () => {
    const env = environment({
      permission: "denied",
      pushManager: {
        getSubscription: vi.fn(async () => null),
        subscribe: vi.fn(async () => subscription()),
      },
    });

    const result = await subscribeWebPush(env, generateVapidKeys().publicKey);

    expect(result).toBeNull();
    expect(env.pushManager?.subscribe).not.toHaveBeenCalled();
    expect(env.requestPermission).not.toHaveBeenCalled();
  });

  it("asks permission once and sends nothing if the visitor declines", async () => {
    const env = environment({ permission: "default", requestPermission: vi.fn(async () => "denied" as const) });

    const result = await subscribeWebPush(env, generateVapidKeys().publicKey);

    expect(result).toBeNull();
    expect(env.requestPermission).toHaveBeenCalledTimes(1);
    expect(env.pushManager?.subscribe).not.toHaveBeenCalled();
  });

  it("subscribes with the VAPID key and returns the serialized subscription", async () => {
    const env = environment();
    const keys = generateVapidKeys();

    const result = await subscribeWebPush(env, keys.publicKey);

    expect(result).toEqual(SUBSCRIPTION);
    const options = (env.pushManager!.subscribe as ReturnType<typeof vi.fn>).mock.calls[0]![0] as {
      userVisibleOnly: boolean;
      applicationServerKey: Uint8Array;
    };
    expect(options.userVisibleOnly).toBe(true);
    expect(Array.from(options.applicationServerKey)).toEqual(
      Array.from(urlBase64ToUint8Array(keys.publicKey)),
    );
  });

  it("returns null when the browser has no push manager", async () => {
    expect(await subscribeWebPush(environment({ pushManager: null }), "x")).toBeNull();
  });
});

describe("unsubscribeWebPush", () => {
  it("unsubscribes the current browser subscription and returns its endpoint", async () => {
    const current = subscription();
    const env = environment({
      pushManager: {
        getSubscription: vi.fn(async () => current),
        subscribe: vi.fn(async () => current),
      },
    });

    await expect(unsubscribeWebPush(env)).resolves.toBe(SUBSCRIPTION.endpoint);
    expect(current.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("does nothing when this browser has no subscription", async () => {
    const env = environment();
    await expect(unsubscribeWebPush(env)).resolves.toBeNull();
    await expect(unsubscribeWebPush(environment({ pushManager: null }))).resolves.toBeNull();
  });
});

describe("urlBase64ToUint8Array", () => {
  it("decodes a VAPID public key into the uncompressed P-256 point", () => {
    const { publicKey } = generateVapidKeys();
    const bytes = urlBase64ToUint8Array(publicKey);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(0x04);
  });
});

describe("pushTargetUrl", () => {
  const EVENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const TASK = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const GROUP = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  it("opens the date event a reminder names, not the home screen", () => {
    expect(
      pushTargetUrl({ key: "push.dates_reminder", module: "dates", resource_id: EVENT }),
    ).toBe(`/app/dates/${EVENT}`);
  });

  it("opens the task or the list a NotNow push names", () => {
    expect(
      pushTargetUrl({ key: "push.todo_task_created", module: "todo", task_id: TASK, target: GROUP }),
    ).toBe(`/app/todo/${TASK}`);
    expect(
      pushTargetUrl({ key: "push.todo_task_completed", module: "todo", target: GROUP }),
    ).toBe(`/app/todo/groups/${GROUP}`);
    expect(
      pushTargetUrl({ key: "push.todo_request_created", module: "todo", target: GROUP }),
    ).toBe("/app/todo/requests");
    expect(
      pushTargetUrl({ key: "push.todo_season_closed", module: "todo", target: GROUP }),
    ).toBe(`/app/todo/groups/${GROUP}/seasons`);
  });

  it("opens the OweNo group and Finances bank accounts", () => {
    expect(
      pushTargetUrl({ key: "push.owe_no_movement_created", module: "owe-no", target: GROUP }),
    ).toBe(`/app/owe-no/${GROUP}`);
    expect(
      pushTargetUrl({ key: "push.finances_statement_missing", module: "finances", target: GROUP }),
    ).toBe("/app/finances/bank-accounts");
    expect(pushTargetUrl({ key: "push.invitation_requested", module: "027apps" })).toBe(
      "/app/owe-no",
    );
  });

  it("never injects a malformed id into the path", () => {
    expect(pushTargetUrl({ key: "push.dates_reminder", resource_id: "../settings" })).toBe(
      "/app/dates",
    );
    expect(pushTargetUrl({ key: "push.todo_task_created", task_id: "nope" })).toBe("/app/todo");
    expect(pushTargetUrl({})).toBe("/app");
  });
});

describe("push copy", () => {
  it("names the module as its product name", () => {
    expect(pushTitle({ module: "owe-no" })).toBe("OweNo");
    expect(pushTitle({ module: "todo" })).toBe("NotNow");
    expect(pushTitle({ module: "dates" })).toBe("Dates");
    expect(pushTitle({ module: "finances" })).toBe("Finances");
    expect(pushTitle({})).toBe("027Apps");
  });

  it("localizes the fallback and invitation copy in the nine languages", () => {
    const fallbacks = new Set<string>();
    for (const locale of ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"]) {
      fallbacks.add(pushBody({}, locale));
    }
    expect(fallbacks.size).toBe(9);
    expect(pushBody({ key: "push.invitation_requested", seats: "2" }, "en")).toContain("2");
    expect(pushBody({ key: "push.invitation_requested", seats: "2" }, "es")).toContain("2");
    expect(pushBody({ key: "push.invitation_request_resolved", state: "rejected" }, "de")).toBe(
      "Anfrage abgelehnt",
    );
  });

  it("composes a date reminder with its title and localized offset", () => {
    expect(
      pushBody({ key: "push.dates_reminder", title: "Dentist", value: "2", unit: "hours" }, "en"),
    ).toBe("Dentist — in 2 hours");
    expect(
      pushBody({ key: "push.dates_reminder", title: "Dentista", value: "1", unit: "days" }, "es"),
    ).toBe("Dentista — dentro de 1 día");
  });

  it("shows the action data for NotNow pushes and never money for OweNo", () => {
    expect(
      pushBody(
        { key: "push.todo_task_assigned", actor: "Luis", description: "Basura", group: "Casa" },
        "en",
      ),
    ).toBe("Luis · Basura · Casa");
    const body = pushBody(
      {
        key: "push.owe_no_movement_created",
        description: "Cena",
        group: "Familia",
        actor: "Ada",
        amount: "1200",
        currency: "EUR",
      },
      "en",
    );
    expect(body).toBe("Cena · Familia · Ada");
    expect(body).not.toContain("1200");
  });
});
