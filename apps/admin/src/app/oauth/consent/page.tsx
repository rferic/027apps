import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { BrandLogo } from "@/components/brand-logo";
import { DocumentLang } from "@/components/document-lang";
import { Button } from "@/components/ui/button";
import {
  describeConsentScopes,
  isHttpUrl,
  parseAuthorizationId,
  redirectHost,
  type DescribedScope,
} from "@/lib/oauth-consent";
import { loadGrantableModules, type GrantableModule } from "@/lib/oauth-grantable";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { loadPanelIdentity } from "@/lib/panel-guard";
import { panelLocale } from "@/lib/panel-locale";
import { firstParam } from "@/lib/panel-pagination";
import { requestLocale } from "@/lib/request-locale";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { consentAction } from "./actions";

/**
 * The OAuth authorization screen Supabase redirects to
 * (`[auth.oauth_server] authorization_url_path = "/oauth/consent"`).
 *
 * It needs a signed-in user, and the proxy gates the path: an anonymous
 * visitor gets a real 307 to `/login` that returns to the same
 * `authorization_id`. The page still renders a sign-in card, never a
 * `redirect()`, because a redirect during render streams the shell and answers
 * 200. It reads the request from Supabase (client, redirect URI, standard
 * sign-in scopes) and shows the **instance's module scopes** as choices: the
 * authorization server only issues the OIDC scopes, so what the client may do
 * over MCP is the grant this screen saves. The decision is a Server Action
 * (`./actions.ts`).
 */
export const instant = false;

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

interface ConsentPageProps {
  searchParams: Promise<{
    authorization_id?: string | string[];
    error?: string | string[];
  }>;
}

/** What Supabase answers for one authorization request. */
type ConsentRequest =
  | { kind: "loaded"; data: Record<string, unknown> }
  | { kind: "error" };

/** Where the browser returns after signing in: this same request, or the panel. */
function loginPath(authorizationId: string | null): string {
  const back = authorizationId
    ? `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`
    : "/panel";
  return `/login?redirect=${encodeURIComponent(back)}`;
}

/** The final URL of an authorization the user already approved, or `null`. */
function approvedRedirect(data: Record<string, unknown>): string | null {
  const target = data.redirect_url;
  return isHttpUrl(target) ? target : null;
}

/** The client's name, with a generic fallback instead of a blank heading. */
function clientNameOf(client: unknown, messages: TranslationMap): string {
  const name = (client as { name?: string } | null)?.name?.trim();
  return name ? name : t("Unknown application", messages);
}

