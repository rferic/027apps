import { beforeEach, describe, expect, it, vi } from "vitest";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import type { RoutineDetailView } from "@027apps/routines/service.js";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
  requirePanel: vi.fn(),
  routinesCaseContext: vi.fn(),
  deleteRoutineCase: vi.fn(),
  leaveRoutineCase: vi.fn(),
  pauseRoutineCase: vi.fn(),
  resumeRoutineCase: vi.fn(),
  createRoutineFromForm: vi.fn(),
  updateRoutineFromForm: vi.fn(),
  resolveOccurrenceFromForm: vi.fn(),
  correctOccurrenceFromForm: vi.fn(),
  snoozeOccurrenceFromForm: vi.fn(),
  dismissOccurrenceFromForm: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/panel-guard", () => ({ requirePanel: mocks.requirePanel }));
vi.mock("@/lib/app/routines", () => ({ routinesCaseContext: mocks.routinesCaseContext }));
vi.mock("@/lib/routines-cases", () => ({
  deleteRoutineCase: mocks.deleteRoutineCase,
  leaveRoutineCase: mocks.leaveRoutineCase,
  pauseRoutineCase: mocks.pauseRoutineCase,
  resumeRoutineCase: mocks.resumeRoutineCase,
}));
vi.mock("@/lib/routines-operations", () => ({
  createRoutineFromForm: mocks.createRoutineFromForm,
  updateRoutineFromForm: mocks.updateRoutineFromForm,
  resolveOccurrenceFromForm: mocks.resolveOccurrenceFromForm,
  correctOccurrenceFromForm: mocks.correctOccurrenceFromForm,
  snoozeOccurrenceFromForm: mocks.snoozeOccurrenceFromForm,
  dismissOccurrenceFromForm: mocks.dismissOccurrenceFromForm,
}));

import {
  correctOccurrenceAction,
  createRoutineAction,
  deleteRoutineAction,
  dismissOccurrenceAction,
  leaveRoutineAction,
  pauseRoutineAction,
  resolveOccurrenceAction,
  resumeRoutineAction,
  snoozeOccurrenceAction,
  updateRoutineAction,
} from "./routines-actions";

const ADMIN = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "admin" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const ROUTINE_ID = "11111111-1111-4111-8111-111111111111";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function routine(overrides: Partial<RoutineDetailView> = {}): RoutineDetailView {
  return { id: ROUTINE_ID, ...overrides } as RoutineDetailView;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  mocks.requirePanel.mockResolvedValue({ user: ADMIN });
  mocks.routinesCaseContext.mockResolvedValue({ db: {}, cases: { db: {} } });
  mocks.createRoutineFromForm.mockResolvedValue({ ok: true, value: routine() });
  mocks.updateRoutineFromForm.mockResolvedValue({ ok: true, value: routine() });
  mocks.resolveOccurrenceFromForm.mockResolvedValue({ ok: true, value: {} });
  mocks.correctOccurrenceFromForm.mockResolvedValue({ ok: true, value: {} });
  mocks.snoozeOccurrenceFromForm.mockResolvedValue({ ok: true, value: {} });
  mocks.dismissOccurrenceFromForm.mockResolvedValue({ ok: true, value: {} });
  mocks.deleteRoutineCase.mockResolvedValue({ deleted: true });
  mocks.leaveRoutineCase.mockResolvedValue({ left: true });
  mocks.pauseRoutineCase.mockResolvedValue({ routine: routine() });
  mocks.resumeRoutineCase.mockResolvedValue({ routine: routine() });
});

