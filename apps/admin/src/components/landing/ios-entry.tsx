import Link from "next/link";

/**
 * The fixed entry iOS gets on the landing. A visitor who is not a member can
 * still read the page; a member who lost the session (or is browsing before
 * signing in) falls into the web app without hunting the nav. The bar is fixed
 * to the bottom so it is always in reach, above the safe area.
 */
export function IosAppEntry({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: string;
}) {
  return (
    <aside className="ios-entry" aria-label={title}>
      <span className="ios-entry-text">
        <strong>{title}</strong>
        <span>{body}</span>
      </span>
      <Link className="btn primary ios-entry-action" href="/app" prefetch={false}>
        {action}
      </Link>
    </aside>
  );
}
