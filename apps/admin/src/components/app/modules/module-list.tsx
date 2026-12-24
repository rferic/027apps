"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import { ActionSheet } from "@/components/app/home/actions-fab";
import { ActionDock, ActionDockActions } from "@/components/ui/action-dock";
import { filterModuleRows, type ModuleWithStatus } from "@/lib/app/module-status";

export interface ModuleListAction {
  key: string;
  href: string;
  label: string;
}

export interface ModuleListLabels {
  searchLabel: string;
  searchPlaceholder: string;
  clearSearch: string;
  withNews: string;
  /** Template with `{count}` (shown) and `{total}` (active modules). */
  resultCount: string;
  noResultsTitle: string;
  noResultsBody: string;
  clearFilters: string;
  add: string;
  close: string;
  emptyTitle: string;
  emptyBody: string;
  emptyNote: string;
}

/** Compact density, search and the news filter start at eight active modules. */
export const MODULE_COMPACT_THRESHOLD = 8;

function fill(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{([^{}]+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
    >
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      className="app-modlist-dock-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      aria-hidden="true"
      className="app-modlist-clear-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg
      className="app-modlist-chevron"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

/**
 * Módulos as the approved live list: one column with the panel's order, the
 * module's own icon and colour, its live status and an «Add» dock over the tab
 * bar. From eight active modules the rows compact, search sticks to the top
 * and the «With news» chip filters by counter or urgent hint. Filtering never
 * reorders the list and never hides actions from the Add sheet.
 */
// eslint-disable-next-line complexity -- one presentational switch over empty/list/tools.
export function ModuleList({
  rows,
  actions,
  labels,
}: {
  rows: readonly ModuleWithStatus[];
  actions: readonly ModuleListAction[];
  labels: ModuleListLabels;
}) {
  const [query, setQuery] = useState("");
  const [onlyNews, setOnlyNews] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const compact = rows.length >= MODULE_COMPACT_THRESHOLD;
  const newsCount = rows.filter((row) => row.status.news).length;
  const filtered = useMemo(() => filterModuleRows(rows, query, onlyNews), [rows, query, onlyNews]);
  const filtering = query.trim() !== "" || onlyNews;

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheetOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  // A plain empty catalogue keeps the approved empty state: icon, explanation,
  // and the honest note that the app has no store. No search or dock.
  if (rows.length === 0) {
    return (
      <div className="app-modlist-empty">
        <span className="app-modlist-empty-art" aria-hidden="true">
          <GridIcon />
        </span>
        <p className="app-modlist-empty-title">{labels.emptyTitle}</p>
        <p className="app-modlist-empty-text">{labels.emptyBody}</p>
        <p className="app-modlist-empty-note">{labels.emptyNote}</p>
      </div>
    );
  }

  const resultText = filtering
    ? fill(labels.resultCount, { count: filtered.length, total: rows.length })
    : "";

  const clearSearch = () => {
    setQuery("");
    searchRef.current?.focus();
  };

  return (
    <>
      {compact ? (
        <div className="app-modlist-tools">
          <div className="app-modlist-search" role="search">
            <SearchIcon className="app-modlist-search-icon" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={labels.searchPlaceholder}
              aria-label={labels.searchLabel}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
            />
            {query ? (
              <button
                type="button"
                className="app-modlist-search-clear"
                aria-label={labels.clearSearch}
                onClick={clearSearch}
              >
                <CloseIcon />
              </button>
            ) : null}
          </div>
          <div className="app-modlist-tools-row">
            {newsCount > 0 ? (
              <button
                type="button"
                className="app-modlist-chip"
                aria-pressed={onlyNews}
                onClick={() => setOnlyNews((value) => !value)}
              >
                <span>{labels.withNews}</span>
                <span className="app-modlist-chip-count" aria-hidden="true">
                  ({newsCount})
                </span>
              </button>
            ) : null}
            <span className="app-modlist-result" role="status" aria-live="polite">
              {resultText}
            </span>
          </div>
        </div>
      ) : null}

      <ul
        role="list"
        className={compact ? "app-modlist app-modlist--compact" : "app-modlist"}
        hidden={filtered.length === 0}
      >
        {filtered.map(({ module: appModule, status }) => (
          <li key={appModule.key}>
            <Link href={`/app/${appModule.key}`} className="app-modlist-row">
              <span
                className="app-modlist-tile"
                aria-hidden="true"
                style={moduleToneStyle(appModule.color)}
              >
                {appModule.iconSvg ? (
                  <ModuleGlyph svg={appModule.iconSvg} size={compact ? 21 : 24} />
                ) : (
                  moduleFallback(appModule)
                )}
              </span>
              <span className="app-modlist-body">
                <span className="app-modlist-name">{appModule.name}</span>
                {status.text ? (
                  <span
                    className={
                      status.urgent
                        ? "app-modlist-status app-modlist-status--urgent"
                        : "app-modlist-status"
                    }
                  >
                    {status.text}
                  </span>
                ) : null}
              </span>
              {status.badge ? (
                <span className="app-modlist-badge" aria-hidden="true">
                  {status.badge}
                </span>
              ) : null}
              <ChevronIcon />
            </Link>
          </li>
        ))}
      </ul>

      {compact ? (
        <div className="app-modlist-empty app-modlist-no-results" hidden={filtered.length !== 0}>
          <p className="app-modlist-empty-title">{labels.noResultsTitle}</p>
          <p className="app-modlist-empty-text">{labels.noResultsBody}</p>
          <button
            type="button"
            className="app-btn app-btn--primary app-modlist-clear-filters"
            onClick={() => {
              setQuery("");
              setOnlyNews(false);
              searchRef.current?.focus();
            }}
          >
            {labels.clearFilters}
          </button>
        </div>
      ) : null}

      {actions.length > 0 ? (
        <>
          <ActionDock className="app-modlist-dock">
            <ActionDockActions>
              <button
                type="button"
                className="app-btn app-btn--primary app-modlist-dock-btn"
                aria-haspopup="dialog"
                aria-expanded={sheetOpen}
                onClick={() => setSheetOpen(true)}
              >
                <PlusIcon />
                <span>{labels.add}</span>
              </button>
            </ActionDockActions>
          </ActionDock>
          {sheetOpen ? (
            <ActionSheet
              actions={actions}
              labels={{ add: labels.add, close: labels.close }}
              onClose={() => setSheetOpen(false)}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}
