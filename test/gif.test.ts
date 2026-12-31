import test from "node:test";
import assert from "node:assert/strict";
import { buildPalette, GifEncoder } from "../src/gif.ts";
import { decode } from "./support/gif-decoder.ts";

test("encoder round-trips noise through every code width and table reset", () => {
  let state = 1;
  const random = () => (state = Math.imul(state, 48271) >>> 0) >>> 8;
  for (const [w, h, colors] of [[1, 1, 1], [16, 16, 2], [37, 91, 7], [160, 140, 250]] as const) {
    const shades = Array.from({ length: colors }, () => random() & 0xffffff);
    const frames = [0, 1, 2].map(() => {
      const rgba = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) { const c = shades[random() % colors]!; rgba.set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4); }
      return rgba;
    });
    const encoder = new GifEncoder(w, h, buildPalette(frames));
    for (const rgba of frames) encoder.add({ rgba, delay: 5 });
    assert.deepEqual(decode(encoder.finish()).canvas, frames[2]);
  }
});

test("identical frames merge into one longer delay", () => {
  const rgba = new Uint8Array(16).fill(255), encoder = new GifEncoder(2, 2, [0xffffff]);
  for (let i = 0; i < 4; i++) encoder.add({ rgba, delay: 5 });
  assert.deepEqual(decode(encoder.finish()).delays, [20]);
});
