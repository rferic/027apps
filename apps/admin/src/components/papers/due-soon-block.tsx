import { expiryText, type ExpiryProjection } from "@027apps/papers/expiry.js";
import type {
  DocumentCategoryColor,
  DocumentCategoryIcon,
} from "@027apps/papers/catalogue.js";
import { CategoryChip } from "@027apps/papers/admin/components/category-style";
import { DocumentExpiryBadge } from "./document-expiry-badge";

export interface DueSoonItem {
  id: string;
  categoryLabel: string;
  categoryColor?: DocumentCategoryColor;
  categoryIcon?: DocumentCategoryIcon;
  subject?: string | null;
  holderLabel?: string | null;
  expiry: ExpiryProjection;
}

/**
 * The panel "Due soon" block: only what the data says (category, subject,
 * expiry label and its date). It never names events or promises reminders.
 */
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
    <section
      aria-label={heading}
      data-due-soon="true"
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
    >
      <h2 className="text-sm font-semibold">{heading}</h2>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li
            key={item.id}
            className="border-b border-border pb-2 last:border-0 last:pb-0"
          >
            <a
              href={`/panel/papers/papers?document=${encodeURIComponent(item.id)}`}
              className="flex flex-wrap items-center justify-between gap-2 text-inherit no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold">
                  <CategoryChip
                    label={item.categoryLabel}
                    color={item.categoryColor}
                    icon={item.categoryIcon}
                  />
                </span>
                {item.subject ? (
                  <span className="truncate text-xs text-muted-foreground">{item.subject}</span>
                ) : null}
                {item.holderLabel ? (
                  <span className="truncate text-xs text-muted-foreground">{item.holderLabel}</span>
                ) : null}
              </span>
              <DocumentExpiryBadge expiry={item.expiry} locale={locale} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
