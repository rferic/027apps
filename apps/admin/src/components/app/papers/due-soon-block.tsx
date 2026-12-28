import Link from "next/link";
import { expiryText, type ExpiryProjection } from "@027apps/papers/expiry.js";
import type {
  DocumentCategoryColor,
} from "@027apps/papers/catalogue.js";
import { CategoryChip } from "@027apps/papers/admin/components/category-style";
import { DocumentExpiryBadge } from "./document-expiry-badge";
import type { IconName } from "@027apps/core/icons";

export interface DueSoonItem {
  id: string;
  categoryLabel: string;
  categoryColor?: DocumentCategoryColor;
  categoryIcon?: IconName;
  title?: string | null;
  subject?: string | null;
  expiry: ExpiryProjection;
}

/** PWA "Due soon" block: only the data, with no mention of events or alerts. */
export function DueSoonBlock({
  items,
  locale,
}: {
  items: readonly DueSoonItem[];
  locale: string;
}) {
  if (items.length === 0) return null;
  const heading = expiryText("Expiring soon", locale);
  return (
    <section aria-label={heading} data-due-soon="true" className="app-doc-due-soon">
      <h2 className="app-doc-due-soon-title">{heading}</h2>
      <ul className="app-doc-due-soon-list">
        {items.map((item) => (
          <li key={item.id} className="app-doc-due-soon-row">
            <Link className="app-doc-due-soon-link" href={`/app/papers/${item.id}`}>
              <span className="app-doc-due-soon-text">
                <span className="app-doc-due-soon-title">
                  <CategoryChip
                    label={item.categoryLabel}
                    color={item.categoryColor}
                    icon={item.categoryIcon}
                  />
                </span>
                <span className="app-doc-due-soon-title">
                  {item.title?.trim() || item.categoryLabel}
                </span>
                {item.subject ? <span className="app-member-note">{item.subject}</span> : null}
              </span>
              <DocumentExpiryBadge expiry={item.expiry} locale={locale} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
