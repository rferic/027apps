import type {
  DocumentCategoryFilterOption,
  DocumentFilterOption,
  DocumentListLabels,
} from "@/lib/document-expiry";
import { Select } from "@/components/ui/select";

export interface DocumentListFiltersValue {
  q?: string;
  category_key?: string;
  group_key?: string;
  sort?: "expiry" | "category";
}

/** Panel filters: category, group, sort and full-text search of the list. */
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
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 sm:flex-row sm:flex-wrap sm:items-end"
    >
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
      <label className="flex min-w-40 flex-col gap-1 text-xs font-semibold">
        {labels.category}
        <Select name="category_key" defaultValue={value.category_key ?? ""}>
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
        </Select>
      </label>
      <label className="flex min-w-36 flex-col gap-1 text-xs font-semibold">
        {labels.group}
        <Select name="group_key" defaultValue={value.group_key ?? ""}>
          <option value="">{labels.allGroups}</option>
          {groups.map((group) => (
            <option key={group.value} value={group.value}>
              {group.label}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex min-w-36 flex-col gap-1 text-xs font-semibold">
        {labels.sortBy}
        <Select name="sort" defaultValue={value.sort ?? "expiry"}>
          <option value="expiry">{labels.sortExpiry}</option>
          <option value="category">{labels.sortCategory}</option>
        </Select>
      </label>
      <button
        type="submit"
        className="min-h-11 rounded-control border border-border bg-background px-3 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {labels.filter}
      </button>
    </form>
  );
}
