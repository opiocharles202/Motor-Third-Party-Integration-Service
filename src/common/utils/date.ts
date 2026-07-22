/**
 * Minimal timezone-aware date helpers built on the platform `Intl` API —
 * deliberately avoids pulling in a date library for what amounts to three
 * small, well-defined operations.
 */

/** Formats `date` as `YYYY-MM-DD` in the given IANA timezone. */
export function formatDateInTimeZone(date: Date, timeZone: string): string {
  // The 'en-CA' locale renders dates as YYYY-MM-DD, so no manual reordering is needed.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Returns the calendar date (`YYYY-MM-DD`) that is "yesterday" relative to
 * `now`, as observed in `timeZone`. Used to compute the nightly sync window:
 * the job runs at midnight and should pull the day that just ended.
 */
export function getYesterdayDateString(
  timeZone: string,
  now: Date = new Date(),
): string {
  const todayStr = formatDateInTimeZone(now, timeZone);
  // Treat the calendar date as a UTC-midnight instant purely as a computation
  // device — timezone conversion already happened above, so no DST/offset
  // ambiguity is introduced by subtracting exactly one day in milliseconds.
  const todayAsUtcMidnight = new Date(`${todayStr}T00:00:00.000Z`);
  const yesterdayAsUtcMidnight = new Date(
    todayAsUtcMidnight.getTime() - 24 * 60 * 60 * 1000,
  );
  return yesterdayAsUtcMidnight.toISOString().slice(0, 10);
}
