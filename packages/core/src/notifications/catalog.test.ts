import { describe, expect, it } from "vitest";
import { NOTIFICATION_TYPES, isNotificationKind, notificationKind } from "./catalog";

describe("notification catalog", () => {
  it("collapses updated and deleted movements into one kind", () => {
    expect(notificationKind("owe_no.movement_updated")).toBe("owe_no.movement_changed");
    expect(notificationKind("owe_no.movement_deleted")).toBe("owe_no.movement_changed");
    expect(notificationKind("owe_no.movement_created")).toBe("owe_no.movement_created");
  });

  it("gives the Finances missing-statement reminder its own switch", () => {
    expect(notificationKind("finances.statement_missing")).toBe("finances.statement_missing");
    expect(isNotificationKind("finances.statement_missing")).toBe(true);
    expect(
      NOTIFICATION_TYPES.filter((type) => type.module === "finances").map((type) => type.key),
    ).toEqual(["finances.statement_missing"]);
  });

  it("groups the NotNow events into four switches", () => {
    expect(notificationKind("todo.task_created_assigned")).toBe("todo.task");
    expect(notificationKind("todo.task_completed")).toBe("todo.task");
    expect(notificationKind("todo.task_overdue_assigned")).toBe("todo.overdue");
    expect(notificationKind("todo.task_planned")).toBe("todo.task");
    expect(notificationKind("todo.task_planned_assigned")).toBe("todo.task");
    expect(notificationKind("todo.task_missed_period")).toBe("todo.overdue");
    expect(notificationKind("todo.task_missed_period_assigned")).toBe("todo.overdue");
    expect(notificationKind("todo.request_resolved")).toBe("todo.request");
    expect(notificationKind("todo.season_closed")).toBe("todo.season");
    expect(
      NOTIFICATION_TYPES.filter((type) => type.module === "todo").map((type) => type.key),
    ).toEqual(["todo.task", "todo.overdue", "todo.request", "todo.season"]);
  });

  it("exposes dates.reminder as its own switch for the dates module", () => {
    expect(notificationKind("dates.reminder")).toBe("dates.reminder");
    expect(isNotificationKind("dates.reminder")).toBe(true);
    expect(
      NOTIFICATION_TYPES.filter((type) => type.module === "dates").map((type) => type.key),
    ).toEqual(["dates.reminder"]);
  });

  it("exposes the two routine notification switches for the routines module", () => {
    expect(notificationKind("routines.take")).toBe("routines.take");
    expect(notificationKind("routines.courtesy")).toBe("routines.courtesy");
    expect(isNotificationKind("routines.take")).toBe(true);
    expect(isNotificationKind("routines.courtesy")).toBe(true);
    expect(
      NOTIFICATION_TYPES.filter((type) => type.module === "routines").map((type) => type.key),
    ).toEqual(["routines.take", "routines.courtesy"]);
  });

  it("leaves an unknown event unsilenceable", () => {
    expect(notificationKind("fixture.created")).toBeNull();
    expect(isNotificationKind("fixture.created")).toBe(false);
  });

  it("keeps every kind either general or owned by a module", () => {
    expect(NOTIFICATION_TYPES.filter((type) => type.module === null)).toHaveLength(2);
    expect(
      NOTIFICATION_TYPES.filter((type) => type.module === "owe-no").map((type) => type.key),
    ).toEqual(["owe_no.movement_created", "owe_no.movement_changed"]);
  });

  it("has no duplicate keys", () => {
    const keys = NOTIFICATION_TYPES.map((type) => type.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
