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

/** PWA list filters: search, category, group, state, expiry band and order. */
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
          maxLength={100}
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
