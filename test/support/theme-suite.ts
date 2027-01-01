import test from "node:test";
import assert from "node:assert/strict";
import { rasterize, renderGif } from "../../src/animation.ts";
import { dateRange, demoSeries, type Series } from "../../src/data.ts";
import { layout } from "../../src/layout.ts";
import { renderSvg } from "../../src/render.ts";
import type { ThemeName } from "../../src/themes.ts";
import { decode } from "./gif-decoder.ts";

const series = (counts: number[]): Series => ({
  username: "demo", source: "demo", days: dateRange("2026-12-31", counts.length).map((date, i) => ({ date, commits: counts[i]! })),
});

/** Slow pixel checks. Each theme calls this from its own file, so they run in parallel. */
export function themeSuite(theme: ThemeName): void {
  test(`pixels: ${theme} building tops match their value and stay in their plot`, async () => {
    for (const [counts, scale] of [[demoSeries(dateRange("2026-12-31", 30)).days.map((d) => d.commits), "sqrt"], [Array(30).fill(7) as number[], "sqrt"], [[100, 60, 33, 9, 1], "linear"]] as const) {
      const data = series([...counts]), svg = renderSvg(data, theme, scale), l = layout(data.days, scale);
      const empty = svg.replace(/<g clip-path="url\(#row0\)">[\s\S]*?<\/g><\/g>(?=<path d="M46)/, "");
      assert.notEqual(empty, svg);
      const zoom = 4, a = await rasterize(svg, theme, zoom), b = await rasterize(empty, theme, zoom);
      const inked = (x: number, y: number) => { const i = (y * a.width + x) * 4; return Math.abs(a.rgba[i]! - b.rgba[i]!) + Math.abs(a.rgba[i + 1]! - b.rgba[i + 1]!) > 24; };
      const half = l.step / 2;
      for (const plot of l.buildings) {
        let top = Infinity, min = Infinity, max = -Infinity;
        for (let x = Math.ceil((plot.center - half) * zoom); x < (plot.center + half) * zoom; x++) {
          for (let y = 60 * zoom; y < (plot.base - 1) * zoom; y++) if (inked(x, y)) { top = Math.min(top, y); min = Math.min(min, x); max = Math.max(max, x); }
        }
        if (plot.commits === 0) { assert.ok(plot.base - top / zoom <= 14, "park stays low"); continue; }
        if (plot.height > 3) assert.ok(Math.abs(plot.base - top / zoom - plot.height) <= 1.6, `${plot.date} (${plot.commits}): drawn ${plot.base - top / zoom}, expected ${plot.height}`);
        assert.ok(min / zoom >= plot.x - 2.1 && max / zoom <= plot.x + plot.width + 2.1, `${plot.date} leaves its plot`);
      }
    }
  });

  test(`${theme} animation lasts as configured, starts and ends on the static image`, async () => {
    const demo = demoSeries(dateRange("2026-12-31", 14));
    const timing = { seconds: 1, hold: 2 };
    const gif = await renderGif(demo, theme, "sqrt", timing);
    const out = decode(gif), still = await rasterize(renderSvg(demo, theme), theme);
    assert.equal(out.loops, true);
    assert.equal(out.delays[0], 5, "a one-frame poster comes first");
    assert.equal(out.delays.reduce((a, b) => a + b, 0), 5 + 100 + 200);
    assert.deepEqual(out.first, out.canvas, "the first frame is the finished city");
    assert.deepEqual([out.width, out.height], [still.width, still.height]);
    let far = 0;
    for (let i = 0; i < still.rgba.length; i += 4) {
      if (still.rgba[i + 3]! < 255) continue;
      if ([0, 1, 2].some((c) => Math.abs(out.canvas[i + c]! - still.rgba[i + c]!) > 40)) far++;
    }
    assert.ok(far / (still.rgba.length / 4) < 0.0005, `${far} pixels differ from the static image`);
    assert.deepEqual(await renderGif(demo, theme, "sqrt", timing), gif, "deterministic");
    assert.ok(gif.length < 400_000);
  });
}
