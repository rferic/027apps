"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import type {
  DocumentCategoryColor,
  DocumentCategoryIcon,
} from "../../src/catalogue.generated";

export interface CategorySelectOption {
  value: string;
  label: string;
  color?: DocumentCategoryColor;
  icon?: DocumentCategoryIcon;
}

export interface CategorySelectGroupOption extends CategorySelectOption {
  groupKey?: string;
}

const CATEGORY_GLYPHS: Record<DocumentCategoryIcon, readonly string[]> = {
  user: [
    "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2",
    "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  ],
  "id-card": [
    "M3 5h18v14H3z",
    "M15 9h3",
    "M15 13h3",
    "M7 15a2 2 0 0 1 4 0",
    "M9 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  ],
  passport: [
    "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z",
    "M12 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
    "M8 15h8",
    "M5 20h14",
  ],
  car: [
    "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2",
    "M9 17h6",
    "M7 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    "M17 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  ],
  "heart-pulse": [
    "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z",
    "M3.2 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.3",
  ],
  syringe: [
    "m18 2 4 4",
    "m17 7 3-3",
    "M19 9 8.7 19.3a2.4 2.4 0 0 1-3.4 0l-.6-.6a2.4 2.4 0 0 1 0-3.4L15 5",
    "m9 11 4 4",
    "m5 19-3 3",
    "m14 4 6 6",
  ],
  "clipboard-check": [
    "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2",
    "M9 2h6v4H9z",
    "m9 14 2 2 4-4",
  ],
  shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "m9 12 2 2 4-4"],
  "file-badge": [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "m9 15 2 2 4-4",
  ],
  "file-pen": [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "m10 17 5-5 2 2-5 5h-2v-2z",
  ],
  umbrella: ["M22 12a10 10 0 0 0-20 0z", "M12 12v7a2 2 0 0 0 4 0"],
  home: ["M3 10.5 12 3l9 7.5", "M5 9.5V21h14V9.5", "M9 21v-6h6v6"],
  key: [
    "M11 12a5.5 5.5 0 1 0-7.8 7.8A5.5 5.5 0 0 0 11 12z",
    "m11 12 9-9",
    "m17 6 3 3",
    "m14 9 3 3",
  ],
  scroll: [
    "M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
    "M8 7h8",
    "M8 11h8",
    "M8 15h5",
  ],
  zap: ["M13 2 3 14h8l-1 8 10-12h-8z"],
  plane: ["M22 2 11 13", "M22 2l-7 20-4-9-9-4z"],
  stamp: [
    "M5 22h14",
    "M19.3 13.7A2.5 2.5 0 0 0 17 13H7a3 3 0 0 0-3 3v2h16v-2a3 3 0 0 0-.7-2.3z",
    "M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13",
  ],
  stethoscope: [
    "M6 3v6a4 4 0 0 0 8 0V3",
    "M10 17v1a4 4 0 0 0 8 0v-4",
    "M20 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  ],
  file: [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "M8 13h8",
    "M8 17h6",
  ],
  folder: ["M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
};

function Glyph({ icon }: { icon?: DocumentCategoryIcon }) {
  const paths = CATEGORY_GLYPHS[icon && CATEGORY_GLYPHS[icon] ? icon : "file"];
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

function Chip({
  label,
  color,
  icon,
  group = false,
}: {
  label: ReactNode;
  color?: DocumentCategoryColor;
  icon?: DocumentCategoryIcon;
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
