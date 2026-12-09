import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { BrandLogo } from "@/components/brand-logo";
import { DocumentLang } from "@/components/document-lang";
import { Button } from "@/components/ui/button";
import { MCP_MODULES } from "@/lib/mcp/modules";
import { loadModuleManifest } from "@/lib/module-manifests";
import {
  describeConsentScopes,
  isHttpUrl,
  parseAuthorizationId,
  redirectHost,
  type ConsentModule,
  type DescribedScope,
  type ScopeGroup,
} from "@/lib/oauth-consent";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { loadPanelIdentity } from "@/lib/panel-guard";
import { panelLocale } from "@/lib/panel-locale";
import { firstParam } from "@/lib/panel-pagination";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { consentAction } from "./actions";

/**
 * The OAuth authorization screen Supabase redirects to
 * (`[auth.oauth_server] authorization_url_path = "/oauth/consent"`).
 *
 * It needs a signed-in user: without a session it sends the browser to
 * `/login` and back to the same `authorization_id`. The page only reads the
 * request from Supabase and renders it; the decision is a Server Action
 * (`./actions.ts`) that forwards approve/deny and follows the answer.
 *
 * The screen deliberately shows the whole requested scope set, grouped: the
 * sign-in scopes Supabase always asks for and, when the authorization server
 * carries them, the module scopes of this instance (`todo:read`,
 * `owe-no:read_write`, …) with the module's own description and whether it is
 * read or read-and-write.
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

/** The modules this instance serves over MCP, with the description they declare. */
async function loadConsentModules(): Promise<ConsentModule[]> {
  return Promise.all(
    MCP_MODULES.map(async (definition) => {
      const manifest = await loadModuleManifest(definition.key);
      return {
        key: definition.key,
        name: manifest?.name ?? definition.slug,
        description: manifest?.mcp?.description ?? "",
      };
    }),
  );
}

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

function GroupTitle({ group, messages }: { group: ScopeGroup; messages: TranslationMap }) {
  if (group.module) return <>{group.module.name}</>;
  if (group.id === "sign-in") return <>{t("Sign-in permissions", messages)}</>;
  return <>{t("Other permissions", messages)}</>;
}

function ScopeGroups({ groups, messages }: { groups: ScopeGroup[]; messages: TranslationMap }) {
  return (
    <ul className="flex flex-col gap-3 text-sm">
      {groups.map((group) => (
        <li key={group.id}>
          <p className="font-semibold">
            <GroupTitle group={group} messages={messages} />
          </p>
          {group.module?.description && (
            <p className="text-xs text-muted-foreground">{group.module.description}</p>
          )}
          <ul className="mt-1 list-disc pl-5 text-sm">
            {group.scopes.map((scope) => (
              <ScopeRow key={scope.scope} scope={scope} messages={messages} />
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function Problem({
  title,
  body,
  messages,
  locale,
}: {
  title: string;
  body: string;
  messages: TranslationMap;
  locale: string;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="flex w-full max-w-md flex-col gap-3 rounded-card border border-border bg-surface p-6">
        <BrandLogo size="lg" />
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{body}</p>
        <Link href="/panel" className="text-sm font-semibold text-accent hover:underline">
          {t("Back to the panel", messages)}
        </Link>
      </div>
      <DocumentLang locale={locale} />
    </main>
  );
}

function ConsentCard({
  authorizationId,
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
  clientName: string;
  redirectUri: string;
  scope: string;
  email: string;
  failure: string | undefined;
  modules: ConsentModule[];
  messages: TranslationMap;
  locale: string;
}) {
  const described = describeConsentScopes(scope, modules);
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

        <div className="grid gap-1 text-xs text-muted-foreground">
          <p>{t("Signed in as {email}", messages, { email })}</p>
          {host && <p>{t("Redirects to {host}", messages, { host })}</p>}
        </div>

        {failure && (
          <p
            role="alert"
            className="rounded-card border border-border bg-background p-3 text-xs text-destructive"
          >
            {failure === "invalid_request"
              ? t("The authorization request is missing or invalid.", messages)
              : t("We couldn't complete the authorization. Try again.", messages)}
          </p>
        )}

        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("Requested scopes", messages)}
          </h2>
          {described.groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("This application is not asking for any permission.", messages)}
            </p>
          ) : (
            <ScopeGroups groups={described.groups} messages={messages} />
          )}

          {described.moduleScopes === 0 && (
            <p className="rounded-card border border-border bg-background p-3 text-xs text-muted-foreground">
              {t(
                "This token identifies you and lists the modules you have access to. It cannot read or change module data without a module scope.",
                messages,
              )}
            </p>
          )}
        </section>

        <form action={consentAction} className="flex flex-col gap-2 sm:flex-row-reverse">
          <input type="hidden" name="authorization_id" value={authorizationId} />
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
  if (identity.kind === "anonymous") redirect(loginPath(authorizationId));
  if (identity.kind === "unusable") redirect("/logout?reason=access_revoked");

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

  const modules = await loadConsentModules();

  return (
    <ConsentCard
      authorizationId={authorizationId}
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
