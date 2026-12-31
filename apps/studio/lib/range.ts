import { dateRange, dateSpan, MAX_DAYS, monthSpan, parseDate } from "../../../src/data.ts";

export const PRESETS = [14, 30, 60, 90] as const;
export type Preset = (typeof PRESETS)[number];

export type Range =
  | { kind: "days"; days: Preset }
  | { kind: "month"; month: string }
  | { kind: "custom"; from: string; to: string };

/** GitHub opened to the public in 2008, so earlier dates can only be mistakes. */
export const EARLIEST = "2008-01-01";

export const isPreset = (n: number): n is Preset => (PRESETS as readonly number[]).includes(n);

/** Validates any range and lists its dates, both ends included. Errors are written for the visitor. */
export function resolveRange(range: Range, today: string): string[] {
  if (range.kind === "days") {
    if (!isPreset(range.days)) throw new Error(`Choose ${PRESETS.join(", ")} days.`);
    return dateRange(today, range.days);
  }
  let from: string, to: string;
  if (range.kind === "month") {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(range.month)) throw new Error("Choose a valid month.");
    if (range.month > today.slice(0, 7)) throw new Error("That month has not started yet.");
    ({ from, to } = monthSpan(range.month));
    // The current month runs up to today: future days have no data and must not look like zeros.
    if (to > today) to = today;
  } else {
    ({ from, to } = range);
    for (const [name, date] of [["start", from], ["end", to]] as const) {
      try { parseDate(date); } catch { throw new Error(`Enter a valid ${name} date.`); }
    }
    if (from > to) throw new Error("The start date must be on or before the end date.");
    if (to > today) throw new Error("Dates after today (UTC) have no data yet.");
  }
  if (from < EARLIEST) throw new Error("Choose dates from January 2008 onwards.");
  const days = (parseDate(to) - parseDate(from)) / 86_400_000 + 1;
  if (days > MAX_DAYS) throw new Error(`That is ${days} days. A skyline covers at most ${MAX_DAYS}.`);
  return dateSpan(from, to);
}

export function formatDate(date: string, style: "long" | "short" = "long"): string {
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
    month: style === "long" ? "long" : "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

export const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2026, i, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }));
