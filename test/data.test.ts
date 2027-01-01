import test from "node:test";
import assert from "node:assert/strict";
import { checkTimeZone, dateRange, dateSpan, monthSpan, normalizeDaily, parseDate, metrics, refreshedAt, todayIn, todayUtc } from "../src/data.ts";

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

test("date spans include both ends, across leap days and new year", () => {
  assert.deepEqual(dateSpan("2028-02-28", "2028-03-01"), ["2028-02-28", "2028-02-29", "2028-03-01"]);
  assert.deepEqual(dateSpan("2026-02-28", "2026-03-01"), ["2026-02-28", "2026-03-01"]);
  assert.deepEqual(dateSpan("2026-12-31", "2027-01-01"), ["2026-12-31", "2027-01-01"]);
  assert.deepEqual(dateSpan("2026-12-31", "2026-12-31"), ["2026-12-31"]);
  assert.equal(dateSpan("2026-10-03", "2026-12-31").length, 90);
  assert.throws(() => dateSpan("2026-10-02", "2026-12-31"), /at most 90/);
  assert.throws(() => dateSpan("2026-12-31", "2026-12-30"), /must not be after/);
  assert.throws(() => dateSpan("2026-02-29", "2026-03-01"), /Invalid date/);
});

test("month spans follow each month's real length", () => {
  assert.deepEqual(monthSpan("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(monthSpan("2026-02").to, "2026-02-28");
  assert.equal(monthSpan("2028-02").to, "2028-02-29");
  assert.equal(monthSpan("2000-02").to, "2000-02-29");
  assert.equal(monthSpan("2026-04").to, "2026-04-30");
  assert.throws(() => monthSpan("2026-13"), /Invalid date/);
});

test("today depends on the time zone, on both sides of UTC and across daylight saving", () => {
  const at = (timeZone: string, iso: string) => todayIn(timeZone, new Date(iso));
  // Kolkata's midnight is 18:30 UTC.
  assert.equal(at("Asia/Kolkata", "2026-12-31T18:29:59Z"), "2026-12-31");
  assert.equal(at("Asia/Kolkata", "2026-12-31T18:30:00Z"), "2027-01-01");
  assert.equal(at("UTC", "2026-12-31T23:59:59Z"), "2026-12-31");
  assert.equal(at("UTC", "2027-01-01T00:00:00Z"), "2027-01-01");
  assert.equal(at("Pacific/Kiritimati", "2026-12-31T10:00:00Z"), "2027-01-01"); // UTC+14
  assert.equal(at("Pacific/Pago_Pago", "2027-01-01T10:59:59Z"), "2026-12-31"); // UTC-11
  assert.equal(at("Asia/Kolkata", "2028-02-28T18:30:00Z"), "2028-02-29"); // leap day
  assert.equal(at("Asia/Kolkata", "2027-02-28T18:30:00Z"), "2027-03-01");
  assert.equal(at("America/New_York", "2026-07-01T03:59:00Z"), "2026-06-30"); // summer: UTC-4
  assert.equal(at("America/New_York", "2026-12-01T04:59:00Z"), "2026-11-30"); // winter: UTC-5
  for (const bad of ["Mars/Base", "", "+05:30", "Asia/Kolkata\n"]) assert.throws(() => checkTimeZone(bad), /Invalid timezone/);
});

test("over 800 local midnights the window moves by exactly one day and always ends today", () => {
  for (const [timeZone, hour] of [["UTC", "00:00"], ["Asia/Kolkata", "18:30"]] as const) {
    let previous = dateRange(todayIn(timeZone, new Date(Date.parse(`2026-12-01T${hour}:00Z`) - 1000)), 30);
    for (let i = 0; i < 800; i++) { // two new years and the 2028 leap day
      const midnight = Date.parse(`2026-12-01T${hour}:00Z`) + i * 86_400_000;
      const window = dateRange(todayIn(timeZone, new Date(midnight)), 30);
      assert.equal(new Set(window).size, 30);
      assert.deepEqual(window.slice(0, -1), previous.slice(1), "drops the oldest day, adds one on the right");
      assert.deepEqual(dateRange(todayIn(timeZone, new Date(midnight + 86_399_000)), 30), window, "stays put until midnight");
      previous = window;
    }
  }
});

test("a day without commits still gets its place at the end", () => {
  const dates = dateRange("2027-01-02", 30);
  const days = normalizeDaily(dates, [{ date: "2027-01-01", commits: 4 }], true);
  assert.equal(days.length, 30);
  assert.deepEqual(days.slice(-2), [{ date: "2027-01-01", commits: 4 }, { date: "2027-01-02", commits: 0 }]);
});

test("refresh times are kept to the minute", () => {
  assert.deepEqual(refreshedAt(new Date("2027-01-01T19:07:42.123Z"), "Asia/Kolkata"), { at: "2027-01-01T19:07Z", timeZone: "Asia/Kolkata" });
});
