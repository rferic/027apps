import Link from "next/link";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import { BackIcon } from "@/components/app/dates/icons";

/** Shared Routines header: back button, module tile, title and optional subtitle. */
export function RoutinesHeader({
  title,
  backHref,
  backLabel,
  icon,
  fallbackName,
  subtitle,
}: {
  title: string;
  backHref: string;
  backLabel: string;
  icon: { color: string; svg: string | null };
  fallbackName: string;
  subtitle?: string;
}) {
  return (
    <header className="app-page-head app-dates-head">
      <Link className="app-icon-button" href={backHref} aria-label={backLabel}>
        <BackIcon />
      </Link>
      <span className="app-action-tile" aria-hidden="true" style={moduleToneStyle(icon.color)}>
        {icon.svg ? (
          <ModuleGlyph svg={icon.svg} size={18} />
        ) : (
          moduleFallback({ key: "routines", name: fallbackName })
        )}
      </span>
      <div className="app-page-head-text app-page-head-text--grow">
        <h1 className="app-page-title">{title}</h1>
        {subtitle ? <p className="app-page-sub">{subtitle}</p> : null}
      </div>
    </header>
  );
}
