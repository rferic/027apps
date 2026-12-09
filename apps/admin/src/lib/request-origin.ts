import { headers } from "next/headers";
import { SITE_URL } from "./site-url";

/** The slice of `Headers` this module reads; a plain map works in tests. */
export interface HeaderStore {
  get(name: string): string | null;
}

/** First value of a comma-separated header a proxy may have appended to. */
function firstValue(raw: string | null | undefined): string | null {
  const value = raw?.split(",")[0]?.trim();
  return value ? value : null;
}

/**
 * Canonical origin of the instance that answered the request.
 *
 * The page shows the address an assistant must connect to, and that address is
 * the instance's own domain: staging shows staging and a self-hosted family
 * shows theirs, never production. `MCP_PUBLIC_URL` wins when the instance sits
 * behind a proxy whose origin the request does not report (the same variable
 * the MCP endpoint uses), and `NEXT_PUBLIC_SITE_URL` is the last fallback.
 */
export function originFromRequestHeaders(store: HeaderStore): string {
  const configured = firstValue(process.env.MCP_PUBLIC_URL);
  if (configured) return configured.replace(/\/+$/, "");

  const host = firstValue(store.get("x-forwarded-host")) ?? firstValue(store.get("host"));
  if (!host) return SITE_URL;

  const proto = firstValue(store.get("x-forwarded-proto")) ?? "https";
  return `${proto}://${host}`;
}

/** The origin of the current request, for pages that show an instance URL. */
export async function requestOrigin(): Promise<string> {
  return originFromRequestHeaders(await headers());
}
