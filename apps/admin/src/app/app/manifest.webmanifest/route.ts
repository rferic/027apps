import { LOCALE_COOKIE, resolveLocale } from "@/lib/locale";
import { appManifest, MANIFEST_CONTENT_TYPE } from "@/lib/pwa/manifest";
import { cookieValue } from "@/lib/theme";

/**
 * GET /app/manifest.webmanifest
 *
 * The installable manifest of the web client. It reads the locale from the
 * request exactly like the pages do (cookie first, `Accept-Language` second),
 * so the install dialog speaks the language the visitor already chose.
 */
export async function GET(request: Request): Promise<Response> {
  const cookie = cookieValue(request.headers.get("cookie") ?? "", LOCALE_COOKIE);
  const locale = resolveLocale({
    cookie,
    acceptLanguage: request.headers.get("accept-language"),
  });

  return new Response(JSON.stringify(appManifest(locale)), {
    status: 200,
    headers: {
      "Content-Type": MANIFEST_CONTENT_TYPE,
      // The body depends on the cookie and the header: a shared cache must key
      // on both, and must revalidate instead of pinning one language.
      "Cache-Control": "public, max-age=0, must-revalidate",
      Vary: "Cookie, Accept-Language",
    },
  });
}
