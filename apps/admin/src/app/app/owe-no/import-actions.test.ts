import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireAppSession: vi.fn(),
  oweDeps: vi.fn(),
  previewImport: vi.fn(),
  commitImport: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/owe-no", () => ({ oweDeps: mocks.oweDeps }));
vi.mock("@027apps/owe-no/domain/importer.js", () => ({
  previewImport: mocks.previewImport,
  commitImport: mocks.commitImport,
}));

import { OweDomainError } from "@027apps/owe-no/domain/errors.js";

import { commitOweImportAction, previewOweImportAction } from "./actions";

const USER = { id: "u-1" };
const GROUP = "11111111-1111-4111-8111-111111111111";
const OWE = { marker: "owe-deps" };
const CSV = "date,description,Ana,Marta\n2026-01-01,Ticket,10.00,-10.00\n";

const PREVIEW = {
  movements: 1,
  payments: 0,
  derived: 0,
  skipped: 0,
  errors: [],
  currencies: ["EUR"],
  unresolved: ["Marta"],
  duplicates: 0,
  sample: [],
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.oweDeps.mockResolvedValue({ owe: OWE });
});

describe("previewOweImportAction", () => {
  it("dry-runs through the shared importer and never writes", async () => {
    mocks.previewImport.mockResolvedValue(PREVIEW);

    const result = await previewOweImportAction(GROUP, CSV);

    expect(result).toEqual({ ok: true, preview: PREVIEW });
    // Same use case as the app and the panel: the CSV goes in untouched.
    expect(mocks.previewImport).toHaveBeenCalledWith(OWE, USER.id, GROUP, CSV);
    expect(mocks.commitImport).not.toHaveBeenCalled();
  });

  it("rejects an empty file with its own code before the domain", async () => {
    const result = await previewOweImportAction(GROUP, "  \n ");

    expect(result).toEqual({ ok: false, code: "empty_file" });
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("refuses a malformed group id without touching the domain", async () => {
    expect(await previewOweImportAction("not-a-uuid", CSV)).toEqual({
      ok: false,
      code: "failed",
    });
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("turns a domain failure into the code the screen knows", async () => {
    mocks.previewImport.mockRejectedValue(
      new OweDomainError("validation_failed", "the file mixes currencies", {
        code: "multi_currency",
      }),
    );

    expect(await previewOweImportAction(GROUP, CSV)).toEqual({
      ok: false,
      code: "validation_failed",
    });
  });

  it("keeps its own code for an oversized file and for too many rows", async () => {
    mocks.previewImport.mockRejectedValueOnce(
      new OweDomainError("validation_failed", "large", { code: "file_too_large" }),
    );
    expect(await previewOweImportAction(GROUP, CSV)).toEqual({
      ok: false,
      code: "file_too_large",
    });

    mocks.previewImport.mockRejectedValueOnce(
      new OweDomainError("validation_failed", "many", { code: "too_many_rows" }),
    );
    expect(await previewOweImportAction(GROUP, CSV)).toEqual({
      ok: false,
      code: "too_many_rows",
    });
  });

  it("reads an unknown group and a forbidden caller the same way", async () => {
    for (const code of ["not_found", "forbidden"] as const) {
      mocks.previewImport.mockRejectedValueOnce(new OweDomainError(code, "no"));
      expect(await previewOweImportAction(GROUP, CSV)).toEqual({
        ok: false,
        code: "forbidden",
      });
    }
  });
});

describe("commitOweImportAction", () => {
  const CHOICES = {
    Ana: { member_id: "m-1", display_name: "Ana Ruiz" },
    Marta: { user_id: "a-2", display_name: "Marta" },
    Luis: { display_name: "Luis" },
  };

  it("creates the members inside the import and returns the counters", async () => {
    mocks.commitImport.mockResolvedValue({
      created: 3,
      skipped_duplicates: 1,
      errors: 0,
      categories: 2,
    });

    const result = await commitOweImportAction(GROUP, CSV, CHOICES, "key-1");

    expect(result).toEqual({
      ok: true,
      result: { created: 3, skipped_duplicates: 1, errors: 0, categories: 2 },
    });
    expect(mocks.commitImport).toHaveBeenCalledWith(OWE, USER.id, GROUP, CSV, {
      mapping: { Ana: "m-1" },
      newMembers: [
        { name: "Marta", userId: "a-2" },
        { name: "Luis" },
      ],
      idempotencyKey: "key-1",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("sends the same key on a retry, so confirming twice does not duplicate", async () => {
    mocks.commitImport.mockResolvedValue({
      created: 3,
      skipped_duplicates: 0,
      errors: 0,
      categories: 2,
    });

    await commitOweImportAction(GROUP, CSV, CHOICES, "same-key");
    await commitOweImportAction(GROUP, CSV, CHOICES, "same-key");

    // The domain owns the dedupe: it answers the second call with the stored
    // result instead of running the file again. The action never invents a key.
    expect(mocks.commitImport.mock.calls.map((call) => call[4].idempotencyKey)).toEqual([
      "same-key",
      "same-key",
    ]);
  });

  it("writes nothing for an empty file", async () => {
    expect(await commitOweImportAction(GROUP, "   ", CHOICES, "key-1")).toEqual({
      ok: false,
      code: "empty_file",
    });
    expect(mocks.commitImport).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses a missing idempotency key instead of writing without one", async () => {
    expect(await commitOweImportAction(GROUP, CSV, CHOICES, "")).toEqual({
      ok: false,
      code: "failed",
    });
    expect(mocks.commitImport).not.toHaveBeenCalled();
  });

  it("reports unreadable rows without writing", async () => {
    mocks.commitImport.mockRejectedValue(
      new OweDomainError("validation_failed", "bad rows", {
        code: "invalid_rows",
        errors: [{ line: 2, message: "invalid date" }],
      }),
    );

    expect(await commitOweImportAction(GROUP, CSV, CHOICES, "key-1")).toEqual({
      ok: false,
      code: "validation_failed",
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
