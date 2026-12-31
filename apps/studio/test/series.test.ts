import test from "node:test";
import assert from "node:assert/strict";
import { dateRange, dateSpan, demoSeries } from "../../../src/data.ts";
import { demoFor, longestStreak, seriesFromResponse } from "../lib/series.ts";

test("demo data is labelled, matches the engine's example and stays put when the range changes", () => {
  const month = dateRange("2026-12-31", 30);
  const demo = demoFor(month);
  assert.equal(demo.source, "demo");
  assert.equal(demo.username, "demo");
  assert.deepEqual(demo.days, demoSeries(month).days);
  const wide = new Map(demoFor(dateRange("2026-12-31", 90)).days.map((d) => [d.date, d.commits]));
  for (const day of demo.days) assert.equal(wide.get(day.date), day.commits);
});

test("a response must hold exactly the requested days", () => {
  const dates = dateSpan("2026-12-30", "2026-12-31");
  const body = { username: "x", note: "public repositories", days: [{ date: dates[0], commits: 0 }, { date: dates[1], commits: 3 }] };
  const series = seriesFromResponse(body, dates);
  assert.equal(series.source, "github");
  assert.deepEqual(series.days.map((d) => d.commits), [0, 3]);
  for (const bad of [
    null, {}, { ...body, days: body.days.slice(1) }, { ...body, username: 1 },
    { ...body, days: [{ date: "2026-01-01", commits: 1 }, body.days[1]] },
    { ...body, days: [{ date: dates[0], commits: -1 }, body.days[1]] },
  ]) assert.throws(() => seriesFromResponse(bad, dates));
});

test("longest streak", () => {
  const days = (counts: number[]) => dateRange("2026-12-31", counts.length).map((date, i) => ({ date, commits: counts[i]! }));
  assert.equal(longestStreak(days([1, 2, 0, 1, 1, 1, 0])), 3);
  assert.equal(longestStreak(days([0, 0])), 0);
});
