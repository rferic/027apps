/**
 * Deterministic cell readers for tabular statements (spec §6.6).
 *
 * Money is always signed minor units, dates are ISO calendar days and nothing
 * here uses the machine locale or time zone. A value that cannot be read
 * unambiguously returns `null`; the caller turns that into a row error instead
 * of guessing.
 */

export type CellValue = string | number | boolean | null;

export const DATE_FORMAT_CANDIDATES = [
  "dd/MM/yyyy",
  "yyyy-MM-dd",
  "dd-MM-yyyy",
  "dd.MM.yyyy",
  "yyyy/MM/dd",
  "dd/MM/yy",
  "MM/dd/yyyy",
] as const;

const TWO_DIGIT_YEAR = 69;
const MS_PER_DAY = 86_400_000;

export function cellText(value: CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export function cellNumber(value: CellValue): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  if (text === "") return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function isoDate(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function yearValue(raw: string): number | null {
  const year = Number(raw);
  if (!Number.isInteger(year)) return null;
  if (raw.length === 2) return year <= TWO_DIGIT_YEAR ? 2000 + year : 1900 + year;
  return year;
}

function parsePattern(text: string, pattern: RegExp, order: "dmy" | "mdy" | "ymd"): string | null {
  const match = pattern.exec(text);
  if (!match) return null;
  if (order === "ymd") {
    return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
  }
  const day = Number(order === "dmy" ? match[1] : match[2]);
  const month = Number(order === "dmy" ? match[2] : match[1]);
  const year = yearValue(match[3]!);
  if (year === null) return null;
  return isoDate(year, month, day);
}

/**
 * Reads one calendar date in the profile's format. A trailing time is ignored
 * (banks append it); a date that does not exist is `null`, never shifted.
 */
export function parseDateText(raw: string, format: string): string | null {
  let text = raw.trim();
  if (text === "") return null;
  const timeSeparator = text.search(/[ T]\d{1,2}:\d{2}/);
  if (timeSeparator > 0) text = text.slice(0, timeSeparator).trim();

  if (format === "yyyy-MM-dd" || format === "ISO") {
    return parsePattern(text, /^(\d{4})-(\d{1,2})-(\d{1,2})$/, "ymd");
  }
  if (format === "yyyy/MM/dd") {
    return parsePattern(text, /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, "ymd");
  }
  if (format === "MM/dd/yyyy") {
    return parsePattern(text, /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/, "mdy");
  }
  if (format === "dd/MM/yy") {
    return parsePattern(text, /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/, "dmy");
  }
  if (format === "dd-MM-yyyy") {
    return parsePattern(text, /^(\d{1,2})-(\d{1,2})-(\d{2,4})$/, "dmy");
  }
  if (format === "dd.MM.yyyy") {
    return parsePattern(text, /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/, "dmy");
  }
  // dd/MM/yyyy and d/M/yyyy share the same pattern.
  return parsePattern(text, /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/, "dmy");
}

/**
 * Excel stores dates as days from its epoch. Serial 60 is the fake 1900-02-29,
 * so the epoch shifts for earlier serials; the 1904 system starts on its own day.
 */
export function excelSerialToIso(serial: number, date1904 = false): string | null {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  const days = Math.floor(serial);
  const base = date1904 ? Date.UTC(1904, 0, 1) : days < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
  const date = new Date(base + days * MS_PER_DAY);
  return isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function parseDateValue(value: CellValue, format: string, date1904 = false): string | null {
  if (typeof value === "number") return excelSerialToIso(value, date1904);
  return parseDateText(cellText(value), format);
}

/**
 * Detects a date format from the file's own values. Slash dates that parse as
 * both dd/MM and MM/dd are reported ambiguous and resolved as dd/MM (the
 * product's default), so the review can lower confidence instead of guessing
 * silently.
 */
export function detectDateFormat(values: CellValue[]): { format: string; ambiguous: boolean } | null {
  const nonEmpty = values.filter((value) => cellText(value).trim() !== "");
  if (nonEmpty.length === 0) return null;
  const strings = nonEmpty.filter((value) => typeof value !== "number");
  if (strings.length === 0) return { format: "dd/MM/yyyy", ambiguous: false };
  const texts = strings
    .map(cellText)
    .map((text) => text.trim())
    .filter((text) =>
      DATE_FORMAT_CANDIDATES.some((format) => parseDateText(text, format) !== null),
    );
  if (texts.length === 0) return null;

  let best: { format: string; matches: number } | null = null;
  for (const format of DATE_FORMAT_CANDIDATES) {
    const matches = texts.filter((text) => parseDateText(text, format) !== null).length;
    if (matches > 0 && (best === null || matches > best.matches)) {
      best = { format, matches };
    }
  }
  if (best === null) return null;

  const ddmm = parseAll(texts, "dd/MM/yyyy");
  const mmdd = parseAll(texts, "MM/dd/yyyy");
  return { format: best.format, ambiguous: ddmm && mmdd };
}

function parseAll(texts: string[], format: string): boolean {
  return texts.every((text) => parseDateText(text, format) !== null);
}

function stripCurrency(text: string): string {
  return text
    .replace(/[€$£]/g, "")
    .replace(/EUR(?:OS?)?|USD|GBP|CHF|JPY/gi, "")
    .replace(/\s+/g, "");
}

/**
 * Parses a money cell into signed minor units. The profile fixes which
 * character is the decimal separator; the other can only appear in groups of
 * three. A malformed grouping, a third decimal or an unknown sign is `null`.
 */
export function parseAmountText(raw: string, decimal: "," | "."): number | null {
  let text = raw.trim();
  if (text === "" || text === "-" || text === "—") return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  text = stripCurrency(text);
  if (text === "") return null;

  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1);
  } else if (text.startsWith("+")) {
    text = text.slice(1);
  }
  if (text.endsWith("-")) {
    negative = !negative;
    text = text.slice(0, -1);
  } else if (text.endsWith("+")) {
    text = text.slice(0, -1);
  }
  if (text === "" || /[+-]/.test(text)) return null;

  const groupSeparator = decimal === "," ? "." : ",";
  const escapedGroup = groupSeparator === "." ? "\\." : ",";
  const escapedDecimal = decimal === "." ? "\\." : ",";
  const grouped = new RegExp(
    `^\\d{1,3}(?:${escapedGroup}\\d{3})+(?:${escapedDecimal}\\d{1,2})?$`,
  );
  const plain = new RegExp(`^\\d+(?:${escapedDecimal}\\d{1,2})?$`);
  if (text.includes(groupSeparator)) {
    if (!grouped.test(text)) return null;
  } else if (!plain.test(text)) {
    return null;
  }

  const withoutGroups = text.split(groupSeparator).join("");
  const normalized = decimal === "," ? withoutGroups.replace(",", ".") : withoutGroups;
  const [integerPart, fractionPart = ""] = normalized.split(".");
  if (fractionPart.length > 2) return null;
  const cents = Number(integerPart) * 100 + Number(fractionPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

export function parseAmountValue(value: CellValue, decimal: "," | "."): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    const cents = Math.round(value * 100);
    if (!Number.isSafeInteger(cents)) return null;
    if (Math.abs(value * 100 - cents) > 1e-6) return null;
    return cents;
  }
  if (typeof value !== "string") return null;
  return parseAmountText(value, decimal);
}

/**
 * Detects the decimal separator the file uses. Values carrying both separators
 * settle it by position; a single separator is read as decimal when it has one
 * or two trailing digits, otherwise as a thousands group. Conflicting evidence
 * is `null` (the caller asks for a manual profile).
 */
export function detectAmountDecimal(
  values: CellValue[],
  delimiter: "," | ";" | "\t" | null,
): { decimal: "," | "."; ambiguous: boolean } | null {
  const texts = values
    .map(cellText)
    .map((text) =>
      stripCurrency(text)
        .replace(/^\((.*)\)$/, "$1")
        .replace(/^[+-]/, "")
        .replace(/[+-]$/, ""),
    )
    .filter((text) => text !== "" && /\d/.test(text));
  if (texts.length === 0) {
    return { decimal: delimiter === ";" || delimiter === "\t" ? "," : ".", ambiguous: false };
  }

  const styles = new Set<"," | ".">();
  let ambiguous = false;
  for (const text of texts) {
    const comma = text.lastIndexOf(",");
    const dot = text.lastIndexOf(".");
    if (comma >= 0 && dot >= 0) {
      styles.add(comma > dot ? "," : ".");
      continue;
    }
    if (comma >= 0) {
      const tail = text.slice(comma + 1);
      if (tail.length <= 2) styles.add(",");
      else if (tail.length === 3) {
        // A lone group of three after a comma is a thousands group in an
        // English export; money practically never carries three decimals.
        ambiguous = true;
        styles.add(".");
      } else return null;
    }
    if (dot >= 0) {
      const tail = text.slice(dot + 1);
      if (tail.length <= 2) styles.add(".");
      else if (tail.length === 3 && dot > 0) {
        // Same reasoning mirrored: a lone "1.234" is one thousand two hundred
        // thirty-four in a Spanish export, so the decimal is a comma.
        ambiguous = true;
        styles.add(",");
      } else return null;
    }
  }
  if (styles.size === 0) {
    return { decimal: delimiter === "," ? "." : ",", ambiguous: false };
  }
  if (styles.size !== 1) return null;
  return { decimal: [...styles][0]!, ambiguous };
}

const CURRENCY_NAMES: Readonly<Record<string, string>> = {
  "€": "EUR",
  $: "USD",
  "£": "GBP",
  EURO: "EUR",
  EUROS: "EUR",
  DOLAR: "USD",
  DOLARES: "USD",
  POUND: "GBP",
  LIBRA: "GBP",
};

export function normalizeCurrency(raw: string): string | null {
  const text = raw.trim();
  if (text === "") return null;
  const named = CURRENCY_NAMES[text.toUpperCase()];
  if (named) return named;
  const upper = text.toUpperCase();
  return /^[A-Z]{3}$/.test(upper) ? upper : null;
}
