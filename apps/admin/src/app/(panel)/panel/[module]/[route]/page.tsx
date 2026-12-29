import { redirect } from "next/navigation";
import { ModulePageHost } from "@/components/module-page-host";

/**
 * Every other page a module ships: `/panel/<key>/<route>` (D27). `overview` is
 * canonical at the module home, so the address redirects there instead of
 * rendering the same page twice.
 */
export const instant = false;

export default async function ModuleWorkspaceRoutePage({
  params,
  searchParams,
}: {
  params: Promise<{ module: string; route: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { module, route } = await params;
  if (route === "overview") redirect(`/panel/${encodeURIComponent(module)}`);
  // `settings` is reserved for the built-in module settings page; the static
  // `/panel/<key>/settings` route serves it, and this guard keeps the dynamic
  // route from ever rendering a module page there.
  if (route === "settings") redirect(`/panel/${encodeURIComponent(module)}/settings`);
  if (module === "routines" && route === "today") redirect("/panel/routines");
  return (
    <ModulePageHost
      moduleKey={module}
      route={route}
      searchParams={(await searchParams) ?? {}}
    />
  );
}
