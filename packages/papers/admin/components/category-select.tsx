"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { iconPath, isIconName, type IconName } from "@027apps/core/icons";
import type { DocumentCategoryColor } from "../../src/catalogue.generated";

export interface CategorySelectOption {
  value: string;
  label: string;
  color?: DocumentCategoryColor;
  icon?: IconName;
}

export interface CategorySelectGroupOption extends CategorySelectOption {
  groupKey?: string;
}

function Glyph({ icon }: { icon?: IconName }) {
  const resolved: IconName = isIconName(icon) ? icon : "file";
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={14}
      height={14}
      viewBox="0 0 24 24"
    >
      <path d={iconPath(resolved)} fill="currentColor" />
    </svg>
  );
}

function Chip({
  label,
  color,
  icon,
  group = false,
}: {
  label: ReactNode;
  color?: DocumentCategoryColor;
  icon?: IconName;
  group?: boolean;
}) {
  const tone = color ?? "slate";
  const glyph = icon ?? (group ? "folder" : "file");
  return (
    <span
      className={`paper-chip paper-tone-${tone}${group ? " paper-chip--group" : ""}`}
      data-category-chip={group ? undefined : "true"}
      data-group-chip={group ? "true" : undefined}
      data-category-color={tone}
      data-category-icon={glyph}
    >
      <span className="paper-chip-icon">
        <Glyph icon={glyph} />
      </span>
      <span className="paper-chip-label">{label}</span>
      {!group ? (
        <span className="paper-choice-check" aria-hidden="true">
          ✓
        </span>
      ) : null}
    </span>
  );
}

/**
 * Searchable, progressive category selector for Papers: a compact summary
 * opens the grouped catalogue on demand with a search box and 44 px targets.
 * Native radios submit `name`; search and auto-close are progressive.
 */
export function CategorySelect({
  name,
  legend,
  groups,
  categories,
  defaultValue = "",
  searchLabel,
  noResultsLabel,
}: {
  name: string;
  legend: ReactNode;
  groups: readonly CategorySelectOption[];
  categories: readonly CategorySelectGroupOption[];
  defaultValue?: string;
  required?: boolean;
  searchLabel?: string;
  noResultsLabel?: string;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const [selected, setSelected] = useState(defaultValue);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const selectedOption =
    categories.find((category) => category.value === selected) ?? null;
  const normalized = query.trim().toLocaleLowerCase();
  const matches = (category: CategorySelectGroupOption) => {
    if (!normalized) return true;
    return (
      category.label.toLocaleLowerCase().includes(normalized) ||
      category.value.toLocaleLowerCase().includes(normalized)
    );
  };

  return (
    <fieldset
      className="app-paper-choices admin-category-select min-w-0 border-0 p-0"
      data-category-select="true"
    >
      <legend className="mb-1 text-xs font-semibold">{legend}</legend>
      <details ref={details} className="admin-category-select__details">
        <summary className="admin-category-select__summary" data-category-select-summary="true">
          {selectedOption ? (
            <Chip
              label={selectedOption.label}
              color={selectedOption.color}
              icon={selectedOption.icon}
            />
          ) : (
            <span className="text-xs">{legend}</span>
          )}
          <span className="admin-category-select__chevron" aria-hidden="true">
            ▾
          </span>
        </summary>
        <div className="admin-category-select__panel">
          <label className="app-field admin-category-select__search">
            <span className="app-field-label">
              {searchLabel ?? "Search categories"}
            </span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="app-input"
              aria-controls={searchId}
              data-category-select-search="true"
            />
          </label>
          <div id={searchId} className="admin-category-select__options">
            {groups.map((group) => {
              const own = categories.filter((category) => category.groupKey === group.value);
              if (own.length === 0) return null;
              const visible = own.filter(matches);
              if (visible.length === 0) return null;
              return (
                <div
                  key={group.value}
                  className="flex min-w-0 flex-col gap-1.5"
                  data-category-group={group.value}
                >
                  <Chip group label={group.label} color={group.color} icon={group.icon} />
                  <div className="flex flex-wrap gap-1.5">
                    {visible.map((category) => (
                      <label key={category.value} className="paper-choice">
                        <input
                          type="radio"
                          name={name}
                          value={category.value}
                          required
                          defaultChecked={selected === category.value}
                          onChange={() => {
                            setSelected(category.value);
                            if (details.current) details.current.open = false;
                            setQuery("");
                          }}
                          className="paper-choice-input"
                        />
                        <span
                          className={`paper-chip paper-tone-${category.color ?? "slate"}`}
                          data-category-chip="true"
                          data-category-color={category.color ?? "slate"}
                          data-category-icon={category.icon ?? "file"}
                        >
                          <span className="paper-chip-icon">
                            <Glyph icon={category.icon} />
                          </span>
                          <span className="paper-chip-label">{category.label}</span>
                          <span className="paper-choice-check" aria-hidden="true">
                            ✓
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
            {normalized && !categories.some(matches) ? (
              <p className="text-xs text-muted-foreground">
                {noResultsLabel ?? "No matches."}
              </p>
            ) : null}
          </div>
        </div>
      </details>
    </fieldset>
  );
}
