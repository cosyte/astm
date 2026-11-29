/**
 * The ASTM date/time value: `YYYYMMDDHHMMSS`, precision-preserving, no timezone.
 *
 * ASTM timestamps are a run of digits, most-significant first, truncated at
 * whatever precision the instrument reports. There is **no timezone field**:
 * the value is local to the instrument and this parser never assumes UTC. A
 * date-only value (`YYYYMMDD`) is a normal, complete value at day precision:
 * **not** an error and never zero-filled into a fake time.
 */

/**
 * The calendar components of a date: the one `DateParts` shape `@cosyte/dates` defines, shared by
 * every Cosyte parser, so a value read here is passed to that package's conversions as it is.
 *
 * Every value is a `number` and `month` is **spec-native 1 to 12**, never the JS `Date` 0 to 11. A
 * component a value did not state is **absent**: the key is not present at all, rather than present
 * and `undefined`. The year is four digits as stated (`50` is the year 50, not 1950), and sub-second
 * digits are kept as `fraction`.
 *
 * `fraction` and `offsetMinutes` are **never populated by this package**: an ASTM timestamp carries
 * no timezone, and this parser keeps no fractional-second component (any digits past the seconds
 * stay in {@link AstmDate.raw}). They are declared so that code written over two Cosyte parsers
 * reads one shape.
 *
 * @example
 * ```ts
 * import type { DateParts } from "@cosyte/astm";
 * const collected: DateParts = { year: 2024, month: 3, day: 15 };
 * ```
 */
export interface DateParts {
  /** Four-digit calendar year, exactly as stated (`50` is the year 50, not 1950). */
  readonly year?: number;
  /** Calendar month, **1 to 12**, as the standard states it. */
  readonly month?: number;
  /** Day of month, 1 to 31. */
  readonly day?: number;
  /** Hour of day, 0 to 23. */
  readonly hour?: number;
  /** Minute of hour, 0 to 59. */
  readonly minute?: number;
  /** Second of minute, 0 to 59. */
  readonly second?: number;
  /** Sub-second digits. Never populated here: this parser keeps no fractional second. */
  readonly fraction?: number;
  /** Signed minutes east of UTC. Never populated here: ASTM states no offset. */
  readonly offsetMinutes?: number;
}

/** The precision to which an {@link AstmDate} is populated. */
export type AstmDatePrecision = "year" | "month" | "day" | "hour" | "minute" | "second";

/**
 * A parsed ASTM date/time. Immutable plain data; the populated fields extend
 * exactly as far as {@link AstmDate.precision}. Absent components are left
 * `undefined` rather than defaulted, so a consumer can tell "midnight" from
 * "no time given". No timezone is modeled: the value is instrument-local.
 *
 * It is a {@link DateParts}, so it is passed to `@cosyte/dates` as it is: `toISO(date)` renders it
 * at the precision it states, and `validateParts(date)` refuses a component out of calendar range
 * (month 13, February 30) that this lenient reader keeps as written. Its other keys (`raw`,
 * `precision`, `truncated`) are not part of that shape, and `@cosyte/dates` reads past them.
 *
 * @example
 * ```ts
 * import { parseAstmDate } from "@cosyte/astm";
 * const d = parseAstmDate("20240315");
 * d?.precision; // "day"
 * d?.hour;      // undefined  (not 0)
 * ```
 */
export interface AstmDate extends DateParts {
  /** The raw digit string as it appeared on the wire. */
  readonly raw: string;
  /** Four-digit calendar year: always present, because every ASTM timestamp opens with one. */
  readonly year: number;
  readonly month?: number;
  readonly day?: number;
  readonly hour?: number;
  readonly minute?: number;
  readonly second?: number;
  /** How far the components are populated. */
  readonly precision: AstmDatePrecision;
  /**
   * `true` when the digit run does **not** align to a whole-component boundary: an odd number of
   * digits that cuts a two-digit component (month/day/hour/minute/second) in half (lengths 5, 7, 9,
   * 11, 13). The full run is preserved in {@link AstmDate.raw} and the structured value is truncated
   * to the last **complete** component: the dangling digit is **never zero-filled into a fabricated
   * time**. Absent (never `false`) for a clean value. A caller surfaces this as a value-free
   * `ASTM_RECORD_PARTIAL_TIMESTAMP` warning.
   */
  readonly truncated?: true;
}

