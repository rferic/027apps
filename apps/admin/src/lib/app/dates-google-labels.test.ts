import { describe, expect, it } from "vitest";
import { googleErrorMessage, googleErrorText } from "./dates-google-labels";

const translate = (text: string) => text;

describe("Google Calendar labels", () => {
  it("maps not_configured to the neutral instance-unavailable message", () => {
    expect(googleErrorText("not_configured", translate)).toBe(
      "Google Calendar is not available on this instance.",
    );
    expect(googleErrorMessage("not_configured", translate)).toBe(
      "Google Calendar is not available on this instance.",
    );
  });
});
