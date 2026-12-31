import test from "node:test";
import assert from "node:assert/strict";
import { dateRange } from "../src/data.ts";
import { aggregateCollection, fetchGitHub, GitHubError } from "../src/github.ts";

const TOKEN = "fake-token-value";
const dates = dateRange("2026-12-31", 4);
type Node = [day: string, count: number];
const group = (name: string, nodes: Node[], { isPrivate = false, more = false } = {}) => ({
  repository: { nameWithOwner: name, isPrivate },
  contributions: { pageInfo: { hasNextPage: more }, nodes: nodes.map(([d, n]) => ({ occurredAt: d + "T08:00:00Z", commitCount: n })) },
});
const sum = (groups: any[]) => groups.flatMap((g) => g.contributions.nodes).reduce((n: number, x: any) => n + x.commitCount, 0);
const collection = (groups: any[], total = sum(groups), restricted = false) => ({
  totalCommitContributions: total, commitContributionsByRepository: groups, hasAnyRestrictedContributions: restricted,
});
const reply = (c: unknown) => Response.json({ data: { user: { login: "Example", contributionsCollection: c } } });
/** Serves the queued responses in order; a function entry may throw. */
function server(...queue: (() => Response)[]) {
  const calls: any[] = [], waits: number[] = [];
  const request = (async (_url: unknown, init: any) => { calls.push(init); return queue[Math.min(calls.length, queue.length) - 1]!(); }) as typeof fetch;
  return { calls, waits, options: { request, sleep: async (ms: number) => { waits.push(ms); } } };
}

test("aggregates commits per day across repositories and applies exclusions", () => {
  const c = collection([group("u/one", [["2026-12-31", 2]]), group("u/two", [["2026-12-31", 15], ["2026-12-29", 1]])]);
  assert.deepEqual(aggregateCollection(c, dates).map((d) => d.commits), [0, 1, 0, 17]);
  assert.deepEqual(aggregateCollection(c, dates, { excludeRepos: ["U/TWO"] }).map((d) => d.commits), [0, 0, 0, 2]);
});

test("private repositories are left out unless opted in", () => {
  const c = collection([group("u/open", [["2026-12-30", 3]]), group("u/secret", [["2026-12-30", 40]], { isPrivate: true })]);
  assert.equal(aggregateCollection(c, dates)[2]!.commits, 3);
  assert.equal(aggregateCollection(c, dates, { includePrivate: true })[2]!.commits, 43);
});

test("missing visibility is an error, never assumed public", () => {
  const g: any = group("u/x", [["2026-12-30", 3]]);
  delete g.repository.isPrivate;
  assert.throws(() => aggregateCollection(collection([g]), dates), /malformed/);
});

test("invalid and incomplete collections are refused without leaking figures", () => {
  assert.throws(() => aggregateCollection(null, dates), /valid/);
  assert.throws(() => aggregateCollection({ totalCommitContributions: -1, commitContributionsByRepository: [] }, dates), /valid/);
  assert.throws(() => aggregateCollection(collection([group("u/x", [["2026-11-01", 1]])]), dates), /outside/);
  assert.throws(() => aggregateCollection(collection([group("u/x", [["2026-12-31", 1.5]])], 2), dates), /invalid commit entry/);
  assert.throws(() => aggregateCollection(collection([group("u/x", [["2026-12-31", 2]], { more: true })]), dates), /incomplete/);
  assert.throws(() => aggregateCollection(collection([group("u/hidden", [["2026-12-31", 2]])], 9876), dates),
    (e: Error) => /coverage mismatch/.test(e.message) && !/9876|hidden/.test(e.message));
});

test("request covers whole UTC days and sends the token only in the header", async () => {
  const s = server(() => reply(collection([group("u/x", [["2026-12-31", 50]])])));
  const series = await fetchGitHub("Example", dates, TOKEN, s.options);
  const { variables, query } = JSON.parse(s.calls[0].body);
  assert.equal(variables.from, "2026-12-28T00:00:00Z");
  assert.equal(variables.to, "2026-12-31T23:59:59Z");
  assert.doesNotMatch(query, /totalContributions|contributionCalendar|issue|pullRequest/i);
  assert.equal(s.calls[0].headers.Authorization, "Bearer " + TOKEN);
  assert.ok(!s.calls[0].body.includes(TOKEN));
  assert.deepEqual(series.days.map((d) => d.commits), [0, 0, 0, 50]);
  assert.equal(series.note, "public repositories");
});

test("a window over the repository limit is split until it is complete", async () => {
  const all: Node[] = [["2026-12-28", 1], ["2026-12-29", 2], ["2026-12-30", 3], ["2026-12-31", 4]];
  let calls = 0;
  const request = (async (_: unknown, init: any) => {
    calls++;
    const { from, to } = JSON.parse(init.body).variables;
    const inside = all.filter(([d]) => d >= from.slice(0, 10) && d <= to.slice(0, 10));
    // Pretend the API can itemise at most two entries per query but always knows the total.
    return reply(collection(inside.slice(0, 2).map((n, i) => group("u/r" + i, [n])), inside.reduce((n, x) => n + x[1], 0)));
  }) as typeof fetch;
  const series = await fetchGitHub("Example", dates, TOKEN, { request });
  assert.deepEqual(series.days.map((d) => d.commits), [1, 2, 3, 4]);
  assert.equal(calls, 3);
});

