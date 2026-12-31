import test from "node:test";
import assert from "node:assert/strict";
import { liveCheck } from "../scripts/live-check.ts";
import { dateRange, type Series } from "../src/data.ts";
import { lostAllHistory } from "../src/history.ts";
import { renderSvg } from "../src/render.ts";

const series = (commits: number[], extra: Partial<Series> = {}): Series => ({
  username: "Octocat", source: "github", note: "public repositories",
  days: dateRange("2026-12-31", commits.length).map((date, i) => ({ date, commits: commits[i]! })), ...extra,
});

test("a token that suddenly sees nothing cannot blank a published city", () => {
  const previous = renderSvg(series([1, 5, 0, 2]), "paper");
  assert.equal(lostAllHistory(previous, series([0, 0, 0, 0])), true);
  assert.equal(lostAllHistory(previous, series([0, 1, 0, 0])), false, "ordinary changes are fine");
  assert.equal(lostAllHistory(renderSvg(series([0, 0]), "paper"), series([0, 0])), false, "a quiet month stays valid");
  assert.equal(lostAllHistory(renderSvg(series([9, 0, 0, 0]), "paper"), series([0, 0, 0])), false, "activity can roll out of the window");
  assert.equal(lostAllHistory(previous, series([0, 0, 0, 0], { username: "someone-else" })), false);
  assert.equal(lostAllHistory(previous, series([0, 0, 0, 0], { note: "public repositories, some excluded" })), false);
  assert.equal(lostAllHistory(renderSvg(series([5], { source: "demo", note: undefined }), "paper"), series([0])), false);
  assert.equal(lostAllHistory("not an image", series([0])), false);
});

function github(graph: Record<string, number>, search: Record<string, number>, secret = false) {
  const groups = Object.entries(graph).map(([nameWithOwner, commitCount]) => ({
    repository: { nameWithOwner, isPrivate: secret && nameWithOwner.includes("secret") },
    contributions: { pageInfo: { hasNextPage: false }, nodes: [{ occurredAt: "2026-12-31T08:00:00Z", commitCount }] },
  }));
  return (async (url: unknown) => String(url).endsWith("/graphql")
    ? Response.json({ data: { user: { login: "octocat", contributionsCollection: { totalCommitContributions: Object.values(graph).reduce((a, b) => a + b, 0), commitContributionsByRepository: groups } } } })
    : Response.json({ total_count: 1, incomplete_results: false, items: Object.entries(search).flatMap(([full_name, n]) => Array(n).fill({ repository: { full_name, private: false, fork: false } })) })) as typeof fetch;
}
const check = async (request: typeof fetch, expect: string[], token = "ghs_x") => {
  const results = await liveCheck({ username: "octocat", days: 3, end: "2026-12-31", expect, ownRepository: "octocat/commitcity", token, request });
  return { all: JSON.stringify(results), status: Object.fromEntries(results.map((r) => [r.name, r.status])) };
};

test("live check passes only when several repositories are really visible", async () => {
  const both = { "octocat/a": 2, "org/b": 3 };
  const good = await check(github(both, both), ["Octocat/A", "org/b"]);
  assert.ok(Object.values(good.status).every((s) => s === "PASS"), good.all);

  // The case a matching total cannot reveal: org/b is missing, and 2 = 2 still holds.
  const hidden = await check(github({ "octocat/a": 2 }, both), ["octocat/a", "org/b"]);
  assert.equal(hidden.status["Daily totals"], "PASS");
  assert.equal(hidden.status["Expected repositories"], "FAIL");
  assert.equal(hidden.status["Several repositories"], "FAIL");
  assert.equal(hidden.status["Independent search"], "REVIEW");
});

test("live check rejects personal tokens and never names private repositories", async () => {
  const run = await check(github({ "octocat/a": 2, "org/b": 1, "corp/secret": 7 }, {}, true), [], "ghp_x");
  assert.equal(run.status["Built-in token"], "FAIL");
  assert.equal(run.status["Private data"], "REVIEW");
  assert.doesNotMatch(run.all, /secret/);
});
