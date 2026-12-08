import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GroupTitleForm, type GroupTitleLabels } from "./group-title";

const LABELS: GroupTitleLabels = {
  name: "Group name",
  save: "Save",
  saved: "Saved.",
  failed: "Could not save the name. Try again.",
  emoji: {
    insert: "Insert emoji",
    home: "Home & cleaning",
    kitchen: "Kitchen & shopping",
    family: "Family & pets",
    papers: "Papers & money",
    health: "Health & sport",
    travel: "Travel & fun",
  },
};

describe("GroupTitleForm", () => {
  it("labels the input and keeps the emoji palette outside the label", () => {
    const html = renderToStaticMarkup(
      <GroupTitleForm
        groupId="g-1"
        initialName="🏠 Casa"
        rename={async () => ({ status: "idle" })}
        labels={LABELS}
      />,
    );

    const label = /<label class="app-field-label" for="([^"]+)">Group name<\/label>/.exec(html);
    expect(label).not.toBeNull();
    expect(html).toContain(`<input id="${label![1]}"`);
    // Buttons inside a label are invalid: the palette is a sibling.
    expect(html.indexOf('class="app-emoji"')).toBeGreaterThan(html.indexOf("</label>"));
  });
});
