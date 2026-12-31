import test from "node:test";
import assert from "node:assert/strict";
import { dateRange, normalizeDaily, parseDate, metrics, todayUtc } from "../src/data.ts";

test("UTC calendar is inclusive and crosses leap days and years", () => {
  assert.deepEqual(dateRange("2024-03-01", 3), ["2024-02-28", "2024-02-29", "2024-03-01"]);
  assert.deepEqual(dateRange("2026-03-01", 2), ["2026-02-28", "2026-03-01"]);
  assert.deepEqual(dateRange("2100-03-01", 2), ["2100-02-28", "2100-03-01"]); // century, not a leap year
  assert.deepEqual(dateRange("2027-01-01", 2), ["2026-12-31", "2027-01-01"]);
  for (const bad of ["2026-02-29", "2026-13-01", "26-01-01", ""]) assert.throws(() => parseDate(bad));
  for (const days of [0, 91, 1.5, NaN]) assert.throws(() => dateRange("2026-12-31", days));
});

test("the window rolls: tomorrow drops the oldest day and adds one", () => {
  const today = dateRange("2026-12-31", 30), tomorrow = dateRange("2027-01-01", 30);
  assert.deepEqual(tomorrow.slice(0, -1), today.slice(1));
  assert.equal(new Set(tomorrow).size, 30);
});

test("today is the UTC date regardless of local offset", () => {
  assert.equal(todayUtc(new Date("2026-12-31T23:30:00-05:00")), "2027-01-01");
});

test("daily normalization sums duplicates, fills zero days and rejects bad rows", () => {
  const dates = ["2026-12-29", "2026-12-30", "2026-12-31"];
  const days = normalizeDaily(dates, [{ date: dates[2]!, commits: 2 }, { date: dates[2]!, commits: 3 }], true);
  assert.deepEqual(days.map((d) => d.commits), [0, 0, 5]);
  assert.equal(metrics(days).active, 1);
  for (const commits of [-1, 1.5, NaN, "3" as any]) assert.throws(() => normalizeDaily(dates, [{ date: dates[0]!, commits }]));
  assert.throws(() => normalizeDaily(dates, [{ date: "2026-12-01", commits: 8 }], true), /outside/);
  assert.throws(() => normalizeDaily(dates, [null as any]), /object/);
});
