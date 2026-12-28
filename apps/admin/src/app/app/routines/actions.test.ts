import { beforeEach, describe, expect, it, vi } from "vitest";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import type { RoutineDetailView } from "@027apps/routines/service.js";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  redirect: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  hasRoutinesAccess: vi.fn(),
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

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/routines", () => ({
  hasRoutinesAccess: mocks.hasRoutinesAccess,
  routinesCaseContext: mocks.routinesCaseContext,
}));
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
} from "./actions";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const ROUTINE_ID = "11111111-1111-4111-8111-111111111111";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.hasRoutinesAccess.mockResolvedValue(true);
  mocks.routinesCaseContext.mockResolvedValue({ db: {}, cases: { db: {} } });
  mocks.createRoutineFromForm.mockResolvedValue({ ok: true, value: { id: ROUTINE_ID } as RoutineDetailView });
  mocks.updateRoutineFromForm.mockResolvedValue({ ok: true, value: { id: ROUTINE_ID } as RoutineDetailView });
  mocks.resolveOccurrenceFromForm.mockResolvedValue({ ok: true, value: {} });
  mocks.correctOccurrenceFromForm.mockResolvedValue({ ok: true, value: {} });
  mocks.snoozeOccurrenceFromForm.mockResolvedValue({ ok: true, value: {} });
  mocks.dismissOccurrenceFromForm.mockResolvedValue({ ok: true, value: {} });
  mocks.deleteRoutineCase.mockResolvedValue({ deleted: true });
  mocks.leaveRoutineCase.mockResolvedValue({ left: true });
  mocks.pauseRoutineCase.mockResolvedValue({ routine: { id: ROUTINE_ID } });
  mocks.resumeRoutineCase.mockResolvedValue({ routine: { id: ROUTINE_ID } });
});

describe("PWA Routines actions", () => {
  it("refuses maintenance, rate limits and users without module access", async () => {
    mocks.appWriteBlock.mockResolvedValue("maintenance");
    await expect(createRoutineAction(form({}))).rejects.toThrow(
      "NEXT_REDIRECT:/app/routines/new?error=maintenance",
    );
    mocks.appWriteBlock.mockResolvedValue("rate_limited");
    await expect(createRoutineAction(form({}))).rejects.toThrow(
      "NEXT_REDIRECT:/app/routines/new?error=rate_limited",
    );
    mocks.appWriteBlock.mockResolvedValue(null);
    mocks.hasRoutinesAccess.mockResolvedValue(false);
    await expect(createRoutineAction(form({}))).rejects.toThrow(
      "NEXT_REDIRECT:/app/routines/new?error=forbidden",
    );
    expect(mocks.createRoutineFromForm).not.toHaveBeenCalled();
  });

  it("creates and updates routines through the shared operations", async () => {
    await expect(createRoutineAction(form({ title: "x" }))).rejects.toThrow(
      `NEXT_REDIRECT:/app/routines/${ROUTINE_ID}?ok=created`,
    );
    expect(mocks.refresh).toHaveBeenCalled();
    await expect(updateRoutineAction(form({ routine: ROUTINE_ID }))).rejects.toThrow(
      `NEXT_REDIRECT:/app/routines/${ROUTINE_ID}?ok=updated`,
    );
    mocks.updateRoutineFromForm.mockResolvedValue({ ok: false, error: "validation_failed" });
    await expect(updateRoutineAction(form({ routine: ROUTINE_ID }))).rejects.toThrow(
      `NEXT_REDIRECT:/app/routines/${ROUTINE_ID}/edit?error=validation_failed`,
    );
  });

  it("deletes and leaves, keeping only same-module return targets", async () => {
    await expect(
      deleteRoutineAction(form({ routine: ROUTINE_ID, return_to: `/app/routines/${ROUTINE_ID}` })),
    ).rejects.toThrow("NEXT_REDIRECT:/app/routines?ok=deleted");
    mocks.leaveRoutineCase.mockRejectedValue(new RoutinesDomainError("owner_cannot_leave", "owner"));
    await expect(
      leaveRoutineAction(form({ routine: ROUTINE_ID, return_to: `/app/routines/${ROUTINE_ID}` })),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/routines/${ROUTINE_ID}?error=owner_cannot_leave`);
  });

  it("pauses and resumes, sanitizing an off-module return path", async () => {
    await expect(
      pauseRoutineAction(form({ routine: ROUTINE_ID, return_to: "https://evil.test" })),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/routines/${ROUTINE_ID}?ok=paused`);
    await expect(
      resumeRoutineAction(form({ routine: ROUTINE_ID, return_to: `/app/routines/${ROUTINE_ID}` })),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/routines/${ROUTINE_ID}?ok=resumed`);
  });

  it("routes the occurrence actions and maps their errors", async () => {
    const occurrence = form({
      routine: ROUTINE_ID,
      date: "2026-12-28",
      time: "09:00",
      return_to: "/app/routines?date=2026-12-28",
    });
    await expect(resolveOccurrenceAction(occurrence)).rejects.toThrow(
      "NEXT_REDIRECT:/app/routines?date=2026-12-28&ok=marked",
    );
    await expect(correctOccurrenceAction(occurrence)).rejects.toThrow(
      "NEXT_REDIRECT:/app/routines?date=2026-12-28&ok=corrected",
    );
    await expect(snoozeOccurrenceAction(occurrence)).rejects.toThrow(
      "NEXT_REDIRECT:/app/routines?date=2026-12-28&ok=snoozed",
    );
    await expect(dismissOccurrenceAction(occurrence)).rejects.toThrow(
      "NEXT_REDIRECT:/app/routines?date=2026-12-28&ok=dismissed",
    );
    mocks.resolveOccurrenceFromForm.mockResolvedValue({ ok: false, error: "occurrence_closed" });
    await expect(resolveOccurrenceAction(occurrence)).rejects.toThrow(
      "NEXT_REDIRECT:/app/routines?date=2026-12-28&error=occurrence_closed",
    );
  });
});
