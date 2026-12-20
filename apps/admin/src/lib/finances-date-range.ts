/**
 * Pure helpers of the calendar date-range picker shared by the Finances
 * filters. Months and calendar cells are handled in UTC calendar days so a
 * daylight-saving change never shifts a selected date.
 */
export interface DateRangeValue {
  from: string;
  to: string;
}

export interface MonthCursor {
  year: number;
  month: number;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function monthOfIso(iso: string, fallback: Date = new Date()): MonthCursor {
  const match = ISO_DATE.exec(iso);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    if (month >= 0 && month <= 11) return { year, month };
  }
  return { year: fallback.getFullYear(), month: fallback.getMonth() };
}

export function shiftMonth(cursor: MonthCursor, delta: number): MonthCursor {
  const total = cursor.year * 12 + cursor.month + delta;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
}

export function isoFromParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Monday-first 6×7 calendar grid; blank leading/trailing cells are null. */
export function calendarCells(cursor: MonthCursor): Array<string | null> {
  const first = new Date(Date.UTC(cursor.year, cursor.month, 1));
  const daysInMonth = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const cells: Array<string | null> = [];
  for (let index = 0; index < mondayOffset; index += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(isoFromParts(cursor.year, cursor.month, day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/**
 * Click semantics of a range calendar: the first click starts a new range, the
 * second completes it (swapping when the earlier day is clicked second), and a
 * click after a complete range starts another one.
 */
export function pickDateRange(current: DateRangeValue, iso: string): DateRangeValue {
  if (!current.from || (current.from && current.to)) {
    return { from: iso, to: "" };
  }
  if (iso < current.from) return { from: iso, to: current.from };
  return { from: current.from, to: iso };
}

/** Whether a date sits on either selected endpoint. */
export function isRangeEdge(value: DateRangeValue, iso: string): boolean {
  return value.from === iso || value.to === iso;
}

/** Whether a date lies strictly between the selected endpoints. */
export function isInRange(value: DateRangeValue, iso: string): boolean {
  return Boolean(value.from && value.to && iso > value.from && iso < value.to);
}
