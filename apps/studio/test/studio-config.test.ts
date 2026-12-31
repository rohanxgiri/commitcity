import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, parseQuery, toQuery, type StudioConfig } from "../lib/studio-config.ts";

const TODAY = "2027-01-01";
const read = (query: string) => parseQuery(Object.fromEntries(new URLSearchParams(query)), TODAY);

test("example links from the documentation work", () => {
  const a = read("username=rohanxgiri&theme=graphite");
  assert.equal(a.config.username, "rohanxgiri");
  assert.deepEqual(a.issues, []);
  const b = read("username=rohanxgiri&from=2026-12-01&to=2026-12-31");
  assert.deepEqual(b.config.range, { kind: "custom", from: "2026-12-01", to: "2026-12-31" });
});

test("every configuration survives a round trip through the address", () => {
  const configs: StudioConfig[] = [
    DEFAULTS,
    { ...DEFAULTS, username: "octo-cat", theme: "terminal", range: { kind: "days", days: 90 } },
    { username: "a", theme: "paper", range: { kind: "month", month: "2026-02" }, scale: "linear", animate: false, duration: 4.5, counts: false, stats: false },
    { ...DEFAULTS, range: { kind: "custom", from: "2026-12-10", to: "2026-12-25" } },
  ];
  for (const config of configs) assert.deepEqual(read(toQuery(config)), { config, issues: [] });
  assert.equal(toQuery(DEFAULTS), "");
});

test("invalid values fall back to defaults and say so", () => {
  for (const [query, pattern] of [
    ["username=-bad", /invalid GitHub username/], ["username=%3Cscript%3E", /invalid GitHub username/],
    ["theme=cat", /unknown theme/], ["theme=constructor", /unknown theme/],
    ["days=365", /unsupported number of days/], ["month=2027-05", /not started/],
    ["from=2026-12-01", /valid end date/], ["from=2026-01-01&to=2026-12-31", /365 days/],
  ] as const) {
    const { config, issues } = read(query);
    assert.deepEqual(config, DEFAULTS, query);
    assert.equal(issues.length, 1, query);
    assert.match(issues[0]!, pattern);
  }
  assert.deepEqual(read("scale=log&duration=99&animate=maybe").config, DEFAULTS);
  assert.equal(parseQuery({ username: ["one", "two"] }, TODAY).config.username, "one");
  assert.equal(read("username=%40octocat").config.username, "octocat");
});
