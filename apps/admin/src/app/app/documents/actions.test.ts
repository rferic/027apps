import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  reveal: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/documents", () => ({ revealDocumentNumberForUser: mocks.reveal }));

import { revealDocumentNumberAction } from "./actions";

const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const USER = { id: "33333333-3333-4333-8333-333333333333" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.reveal.mockResolvedValue({ ok: true, number: "12345678Z" });
});

describe("PWA reveal number action", () => {
  it("requires the session and rejects malformed ids before revealing", async () => {
    await expect(revealDocumentNumberAction("not-a-uuid")).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    expect(mocks.requireAppSession).toHaveBeenCalledTimes(1);
    expect(mocks.reveal).not.toHaveBeenCalled();
  });

  it("reveals for the session user through the shared helper", async () => {
    await expect(revealDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: true,
      number: "12345678Z",
    });
    expect(mocks.reveal).toHaveBeenCalledWith(USER.id, DOCUMENT);
  });
});
