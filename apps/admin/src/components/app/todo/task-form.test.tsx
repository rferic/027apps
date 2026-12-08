import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/app/todo/actions", () => ({ saveTaskAction: vi.fn() }));

import { TaskForm, type TaskFormInitial, type TaskFormLabels } from "./task-form";

const LABELS: TaskFormLabels = {
  title: "Title",
  notes: "Notes",
  list: "List",
  holder: "Holder",
  free: "Free",
  mine: "Mine",
  power: "Power",
  keepHolder: "Keep the same person",
  recurrence: "Recurrence",
  oneOff: "One-off",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
  repeatUntil: "Repeat until",
  planned: "Planned",
  due: "Due",
  time: "Time",
  save: "Save",
  cancel: "Cancel",
  failed: "Could not save the task. Try again.",
  conflict: "Somebody changed the task first. Open it again.",
  seasonClosed: "That season is closed: the completion cannot be undone.",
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

const MEMBERS = [
  { id: "u-1", displayName: "Ana" },
  { id: "u-2", displayName: "Javier" },
];

function initial(overrides: Partial<TaskFormInitial> = {}): TaskFormInitial {
  return {
    title: "",
    notes: "",
    power: null,
    assigneeId: null,
    keepAssignee: false,
    recurrence: "none",
    repeatUntil: "",
    plannedOn: "",
    plannedTime: "",
    dueOn: "",
    dueTime: "",
    ...overrides,
  };
}

describe("TaskForm", () => {
  it("offers the holders, the 1–5 power and the emoji palette of a list with power", () => {
    const html = renderToStaticMarkup(
      <TaskForm
        groups={[
          { id: "g-1", name: "Casa", powerEnabled: true, members: MEMBERS },
        ]}
        groupId="g-1"
        userId="u-1"
        initial={initial()}
        labels={LABELS}
        emoji={EMOJI}
        cancelHref="/app/todo"
      />,
    );

    expect(html).toContain("Holder");
    expect(html).toContain("Free");
    expect(html).toContain("Mine");
    expect(html).toContain("Javier");
    expect(html).toContain('name="assignee"');
    expect(html).toContain("Power");
    expect(html).toContain("1 ⚡");
    expect(html).toContain("5 ⚡");
    expect(html).toContain('name="power"');
    expect(html).toContain('aria-label="Insert emoji"');
  });

  it("hides the power when the list does not play the game", () => {
    const html = renderToStaticMarkup(
      <TaskForm
        groups={[{ id: "g-1", name: "Casa", powerEnabled: false, members: MEMBERS }]}
        groupId="g-1"
        initial={initial()}
        labels={LABELS}
        emoji={EMOJI}
        cancelHref="/app/todo"
      />,
    );

    expect(html).not.toContain('name="power"');
    expect(html).not.toContain("1 ⚡");
  });

  it("offers «keep the same person» only on a periodic task being created", () => {
    const html = renderToStaticMarkup(
      <TaskForm
        groups={[{ id: "g-1", name: "Casa", powerEnabled: false, members: MEMBERS }]}
        groupId="g-1"
        initial={initial({ recurrence: "weekly" })}
        labels={LABELS}
        emoji={EMOJI}
        cancelHref="/app/todo"
      />,
    );

    expect(html).toContain("Keep the same person");
    expect(html).toContain('name="keep_assignee"');
    expect(html).toContain("Repeat until");
    expect(html).not.toContain('name="planned_on"');
  });

  it("edits power but never the holder of an existing task", () => {
    const html = renderToStaticMarkup(
      <TaskForm
        taskId="t-1"
        powerEnabled
        userId="u-1"
        initial={initial({ title: "Sacar la basura", power: 3, assigneeId: "u-1" })}
        labels={LABELS}
        emoji={EMOJI}
        onCancel={() => undefined}
      />,
    );

    expect(html).toContain('name="power"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('name="assignee"');
    expect(html).not.toContain("Keep the same person");
    expect(html).toContain('value="Sacar la basura"');
  });
});
