import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../src/architecture.ts";
import { dateRange, demoSeries, type Series } from "../src/data.ts";
import { axisTicks, constructionProgress, groundProgress, layout, lightingProgress, scaledHeight, type Scale } from "../src/layout.ts";
import { renderSvg } from "../src/render.ts";
import { themes, type ThemeName } from "../src/themes.ts";

const names = Object.keys(themes) as ThemeName[];
const scales: Scale[] = ["sqrt", "linear"];
const series = (counts: number[]): Series => ({
  username: "demo", source: "demo", days: dateRange("2026-12-31", counts.length).map((date, i) => ({ date, commits: counts[i]! })),
});
const datasets: Record<string, number[]> = {
  outlier: [50, 2, 15], hundred: [100, 1, 0], zero: Array(30).fill(0), identical: Array(30).fill(7),
  huge: Array.from({ length: 31 }, (_, i) => (i % 4 ? 12345 + i : 9_999_999)), sparse: Array.from({ length: 90 }, (_, i) => (i === 40 ? 1 : 0)),
};

test("square-root and linear scales follow H = Hmax * f(c / cmax)", () => {
  assert.deepEqual([50, 2, 0].map((n) => scaledHeight(n, 50, 150, "sqrt")), [150, 30, 0]);
  assert.ok(Math.abs(scaledHeight(15, 50, 150, "sqrt") - 150 * Math.sqrt(0.3)) < 1e-9);
  assert.equal(scaledHeight(2, 50, 150, "linear"), 6);
  const l = layout(series([50, 2, 15]).days, "sqrt");
  assert.equal(l.buildings[0]!.height, l.plotHeight);
});

test("equal counts have equal heights; plots never overlap or leave the chart", () => {
  const sets = [...Object.values(datasets), ...[1, 14, 30, 31, 32, 60, 90].map((n) => demoSeries(dateRange("2026-12-31", n)).days.map((d) => d.commits))];
  for (const counts of sets) for (const scale of scales) {
    const l = layout(series(counts).days, scale), seen = new Map<number, number>();
    assert.equal(l.buildings.length, counts.length);
    for (const b of l.buildings) {
      assert.equal(seen.get(b.commits) ?? b.height, b.height);
      seen.set(b.commits, b.height);
      assert.ok(b.x >= l.left && b.x + b.width <= l.width - l.right && b.height <= l.plotHeight);
      const next = l.buildings[b.i + 1];
      if (next?.row === b.row) assert.ok(next.x - (b.x + b.width) >= 3, "gap between plots");
    }
    for (let i = 1; i < l.rows.length; i++) assert.ok(l.rows[i]!.base - l.plotHeight > l.rows[i - 1]!.base + 36, "rows clear the labels above");
  }
});

test("axis shows the true maximum and readable steps", () => {
  assert.deepEqual(axisTicks(0, 172, "sqrt"), [0]);
  assert.deepEqual(axisTicks(1, 172, "sqrt"), [0, 1]);
  for (const max of [2, 7, 50, 100, 9_999_999]) for (const scale of scales) {
    const ticks = axisTicks(max, 172, scale);
    assert.equal(ticks[0], 0);
    assert.equal(ticks.at(-1), max);
    assert.ok(ticks.every(Number.isInteger));
  }
});

test("height decides the building class; zero days are parks", () => {
  assert.equal(classify(0, 172, 0, 1), "park");
  for (let seed = 0; seed < 9; seed++) {
    assert.equal(classify(10, 172, 1, seed), "house");
    assert.equal(classify(172, 172, 1, seed), "skyscraper");
    assert.notEqual(classify(1, 172, 1, seed), "park");
  }
});

