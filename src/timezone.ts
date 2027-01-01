/** Milliseconds in one minute */
export const MINUTE_MILLIS = 60_000;
/** Milliseconds in one hour */
export const HOUR_MILLIS = 3_600_000;
/** Milliseconds in one 24-hour day */
export const DAY_MILLIS = 86_400_000;

/**
 * Returns midnight UTC on a calendar date, as epoch milliseconds.
 * @param month counting January as 0
 */
export function utcDayMillis(year: number, month: number, day: number): number {
  // Date.UTC() is faster, but reads the years 0-99 as 1900-1999
  return year >= 0 && year <= 99
    ? new Date(0).setUTCFullYear(year, month, day)
    : Date.UTC(year, month, day);
}

/** Building a formatter costs far more than using one, so keep one per zone. */
const formatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'longOffset',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/**
 * Checks that a time zone exists. This is cheap once the zone has been used.
 * @throws {RangeError} if the time zone is unknown
 */
export function checkTimeZone(timeZone: string): void {
  getFormatter(timeZone);
}

/** `GMT`, `GMT-05:00`, or for historical local mean time `GMT-04:56:02` */
const OFFSET_PATTERN = /GMT(?:([+-])(\d\d):(\d\d)(?::(\d\d))?)?$/;

/**
 * Returns the UTC offset, in milliseconds, in effect in a time zone at a
 * given moment. Positive values are east of Greenwich.
 *
 * This asks `Intl` about the named zone, so the time zone of the process or
 * browser plays no part.
 * @param timeZone IANA time zone identifier, such as `America/New_York`
 * @param epochMillis the moment, as epoch milliseconds
 * @throws {RangeError} if the time zone is unknown or `epochMillis` is not a valid time
 */
export function timeZoneOffset(timeZone: string, epochMillis: number): number {
  const formatted = getFormatter(timeZone).format(epochMillis);
  const match = OFFSET_PATTERN.exec(formatted);
  if (!match) {
    throw new Error(`Cannot read a UTC offset from "${formatted}"`);
  }
  const [, sign, hours = 0, minutes = 0, seconds = 0] = match;
  const offset =
    Number(hours) * HOUR_MILLIS +
    Number(minutes) * MINUTE_MILLIS +
    Number(seconds) * 1000;
  return sign === '-' ? -offset : offset;
}

/**
 * Converts a wall-clock time in a time zone to epoch milliseconds.
 *
 * A time that occurs twice, when clocks go back, resolves to the first
 * occurrence. A time that is skipped, when clocks go forward, moves later by
 * the length of the gap. These are the rules of `java.time.ZonedDateTime`.
 * @param timeZone IANA time zone identifier
 * @param wallMillis the wall-clock time, encoded as if it were UTC
 */
export function wallTimeToEpochMillis(
  timeZone: string,
  wallMillis: number
): number {
  // No offset reaches 24 hours, so these fall on either side of the wall time
  // and see the offsets before and after any transition close to it.
  const before = timeZoneOffset(timeZone, wallMillis - DAY_MILLIS);
  const after = timeZoneOffset(timeZone, wallMillis + DAY_MILLIS);
  const earlier = wallMillis - before;
  if (before === after || timeZoneOffset(timeZone, earlier) === before) {
    return earlier;
  }
  const later = wallMillis - after;
  return timeZoneOffset(timeZone, later) === after ? later : earlier;
}
