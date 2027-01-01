import test from "node:test";
import assert from "node:assert/strict";
import { parseConfig, type RawConfig } from "../src/config.ts";
import { dateRange, demoSeries } from "../src/data.ts";
import { assetNames, refresh } from "../src/generate.ts";
import { renderSvg } from "../src/render.ts";

const series = demoSeries(dateRange("2027-01-02", 14));
const settings = (raw: RawConfig = {}) => parseConfig({ theme: "paper", duration: "1", timezone: "Asia/Kolkata", ...raw });
const NIGHT = new Date("2027-01-01T18:37:20Z"), MORNING = new Date("2027-01-02T00:37:00Z");

/** Publishes with one configuration, then refreshes with another, six hours later. */
async function twice(raw: RawConfig, next: { raw?: RawConfig; series?: typeof series } = {}) {
  const config = settings(raw);
  const first = await refresh(series, config, () => null, NIGHT);
  const files = new Map(first.assets.map(({ name, data }) => [name, Buffer.from(data) as Uint8Array]));
  return { files, second: await refresh(next.series ?? series, settings({ ...raw, ...next.raw }), (name) => files.get(name) ?? null, MORNING) };
}

test("the image shows when it was refreshed, in the chosen time zone", async () => {
  const { files } = await twice({ format: "svg" });
  const svg = Buffer.from(files.get("commitcity-paper.svg")!).toString();
  assert.match(svg, />Updated Jan 2, 00:07 GMT\+5:30</);
  assert.match(svg, /data-refreshed="2027-01-01T18:37Z"/);
  assert.match(renderSvg(series, "paper", "sqrt", 1, { refreshed: { at: "2027-01-01T18:37Z", timeZone: "UTC" } }), />Updated Jan 1, 18:37 UTC</);
  assert.doesNotMatch(renderSvg(series, "paper"), /Updated|data-refreshed/);
});

test("same days, counts and settings keep every published byte", async () => {
  for (const format of ["svg", "both", "gif"]) {
    const { files, second } = await twice({ format, ...(format === "svg" ? {} : { animation: "true" }) });
    assert.equal(second.changed, false, format);
    assert.deepEqual(second.assets.map((a) => a.name), assetNames(settings({ format })));
    for (const { name, data } of second.assets) assert.ok(Buffer.from(data).equals(files.get(name)!), name);
  }
});

test("a new day, a new commit or a new setting publishes a new time", async () => {
  const more = structuredClone(series);
  more.days.at(-1)!.commits++;
  const tomorrow = { ...series, days: [...series.days.slice(1), { date: "2027-01-03", commits: 0 }] };
  for (const next of [{ series: more }, { series: tomorrow }, { raw: { timezone: "UTC" } }, { raw: { scale: "linear" } }]) {
    const { second } = await twice({ format: "svg" }, next);
    assert.equal(second.changed, true);
    assert.match(String(second.assets[0]!.data), /data-refreshed="2027-01-02T00:37Z"/);
  }
  // The SVG cannot show this one; only the GIF differs.
  assert.equal((await twice({ animation: "true" }, { raw: { hold: "15" } })).second.changed, true);
});

test("a missing or unreadable published file is replaced", async () => {
  const config = settings({ format: "svg", theme: "auto" });
  const { assets } = await refresh(series, config, () => null, NIGHT);
  const partly = await refresh(series, config, (name) => name.includes("paper") ? null : Buffer.from(assets[0]!.data), MORNING);
  assert.equal(partly.changed, true);
  const odd = await refresh(series, config, () => Buffer.from('<svg data-refreshed="2027-99-99T99:99Z">'), MORNING);
  assert.equal(odd.changed, true);
});
