/**
 * Shared DST case table (spec §5.6, T03/T05). The TS unit tests and the future
 * Android JVM tests read this same table: normal times, spring gaps, autumn
 * overlaps, half-hour offsets, UTC date boundaries and zone changes.
 */
import raw from "./dst-cases.json";

export type DstCaseKind = "normal" | "gap" | "overlap" | "zone";

export interface DstCase {
  name: string;
  kind: DstCaseKind;
  date: string;
  time: string;
  tz: string;
  expected: string;
}

export const DST_CASES: readonly DstCase[] = raw as DstCase[];
