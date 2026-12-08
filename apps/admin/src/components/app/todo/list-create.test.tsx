import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/app/todo/actions", () => ({ createListAction: vi.fn() }));

import { CreateListForm, type ListCreateLabels } from "./list-create";

const LABELS: ListCreateLabels = {
  newList: "New list",
  name: "Name",
  power: "Power",
  season: "Season",
  endless: "Endless",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
  save: "Save",
  cancel: "Cancel",
  failed: "Could not create the list. Try again.",
};

const EMOJI = {
  insert: "Insert emoji",
  home: "Home & cleaning",
  kitchen: "Kitchen & shopping",
  family: "Family & pets",
  papers: "Papers & money",
  health: "Health & sport",
  travel: "Travel & fun",
};

describe("CreateListForm", () => {
  it("asks for the name with its emoji palette and the power switch", () => {
    const html = renderToStaticMarkup(
      <CreateListForm labels={LABELS} emoji={EMOJI} onClose={() => undefined} />,
    );

    expect(html).toContain('name="name"');
    expect(html).toContain('aria-label="Insert emoji"');
    expect(html).toContain('name="power_enabled"');
    expect(html).toContain("Power");
    expect(html).toContain('name="power_period"');
    expect(html).toContain('value="infinite"');
  });
});
