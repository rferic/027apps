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
  state?: "pending" | "in_progress" | "renewed";
  expiry_status?: "none" | "expired" | "due_7" | "due_30" | "due_60" | "ok";
  sort?: "expiry" | "category";
  include_archived?: boolean;
}

function filterHref(
  action: string,
  value: DocumentListFiltersValue,
  next: { group_key?: string; category_key?: string },
): string {
  const params = new URLSearchParams();
  const entries: [string, string | undefined][] = [
    ["q", value.q?.trim()],
    ["group_key", next.group_key],
    ["category_key", next.category_key],
    ["state", value.state],
    ["expiry_status", value.expiry_status],
    ["sort", value.sort === "category" ? "category" : undefined],
    ["include_archived", value.include_archived ? "1" : undefined],
  ];
  for (const [key, entry] of entries) {
    if (entry) params.set(key, entry);
  }
  const query = params.toString();
  return query ? `${action}?${query}` : action;
}

/** PWA list filters: search, category/group chips, state, expiry band and order. */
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
    <form method="get" action={action} data-document-filters="true" className="app-doc-filters">
      <input type="hidden" name="category_key" value={value.category_key ?? ""} />
      <input type="hidden" name="group_key" value={value.group_key ?? ""} />
      <label className="app-field">
        <span className="app-field-label">{labels.search}</span>
        <input
          type="search"
          name="q"
          defaultValue={value.q ?? ""}
          maxLength={100}
          className="app-input"
        />
      </label>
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
      <label className="app-field">
        <span className="app-field-label">{labels.state}</span>
        <select name="state" defaultValue={value.state ?? ""} className="app-input">
          <option value="">{labels.allStates}</option>
          <option value="pending">{labels.pending}</option>
          <option value="in_progress">{labels.inProgress}</option>
          <option value="renewed">{labels.renewed}</option>
        </select>
      </label>
      <label className="app-field">
        <span className="app-field-label">{labels.expiry}</span>
        <select name="expiry_status" defaultValue={value.expiry_status ?? ""} className="app-input">
          <option value="">{labels.allExpiryStatuses}</option>
          <option value="none">{labels.noExpiryDate}</option>
          <option value="expired">{labels.expired}</option>
          <option value="due_7">{labels.due7}</option>
          <option value="due_30">{labels.due30}</option>
          <option value="due_60">{labels.due60}</option>
          <option value="ok">{labels.upToDate}</option>
        </select>
      </label>
      <label className="app-field">
        <span className="app-field-label">{labels.sortBy}</span>
        <select name="sort" defaultValue={value.sort ?? "expiry"} className="app-input">
          <option value="expiry">{labels.sortExpiry}</option>
          <option value="category">{labels.sortCategory}</option>
        </select>
      </label>
      <label className="app-check">
        <input
          type="checkbox"
          name="include_archived"
          value="1"
          defaultChecked={value.include_archived === true}
        />
        <span>{labels.includeArchived}</span>
      </label>
      <button type="submit" className="app-btn app-btn--primary">
        {labels.filter}
      </button>
    </form>
  );
}
