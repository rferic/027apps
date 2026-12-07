/**
 * Client-safe model of the Splitwise import, shared by the page, the panel and
 * its tests. Type-only imports keep the domain package's database code out of
 * the browser bundle: the parser and the commit run on the server.
 */

/** The same cap the API declares: 2 MB and 5.000 rows. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/**
 * Failures the upload route can answer, as the screen knows how to explain
 * them. `maintenance` and `rate_limited` come from the write guard the route
 * applies, not from the domain.
 */
export type ImportFailure =
  | "failed"
  | "forbidden"
  | "conflict"
  | "validation_failed"
  | "file_too_large"
  | "too_many_rows"
  | "empty_file"
  | "maintenance"
  | "rate_limited";

export interface ImportCounters {
  created: number;
  skipped_duplicates: number;
  errors: number;
  categories: number;
}

export type ImportPreviewResult =
  | { ok: true; preview: ImportPreview }
  | { ok: false; code: ImportFailure };

export type ImportCommitResponse =
  | { ok: true; result: ImportCounters }
  | { ok: false; code: ImportFailure };

export interface ImportPreviewRow {
  line: number;
  occurred_on: string;
  description: string;
  amount_minor: number;
  kind: "expense" | "settlement";
  payer: string;
  derived: boolean;
  duplicate: boolean;
}

export interface ImportPreview {
  movements: number;
  payments: number;
  derived: number;
  skipped: number;
  errors: Array<{ line: number; message: string }>;
  currencies: string[];
  /** Names the CSV has that no group member matches. */
  unresolved: string[];
  duplicates: number;
  sample: ImportPreviewRow[];
}

/** A row of the mapping step: an existing member or an account to invite. */
export interface ImportMappingOption {
  id: string;
  display_name: string;
  kind: "member" | "account";
  email: string | null;
}

/**
 * What the mapping step decided for one CSV name: reuse a member, invite an
 * account, or create a person without one. The member is only created when the
 * import commits, inside its own transaction.
 */
export interface ImportChoice {
  member_id?: string;
  user_id?: string;
  display_name: string;
}

export interface ImportPayload {
  mapping?: Record<string, string>;
  newMembers?: Array<{ name: string; displayName?: string; userId?: string }>;
}

/** A file that carries no text at all: the parser's "the file is empty". */
export function isBlankImportFile(csv: string): boolean {
  return csv.trim() === "";
}

/** One choice per unresolved name, defaulting to a person without an account. */
export function choicesFor(preview: Pick<ImportPreview, "unresolved">): Record<string, ImportChoice> {
  return Object.fromEntries(
    preview.unresolved.map((name) => [name, { display_name: name }]),
  );
}

export type ImportBlocker = "errors" | "multi_currency" | "unmapped" | null;

/**
 * Why the file cannot be committed yet, or `null` when it can. Duplicates do
 * not block: the domain skips rows this group already imported.
 */
export function importBlocker(
  preview: ImportPreview | null,
  choices: Record<string, ImportChoice>,
): ImportBlocker {
  if (preview === null) return "unmapped";
  if (preview.errors.length > 0) return "errors";
  if (preview.currencies.length > 1) return "multi_currency";
  if (preview.unresolved.some((name) => choices[name] === undefined)) return "unmapped";
  return null;
}

/** The `<select>` value: a member, an account, or the empty new-person choice. */
export function choiceValue(choice: ImportChoice | undefined): string {
  if (choice?.member_id) return `member:${choice.member_id}`;
  if (choice?.user_id) return `account:${choice.user_id}`;
  return "";
}

/** Turns the picked value back into a choice; an unknown id never invents one. */
export function choiceFromValue(
  value: string,
  options: readonly ImportMappingOption[],
  name: string,
): ImportChoice {
  const separator = value.indexOf(":");
  if (separator === -1) return { display_name: name };
  const kind = value.slice(0, separator);
  const id = value.slice(separator + 1);
  const option = options.find((candidate) => candidate.id === id);
  if (!option) return { display_name: name };
  if (kind === "member") return { member_id: option.id, display_name: option.display_name };
  if (kind === "account") return { user_id: option.id, display_name: option.display_name };
  return { display_name: name };
}

/** Folds case and accents so "Marta" and "Mártá" are the same name. */
function folded(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

/** Exact matches first, members before accounts, then similar names. */
export function rankedOptions(
  name: string,
  options: readonly ImportMappingOption[],
): ImportMappingOption[] {
  const wanted = folded(name);
  const score = (option: ImportMappingOption): [number, number, number] => {
    const other = folded(option.display_name);
    return [
      other === wanted ? 1 : 0,
      option.kind === "member" ? 1 : 0,
      other.includes(wanted) || wanted.includes(other) ? 1 : 0,
    ];
  };
  return [...options].sort((left, right) => {
    const [leftExact, leftMember, leftSimilar] = score(left);
    const [rightExact, rightMember, rightSimilar] = score(right);
    return (
      rightExact - leftExact ||
      rightMember - leftMember ||
      rightSimilar - leftSimilar ||
      left.display_name.localeCompare(right.display_name)
    );
  });
}

/**
 * The commit's mapping payload, mirroring the panel's wizard: an id for a
 * member that already exists, and a name (with its account, if any) for one the
 * import creates inside its own transaction.
 */
export function importChoicesToPayload(
  choices: Record<string, ImportChoice>,
): ImportPayload {
  const mapping: Record<string, string> = {};
  const newMembers: NonNullable<ImportPayload["newMembers"]> = [];
  for (const [name, choice] of Object.entries(choices)) {
    if (choice.member_id) {
      mapping[name] = choice.member_id;
      continue;
    }
    newMembers.push({
      name,
      ...(choice.display_name && choice.display_name !== name
        ? { displayName: choice.display_name }
        : {}),
      ...(choice.user_id ? { userId: choice.user_id } : {}),
    });
  }
  return {
    ...(Object.keys(mapping).length > 0 ? { mapping } : {}),
    ...(newMembers.length > 0 ? { newMembers } : {}),
  };
}

/** Stable identity of one commit body: the file plus the mapping. */
export function importFingerprint(
  csv: string,
  choices: Record<string, ImportChoice>,
): string {
  const mapping = Object.keys(choices)
    .sort((left, right) => left.localeCompare(right))
    .map((name) => [name, choices[name] ?? null] as const);
  return JSON.stringify({ csv, mapping });
}

export interface ImportCommitKeyState {
  fingerprint: string;
  key: string;
}

/**
 * Keeps one idempotency key per body: confirming twice sends the same key and
 * the domain answers the retry with the stored result, so nothing duplicates.
 * A new file or mapping starts a new key.
 */
export function importCommitKey(
  previous: ImportCommitKeyState | null,
  fingerprint: string,
  makeKey: () => string,
): ImportCommitKeyState {
  if (previous !== null && previous.fingerprint === fingerprint) return previous;
  return { fingerprint, key: makeKey() };
}
