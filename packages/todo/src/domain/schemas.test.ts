import { describe, expect, it } from "vitest";
import {
  createGroupSchema,
  createTaskSchema,
  taskQuerySchema,
  updateTaskSchema,
} from "./schemas";

/** What the edge accepts before the domain counts characters (spec §6). */
describe("todo schemas", () => {
  it("accepts an emoji title and a power inside 1..5", () => {
    const parsed = createTaskSchema.parse({ title: "💡💡 Cambiar la bombilla", power: 5 });
    expect(parsed.title).toBe("💡💡 Cambiar la bombilla");
    expect(parsed.power).toBe(5);
  });

  it("refuses power outside the range, a bad date and unknown keys", () => {
    expect(() => createTaskSchema.parse({ title: "x", power: 6 })).toThrow();
    expect(() => createTaskSchema.parse({ title: "x", due_on: "27/11/2026" })).toThrow();
    expect(() => createTaskSchema.parse({ title: "x", group_id: "otro" })).toThrow();
  });

  it("refuses a due date that is not in the calendar", () => {
    // The regex accepted it and PostgreSQL answered `22008`, a 500 at the door.
    expect(() => createTaskSchema.parse({ title: "x", due_on: "2026-02-31" })).toThrow();
    expect(() => updateTaskSchema.parse({ due_on: "2026-11-31" })).toThrow();
    expect(createTaskSchema.parse({ title: "x", due_on: "2026-02-28" }).due_on).toBe("2026-02-28");
  });

  it("keeps a periodic task without a due date in the caller's hands", () => {
    // The edge does not forbid it: the domain answers with a clear code.
    const parsed = createTaskSchema.parse({ title: "Regar", recurrence: "weekly" });
    expect(parsed.recurrence).toBe("weekly");
  });

  it("accepts a daily recurrence and an end date, and refuses a bad day", () => {
    const parsed = createTaskSchema.parse({
      title: "Regar",
      recurrence: "daily",
      repeat_until: "2026-12-31",
    });
    expect(parsed).toMatchObject({ recurrence: "daily", repeat_until: "2026-12-31" });

    expect(() =>
      createTaskSchema.parse({ title: "x", recurrence: "daily", repeat_until: "2026-02-31" }),
    ).toThrow();
    // Clearing it is an explicit null, as with the other dates.
    expect(updateTaskSchema.parse({ repeat_until: null })).toEqual({ repeat_until: null });
    expect(() => updateTaskSchema.parse({ repeat_until: "31/12/2026" })).toThrow();
  });

  it("refuses an empty patch", () => {
    expect(() => updateTaskSchema.parse({})).toThrow(/nothing to update/);
  });

  it("coerces the list filters and rejects unknown query keys", () => {
    expect(taskQuerySchema.parse({ limit: "10", state: "done" })).toEqual({
      limit: 10,
      state: "done",
    });
    expect(() => taskQuerySchema.parse({ owner: "me" })).toThrow();
    expect(() => taskQuerySchema.parse({ limit: "500" })).toThrow();
  });

  it("only accepts the four power periods on a group", () => {
    expect(createGroupSchema.parse({ name: "🏠 Casa", power_period: "weekly" })).toMatchObject({
      power_period: "weekly",
    });
    expect(() => createGroupSchema.parse({ name: "Casa", power_period: "daily" })).toThrow();
  });

  it("accepts a planned day, a planned time and a deadline time", () => {
    const parsed = createTaskSchema.parse({
      title: "Llamar al seguro",
      planned_on: "2026-12-03",
      planned_time: "18:00",
      due_on: "2026-12-05",
      due_time: "09:30",
    });
    expect(parsed).toMatchObject({
      planned_on: "2026-12-03",
      planned_time: "18:00",
      due_on: "2026-12-05",
      due_time: "09:30",
    });
    // A day alone is a whole task; the time stays optional.
    expect(createTaskSchema.parse({ title: "x", planned_on: "2026-12-03" }).planned_time).toBeUndefined();
    expect(() => createTaskSchema.parse({ title: "x", planned_on: null, planned_time: null })).not.toThrow();
  });

  it("names the field of a time that has no day", () => {
    // The app shows the message under the offending input.
    const planned = createTaskSchema.safeParse({ title: "x", planned_time: "18:00" });
    expect(planned.success).toBe(false);
    expect(planned.error?.flatten().fieldErrors.planned_time).toBeDefined();

    const due = createTaskSchema.safeParse({ title: "x", due_time: "18:00" });
    expect(due.success).toBe(false);
    expect(due.error?.flatten().fieldErrors.due_time).toBeDefined();
  });

  it("refuses a time that is not on the clock", () => {
    expect(() =>
      createTaskSchema.parse({ title: "x", planned_on: "2026-12-03", planned_time: "24:00" }),
    ).toThrow();
    expect(() =>
      createTaskSchema.parse({ title: "x", planned_on: "2026-12-03", planned_time: "18:60" }),
    ).toThrow();
    expect(() =>
      createTaskSchema.parse({ title: "x", planned_on: "2026-12-03", planned_time: "8:00" }),
    ).toThrow();
    // The day must exist, not just look like a date.
    expect(() =>
      createTaskSchema.parse({ title: "x", planned_on: "2026-02-31" }),
    ).toThrow();
  });

  it("lets a patch set only the time of a day the row already has", () => {
    // The edge cannot know the stored day: the domain checks the pair.
    expect(updateTaskSchema.parse({ due_time: "18:00" })).toEqual({ due_time: "18:00" });
    expect(() => updateTaskSchema.parse({ due_time: "18:00", due_on: "2026-13-01" })).toThrow();
  });

  it("filters the planned tasks", () => {
    expect(taskQuerySchema.parse({ planned: "1" })).toEqual({ planned: "1" });
    expect(taskQuerySchema.parse({ planned: "true" })).toEqual({ planned: "true" });
    expect(() => taskQuerySchema.parse({ planned: "0" })).toThrow();
  });
});
