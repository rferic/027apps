/**
 * Name-field capitalization shared by the panel and the PWA: uppercases the
 * first letter of every word and leaves the rest untouched, so acronyms and
 * mixed-case names the user typed stay as typed (`IBERDROLA`, `BBVA`). Words
 * start at the beginning, after whitespace or after a hyphen, and accents are
 * preserved (`águeda` → `Águeda`, `maría-josé` → `María-José`).
 *
 * Trims the value, matching the existing name validation.
 */
export function capitalizeName(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "") return "";
  let result = "";
  let startOfWord = true;
  for (const char of trimmed) {
    if (isWordSeparator(char)) {
      result += char;
      startOfWord = true;
      continue;
    }
    if (startOfWord && isLetter(char)) {
      result += char.toUpperCase();
      startOfWord = false;
      continue;
    }
    result += char;
    if (isLetter(char)) startOfWord = false;
  }
  return result;
}

function isWordSeparator(char: string): boolean {
  return char === "-" || /\s/u.test(char);
}

function isLetter(char: string): boolean {
  return /\p{L}/u.test(char);
}
