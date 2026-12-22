import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import { getGoogleConnectionView } from "@027apps/dates/google/connection.js";
import {
  getGoogleEventSyncState,
  selectGoogleEvent,
  unselectGoogleEvent,
} from "@027apps/dates/google/selection.js";
import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";
import {
  GoogleConnectionError,
  type GoogleCalendarPort,
  type GoogleConnectionView,
  type GoogleEventSyncState,
} from "@027apps/dates/google/types.js";
import { runInTransaction } from "@/lib/api/door";
import { createGoogleRuntime, readGoogleOAuthConfig } from "@/lib/dates-google";
import { handleGoogleRoute, json } from "@/lib/dates-google-route";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const selectEventSchema = z
  .object({ calendarId: z.string().trim().min(1).max(512).optional() })
  .strict();

function eventIdOf(id: string): string {
  if (!UUID.test(id)) throw new DomainError("not_found", "Event not found");
  return id;
}

/** Validates the optional JSON body; an empty body is `{}` (default calendar). */
function parseSelectBody(body: unknown): z.infer<typeof selectEventSchema> {
  const parsed = selectEventSchema.safeParse(body ?? {});
  if (!parsed.success) {
    const flattened = parsed.error.flatten();
    throw new DomainError("validation_failed", "Invalid body", {
      formErrors: flattened.formErrors,
      fieldErrors: flattened.fieldErrors,
    });
  }
  return parsed.data;
}

function offlinePort(): GoogleCalendarPort {
  const fail = async (): Promise<never> => {
    throw new GoogleConnectionError("not_configured");
  };
  return {
    exchangeCode: fail,
    refreshAccessToken: fail,
    revokeToken: fail,
    userEmail: fail,
    listCalendars: fail,
    listEvents: fail,
    getEvent: fail,
    insertEvent: fail,
    patchEvent: fail,
    deleteEvent: fail,
  };
}

interface EventGoogleResponse {
  configured: boolean;
  connection: GoogleConnectionView | null;
  sync: GoogleEventSyncState;
}

async function eventGoogleResponse(input: {
  db: Parameters<typeof createPostgresGoogleStore>[0]["db"];
  encryption: Parameters<typeof readGoogleOAuthConfig>[1];
  userId: string;
  eventId: string;
}): Promise<EventGoogleResponse> {
  const store = createPostgresGoogleStore({
    db: input.db,
    withTransaction: runInTransaction,
  });
  const event = await store.getVisibleEvent(input.userId, input.eventId);
  if (!event) throw new GoogleConnectionError("not_found");
  const [config, connection, sync] = await Promise.all([
    readGoogleOAuthConfig(input.db, input.encryption),
    getGoogleConnectionView(store, input.userId),
    getGoogleEventSyncState(store, input.userId, input.eventId),
  ]);
  return { configured: config !== null, connection, sync };
}

/** GET /api/v1/dates/{id}/google — the caller's own Google sync state for one visible event. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleGoogleRoute(
    req,
    { scopes: ["dates:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ db, encryption, userId }) =>
      json(await eventGoogleResponse({ db, encryption, userId, eventId: eventIdOf(id) })),
  );
}

/** POST /api/v1/dates/{id}/google — selects (or moves) the caller's Google sync for one visible event. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleGoogleRoute(
    req,
    { scopes: ["dates:read_write"], rateLimit: { identity: "user", limit: 30 } },
    async ({ db, encryption, userId, ctx }) => {
      const eventId = eventIdOf(id);
      const body = parseSelectBody(ctx.body);
      const runtime = await createGoogleRuntime({
        db,
        encryption,
        withTransaction: runInTransaction,
      });
      if (!runtime) throw new GoogleConnectionError("not_configured");
      const sync = await selectGoogleEvent(runtime.deps, userId, eventId, body.calendarId);
      const connection = await getGoogleConnectionView(runtime.deps.store, userId);
      return json({ configured: true, connection, sync } satisfies EventGoogleResponse);
    },
  );
}

/** DELETE /api/v1/dates/{id}/google — removes only the caller's selection and Google copy. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleGoogleRoute(
    req,
    { scopes: ["dates:read_write"], rateLimit: { identity: "user", limit: 30 } },
    async ({ db, encryption, userId }) => {
      const eventId = eventIdOf(id);
      const store = createPostgresGoogleStore({ db, withTransaction: runInTransaction });
      const runtime = await createGoogleRuntime({
        db,
        encryption,
        withTransaction: runInTransaction,
      });
      const deps = runtime?.deps ?? {
        store,
        encryption,
        port: offlinePort(),
        clientId: "",
        clientSecret: "",
      };
      const sync = await unselectGoogleEvent(deps, userId, eventId);
      const config = await readGoogleOAuthConfig(db, encryption);
      const connection = await getGoogleConnectionView(store, userId);
      return json({ configured: config !== null, connection, sync } satisfies EventGoogleResponse);
    },
  );
}
