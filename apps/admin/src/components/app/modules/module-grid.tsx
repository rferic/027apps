import Link from "next/link";
import type { AppModule } from "@/lib/app/types";

function tileLabel(appModule: AppModule): string {
  if (appModule.key.startsWith("owe")) return "€";
  return Array.from(appModule.name.trim())[0]?.toUpperCase() ?? "•";
}

/**
 * The panel's catalogue order, two columns, one card per active module. An
 * empty list renders nothing: the page owns the empty state, so a broken load
 * never looks like a grid of zero rows.
 */
export function ModuleGrid({ modules }: { modules: readonly AppModule[] }) {
  if (modules.length === 0) return null;

  return (
    <ul role="list" className="app-mod-grid">
      {modules.map((appModule) => (
        <li key={appModule.key}>
          <Link href={`/app/${appModule.key}`} className="app-mod-card">
            <span className="app-mod-tile" aria-hidden="true">
              {tileLabel(appModule)}
            </span>
            <span className="app-mod-name">{appModule.name}</span>
            <span className="app-mod-version">{`v${appModule.version}`}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
