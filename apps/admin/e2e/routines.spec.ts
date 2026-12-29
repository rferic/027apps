import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, test, type Page } from "@playwright/test";
import { fixtures, loadEnv, type Fixtures } from "./global-setup";
import { E2E_BASE_URL } from "./target";

/**
 * Routines end to end on a real local stack (sprint 30, T08): the panel
 * journey (two times, shared participant, mark done, audited correction,
 * pause, delete) and the PWA journey (a shared take reaches the member, they
 * mark it, the creator sees who closed it, a member creates their own routine
 * and someone without access gets a 404).
 *
 * The suite installs/activates the module only when the instance does not have
 * it active and restores that state on exit; it deletes the routines it made
 * and the temporary module grant of the existing member.
 */

const TITLE_PREFIX = "QA E2E Routine";
const uid = () => randomUUID().slice(0, 8);

let view: Fixtures;
let db: Client;
let adminToken = "";
let moduleWasActive = false;
let installedBySuite = false;
let grantCreated = false;
let sharedRoutineId = "";

function apiUrl(path: string): string {
  return `${E2E_BASE_URL.replace(/\/$/, "")}${path}`;
}

async function supabaseToken(email: string, password: string): Promise<string> {
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  const body = (await response.json()) as { access_token?: string };
  if (!response.ok || !body.access_token) throw new Error(`could not sign in ${email}: ${JSON.stringify(body)}`);
  return body.access_token;
}

async function api(
  method: string,
  path: string,
  options: { body?: unknown; headers?: Record<string, string>; token?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.token ?? adminToken}`,
    ...(options.headers ?? {}),
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(apiUrl(path), {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function apiJson<T>(method: string, path: string, options: { body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const response = await api(method, path, options);
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${await response.text()}`);
  return (await response.json()) as T;
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(panel|app|welcome)/);
}

async function markDone(page: Page, routineId: string, time: string): Promise<void> {
  const card = page.locator(`[data-occurrence="${routineId}:${time}"]`);
  await expect(card).toHaveAttribute("data-occurrence-state", "pending");
  await card.getByRole("button", { name: "Mark done" }).click();
  await page.waitForURL(/ok=marked/);
  await expect(card).toHaveAttribute("data-occurrence-state", "done");
}

test.beforeAll(async () => {
  loadEnv();
  view = fixtures();
  db = new Client({ connectionString: process.env.SUPABASE_DB_URL });
  await db.connect();
  adminToken = await supabaseToken(view.admin.email, view.admin.password);

  const catalogue = await apiJson<{ modules: { key: string; state: string }[] }>(
    "GET",
    "/api/v1/modules?limit=100",
  );
  const routines = catalogue.modules.find((item) => item.key === "routines");
  moduleWasActive = routines?.state === "active";
  if (!routines) {
    const install = await api("POST", "/api/v1/modules/routines/install", { body: {} });
    expect(install.status).toBe(201);
    installedBySuite = true;
    const activate = await api("POST", "/api/v1/modules/routines/activate", { body: {} });
    expect(activate.status).toBe(200);
  } else if (routines.state !== "active") {
    const activate = await api("POST", "/api/v1/modules/routines/activate", { body: {} });
    expect(activate.status).toBe(200);
  }

  // The existing member needs the module grant to receive a shared routine.
  const { rows: existingGrant } = await db.query(
    "select 1 from public.user_modules where user_id = $1 and module_key = 'routines' and revoked_at is null",
    [view.existing.id],
  );
  if (existingGrant.length === 0) {
    grantCreated = true;
    await db.query(
      `insert into public.user_modules (user_id, module_key, granted_by)
       select $1, 'routines', $2
        where not exists (
          select 1 from public.user_modules where user_id = $1 and module_key = 'routines'
        )`,
      [view.existing.id, view.admin.id],
    );
    await db.query(
      "update public.user_modules set revoked_at = null where user_id = $1 and module_key = 'routines'",
      [view.existing.id],
    );
  }

  const created = await apiJson<{ routine: { id: string } }>("POST", "/api/v1/routines", {
    body: {
      title: `${TITLE_PREFIX} Shared ${uid()}`,
      times: ["09:00", "21:00"],
      category: "medication",
      notes: "Shared QA routine",
    },
    headers: { "Idempotency-Key": randomUUID() },
  });
  sharedRoutineId = created.routine.id;
  const added = await api("POST", `/api/v1/routines/${sharedRoutineId}/participants`, {
    body: { user_id: view.existing.id },
    headers: { "Idempotency-Key": randomUUID() },
  });
  expect(added.status, await added.text()).toBe(200);
});

