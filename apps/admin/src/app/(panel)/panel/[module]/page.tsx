import { ModulePageHost } from "@/components/module-page-host";

/**
 * The module's home in the panel: `/panel/<key>` (D27). It renders the overview
 * declared in the manifest; a module without one falls back to its settings.
 */
export const instant = false;

export default async function ModuleWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { module } = await params;
  // Routines declares `today` as its first page and opens it at the module
  // home; every other module keeps `overview` as the canonical root route.
  return (
    <ModulePageHost
      moduleKey={module}
      route={module === "routines" ? "today" : "overview"}
      searchParams={(await searchParams) ?? {}}
    />
  );
}
