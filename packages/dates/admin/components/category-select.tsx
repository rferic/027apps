"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { iconPath, isIconName, type IconName } from "@027apps/core/icons";
import type { EventCategoryColor } from "../../src/catalogue.generated";

export interface CategorySelectOption {
  value: string;
  label: string;
  color?: EventCategoryColor;
  icon?: IconName;
}

export interface CategorySelectGroupOption extends CategorySelectOption {
  groupKey?: string;
}

function Glyph({ icon }: { icon?: IconName }) {
  const resolved: IconName = isIconName(icon) ? icon : "tag";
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
  color?: EventCategoryColor;
  icon?: IconName;
  group?: boolean;
}) {
  const tone = color ?? "slate";
  const glyph = icon ?? (group ? "folder" : "tag");
  return (
    <span
      className={`dates-chip dates-tone-${tone}${group ? " dates-chip--group" : ""}`}
      data-category-chip={group ? undefined : "true"}
      data-group-chip={group ? "true" : undefined}
      data-category-color={tone}
      data-category-icon={glyph}
    >
      <span className="dates-chip-icon">
        <Glyph icon={glyph} />
      </span>
      <span className="dates-chip-label">{label}</span>
      {!group ? (
        <span className="dates-choice-check" aria-hidden="true">
          ✓
        </span>
      ) : null}
    </span>
  );
}

/**
 * Searchable, progressive category selector: a summary shows the current
 * choice and the full catalogue opens on demand with a search box, grouped
 * options and 44 px targets. Native radios still submit `name` without
 * JavaScript; the search and closing are progressive enhancements.
 */
export function CategorySelect({
  name,
  legend,
  groups,
  categories,
  defaultValue = "",
  value,
  onChange,
  required = true,
  searchLabel,
  noResultsLabel,
}: {
  name: string;
  legend: ReactNode;
  groups: readonly CategorySelectOption[];
  categories: readonly CategorySelectGroupOption[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  searchLabel?: string;
  noResultsLabel?: string;
}) {
  const controlled = value !== undefined;
  const details = useRef<HTMLDetailsElement>(null);
  const [selected, setSelected] = useState(defaultValue);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const currentValue = controlled ? value : selected;
  const selectedOption =
    categories.find((category) => category.value === currentValue) ?? null;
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
      className="app-dates-choices admin-category-select min-w-0 border-0 p-0"
      data-category-select="true"
    >
      <legend className="mb-1 text-xs font-semibold">{legend}</legend>
      <details ref={details} className="admin-category-select__details">
        <summary className="admin-category-select__summary" data-category-select-summary="true">
          <span className="text-[11px] font-semibold text-muted-foreground">
            {selectedOption ? "" : "—"}
          </span>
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
                    {visible.map((category) => {
                      const checked = currentValue === category.value;
                      return (
                        <label key={category.value} className="dates-choice">
                          <input
                            type="radio"
                            name={name}
                            value={category.value}
                            required={required}
                            {...(controlled
                              ? {
                                  checked,
                                  onChange: () => onChange?.(category.value),
                                }
                              : {
                                  defaultChecked: checked,
                                  onChange: () => {
                                    setSelected(category.value);
                                    onChange?.(category.value);
                                    if (details.current) details.current.open = false;
                                    setQuery("");
                                  },
                                })}
                            onClick={() => {
                              if (controlled) {
                                if (details.current) details.current.open = false;
                                setQuery("");
                              }
                            }}
                            className="dates-choice-input"
                          />
                          <span
                            className={`dates-chip dates-tone-${category.color ?? "slate"}`}
                            data-category-chip="true"
                            data-category-color={category.color ?? "slate"}
                            data-category-icon={category.icon ?? "tag"}
                          >
                            <span className="dates-chip-icon">
                              <Glyph icon={category.icon} />
                            </span>
                            <span className="dates-chip-label">{category.label}</span>
                            <span className="dates-choice-check" aria-hidden="true">
                              ✓
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {normalized &&
            !categories.some(matches) ? (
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
