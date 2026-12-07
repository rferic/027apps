import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ImportMappingStep,
  ImportPanel,
  ImportPreviewSummary,
  ImportResultStep,
  importFailureText,
  type ImportLabels,
} from "./import-panel";
import type { ImportChoice, ImportMappingOption, ImportPreview } from "@/lib/app/owe-no-import";

const LABELS: ImportLabels = {
  title: "Import from Splitwise",
  intro: "Upload the group's Splitwise CSV. Nothing is written until you confirm.",
  where: "In Splitwise: group → settings → Export as CSV.",
  chooseFile: "Choose file",
  limit: "CSV format, up to 2 MB.",
  fileError: "The file could not be read.",
  notCsv: "That file is not a CSV. Export the group from Splitwise.",
  analyzing: "Reading the file…",
  preview: "Preview",
  movements: "Expenses",
  payments: "Payments",
  derived: "No cost (derived)",
  skipped: "Empty rows",
  duplicates: "Already imported",
  errors: "Rows with errors",
  unresolved: "Names that are not in the group",
  line: "Line",
  date: "Date",
  description: "Description",
  payer: "Paid by",
  amount: "Amount",
  duplicate: "duplicate",
  mappingTitle: "Who is who",
  mappingHint: "Choose who each name is. Nothing is created until you confirm.",
  createFictitious: "Create without an account",
  inGroup: "In the group",
  accounts: "Accounts",
  allMapped: "Every name is mapped.",
  duplicatesNote: "Movements imported before are skipped.",
  confirm: "Confirm import",
  importing: "Importing…",
  resultTitle: "Import finished",
  created: "Movements created",
  alreadyThere: "Already there",
  again: "Import another file",
  forbidden: "Only the group's creator can import.",
  validationFailed: "The file has rows that cannot be read. Check the preview.",
  conflict: "The group changed while importing. Try again.",
  tooLarge: "The file is larger than 2 MB. Export the group again or split it.",
  tooManyRows: "The file has more than 5000 rows. Split it and import each part.",
  emptyFile: "The file is empty. Export the group again.",
  failed: "Something went wrong. Try again.",
  maintenance: "Maintenance mode is on: writes are blocked until it is turned off.",
  rateLimited: "Too many requests. Wait a moment and try again.",
};

const OPTIONS: ImportMappingOption[] = [
  { id: "m-1", display_name: "Ana Ruiz", kind: "member", email: "ana@example.com" },
  { id: "a-2", display_name: "Marta", kind: "account", email: "marta@example.com" },
];

function preview(overrides: Partial<ImportPreview> = {}): ImportPreview {
  return {
    movements: 3,
    payments: 1,
    derived: 1,
    skipped: 2,
    duplicates: 1,
    currencies: ["EUR"],
    errors: [],
    unresolved: ["Marta"],
    sample: [
      {
        line: 3,
        occurred_on: "2026-01-02",
        description: "Ticket",
        amount_minor: 1250,
        kind: "expense",
        payer: "Ana",
        derived: false,
        duplicate: true,
      },
    ],
    ...overrides,
  };
}

describe("ImportPanel", () => {
  it("starts with the browser's file picker and no commit to press", () => {
    const html = renderToStaticMarkup(
      <ImportPanel
        groupId="g-1"
        locale="en"
        labels={LABELS}
        options={OPTIONS}
        preview={async () => ({ ok: false, code: "failed" })}
        commit={async () => ({ ok: false, code: "failed" })}
      />,
    );

    expect(html).toContain('type="file"');
    expect(html).toContain("Choose file");
    expect(html).toContain("Nothing is written until you confirm.");
    expect(html).not.toContain("Confirm import");
  });
});

