"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import type {
  EventCategoryColor,
  EventCategoryIcon,
} from "../../src/catalogue.generated";

export interface CategorySelectOption {
  value: string;
  label: string;
  color?: EventCategoryColor;
  icon?: EventCategoryIcon;
}

export interface CategorySelectGroupOption extends CategorySelectOption {
  groupKey?: string;
}

function Glyph({ icon }: { icon?: EventCategoryIcon }) {
  const paths = CATEGORY_GLYPHS[icon && CATEGORY_GLYPHS[icon] ? icon : "tag"];
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

const CATEGORY_GLYPHS: Record<EventCategoryIcon, readonly string[]> = {
  cake: [
    "M4 21h16",
    "M5 21v-8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8",
    "M4 16c1.3 0 1.3 1 2.5 1S8 16 9.3 16s1.3 1 2.7 1 1.3-1 2.7-1 1.3 1 2.7 1 1.3-1 2.6-1",
    "M8 11V8",
    "M12 11V8",
    "M16 11V8",
  ],
  heart: [
    "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z",
  ],
  smile: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
    "M8 14s1.5 2 4 2 4-2 4-2",
    "M9 9h.01",
    "M15 9h.01",
  ],
  gem: ["M6 3h12l4 6-10 12L2 9z", "M2 9h20", "M10 3 8 9l4 12 4-12-2-6"],
  "graduation-cap": [
    "M22 10 12 5 2 10l10 5 10-5z",
    "M22 10v6",
    "M6 12v5c3 3 9 3 12 0v-5",
  ],
  palette: [
    "M12 22a10 10 0 1 1 10-10c0 3-2 4-4 4h-2a2 2 0 0 0-2 2c0 1 .5 1.5 .5 2.5S13 22 12 22z",
    "M7.5 10.5h.01",
    "M12 7.5h.01",
    "M16.5 10.5h.01",
  ],
  stethoscope: [
    "M6 3v6a4 4 0 0 0 8 0V3",
    "M10 17v1a4 4 0 0 0 8 0v-4",
    "M20 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  ],
  syringe: [
    "m18 2 4 4",
    "m17 7 3-3",
    "M19 9 8.7 19.3a2.4 2.4 0 0 1-3.4 0l-.6-.6a2.4 2.4 0 0 1 0-3.4L15 5",
    "m9 11 4 4",
    "m5 19-3 3",
    "m14 4 6 6",
  ],
  sparkles: ["M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z", "M19 3v4", "M17 5h4", "M5 19l2-2"],
  plane: ["M22 2 11 13", "M22 2l-7 20-4-9-9-4z"],
  dumbbell: [
    "M6.5 6.5l11 11",
    "M21 21l-1-1",
    "M3 3l1 1",
    "M18 22l4-4",
    "M2 6l4-4",
    "M3 10l7-7",
    "M14 21l7-7",
  ],
  "file-text": [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "M8 13h8",
    "M8 17h8",
    "M8 9h2",
  ],
  receipt: [
    "M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z",
    "M8 7h8",
    "M8 11h8",
    "M8 15h5",
  ],
  car: [
    "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2",
    "M9 17h6",
    "M7 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    "M17 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  ],
  home: ["M3 10.5 12 3l9 7.5", "M5 9.5V21h14V9.5", "M9 21v-6h6v6"],
  bell: [
    "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9",
    "M10.3 21a1.94 1.94 0 0 0 3.4 0",
  ],
  briefcase: [
    "M3 7h18v13H3z",
    "M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
    "M3 12h18",
  ],
  tag: ["M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z", "M7.5 7.5h.01"],
  users: [
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
    "M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
    "M22 21v-2a4 4 0 0 0-3-3.87",
    "M16 3.13a4 4 0 0 1 0 7.75",
  ],
  "heart-pulse": [
    "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z",
    "M3.2 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.3",
  ],
  folder: ["M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
  link: [
    "M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1",
    "M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1",
  ],
};

function Chip({
  label,
  color,
  icon,
  group = false,
}: {
  label: ReactNode;
  color?: EventCategoryColor;
  icon?: EventCategoryIcon;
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
