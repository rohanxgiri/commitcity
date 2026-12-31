import { dateRange, demoSeries, normalizeDaily, parseDate, type Day, type Series } from "../../../src/data.ts";

const DAY_MS = 86_400_000;
const CYCLE = demoSeries(dateRange("2026-12-31", 30)).days;
const START = parseDate(CYCLE[0]!.date) / DAY_MS;

/** The engine's demo pattern pinned to the calendar, so a day keeps its count when the range changes. */
export function demoFor(dates: string[]): Series {
  const days = dates.map((date) => {
    const offset = parseDate(date) / DAY_MS - START;
    return { date, commits: CYCLE[((offset % 30) + 30) % 30]!.commits };
  });
  return { username: "demo", source: "demo", days };
}

/** Rejects anything that is not exactly the days asked for. */
export function seriesFromResponse(body: unknown, dates: string[]): Series {
  const { username, note, days } = (body ?? {}) as { username?: unknown; note?: unknown; days?: unknown };
  if (typeof username !== "string" || !Array.isArray(days) || days.length !== dates.length) {
    throw new Error("Unexpected response.");
  }
  return {
    username, source: "github", days: normalizeDaily(dates, days as Day[], true),
    ...(typeof note === "string" ? { note } : {}),
  };
}

export function longestStreak(days: Day[]): number {
  let best = 0, run = 0;
  for (const day of days) { run = day.commits > 0 ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

export const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