test.afterAll(async () => {
  if (!view) return;
  try {
    adminToken = await supabaseToken(view.admin.email, view.admin.password);
    const listed = await apiJson<{ routines: { id: string; title: string }[] }>(
      "GET",
      "/api/v1/routines?include_paused=true",
    );
    for (const routine of listed.routines ?? []) {
      if (!routine.title.startsWith(TITLE_PREFIX)) continue;
      await api("DELETE", `/api/v1/routines/${routine.id}`, {
        headers: { "Idempotency-Key": randomUUID() },
      });
    }
    // The list endpoint only returns routines the admin takes part in: the
    // PWA test creates routines as the member, so drop those rows directly.
    const { rows: schema } = await db.query(
      "select 1 from information_schema.schemata where schema_name = 'module_routines'",
    );
    if (schema.length > 0) {
      await db.query("delete from module_routines.routines where title like $1", [
        `${TITLE_PREFIX} %`,
      ]);
    }
    if (grantCreated) {
      await db.query("delete from public.user_modules where user_id = $1 and module_key = 'routines'", [
        view.existing.id,
      ]);
    }
    if (installedBySuite) {
      await api("POST", "/api/v1/modules/routines/uninstall", { body: { confirm: true } });
    } else if (!moduleWasActive) {
      await api("POST", "/api/v1/modules/routines/deactivate", { body: {} });
    }
  } finally {
    await db.end().catch(() => {});
  }
});

