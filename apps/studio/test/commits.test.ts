import test from "node:test";
import assert from "node:assert/strict";
import { createCommitsHandler, type HandlerOptions } from "../lib/commits.ts";
import type { TokenSource } from "../lib/github-app.ts";

const TOKEN = "ghs_secret-value";
const START = Date.UTC(2027, 0, 1, 12);
const URL_BASE = "https://studio.test/api/commits?";
const OK = "username=Octocat&from=2026-12-30&to=2026-12-31";

const github = (nodes: [string, number][] = [["2026-12-30", 3], ["2026-12-31", 5]], { isPrivate = false, total = NaN, more = false } = {}) =>
  Response.json({ data: { user: { login: "octocat", contributionsCollection: {
    hasAnyRestrictedContributions: false,
    totalCommitContributions: Number.isNaN(total) ? nodes.reduce((n, [, c]) => n + c, 0) : total,
    commitContributionsByRepository: [{
      repository: { nameWithOwner: "o/r", isPrivate },
      contributions: { pageInfo: { hasNextPage: more }, nodes: nodes.map(([d, c]) => ({ occurredAt: d + "T08:00:00Z", commitCount: c })) },
    }],
  } } } });

function setup(respond: (init: RequestInit) => Response | Promise<Response> = () => github(), extra: Partial<HandlerOptions> = {}) {
  const state = { now: START, calls: 0, resets: 0, logs: [] as string[] };
  const tokens: TokenSource = { get: async () => TOKEN, reset: () => { state.resets++; } };
  const handler = createCommitsHandler({
    tokens, now: () => state.now, sleep: async () => {}, log: (m) => state.logs.push(m),
    request: (async (_url: unknown, init: RequestInit) => { state.calls++; return respond(init); }) as unknown as typeof fetch, ...extra,
  });
  const get = (query = OK, headers: Record<string, string> = { "x-real-ip": "203.0.113.1" }) => handler(new Request(URL_BASE + query, { headers }));
  return { state, get };
}
const error = async (response: Response) => [response.status, (await response.json()).error];

test("returns public daily counts and never the token", async () => {
  const { get } = setup((init) => {
    assert.equal((init.headers as Record<string, string>).Authorization, "Bearer " + TOKEN);
    return github();
  });
  const response = await get();
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(text), {
    username: "octocat", note: "public repositories", days: [{ date: "2026-12-30", commits: 3 }, { date: "2026-12-31", commits: 5 }],
  });
  assert.doesNotMatch(text, /ghs_/);
  assert.match(response.headers.get("cache-control")!, /s-maxage=600/);
});

test("private repositories never count", async () => {
  const { get } = setup(() => github([["2026-12-31", 40]], { isPrivate: true }));
  assert.deepEqual((await (await get()).json()).days.map((d: { commits: number }) => d.commits), [0, 0]);
});

test("rejects malformed requests without contacting GitHub", async () => {
  const { get, state } = setup();
  for (const query of [
    "", "username=octocat", "username=-x&from=2026-12-30&to=2026-12-31", "username=a%2Fb&from=2026-12-30&to=2026-12-31",
    "username=octocat&from=2026-02-30&to=2026-03-01", "username=octocat&from=2026-12-31&to=2026-12-30",
    "username=octocat&from=2026-12-30&to=2027-01-03", "username=octocat&from=2026-01-01&to=2026-12-31",
    "username=octocat&from=2001-01-01&to=2001-01-02", OK + "&bust=1", OK + "&username=other",
  ]) assert.deepEqual(await error(await get(query)), [400, "invalid_request"], query);
  assert.deepEqual(await error(await get(OK, { "sec-fetch-site": "cross-site" })), [400, "invalid_request"]);
  assert.equal(state.calls, 0);
});

test("identical lookups are cached, shared while running, and refreshed after the TTL", async () => {
  const { get, state } = setup();
  await Promise.all([get(), get(), get()]);
  await get(OK.replace("Octocat", "OCTOCAT"));
  assert.equal(state.calls, 1);
  state.now += 601_000;
  await get();
  assert.equal(state.calls, 2);
  const old = await get("username=octocat&from=2026-11-01&to=2026-11-02").then((r) => r.status);
  assert.equal(old, 502); // the fake answers with days outside this window, which must never be drawn
});

test("limits visitors and the whole instance, but not cached answers", async () => {
  const { get, state } = setup(() => github(), { perClient: 2, perInstance: 3 });
  const as = (name: string, ip: string) => get(OK.replace("Octocat", name), { "x-real-ip": ip });
  assert.equal((await as("a", "1.1.1.1")).status, 200);
  assert.equal((await as("b", "1.1.1.1")).status, 200);
  const blocked = await as("c", "1.1.1.1");
  assert.deepEqual([blocked.status, blocked.headers.get("cache-control")], [429, "no-store"]);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  assert.equal((await as("a", "1.1.1.1")).status, 200);
  assert.equal((await as("d", "2.2.2.2")).status, 200);
  assert.equal((await as("e", "3.3.3.3")).status, 429);
  state.now += 61_000;
  assert.equal((await as("e", "3.3.3.3")).status, 200);
});

test("GitHub failures become clear codes, never data", async () => {
  const cases: [() => Response, number, string][] = [
    [() => Response.json({ errors: [{ type: "NOT_FOUND" }] }), 404, "not_found"],
    [() => new Response("{}", { status: 429, headers: { "retry-after": "600" } }), 503, "rate_limited"],
    [() => new Response("oops", { status: 502 }), 502, "unavailable"],
    [() => { throw new DOMException("slow", "TimeoutError"); }, 504, "timeout"],
    [() => github([], { total: 9 }), 502, "incomplete"],
    [() => github([], { more: true }), 502, "incomplete"],
    [() => Response.json({ data: { user: { login: "x", contributionsCollection: null } } }), 502, "unavailable"],
  ];
  for (const [respond, status, code] of cases) {
    const { get, state } = setup(respond);
    const response = await get();
    assert.equal(response.headers.get("cache-control")!.includes("no-store"), code !== "not_found");
    assert.deepEqual(await error(response), [status, code]);
    assert.ok(state.calls <= 12);
    assert.doesNotMatch(state.logs.join(), /ghs_|octocat/i);
  }
});

test("a rejected token is replaced once, unnoticed by the visitor", async () => {
  let first = true;
  const recovers = setup(() => { if (first) { first = false; return new Response("{}", { status: 401 }); } return github(); });
  assert.equal((await recovers.get()).status, 200);
  assert.deepEqual([recovers.state.resets, recovers.state.calls], [1, 2]);
  const revoked = setup(() => new Response("{}", { status: 401 }));
  assert.deepEqual(await error(await revoked.get()), [502, "unavailable"]);
  assert.equal(revoked.state.calls, 2);
});

test("a spent GitHub allowance pauses new lookups, then recovers", async () => {
  let limited = true;
  const { get, state } = setup(() => limited ? new Response("{}", { status: 429, headers: { "retry-after": "600" } }) : github());
  assert.deepEqual(await error(await get()), [503, "rate_limited"]);
  const paused = await get(OK.replace("Octocat", "somebody"));
  assert.ok(Number(paused.headers.get("retry-after")) > 0);
  assert.deepEqual(await error(paused), [503, "rate_limited"]);
  assert.equal(state.calls, 1);
  limited = false;
  state.now += 61_000;
  assert.equal((await get()).status, 200);
});

test("without credentials the API says so and invents nothing", async () => {
  const { get, state } = setup(undefined, { tokens: null });
  assert.deepEqual(await error(await get()), [503, "not_configured"]);
  assert.equal(state.calls, 0);
});
