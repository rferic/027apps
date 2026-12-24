// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModuleWithStatus } from "@/lib/app/module-status";
import {
  MODULE_COMPACT_THRESHOLD,
  ModuleList,
  type ModuleListAction,
  type ModuleListLabels,
} from "./module-list";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    onClick?: (event: { preventDefault: () => void }) => void;
    [key: string]: unknown;
  }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

const LABELS: ModuleListLabels = {
  searchLabel: "Search modules",
  searchPlaceholder: "Search by name or status",
  clearSearch: "Clear search",
  withNews: "With news",
  resultCount: "{count} of {total} modules",
  noResultsTitle: "No results",
  noResultsBody: "No module matches the search or filter.",
  clearFilters: "Clear filters",
  add: "Add",
  close: "Close",
  emptyTitle: "No modules yet",
  emptyBody: "Ask an administrator to activate one for you. When they do, it appears here.",
  emptyNote: "The app has no store: modules are activated by whoever runs the instance.",
};

const ACTIONS: ModuleListAction[] = [
  { key: "add_expense", href: "/app/owe-no?new=expense", label: "Add expense" },
  { key: "new_task", href: "/app/todo/new", label: "New task" },
];

function row(
  key: string,
  name: string,
  text: string | null,
  options: { badge?: string; urgent?: boolean; news?: boolean } = {},
): ModuleWithStatus {
  const badge = options.badge ?? null;
  const urgent = options.urgent ?? false;
  return {
    module: {
      key,
      name,
      version: "1.0.0",
      state: "active",
      actions: [],
      color: "emerald",
      iconSvg: null,
    },
    status: {
      text,
      badge,
      urgent,
      news: options.news ?? (badge !== null || urgent),
    },
  };
}

const FIVE: ModuleWithStatus[] = [
  row("owe-no", "OweNo", "3 groups"),
  row("todo", "NotNow", "4 tareas abiertas", { badge: "4" }),
  row("finances", "Finances", "Spent this month"),
  row("dates", "Dates", "Next: Dentist"),
  row("papers", "Papers", "Próxima renovación: Passport · 12 días", { urgent: true }),
];