/** The client's registered id, the only identifier the authorization server owns. */
function clientIdOf(client: unknown): string {
  const id = (client as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : "";
}

/** One read of the authorization request; never builds JSX, so its errors are its own. */
async function loadRequest(authorizationId: string): Promise<ConsentRequest> {
  const supabase = await createSupabaseServerClient();
  try {
    const result = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (result.error || !result.data) return { kind: "error" };
    return { kind: "loaded", data: result.data as Record<string, unknown> };
  } catch {
    return { kind: "error" };
  }
}

function StandardScope({ scope, messages }: { scope: string; messages: TranslationMap }) {
  switch (scope) {
    case "openid":
      return <li>{t("Sign in with your account", messages)}</li>;
    case "email":
      return <li>{t("Your email address", messages)}</li>;
    case "profile":
      return <li>{t("Your name and picture", messages)}</li>;
    case "phone":
      return <li>{t("Your phone number", messages)}</li>;
    case "offline_access":
      return <li>{t("Stay signed in when the app is closed", messages)}</li>;
    default:
      return <li>{scope}</li>;
  }
}

function ScopeRow({ scope, messages }: { scope: DescribedScope; messages: TranslationMap }) {
  if (scope.type === "standard") {
    return <StandardScope scope={scope.scope} messages={messages} />;
  }
  if (scope.type === "module") {
    return (
      <li>
        {scope.access === "read_write" ? t("Read and write", messages) : t("Read", messages)}
        <span className="text-muted-foreground"> · {scope.scope}</span>
      </li>
    );
  }
  return <li>{scope.scope}</li>;
}

/** The sign-in scopes Supabase asked for, read-only. */
function SignInScopes({ scope, messages }: { scope: string; messages: TranslationMap }) {
  const { groups } = describeConsentScopes(scope, []);
  if (groups.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("This application is not asking for any permission.", messages)}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3 text-sm">
      {groups.map((group) => (
        <li key={group.id}>
          <p className="font-semibold">
            {t(group.id === "sign-in" ? "Sign-in permissions" : "Other permissions", messages)}
          </p>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {group.scopes.map((entry) => (
              <ScopeRow key={entry.scope} scope={entry} messages={messages} />
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** What the user can grant: one group per module, read and read-and-write. */
function ModuleChoices({
  modules,
  messages,
}: {
  modules: GrantableModule[];
  messages: TranslationMap;
}) {
  if (modules.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("No module is available to this account.", messages)}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {modules.map((module) => (
        <fieldset
          key={module.key}
          className="flex flex-col gap-1 rounded-card border border-border p-3"
        >
          <legend className="px-1 text-sm font-semibold">{module.name}</legend>
          {module.description && (
            <p className="text-xs text-muted-foreground">{module.description}</p>
          )}
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="scope"
              value={`${module.key}:read`}
              defaultChecked
              className="size-4 accent-[var(--accent)]"
            />
            {t("Read", messages)}
          </label>
          {module.max === "read_write" && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="scope"
                value={`${module.key}:read_write`}
                className="size-4 accent-[var(--accent)]"
              />
              {t("Read and write", messages)}
            </label>
          )}
        </fieldset>
      ))}
    </div>
  );
}

function Problem({
  title,
  body,
  messages,
  locale,
  action,
}: {
  title: string;
  body: string;
  messages: TranslationMap;
  locale: string;
  /** What the visitor can do next; defaults to the way back to the panel. */
  action?: { label: string; href: string };
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="flex w-full max-w-md flex-col gap-3 rounded-card border border-border bg-surface p-6">
        <BrandLogo size="lg" />
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{body}</p>
        <Link
          href={action?.href ?? "/panel"}
          className="text-sm font-semibold text-accent hover:underline"
        >
          {action?.label ?? t("Back to the panel", messages)}
        </Link>
      </div>
      <DocumentLang locale={locale} />
    </main>
  );
}

function ConsentCard({
  authorizationId,
  clientId,
  clientName,
  redirectUri,
  scope,
  email,
  failure,
  modules,
  messages,
  locale,
}: {
  authorizationId: string;
  clientId: string;
  clientName: string;
  redirectUri: string;
  scope: string;
  email: string;
  failure: string | undefined;
  modules: GrantableModule[];
  messages: TranslationMap;
  locale: string;
}) {
  const host = redirectHost(redirectUri);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-6 text-foreground">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <BrandLogo size="lg" />
        <div>
          <h1 className="text-lg font-semibold">{t("Authorize an application", messages)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("{client} wants to access your account.", messages, { client: clientName })}
          </p>
        </div>

        {/* Dynamic client registration lets the client pick its own name, so
            the name alone cannot prove who it is: show its real identifiers and
            say, without blocking, that this instance has not verified it. */}
        <p
          role="note"
          className="rounded-card border border-border bg-background p-3 text-xs text-muted-foreground"
        >
          {t("027apps has not verified this client.", messages)}
        </p>

        <div className="grid gap-1 text-xs text-muted-foreground">
          <p>{t("Signed in as {email}", messages, { email })}</p>
          <p>
            {t("Client ID", messages)}: <code className="break-all">{clientId}</code>
          </p>
          {redirectUri && (
            <p>
              {t("Redirect URI", messages)}: <code className="break-all">{redirectUri}</code>
            </p>
          )}
          {host && <p>{t("Redirects to {host}", messages, { host })}</p>}
        </div>

        {failure && (
          <p
            role="alert"
            className="rounded-card border border-border bg-background p-3 text-xs text-destructive"
          >
            {failure === "invalid_request"
              ? t("The authorization request is missing or invalid.", messages)
              : failure === "invalid_scope"
                ? t(
                    "The application asked for a permission that was not shown. Start again from the application.",
                    messages,
                  )
                : t("We couldn't complete the authorization. Try again.", messages)}
          </p>
        )}

        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("Requested scopes", messages)}
          </h2>
          <SignInScopes scope={scope} messages={messages} />
        </section>

        <form action={consentAction} className="flex flex-col gap-4">
          <input type="hidden" name="authorization_id" value={authorizationId} />

          <section className="flex flex-col gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("Module permissions", messages)}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t(
                "Choose what this application may do. You can change or revoke it later in Connections.",
                messages,
              )}
            </p>
            <ModuleChoices modules={modules} messages={messages} />
          </section>

          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button type="submit" name="decision" value="approve" className="min-h-11 flex-1">
              {t("Accept", messages)}
            </Button>
            <Button
              type="submit"
              name="decision"
              value="deny"
              variant="secondary"
              className="min-h-11 flex-1"
            >
              {t("Deny", messages)}
            </Button>
          </div>
        </form>

        <p className="text-xs text-muted-foreground">
          {t(
            "Only the permissions listed here are shared with the application. You can revoke access later.",
            messages,
          )}
        </p>
      </div>
      <DocumentLang locale={locale} />
    </main>
  );
}

export default async function ConsentPage({ searchParams }: ConsentPageProps) {
  const query = await searchParams;
  const authorizationId = parseAuthorizationId(firstParam(query.authorization_id));
  const failure = firstParam(query.error);

  const identity = await loadPanelIdentity();
  if (identity.kind !== "user") {
    // The proxy gates this screen and answers a real 307 to /login, so this
    // branch only runs if the page is reached another way. It renders the way
    // out instead of calling `redirect()`: a redirect during render would
    // stream the shell first and answer 200 (NEXT_REDIRECT digest).
    const locale = await requestLocale();
    const messages = await loadPanelMessages(locale);
    if (identity.kind === "anonymous") {
      return (
        <Problem
          title={t("Sign in and approve.", messages)}
          body={t("Sign in to 027apps in the browser and approve what it asks for.", messages)}
          messages={messages}
          locale={locale}
          action={{ label: t("Sign in", messages), href: loginPath(authorizationId) }}
        />
      );
    }
    // A session without a usable profile cannot consent: end it before the
    // browser bounces between this screen and /login.
    return (
      <Problem
        title={t("Your access has been revoked. Ask an administrator.", messages)}
        body={t("We couldn't complete the authorization. Try again.", messages)}
        messages={messages}
        locale={locale}
        action={{ label: t("Sign out", messages), href: "/logout?reason=access_revoked" }}
      />
    );
  }

  const locale = panelLocale(identity.user);
  const messages = await loadPanelMessages(locale);

  if (!authorizationId) {
    return (
      <Problem
        title={t("The authorization request is missing or invalid.", messages)}
        body={t("Start again from the application that wants to connect.", messages)}
        messages={messages}
        locale={locale}
      />
    );
  }

  const request = await loadRequest(authorizationId);
  if (request.kind === "error") {
    return (
      <Problem
        title={t("We couldn't load the authorization request.", messages)}
        body={t("This authorization request has expired. Start again from the application.", messages)}
        messages={messages}
        locale={locale}
      />
    );
  }

  // A request this user already approved answers with the final redirect URL:
  // there is nothing left to consent to.
  if ("redirect_url" in request.data) {
    const target = approvedRedirect(request.data);
    if (target) redirect(target);
    return (
      <Problem
        title={t("We couldn't load the authorization request.", messages)}
        body={t("Start again from the application that wants to connect.", messages)}
        messages={messages}
        locale={locale}
      />
    );
  }

  const modules = await loadGrantableModules(identity.user, locale);

  return (
    <ConsentCard
      authorizationId={authorizationId}
      clientId={clientIdOf(request.data.client)}
      clientName={clientNameOf(request.data.client, messages)}
      redirectUri={String(request.data.redirect_uri ?? "")}
      scope={String(request.data.scope ?? "")}
      email={identity.user.email}
      failure={failure}
      modules={modules}
      messages={messages}
      locale={locale}
    />
  );
}
