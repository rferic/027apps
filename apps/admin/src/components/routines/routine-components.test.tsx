// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RoutineParticipantPicker,
  filterRoutineCandidates,
  type RoutineParticipantLabels,
} from "@027apps/routines/admin/components/participant-picker";
import { RoutineForm } from "@027apps/routines/admin/components/routine-form";
import { routineFormLabels } from "@027apps/routines/admin/shared";
import { localizedCatalogue } from "@027apps/routines/catalogue.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tr = (text: string, params?: Record<string, string | number>) => {
  const value = text.replace(/\{([^{}]+)\}/g, (match, name: string) =>
    params?.[name] === undefined ? match : String(params[name]),
  );
  return value;
};

const CANDIDATES = [
  { id: "u-1", displayName: "Ana" },
  { id: "u-2", displayName: "José Pérez" },
  { id: "u-3", displayName: "Luis" },
];

const PICKER_LABELS: RoutineParticipantLabels = {
  participants: "Participants",
  peopleWithAccess: "People with access",
  noPeopleWithAccess: "No people with access.",
  searchPeople: "Search people…",
  noResults: "No people match your search.",
  allSelected: "All people with access are selected.",
  selectedCount: "Selected: {count}",
  removePerson: "Remove {name}",
  creator: "Creator",
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("filterRoutineCandidates", () => {
  it("matches accents and case, hides selected people and stays closed for an empty query", () => {
    expect(filterRoutineCandidates(CANDIDATES, "", new Set())).toEqual([]);
    expect(filterRoutineCandidates(CANDIDATES, "jose", new Set())).toEqual([
      { id: "u-2", displayName: "José Pérez" },
    ]);
    expect(filterRoutineCandidates(CANDIDATES, "Lu", new Set(["u-3"]))).toEqual([]);
  });
});

describe("RoutineParticipantPicker", () => {
  it("locks the creator chip and lets another participant be removed", () => {
    const html = renderToStaticMarkup(
      <RoutineParticipantPicker
        candidates={CANDIDATES}
        initialParticipants={[
          { userId: "u-1", displayName: "Ana", isCreator: true },
          { userId: "u-2", displayName: "José Pérez", isCreator: false },
        ]}
        labels={PICKER_LABELS}
      />,
    );
    expect(html).toContain('name="participants_form" value="1"');
    expect(html).toContain('name="participant_user" value="u-1"');
    expect(html).toContain('name="participant_user" value="u-2"');
    expect(html).toContain("Creator");
    expect(html).not.toContain('aria-label="Remove Ana"');
    expect(html).toContain('aria-label="Remove José Pérez"');
    expect(html).toContain("Selected: 2");
  });

  it("adds a searched candidate as a chip and clears the query", () => {
    act(() =>
      root.render(
        <form>
          <RoutineParticipantPicker
            candidates={CANDIDATES}
            initialParticipants={[{ userId: "u-1", displayName: "Ana", isCreator: true }]}
            labels={PICKER_LABELS}
          />
        </form>,
      ),
    );
    const input = container.querySelector<HTMLInputElement>('[role="combobox"]')!;
    setInputValue(input, "jose");
    const option = container.querySelector<HTMLElement>('[role="option"]')!;
    expect(option.textContent).toContain("José Pérez");
    act(() => {
      option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      option.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const values = [...container.querySelectorAll<HTMLInputElement>('input[name="participant_user"]')].map(
      (entry) => entry.value,
    );
    expect(values).toEqual(["u-1", "u-2"]);
    expect(input.value).toBe("");
    expect(container.textContent).toContain("Selected: 2");
  });
});

describe("RoutineForm interaction", () => {
  const labels = routineFormLabels(tr, "en", 12);

  function renderForm() {
    act(() =>
      root.render(
        <RoutineForm
          action={vi.fn()}
          mode="create"
          categories={localizedCatalogue("en").categories}
          maxTimes={12}
          defaultStartDate="2026-12-28"
          defaultAlarmMode="full_screen"
          candidates={CANDIDATES}
          canManageParticipants
          labels={labels}
          cancelHref="/app/routines"
        />,
      ),
    );
  }

  it("adds and removes times (keeping at least one) and toggles a weekday", () => {
    renderForm();
    const timeInputs = () => container.querySelectorAll<HTMLInputElement>('input[name="times"]');
    expect(timeInputs()).toHaveLength(1);
    const add = [...container.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Add time",
    )!;
    act(() => {
      add.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(timeInputs()).toHaveLength(2);

    const removeButtons = [...container.querySelectorAll("button")].filter(
      (button) => button.textContent?.trim() === "Remove time",
    );
    act(() => {
      removeButtons[0]!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(timeInputs()).toHaveLength(1);
    const lastRemove = [...container.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "Remove time",
    )!;
    expect(lastRemove.disabled).toBe(true);

    const monday = container.querySelector<HTMLInputElement>('input[name="weekdays"][value="1"]')!;
    expect(monday.checked).toBe(true);
    act(() => {
      monday.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(monday.checked).toBe(false);
  });
});
