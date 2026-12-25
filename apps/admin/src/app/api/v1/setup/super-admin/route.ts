import { cookies } from "next/headers";
import { withDoor, getInfra, withTransactionClient } from "@/lib/api/door";
import { EXPECTED_JWT_EXPIRY_SECONDS, jwtExpirySeconds } from "@027apps/core/auth/jwt.js";
import { hasActiveSuperAdmin } from "@027apps/core/instance/api.js";
import { setupSuperAdminSchema } from "@027apps/core/setup/api.js";
import { DomainError } from "@027apps/core/errors.js";
import { recordJwtExpiry } from "@027apps/core/settings/service.js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createFirstSuperAdmin, setupBootstrapTokenMatches } from "@027apps/core/auth/setup.js";
import { SMTP_COOKIE } from "@/app/setup/smtp-cookie";
import { isRecoverableOrphan, type ExistingAuthUser } from "@/lib/setup-orphan";

/**
 * POST /api/v1/setup/super-admin: atomic creation of the first super_admin.
 * Public door (rate limited by IP 30/min). Once setup is done it responds
 * 409 `already_setup` without leaking any data.
 */

/** Auth user with that email, plus whether it already has a profile. */
async function findAuthUser(
  db: { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> },
  email: string,
): Promise<ExistingAuthUser | null> {
  const { rows } = await db.query(
    `select u.id, p.id as profile_id, u.last_sign_in_at
       from auth.users u
       left join public.profiles p on p.id = u.id
      where u.email = $1
      limit 1`,
    [email],
  );
  const row = rows[0];
  return row
    ? {
        id: String(row.id),
        hasProfile: row.profile_id !== null,
        hasSignedIn: row.last_sign_in_at !== null,
      }
    : null;
}


/**
 * Handles an "already registered" error: drops the orphan and signals a retry,
 * or signals a conflict when the email belongs to a real account.
 */
async function handleExistingUser(
  adminClient: ReturnType<typeof createSupabaseAdminClient>,
  settingsDeps: Awaited<ReturnType<typeof getInfra>>["settingsDeps"],
  email: string,
  errorMessage: string,
): Promise<"retry" | "conflict"> {
  const existing = await findAuthUser(settingsDeps.db, email);
  const setupOpen = !(await hasActiveSuperAdmin(settingsDeps));
  if (!existing || !isRecoverableOrphan(errorMessage, existing, setupOpen)) return "conflict";

  const { error } = await adminClient.auth.admin.deleteUser(existing.id);
  if (error) throw new Error("setup orphan cleanup failed");
  console.warn("[setup] removed an orphan auth user left by a failed install");
  return "retry";
}

/** Creates the Auth user, recovering from an orphan left by a failed install. */
async function createUserWithOrphanRecovery(
  adminClient: ReturnType<typeof createSupabaseAdminClient>,
  settingsDeps: Awaited<ReturnType<typeof getInfra>>["settingsDeps"],
  email: string,
  password: string,
): Promise<{ userId: string }> {
  const created = await adminClient.auth.admin.createUser({ email, password, email_confirm: true });
  if (!created.error && created.data.user) return { userId: created.data.user.id };
  if (!created.error) throw new Error("createUser failed");
  if (!/already been registered/i.test(created.error.message)) throw new Error("createUser failed");

  const outcome = await handleExistingUser(adminClient, settingsDeps, email, created.error.message);
  if (outcome === "conflict") {
    throw new DomainError("conflict", "That email already belongs to an account. Use another email.");
  }

  const retry = await adminClient.auth.admin.createUser({ email, password, email_confirm: true });
  if (retry.error || !retry.data.user) throw new Error("createUser failed after orphan cleanup");
  return { userId: retry.data.user.id };
}

export async function POST(req: Request) {
  const { deps, settingsDeps } = await getInfra();
  return withDoor(
    req,
    {
      scopes: [],
      auth: () => Promise.resolve({ kind: "anon" }),
      rateLimit: { identity: "ip", limit: 30 },
      schema: setupSuperAdminSchema,
    },
    deps,
    async (ctx) => {
      const body = ctx.body as { email: string; password: string; display_name: string };

      // Closed setup answers uniformly before reading the token or touching
      // Auth, so neither email existence nor token state is observable.
      if (await hasActiveSuperAdmin(settingsDeps)) {
        throw new DomainError("already_setup");
      }
      if (
        !setupBootstrapTokenMatches(
          req.headers.get("x-setup-token"),
          process.env.SETUP_BOOTSTRAP_TOKEN,
        )
      ) {
        throw new DomainError("validation_failed", "Setup token required", {
          formErrors: [],
          fieldErrors: { setup_token: ["Required or invalid"] },
        });
      }

      const adminClient = createSupabaseAdminClient();
      const serverClient = await createSupabaseServerClient();

      const { userId } = await withTransactionClient(async (db) => {
        return createFirstSuperAdmin(
          {
            auth: {
              async createUser(email: string, password: string) {
                return createUserWithOrphanRecovery(adminClient, settingsDeps, email, password);
              },
              async deleteUser(userId: string) {
                const { error } = await adminClient.auth.admin.deleteUser(userId);
                if (error) throw new Error("deleteUser failed");
              },
            },
            db,
          },
          {
            email: body.email,
            password: body.password,
            displayName: body.display_name,
          },
        );
      });

      // Sign the user in so the browser gets the session cookies via the proxy.
      const { data, error: signInError } = await serverClient.auth.signInWithPassword({
        email: body.email,
        password: body.password,
      });
      if (signInError) {
        throw new Error("signIn failed");
      }

      // A fresh install always starts at step 3: drop any SMTP confirmation
      // cookie left over from a previous run (cookies survive a db reset).
      (await cookies()).set(SMTP_COOKIE, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/setup",
        maxAge: 0,
      });

      // Step 2 verification (instance-config spec §7.2): record the token
      // lifetime the project actually issues; the wizard blocks until it is 900.
      const accessToken = data.session?.access_token;
      const jwtExpiry = accessToken ? jwtExpirySeconds(accessToken) : null;
      if (jwtExpiry !== null) await recordJwtExpiry(settingsDeps.db, userId, jwtExpiry);

      return {
        status: 201,
        body: {
          user: { id: userId, email: body.email },
          jwt_expiry: jwtExpiry,
          jwt_expiry_ok: jwtExpiry === EXPECTED_JWT_EXPIRY_SECONDS,
        },
      };
    },
  );
}
