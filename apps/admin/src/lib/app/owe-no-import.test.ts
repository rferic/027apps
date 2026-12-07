import { describe, expect, it } from "vitest";
import {
  choiceFromValue,
  choiceValue,
  choicesFor,
  importBlocker,
  importChoicesToPayload,
  importCommitKey,
  importFingerprint,
  isBlankImportFile,
  MAX_IMPORT_BYTES,
  rankedOptions,
  type ImportChoice,
  type ImportMappingOption,
  type ImportPreview,
} from "./owe-no-import";

function preview(overrides: Partial<ImportPreview> = {}): ImportPreview {
  return {
    movements: 3,
    payments: 1,
    derived: 1,
    skipped: 2,
    duplicates: 0,
    currencies: ["EUR"],
    errors: [],
    unresolved: ["Marta"],
    sample: [],
    ...overrides,
  };
}

const OPTIONS: ImportMappingOption[] = [
  { id: "m-1", display_name: "Ana Ruiz", kind: "member", email: "ana@example.com" },
  { id: "a-1", display_name: "Marta Gil", kind: "account", email: null },
  { id: "a-2", display_name: "Marta", kind: "account", email: "marta@example.com" },
];

describe("isBlankImportFile", () => {
  it("flags an empty or whitespace-only file so it is rejected with a message", () => {
    expect(isBlankImportFile("")).toBe(true);
    expect(isBlankImportFile("  \r\n\t ")).toBe(true);
    expect(isBlankImportFile("title,amount\n")).toBe(false);
  });

  it("keeps the same 2 MB cap the API declares", () => {
    expect(MAX_IMPORT_BYTES).toBe(2 * 1024 * 1024);
  });
});

describe("choicesFor", () => {
  it("starts every unresolved name as a new person, not as an existing member", () => {
    expect(choicesFor(preview({ unresolved: ["Marta", "Luis"] }))).toEqual({
      Marta: { display_name: "Marta" },
      Luis: { display_name: "Luis" },
    });
  });
});

describe("importBlocker", () => {
  it("is ready when every name is mapped and the file has no errors", () => {
    expect(importBlocker(preview(), choicesFor(preview()))).toBeNull();
  });

  it("refuses a file with unreadable rows", () => {
    const value = preview({ errors: [{ line: 7, message: "invalid date" }] });
    expect(importBlocker(value, choicesFor(value))).toBe("errors");
  });

  it("refuses a file that mixes currencies", () => {
    const value = preview({ currencies: ["EUR", "USD"] });
    expect(importBlocker(value, choicesFor(value))).toBe("multi_currency");
  });

  it("waits for every unresolved name to be mapped", () => {
    expect(importBlocker(preview(), {})).toBe("unmapped");
    expect(
      importBlocker(preview(), { Marta: { user_id: "a-2", display_name: "Marta" } }),
    ).toBeNull();
  });
});

describe("mapping choices", () => {
  it("encodes a member, an account and a new person", () => {
    expect(choiceValue({ member_id: "m-1", display_name: "Ana" })).toBe("member:m-1");
    expect(choiceValue({ user_id: "a-1", display_name: "Marta" })).toBe("account:a-1");
    expect(choiceValue({ display_name: "Marta" })).toBe("");
  });

  it("turns a picked option back into the choice the commit expects", () => {
    expect(choiceFromValue("member:m-1", OPTIONS, "Ana")).toEqual({
      member_id: "m-1",
      display_name: "Ana Ruiz",
    });
    expect(choiceFromValue("account:a-2", OPTIONS, "Marta")).toEqual({
      user_id: "a-2",
      display_name: "Marta",
    });
    // Anything unknown falls back to a fictitious member named as the CSV says.
    expect(choiceFromValue("", OPTIONS, "Marta")).toEqual({ display_name: "Marta" });
    expect(choiceFromValue("member:gone", OPTIONS, "Marta")).toEqual({
      display_name: "Marta",
    });
  });

  it("ranks the exact name first, members before accounts, then similar names", () => {
    // Same order as the Android screen: exact, member, similar.
    expect(rankedOptions("Marta", OPTIONS).map((option) => option.id)).toEqual([
      "a-2",
      "m-1",
      "a-1",
    ]);
  });

  it("splits the choices into existing members and names created inside the import", () => {
    const payload = importChoicesToPayload({
      Ana: { member_id: "m-1", display_name: "Ana Ruiz" },
      Marta: { user_id: "a-2", display_name: "Marta" },
      Luis: { display_name: "Luis" },
    });

    expect(payload).toEqual({
      mapping: { Ana: "m-1" },
      newMembers: [
        { name: "Marta", userId: "a-2" },
        { name: "Luis" },
      ],
    });
  });
});

describe("importCommitKey", () => {
  it("reuses the key of the same body, so confirming twice never duplicates", () => {
    let generated = 0;
    const make = () => `key-${(generated += 1)}`;
    const first = importCommitKey(null, "file+mapping", make);
    const second = importCommitKey(first, "file+mapping", make);

    expect(first).toEqual({ fingerprint: "file+mapping", key: "key-1" });
    expect(second).toBe(first);
    expect(generated).toBe(1);
  });

  it("starts a new key when the file or the mapping changes", () => {
    let generated = 0;
    const make = () => `key-${(generated += 1)}`;
    const first = importCommitKey(null, "file+one", make);
    const second = importCommitKey(first, "file+two", make);

    expect(second).toEqual({ fingerprint: "file+two", key: "key-2" });
  });

  it("fingerprints the file and the choices without depending on key order", () => {
    const csv = "date,description\n2026-01-01,Ticket\n";
    const one = importFingerprint(csv, {
      Ana: { member_id: "m-1", display_name: "Ana" },
      Luis: { display_name: "Luis" },
    });
    const two = importFingerprint(csv, {
      Luis: { display_name: "Luis" },
      Ana: { member_id: "m-1", display_name: "Ana" },
    });
    expect(one).toBe(two);
    expect(importFingerprint(`${csv} `, {})).not.toBe(
      importFingerprint(csv, {} as Record<string, ImportChoice>),
    );
  });
});
