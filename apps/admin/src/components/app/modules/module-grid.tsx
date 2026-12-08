import Link from "next/link";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import type { AppModule } from "@/lib/app/types";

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
            <span
              className="app-mod-tile"
              aria-hidden="true"
              style={moduleToneStyle(appModule.color)}
            >
              {appModule.iconSvg ? (
                <ModuleGlyph svg={appModule.iconSvg} size={26} />
              ) : (
                moduleFallback(appModule)
              )}
            </span>
            <span className="app-mod-name">{appModule.name}</span>
            <span className="app-mod-version">{`v${appModule.version}`}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
