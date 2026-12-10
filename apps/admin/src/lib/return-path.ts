/**
 * The `?redirect=` a page may send to `/login`, validated before the Server
 * Action navigates to it.
 *
 * Only an absolute path on this origin is allowed: `//host` and `/\host` are
 * origin escapes, a full URL is another origin, and control characters have no
 * business in a `Location` header. Everything is normalised through `URL`, so
 * the caller receives what it will actually navigate to.
 */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(path)) return null;
  try {
    const base = "http://instance.invalid";
    const url = new URL(path, base);
    if (url.origin !== base) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}
