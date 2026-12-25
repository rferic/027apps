import { describe, expect, it } from "vitest";
import {
  paperErrorLabels,
  paperFailureText,
  paperLabels,
  paperLinkStatusLabel,
  paperStateLabel,
} from "./papers-labels";

const FORBIDDEN = /event|aviso|alert|notific|recordator|reminder/i;
const TR = (text: string) => text;

describe("paperLabels", () => {
  it("does not carry any event or alerts copy when the event port is unavailable", () => {
    const labels = paperLabels(TR, false);
    const values = [...Object.values(labels), ...Object.values(labels.errors)];
    expect(values.join(" ")).not.toMatch(FORBIDDEN);
    expect(labels.filesNotice).toBe("Files are stored only on the Android app");
    expect(labels.errors.event_link_unavailable).toBe("That did not work.");
  });

  it("includes the alerts copy and clarified alert versus reminder helpers when the event port is available", () => {
    const labels = paperLabels(TR, true);
    expect(labels.alerts).toBe("Alerts");
    expect(labels.createEventForExpiry).toBe(
      "Turn on alerts so Dates reminds you before expiry. Each day in the list is a reminder.",
    );
    expect(labels.alertDaysHelp).toBe(
      "Choose the days before expiry for reminders. Dates sends one reminder for each day in the list.",
    );
    expect(labels.reminders).toBe("Reminders");
    expect(labels.reminderDayTemplate).toBe("{days} days before expiry");
    expect(labels.dismissedHint).toBe("Edit the document to generate it again.");
    expect(labels.alertsOn).toBe("Alerts on");
    expect(labels.errors.alerts_require_expiry).toBe("Alerts require an expiry date.");
  });

  it("maps every failure to a readable sentence with a generic fallback", () => {
    const errors = paperErrorLabels(TR);
    expect(paperFailureText("category_not_found", errors)).toBe("That category does not exist.");
    expect(paperFailureText("event_link_sync_failed", errors)).toBe(
      "The linked event could not be updated.",
    );
    expect(paperFailureText("unknown_code", errors)).toBe("That did not work.");
    expect(paperFailureText(undefined, errors)).toBe("That did not work.");
  });
});

describe("paper state and link labels", () => {
  it("names the three renewal states and every link state", () => {
    expect(paperStateLabel("pending", TR)).toBe("Pending");
    expect(paperStateLabel("in_progress", TR)).toBe("In progress");
    expect(paperStateLabel("renewed", TR)).toBe("Renewed");
    expect(paperLinkStatusLabel("linked", TR)).toBe("Linked to an event");
    expect(paperLinkStatusLabel("unsynced", TR)).toBe("Not synced");
    expect(paperLinkStatusLabel("dismissed", TR)).toBe("Event dismissed");
    expect(paperLinkStatusLabel("pending_removal", TR)).toBe("Removal pending");
    expect(paperLinkStatusLabel("offered", TR)).toBe("Alerts are off");
  });
});
