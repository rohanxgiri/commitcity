import test from "node:test";
import assert from "node:assert/strict";
import { dateRange, demoSeries } from "../src/data.ts";
import { encodeAnimation, type Pixels } from "../src/frames.ts";

const series = demoSeries(dateRange("2026-12-31", 3));
/** A tiny stand-in rasterizer whose pixels depend on the drawing. */
const pixels = (svg: string): Pixels => {
  const rgba = new Uint8Array(8 * 8 * 4).fill(255);
  for (let i = 0; i < 64; i++) rgba[i * 4] = svg.charCodeAt((svg.length * (i + 1)) >> 7) & 0xf0;
  return { width: 8, height: 8, rgba };
};

test("frames drawn in parallel, finishing out of order, give the same bytes", async () => {
  const one = await encodeAnimation(series, "graphite", "sqrt", { seconds: 1 }, {}, pixels);
  let running = 0, most = 0, calls = 0;
  const parallel = await encodeAnimation(series, "graphite", "sqrt", { seconds: 1 }, {}, async (svg) => {
    most = Math.max(most, ++running);
    await new Promise((done) => setTimeout(done, calls++ % 2 ? 1 : 8));
    running--;
    return pixels(svg);
  }, { lookahead: 4 });
  assert.deepEqual(parallel, one);
  assert.equal(most, 4);
});

test("a failed frame fails the animation", async () => {
  let calls = 0;
  await assert.rejects(encodeAnimation(series, "graphite", "sqrt", { seconds: 1 }, {}, async (svg) => {
    if (++calls > 8) throw new Error("no memory");
    return pixels(svg);
  }, { lookahead: 4 }), /no memory/);
});
