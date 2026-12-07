import Link from "next/link";
import { BackIcon } from "./icons";

/**
 * A settings section page: the back arrow returns to Ajustes and the title is
 * the section's own. Sections keep the Ajustes tab selected, so the only
 * navigation added here is the way back.
 */
export function SettingsSectionHeader({
  title,
  subtitle,
  backLabel,
}: {
  title: string;
  subtitle?: string;
  backLabel: string;
}) {
  return (
    <header className="app-page-head app-settings-head">
      <Link className="app-icon-button" href="/app/settings" aria-label={backLabel}>
        <BackIcon />
      </Link>
      <div className="app-page-head-text app-page-head-text--grow">
        <h1 className="app-page-title">{title}</h1>
        {subtitle ? <p className="app-page-sub">{subtitle}</p> : null}
      </div>
    </header>
  );
}
