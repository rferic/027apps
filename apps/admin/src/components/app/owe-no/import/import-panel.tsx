"use client";

import { useRef, useState, type RefObject } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  choicesFor,
  choiceFromValue,
  choiceValue,
  importBlocker,
  importCommitKey,
  importFingerprint,
  isBlankImportFile,
  MAX_IMPORT_BYTES,
  rankedOptions,
  type ImportChoice,
  type ImportCommitKeyState,
  type ImportCounters,
  type ImportFailure,
  type ImportMappingOption,
  type ImportPreview,
  type ImportCommitResponse,
  type ImportPreviewResult,
} from "@/lib/app/owe-no-import";
import { ActionRow } from "@/components/ui/action-dock";

/** Every sentence the import screen shows, already translated by the page. */
export interface ImportLabels {
  title: string;
  intro: string;
  where: string;
  chooseFile: string;
  limit: string;
  fileError: string;
  notCsv: string;
  analyzing: string;
  preview: string;
  movements: string;
  payments: string;
  derived: string;
  skipped: string;
  duplicates: string;
  errors: string;
  unresolved: string;
  line: string;
  date: string;
  description: string;
  payer: string;
  amount: string;
  duplicate: string;
  mappingTitle: string;
  mappingHint: string;
  createFictitious: string;
  inGroup: string;
  accounts: string;
  allMapped: string;
  duplicatesNote: string;
  confirm: string;
  importing: string;
  resultTitle: string;
  created: string;
  alreadyThere: string;
  again: string;
  forbidden: string;
  validationFailed: string;
  conflict: string;
  tooLarge: string;
  tooManyRows: string;
  emptyFile: string;
  failed: string;
  maintenance: string;
  rateLimited: string;
}

export interface ImportPanelProps {
  groupId: string;
  locale: Locale;
  labels: ImportLabels;
  /** Members and accounts the mapping step can choose, loaded on the server. */
  options: readonly ImportMappingOption[];
  /**
   * Tests can inject the transport; the screen defaults to the upload route
   * under `/app/api`, where a 2 MB CSV fits without lifting the server-action
   * body limit.
   */
  preview?: (groupId: string, csv: string) => Promise<ImportPreviewResult>;
  commit?: (
    groupId: string,
    csv: string,
    choices: Record<string, ImportChoice>,
    idempotencyKey: string,
  ) => Promise<ImportCommitResponse>;
}

/** A failure the upload sent, plus the two the browser alone can detect. */
type PickError = ImportFailure | "not_csv" | "read_failed";

const FAILURE_LABEL: Readonly<Record<PickError, keyof ImportLabels>> = {
  not_csv: "notCsv",
  read_failed: "fileError",
  forbidden: "forbidden",
  conflict: "conflict",
  validation_failed: "validationFailed",
  file_too_large: "tooLarge",
  too_many_rows: "tooManyRows",
  empty_file: "emptyFile",
  maintenance: "maintenance",
  rate_limited: "rateLimited",
  failed: "failed",
};

