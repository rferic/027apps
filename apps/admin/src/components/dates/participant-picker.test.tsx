// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ParticipantPicker,
  type ParticipantPickerLabels,
} from "@027apps/dates/admin/components/participant-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LABELS: ParticipantPickerLabels = {
  participants: "Participants",
  peopleWithAccess: "People with access",
  noPeopleWithAccess: "No people with access.",
  searchPeople: "Search people…",
  noResults: "No people match your search.",
  allSelected: "All people with access are selected.",
  selectedCount: "Selected: {count}",
  removePerson: "Remove {name}",
  guests: "Guests",
  guestTag: "Guest",
  guestWithoutAccount: "Guest without an account",
  guestName: "Guest name",
  addGuest: "Add guest",
  guestHint: "Guests without an account: only their name is saved.",
};

const CANDIDATES = [
  { id: "u-1", displayName: "Ana" },
  { id: "u-2", displayName: "José Pérez" },
  { id: "u-3", displayName: "Luis" },
];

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

function pressKey(input: HTMLInputElement, key: string) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

function combobox(): HTMLInputElement {
  const found = container.querySelector<HTMLInputElement>('[role="combobox"]');
  if (!found) throw new Error("combobox not found");
  return found;
}

function guestInput(): HTMLInputElement {
  const found = container.querySelector<HTMLInputElement>(
    'input[aria-label="Guest without an account"]',
  );
  if (!found) throw new Error("guest input not found");
  return found;
}

function button(text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent?.trim() === text,
  );
  if (!found) throw new Error(`button not found: ${text}`);
  return found;
}

function formData(): FormData {
  return new FormData(container.querySelector("form")!);
}

function render(
  options: {
    candidates?: typeof CANDIDATES;
    initialParticipants?: Array<{ userId: string | null; displayName: string }>;
  } = {},
) {
  act(() => root.unmount());
  root = createRoot(container);
  act(() =>
    root.render(
      <form>
        <ParticipantPicker
          candidates={options.candidates ?? CANDIDATES}
          initialParticipants={options.initialParticipants ?? []}
          labels={LABELS}
        />
      </form>,
    ),
  );
}

function click(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("ParticipantPicker", () => {
  it("hides suggestions while the search is empty and shows them once the user types", () => {
    render();
    act(() => combobox().focus());
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(container.textContent).not.toContain("Ana");
    expect(container.textContent).not.toContain("José Pérez");
    expect(container.textContent).not.toContain("Luis");

    setInputValue(combobox(), " ");
    expect(container.querySelector('[role="listbox"]')).toBeNull();

    setInputValue(combobox(), "a");
    const options = [...container.querySelectorAll('[role="option"]')];
    expect(options.map((option) => option.textContent)).toEqual(["Ana"]);

    setInputValue(combobox(), "l");
    expect(
      [...container.querySelectorAll('[role="option"]')].map((option) => option.textContent),
    ).toEqual(["Luis"]);
  });

  it("filters accent-insensitively, selects several people and removes chips", () => {
    render();
    act(() => combobox().focus());
    setInputValue(combobox(), "jose");
    const options = [...container.querySelectorAll('[role="option"]')];
    expect(options.map((option) => option.textContent)).toEqual(["José Pérez"]);
    expect(container.textContent).not.toContain("Ana");

    click(options[0]!);
    expect(combobox().value).toBe("");
    expect(container.textContent).toContain("José Pérez");
    expect(container.textContent).toContain("Selected: 1");
    expect(formData().getAll("participant_user")).toEqual(["u-2"]);
    // Clearing the query hides the suggestions until the user types again.
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(0);

    setInputValue(combobox(), "ana");
    click(container.querySelector('[role="option"]')!);
    expect(formData().getAll("participant_user")).toEqual(["u-2", "u-1"]);
    expect(container.textContent).toContain("Selected: 2");

    const removeJosé = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove José Pérez"]',
    );
    expect(removeJosé).not.toBeNull();
    act(() => removeJosé!.click());
    expect(formData().getAll("participant_user")).toEqual(["u-1"]);
    expect(container.querySelector('button[aria-label="Remove José Pérez"]')).toBeNull();
    expect(container.textContent).toContain("Selected: 1");
  });

  it("supports keyboard navigation and Enter to select the top suggestion", () => {
    render();
    act(() => combobox().focus());
    setInputValue(combobox(), "l");
    pressKey(combobox(), "ArrowDown");
    pressKey(combobox(), "Enter");
    expect(formData().getAll("participant_user")).toEqual(["u-3"]);
    expect(container.textContent).toContain("Selected: 1");
  });

  it("shows no-match, all-selected and no-people states", () => {
    render();
    act(() => combobox().focus());
    setInputValue(combobox(), "zzz");
    expect(container.textContent).toContain("No people match your search.");
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(0);

    render({
      candidates: [{ id: "u-1", displayName: "Ana" }],
      initialParticipants: [{ userId: "u-1", displayName: "Ana" }],
    });
    expect(container.textContent).toContain("All people with access are selected.");
    expect(container.querySelector('[role="listbox"]')).toBeNull();

    render({ candidates: [] });
    expect(container.textContent).toContain("No people with access.");
    expect(container.querySelector('[role="combobox"]')).toBeNull();
  });

  it("adds and removes guests without an account through participant_free", () => {
    render({
      initialParticipants: [{ userId: "u-1", displayName: "Ana" }],
    });
    expect(formData().get("participants_form")).toBe("1");
    expect(formData().getAll("participant_user")).toEqual(["u-1"]);

    setInputValue(guestInput(), "Abuela");
    act(() => button("Add guest").click());
    expect(guestInput().value).toBe("");
    expect(container.textContent).toContain("Abuela");
    expect(container.textContent).toContain("Guest");
    expect(formData().get("participant_free")).toBe("Abuela");
    expect(container.textContent).toContain("Selected: 2");

    setInputValue(guestInput(), "Abuela");
    act(() => button("Add guest").click());
    expect(formData().get("participant_free")).toBe("Abuela");

    setInputValue(guestInput(), "Tía Ana");
    pressKey(guestInput(), "Enter");
    expect(formData().get("participant_free")).toBe("Abuela, Tía Ana");

    const remove = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove Tía Ana"]',
    );
    act(() => remove!.click());
    expect(formData().get("participant_free")).toBe("Abuela");
  });

  it("adds an unmatched free-text name as a guest with Enter on the search field", () => {
    render();
    act(() => combobox().focus());
    setInputValue(combobox(), "Abuela");
    pressKey(combobox(), "Enter");
    expect(formData().get("participant_free")).toBe("Abuela");
    expect(container.textContent).toContain("Guest");
  });

  it("prefills selected users and guests from the event", () => {
    render({
      initialParticipants: [
        { userId: "u-2", displayName: "José Pérez" },
        { userId: null, displayName: "Abuela" },
      ],
    });
    expect(formData().getAll("participant_user")).toEqual(["u-2"]);
    expect(formData().get("participant_free")).toBe("Abuela");
    expect(container.textContent).toContain("Selected: 2");
    expect(container.textContent).toContain("José Pérez");
    expect(container.textContent).toContain("Abuela");
  });
});
