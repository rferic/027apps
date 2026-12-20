import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePanel: vi.fn(),
  loadModuleDetail: vi.fn(),
  reveal: vi.fn(),
}));

vi.mock("@/lib/panel-guard", () => ({ requirePanel: mocks.requirePanel }));
vi.mock("@/lib/panel-modules", () => ({ loadModuleDetail: mocks.loadModuleDetail }));
vi.mock("@/lib/documents", () => ({ revealDocumentNumberForUser: mocks.reveal }));

import { revealPanelDocumentNumberAction } from "./actions";

const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const USER = { id: "33333333-3333-4333-8333-333333333333" };
const ACTIVE = { ok: true, module: { state: "active" } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePanel.mockResolvedValue({ user: USER });
  mocks.loadModuleDetail.mockResolvedValue(ACTIVE);
  mocks.reveal.mockResolvedValue({ ok: true, number: "12345678Z" });
});

describe("panel reveal number action", () => {
  it("refuses a denied panel role and an inactive module without revealing", async () => {
    mocks.requirePanel.mockResolvedValueOnce({ denied: true, user: USER });
    await expect(revealPanelDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    mocks.loadModuleDetail.mockResolvedValueOnce({ ok: true, module: { state: "disabled" } });
    await expect(revealPanelDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    mocks.loadModuleDetail.mockResolvedValueOnce({ ok: false });
    await expect(revealPanelDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    expect(mocks.reveal).not.toHaveBeenCalled();
  });

  it("rejects malformed ids and reveals valid ones for the panel user", async () => {
    await expect(revealPanelDocumentNumberAction("bad")).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    expect(mocks.reveal).not.toHaveBeenCalled();

    await expect(revealPanelDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: true,
      number: "12345678Z",
    });
    expect(mocks.reveal).toHaveBeenCalledWith(USER.id, DOCUMENT);
  });
});
