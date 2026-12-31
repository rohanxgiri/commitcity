import test from "node:test";
import assert from "node:assert/strict";
import { clientKey, RateLimiter, TtlCache } from "../lib/limits.ts";

test("cache expires entries and evicts the least recently used", () => {
  let now = 0;
  const cache = new TtlCache<number>(2, () => now);
  cache.set("a", 1, 100); cache.set("b", 2, 100);
  assert.equal(cache.get("a"), 1);
  cache.set("c", 3, 100);
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), 1);
  now = 100;
  assert.equal(cache.get("a"), undefined);
});

test("limiter allows the quota, says how long to wait, then resets", () => {
  let now = 0;
  const limiter = new RateLimiter(2, 60_000, () => now);
  now = 60_000;
  assert.deepEqual([limiter.take("a"), limiter.take("a")], [0, 0]);
  now = 90_000;
  assert.equal(limiter.take("a"), 30);
  assert.equal(limiter.take("b"), 0);
  now = 120_000;
  assert.equal(limiter.take("a"), 0);
});

test("visitors are identified by headers only the platform sets", () => {
  const key = (h: Record<string, string>) => clientKey(new Headers(h));
  assert.equal(key({ "x-vercel-forwarded-for": "203.0.113.7" }), "203.0.113.7");
  assert.equal(key({ "x-forwarded-for": "1.2.3.4" }), "unknown");
  assert.equal(key({ "x-real-ip": "2001:db8:1:2:aaaa::1" }), key({ "x-real-ip": "2001:db8:1:2:bbbb:0:0:9" }));
  assert.notEqual(key({ "x-real-ip": "2001:db8:1:2::1" }), key({ "x-real-ip": "2001:db8:1:3::1" }));
  assert.equal(key({ "x-real-ip": "2001:db8::1" }), "2001:db8:0:0::/64");
});
