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

/** PWA list filters: category, group, order and full-text search. */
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
      <label className="app-field">
        <span className="app-field-label">{labels.search}</span>
        <input
          type="search"
          name="q"
          defaultValue={value.q ?? ""}
          maxLength={80}
          className="app-input"
        />
      </label>
      <label className="app-field">
        <span className="app-field-label">{labels.category}</span>
        <select name="category_key" defaultValue={value.category_key ?? ""} className="app-input">
          <option value="">{labels.allCategories}</option>
          {groups.map((group) => {
            const own = categories.filter((category) => category.groupKey === group.value);
            if (own.length === 0) return null;
            return (
              <optgroup key={group.value} label={group.label}>
                {own.map((category) => (
                  <option key={category.value} value={category.value}>
                    {category.label}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </label>
      <label className="app-field">
        <span className="app-field-label">{labels.group}</span>
        <select name="group_key" defaultValue={value.group_key ?? ""} className="app-input">
          <option value="">{labels.allGroups}</option>
          {groups.map((group) => (
            <option key={group.value} value={group.value}>
              {group.label}
            </option>
          ))}
        </select>
      </label>
      <label className="app-field">
        <span className="app-field-label">{labels.sortBy}</span>
        <select name="sort" defaultValue={value.sort ?? "expiry"} className="app-input">
          <option value="expiry">{labels.sortExpiry}</option>
          <option value="category">{labels.sortCategory}</option>
        </select>
      </label>
      <button type="submit" className="app-btn app-btn--primary">
        {labels.filter}
      </button>
    </form>
  );
}
