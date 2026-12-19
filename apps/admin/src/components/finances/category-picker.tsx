"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import { Dialog } from "@/components/ui/dialog";
import { CategoryIcon } from "@/components/finances/category-icon";
import { FinancesAttributeIcon } from "@/components/finances/attribute-icon";
import { filterFinancesCatalogue, financesCategoryLookup } from "@/lib/finances-category";

export interface FinancesCategoryPickerLabels {
  category: string;
  noCategory: string;
  searchPlaceholder: string;
  searchEmpty: string;
  clearSearch: string;
}

export interface FinancesCategoryPickerProps {
  /** Id of the trigger control, preserving the former select's id. */
  id: string;
  value: string | null;
  catalogue: LocalizedCatalogue;
  labels: FinancesCategoryPickerLabels;
  onChange: (value: string | null) => void;
  variant?: "panel" | "pwa";
  testIdPrefix?: string;
}

function sanitizeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-");
}

/**
 * Accessible searchable category picker shared by the panel and the PWA.
 * The trigger is a combobox button showing the current category icon, group
 * colour and label (or a visible warning when uncategorised). It opens a modal
 * dialog with a search box and a grouped listbox; typing filters labels and
 * group labels case- and diacritic-insensitively, arrows move the active
 * option, Enter selects and Escape closes without changing the value.
 */
