import test from "node:test";
import assert from "node:assert/strict";
import { horizon, latestAnywhere, resolveRange, type Range } from "../lib/range.ts";

const TODAY = "2027-01-01";
const span = (range: Range, today = TODAY) => { const d = resolveRange(range, today); return [d[0], d.at(-1), d.length]; };

test("presets end today, across new year", () => {
  assert.deepEqual(span({ kind: "days", days: 14 }), ["2026-12-19", TODAY, 14]);
  assert.deepEqual(span({ kind: "days", days: 90 }), ["2026-10-04", TODAY, 90]);
  assert.throws(() => resolveRange({ kind: "days", days: 365 as 90 }, TODAY), /14, 30, 60, 90/);
});

test("months have their real length and the current one stops today", () => {
  assert.deepEqual(span({ kind: "month", month: "2026-12" }), ["2026-12-01", "2026-12-31", 31]);
  assert.deepEqual(span({ kind: "month", month: "2026-11" }), ["2026-11-01", "2026-11-30", 30]);
  assert.deepEqual(span({ kind: "month", month: "2024-02" }), ["2024-02-01", "2024-02-29", 29]);
  assert.deepEqual(span({ kind: "month", month: "2026-02" }), ["2026-02-01", "2026-02-28", 28]);
  assert.deepEqual(span({ kind: "month", month: "2027-01" }), [TODAY, TODAY, 1]);
  assert.throws(() => resolveRange({ kind: "month", month: "2027-02" }, TODAY), /not started/);
  assert.throws(() => resolveRange({ kind: "month", month: "2026-13" }, TODAY), /valid month/);
  assert.throws(() => resolveRange({ kind: "month", month: "2007-12" }, TODAY), /2008/);
});

test("custom dates are inclusive and validated", () => {
  const custom = (from: string, to: string) => ({ kind: "custom", from, to }) as const;
  assert.deepEqual(span(custom("2026-12-10", "2026-12-25")), ["2026-12-10", "2026-12-25", 16]);
  assert.deepEqual(span(custom("2024-02-28", "2024-03-01")), ["2024-02-28", "2024-03-01", 3]);
  assert.deepEqual(span(custom(TODAY, TODAY)), [TODAY, TODAY, 1]);
  assert.equal(span(custom("2026-10-04", TODAY))[2], 90);
  assert.throws(() => resolveRange(custom("2026-10-03", TODAY), TODAY), /91 days/);
  assert.throws(() => resolveRange(custom("2026-12-25", "2026-12-10"), TODAY), /on or before/);
  assert.throws(() => resolveRange(custom("2026-12-25", "2027-01-02"), TODAY), /after today/);
  assert.throws(() => resolveRange(custom("2026-02-29", "2026-03-01"), TODAY), /valid start date/);
  assert.throws(() => resolveRange(custom("2026-12-01", ""), TODAY), /valid end date/);
});

test("links made where tomorrow has begun open everywhere, and nothing later does", () => {
  assert.equal(latestAnywhere(Date.parse("2026-12-31T09:59:59Z")), "2026-12-31");
  assert.equal(latestAnywhere(Date.parse("2026-12-31T10:00:00Z")), "2027-01-01");
  const link = { kind: "custom", from: "2026-12-30", to: "2027-01-02" } as const;
  assert.equal(horizon(link, TODAY), "2027-01-02");
  assert.equal(resolveRange(link, horizon(link, TODAY)).at(-1), "2027-01-02");
  // A month that began elsewhere shows its first day; the current one never runs past today.
  const january = { kind: "month", month: "2027-01" } as const;
  assert.deepEqual(span(january, horizon(january, "2026-12-31")), [TODAY, TODAY, 1]);
  assert.deepEqual(span(january, horizon(january, "2027-01-20")), [TODAY, "2027-01-20", 20]);
  assert.equal(horizon({ kind: "days", days: 30 }, TODAY), TODAY);
});