/**
 * Parse an ASTM `YYYYMMDDHHMMSS` value, preserving whatever precision is
 * present. Returns `undefined` for a value that is not a usable timestamp (fewer
 * than four leading digits for the year, or non-digit content): a caller keeps
 * the raw field text either way, so nothing is lost. A partial value is parsed,
 * never rejected.
 *
 * Extra trailing digits beyond seconds (fractional seconds some vendors append)
 * are ignored for the structured value; the full input remains in {@link AstmDate.raw}.
 *
 * @param raw - The raw field text.
 * @returns The parsed date, or `undefined` when it is not a timestamp.
 * @example
 * ```ts
 * import { parseAstmDate } from "@cosyte/astm";
 * parseAstmDate("20240315093000")?.precision; // "second"
 * parseAstmDate("202403")?.precision;          // "month"
 * ```
 */
export function parseAstmDate(raw: string): AstmDate | undefined {
  const s = raw.trim();
  if (!/^\d{4,}$/u.test(s)) return undefined;

  const year = Number(s.slice(0, 4));
  // An odd length below the full 14 digits cuts a two-digit component in half: the value is
  // truncated mid-component. The raw run is preserved verbatim; the dangling digit is dropped from
  // the structured value rather than zero-filled into a fabricated time, and the flag lets a caller
  // warn. Extra digits beyond 14 (fractional seconds some vendors append) are not "truncated".
  const truncated = s.length < 14 && s.length % 2 === 1;
  // The keys are set one at a time in the order a reader sees them (`raw`, `year`, `truncated` when
  // it holds, each component present, then `precision`), with no partial object spread in.
  const date: DateUnderConstruction = { raw: s, year };
  if (truncated) date.truncated = true;

  if (s.length < 6) return withPrecision(date, "year");
  date.month = Number(s.slice(4, 6));
  if (s.length < 8) return withPrecision(date, "month");
  date.day = Number(s.slice(6, 8));
  if (s.length < 10) return withPrecision(date, "day");
  date.hour = Number(s.slice(8, 10));
  if (s.length < 12) return withPrecision(date, "hour");
  date.minute = Number(s.slice(10, 12));
  if (s.length < 14) return withPrecision(date, "minute");
  date.second = Number(s.slice(12, 14));
  return withPrecision(date, "second");
}

/** An {@link AstmDate} with its keys still being set, `precision` last. */
type DateUnderConstruction = { -readonly [K in keyof AstmDate]?: AstmDate[K] } & {
  raw: string;
  year: number;
};

/** Set the last key of a date under construction, its precision, and return the date. */
function withPrecision(date: DateUnderConstruction, precision: AstmDatePrecision): AstmDate {
  date.precision = precision;
  return date as AstmDate;
}

/**
 * Render an {@link AstmDate} as an ISO-8601-*like* string truncated to its
 * precision, with **no** `Z` and **no** offset: because ASTM carries no
 * timezone and appending one would fabricate information. A consumer that knows
 * the instrument's zone can attach it; this function never assumes UTC.
 *
 * @param d - The date to render.
 * @returns e.g. `"2024-03-15T09:30"` (minute precision) or `"2024-03"` (month).
 * @example
 * ```ts
 * import { astmDateToLocalISO, parseAstmDate } from "@cosyte/astm";
 * astmDateToLocalISO(parseAstmDate("20240315")!); // "2024-03-15"
 * ```
 * @deprecated Convert with `toISO` from `@cosyte/dates`, which an {@link AstmDate} can be passed to
 *   as it is and which refuses a date that is not on the calendar. This function is removed in the
 *   next minor release.
 */
export function astmDateToLocalISO(d: AstmDate): string {
  const p2 = (n: number): string => String(n).padStart(2, "0");
  let out = String(d.year).padStart(4, "0");
  if (d.month !== undefined) out += `-${p2(d.month)}`;
  if (d.day !== undefined) out += `-${p2(d.day)}`;
  if (d.hour !== undefined) out += `T${p2(d.hour)}`;
  if (d.minute !== undefined) out += `:${p2(d.minute)}`;
  if (d.second !== undefined) out += `:${p2(d.second)}`;
  return out;
}
