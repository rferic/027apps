import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { BackIcon } from "@/components/app/todo/icons";
import { FocusRefresh } from "@/components/app/todo/focus-refresh";
import { RequestAnswer } from "@/components/app/todo/requests/request-answer";
import { RequestCard, type RequestCardView } from "@/components/app/todo/requests/request-card";
import { EmptyState } from "@/components/app/states";
import { requestExpiryLabel } from "@/lib/app/todo-display";
import { loadTodoRequests } from "@/lib/app/todo";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import type { Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { RequestView } from "@027apps/todo/domain/requests.js";

/** Reads the session, the locale and both inboxes per request. */
export const instant = false;

interface RequestsPageProps {
  searchParams: Promise<{ tab?: string | string[] }>;
}

function stateOf(
  request: RequestView,
  tr: Translator,
): Pick<RequestCardView, "stateLabel" | "tone"> {
  if (request.state === "accepted") return { stateLabel: `✓ ${tr("Accepted")}`, tone: "accepted" };
  if (request.state === "denied") return { stateLabel: `✕ ${tr("Denied")}`, tone: "denied" };
  if (request.state === "expired") return { stateLabel: tr("Expired"), tone: "expired" };
  return { stateLabel: tr("Pending"), tone: "pending" };
}

function metaOf(
  request: RequestView,
  tab: "incoming" | "outgoing",
  locale: Locale,
  tr: Translator,
): string {
  if (tab === "outgoing") {
    return request.state === "pending"
      ? `${request.groupName} · ${requestExpiryLabel(request.expiresAt, locale, tr)}`
      : request.groupName;
  }
  return [request.requesterName, request.groupName].filter((part) => part.length > 0).join(" · ");
}

/**
 * NotNow's inbox: what others ask of the caller and what the caller asked,
 * with the answer where the holder can give it. The server decides which rows
 * exist — the use case joins the membership table, so somebody who left a list
 * sees nothing from it — and every answer is a server action that refreshes the
 * row with the state the domain stored.
 */
export default async function TodoRequestsPage({ searchParams }: RequestsPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [query, locale, incoming, outgoing, icon] = await Promise.all([
    searchParams,
    requestLocale(),
    loadTodoRequests(user, "incoming"),
    loadTodoRequests(user, "outgoing"),
    loadModuleIcon("todo"),
  ]);
  const tr = pwaTranslator(locale);
  const tab = query.tab === "sent" ? "outgoing" : "incoming";
  const rows = tab === "incoming" ? incoming : outgoing;
  const pendingIncoming = incoming.filter((request) => request.state === "pending").length;

  const answerLabels = {
    accept: tr("Accept"),
    deny: tr("Deny"),
    failed: tr("We couldn't update the request."),
    expired: tr("This request is no longer open."),
    notAssignee: tr("Only the holder answers this request."),
  };

  return (
    <div className="app-page app-todo">
      <FocusRefresh />
      <header className="app-page-head app-todo-head">
        <Link className="app-icon-button" href="/app/todo" aria-label={tr("Back")}>
          <BackIcon />
        </Link>
        <span className="app-action-tile" aria-hidden="true" style={moduleToneStyle(icon.color)}>
          {icon.svg ? (
            <ModuleGlyph svg={icon.svg} size={18} />
          ) : (
            moduleFallback({ key: "todo", name: "NotNow" })
          )}
        </span>
        <div className="app-page-head-text">
          <h1 className="app-page-title">{tr("Requests")}</h1>
        </div>
      </header>

      <nav className="app-todo-pills" aria-label={tr("Requests")}>
        <Link
          className="app-todo-pill"
          href="/app/todo/requests"
          aria-current={tab === "incoming" ? "page" : undefined}
        >
          {tr("Asked of me")}
          {pendingIncoming > 0 ? ` ${pendingIncoming}` : ""}
        </Link>
        <Link
          className="app-todo-pill"
          href="/app/todo/requests?tab=sent"
          aria-current={tab === "outgoing" ? "page" : undefined}
        >
          {tr("I asked")}
        </Link>
      </nav>

      {rows.length === 0 ? (
        <EmptyState message={tr("No requests yet.")} />
      ) : (
        <ul role="list" className="app-todo-tasklist">
          {rows.map((request) => (
            <RequestCard
              key={request.id}
              request={{
                id: request.id,
                title: `«${request.taskTitle}»`,
                meta: metaOf(request, tab, locale, tr),
                ...stateOf(request, tr),
              }}
            >
              {tab === "incoming" && request.state === "pending" ? (
                <RequestAnswer requestId={request.id} labels={answerLabels} />
              ) : undefined}
            </RequestCard>
          ))}
        </ul>
      )}
    </div>
  );
}
