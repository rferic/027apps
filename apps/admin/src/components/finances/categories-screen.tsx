"use client";

import { useMemo, useState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import { CategoryIcon } from "@/components/finances/category-icon";

type Translate = (text: string, params?: Record<string, string | number>) => string;

function normalize(value: string): string {
  return value
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

export interface FinancesVisibleGroup {
  group: LocalizedCatalogue["groups"][number];
  leaves: LocalizedCatalogue["leaves"];
}

/** Filters the catalogue by localized label or stable key (accent-insensitive). */
export function filterFinancesCatalogue(
  catalogue: LocalizedCatalogue,
  query: string,
): FinancesVisibleGroup[] {
  const needle = normalize(query.trim());
  return catalogue.groups
    .map((group) => {
      const leaves = catalogue.leaves.filter((leaf) => leaf.group_key === group.key);
      if (needle === "") return { group, leaves };
      const groupMatches =
        normalize(group.label).includes(needle) || normalize(group.key).includes(needle);
      const matchingLeaves = leaves.filter(
        (leaf) =>
          normalize(leaf.label).includes(needle) || normalize(leaf.key).includes(needle),
      );
      if (!groupMatches && matchingLeaves.length === 0) return null;
      return { group, leaves: groupMatches ? leaves : matchingLeaves };
    })
    .filter((entry): entry is FinancesVisibleGroup => entry !== null);
}

/**
 * Read-only category catalogue for the panel: the 14 groups with their colour
 * tile and icon and their nested leaves with icons. Searchable by localized
 * label or key; responsive from 390 px up with no horizontal scrolling.
 */
export function FinancesCategoriesScreen({
  catalogue,
  messages,
}: {
  catalogue: LocalizedCatalogue;
  messages: TranslationMap;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [query, setQuery] = useState("");
  const visible = useMemo(() => filterFinancesCatalogue(catalogue, query), [catalogue, query]);

  const leafCount = visible.reduce((total, entry) => total + entry.leaves.length, 0);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="finances-category-search" className="text-[11px] font-semibold text-muted-foreground">
            {tr("Search categories")}
          </label>
          <input
            id="finances-category-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr("Name or key")}
            autoComplete="off"
            className="min-h-11 w-full min-w-0 rounded-control border border-border bg-surface px-3 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
        </div>
        {query !== "" ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {tr("Clear search")}
          </button>
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="text-xs text-muted-foreground" data-testid="finances-categories-count">
        {tr("{groups} groups · {leaves} leaves", { groups: visible.length, leaves: leafCount })}
      </p>

      {visible.length === 0 ? (
        <p
          role="status"
          className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground"
        >
          {tr("No categories match your search.")}
        </p>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
          {visible.map(({ group, leaves }) => (
            <article
              key={group.key}
              aria-labelledby={`finances-group-${group.key}`}
              data-testid={`finances-group-${group.key}`}
              className="flex min-w-0 flex-col gap-3 overflow-hidden rounded-card border border-border bg-surface p-3"
            >
              <header className="flex min-w-0 items-start gap-3">
                <CategoryIcon
                  icon={group.icon}
                  colorSlot={group.color_slot}
                  size={40}
                  iconSize={22}
                  testId={`finances-group-icon-${group.key}`}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <h2 id={`finances-group-${group.key}`} className="min-w-0 break-words text-sm font-bold">
                    {group.label}
                  </h2>
                  <span className="break-all font-mono text-[11px] text-muted-foreground">
                    {group.key}
                  </span>
                </div>
              </header>
              <ul role="list" className="flex min-w-0 flex-col divide-y divide-border">
                {leaves.map((leaf) => (
                  <li
                    key={leaf.key}
                    data-testid={`finances-leaf-${leaf.key}`}
                    className="flex min-w-0 flex-wrap items-center gap-2 py-2 sm:flex-nowrap"
                  >
                    <CategoryIcon
                      icon={leaf.icon}
                      colorSlot={group.color_slot}
                      size={28}
                      iconSize={16}
                      testId={`finances-leaf-icon-${leaf.key}`}
                    />
                    <span className="min-w-0 flex-1 break-words text-xs font-semibold">
                      {leaf.label}
                    </span>
                    <span className="min-w-0 break-all font-mono text-[10px] text-muted-foreground">
                      {leaf.key}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
