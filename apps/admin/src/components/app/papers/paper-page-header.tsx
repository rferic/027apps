import Link from "next/link";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import { BackIcon } from "@/components/app/todo/icons";
import type { AppModule } from "@/lib/app/types";

/** Shared back-arrow header for every Papers PWA screen. */
export function PaperPageHeader({
  backHref,
  backLabel,
  title,
  subtitle,
  icon,
  module: papersModule,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  subtitle?: string;
  icon: { color: string; svg: string | null };
  module?: AppModule;
}) {
  return (
    <header className="app-page-head app-owe-head">
      <Link className="app-icon-button" href={backHref} aria-label={backLabel}>
        <BackIcon />
      </Link>
      <span className="app-action-tile" aria-hidden="true" style={moduleToneStyle(icon.color)}>
        {icon.svg ? (
          <ModuleGlyph svg={icon.svg} size={18} />
        ) : (
          moduleFallback(papersModule ?? { key: "papers", name: "Papers" })
        )}
      </span>
      <div className="app-page-head-text app-page-head-text--grow">
        <h1 className="app-page-title">{title}</h1>
        {subtitle ? <p className="app-page-sub">{subtitle}</p> : null}
      </div>
    </header>
  );
}
