import {
  CatalogueFilterChips,
  type CategoryStyleGroupOption,
  type CategoryStyleOption,
} from "@027apps/papers/admin/components/category-style";
import type {
  DocumentCategoryFilterOption,
  DocumentFilterOption,
  DocumentListLabels,
} from "@/lib/document-expiry";

export interface DocumentListFiltersValue {
  q?: string;
  category_key?: string;
  group_key?: string;
  sort?: "expiry" | "category";
}

function filterHref(
  action: string,
  value: DocumentListFiltersValue,
  next: { group_key?: string; category_key?: string },
): string {
  const params = new URLSearchParams();
  const q = value.q?.trim();
  if (q) params.set("q", q);
  if (next.group_key) params.set("group_key", next.group_key);
  if (next.category_key) params.set("category_key", next.category_key);
  if (value.sort && value.sort !== "expiry") params.set("sort", value.sort);
  const query = params.toString();
  return query ? `${action}?${query}` : action;
}

/** Panel filters: category/group chips, sort and full-text search of the list. */
export function DocumentListFilters({
  action,
  labels,
  groups,
  categories,
  value = {},
}: {
  action: string;
  labels: DocumentListLabels;
  groups: readonly DocumentFilterOption[];
  categories: readonly DocumentCategoryFilterOption[];
  value?: DocumentListFiltersValue;
}) {
  return (
    <form
      method="get"
      action={action}
      data-document-filters="true"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <input type="hidden" name="category_key" value={value.category_key ?? ""} />
      <input type="hidden" name="group_key" value={value.group_key ?? ""} />
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-semibold">
          {labels.search}
          <input
            type="search"
            name="q"
            defaultValue={value.q ?? ""}
            maxLength={80}
            className="min-h-11 rounded-control border border-border bg-background px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
        </label>
        <label className="flex min-w-36 flex-col gap-1 text-xs font-semibold">
          {labels.sortBy}
          <select
            name="sort"
            defaultValue={value.sort ?? "expiry"}
            className="min-h-11 rounded-control border border-border bg-background px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <option value="expiry">{labels.sortExpiry}</option>
            <option value="category">{labels.sortCategory}</option>
          </select>
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-control border border-border bg-background px-3 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {labels.filter}
        </button>
      </div>
      <CatalogueFilterChips
        groups={groups as readonly CategoryStyleOption[]}
        categories={categories as readonly CategoryStyleGroupOption[]}
        groupKey={value.group_key}
        categoryKey={value.category_key}
        labels={{
          group: labels.group,
          category: labels.category,
          allGroups: labels.allGroups,
          allCategories: labels.allCategories,
        }}
        hrefFor={(next) => filterHref(action, value, next)}
      />
    </form>
  );
}