test("a single day that stays incomplete fails instead of drawing a partial graph", async () => {
  const s = server(() => reply(collection([], 5)));
  await assert.rejects(fetchGitHub("Example", dates, TOKEN, s.options), /coverage mismatch/);
  assert.equal(s.calls.length, 3); // 4 days, 2 days, 1 day
});

test("authentication and permission failures do not retry or leak the token", async () => {
  const cases: [() => Response, RegExp][] = [
    [() => new Response(`{"message":"Bad credentials ${TOKEN}"}`, { status: 401 }), /401/],
    [() => new Response("{}", { status: 403 }), /403/],
    [() => Response.json({ errors: [{ type: "NOT_FOUND", message: "x" }], data: { user: null } }), /not found/],
    [() => Response.json({ errors: [{ type: "FORBIDDEN", message: "secret-org " + TOKEN }], data: { user: {} } }), /FORBIDDEN/],
    [() => Response.json({ data: { user: null } }), /not returned/],
  ];
  for (const [response, pattern] of cases) {
    const s = server(response);
    await assert.rejects(fetchGitHub("Example", dates, TOKEN, s.options),
      (e: Error) => pattern.test(e.message) && !e.message.includes(TOKEN) && !e.message.includes("secret-org"));
    assert.equal(s.calls.length, 1);
  }
  await assert.rejects(fetchGitHub("Example", dates, " "), /GITHUB_TOKEN/);
  await assert.rejects(fetchGitHub("no spaces", dates, TOKEN), /login/);
});

test("transient failures retry with backoff, then recover", async () => {
  const good = () => reply(collection([]));
  const s = server(
    () => { throw new TypeError("network"); },
    () => new Response("<html>502</html>", { status: 502 }),
    () => { throw new DOMException("slow", "TimeoutError"); },
    good,
  );
  const series = await fetchGitHub("Example", dates, TOKEN, s.options);
  assert.ok(series.days.every((d) => d.commits === 0));
  assert.deepEqual(s.waits, [1000, 2000, 4000]);
});

test("persistent failures give up with the cause", async () => {
  const cases: [() => Response, RegExp][] = [
    [() => new Response("", { status: 503 }), /503.*4 attempts/],
    [() => { throw new DOMException("slow", "TimeoutError"); }, /timed out/],
    [() => new Response("not json"), /not JSON/],
  ];
  for (const [response, pattern] of cases) {
    const s = server(response);
    await assert.rejects(fetchGitHub("Example", dates, TOKEN, s.options), pattern);
    assert.equal(s.calls.length, 4);
  }
});

test("rate limits honour Retry-After, and long resets fail at once", async () => {
  const short = server(() => new Response("{}", { status: 429, headers: { "retry-after": "7" } }), () => reply(collection([])));
  await fetchGitHub("Example", dates, TOKEN, short.options);
  assert.deepEqual(short.waits, [7000]);

  const reset = String(Math.floor(Date.now() / 1000) + 3000);
  const long = server(() => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset } }));
  await assert.rejects(fetchGitHub("Example", dates, TOKEN, long.options), /rate limit/);
  assert.equal(long.calls.length, 1);
});

test("private mode discloses itself and warns about contributions it cannot see", async () => {
  const warnings: string[] = [];
  const s = server(() => reply(collection([], 0, true)));
  const series = await fetchGitHub("Example", dates, TOKEN, { ...s.options, includePrivate: true, excludeRepos: ["a/b"], warn: (m) => warnings.push(m) });
  assert.equal(series.note, "public + private, some excluded");
  assert.equal(warnings.length, 1);
});

test("failures carry stable codes and callers can tighten the bounds", async () => {
  const code = (expected: string) => (e: unknown) => e instanceof GitHubError && e.code === expected;
  const http = (status: number, headers = {}) => () => new Response("{}", { status, headers });
  const fail = (s: ReturnType<typeof server>, extra = {}) => fetchGitHub("Example", dates, TOKEN, { ...s.options, ...extra });
  await assert.rejects(fail(server(http(401))), code("unauthorized"));
  await assert.rejects(fail(server(http(403))), code("forbidden"));
  await assert.rejects(fail(server(() => Response.json({ errors: [{ type: "NOT_FOUND" }] }))), code("not_found"));
  await assert.rejects(fail(server(() => { throw new DOMException("x", "TimeoutError"); })), code("timeout"));

  const down = server(http(502));
  await assert.rejects(fail(down, { attempts: 2 }), code("unavailable"));
  assert.equal(down.calls.length, 2);
  const limited = server(http(429, { "retry-after": "10" }));
  await assert.rejects(fail(limited, { maxWaitMs: 2000 }), code("rate_limited"));
  assert.equal(limited.calls.length, 1);
  // Every window claims more pages, so splitting would continue down to single days.
  const busy = server(() => reply(collection([group("u/x", [], { more: true })])));
  await assert.rejects(fail(busy, { maxRequests: 2 }), code("incomplete"));
  assert.equal(busy.calls.length, 2);
});
