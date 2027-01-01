export type Day = { date: string; commits: number };

export type Series = {
  username: string;
  days: Day[];
  source: "demo" | "file" | "github";
  /** Short disclosure shown next to the source, e.g. that private repositories are included. */
  note?: string;
};

export const MAX_DAYS = 90;
const DAY_MS = 86_400_000;

/** Parses a strict YYYY-MM-DD calendar date as UTC midnight. */
export function parseDate(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Expected YYYY-MM-DD: " + date);
  const ms = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) {
    throw new Error("Invalid date: " + date);
  }
  return ms;
}

export function todayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Returns an IANA time zone name such as Asia/Kolkata, or throws when it is not one. */
export function checkTimeZone(timeZone: string): string {
  try {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(timeZone)) throw new Error();
    new Intl.DateTimeFormat("en-US", { timeZone });
  } catch {
    throw new Error(`Invalid timezone: "${timeZone}". Use a name such as UTC, Asia/Kolkata or America/New_York.`);
  }
  return timeZone;
}

/**
 * The calendar date it is right now in a time zone.
 *
 * This only decides where a rolling window ends. It never moves commits between days: GitHub has
 * already filed each commit under the date written in the commit itself.
 */
export function todayIn(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, calendar: "gregory", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** When images were refreshed, to the minute, and the time zone to show it in. */
export type Refreshed = { at: string; timeZone: string };

export function refreshedAt(now: Date, timeZone: string): Refreshed {
  return { at: now.toISOString().slice(0, 16) + "Z", timeZone };
}

/** The `days` consecutive UTC dates ending on `end`, inclusive, oldest first. */
export function dateRange(end: string, days: number): string[] {
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    throw new Error(`Days must be an integer between 1 and ${MAX_DAYS}.`);
  }
  const endMs = parseDate(end);
  return Array.from({ length: days }, (_, i) =>
    new Date(endMs - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10));
}

/** Every date from `from` to `to`, both inclusive. */
export function dateSpan(from: string, to: string): string[] {
  const days = (parseDate(to) - parseDate(from)) / DAY_MS + 1;
  if (days < 1) throw new Error("The start date must not be after the end date.");
  if (days > MAX_DAYS) throw new Error(`A date range can cover at most ${MAX_DAYS} days.`);
  return dateRange(to, days);
}

/** First and last date of a calendar month given as YYYY-MM. */
export function monthSpan(month: string): { from: string; to: string } {
  const from = month + "-01";
  const start = new Date(parseDate(from));
  // Day 0 of the next month is the last day of this one, whatever its length.
  const to = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  return { from, to };
}

/** Sums rows per date and fills missing dates with zero. */
export function normalizeDaily(dates: string[], rows: Day[], rejectOutside = false): Day[] {
  const sums = new Map<string, number>(dates.map((date) => [date, 0]));
  for (const row of rows) {
    if (row === null || typeof row !== "object" || typeof row.date !== "string") {
      throw new Error("Each row must be an object with a date and a commit count.");
    }
    parseDate(row.date);
    if (!Number.isSafeInteger(row.commits) || row.commits < 0) {
      throw new Error("Commit count must be a non-negative safe integer.");
    }
    if (!sums.has(row.date)) {
      if (rejectOutside) throw new Error("Commit date outside requested range: " + row.date);
      continue;
    }
    const sum = sums.get(row.date)! + row.commits;
    if (!Number.isSafeInteger(sum)) throw new Error("Commit count overflow.");
    sums.set(row.date, sum);
  }
  return dates.map((date) => ({ date, commits: sums.get(date)! }));
}

const DEMO_PATTERN = [
  2, 6, 0, 15, 4, 50, 7, 3, 12, 5, 8, 2, 6, 4, 0, 1, 9, 3, 0, 11, 4, 6, 2, 3, 18, 1, 0, 5, 8, 4,
];

export function demoSeries(dates: string[], username = "demo"): Series {
  return {
    username,
    source: "demo",
    days: dates.map((date, i) => ({ date, commits: DEMO_PATTERN[i % DEMO_PATTERN.length]! })),
  };
}

export function metrics(days: Day[]) {
  return {
    total: days.reduce((sum, d) => sum + d.commits, 0),
    active: days.filter((d) => d.commits > 0).length,
    max: Math.max(0, ...days.map((d) => d.commits)),
  };
}
