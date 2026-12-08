import Link from "next/link";
import type { ReactNode } from "react";

export function BackIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** One group's page head: back, name, member count · currency and settings. */
export function OweGroupHeader({
  groupId,
  name,
  sub,
  backHref,
  backLabel,
  settingsLabel,
  children,
}: {
  groupId: string;
  name: string;
  sub: string;
  backHref: string;
  backLabel: string;
  settingsLabel: string;
  children?: ReactNode;
}) {
  return (
    <header className="app-page-head app-owe-head">
      <Link className="app-icon-button" href={backHref} aria-label={backLabel}>
        <BackIcon />
      </Link>
      <div className="app-page-head-text app-page-head-text--grow">
        <h1 className="app-page-title">{name}</h1>
        <p className="app-page-sub">{sub}</p>
      </div>
      {children}
      <Link
        className="app-icon-button app-icon-button--trailing"
        href={`/app/owe-no/${groupId}/settings`}
        aria-label={settingsLabel}
      >
        <MoreIcon />
      </Link>
    </header>
  );
}

export interface OweGroupTabLabels {
  sections: string;
  activity: string;
  balances: string;
  members: string;
  summary: string;
}

/** Activity · Balances · Members · Summary, as the app's GroupTabs. */
export function OweGroupTabs({
  groupId,
  current,
  labels,
}: {
  groupId: string;
  current: "activity" | "balances" | "members" | "summary";
  labels: OweGroupTabLabels;
}) {
  return (
    <nav className="app-owe-tabs" aria-label={labels.sections}>
      <Link
        className="app-owe-tab"
        href={`/app/owe-no/${groupId}?tab=activity`}
        aria-current={current === "activity" ? "page" : undefined}
      >
        {labels.activity}
      </Link>
      <Link
        className="app-owe-tab"
        href={`/app/owe-no/${groupId}?tab=balances`}
        aria-current={current === "balances" ? "page" : undefined}
      >
        {labels.balances}
      </Link>
      <Link
        className="app-owe-tab"
        href={`/app/owe-no/${groupId}/members`}
        aria-current={current === "members" ? "page" : undefined}
      >
        {labels.members}
      </Link>
      <Link
        className="app-owe-tab"
        href={`/app/owe-no/${groupId}?tab=summary`}
        aria-current={current === "summary" ? "page" : undefined}
      >
        {labels.summary}
      </Link>
    </nav>
  );
}