const EIGHT: ModuleWithStatus[] = [
  ...FIVE,
  row("events", "Events", "2 events this week"),
  row("documents", "Documents", "3 shared documents"),
  row("notes", "Notes", "2 notes waiting", { badge: "2" }),
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(rows: ModuleWithStatus[], actions: ModuleListAction[] = ACTIONS) {
  act(() => {
    root.render(<ModuleList rows={rows} actions={actions} labels={LABELS} />);
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function visibleRowNames(): string[] {
  return [...container.querySelectorAll<HTMLAnchorElement>(".app-modlist-row")]
    .filter((link) => !link.closest("li")?.hidden)
    .map((link) => link.querySelector(".app-modlist-name")?.textContent ?? "");
}

describe("ModuleList", () => {
  it("keeps the normal five-module list free of search and reveals no search tools", () => {
    render(FIVE);

    expect(container.querySelector(".app-modlist--compact")).toBeNull();
    expect(container.querySelector(".app-modlist-tools")).toBeNull();
    expect(container.querySelectorAll(".app-modlist-row")).toHaveLength(5);
    expect(container.querySelector(".app-modlist-badge")?.textContent).toBe("4");
    expect(container.querySelector(".app-modlist-status--urgent")?.textContent).toContain(
      "Passport",
    );
    expect(container.querySelector(".app-modlist-row")?.getAttribute("href")).toBe("/app/owe-no");
    expect(container.querySelector(".app-modlist-tile")?.textContent).toBe("€");
  });

  it("starts compact search and chip at the approved threshold of eight modules", () => {
    expect(MODULE_COMPACT_THRESHOLD).toBe(8);
    render(EIGHT);

    expect(container.querySelector(".app-modlist--compact")).not.toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[type="search"]')?.placeholder).toBe(
      "Search by name or status",
    );
    const chip = container.querySelector<HTMLButtonElement>(".app-modlist-chip");
    expect(chip?.textContent).toContain("With news");
    expect(chip?.textContent).toContain("(3)");
    expect(chip?.getAttribute("aria-pressed")).toBe("false");
  });

  it("filters by name or status while keeping panel order and announces the count", () => {
    render(EIGHT);
    const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;

    setInputValue(input, "pape");
    expect(visibleRowNames()).toEqual(["Papers"]);
    expect(container.querySelector(".app-modlist-result")?.textContent).toBe("1 of 8 modules");
    expect(container.querySelector(".app-modlist-search-clear")?.hasAttribute("hidden")).toBe(false);

    setInputValue(input, "tareas");
    expect(visibleRowNames()).toEqual(["NotNow"]);
    expect(container.querySelector(".app-modlist-result")?.textContent).toBe("1 of 8 modules");

    // Accent-insensitive: «renovacion» finds the status «renovación».
    setInputValue(input, "renovacion");
    expect(visibleRowNames()).toEqual(["Papers"]);

    act(() => {
      container.querySelector<HTMLButtonElement>(".app-modlist-search-clear")?.click();
    });
    expect(input.value).toBe("");
    expect(visibleRowNames()).toEqual([
      "OweNo",
      "NotNow",
      "Finances",
      "Dates",
      "Papers",
      "Events",
      "Documents",
      "Notes",
    ]);
    expect(container.querySelector(".app-modlist-result")?.textContent).toBe("");
  });

  it("filters with the With news chip, combines it with search and clears every filter", () => {
    render(EIGHT);
    const chip = container.querySelector<HTMLButtonElement>(".app-modlist-chip")!;

    act(() => chip.click());
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(visibleRowNames()).toEqual(["NotNow", "Papers", "Notes"]);
    expect(container.querySelector(".app-modlist-result")?.textContent).toBe("3 of 8 modules");

    const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    setInputValue(input, "passport");
    expect(visibleRowNames()).toEqual(["Papers"]);
    expect(container.querySelector(".app-modlist-result")?.textContent).toBe("1 of 8 modules");

    setInputValue(input, "no existe");
    expect(visibleRowNames()).toEqual([]);
    expect(container.querySelector<HTMLUListElement>(".app-modlist")?.hidden).toBe(true);
    const noResults = container.querySelector<HTMLElement>(".app-modlist-no-results")!;
    expect(noResults.hidden).toBe(false);
    expect(noResults.textContent).toContain("No results");

    act(() => {
      noResults.querySelector<HTMLButtonElement>(".app-modlist-clear-filters")?.click();
    });
    expect(input.value).toBe("");
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector<HTMLUListElement>(".app-modlist")?.hidden).toBe(false);
    expect(noResults.hidden).toBe(true);
    expect(visibleRowNames()).toHaveLength(8);
  });

  it("opens the Add sheet from the fixed dock and closes it with Escape or a pick", () => {
    render(EIGHT);
    expect(container.querySelector(".action-dock")).not.toBeNull();
    const add = container.querySelector<HTMLButtonElement>(".app-modlist-dock-btn")!;
    expect(add.getAttribute("aria-haspopup")).toBe("dialog");
    expect(add.getAttribute("aria-expanded")).toBe("false");

    act(() => add.click());
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(container.querySelector(".app-modlist-dock-btn")?.getAttribute("aria-expanded")).toBe(
      "true",
    );
    const rows = [...container.querySelectorAll<HTMLAnchorElement>(".app-action-row")];
    expect(rows.map((row) => row.getAttribute("href"))).toEqual([
      "/app/owe-no?new=expense",
      "/app/todo/new",
    ]);
    expect(rows[0]?.textContent).toBe("Add expense");

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    act(() => add.click());
    act(() => container.querySelector<HTMLAnchorElement>(".app-action-row")?.click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("renders the approved empty state with no dock or search", () => {
    render([], []);

    const empty = container.querySelector(".app-modlist-empty")!;
    expect(empty.textContent).toContain("No modules yet");
    expect(empty.textContent).toContain(
      "Ask an administrator to activate one for you. When they do, it appears here.",
    );
    expect(empty.textContent).toContain(
      "The app has no store: modules are activated by whoever runs the instance.",
    );
    expect(container.querySelector(".action-dock")).toBeNull();
    expect(container.querySelector('input[type="search"]')).toBeNull();
  });

  it("keeps the Add dock out when no active module offers an action", () => {
    render(FIVE, []);

    expect(container.querySelector(".action-dock")).toBeNull();
    expect(container.querySelectorAll(".app-modlist-row")).toHaveLength(5);
  });
});