/** The failure code as the sentence the screen knows how to show. */
export function importFailureText(code: PickError, labels: ImportLabels): string {
  return labels[FAILURE_LABEL[code]];
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="app-import-stat">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** What the file carries: counts, unreadable rows and the first movements. */
export function ImportPreviewSummary({
  preview,
  locale,
  labels,
}: {
  preview: ImportPreview;
  locale: Locale;
  labels: ImportLabels;
}) {
  const currency = preview.currencies[0];
  return (
    <section className="app-settings-section" aria-label={labels.preview}>
      <h2 className="app-settings-title">{labels.preview}</h2>
      <dl className="app-import-stats">
        <Stat label={labels.movements} value={preview.movements} />
        <Stat label={labels.payments} value={preview.payments} />
        <Stat label={labels.derived} value={preview.derived} />
        <Stat label={labels.skipped} value={preview.skipped} />
        <Stat label={labels.duplicates} value={preview.duplicates} />
      </dl>
      {preview.errors.length > 0 ? (
        <ul className="app-import-errors" aria-label={labels.errors}>
          {preview.errors.slice(0, 10).map((entry) => (
            <li key={entry.line}>
              {labels.line} {entry.line}: {entry.message}
            </li>
          ))}
        </ul>
      ) : null}
      {preview.sample.length > 0 ? (
        <div className="app-import-sample">
          <table>
            <thead>
              <tr>
                <th>{labels.line}</th>
                <th>{labels.date}</th>
                <th>{labels.description}</th>
                <th>{labels.payer}</th>
                <th>{labels.amount}</th>
              </tr>
            </thead>
            <tbody>
              {preview.sample.map((row) => (
                <tr key={`${row.line}-${row.description}`}>
                  <td>{row.line}</td>
                  <td>{formatCalendarDate(row.occurred_on, locale)}</td>
                  <td>{row.description}</td>
                  <td>{row.payer}</td>
                  <td className="app-import-amount">
                    {formatMoney(row.amount_minor, currency ?? "EUR", locale)}
                    {row.duplicate ? ` · ${labels.duplicate}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/** One select per unknown name: reuse a member, invite an account or create one. */
export function ImportMappingStep({
  preview,
  options,
  choices,
  labels,
  busy,
  onChange,
  onConfirm,
}: {
  preview: ImportPreview;
  options: readonly ImportMappingOption[];
  choices: Record<string, ImportChoice>;
  labels: ImportLabels;
  busy: boolean;
  onChange: (name: string, value: string) => void;
  onConfirm: () => void;
}) {
  const blocker = importBlocker(preview, choices);
  const members = options.filter((option) => option.kind === "member");
  const accounts = options.filter((option) => option.kind === "account");

  return (
    <section className="app-settings-section" aria-label={labels.mappingTitle}>
      <h2 className="app-settings-title">{labels.mappingTitle}</h2>
      {preview.unresolved.length === 0 ? (
        <p className="app-member-sub">{labels.allMapped}</p>
      ) : (
        <>
          <p className="app-member-sub">{labels.mappingHint}</p>
          <h3 className="app-import-names-title">{labels.unresolved}</h3>
          <ul className="app-import-names">
            {preview.unresolved.map((name) => (
              <li key={name} className="app-import-name">
                <span className="app-import-name-label">{name}</span>
                <select
                  className="app-input"
                  aria-label={`${labels.mappingTitle}: ${name}`}
                  value={choiceValue(choices[name])}
                  onChange={(event) => onChange(name, event.target.value)}
                >
                  <option value="">{labels.createFictitious}</option>
                  {rankedOptions(name, members).length > 0 ? (
                    <optgroup label={labels.inGroup}>
                      {rankedOptions(name, members).map((option) => (
                        <option key={option.id} value={`member:${option.id}`}>
                          {option.display_name}
                          {option.email ? ` · ${option.email}` : ""}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {rankedOptions(name, accounts).length > 0 ? (
                    <optgroup label={labels.accounts}>
                      {rankedOptions(name, accounts).map((option) => (
                        <option key={option.id} value={`account:${option.id}`}>
                          {option.display_name}
                          {option.email ? ` · ${option.email}` : ""}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="app-member-sub">{labels.duplicatesNote}</p>
      {blocker === "errors" ? (
        <p role="alert" className="app-form-error">
          {labels.validationFailed}
        </p>
      ) : null}
      {blocker === "multi_currency" ? (
        <p role="alert" className="app-form-error">
          {labels.validationFailed}
        </p>
      ) : null}
      <ActionRow>
        <button
          type="button"
          className="app-btn app-btn--primary"
          disabled={blocker !== null || busy}
          onClick={onConfirm}
        >
          {busy ? labels.importing : labels.confirm}
        </button>
      </ActionRow>
    </section>
  );
}

export function ImportResultStep({
  result,
  labels,
  onAgain,
}: {
  result: ImportCounters;
  labels: ImportLabels;
  onAgain: () => void;
}) {
  return (
    <section className="app-settings-section">
      <h2 className="app-settings-title">{labels.resultTitle}</h2>
      <dl className="app-import-stats">
        <Stat label={labels.created} value={result.created} />
        <Stat label={labels.alreadyThere} value={result.skipped_duplicates} />
      </dl>
      <ActionRow>
        <button type="button" className="app-btn app-btn--ghost" onClick={onAgain}>
          {labels.again}
        </button>
      </ActionRow>
    </section>
  );
}


/** Reads the picked file, or says why it cannot be used. Pure browser step. */
async function readImportFile(
  picked: File | undefined,
): Promise<{ file: { name: string; size: number } | null; text?: string; error?: PickError }> {
  if (!picked) return { file: null };
  if (!picked.name.toLowerCase().endsWith(".csv")) return { file: null, error: "not_csv" };
  if (picked.size > MAX_IMPORT_BYTES) return { file: null, error: "file_too_large" };
  let text: string;
  try {
    text = await picked.text();
  } catch {
    return { file: null, error: "read_failed" };
  }
  const file = { name: picked.name, size: picked.size };
  if (isBlankImportFile(text)) return { file, error: "empty_file" };
  return { file, text };
}

/** The file step: the browser's picker, the chosen file and where to get it. */
export function ImportFileStep({
  labels,
  file,
  busy,
  analyzing,
  inputRef,
  onPick,
}: {
  labels: ImportLabels;
  file: { name: string; size: number } | null;
  busy: boolean;
  analyzing: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (file: File | undefined) => void;
}) {
  return (
    <section className="app-settings-section">
      <p className="app-member-sub">{labels.intro}</p>
      <label className="app-import-file">
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => onPick(event.target.files?.[0])}
        />
        <span className="app-btn app-btn--primary">{labels.chooseFile}</span>
        <span className="app-member-sub">{labels.limit}</span>
      </label>
      {file !== null ? (
        <p className="app-member-sub">
          {file.name} · {humanSize(file.size)}
        </p>
      ) : null}
      <p className="app-member-sub">{labels.where}</p>
      {busy && analyzing ? (
        <p className="app-member-sub" role="status">
          {labels.analyzing}
        </p>
      ) : null}
    </section>
  );
}

/**
 * Splitwise import for the web client: pick the CSV, read the dry run, map the
 * names the group does not know and confirm once. The preview writes nothing,
 * members are created by the commit inside its own transaction, and the key it
 * sends is reused on a retry so confirming twice never duplicates a movement.
 */
type UploadBody =
  | { mode: "preview"; csv: string }
  | { mode: "commit"; csv: string; choices: Record<string, ImportChoice>; idempotencyKey: string };

/** The upload route's answer; a transport failure becomes the generic code. */
async function uploadImport(
  groupId: string,
  body: UploadBody,
): Promise<ImportPreviewResult | ImportCommitResponse> {
  let response: Response;
  try {
    response = await fetch(`/app/api/owe-no/${groupId}/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    return { ok: false, code: "failed" };
  }
  const parsed: unknown = await response.json().catch(() => null);
  if (parsed !== null && typeof parsed === "object" && "ok" in parsed) {
    return parsed as ImportPreviewResult | ImportCommitResponse;
  }
  return {
    ok: false,
    code: response.status === 503 ? "maintenance" : response.status === 429 ? "rate_limited" : "failed",
  };
}

export function ImportPanel({
  groupId,
  locale,
  labels,
  options,
  preview: runPreview,
  commit: runCommit,
}: ImportPanelProps) {
  const requestPreview =
    runPreview ??
    ((id: string, csv: string) => uploadImport(id, { mode: "preview", csv }) as Promise<ImportPreviewResult>);
  const requestCommit =
    runCommit ??
    ((
      id: string,
      csv: string,
      choices: Record<string, ImportChoice>,
      idempotencyKey: string,
    ) =>
      uploadImport(id, { mode: "commit", csv, choices, idempotencyKey }) as Promise<ImportCommitResponse>);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [choices, setChoices] = useState<Record<string, ImportChoice>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PickError | null>(null);
  const [result, setResult] = useState<ImportCounters | null>(null);
  const key = useRef<ImportCommitKeyState | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function analyze(text: string) {
    setBusy(true);
    setError(null);
    const response = await requestPreview(groupId, text);
    setBusy(false);
    if (!response.ok) {
      setError(response.code);
      return;
    }
    setCsv(text);
    setPreview(response.preview);
    setChoices(choicesFor(response.preview));
  }

  async function pick(picked: File | undefined) {
    if (!picked) return;
    const read = await readImportFile(picked);
    setResult(null);
    setPreview(null);
    setCsv("");
    setFile(read.file);
    setError(read.error ?? null);
    key.current = null;
    if (input.current) input.current.value = "";
    if (read.text !== undefined) {
      setFile(read.file);
      await analyze(read.text);
    }
  }

  async function confirm() {
    if (preview === null) return;
    const fingerprint = importFingerprint(csv, choices);
    key.current = importCommitKey(key.current, fingerprint, () => crypto.randomUUID());
    setBusy(true);
    setError(null);
    const response = await requestCommit(groupId, csv, choices, key.current.key);
    setBusy(false);
    if (!response.ok) {
      // The key stays: a retry of the same body must reuse it.
      setError(response.code);
      return;
    }
    key.current = null;
    setCsv("");
    setFile(null);
    setPreview(null);
    setChoices({});
    setResult(response.result);
  }

  function reset() {
    setResult(null);
    setPreview(null);
    setCsv("");
    setFile(null);
    setChoices({});
    setError(null);
    key.current = null;
    if (input.current) input.current.value = "";
  }

  return (
    <div className="app-import">
      {error !== null ? (
        <p role="alert" className="app-form-error">
          {importFailureText(error, labels)}
        </p>
      ) : null}

      {result !== null ? (
        <ImportResultStep result={result} labels={labels} onAgain={reset} />
      ) : null}

      {result === null ? (
        <ImportFileStep
          labels={labels}
          file={file}
          busy={busy}
          analyzing={preview === null}
          inputRef={input}
          onPick={(picked) => void pick(picked)}
        />
      ) : null}

      {preview !== null && result === null ? (
        <ImportPreviewSummary preview={preview} locale={locale} labels={labels} />
      ) : null}

      {preview !== null && result === null ? (
        <ImportMappingStep
          preview={preview}
          options={options}
          choices={choices}
          labels={labels}
          busy={busy}
          onChange={(name, value) =>
            setChoices((current) => ({
              ...current,
              [name]: choiceFromValue(value, options, name),
            }))
          }
          onConfirm={() => void confirm()}
        />
      ) : null}
    </div>
  );
}
