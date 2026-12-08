import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EMOJI_GROUPS, EmojiGrid } from "./emoji-palette";

const LABELS = {
  insert: "Insert emoji",
  home: "Home & cleaning",
  kitchen: "Kitchen & shopping",
  family: "Family & pets",
  papers: "Papers & money",
  health: "Health & sport",
  travel: "Travel & fun",
};

describe("EmojiGrid", () => {
  it("gives every chip a name of its own", () => {
    const html = renderToStaticMarkup(<EmojiGrid labels={LABELS} onPick={() => undefined} />);

    for (const group of EMOJI_GROUPS) {
      for (const emoji of group.emojis) {
        expect(html).toContain(`aria-label="${emoji}"`);
      }
    }
    // The emoji inside is decorative once the button has its own name.
    expect(html).toContain('<span aria-hidden="true">🏠</span>');
  });
});
