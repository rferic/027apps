/**
 * Display names of the OAuth clients Supabase registered for this project.
 *
 * The instance grant only stores `client_id`; the name lives in the
 * authorization server. This reads it through the admin API with the service
 * key, server-side only. It is decoration: when the API is unavailable (a
 * project with OAuth disabled, a network error), the screen falls back to the
 * id instead of failing.
 */

interface ClientRow {
  client_id?: unknown;
  client_name?: unknown;
}

async function fetchClients(fetcher: typeof fetch): Promise<ClientRow[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return [];

  try {
    const response = await fetcher(`${url.replace(/\/+$/, "")}/auth/v1/admin/oauth/clients`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    if (!response.ok) return [];
    const body = (await response.json()) as { clients?: unknown };
    return Array.isArray(body.clients) ? (body.clients as ClientRow[]) : [];
  } catch {
    return [];
  }
}

function namesOf(rows: ClientRow[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const row of rows) {
    if (typeof row.client_id !== "string" || typeof row.client_name !== "string") continue;
    const name = row.client_name.trim();
    if (row.client_id && name) names.set(row.client_id, name);
  }
  return names;
}

export async function oauthClientNames(fetcher: typeof fetch = fetch): Promise<Map<string, string>> {
  return namesOf(await fetchClients(fetcher));
}