describe("panel Routines actions", () => {
  it("refuses a caller without the panel admin role", async () => {
    mocks.requirePanel.mockResolvedValue({ denied: true, user: ADMIN });
    await expect(createRoutineAction(form({}))).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines?error=forbidden",
    );
    expect(mocks.createRoutineFromForm).not.toHaveBeenCalled();
  });

  it("creates a routine and redirects to its detail", async () => {
    await expect(createRoutineAction(form({ title: "x" }))).rejects.toThrow(
      `NEXT_REDIRECT:/panel/routines?routine=${ROUTINE_ID}&ok=created`,
    );
    expect(mocks.createRoutineFromForm).toHaveBeenCalledWith(
      expect.anything(),
      ADMIN.id,
      expect.any(FormData),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/panel/routines");
  });

  it("returns validation errors to the form", async () => {
    mocks.createRoutineFromForm.mockResolvedValue({ ok: false, error: "validation_failed" });
    await expect(createRoutineAction(form({}))).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines?new=1&error=validation_failed",
    );
  });

  it("updates a routine, validating the id first and returning errors to the edit form", async () => {
    await expect(updateRoutineAction(form({ routine: "nope" }))).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines?error=not_found",
    );
    await expect(updateRoutineAction(form({ routine: ROUTINE_ID }))).rejects.toThrow(
      `NEXT_REDIRECT:/panel/routines?routine=${ROUTINE_ID}&ok=updated`,
    );
    mocks.updateRoutineFromForm.mockResolvedValue({ ok: false, error: "not_found" });
    await expect(updateRoutineAction(form({ routine: ROUTINE_ID }))).rejects.toThrow(
      `NEXT_REDIRECT:/panel/routines?routine=${ROUTINE_ID}&edit=1&error=not_found`,
    );
  });

  it("deletes a routine and ignores an off-module return target", async () => {
    await expect(
      deleteRoutineAction(form({ routine: ROUTINE_ID, return_to: "https://evil.test" })),
    ).rejects.toThrow("NEXT_REDIRECT:/panel/routines/all?ok=deleted");
    expect(mocks.deleteRoutineCase).toHaveBeenCalledWith(expect.anything(), {
      userId: ADMIN.id,
      routineId: ROUTINE_ID,
    });
  });

  it("maps a domain refusal from delete and leave to the URL code", async () => {
    mocks.deleteRoutineCase.mockRejectedValue(new RoutinesDomainError("not_found", "gone"));
    await expect(deleteRoutineAction(form({ routine: ROUTINE_ID }))).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines/all?error=not_found",
    );
    mocks.leaveRoutineCase.mockRejectedValue(new RoutinesDomainError("owner_cannot_leave", "owner"));
    await expect(
      leaveRoutineAction(form({ routine: ROUTINE_ID, return_to: `/panel/routines?routine=${ROUTINE_ID}` })),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/panel/routines?routine=${ROUTINE_ID}&error=owner_cannot_leave`,
    );
  });

  it("pauses and resumes, returning errors to the routine", async () => {
    await expect(
      resumeRoutineAction(form({ routine: ROUTINE_ID, return_to: `/panel/routines?routine=${ROUTINE_ID}` })),
    ).rejects.toThrow(`NEXT_REDIRECT:/panel/routines?routine=${ROUTINE_ID}&ok=resumed`);
    mocks.pauseRoutineCase.mockRejectedValue(new RoutinesDomainError("not_found", "gone"));
    await expect(pauseRoutineAction(form({ routine: ROUTINE_ID }))).rejects.toThrow(
      `NEXT_REDIRECT:/panel/routines?routine=${ROUTINE_ID}&error=not_found`,
    );
  });

  it("routes every occurrence action through the shared operation with a safe return", async () => {
    const occurrenceForm = form({
      routine: ROUTINE_ID,
      date: "2026-12-28",
      time: "09:00",
      return_to: "https://evil.test/steal",
    });
    await expect(resolveOccurrenceAction(occurrenceForm)).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines?ok=marked",
    );
    await expect(correctOccurrenceAction(occurrenceForm)).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines?ok=corrected",
    );
    await expect(snoozeOccurrenceAction(occurrenceForm)).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines?ok=snoozed",
    );
    await expect(dismissOccurrenceAction(occurrenceForm)).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines?ok=dismissed",
    );
    mocks.resolveOccurrenceFromForm.mockResolvedValue({ ok: false, error: "occurrence_closed" });
    await expect(resolveOccurrenceAction(occurrenceForm)).rejects.toThrow(
      "NEXT_REDIRECT:/panel/routines?error=occurrence_closed",
    );
  });

  it("keeps a same-module return target", async () => {
    await expect(
      resolveOccurrenceAction(
        form({
          routine: ROUTINE_ID,
          date: "2026-12-28",
          time: "09:00",
          return_to: `/panel/routines?routine=${ROUTINE_ID}`,
        }),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT:/panel/routines?routine=${ROUTINE_ID}&ok=marked`);
  });
});
