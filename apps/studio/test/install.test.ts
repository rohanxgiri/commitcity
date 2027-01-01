import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseConfig, type RawConfig } from "../../../src/config.ts";
import { buildExplorerLink, buildSnippet, buildWorkflow, publicSiteUrl, RELEASE, workflowInputs, type InstallOptions } from "../lib/install.ts";

const base: InstallOptions = { theme: "auto", days: 30, timezone: "UTC", animate: true, duration: 3, scale: "sqrt", counts: true, stats: true };
const variants: InstallOptions[] = [
  base,
  { ...base, theme: "terminal", days: 90, animate: false },
  { theme: "paper", days: 14, timezone: "Asia/Kolkata", animate: true, duration: 4.5, scale: "linear", counts: false, stats: false },
];

test("workflows use only real inputs, with values the engine accepts", async () => {
  const published = await readFile(new URL("../../../.github/workflows/generate.yml", import.meta.url), "utf8");
  for (const options of variants) {
    const raw: Record<string, string> = {};
    for (const [name, value] of Object.entries(workflowInputs(options))) {
      assert.match(published, new RegExp(`^      ${name}: \\{ type:`, "m"), name);
      raw[name] = String(value);
    }
    const config = parseConfig(raw as RawConfig);
    assert.equal(config.days, options.days);
    assert.equal(config.timezone, options.timezone);
    assert.equal(config.gif, options.animate);
    assert.equal(config.scale, options.scale);
    assert.equal(config.showCounts, options.counts);
    assert.equal(config.showStats, options.stats);
    if (options.animate) assert.equal(config.duration, options.duration);
  }
});

test("workflows are complete and pinned to a full commit, never a moving tag", () => {
  for (const options of variants) {
    const yaml = buildWorkflow(options, "octocat");
    assert.match(yaml, new RegExp(`uses: rohanxgiri/commitcity/\\.github/workflows/generate\\.yml@[0-9a-f]{40} # ${RELEASE.version}\\n`));
    assert.doesNotMatch(yaml, /@v1\b/);
    assert.match(yaml, /workflow_dispatch:/);
    assert.match(yaml, /permissions:\n  contents: write/);
    const minute = Number(/cron: '(\d+) \*\/6 \* \* \*'/.exec(yaml)![1]);
    assert.ok(minute >= 7 && minute <= 52);
  }
  assert.equal(buildWorkflow(base, "Octocat"), buildWorkflow(base, "octocat"));
});

test("README markup matches the files the workflow creates", () => {
  const auto = buildSnippet(base);
  for (const file of ["graphite.gif", "paper.gif", "graphite.svg", "paper.svg"]) assert.ok(auto.includes("assets/commitcity-" + file));
  const still = buildSnippet({ ...base, theme: "terminal", animate: false });
  assert.ok(still.includes("assets/commitcity-terminal.svg"));
  assert.doesNotMatch(still, /gif|graphite|paper/);
});

test("explorer links need a public https address", () => {
  assert.equal(publicSiteUrl(undefined), null);
  assert.equal(publicSiteUrl("http://localhost:3000"), null);
  assert.equal(publicSiteUrl("https://city.example/path"), "https://city.example");
  assert.equal(buildExplorerLink("https://city.example", "octocat"), "[Explore my commit history](https://city.example/studio?username=octocat)");
});