// eslint-disable-next-line complexity
export function FinancesCategoryPicker({
  id,
  value,
  catalogue,
  labels,
  onChange,
  variant = "panel",
  testIdPrefix,
}: FinancesCategoryPickerProps) {
  const prefix = testIdPrefix ?? id;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const listboxId = `${sanitizeId(id)}-listbox-${uid.replace(/[^a-zA-Z0-9_-]+/g, "")}`;
  const titleId = `${sanitizeId(id)}-picker-title-${uid.replace(/[^a-zA-Z0-9_-]+/g, "")}`;

  const selected = financesCategoryLookup(value, catalogue);
  const visibleGroups = useMemo(
    () => filterFinancesCatalogue(catalogue, query),
    [catalogue, query],
  );
  const options = useMemo(() => {
    const entries: Array<{ key: string | null; label: string; optionId: string }> = [
      {
        key: null,
        label: labels.noCategory,
        optionId: `${sanitizeId(id)}-option-none`,
      },
    ];
    for (const { leaves } of visibleGroups) {
      for (const leaf of leaves) {
        entries.push({
          key: leaf.key,
          label: leaf.label,
          optionId: `${sanitizeId(id)}-option-${sanitizeId(leaf.key)}`,
        });
      }
    }
    return entries;
  }, [id, labels.noCategory, visibleGroups]);

  const optionCount = options.length;

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = triggerRef.current;
    if (!dialog.open) dialog.showModal();
    searchRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      trigger?.focus();
    };
  }, [open]);

  function resetPicker() {
    setQuery("");
    setActiveIndex(1);
  }

  function closePicker() {
    setOpen(false);
    resetPicker();
  }

  function selectOption(key: string | null) {
    onChange(key);
    setOpen(false);
    resetPicker();
  }

  function openPicker() {
    const selectedIndex = value === null
      ? 0
      : options.findIndex((entry) => entry.key === value);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : optionCount > 1 ? 1 : 0);
    setOpen(true);
  }

  function onSearchChange(next: string) {
    const groups = filterFinancesCatalogue(catalogue, next);
    const matchingLeaves = groups.reduce((total, entry) => total + entry.leaves.length, 0);
    setQuery(next);
    // Selecting with Enter after typing should pick the first matching leaf,
    // not the always-visible "No category" option.
    setActiveIndex(next.trim() === "" ? 0 : matchingLeaves > 0 ? 1 : 0);
  }

  const activeOption = options[Math.min(activeIndex, Math.max(0, options.length - 1))] ?? options[0];

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => (optionCount === 0 ? 0 : (current + 1) % optionCount));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) =>
        optionCount === 0 ? 0 : (current - 1 + optionCount) % optionCount,
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(0, optionCount - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (activeOption) selectOption(activeOption.key);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
    }
  }

  const triggerClass =
    variant === "pwa"
      ? "app-input app-fin-category-trigger"
      : "min-h-11 w-full min-w-0 flex items-center gap-2 rounded-control border border-border bg-background px-3 text-left text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  return (
    <div className={variant === "pwa" ? "app-fin-category-picker" : "relative flex min-w-0 flex-col gap-1"}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={labels.category}
        data-testid={`${prefix}-trigger`}
        data-category-key={value ?? ""}
        data-color-slot={selected?.group.color_slot ?? ""}
        data-uncategorised={selected ? undefined : "true"}
        className={triggerClass}
        onClick={() => (open ? closePicker() : openPicker())}
      >
        {selected ? (
          <CategoryIcon
            icon={selected.leaf.icon}
            colorSlot={selected.group.color_slot}
            size={24}
            iconSize={14}
            testId={`${prefix}-preview`}
          />
        ) : (
          <span
            className={
              variant === "pwa"
                ? "app-fin-category-warning-icon"
                : "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-warning bg-warning/10 text-warning"
            }
            data-testid={`${prefix}-uncategorised-icon`}
          >
            <FinancesAttributeIcon kind="warning" size={14} />
          </span>
        )}
        <span
          className={
            selected
              ? "min-w-0 flex-1 break-words font-semibold"
              : "min-w-0 flex-1 break-words font-semibold text-warning"
          }
        >
          {selected ? selected.leaf.label : labels.noCategory}
        </span>
        <span aria-hidden="true" className="shrink-0 text-xs text-muted-foreground">
          ▾
        </span>
      </button>

      {open ? (
        <Dialog
          ref={dialogRef}
          labelledBy={titleId}
          className={variant === "pwa" ? "app-fin-category-dialog" : undefined}
          onCancel={(event) => {
            event.preventDefault();
            closePicker();
          }}
          onBackdropClick={closePicker}
        >
          <div
            data-testid={`${prefix}-dialog`}
            className="flex min-w-0 flex-col gap-3"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                closePicker();
              }
            }}
          >
            <h2 id={titleId} className="text-sm font-bold">
              {labels.category}
            </h2>
            <div className="flex min-w-0 items-center gap-2">
              <input
                ref={searchRef}
                type="search"
                role="combobox"
                aria-expanded="true"
                aria-controls={listboxId}
                aria-autocomplete="list"
                aria-activedescendant={activeOption?.optionId}
                aria-label={labels.searchPlaceholder}
                data-testid={`${prefix}-search`}
                className="app-input w-full min-w-0 flex-1"
                placeholder={labels.searchPlaceholder}
                autoComplete="off"
                value={query}
                onChange={(event) => onSearchChange(event.target.value)}
                onKeyDown={onSearchKeyDown}
              />
              {query !== "" ? (
                <button
                  type="button"
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control border border-border px-3 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  aria-label={labels.clearSearch}
                  data-testid={`${prefix}-search-clear`}
                  onClick={() => {
                    onSearchChange("");
                    searchRef.current?.focus();
                  }}
                >
                  ×
                </button>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <div
                id={listboxId}
                role="listbox"
                aria-label={labels.category}
                className="app-fin-category-list flex max-h-72 min-w-0 flex-col gap-1 overflow-y-auto overscroll-contain"
              >
                <button
                  type="button"
                  role="option"
                  id={options[0]!.optionId}
                  aria-selected={value === null}
                  data-testid={`${prefix}-option-none`}
                  className={`flex min-h-11 w-full min-w-0 items-center gap-2 rounded-control border px-2 py-1.5 text-left text-sm ${
                    activeIndex === 0 ? "border-accent bg-muted" : "border-transparent"
                  }`}
                  onMouseEnter={() => setActiveIndex(0)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectOption(null)}
                >
                  <FinancesAttributeIcon kind="warning" size={16} className="text-warning" />
                  <span className="min-w-0 flex-1 break-words font-semibold text-warning">
                    {labels.noCategory}
                  </span>
                  {value === null ? <span aria-hidden="true">✓</span> : null}
                </button>
                {visibleGroups.map(({ group, leaves }) => (
                  <div key={group.key} role="group" aria-label={group.label} className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex min-w-0 items-center gap-1.5 px-1 py-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      <CategoryIcon
                        icon={group.icon}
                        colorSlot={group.color_slot}
                        size={18}
                        iconSize={10}
                      />
                      <span className="min-w-0 break-words">{group.label}</span>
                    </div>
                    {leaves.map((leaf) => {
                      const index = options.findIndex((entry) => entry.key === leaf.key);
                      const active = index === activeIndex;
                      return (
                        <button
                          key={leaf.key}
                          type="button"
                          role="option"
                          id={options[index]?.optionId}
                          aria-selected={value === leaf.key}
                          data-testid={`${prefix}-option-${leaf.key}`}
                          className={`flex min-h-11 w-full min-w-0 items-center gap-2 rounded-control border px-2 py-1.5 text-left text-sm ${
                            active ? "border-accent bg-muted" : "border-transparent"
                          }`}
                          onMouseEnter={() => setActiveIndex(index)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectOption(leaf.key)}
                        >
                          <CategoryIcon
                            icon={leaf.icon}
                            colorSlot={group.color_slot}
                            size={24}
                            iconSize={14}
                          />
                          <span className="min-w-0 flex-1 break-words">{leaf.label}</span>
                          {value === leaf.key ? <span aria-hidden="true">✓</span> : null}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
              {visibleGroups.length === 0 ? (
                <p
                  role="status"
                  data-testid={`${prefix}-empty`}
                  className="rounded-control border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
                >
                  {labels.searchEmpty}
                </p>
              ) : null}
            </div>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
