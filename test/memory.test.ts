import test from "node:test";
import assert from "node:assert/strict";
import { rasterize } from "../src/animation.ts";

test("rendering many large frames does not exhaust WebAssembly memory", async () => {
  // 260 frames of 27 MB each: 7 GB in total, beyond the 4 GB a leak could ever reach.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2600" height="2600"><rect width="9" height="9"/></svg>';
  for (let i = 0; i < 260; i++) assert.equal((await rasterize(svg, "graphite", 1)).width, 2600);
});
