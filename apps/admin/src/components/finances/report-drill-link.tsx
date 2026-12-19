"use client";

import Link from "next/link";
import type { KeyboardEvent, ReactNode } from "react";

/**
 * Drill-down link for the report's category and leaf rows. It navigates with a
 * normal link (Enter and browser back), and Space activates it too so keyboard
 * users get button-like behaviour without losing the anchor semantics.
 */
export function FinancesDrillLink({
  href,
  testId,
  className,
  ariaLabel,
  children,
}: {
  href: string;
  testId: string;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  function handleKeyDown(event: KeyboardEvent<HTMLAnchorElement>) {
    if (event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      event.currentTarget.click();
    }
  }

  return (
    <Link
      href={href}
      data-testid={testId}
      className={className}
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
    >
      {children}
    </Link>
  );
}