test("panel: create a two-time shared routine, mark it done, correct, pause and delete", async ({ page }) => {
  const title = `${TITLE_PREFIX} Panel ${uid()}`;
  await signIn(page, view.admin.email, view.admin.password);
  await page.goto("/panel/routines");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  await page.getByRole("link", { name: "New routine" }).first().click();
  await expect(page.getByRole("heading", { name: "New routine" })).toBeVisible();
  const form = page.locator("[data-routine-form]");
  await form.locator('input[name="title"]').fill(title);
  await form.locator('input[type="time"]').first().fill("09:00");
  await form.getByRole("button", { name: "Add time" }).click();
  await expect(form.locator('input[type="time"]')).toHaveCount(2);
  await form.locator('input[type="time"]').nth(1).fill("21:00");
  await form.locator('input[name="category"][value="medication"]').check({ force: true });
  await form.locator('textarea[name="notes"]').fill("QA note that must stay out of notifications");

  const search = form.locator('input[role="combobox"]');
  await search.fill("E2E Existing");
  await form.getByRole("option", { name: "E2E Existing" }).click();
  await expect(form.getByText("Selected: 1")).toBeVisible();

  await form.getByRole("button", { name: "Create routine" }).click();
  await page.waitForURL(/\/panel\/routines\?routine=[0-9a-f-]+/);
  const routineId = new URL(page.url()).searchParams.get("routine")!;
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("E2E Existing")).toBeVisible();

  await page.getByRole("link", { name: "Back to today" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  const card = page.locator(`[data-occurrence="${routineId}:09:00"]`);
  await expect(card).toHaveAttribute("data-occurrence-state", "pending");
  await card.getByRole("button", { name: "Mark done" }).click();
  await page.waitForURL(/ok=marked/);
  await expect(card).toHaveAttribute("data-occurrence-state", "done");
  await expect(card.getByText(/Marked by E2E Admin/)).toBeVisible();

  await card.getByRole("link", { name: "Correct to Not done" }).click();
  const correction = page.locator("[data-correction-form]");
  await expect(correction).toBeVisible();
  await correction.locator('textarea[name="note"]').fill("QA correction note");
  await correction.getByRole("button", { name: "Save correction" }).click();
  await page.waitForURL(/ok=corrected/);
  await page.goto("/panel/routines");
  await expect(page.locator(`[data-occurrence="${routineId}:09:00"]`)).toHaveAttribute(
    "data-occurrence-state",
    "skipped",
  );

  await page.goto(`/panel/routines?routine=${routineId}`);
  await expect(page.locator("[data-history-list]")).toContainText("QA correction note");
  await expect(page.locator("[data-history-list]")).toContainText("E2E Admin");

  await page.getByRole("button", { name: "Pause" }).click();
  await page.waitForURL(/ok=paused/);
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();

  await page.getByRole("button", { name: "Delete routine" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Delete routine" }).click();
  await page.waitForURL(/\/panel\/routines\/all\?ok=deleted/);
  const gone = await api("GET", `/api/v1/routines/${routineId}`);
  expect(gone.status).toBe(404);
});

test("PWA: a shared routine reaches the member, who marks it done", async ({ page }) => {
  await signIn(page, view.existing.email, view.existing.password);
  await page.goto("/app/routines");

  await expect(page.getByRole("heading", { name: "Routines" })).toBeVisible();
  await expect(page.locator("[data-routines-push-note]")).toContainText("best-effort");
  await markDone(page, sharedRoutineId, "09:00");
  await expect(
    page.locator(`[data-occurrence="${sharedRoutineId}:09:00"]`).getByText(/Marked by E2E Existing/),
  ).toBeVisible();

  await page.goto("/app/routines?tab=routines");
  await expect(page.locator(`[data-routine-card="${sharedRoutineId}"]`)).toBeVisible();
  await page.goto(`/app/routines/${sharedRoutineId}`);
  await expect(page.getByRole("heading", { name: /QA E2E Routine Shared/ })).toBeVisible();
  await expect(page.locator("[data-history-list]")).toContainText("E2E Existing");
});

test("panel: the creator sees who closed the shared take", async ({ page }) => {
  await signIn(page, view.admin.email, view.admin.password);
  await page.goto("/panel/routines");
  const card = page.locator(`[data-occurrence="${sharedRoutineId}:09:00"]`);
  await expect(card).toHaveAttribute("data-occurrence-state", "done");
  await expect(card.getByText(/Marked by E2E Existing/)).toBeVisible();
});

test("PWA: a member creates a two-time routine from /app/routines/new", async ({ page }) => {
  const title = `${TITLE_PREFIX} PWA ${uid()}`;
  await signIn(page, view.existing.email, view.existing.password);
  await page.goto("/app/routines/new");
  const form = page.locator("[data-routine-form]");
  await form.locator('input[name="title"]').fill(title);
  await form.locator('input[type="time"]').first().fill("08:00");
  await form.getByRole("button", { name: "Add time" }).click();
  await form.locator('input[type="time"]').nth(1).fill("20:00");
  await form.locator('input[name="category"][value="baby"]').check({ force: true });
  await form.getByRole("button", { name: "Create routine" }).click();
  await page.waitForURL(/\/app\/routines\/[0-9a-f-]+\?ok=created/);
  const routineId = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();

  await page.getByRole("button", { name: "Pause" }).click();
  await page.waitForURL(/ok=paused/);
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();

  const memberToken = await supabaseToken(view.existing.email, view.existing.password);
  const detailResponse = await api("GET", `/api/v1/routines/${routineId}`, { token: memberToken });
  expect(detailResponse.status).toBe(200);
  const detail = (await detailResponse.json()) as {
    routine: { state: string; times: string[]; participants: unknown[] };
  };
  expect(detail.routine.state).toBe("paused");
  expect(detail.routine.times).toEqual(["08:00", "20:00"]);
  expect(detail.routine.participants).toHaveLength(1);
});

test("PWA: someone without module access sees the not-found module screen", async ({ page }) => {
  await signIn(page, view.asker2.email, view.asker2.password);
  await page.goto("/app/routines");
  await expect(page.getByText("This module is not available.")).toBeVisible();
  // The API also refuses a caller without the module grant.
  const token = await supabaseToken(view.asker2.email, view.asker2.password);
  const refused = await api("GET", "/api/v1/routines", { token });
  expect(refused.status).toBe(403);
});