test("every theme and scale renders deterministic, labelled, escaped SVG", () => {
  const demo = { ...demoSeries(dateRange("2026-12-31", 30)), username: "a<&\"" };
  const seen = new Set<string>();
  for (const theme of names) for (const scale of scales) {
    const svg = renderSvg(demo, theme, scale);
    assert.equal(svg, renderSvg(structuredClone(demo), theme, scale));
    seen.add(svg);
    assert.match(svg, scale === "sqrt" ? /SQUARE-ROOT SCALE/ : /LINEAR SCALE/);
    assert.match(svg, /Demo data/);
    assert.match(svg, /a&lt;&amp;&quot;/);
    assert.match(svg, /2026-12-31: 4/);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity|<script|<animate|https?:\/\/(?!www\.w3\.org)/);
    // One count label per day, with the exact value.
    const base = layout(demo.days, scale).rows[0]!.base;
    const labels = [...svg.matchAll(new RegExp(`y="${base + 17}" text-anchor="middle"[^>]*>(\\d+)<`, "g"))].map((m) => Number(m[1]));
    assert.deepEqual(labels, demo.days.map((d) => d.commits));
  }
  assert.equal(seen.size, 6);
});

test("extreme datasets render in every theme", () => {
  for (const [name, counts] of Object.entries(datasets)) for (const theme of names) for (const scale of scales) {
    const svg = renderSvg(series(counts), theme, scale);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity|="-?\d+(\.\d+)?e/, name);
    assert.doesNotMatch(svg, /(width|height|r)="-|[hv]-?\d*\.?\d*v-/, name + " has no inverted shapes");
  }
});

test("counts and statistics can be hidden", () => {
  const demo = demoSeries(dateRange("2026-12-31", 30));
  const full = renderSvg(demo, "graphite"), bare = renderSvg(demo, "graphite", "sqrt", 1, { showCounts: false, showStats: false });
  assert.match(full, /PEAK DAY/);
  assert.doesNotMatch(bare, /PEAK DAY/);
  assert.ok((full.match(/<text/g) ?? []).length - (bare.match(/<text/g) ?? []).length === 30 + 6);
});

test("a range across new year shows both years", () => {
  assert.match(renderSvg({ ...demoSeries(dateRange("2027-01-02", 14)) }, "paper"), /Dec 20, 2026 – Jan 2, 2027/);
});

test("construction is ordered, monotone and finishes exactly", () => {
  for (const count of [1, 14, 30, 90]) for (let i = 0; i < count; i++) {
    for (const f of [constructionProgress, lightingProgress]) {
      assert.equal(f(i, count, 0), 0);
      assert.equal(f(i, count, 1), 1);
      let previous = 0;
      for (let p = 0; p <= 1; p += 0.05) {
        const now = f(i, count, p);
        assert.ok(now >= previous);
        if (i > 0) assert.ok(f(i - 1, count, p) >= now, "left before right");
        previous = now;
      }
    }
  }
  assert.ok(groundProgress(0.05) > 0 && constructionProgress(0, 30, 0.05) === 0, "ground before buildings");
  const demo = demoSeries(dateRange("2026-12-31", 30));
  assert.equal(renderSvg(demo, "paper", "sqrt", 0.98), renderSvg(demo, "paper"), "city has settled before the last frame");
});

test("the compact drawing is narrower, keeps every day and the same proportions", () => {
  const series = demoSeries(dateRange("2026-12-31", 90));
  const wide = layout(series.days, "sqrt"), narrow = layout(series.days, "sqrt", { compact: true });
  assert.equal(wide.width, 900);
  assert.equal(narrow.width, 400);
  assert.equal(narrow.buildings.length, 90);
  assert.ok(narrow.rows.length > wide.rows.length);
  assert.ok(narrow.buildings.every((b) => b.x >= 0 && b.x + b.width <= 400));
  narrow.buildings.forEach((b, i) => assert.ok(Math.abs(b.height / narrow.plotHeight - wide.buildings[i]!.height / wide.plotHeight) < 1e-9));
  assert.match(renderSvg(series, "paper", "sqrt", 1, { compact: true }), /viewBox="0 0 400 /);
});

test("an id prefix keeps inlined skylines apart and changes nothing else", () => {
  const series = demoSeries(dateRange("2026-12-31", 40));
  const plain = renderSvg(series, "graphite"), prefixed = renderSvg(series, "graphite", "sqrt", 1, { idPrefix: "a-" });
  const ids = [...prefixed.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(ids.length >= 4 && ids.every((id) => id.startsWith("a-")));
  assert.equal(prefixed.replaceAll("a-title", "title").replaceAll("a-desc", "desc").replaceAll("a-row", "row"), plain);
  assert.throws(() => renderSvg(series, "graphite", "sqrt", 1, { idPrefix: '"><script>' }), /id prefix/);
});
