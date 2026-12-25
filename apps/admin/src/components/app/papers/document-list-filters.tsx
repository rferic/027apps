"use client";

import {
  CatalogueFilterChips,
  type CategoryStyleGroupOption,
  type CategoryStyleOption,
} from "@027apps/papers/admin/components/category-style";
import { useState } from "react";
import type { PaperViewMode } from "@027apps/papers/preferences.js";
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

function DocumentCatalogueChips({
  action,
  labels,
  groups,
  categories,
  value,
}: {
  action: string;
  labels: DocumentListLabels;
  groups: readonly DocumentFilterOption[];
  categories: readonly DocumentCategoryFilterOption[];
  value: DocumentListFiltersValue;
}) {
  return (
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
  );
}

interface DocumentFilterFormState {
  q: string;
  categoryKey: string;
  groupKey: string;
  state: string;
  expiryStatus: string;
  sort: string;
  includeArchived: boolean;
}

function filterFormState(value: DocumentListFiltersValue): DocumentFilterFormState {
  return {
    q: value.q ?? "",
    categoryKey: value.category_key ?? "",
    groupKey: value.group_key ?? "",
    state: value.state ?? "",
    expiryStatus: value.expiry_status ?? "",
    sort: value.sort ?? "expiry",
    includeArchived: value.include_archived === true,
  };
}

/**
 * PWA list filters: search stays visible, and the category/group chips,
 * state, expiry band, order and archived checkbox live behind a «Filters (n)»
 * disclosure on mobile (always visible on wider screens). Changing a select or
 * the checkbox applies immediately and the active count plus clear link are
 * one tap away.
 */
export function DocumentListFilters({
  action,
  labels,
  groups,
  categories,
  value = {},
  view = "all",
  showCatalogue = true,
}: {
  action: string;
  labels: DocumentListLabels;
  groups: readonly DocumentFilterOption[];
  categories: readonly DocumentCategoryFilterOption[];
  value?: DocumentListFiltersValue;
  view?: PaperViewMode;
  showCatalogue?: boolean;
}) {
  const form = filterFormState(value);
  const [open, setOpen] = useState(false);
  const activeCount = [
    form.categoryKey,
    form.groupKey,
    form.state,
    form.expiryStatus,
    form.includeArchived ? "1" : "",
  ].filter((entry) => entry !== "").length;
  const clearHref = `${action}?view=${encodeURIComponent(view)}`;
  const autoSubmit = (control: HTMLSelectElement | HTMLInputElement) => {
    control.form?.requestSubmit();
  };
  return (
    <form
      method="get"
      action={action}
      data-document-filters="true"
      className="app-doc-filters"
    >
      <input type="hidden" name="view" value={view} />
      <input type="hidden" name="category_key" value={form.categoryKey} />
      <input type="hidden" name="group_key" value={form.groupKey} />
      <div className="app-doc-filters__top">
        <label className="app-field">
          <span className="app-field-label">{labels.search}</span>
          <input
            type="search"
            name="q"
            defaultValue={form.q}
            maxLength={100}
            className="app-input"
          />
        </label>
        <button
          type="submit"
          className="app-btn app-btn--primary app-doc-filters__submit"
        >
          {labels.filter}
        </button>
      </div>
      <div className="app-doc-filters__advanced" data-doc-filters-advanced="true">
        <button
          type="button"
          className="app-doc-filters__summary"
          aria-expanded={open}
          aria-controls="app-doc-filters-panel"
          onClick={() => setOpen((current) => !current)}
        >
          {activeCount > 0 ? `${labels.filters} (${activeCount})` : labels.filters}
          <span aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>
        <div
          id="app-doc-filters-panel"
          className="app-doc-filters__panel"
          data-open={open}
        >
          {showCatalogue ? (
            <DocumentCatalogueChips
              action={action}
              labels={labels}
              groups={groups}
              categories={categories}
              value={value}
            />
          ) : null}
          <div className="app-doc-filters__grid">
            <label className="app-field">
              <span className="app-field-label">{labels.state}</span>
              <select
                name="state"
                defaultValue={form.state}
                className="app-input"
                onChange={(event) => autoSubmit(event.currentTarget)}
              >
                <option value="">{labels.allStates}</option>
                <option value="pending">{labels.pending}</option>
                <option value="in_progress">{labels.inProgress}</option>
                <option value="renewed">{labels.renewed}</option>
              </select>
            </label>
            <label className="app-field">
              <span className="app-field-label">{labels.expiry}</span>
              <select
                name="expiry_status"
                defaultValue={form.expiryStatus}
                className="app-input"
                onChange={(event) => autoSubmit(event.currentTarget)}
              >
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
              <select
                name="sort"
                defaultValue={form.sort}
                className="app-input"
                onChange={(event) => autoSubmit(event.currentTarget)}
              >
                <option value="expiry">{labels.sortExpiry}</option>
                <option value="category">{labels.sortCategory}</option>
              </select>
            </label>
            <label className="app-check">
              <input
                type="checkbox"
                name="include_archived"
                value="1"
                defaultChecked={form.includeArchived}
                onChange={(event) => autoSubmit(event.currentTarget)}
              />
              <span>{labels.includeArchived}</span>
            </label>
          </div>
          {activeCount > 0 ? (
            <a className="app-btn app-btn--ghost app-doc-filters__clear" href={clearHref}>
              {labels.clearFilters}
            </a>
          ) : null}
        </div>
      </div>
    </form>
  );
}