describe("ImportPreviewSummary", () => {
  it("counts movements, payments, derived rows, empty rows and duplicates", () => {
    const html = renderToStaticMarkup(
      <ImportPreviewSummary preview={preview()} locale="en" labels={LABELS} />,
    );

    expect(html).toContain("Expenses");
    expect(html).toContain(">3<");
    expect(html).toContain("Payments");
    expect(html).toContain("No cost (derived)");
    expect(html).toContain("Empty rows");
    expect(html).toContain("Already imported");
    expect(html).toContain(">2<");
  });

  it("names an unreadable row by its line without dropping the rest of the file", () => {
    const html = renderToStaticMarkup(
      <ImportPreviewSummary
        preview={preview({ errors: [{ line: 12, message: "invalid date" }] })}
        locale="en"
        labels={LABELS}
      />,
    );

    expect(html).toContain("Line 12: invalid date");
    // The readable rows are still previewed.
    expect(html).toContain("Ticket");
  });

  it("shows the first rows with date and amount, marking a duplicate", () => {
    const html = renderToStaticMarkup(
      <ImportPreviewSummary preview={preview()} locale="en" labels={LABELS} />,
    );

    expect(html).toContain("Ticket");
    expect(html).toContain("Ana");
    expect(html).toContain("€12.50");
    expect(html).toContain("duplicate");
  });
});

describe("ImportMappingStep", () => {
  function render(choices: Record<string, ImportChoice>, value = preview()): string {
    return renderToStaticMarkup(
      <ImportMappingStep
        preview={value}
        options={OPTIONS}
        choices={choices}
        labels={LABELS}
        busy={false}
        onChange={() => undefined}
        onConfirm={() => undefined}
      />,
    );
  }

  it("asks who each unknown name is, and lets a new person be created", () => {
    const html = render({ Marta: { display_name: "Marta" } });

    expect(html).toContain("Who is who");
    expect(html).toContain("Create without an account");
    expect(html).toContain("In the group");
    expect(html).toContain("Ana Ruiz");
    expect(html).toContain("Accounts");
    expect(html).toContain("marta@example.com");
    // The default choice is a new person, so the confirm is already available.
    expect(html).toContain("Confirm import");
    expect(html).not.toContain("disabled");
  });

  it("keeps the confirm disabled while a name is unmapped", () => {
    const html = render({});

    expect(html).toContain("disabled");
    expect(html).toContain("Marta");
  });

  it("keeps the confirm disabled when the file has unreadable rows", () => {
    const html = render(
      { Marta: { display_name: "Marta" } },
      preview({ errors: [{ line: 9, message: "cannot tell who paid" }] }),
    );

    expect(html).toContain("The file has rows that cannot be read. Check the preview.");
    expect(html).toContain("disabled");
  });

  it("says every name is mapped when the file only uses members", () => {
    const html = render({}, preview({ unresolved: [] }));

    expect(html).toContain("Every name is mapped.");
  });
});

describe("ImportResultStep", () => {
  it("reports what the commit created and what was already there", () => {
    const html = renderToStaticMarkup(
      <ImportResultStep
        result={{ created: 12, skipped_duplicates: 4, errors: 0, categories: 3 }}
        labels={LABELS}
        onAgain={() => undefined}
      />,
    );

    expect(html).toContain("Import finished");
    expect(html).toContain(">12<");
    expect(html).toContain(">4<");
    expect(html).toContain("Import another file");
  });
});

describe("importFailureText", () => {
  it("explains each failure with the sentence the screen owns", () => {
    expect(importFailureText("empty_file", LABELS)).toBe("The file is empty. Export the group again.");
    expect(importFailureText("forbidden", LABELS)).toBe("Only the group's creator can import.");
    expect(importFailureText("not_csv", LABELS)).toContain("not a CSV");
    expect(importFailureText("file_too_large", LABELS)).toContain("2 MB");
    expect(importFailureText("too_many_rows", LABELS)).toContain("5000");
    expect(importFailureText("failed", LABELS)).toBe("Something went wrong. Try again.");
    expect(importFailureText("maintenance", LABELS)).toContain("Maintenance mode is on");
    expect(importFailureText("rate_limited", LABELS)).toContain("Too many requests");
  });
});
